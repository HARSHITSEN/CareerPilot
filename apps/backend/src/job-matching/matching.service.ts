import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DEFAULT_MATCH_WEIGHTS, type AnalyzeJobRequest, type JobMatchResult, type JobRequirements, type MatchFactorResult, type MatchWeights } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AiService, cosine } from '../ai/ai.service';
import { stringList } from '../ai/prompt-safety';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { JobSourceKey, JobSourcesService } from '../job-sources/job-sources.service';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeSkillName } from '../resumes/parser/skill-dictionary';
import { extractRequirements } from './job-text';
import { VerificationService } from '../job-intelligence/verification.service';
import { CandidateFacts, educationLevelOf, scoreMatch } from './match-engine';

type JobWithAll = Prisma.JobGetPayload<{ include: { description: true; match: true; source: true } }>;

interface StoredBreakdown {
  factors: MatchFactorResult[];
  requirements: JobRequirements;
  concerns: string[];
  method: JobMatchResult['method'];
}

export interface JobInput {
  description: string;
  title?: string;
  company?: string;
  location?: string;
  url?: string;
  applyUrl?: string;
  externalId?: string;
  postedAt?: Date | null;
  source: JobSourceKey;
  /** Structured values from a source (e.g. an ATS API) take precedence over text extraction */
  overrides?: Partial<JobRequirements>;
  /** Automatic discovery must not revive jobs the user deleted or that were removed as duplicates. */
  skipIfDeleted?: boolean;
  /** The JobFeed that listed this job (official board) */
  feedId?: string | null;
  /** Expiry published by the source */
  validThrough?: Date | null;
}

export function normalizeCompany(name: string): string {
  return name.toLowerCase().replace(/\(.*?\)/g, '').replace(/\b(pvt|private|ltd|limited|inc|llc|llp|corp|corporation|co)\b\.?/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

/** Normalised identity used for duplicate prevention across sources. */
export function dedupeHash(title: string, company: string, location: string | null): string {
  const norm = (s: string | null) => (s ?? '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\b(pvt|ltd|private|limited|inc|llp|technologies|technology|solutions)\b/g, '').trim();
  return createHash('sha256').update(`${norm(title)}|${norm(company)}|${norm(location).split(' ')[0] ?? ''}`).digest('hex');
}

export function sanitizeJobText(raw: string): string {
  return raw.replace(/\u0000/g, '').replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 30_000);
}

@Injectable()
export class MatchingService {
  private readonly logger = new Logger(MatchingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly sources: JobSourcesService,
    private readonly audit: AuditLogService,
    private readonly verification: VerificationService,
  ) {}

  /** Paste-a-job-description analysis (works before any job source is connected). */
  async analyze(userId: string, dto: AnalyzeJobRequest): Promise<JobMatchResult> {
    if (dto.description.trim().length < 80) throw new BadRequestException('Paste the full job description (at least a few sentences).');
    const { source, ...rest } = dto;
    const { job } = await this.upsertJob(userId, { ...rest, source: source && source !== 'manual' ? source : dto.url ? 'url_import' : 'manual' });
    await this.audit.record({ userId, action: 'job.analyzed', source: 'USER', result: 'SUCCESS', metadata: { jobId: job.id } });
    const result = await this.computeMatch(userId, job.id);
    // Ghost/scam assessment; the link (if any) is checked once because the user asked for this job.
    await this.verification.verifyJob(userId, job.id, { checkUrl: !!dto.url });
    return result;
  }

  /** Creates or refreshes a job (duplicate-safe). Used by manual import and by job sources. */
  async upsertJob(userId: string, input: JobInput): Promise<{ job: { id: string }; created: boolean; skipped?: boolean }> {
    const text = sanitizeJobText(input.description);
    const req = { ...extractRequirements(text, { title: input.title, company: input.company, location: input.location }), ...stripUndefined(input.overrides ?? {}) };
    const companyName = (req.company ?? input.company ?? 'Unknown company').slice(0, 160);
    const hash = dedupeHash(req.title, companyName, req.location);
    const contentHash = createHash('sha256').update(text).digest('hex');
    const sourceId = await this.sources.idFor(input.source);
    // Shared company record (public facts only); unknown companies are not linked.
    const normalized = normalizeCompany(companyName);
    const company =
      normalized && companyName !== 'Unknown company'
        ? await this.prisma.company.upsert({ where: { normalizedName: normalized }, create: { name: companyName, normalizedName: normalized }, update: {}, select: { id: true } })
        : null;
    const fields = {
      companyId: company?.id ?? null,
      ...(input.feedId !== undefined ? { feedId: input.feedId } : {}),
      ...(input.validThrough !== undefined ? { validThrough: input.validThrough } : {}),
      title: req.title,
      companyName,
      location: req.location,
      workMode: req.workMode,
      employmentType: req.employmentType,
      salaryMinLpa: req.salaryMinLpa,
      salaryMaxLpa: req.salaryMaxLpa,
      salaryCurrency: req.salaryMaxLpa !== null ? 'INR' : null,
      salaryRaw: req.salaryRaw,
      experienceMinMonths: req.experienceMinMonths,
      experienceMaxMonths: req.experienceMaxMonths,
      url: (input.url ?? '').slice(0, 1000),
      applyUrl: input.applyUrl?.slice(0, 1000) ?? null,
      externalId: input.externalId ?? null,
      postedAt: input.postedAt ?? null,
      lastSeenAt: new Date(),
      status: 'ACTIVE' as const,
    };
    const existing = await this.prisma.job.findUnique({ where: { userId_dedupeHash: { userId, dedupeHash: hash } } });
    if (existing?.deletedAt && input.skipIfDeleted) return { job: existing, created: false, skipped: true };
    const job = existing
      ? await this.prisma.job.update({ where: { id: existing.id }, data: { ...fields, deletedAt: null } })
      : await this.prisma.job.create({ data: { ...fields, userId, sourceId, dedupeHash: hash } });

    await this.prisma.jobDescription.upsert({
      where: { jobId: job.id },
      create: { jobId: job.id, rawText: input.description.slice(0, 30_000), sanitizedText: text, contentHash },
      update: { rawText: input.description.slice(0, 30_000), sanitizedText: text, contentHash, fetchedAt: new Date() },
    });
    await this.prisma.jobSkill.deleteMany({ where: { jobId: job.id } });
    const skillRows = [
      ...req.requiredSkills.map((name) => ({ jobId: job.id, name, normalizedName: normalizeSkillName(name), isRequired: true })),
      ...req.niceToHaveSkills.map((name) => ({ jobId: job.id, name, normalizedName: normalizeSkillName(name), isRequired: false })),
    ];
    if (skillRows.length) await this.prisma.jobSkill.createMany({ data: skillRows, skipDuplicates: true });
    return { job, created: !existing };
  }

  async computeMatch(userId: string, jobId: string, opts: { useAi?: boolean } = {}): Promise<JobMatchResult> {
    const job = await this.findJob(userId, jobId);
    const text = job.description?.sanitizedText ?? '';
    const req: JobRequirements = {
      ...extractRequirements(text, { title: job.title, company: job.companyName, location: job.location ?? undefined }),
      // stored structured fields win over re-extraction
      title: job.title,
      company: job.companyName,
      location: job.location,
      workMode: job.workMode ?? extractRequirements(text).workMode,
    };
    const skills = await this.prisma.jobSkill.findMany({ where: { jobId } });
    if (skills.length) {
      req.requiredSkills = skills.filter((s) => s.isRequired).map((s) => s.name);
      req.niceToHaveSkills = skills.filter((s) => !s.isRequired).map((s) => s.name);
    }
    if (job.salaryMaxLpa !== null) {
      req.salaryMinLpa = job.salaryMinLpa === null ? null : Number(job.salaryMinLpa);
      req.salaryMaxLpa = Number(job.salaryMaxLpa);
    }
    if (job.experienceMinMonths !== null) req.experienceMinMonths = job.experienceMinMonths;
    if (job.experienceMaxMonths !== null) req.experienceMaxMonths = job.experienceMaxMonths;

    const [candidate, weights] = await Promise.all([this.candidateFacts(userId), this.weights(userId)]);

    // Semantic similarity via local embeddings when available.
    let semantic: number | null = null;
    const jobFocus = req.responsibilities.length ? req.responsibilities.join('\n') : text.slice(0, 4000);
    if (candidate.experienceText.trim()) {
      const emb = await this.ai.embed(userId, [jobFocus, candidate.experienceText.slice(0, 6000)]);
      if (emb) semantic = cosine(emb.vectors[0]!, emb.vectors[1]!);
    }
    const result = scoreMatch({ candidate, job: req, jobText: text, weights, semanticSimilarity: semantic });

    // Optional short AI summary (never used for the score).
    let aiSummary: string | null = null;
    let modelUsed: string | null = null;
    if (opts.useAi !== false) {
      const reply = await this.ai.chatJson(
        userId,
        'Assess how well this candidate fits this job using ONLY the facts provided. Return JSON {"summary": string (max 3 sentences, plain text), "strengths": string[] (max 4), "gaps": string[] (max 4)}. Do not invent experience.',
        {
          CANDIDATE: `Titles: ${candidate.titles.join('; ')}\nSkills: ${candidate.skills.join(', ')}\nExperience months: ${candidate.totalExperienceMonths ?? 'unknown'}\nExperience: ${candidate.experienceText.slice(0, 3000)}`,
          JOB: text.slice(0, 6000),
        },
      );
      if (reply && typeof reply.value === 'object' && reply.value) {
        const v = reply.value as { summary?: unknown; strengths?: unknown; gaps?: unknown };
        const summary = typeof v.summary === 'string' ? v.summary.replace(/\s+/g, ' ').trim().slice(0, 800) : '';
        const extras = [...stringList(v.strengths, 4).map((s) => `+ ${s}`), ...stringList(v.gaps, 4).map((s) => `- ${s}`)];
        if (summary) {
          aiSummary = [summary, ...extras].join('\n');
          modelUsed = reply.model;
        }
      }
    }

    const breakdown: StoredBreakdown = { factors: result.factors, requirements: req, concerns: result.concerns, method: semantic !== null ? 'deterministic+embeddings' : 'deterministic' };
    await this.prisma.jobMatch.upsert({
      where: { jobId },
      create: { userId, jobId, overallScore: result.overallScore, breakdown: breakdown as unknown as Prisma.InputJsonValue, weights: weights as unknown as Prisma.InputJsonValue, matchingSkills: result.matchingSkills, missingSkills: result.missingSkills, reasons: result.reasons, modelUsed, aiSummary },
      update: { overallScore: result.overallScore, breakdown: breakdown as unknown as Prisma.InputJsonValue, weights: weights as unknown as Prisma.InputJsonValue, matchingSkills: result.matchingSkills, missingSkills: result.missingSkills, reasons: result.reasons, modelUsed, aiSummary, computedAt: new Date() },
    });
    return this.get(userId, jobId);
  }

  async list(userId: string, opts: { minScore?: number; limit?: number } = {}): Promise<JobMatchResult[]> {
    const jobs = await this.prisma.job.findMany({
      where: { userId, deletedAt: null, isDemo: false, match: opts.minScore ? { is: { overallScore: { gte: opts.minScore } } } : { isNot: null } },
      include: { description: true, match: true, source: true },
      orderBy: { match: { overallScore: 'desc' } },
      take: opts.limit ?? 200,
    });
    return jobs.map(toResult);
  }

  async get(userId: string, jobId: string): Promise<JobMatchResult> {
    const job = await this.findJob(userId, jobId);
    if (!job.match) throw new NotFoundException('This job has not been scored yet');
    return toResult(job);
  }

  /** Re-scores every job, e.g. after the profile or weights change. Deterministic only (fast). */
  async recomputeAll(userId: string): Promise<{ updated: number }> {
    const jobs = await this.prisma.job.findMany({ where: { userId, deletedAt: null }, select: { id: true } });
    for (const j of jobs) await this.computeMatch(userId, j.id, { useAi: false });
    return { updated: jobs.length };
  }

  async remove(userId: string, jobId: string): Promise<void> {
    await this.findJob(userId, jobId);
    await this.prisma.job.update({ where: { id: jobId }, data: { deletedAt: new Date() } });
  }

  async candidateFacts(userId: string): Promise<CandidateFacts> {
    const [profile, skills, experiences, educations, projects, prefs] = await Promise.all([
      this.prisma.userProfile.findUnique({ where: { userId } }),
      this.prisma.resumeSkill.findMany({ where: { userId }, select: { name: true } }),
      this.prisma.experience.findMany({ where: { userId } }),
      this.prisma.education.findMany({ where: { userId }, select: { degree: true } }),
      this.prisma.project.findMany({ where: { userId }, select: { name: true, description: true, technologies: true } }),
      this.prisma.jobPreference.findUnique({ where: { userId } }),
    ]);
    const experienceText = [
      ...experiences.map((e) => [e.title, e.description ?? '', ...e.responsibilities].join('. ')),
      ...projects.map((p) => [p.name, p.description ?? '', p.technologies.join(', ')].join('. ')),
    ].join('\n');
    return {
      skills: skills.map((s) => s.name),
      totalExperienceMonths: profile?.totalExperienceMonths ?? null,
      titles: [profile?.currentDesignation, profile?.targetDesignation, ...(prefs?.targetTitles ?? []), ...experiences.map((e) => e.title)].filter((t): t is string => !!t),
      experienceText,
      educationLevel: educationLevelOf(educations.map((e) => e.degree)),
      preferredLocations: [...(profile?.preferredLocations ?? []), ...(prefs?.cities ?? [])],
      currentLocation: profile?.currentLocation ?? null,
      preferredWorkModes: [...new Set([...(profile?.preferredWorkModes ?? []), ...(prefs?.workModes ?? [])])],
      expectedSalaryLpa: profile?.expectedSalaryLpa != null ? Number(profile.expectedSalaryLpa) : prefs?.minSalaryLpa != null ? Number(prefs.minSalaryLpa) : null,
      noticePeriodDays: profile?.noticePeriodDays ?? null,
    };
  }

  private async weights(userId: string): Promise<MatchWeights> {
    const p = await this.prisma.jobPreference.findUnique({ where: { userId }, select: { matchWeights: true } });
    return { ...DEFAULT_MATCH_WEIGHTS, ...((p?.matchWeights as Partial<MatchWeights> | null) ?? {}) };
  }

  private async findJob(userId: string, jobId: string): Promise<JobWithAll> {
    const job = await this.prisma.job.findFirst({ where: { id: jobId, userId, deletedAt: null }, include: { description: true, match: true, source: true } });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }
}

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && !(Array.isArray(v) && !v.length))) as Partial<T>;
}

export function toResult(job: JobWithAll): JobMatchResult {
  const m = job.match!;
  const b = m.breakdown as unknown as StoredBreakdown;
  return {
    jobId: job.id,
    title: job.title,
    companyName: job.companyName,
    location: job.location,
    url: job.url || null,
    source: job.source.name,
    overallScore: m.overallScore,
    factors: b.factors,
    matchingSkills: m.matchingSkills,
    missingSkills: m.missingSkills,
    reasons: m.reasons,
    concerns: b.concerns ?? [],
    requirements: b.requirements,
    method: b.method,
    aiSummary: m.aiSummary,
    modelUsed: m.modelUsed,
    computedAt: m.computedAt.toISOString(),
  };
}

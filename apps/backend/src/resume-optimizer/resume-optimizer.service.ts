import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { OptimizerReport, ParsedResume, ResumeVersionContent, ResumeVersionInfo } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AiService } from '../ai/ai.service';
import { stringList } from '../ai/prompt-safety';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { extractRequirements } from '../job-matching/job-text';
import { CandidateProfileService } from '../profiles/candidate-profile.service';
import { PrismaService } from '../prisma/prisma.service';
import { analyzeAts, prioritiseBullets } from './ats';

@Injectable()
export class ResumeOptimizerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    private readonly profiles: CandidateProfileService,
    private readonly audit: AuditLogService,
  ) {}

  private async master(userId: string) {
    const r = await this.prisma.resume.findFirst({ where: { userId, isMaster: true, deletedAt: null } });
    if (!r) throw new BadRequestException('Upload a resume first - the optimizer analyses your master resume.');
    if (r.parseStatus !== 'PARSED' || !r.rawText) throw new BadRequestException('Your master resume could not be read. Upload a text-based PDF or DOCX.');
    return r;
  }

  private async jobSkills(userId: string, jobId?: string, description?: string): Promise<{ skills: string[] | null; jobTitle: string | null; text: string | null }> {
    if (jobId) {
      const job = await this.prisma.job.findFirst({ where: { id: jobId, userId, deletedAt: null }, include: { skills: true, description: true } });
      if (!job) throw new NotFoundException('Job not found');
      return { skills: job.skills.map((s) => s.name), jobTitle: job.title, text: job.description?.sanitizedText ?? null };
    }
    if (description?.trim()) {
      const r = extractRequirements(description);
      return { skills: [...r.requiredSkills, ...r.niceToHaveSkills], jobTitle: r.title, text: description };
    }
    return { skills: null, jobTitle: null, text: null };
  }

  async analyze(userId: string, opts: { jobId?: string; description?: string; useAi?: boolean }): Promise<OptimizerReport> {
    const resume = await this.master(userId);
    const [profile, job] = await Promise.all([this.profiles.get(userId), this.jobSkills(userId, opts.jobId, opts.description)]);
    const parsed = resume.parsedData as unknown as ParsedResume | null;
    const result = analyzeAts({ text: resume.rawText!, parsed, jobSkills: job.skills, profileSkills: profile.skills.map((s) => s.name) });

    let aiSuggestions: string[] | null = null;
    if (opts.useAi !== false) {
      const reply = await this.ai.chatJson(
        userId,
        'Review this resume against the job (if given) and return JSON {"suggestions": string[]} with up to 6 concrete, honest improvement suggestions about wording, structure and emphasis. Never suggest adding skills, employers, projects or results that are not already in the resume or the VERIFIED_SKILLS list.',
        { RESUME: resume.rawText!.slice(0, 8000), VERIFIED_SKILLS: profile.skills.map((s) => s.name).join(', '), ...(job.text ? { JOB: job.text.slice(0, 5000) } : {}) },
      );
      if (reply && reply.value && typeof reply.value === 'object') aiSuggestions = stringList((reply.value as { suggestions?: unknown }).suggestions, 6);
    }

    return { resumeId: resume.id, resumeName: resume.fileName, jobId: opts.jobId ?? null, jobTitle: job.jobTitle, ...result, aiSuggestions, generatedAt: new Date().toISOString() };
  }

  /** Builds a tailored version purely from the verified profile, ordered for the target job. */
  async createVersion(userId: string, opts: { jobId?: string; label?: string }): Promise<ResumeVersionInfo> {
    const resume = await this.master(userId);
    const profile = await this.profiles.get(userId);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
    const job = opts.jobId ? await this.jobSkills(userId, opts.jobId) : { skills: null, jobTitle: null };
    const jobSkills = (job.skills ?? []).map((s) => s.toLowerCase());

    const skills = profile.skills.map((s) => s.name);
    const ordered = [...skills.filter((s) => jobSkills.includes(s.toLowerCase())), ...skills.filter((s) => !jobSkills.includes(s.toLowerCase()))];
    const p = profile.profile;
    const years = p.totalExperienceMonths ? Math.floor(p.totalExperienceMonths / 12) : null;
    const highlight = ordered.slice(0, 5);
    // Summary assembled only from stored facts - no adjectives or claims the user didn't make.
    const summary = [
      `${p.currentDesignation ?? p.targetDesignation ?? 'Professional'}${years ? ` with ${years}+ years of experience` : ''}${highlight.length ? ` working with ${highlight.join(', ')}` : ''}.`,
      profile.experiences[0] ? `Currently ${profile.experiences[0].isCurrent ? 'at' : 'most recently at'} ${profile.experiences[0].company}.` : '',
    ]
      .filter(Boolean)
      .join(' ');

    const content: ResumeVersionContent = {
      headline: p.targetDesignation ?? p.currentDesignation,
      summary,
      contact: { name: p.fullName, email: user.email, phone: p.phone, location: p.currentLocation },
      skills: ordered,
      experiences: prioritiseBullets(profile.experiences, job.skills ?? []),
      educations: profile.educations,
      projects: [...profile.projects].sort((a, b) => b.technologies.filter((t) => jobSkills.includes(t.toLowerCase())).length - a.technologies.filter((t) => jobSkills.includes(t.toLowerCase())).length),
      certifications: profile.certifications,
    };
    const label = (opts.label?.trim() || (job.jobTitle ? `Tailored: ${job.jobTitle}` : `Master copy ${new Date().toISOString().slice(0, 10)}`)).slice(0, 120);
    const row = await this.prisma.resumeVersion.create({ data: { userId, resumeId: resume.id, label, content: content as unknown as Prisma.InputJsonValue, targetJobId: opts.jobId ?? null } });
    await this.audit.record({ userId, action: 'resume_version.created', source: 'USER', result: 'SUCCESS', metadata: { versionId: row.id, jobId: opts.jobId ?? null } });
    return this.getVersion(userId, row.id);
  }

  async listVersions(userId: string): Promise<ResumeVersionInfo[]> {
    const rows = await this.prisma.resumeVersion.findMany({ where: { userId }, include: { targetJob: { select: { title: true } } }, orderBy: { createdAt: 'desc' } });
    return rows.map(toVersion);
  }

  async getVersion(userId: string, id: string): Promise<ResumeVersionInfo> {
    const row = await this.prisma.resumeVersion.findFirst({ where: { id, userId }, include: { targetJob: { select: { title: true } } } });
    if (!row) throw new NotFoundException('Resume version not found');
    return toVersion(row);
  }

  async deleteVersion(userId: string, id: string): Promise<void> {
    await this.getVersion(userId, id);
    await this.prisma.resumeVersion.delete({ where: { id } });
  }
}

function toVersion(r: Prisma.ResumeVersionGetPayload<{ include: { targetJob: { select: { title: true } } } }>): ResumeVersionInfo {
  return { id: r.id, label: r.label, resumeId: r.resumeId, targetJobId: r.targetJobId, targetJobTitle: r.targetJob?.title ?? null, createdAt: r.createdAt.toISOString(), content: r.content as unknown as ResumeVersionContent };
}

/** Plain-text rendering of a version (download / copy-paste into application forms). */
export function renderVersionText(c: ResumeVersionContent): string {
  const lines: string[] = [c.contact.name, [c.headline, c.contact.location, c.contact.email, c.contact.phone].filter(Boolean).join(' | '), '', 'SUMMARY', c.summary, '', 'SKILLS', c.skills.join(', '), '', 'EXPERIENCE'];
  for (const e of c.experiences) {
    lines.push(`${e.title} | ${e.company}${e.location ? ` | ${e.location}` : ''}`, `${e.startDate ?? ''} - ${e.isCurrent ? 'Present' : e.endDate ?? ''}`);
    e.responsibilities.forEach((r) => lines.push(`- ${r}`));
    lines.push('');
  }
  if (c.projects.length) {
    lines.push('PROJECTS');
    c.projects.forEach((p) => lines.push(`${p.name}${p.technologies.length ? ` (${p.technologies.join(', ')})` : ''}`, ...(p.description ? [`- ${p.description}`] : []), ''));
  }
  if (c.educations.length) {
    lines.push('EDUCATION');
    c.educations.forEach((e) => lines.push(`${[e.degree, e.fieldOfStudy].filter(Boolean).join(' in ')}${e.degree ? ', ' : ''}${e.institution}${e.endDate ? ` (${e.endDate.slice(0, 4)})` : ''}`));
    lines.push('');
  }
  if (c.certifications.length) {
    lines.push('CERTIFICATIONS');
    c.certifications.forEach((x) => lines.push(`- ${x.name}${x.issuer ? `, ${x.issuer}` : ''}${x.issuedAt ? ` (${x.issuedAt.slice(0, 4)})` : ''}`));
  }
  return lines.join('\n').trim() + '\n';
}

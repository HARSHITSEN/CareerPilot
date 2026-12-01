import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { LearningItemInfo, LearningWeekInfo, ReferralInfo, ReferralSearchInfo, ReferralStatus, SkillGapReport } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { normalizeCompany } from '../job-matching/matching.service';
import { PrismaService } from '../prisma/prisma.service';
import { buildRoadmap, computeSkillGaps, MIN_JOBS_FOR_GAPS, progressOf, referralMessage, referralSearchLinks, RoadmapItem } from './career-math';

const GAP_WINDOW_DAYS = 120;

@Injectable()
export class CareerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  // ---------------- skill gaps ----------------

  /** Re-analyses the jobs you collected (last 120 days) against your verified skills. */
  async analyzeGaps(userId: string): Promise<SkillGapReport> {
    const since = new Date(Date.now() - GAP_WINDOW_DAYS * 86_400_000);
    const [jobs, have] = await Promise.all([
      this.prisma.job.findMany({ where: { userId, isDemo: false, deletedAt: null, discoveredAt: { gte: since } }, select: { id: true, title: true, companyName: true, skills: { select: { name: true, isRequired: true } }, match: { select: { overallScore: true } } }, take: 500 }),
      this.prisma.resumeSkill.findMany({ where: { userId }, select: { name: true } }),
    ]);
    const withSkills = jobs.filter((j) => j.skills.length);
    const gaps = withSkills.length >= MIN_JOBS_FOR_GAPS ? computeSkillGaps(withSkills.map((j) => ({ jobId: j.id, skills: j.skills, matchScore: j.match?.overallScore ?? null })), have.map((h) => h.name)) : [];
    await this.prisma.$transaction([
      this.prisma.skillGap.deleteMany({ where: { userId } }),
      this.prisma.skillGap.createMany({ data: gaps.map((g) => ({ userId, skill: g.skill, demandCount: g.demand, sourceJobCount: g.jobCount, priority: g.priority })) }),
    ]);
    const byId = new Map(jobs.map((j) => [j.id, j]));
    return {
      analyzedJobs: withSkills.length,
      insufficientData: withSkills.length < MIN_JOBS_FOR_GAPS,
      minimumJobs: MIN_JOBS_FOR_GAPS,
      analyzedAt: new Date().toISOString(),
      gaps: gaps.map((g) => ({ skill: g.skill, demand: g.demand, jobCount: g.jobCount, share: g.share, requiredIn: g.requiredIn, priority: g.priority, exampleJobs: g.exampleJobIds.map((id) => byId.get(id)!).filter(Boolean).map((j) => ({ id: j.id, title: j.title, companyName: j.companyName })) })),
    };
  }

  // ---------------- learning roadmap ----------------

  async roadmap(userId: string): Promise<LearningWeekInfo[]> {
    const rows = await this.prisma.learningPlan.findMany({ where: { userId }, orderBy: { weekStart: 'asc' } });
    return rows.map(toWeek);
  }

  /** Replaces active, untouched weeks with a new plan for the chosen skills. Weeks with progress are kept. */
  async createRoadmap(userId: string, skills: string[], hoursPerWeek = 6): Promise<LearningWeekInfo[]> {
    const clean = [...new Set(skills.map((s) => s.trim()).filter(Boolean))].slice(0, 12);
    if (!clean.length) throw new BadRequestException('Choose at least one skill.');
    await this.prisma.learningPlan.deleteMany({ where: { userId, progress: 0 } });
    const last = await this.prisma.learningPlan.findFirst({ where: { userId }, orderBy: { weekStart: 'desc' } });
    const start = last ? new Date(last.weekStart.getTime() + 86_400_000) : new Date();
    const weeks = buildRoadmap(clean, start, hoursPerWeek);
    await this.prisma.learningPlan.createMany({ data: weeks.map((w) => ({ userId, title: w.title, weekStart: w.weekStart, items: { skill: w.skill, items: w.items } as unknown as Prisma.InputJsonValue })) });
    await this.audit.record({ userId, action: 'learning.roadmap_created', source: 'USER', result: 'SUCCESS', metadata: { skills: clean } });
    return this.roadmap(userId);
  }

  async toggleItem(userId: string, weekId: string, itemId: string, done: boolean): Promise<LearningWeekInfo> {
    const w = await this.prisma.learningPlan.findFirst({ where: { id: weekId, userId } });
    if (!w) throw new NotFoundException('Week not found');
    const data = w.items as unknown as { skill: string; items: RoadmapItem[] };
    const item = data.items.find((i) => i.id === itemId);
    if (!item) throw new NotFoundException('Item not found');
    item.done = done;
    const progress = progressOf(data.items);
    const row = await this.prisma.learningPlan.update({ where: { id: weekId }, data: { items: data as unknown as Prisma.InputJsonValue, progress, status: progress === 100 ? 'COMPLETED' : 'ACTIVE' } });
    return toWeek(row);
  }

  async deleteWeek(userId: string, weekId: string): Promise<void> {
    const w = await this.prisma.learningPlan.findFirst({ where: { id: weekId, userId } });
    if (!w) throw new NotFoundException('Week not found');
    await this.prisma.learningPlan.delete({ where: { id: weekId } });
  }

  // ---------------- referrals ----------------

  async referrals(userId: string): Promise<ReferralInfo[]> {
    const rows = await this.prisma.referral.findMany({ where: { userId }, include: REF_INCLUDE, orderBy: { updatedAt: 'desc' }, take: 300 });
    return rows.map(toReferral);
  }

  /** Search links to open in your own browser (nothing is fetched or scraped). */
  async referralSearch(userId: string, jobId: string): Promise<ReferralSearchInfo> {
    const job = await this.prisma.job.findFirst({ where: { id: jobId, userId, deletedAt: null }, select: { title: true, companyName: true } });
    if (!job) throw new NotFoundException('Job not found');
    return { companyName: job.companyName, jobTitle: job.title, links: referralSearchLinks(job.companyName, job.title.replace(/\b(senior|junior|lead|sr\.?|jr\.?)\b/gi, '').trim()) };
  }

  async createReferral(userId: string, input: ReferralInput & { contactName: string }): Promise<ReferralInfo> {
    const data = await this.fields(userId, input);
    const row = await this.prisma.referral.create({ data: { userId, contactName: input.contactName.trim(), ...data }, include: REF_INCLUDE });
    await this.audit.record({ userId, action: 'referral.created', source: 'USER', result: 'SUCCESS', metadata: { referralId: row.id } });
    return toReferral(row);
  }

  async updateReferral(userId: string, id: string, input: ReferralInput & { status?: ReferralStatus }): Promise<ReferralInfo> {
    const cur = await this.findReferral(userId, id);
    const data = await this.fields(userId, input);
    const status = input.status;
    const row = await this.prisma.referral.update({
      where: { id },
      data: {
        ...data,
        ...(input.contactName ? { contactName: input.contactName.trim() } : {}),
        ...(status ? { status } : {}),
        ...(status === 'REQUESTED' && !cur.sentAt ? { sentAt: new Date() } : {}),
        ...(status && ['RESPONDED', 'REFERRED', 'DECLINED'].includes(status) && !cur.respondedAt ? { respondedAt: new Date() } : {}),
      },
      include: REF_INCLUDE,
    });
    return toReferral(row);
  }

  /** Drafts a short referral request from your verified profile and the job. You copy and send it yourself. */
  async draftReferral(userId: string, id: string): Promise<ReferralInfo> {
    const r = await this.findReferral(userId, id);
    const [profile, skills] = await Promise.all([this.prisma.userProfile.findUnique({ where: { userId } }), this.prisma.resumeSkill.findMany({ where: { userId }, select: { name: true } })]);
    const jobSkills = r.job ? (await this.prisma.jobSkill.findMany({ where: { jobId: r.job.id }, select: { name: true } })).map((s) => s.name.toLowerCase()) : [];
    const mine = skills.map((s) => s.name);
    const top = [...mine.filter((s) => jobSkills.includes(s.toLowerCase())), ...mine.filter((s) => !jobSkills.includes(s.toLowerCase()))];
    const message = referralMessage({
      contactName: r.contactName,
      candidateName: profile?.fullName ?? '',
      jobTitle: r.job?.title ?? null,
      companyName: r.company?.name ?? r.job?.companyName ?? 'your company',
      years: profile?.totalExperienceMonths ? Math.floor(profile.totalExperienceMonths / 12) : null,
      topSkills: top,
      jobUrl: r.job?.applyUrl ?? r.job?.url ?? null,
    });
    const row = await this.prisma.referral.update({ where: { id }, data: { messageDraft: message, ...(r.status === 'IDENTIFIED' ? { status: 'MESSAGE_DRAFTED' } : {}) }, include: REF_INCLUDE });
    return toReferral(row);
  }

  async deleteReferral(userId: string, id: string): Promise<void> {
    await this.findReferral(userId, id);
    await this.prisma.referral.delete({ where: { id } });
  }

  private async findReferral(userId: string, id: string) {
    const r = await this.prisma.referral.findFirst({ where: { id, userId }, include: REF_INCLUDE });
    if (!r) throw new NotFoundException('Referral not found');
    return r;
  }

  private async fields(userId: string, i: ReferralInput) {
    const clean = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() || null);
    let jobId: string | null | undefined;
    let companyId: string | null | undefined;
    if (i.jobId !== undefined) {
      if (i.jobId) {
        const job = await this.prisma.job.findFirst({ where: { id: i.jobId, userId, deletedAt: null }, select: { id: true, companyId: true, companyName: true } });
        if (!job) throw new NotFoundException('Job not found');
        jobId = job.id;
        companyId = job.companyId ?? (await this.company(job.companyName));
      } else jobId = null;
    }
    if (i.companyName !== undefined && companyId === undefined) companyId = i.companyName?.trim() ? await this.company(i.companyName.trim()) : null;
    return {
      contactTitle: clean(i.contactTitle),
      profileUrl: clean(i.profileUrl),
      source: clean(i.source),
      notes: clean(i.notes),
      messageDraft: clean(i.messageDraft),
      ...(jobId !== undefined ? { jobId } : {}),
      ...(companyId !== undefined ? { companyId } : {}),
    };
  }

  private async company(name: string): Promise<string> {
    return (await this.prisma.company.upsert({ where: { normalizedName: normalizeCompany(name) }, create: { name, normalizedName: normalizeCompany(name) }, update: {} })).id;
  }
}

export interface ReferralInput {
  contactName?: string;
  contactTitle?: string | null;
  profileUrl?: string | null;
  source?: string | null;
  notes?: string | null;
  messageDraft?: string | null;
  jobId?: string | null;
  companyName?: string | null;
}

const REF_INCLUDE = { company: { select: { name: true } }, job: { select: { id: true, title: true, companyName: true, url: true, applyUrl: true } } } satisfies Prisma.ReferralInclude;

function toReferral(r: Prisma.ReferralGetPayload<{ include: typeof REF_INCLUDE }>): ReferralInfo {
  return {
    id: r.id,
    contactName: r.contactName,
    contactTitle: r.contactTitle,
    profileUrl: r.profileUrl,
    source: r.source,
    companyName: r.company?.name ?? r.job?.companyName ?? null,
    jobId: r.jobId,
    jobTitle: r.job?.title ?? null,
    status: r.status,
    messageDraft: r.messageDraft,
    sentAt: r.sentAt?.toISOString() ?? null,
    respondedAt: r.respondedAt?.toISOString() ?? null,
    notes: r.notes,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function toWeek(r: { id: string; title: string; weekStart: Date; items: Prisma.JsonValue; progress: number; status: string }): LearningWeekInfo {
  const data = r.items as unknown as { skill: string; items: LearningItemInfo[] };
  return { id: r.id, title: r.title, skill: data.skill, weekStart: r.weekStart.toISOString(), items: data.items, progress: r.progress, status: r.status === 'COMPLETED' ? 'COMPLETED' : 'ACTIVE' };
}

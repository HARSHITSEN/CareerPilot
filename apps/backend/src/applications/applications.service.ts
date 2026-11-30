import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { ApplicationDetail, ApplicationListItem, ApplicationMode, ApplicationStage, RecruiterInfo, VerificationStatus } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { CandidateProfileService } from '../profiles/candidate-profile.service';
import { PrismaService } from '../prisma/prisma.service';
import { renderVersionText, ResumeOptimizerService } from '../resume-optimizer/resume-optimizer.service';
import { platformOf } from './candidate-selection';
import { buildCoverLetter, pickHighlights } from './cover-letter';
import { safeFileName, textToDocx, toCsv } from './export';

const LIST_INCLUDE = {
  job: { include: { match: { select: { overallScore: true } }, verifications: { orderBy: { checkedAt: 'desc' as const }, take: 1, select: { status: true } } } },
  recruiter: { select: { name: true } },
  resumeVersion: { select: { label: true } },
} satisfies Prisma.ApplicationInclude;
type ListRow = Prisma.ApplicationGetPayload<{ include: typeof LIST_INCLUDE }>;

/** Stages from which the user can no longer move an application back into the approval flow. */
const CLOSED: ApplicationStage[] = ['REJECTED', 'WITHDRAWN', 'OFFER_RECEIVED'];

export function submissionNote(platform: string): string {
  return `CareerPilot never submits applications on your behalf: ${platform === 'career_pages' ? 'company career sites' : platform} do not offer a public API that permits automated applications. Open the official link, apply with the prepared documents, then mark it as applied.`;
}

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly optimizer: ResumeOptimizerService,
    private readonly profiles: CandidateProfileService,
    private readonly audit: AuditLogService,
  ) {}

  // ---------------- preparation ----------------

  /**
   * Prepares an application: tailored resume version + cover letter from verified facts only.
   * USER: the user asked for it -> READY_TO_APPLY. AUTOMATION: waits for approval unless mode is MANUAL.
   */
  async prepare(userId: string, jobId: string, opts: { createdBy: 'USER' | 'AUTOMATION'; mode?: ApplicationMode }): Promise<ApplicationDetail> {
    const job = await this.prisma.job.findFirst({ where: { id: jobId, userId, deletedAt: null }, include: { source: true, match: true } });
    if (!job) throw new NotFoundException('Job not found');
    const idempotencyKey = `app:${userId}:${jobId}`;
    const existing = await this.prisma.application.findUnique({ where: { userId_jobId: { userId, jobId } } });
    if (existing) {
      if (opts.createdBy === 'AUTOMATION') return this.detail(userId, existing.id);
      throw new ConflictException('An application for this job is already being tracked.');
    }

    const version = await this.optimizer.createVersion(userId, { jobId });
    const profile = await this.profiles.get(userId);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
    const jobSkills = job.match?.matchingSkills ?? [];
    const p = profile.profile;
    const coverLetter = buildCoverLetter({
      candidateName: p.fullName,
      email: user.email,
      phone: p.phone,
      currentTitle: p.currentDesignation,
      currentCompany: profile.experiences.find((e) => e.isCurrent)?.company ?? null,
      years: p.totalExperienceMonths ? Math.floor(p.totalExperienceMonths / 12) : null,
      matchingSkills: jobSkills,
      highlights: pickHighlights(profile.experiences.flatMap((e) => e.responsibilities), jobSkills),
      noticePeriodDays: p.noticePeriodDays,
      jobTitle: job.title,
      companyName: job.companyName,
    });

    const mode: ApplicationMode = opts.createdBy === 'USER' ? 'MANUAL' : (opts.mode ?? 'APPROVAL_REQUIRED');
    const stage: ApplicationStage = opts.createdBy === 'USER' || mode === 'MANUAL' ? 'READY_TO_APPLY' : 'AWAITING_APPROVAL';
    const platform = platformOf(job.source.key);
    let app;
    try {
      app = await this.prisma.application.create({
        data: {
          userId,
          jobId,
          resumeVersionId: version.id,
          stage,
          mode,
          platform,
          applicationUrl: job.applyUrl ?? job.url,
          idempotencyKey,
          createdBy: opts.createdBy,
          approvedAt: opts.createdBy === 'USER' ? new Date() : null,
          documents: {
            create: [
              { type: 'RESUME', resumeVersionId: version.id, content: renderVersionText(version.content) },
              { type: 'COVER_LETTER', content: coverLetter },
            ],
          },
          events: { create: { fromStage: null, toStage: stage, source: opts.createdBy, note: opts.createdBy === 'AUTOMATION' ? `Prepared automatically (match ${job.match?.overallScore ?? 'n/a'}).` : 'Prepared by you.' } },
        },
      });
    } catch (e) {
      // Lost a race with a concurrent prepare - the unique key guarantees a single application.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        await this.prisma.resumeVersion.delete({ where: { id: version.id } }).catch(() => undefined);
        const winner = await this.prisma.application.findUniqueOrThrow({ where: { userId_jobId: { userId, jobId } } });
        return this.detail(userId, winner.id);
      }
      throw e;
    }
    await this.audit.record({ userId, action: 'application.prepared', source: opts.createdBy, result: 'SUCCESS', approvalStatus: stage === 'AWAITING_APPROVAL' ? 'PENDING' : undefined, metadata: { applicationId: app.id, jobId, mode } });
    return this.detail(userId, app.id);
  }

  /** Tracks an application the user made elsewhere (no documents generated). */
  async track(userId: string, jobId: string, stage: ApplicationStage = 'APPLIED', notes?: string): Promise<ApplicationDetail> {
    const job = await this.prisma.job.findFirst({ where: { id: jobId, userId, deletedAt: null }, include: { source: true } });
    if (!job) throw new NotFoundException('Job not found');
    if (await this.prisma.application.findUnique({ where: { userId_jobId: { userId, jobId } } })) throw new ConflictException('An application for this job is already being tracked.');
    const app = await this.prisma.application.create({
      data: {
        userId,
        jobId,
        stage,
        mode: 'MANUAL',
        platform: platformOf(job.source.key),
        applicationUrl: job.applyUrl ?? job.url,
        idempotencyKey: `app:${userId}:${jobId}`,
        appliedAt: stage === 'APPLIED' ? new Date() : null,
        notes: notes ?? null,
        events: { create: { fromStage: null, toStage: stage, source: 'USER', note: 'Tracked manually.' } },
      },
    });
    await this.audit.record({ userId, action: 'application.tracked', source: 'USER', result: 'SUCCESS', metadata: { applicationId: app.id, jobId, stage } });
    return this.detail(userId, app.id);
  }

  // ---------------- approval workflow ----------------

  async approve(userId: string, id: string): Promise<ApplicationDetail> {
    const app = await this.find(userId, id);
    if (app.stage !== 'AWAITING_APPROVAL') throw new ConflictException('Only applications awaiting approval can be approved.');
    await this.transition(userId, app, 'READY_TO_APPLY', 'Approved - apply on the official site.', { approvedAt: new Date() });
    await this.audit.record({ userId, action: 'application.approved', source: 'USER', result: 'SUCCESS', approvalStatus: 'APPROVED', metadata: { applicationId: id } });
    return this.detail(userId, id);
  }

  async reject(userId: string, id: string, reason?: string): Promise<ApplicationDetail> {
    const app = await this.find(userId, id);
    if (app.stage !== 'AWAITING_APPROVAL' && app.stage !== 'READY_TO_APPLY') throw new ConflictException('Only applications that have not been submitted can be rejected.');
    await this.transition(userId, app, 'WITHDRAWN', reason?.trim() ? `Not applying: ${reason.trim()}` : 'Not applying.');
    await this.audit.record({ userId, action: 'application.rejected', source: 'USER', result: 'SUCCESS', approvalStatus: 'REJECTED', metadata: { applicationId: id } });
    return this.detail(userId, id);
  }

  /** The user confirms they submitted it themselves on the official site. */
  async markApplied(userId: string, id: string): Promise<ApplicationDetail> {
    const app = await this.find(userId, id);
    if (!['READY_TO_APPLY', 'AWAITING_APPROVAL', 'SHORTLISTED', 'DISCOVERED', 'VERIFICATION_PENDING'].includes(app.stage)) throw new ConflictException('This application is already past the applying stage.');
    await this.transition(userId, app, 'APPLIED', 'You confirmed you applied on the official site.', { appliedAt: new Date(), approvedAt: app.approvedAt ?? new Date() });
    await this.audit.record({ userId, action: 'application.marked_applied', source: 'USER', result: 'SUCCESS', approvalStatus: 'USER_CONFIRMED', metadata: { applicationId: id } });
    return this.detail(userId, id);
  }

  async setStage(userId: string, id: string, stage: ApplicationStage, note?: string): Promise<ApplicationDetail> {
    const app = await this.find(userId, id);
    if (app.stage === stage) return this.detail(userId, id);
    // The approval stage is owned by the workflow - the user cannot push an application back into it.
    if (stage === 'AWAITING_APPROVAL') throw new BadRequestException('Applications enter "awaiting approval" only when automation prepares them.');
    await this.transition(userId, app, stage, note?.trim() || null, stage === 'APPLIED' && !app.appliedAt ? { appliedAt: new Date() } : {});
    await this.audit.record({ userId, action: 'application.stage_changed', source: 'USER', result: 'SUCCESS', metadata: { applicationId: id, from: app.stage, to: stage } });
    return this.detail(userId, id);
  }

  async update(userId: string, id: string, patch: { notes?: string | null; followUpAt?: string | null; recruiterId?: string | null; applicationUrl?: string | null }): Promise<ApplicationDetail> {
    await this.find(userId, id);
    if (patch.recruiterId) {
      const r = await this.prisma.recruiter.findFirst({ where: { id: patch.recruiterId, userId } });
      if (!r) throw new NotFoundException('Recruiter not found');
    }
    await this.prisma.application.update({
      where: { id },
      data: {
        ...(patch.notes !== undefined ? { notes: patch.notes?.trim() || null } : {}),
        ...(patch.followUpAt !== undefined ? { followUpAt: patch.followUpAt ? new Date(patch.followUpAt) : null } : {}),
        ...(patch.recruiterId !== undefined ? { recruiterId: patch.recruiterId } : {}),
        ...(patch.applicationUrl !== undefined ? { applicationUrl: patch.applicationUrl } : {}),
      },
    });
    return this.detail(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.find(userId, id);
    await this.prisma.application.delete({ where: { id } });
    await this.audit.record({ userId, action: 'application.deleted', source: 'USER', result: 'SUCCESS', metadata: { applicationId: id } });
  }

  // ---------------- reads ----------------

  async list(userId: string, q: { stage?: ApplicationStage; search?: string } = {}): Promise<ApplicationListItem[]> {
    const rows = await this.prisma.application.findMany({
      where: {
        userId,
        deletedAt: null,
        ...(q.stage ? { stage: q.stage } : {}),
        ...(q.search ? { OR: [{ job: { title: { contains: q.search, mode: 'insensitive' } } }, { job: { companyName: { contains: q.search, mode: 'insensitive' } } }] } : {}),
      },
      include: LIST_INCLUDE,
      orderBy: { updatedAt: 'desc' },
      take: 500,
    });
    return rows.map(toListItem);
  }

  async detail(userId: string, id: string): Promise<ApplicationDetail> {
    const row = await this.prisma.application.findFirst({
      where: { id, userId, deletedAt: null },
      include: {
        ...LIST_INCLUDE,
        recruiter: { include: { company: { select: { name: true } }, _count: { select: { applications: true } } } },
        documents: { orderBy: { createdAt: 'asc' } },
        events: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!row) throw new NotFoundException('Application not found');
    return {
      ...toListItem(row),
      notes: row.notes,
      approvedAt: row.approvedAt?.toISOString() ?? null,
      recruiter: row.recruiter ? toRecruiter(row.recruiter) : null,
      resumeVersionId: row.resumeVersionId,
      documents: row.documents.map((d) => ({ id: d.id, type: d.type, resumeVersionId: d.resumeVersionId, content: d.content, createdAt: d.createdAt.toISOString() })),
      events: row.events.map((e) => ({ id: e.id, fromStage: e.fromStage, toStage: e.toStage, source: e.source, note: e.note, createdAt: e.createdAt.toISOString() })),
      submissionNote: submissionNote(row.platform),
    };
  }

  async documentDocx(userId: string, id: string, documentId: string): Promise<{ buffer: Buffer; fileName: string }> {
    const app = await this.prisma.application.findFirst({ where: { id, userId, deletedAt: null }, include: { job: { select: { title: true, companyName: true } }, documents: { where: { id: documentId } } } });
    const doc = app?.documents[0];
    if (!app || !doc) throw new NotFoundException('Document not found');
    if (!doc.content) throw new BadRequestException('This document has no content to export.');
    const kind = doc.type === 'RESUME' ? 'resume' : doc.type === 'COVER_LETTER' ? 'cover-letter' : 'document';
    return { buffer: await textToDocx(doc.content, kind), fileName: `${safeFileName(`${kind}-${app.job.companyName}-${app.job.title}`)}.docx` };
  }

  async exportCsv(userId: string): Promise<string> {
    const items = await this.list(userId);
    return toCsv(
      ['Job title', 'Company', 'Location', 'Platform', 'Stage', 'Mode', 'Match score', 'Verification', 'Applied at', 'Follow up', 'Recruiter', 'Application URL', 'Created by', 'Updated'],
      items.map((a) => [a.jobTitle, a.companyName, a.location, a.platform, a.stage, a.mode, a.score, a.verificationStatus, a.appliedAt, a.followUpAt, a.recruiterName, a.applicationUrl, a.createdBy, a.updatedAt]),
    );
  }

  /** Automation-created applications in the last day / week (limits only count automation's work). */
  async automationCounts(userId: string): Promise<{ today: number; week: number }> {
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const [today, week] = await Promise.all([
      this.prisma.application.count({ where: { userId, createdBy: 'AUTOMATION', createdAt: { gte: dayStart } } }),
      this.prisma.application.count({ where: { userId, createdBy: 'AUTOMATION', createdAt: { gte: new Date(Date.now() - 7 * 86_400_000) } } }),
    ]);
    return { today, week };
  }

  // ---------------- internals ----------------

  private async find(userId: string, id: string) {
    const app = await this.prisma.application.findFirst({ where: { id, userId, deletedAt: null } });
    if (!app) throw new NotFoundException('Application not found');
    return app;
  }

  private async transition(userId: string, app: { id: string; stage: ApplicationStage }, to: ApplicationStage, note: string | null, extra: Prisma.ApplicationUpdateInput = {}): Promise<void> {
    if (CLOSED.includes(app.stage) && ['AWAITING_APPROVAL', 'READY_TO_APPLY'].includes(to)) throw new ConflictException('This application is closed.');
    // Optimistic concurrency: the stage must still be what we read.
    const r = await this.prisma.application.updateMany({ where: { id: app.id, userId, stage: app.stage }, data: { stage: to, ...(extra as Prisma.ApplicationUpdateManyMutationInput) } });
    if (r.count === 0) throw new ConflictException('This application changed meanwhile; refresh and retry.');
    await this.prisma.applicationEvent.create({ data: { applicationId: app.id, fromStage: app.stage, toStage: to, source: 'USER', note } });
  }
}

function toListItem(r: ListRow): ApplicationListItem {
  return {
    id: r.id,
    jobId: r.jobId,
    jobTitle: r.job.title,
    companyName: r.job.companyName,
    location: r.job.location,
    platform: r.platform,
    stage: r.stage,
    mode: r.mode,
    score: r.job.match?.overallScore ?? null,
    verificationStatus: (r.job.verifications[0]?.status as VerificationStatus | undefined) ?? null,
    applicationUrl: r.applicationUrl,
    appliedAt: r.appliedAt?.toISOString() ?? null,
    followUpAt: r.followUpAt?.toISOString() ?? null,
    createdBy: r.createdBy === 'AUTOMATION' ? 'AUTOMATION' : 'USER',
    recruiterName: r.recruiter?.name ?? null,
    resumeVersionLabel: r.resumeVersion?.label ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export function toRecruiter(r: Prisma.RecruiterGetPayload<{ include: { company: { select: { name: true } }; _count: { select: { applications: true } } } }>): RecruiterInfo {
  return {
    id: r.id,
    name: r.name,
    title: r.title,
    email: r.email,
    phone: r.phone,
    profileUrl: r.profileUrl,
    companyName: r.company?.name ?? null,
    source: r.source,
    notes: r.notes,
    applicationCount: r._count.applications,
    createdAt: r.createdAt.toISOString(),
  };
}

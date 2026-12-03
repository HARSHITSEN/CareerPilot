import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { EvidenceItem, JobVerificationInfo, ScamRiskLevel, ScamSignal, VerificationStatus } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { htmlToText } from '../job-sources/html';
import { safeFetch, SafeFetchError } from '../job-sources/safe-fetch';
import { PrismaService } from '../prisma/prisma.service';
import { assessGhost, EXPIRED_PHRASES, GhostSignals, safeToAutoApply } from './ghost-detector';
import { detectScam } from './scam-detector';

const OFFICIAL_SOURCES = new Set(['greenhouse', 'lever', 'ashby']);
const SIGN_IN_HOSTS = /(^|\.)(linkedin\.com|naukri\.com|indeed\.(com|co\.in)|glassdoor\.(com|co\.in)|foundit\.in|wellfound\.com)$/i;

type UrlCheck = NonNullable<GhostSignals['urlCheck']>;
type VerificationRow = Prisma.JobVerificationGetPayload<{ include: { job: { include: { source: true } } } }>;

interface StoredEvidence {
  items: EvidenceItem[];
  scamSignals: ScamSignal[];
}

@Injectable()
export class VerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Re-assesses a job and stores the result as a new verification record (history is kept).
   * checkUrl performs one polite request to the job's own link (skipped for sign-in sites).
   */
  async verifyJob(userId: string, jobId: string, opts: { checkUrl?: boolean; listedOnOfficialBoardAt?: Date | null; knownUrlCheck?: UrlCheck; removedFromOfficialBoard?: boolean } = {}): Promise<JobVerificationInfo> {
    const job = await this.prisma.job.findFirst({ where: { id: jobId, userId }, include: { source: true, description: true } });
    if (!job) throw new NotFoundException('Job not found');
    const now = new Date();
    const text = job.description?.sanitizedText ?? '';
    const officialSource = OFFICIAL_SOURCES.has(job.source.key);
    const link = job.applyUrl || job.url || null;

    // Removed from the official board: its feed ran successfully after the job was last seen.
    let removed = opts.removedFromOfficialBoard ?? false;
    let listedAt = opts.listedOnOfficialBoardAt ?? null;
    if (officialSource && job.feedId && !removed && !listedAt) {
      const feed = await this.prisma.jobFeed.findFirst({ where: { id: job.feedId, userId }, select: { lastSuccessAt: true } });
      removed = !!feed?.lastSuccessAt && feed.lastSuccessAt.getTime() - job.lastSeenAt.getTime() > 60_000;
      listedAt ??= removed ? null : job.lastSeenAt;
    }

    let urlCheck: UrlCheck | null = opts.knownUrlCheck ?? null;
    if (!urlCheck && link && opts.checkUrl && !officialSource) urlCheck = await this.checkUrl(link);

    const [duplicates, reposts] = await Promise.all([
      job.description
        ? this.prisma.job.count({ where: { userId, deletedAt: null, id: { not: job.id }, description: { contentHash: job.description.contentHash }, NOT: { companyName: { equals: job.companyName, mode: 'insensitive' } } } })
        : Promise.resolve(0),
      this.prisma.job.count({
        where: { userId, id: { not: job.id }, companyName: { equals: job.companyName, mode: 'insensitive' }, title: { equals: job.title, mode: 'insensitive' }, discoveredAt: { gte: new Date(now.getTime() - 120 * 86_400_000) } },
      }),
    ]);

    const scam = detectScam({ text, companyName: job.companyName, urls: [job.url, job.applyUrl].filter((u): u is string => !!u), salaryMaxLpa: job.salaryMaxLpa === null ? null : Number(job.salaryMaxLpa), experienceMinMonths: job.experienceMinMonths });
    const result = assessGhost({
      now,
      postedAt: job.postedAt,
      discoveredAt: job.discoveredAt,
      validThrough: job.validThrough,
      officialSource,
      listedOnOfficialBoardAt: listedAt,
      removedFromOfficialBoard: removed,
      urlCheck,
      duplicateTextOtherCompanies: duplicates,
      repostCount: reposts,
      descriptionLength: text.length,
      scamRisk: scam.risk,
    });
    const evidence: StoredEvidence = { items: result.evidence, scamSignals: scam.signals };
    const row = await this.prisma.jobVerification.create({
      data: {
        userId,
        jobId: job.id,
        status: result.status,
        confidence: result.confidence,
        scamRisk: scam.risk,
        evidence: evidence as unknown as Prisma.InputJsonValue,
        reasons: result.reasons,
        sourceUrls: [link, ...(urlCheck?.url && urlCheck.url !== link ? [urlCheck.url] : [])].filter((u): u is string => !!u),
      },
      include: { job: { include: { source: true } } },
    });
    if (result.status === 'CLOSED' || result.status === 'EXPIRED') {
      await this.prisma.job.update({ where: { id: job.id }, data: { status: 'ARCHIVED' } });
    }
    return this.toInfo(row, await this.minConfidence(userId));
  }

  private async checkUrl(url: string): Promise<UrlCheck> {
    let host = '';
    try {
      host = new URL(url).hostname;
    } catch {
      return { status: null, ok: false, expiredText: null, skippedReason: 'The job link is not a valid URL.', url };
    }
    // Adzuna links are click-tracked redirects: never fetched automatically (being in Adzuna's latest results is the signal).
    if (/(^|\.)adzuna\.[a-z.]+$/i.test(host)) {
      return { status: null, ok: false, expiredText: null, skippedReason: 'Adzuna listing - open the link to see the original posting.', url };
    }
    if (SIGN_IN_HOSTS.test(host)) {
      return { status: null, ok: false, expiredText: null, skippedReason: `${host.replace(/^www\./, '')} requires signing in, so the link can't be checked automatically. Open it to confirm the job is still open.`, url };
    }
    try {
      const page = await safeFetch(url);
      const text = htmlToText(page.body.slice(0, 200_000)).slice(0, 20_000);
      const expired = text.match(EXPIRED_PHRASES);
      return { status: page.status, ok: page.status >= 200 && page.status < 300, expiredText: expired ? expired[0] : null, skippedReason: null, url: page.url };
    } catch (e) {
      return { status: null, ok: false, expiredText: null, skippedReason: e instanceof SafeFetchError ? null : null, url };
    }
  }

  async latest(userId: string, jobId: string): Promise<JobVerificationInfo | null> {
    const row = await this.prisma.jobVerification.findFirst({ where: { userId, jobId }, orderBy: { checkedAt: 'desc' }, include: { job: { include: { source: true } } } });
    return row ? this.toInfo(row, await this.minConfidence(userId)) : null;
  }

  async list(userId: string, status?: VerificationStatus): Promise<JobVerificationInfo[]> {
    const jobs = await this.prisma.job.findMany({
      where: { userId, deletedAt: null, isDemo: false },
      include: { source: true, verifications: { orderBy: { checkedAt: 'desc' }, take: 1 } },
      orderBy: { discoveredAt: 'desc' },
      take: 300,
    });
    const min = await this.minConfidence(userId);
    return jobs
      .filter((j) => j.verifications.length)
      .map((j) => this.toInfo({ ...j.verifications[0]!, job: j }, min))
      .filter((v) => !status || v.status === status);
  }

  /** Verifies jobs never checked or checked more than 24h ago (max 25 per call, to stay polite). */
  async verifyPending(userId: string): Promise<{ checked: number; byStatus: Record<string, number> }> {
    const cutoff = new Date(Date.now() - 86_400_000);
    const jobs = await this.prisma.job.findMany({
      where: { userId, deletedAt: null, isDemo: false, status: 'ACTIVE', NOT: { verifications: { some: { checkedAt: { gte: cutoff } } } } },
      select: { id: true },
      orderBy: { discoveredAt: 'desc' },
      take: 25,
    });
    const byStatus: Record<string, number> = {};
    for (const j of jobs) {
      const v = await this.verifyJob(userId, j.id, { checkUrl: true });
      byStatus[v.status] = (byStatus[v.status] ?? 0) + 1;
    }
    await this.audit.record({ userId, action: 'verification.run', source: 'USER', result: 'SUCCESS', metadata: { checked: jobs.length, byStatus } });
    return { checked: jobs.length, byStatus };
  }

  /** User override of the classification. Requires explicit confirmation and a reason; evidence is kept. */
  async override(userId: string, jobId: string, status: VerificationStatus, reason: string): Promise<JobVerificationInfo> {
    const last = await this.prisma.jobVerification.findFirst({ where: { userId, jobId }, orderBy: { checkedAt: 'desc' } });
    if (!last) throw new BadRequestException('Run a verification before overriding it.');
    const row = await this.prisma.jobVerification.create({
      data: { userId, jobId, status, confidence: last.confidence, scamRisk: last.scamRisk, evidence: last.evidence as Prisma.InputJsonValue, reasons: [`Manually set to ${status.toLowerCase().replace('_', ' ')}: ${reason}`, ...last.reasons], sourceUrls: last.sourceUrls, overriddenByUser: true, overrideReason: reason },
      include: { job: { include: { source: true } } },
    });
    await this.audit.record({ userId, action: 'verification.override', source: 'USER', result: 'SUCCESS', approvalStatus: 'USER_CONFIRMED', metadata: { jobId, from: last.status, to: status, reason } });
    return this.toInfo(row, await this.minConfidence(userId));
  }

  private async minConfidence(userId: string): Promise<number> {
    const c = await this.prisma.automationConfig.findUnique({ where: { userId }, select: { minVerificationConfidence: true } });
    return c?.minVerificationConfidence ?? 70;
  }

  private toInfo(r: VerificationRow, minConfidence: number): JobVerificationInfo {
    const ev = (r.evidence as unknown as StoredEvidence | null) ?? { items: [], scamSignals: [] };
    const scamRisk = r.scamRisk as ScamRiskLevel;
    return {
      jobId: r.jobId,
      jobTitle: r.job.title,
      companyName: r.job.companyName,
      sourceName: r.job.source.name,
      status: r.status,
      confidence: r.confidence,
      scamRisk,
      scamSignals: ev.scamSignals ?? [],
      evidence: ev.items ?? [],
      reasons: r.reasons,
      sourceUrls: r.sourceUrls,
      overriddenByUser: r.overriddenByUser,
      overrideReason: r.overrideReason,
      // A user override never unlocks automation for high-risk scam signals.
      safeToAutoApply: safeToAutoApply(r.status, scamRisk, r.confidence, minConfidence),
      checkedAt: r.checkedAt.toISOString(),
    };
  }
}

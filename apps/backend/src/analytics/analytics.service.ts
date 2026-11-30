import { Injectable } from '@nestjs/common';
import type { DashboardSummary, WeeklyPoint } from '@careerpilot/shared-types';
import { PrismaService } from '../prisma/prisma.service';

const WEEKS = 8;
const RESPONSE_STAGES = ['RESPONSE_RECEIVED', 'ASSESSMENT', 'INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED', 'OFFER_RECEIVED', 'REJECTED'] as const;
const PIPELINE_ORDER = ['DISCOVERED', 'SHORTLISTED', 'READY_TO_APPLY', 'AWAITING_APPROVAL', 'APPLIED', 'RESPONSE_RECEIVED', 'INTERVIEW_SCHEDULED', 'OFFER_RECEIVED'] as const;

/**
 * Dashboard analytics computed from real rows only. Demo rows (isDemo) are excluded.
 * Empty databases produce zeros, never placeholder numbers.
 */
@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(userId: string, now = new Date()): Promise<DashboardSummary> {
    const real = { userId, isDemo: false };
    const since = startOfWeek(addDays(now, -7 * (WEEKS - 1)));

    const [
      jobsDiscovered,
      verifiedJobs,
      suspiciousBlocked,
      applicationsSubmitted,
      awaitingApproval,
      recruiterResponses,
      interviewsScheduled,
      offersReceived,
      rejected,
      appliedRecent,
      matches,
      byPlatform,
      byStage,
      minMatch,
    ] = await Promise.all([
      this.prisma.job.count({ where: { ...real, deletedAt: null } }),
      this.prisma.job.count({ where: { ...real, verifications: { some: { status: 'VERIFIED' } } } }),
      this.prisma.job.count({ where: { ...real, verifications: { some: { OR: [{ status: 'SUSPICIOUS' }, { scamRisk: { in: ['HIGH', 'CRITICAL'] } }] } } } }),
      this.prisma.application.count({ where: { ...real, appliedAt: { not: null } } }),
      this.prisma.application.count({ where: { ...real, stage: 'AWAITING_APPROVAL' } }),
      this.prisma.application.count({ where: { ...real, stage: { in: [...RESPONSE_STAGES] } } }),
      this.prisma.interview.count({ where: { userId, status: 'SCHEDULED', scheduledStart: { gte: now } } }),
      this.prisma.application.count({ where: { ...real, stage: 'OFFER_RECEIVED' } }),
      this.prisma.application.count({ where: { ...real, stage: 'REJECTED' } }),
      this.prisma.application.findMany({ where: { ...real, appliedAt: { gte: since } }, select: { appliedAt: true } }),
      this.prisma.jobMatch.findMany({ where: { userId, job: { isDemo: false } }, select: { overallScore: true } }),
      this.prisma.application.groupBy({ by: ['platform', 'stage'], where: { ...real, appliedAt: { not: null } }, _count: { _all: true } }),
      this.prisma.application.groupBy({ by: ['stage'], where: real, _count: { _all: true } }),
      this.prisma.jobPreference.findUnique({ where: { userId }, select: { minMatchScore: true } }),
    ]);

    const threshold = minMatch?.minMatchScore ?? 60;
    const matchingJobs = matches.filter((m) => m.overallScore >= threshold).length;

    const platformMap = new Map<string, { applications: number; responses: number }>();
    for (const row of byPlatform) {
      const p = platformMap.get(row.platform) ?? { applications: 0, responses: 0 };
      p.applications += row._count._all;
      if ((RESPONSE_STAGES as readonly string[]).includes(row.stage)) p.responses += row._count._all;
      platformMap.set(row.platform, p);
    }
    const stageCounts = new Map(byStage.map((s) => [s.stage as string, s._count._all]));

    const metrics = {
      jobsDiscovered,
      verifiedJobs,
      matchingJobs,
      applicationsSubmitted,
      awaitingApproval,
      recruiterResponses,
      interviewsScheduled,
      offersReceived,
      rejected,
      suspiciousBlocked,
    };

    return {
      metrics,
      applicationsPerWeek: weeklySeries(appliedRecent.map((a) => a.appliedAt as Date), since, WEEKS),
      matchDistribution: bucketScores(matches.map((m) => m.overallScore)),
      platformPerformance: [...platformMap.entries()].map(([platform, v]) => ({ platform, ...v })),
      pipeline: PIPELINE_ORDER.map((stage) => ({ stage, count: stageCounts.get(stage) ?? 0 })),
      hasAnyData: Object.values(metrics).some((v) => v > 0),
      generatedAt: now.toISOString(),
    };
  }
}

/** Monday 00:00 UTC of the week containing d. */
export function startOfWeek(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (x.getUTCDay() + 6) % 7;
  return addDays(x, -dow);
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

export function weeklySeries(dates: Date[], since: Date, weeks: number): WeeklyPoint[] {
  const points = Array.from({ length: weeks }, (_, i) => ({ weekStart: addDays(since, i * 7).toISOString().slice(0, 10), value: 0 }));
  for (const d of dates) {
    const idx = Math.floor((startOfWeek(d).getTime() - since.getTime()) / (7 * 86_400_000));
    if (idx >= 0 && idx < weeks) points[idx]!.value++;
  }
  return points;
}

export function bucketScores(scores: number[]): { bucket: string; count: number }[] {
  const buckets = ['0-39', '40-59', '60-74', '75-89', '90-100'];
  const counts = [0, 0, 0, 0, 0];
  for (const s of scores) {
    const i = s < 40 ? 0 : s < 60 ? 1 : s < 75 ? 2 : s < 90 ? 3 : 4;
    counts[i]!++;
  }
  return buckets.map((bucket, i) => ({ bucket, count: counts[i]! }));
}

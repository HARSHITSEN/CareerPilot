import { Injectable } from '@nestjs/common';
import type { AnalyticsReport, RateRow } from '@careerpilot/shared-types';
import { PrismaService } from '../prisma/prisma.service';
import { bucket, median, rate } from './career-math';

const RESPONDED = ['RESPONSE_RECEIVED', 'ASSESSMENT', 'INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED', 'OFFER_RECEIVED', 'REJECTED', 'RECRUITER_CONTACTED'];
const INTERVIEWING = ['ASSESSMENT', 'INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED', 'OFFER_RECEIVED'];
const PLATFORM_LABEL: Record<string, string> = { career_pages: 'Company career pages', linkedin: 'LinkedIn', naukri: 'Naukri', indeed: 'Indeed', foundit: 'Foundit', wellfound: 'Wellfound', glassdoor: 'Glassdoor', manual: 'Added by you' };
const MIN_SAMPLE = 3;
const WEEKS = 12;

/** Deep analytics computed only from your own records. Small samples are reported as null, never extrapolated. */
@Injectable()
export class InsightsService {
  constructor(private readonly prisma: PrismaService) {}

  async report(userId: string, now = new Date()): Promise<AnalyticsReport> {
    const since = mondayOf(new Date(now.getTime() - (WEEKS - 1) * 7 * 86_400_000));
    const [apps, jobs, mocks, emails] = await Promise.all([
      this.prisma.application.findMany({
        where: { userId, isDemo: false, deletedAt: null },
        select: { id: true, platform: true, stage: true, createdBy: true, appliedAt: true, resumeVersion: { select: { label: true } }, events: { select: { toStage: true, createdAt: true, source: true }, orderBy: { createdAt: 'asc' } } },
      }),
      this.prisma.job.findMany({ where: { userId, isDemo: false, deletedAt: null }, select: { discoveredAt: true, salaryMinLpa: true, salaryMaxLpa: true, match: { select: { overallScore: true } } } }),
      this.prisma.mockInterview.findMany({ where: { userId, status: 'COMPLETED', overallScore: { not: null } }, select: { completedAt: true, topic: true, overallScore: true }, orderBy: { completedAt: 'asc' }, take: 50 }),
      this.prisma.emailMessage.groupBy({ by: ['direction', 'category', 'status'], where: { userId }, _count: { _all: true } }),
    ]);

    const applied = apps.filter((a) => a.appliedAt);
    const responded = applied.filter((a) => RESPONDED.includes(a.stage));
    const interviewing = applied.filter((a) => INTERVIEWING.includes(a.stage));
    const offers = applied.filter((a) => a.stage === 'OFFER_RECEIVED');
    const rejected = applied.filter((a) => a.stage === 'REJECTED');
    const enough = applied.length >= MIN_SAMPLE;

    // Days from applying to the first response-type stage change (email-detected or manual).
    const responseDays = applied
      .map((a) => {
        const ev = a.events.find((e) => RESPONDED.includes(e.toStage) && e.createdAt >= a.appliedAt!);
        return ev ? (ev.createdAt.getTime() - a.appliedAt!.getTime()) / 86_400_000 : null;
      })
      .filter((d): d is number => d !== null)
      .map((d) => Math.round(d * 10) / 10);

    const rows = (key: (a: (typeof applied)[number]) => string, label: (k: string) => string): RateRow[] => {
      const groups = new Map<string, typeof applied>();
      for (const a of applied) groups.set(key(a), [...(groups.get(key(a)) ?? []), a]);
      return [...groups.entries()]
        .map(([k, list]) => {
          const r = list.filter((a) => RESPONDED.includes(a.stage)).length;
          const i = list.filter((a) => INTERVIEWING.includes(a.stage)).length;
          const small = list.length < MIN_SAMPLE;
          return { key: k, label: label(k), applications: list.length, responses: r, interviews: i, offers: list.filter((a) => a.stage === 'OFFER_RECEIVED').length, responseRate: small ? null : rate(r, list.length), interviewRate: small ? null : rate(i, list.length) };
        })
        .sort((a, b) => b.applications - a.applications);
    };

    const weekly = Array.from({ length: WEEKS }, (_, i) => {
      const start = new Date(since.getTime() + i * 7 * 86_400_000);
      const end = new Date(start.getTime() + 7 * 86_400_000);
      const inWeek = (d: Date | null | undefined) => !!d && d >= start && d < end;
      return {
        weekStart: start.toISOString().slice(0, 10),
        discovered: jobs.filter((j) => inWeek(j.discoveredAt)).length,
        applied: applied.filter((a) => inWeek(a.appliedAt)).length,
        responses: apps.reduce((n, a) => n + a.events.filter((e) => RESPONDED.includes(e.toStage) && inWeek(e.createdAt)).length, 0),
      };
    });

    const salaries = jobs.map((j) => (j.salaryMaxLpa !== null ? Number(j.salaryMaxLpa) : j.salaryMinLpa !== null ? Number(j.salaryMinLpa) : null)).filter((v): v is number => v !== null);
    const byCategory: Record<string, number> = {};
    let received = 0;
    let sent = 0;
    for (const e of emails) {
      if (e.direction === 'INBOUND') {
        received += e._count._all;
        byCategory[e.category] = (byCategory[e.category] ?? 0) + e._count._all;
      } else if (e.status === 'SENT') sent += e._count._all;
    }

    const funnel = { applied: applied.length, responded: responded.length, interviewing: interviewing.length, offers: offers.length, rejected: rejected.length, responseRate: enough ? rate(responded.length, applied.length) : null, interviewRate: enough ? rate(interviewing.length, applied.length) : null, offerRate: enough ? rate(offers.length, applied.length) : null };
    const lastWeek = weekly[weekly.length - 1]!;
    const prevWeek = weekly[weekly.length - 2]!;
    const byPlatform = rows((a) => a.platform, (k) => PLATFORM_LABEL[k] ?? k);
    const best = byPlatform.filter((r) => r.responseRate !== null).sort((a, b) => b.responseRate! - a.responseRate!)[0];

    const weeklyReport = [
      `This week: ${lastWeek.discovered} job(s) discovered, ${lastWeek.applied} application(s) sent, ${lastWeek.responses} response(s) (last week: ${prevWeek.discovered}, ${prevWeek.applied}, ${prevWeek.responses}).`,
      applied.length ? `Overall: ${applied.length} applied, ${responded.length} responded, ${interviewing.length} reached interviews, ${offers.length} offer(s).` : 'No applications marked as applied yet - the funnel fills in as you apply.',
      funnel.responseRate !== null ? `Response rate ${funnel.responseRate}%${median(responseDays) !== null ? `, typically after ${median(responseDays)} day(s)` : ''}.` : `Rates appear after ${MIN_SAMPLE} applications.`,
      best ? `Best-responding source: ${best.label} (${best.responseRate}% of ${best.applications}).` : '',
      mocks.length ? `Mock interviews: latest score ${mocks[mocks.length - 1]!.overallScore}/100 across ${mocks.length} session(s).` : 'Try a mock interview to track your preparation.',
    ].filter(Boolean);

    const notes = [`Rates are shown only for groups with at least ${MIN_SAMPLE} applications.`, 'Time to response uses the date the response was recorded (detected email or manual stage change).'];

    return {
      generatedAt: now.toISOString(),
      funnel,
      medianDaysToResponse: median(responseDays),
      byPlatform,
      byResumeVersion: rows((a) => a.resumeVersion?.label ?? 'none', (k) => (k === 'none' ? 'No tailored version' : k)),
      bySource: rows((a) => (a.createdBy === 'AUTOMATION' ? 'AUTOMATION' : 'USER'), (k) => (k === 'AUTOMATION' ? 'Prepared by automation' : 'Prepared or tracked by you')),
      matchScoreDistribution: bucket(jobs.map((j) => j.match?.overallScore).filter((s): s is number => s !== undefined), [0, 40, 60, 75, 90, 100]),
      salaryDistribution: salaries.length ? bucket(salaries, [0, 6, 12, 20, 30, 50, 1000]).map((b) => ({ ...b, label: b.label === '50-1000' ? '50+ LPA' : `${b.label} LPA` })) : [],
      weekly,
      mockScores: mocks.map((m) => ({ date: m.completedAt!.toISOString(), topic: m.topic, score: m.overallScore! })),
      emails: { received, sent, byCategory },
      weeklyReport,
      notes,
    };
  }

  async csv(userId: string): Promise<string> {
    const r = await this.report(userId);
    const lines = [['Section', 'Group', 'Applications', 'Responses', 'Interviews', 'Offers', 'Response rate %', 'Interview rate %']];
    for (const [section, list] of [['Platform', r.byPlatform], ['Resume version', r.byResumeVersion], ['Prepared by', r.bySource]] as const) {
      for (const row of list) lines.push([section, row.label, String(row.applications), String(row.responses), String(row.interviews), String(row.offers), row.responseRate === null ? '' : String(row.responseRate), row.interviewRate === null ? '' : String(row.interviewRate)]);
    }
    lines.push([]);
    lines.push(['Week starting', 'Discovered', 'Applied', 'Responses']);
    for (const w of r.weekly) lines.push([w.weekStart, String(w.discovered), String(w.applied), String(w.responses)]);
    const cell = (v: string) => {
      const s = /^[=+\-@]/.test(v) ? `'${v}` : v;
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    return lines.map((l) => l.map(cell).join(',')).join('\r\n') + '\r\n';
  }
}

function mondayOf(d: Date): Date {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7));
  return x;
}

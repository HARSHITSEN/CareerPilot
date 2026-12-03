import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { AssistedPresetLinks, DiscoveryFeedResult, DiscoveryRunResult, JobDetail, JobFeedInfo, JobFilters, JobListItem, JobListQuery, JobMatchResult, Paginated } from '@careerpilot/shared-types';
import { FeedProvider, Prisma } from '../generated/prisma/client';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { MatchingService, sanitizeJobText, toResult } from '../job-matching/matching.service';
import { tokens } from '../job-matching/match-engine';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { makeRelevance } from './relevance';
import { buildAssistedLinks } from './assisted-search';
import { type FeedCredentials, fetchFeed, parseAdzunaSearch, parseBoardInput } from './feeds';
import { AdzunaKeyService } from './adzuna-key.service';
import { extractJobPosting, SourceJob } from './jsonld';
import type { JobSourceKey } from './job-sources.service';
import { safeFetch, SafeFetchError } from './safe-fetch';
import { EXPIRED_PHRASES } from '../job-intelligence/ghost-detector';
import { VerificationService } from '../job-intelligence/verification.service';
import { htmlToText } from './html';

const MAX_FEEDS = 30;
const MAX_JOBS_PER_FEED = 60;
const MIN_RUN_INTERVAL_MS = 2 * 60_000;
const PROVIDER_SOURCE: Record<FeedProvider, JobSourceKey> = { GREENHOUSE: 'greenhouse', LEVER: 'lever', ASHBY: 'ashby', REMOTIVE: 'remotive', ADZUNA: 'adzuna' };
/** A company's own board: a job missing from it has been removed by the company. Search feeds (Remotive, Adzuna) are not. */
const isCompanyBoard = (p: FeedProvider) => p === 'GREENHOUSE' || p === 'LEVER' || p === 'ASHBY';
const SEARCH_LABEL: Partial<Record<FeedProvider, string>> = { REMOTIVE: 'Remotive', ADZUNA: 'Adzuna India' };
const BLOCKED_HOSTS = /(^|\.)(linkedin\.com|naukri\.com|indeed\.(com|co\.in)|glassdoor\.(com|co\.in))$/i;

type JobRow = Prisma.JobGetPayload<{ include: { source: true; match: true; description: true } }>;

@Injectable()
export class DiscoveryService {
  private readonly logger = new Logger(DiscoveryService.name);
  private readonly lastRun = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly matching: MatchingService,
    private readonly audit: AuditLogService,
    private readonly notifications: NotificationsService,
    private readonly verification: VerificationService,
    private readonly adzunaKeys: AdzunaKeyService,
  ) {}

  // ---------------- feeds ----------------

  async listFeeds(userId: string): Promise<JobFeedInfo[]> {
    const rows = await this.prisma.jobFeed.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } });
    return rows.map(toFeed);
  }

  /** Adds a company board (token or careers URL), a Remotive search or an Adzuna India search. Verified by fetching it once. */
  async addFeed(userId: string, input: { provider?: FeedProvider; token: string; label?: string }): Promise<JobFeedInfo> {
    let provider = input.provider;
    let token = input.token.trim();
    const parsed = parseBoardInput(token);
    if (parsed) ({ provider, token } = parsed);
    if (!provider) throw new BadRequestException('Choose the board type, or paste a boards.greenhouse.io / jobs.lever.co / jobs.ashbyhq.com link.');
    if (isCompanyBoard(provider) && !/^[\w.-]{1,80}$/.test(token)) throw new BadRequestException('That board name contains invalid characters.');
    if (provider === 'REMOTIVE' && (token.length < 2 || token.length > 80)) throw new BadRequestException('Enter a short search such as "angular".');
    if (provider === 'ADZUNA') {
      token = token.replace(/\s+/g, ' ').replace(/\s*@\s*/, ' @ ');
      const { what, where } = parseAdzunaSearch(token);
      if (what.length < 2 || what.length > 80 || (where?.length ?? 0) > 60) throw new BadRequestException('Enter a search such as "angular developer" or "angular developer @ Delhi".');
    }
    const creds: FeedCredentials = provider === 'ADZUNA' ? { adzuna: await this.adzunaKeys.key(userId) } : {};
    if (provider === 'ADZUNA' && !creds.adzuna) throw new BadRequestException('Add your free Adzuna API key first (developer.adzuna.com), then add the search.');
    if ((await this.prisma.jobFeed.count({ where: { userId } })) >= MAX_FEEDS) throw new BadRequestException(`Up to ${MAX_FEEDS} sources are allowed.`);
    if (await this.prisma.jobFeed.findUnique({ where: { userId_provider_token: { userId, provider, token } } })) throw new ConflictException('This source is already added.');

    let company: string | null = null;
    let count = 0;
    try {
      const r = await fetchFeed(provider, token, creds);
      company = r.company;
      count = r.jobs.length;
    } catch (e) {
      throw new BadRequestException(e instanceof SafeFetchError ? `Could not verify this source: ${e.message}` : 'Could not verify this source.');
    }
    const label = (input.label?.trim() || (SEARCH_LABEL[provider] ? `${SEARCH_LABEL[provider]}: ${token}` : `${company ?? token} (${provider.toLowerCase()})`)).slice(0, 120);
    const row = await this.prisma.jobFeed.create({ data: { userId, provider, token, label, lastFound: count } });
    await this.audit.record({ userId, action: 'job_feed.added', source: 'USER', result: 'SUCCESS', metadata: { provider, token } });
    return toFeed(row);
  }

  async updateFeed(userId: string, id: string, patch: { enabled?: boolean; label?: string }): Promise<JobFeedInfo> {
    await this.findFeed(userId, id);
    const row = await this.prisma.jobFeed.update({ where: { id }, data: { ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}), ...(patch.label ? { label: patch.label.trim().slice(0, 120) } : {}) } });
    return toFeed(row);
  }

  async deleteFeed(userId: string, id: string): Promise<void> {
    await this.findFeed(userId, id);
    await this.prisma.jobFeed.delete({ where: { id } });
  }

  // ---------------- discovery run ----------------

  async run(userId: string, opts: { feedIds?: string[]; trigger?: string; internal?: boolean } = {}): Promise<DiscoveryRunResult> {
    const last = this.lastRun.get(userId) ?? 0;
    // Scheduled pipeline runs are already spaced by the search frequency (>= 1 hour).
    if (!opts.internal && Date.now() - last < MIN_RUN_INTERVAL_MS && process.env['NODE_ENV'] !== 'test') {
      throw new HttpException('Discovery ran less than 2 minutes ago. Please wait a moment - sources rate-limit frequent requests.', HttpStatus.TOO_MANY_REQUESTS);
    }
    this.lastRun.set(userId, Date.now());
    const startedAt = new Date();
    const feeds = await this.prisma.jobFeed.findMany({ where: { userId, enabled: true, ...(opts.feedIds?.length ? { id: { in: opts.feedIds } } : {}) } });
    const execution = await this.prisma.automationExecution.create({ data: { userId, trigger: opts.trigger ?? 'DISCOVERY', status: 'RUNNING' } });
    const relevance = await this.relevance(userId);
    const creds: FeedCredentials = feeds.some((f) => f.provider === 'ADZUNA') ? { adzuna: await this.adzunaKeys.key(userId) } : {};
    const results: DiscoveryFeedResult[] = [];

    for (const feed of feeds) {
      const r: DiscoveryFeedResult = { feedId: feed.id, label: feed.label, fetched: 0, relevant: 0, created: 0, updated: 0, duplicates: 0, error: null };
      try {
        const { jobs, company } = await fetchFeed(feed.provider, feed.token, creds);
        r.fetched = jobs.length;
        const relevant = jobs.filter((j) => relevance(j)).slice(0, MAX_JOBS_PER_FEED);
        r.relevant = relevant.length;
        for (const j of relevant) {
          const outcome = await this.ingest(userId, PROVIDER_SOURCE[feed.provider], { ...j, company: j.company ?? company ?? feed.label.replace(/\s*\(.*\)$/, '') }, feed.id, isCompanyBoard(feed.provider));
          r[outcome]++;
        }
        const runStartedAt = startedAt;
        await this.prisma.jobFeed.update({ where: { id: feed.id }, data: { lastRunAt: new Date(), lastSuccessAt: new Date(), lastError: null, lastFound: r.relevant } });
        // Jobs this board listed before but not in this run were removed by the company -> re-verify (closed).
        const gone = await this.prisma.job.findMany({ where: { userId, feedId: feed.id, deletedAt: null, status: 'ACTIVE', lastSeenAt: { lt: runStartedAt } }, select: { id: true } });
        for (const g of gone) await this.verification.verifyJob(userId, g.id, { removedFromOfficialBoard: isCompanyBoard(feed.provider) });
      } catch (e) {
        r.error = e instanceof SafeFetchError ? e.message : 'Unexpected error while reading this source.';
        if (!(e instanceof SafeFetchError)) this.logger.error(`Feed ${feed.id} failed`, e instanceof Error ? e.stack : String(e));
        await this.prisma.jobFeed.update({ where: { id: feed.id }, data: { lastRunAt: new Date(), lastError: r.error } });
      }
      results.push(r);
    }

    const totals = results.reduce(
      (t, r) => ({ fetched: t.fetched + r.fetched, relevant: t.relevant + r.relevant, created: t.created + r.created, updated: t.updated + r.updated, duplicates: t.duplicates + r.duplicates, errors: t.errors + (r.error ? 1 : 0) }),
      { fetched: 0, relevant: 0, created: 0, updated: 0, duplicates: 0, errors: 0 },
    );
    const finishedAt = new Date();
    await this.prisma.automationExecution.update({
      where: { id: execution.id },
      data: {
        status: totals.errors && totals.errors === results.length && results.length ? 'FAILED' : 'SUCCEEDED',
        finishedAt,
        summary: `Discovery: ${totals.created} new, ${totals.updated} updated, ${totals.duplicates} duplicates skipped${totals.errors ? `, ${totals.errors} source error(s)` : ''}`,
        stats: { ...totals, feeds: results.length } as Prisma.InputJsonValue,
      },
    });
    await this.audit.record({ userId, action: 'discovery.run', source: opts.trigger === 'SCHEDULED' ? 'AUTOMATION' : 'USER', result: totals.errors ? 'FAILURE' : 'SUCCESS', metadata: totals });
    if (totals.created) {
      await this.notifications.create({ userId, type: 'discovery', severity: 'SUCCESS', title: `${totals.created} new job${totals.created === 1 ? '' : 's'} found`, body: `Discovery checked ${results.length} source(s). New jobs were scored against your profile.`, link: '/jobs' });
    }
    return { startedAt: startedAt.toISOString(), finishedAt: finishedAt.toISOString(), feeds: results, totals };
  }

  /** created | updated | duplicates (same description already stored under another identity) */
  private async ingest(userId: string, source: JobSourceKey, j: SourceJob, feedId: string | null, officialBoard: boolean): Promise<'created' | 'updated' | 'duplicates'> {
    const text = sanitizeJobText(j.description);
    if (text.length < 40) return 'duplicates';
    const contentHash = createHash('sha256').update(text).digest('hex');
    // Same text + same company = the same vacancy posted on several boards. (Same text at a
    // *different* company is kept and flagged later by ghost-job detection, not silently hidden.)
    const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/\(.*?\)/g, '').replace(/\b(pvt|ltd|private|limited|inc|corp|corporation|llp)\b/g, '').replace(/[^a-z0-9]/g, '');
    const { job, created, skipped } = await this.matching.upsertJob(userId, {
      description: j.description,
      title: j.title,
      company: j.company ?? undefined,
      location: j.location ?? undefined,
      url: j.url,
      applyUrl: j.applyUrl ?? undefined,
      externalId: j.externalId ?? undefined,
      postedAt: j.postedAt,
      validThrough: j.validThrough,
      feedId,
      source,
      overrides: { workMode: j.workMode, employmentType: j.employmentType, salaryMinLpa: j.salaryMinLpa, salaryMaxLpa: j.salaryMaxLpa } as never,
      skipIfDeleted: true,
    });
    if (skipped) return 'duplicates';
    // Another live job with identical text at the same company -> this one is a duplicate listing.
    const twin = (await this.prisma.jobDescription.findMany({ where: { contentHash, job: { userId, deletedAt: null, id: { not: job.id } } }, select: { job: { select: { companyName: true } } } })).find(
      (d) => norm(d.job.companyName) === norm(j.company),
    );
    if (twin) {
      await this.prisma.job.update({ where: { id: job.id }, data: { deletedAt: new Date() } });
      return 'duplicates';
    }
    await this.matching.computeMatch(userId, job.id, { useAi: false });
    // Fetched moments ago from the company's own board = positive evidence; no extra request needed.
    await this.verification.verifyJob(userId, job.id, { listedOnOfficialBoardAt: officialBoard ? new Date() : null });
    return created ? 'created' : 'updated';
  }

  /** Keeps a job only if it matches the user's target roles or enough of their skills. */
  private async relevance(userId: string): Promise<(j: SourceJob) => boolean> {
    const [profile, prefs, skills] = await Promise.all([
      this.prisma.userProfile.findUnique({ where: { userId }, select: { targetDesignation: true, currentDesignation: true } }),
      this.prisma.jobPreference.findUnique({ where: { userId }, select: { targetTitles: true, keywords: true } }),
      this.prisma.resumeSkill.findMany({ where: { userId }, select: { name: true } }),
    ]);
    const roleWords = new Set(
      [profile?.targetDesignation, profile?.currentDesignation, ...(prefs?.targetTitles ?? [])]
        .filter((t): t is string => !!t)
        .flatMap((t) => tokens(t.replace(/\b(senior|sr|junior|jr|lead|principal|staff)\b/gi, '')))
        .filter((w) => !['developer', 'engineer', 'software', 'manager'].includes(w)),
    );
    const keywords = (prefs?.keywords ?? []).map((k) => k.toLowerCase());
    return makeRelevance({ roleWords, keywords, skills: skills.map((s) => s.name) });
  }

  // ---------------- URL import ----------------

  async importUrl(userId: string, url: string, source: JobSourceKey = 'url_import'): Promise<JobMatchResult> {
    let host: string;
    try {
      host = new URL(url).hostname;
    } catch {
      throw new BadRequestException('That is not a valid link.');
    }
    if (BLOCKED_HOSTS.test(host)) {
      throw new BadRequestException(`${host.replace(/^www\./, '')} requires you to be signed in and doesn't allow automated reading. Open the job in your browser, copy the description, and use "Paste job" instead.`);
    }
    let page;
    try {
      page = await safeFetch(url);
    } catch (e) {
      throw new BadRequestException(e instanceof SafeFetchError ? e.message : 'Could not open that link.');
    }
    if (page.status >= 400) throw new BadRequestException(`The page returned HTTP ${page.status}. ${page.status === 404 || page.status === 410 ? 'The job may have been removed.' : 'It may require signing in.'}`);
    const posting = extractJobPosting(page.body, page.url);
    if (!posting) throw new BadRequestException('This page doesn\'t publish structured job data. Copy the job description and use "Paste job" instead.');
    if (posting.validThrough && posting.validThrough < new Date()) throw new BadRequestException(`This posting expired on ${posting.validThrough.toISOString().slice(0, 10)}.`);
    const { job } = await this.matching.upsertJob(userId, {
      description: posting.description,
      title: posting.title,
      company: posting.company ?? undefined,
      location: posting.location ?? undefined,
      url: posting.url,
      applyUrl: posting.applyUrl ?? undefined,
      externalId: posting.externalId ?? undefined,
      postedAt: posting.postedAt,
      validThrough: posting.validThrough,
      source,
      overrides: { workMode: posting.workMode, employmentType: posting.employmentType, salaryMinLpa: posting.salaryMinLpa, salaryMaxLpa: posting.salaryMaxLpa } as never,
    });
    await this.audit.record({ userId, action: 'job.imported_url', source: 'USER', result: 'SUCCESS', metadata: { jobId: job.id, host } });
    // The page was just fetched - reuse that as link-check evidence.
    const expired = htmlToText(page.body.slice(0, 200_000)).slice(0, 20_000).match(EXPIRED_PHRASES);
    await this.verification.verifyJob(userId, job.id, { knownUrlCheck: { status: page.status, ok: true, expiredText: expired ? expired[0] : null, skippedReason: null, url: page.url } });
    return this.matching.computeMatch(userId, job.id);
  }

  // ---------------- jobs feed ----------------

  async list(userId: string, q: JobListQuery): Promise<Paginated<JobListItem>> {
    const page = Math.max(1, q.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, q.pageSize ?? 30));
    const where: Prisma.JobWhereInput = {
      userId,
      deletedAt: null,
      isDemo: false,
      ...(q.source ? { source: { key: q.source } } : {}),
      ...(q.workMode ? { workMode: q.workMode } : {}),
      ...(q.shortlisted ? { shortlisted: true } : {}),
      ...(q.postedWithinDays ? { OR: [{ postedAt: { gte: new Date(Date.now() - q.postedWithinDays * 86_400_000) } }, { postedAt: null, discoveredAt: { gte: new Date(Date.now() - q.postedWithinDays * 86_400_000) } }] } : {}),
      ...(q.minScore ? { match: { is: { overallScore: { gte: q.minScore } } } } : {}),
      ...(q.q ? { AND: [{ OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { companyName: { contains: q.q, mode: 'insensitive' } }, { location: { contains: q.q, mode: 'insensitive' } }] }] } : {}),
    };
    const orderBy: Prisma.JobOrderByWithRelationInput[] = q.sort === 'recent' ? [{ discoveredAt: 'desc' }] : [{ match: { overallScore: 'desc' } }, { discoveredAt: 'desc' }];
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.job.findMany({ where, include: { source: true, match: true, description: false }, orderBy, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.job.count({ where }),
    ]);
    return { items: rows.map((r) => toListItem(r as unknown as JobRow)), total, page, pageSize };
  }

  async detail(userId: string, id: string): Promise<JobDetail> {
    const job = await this.prisma.job.findFirst({ where: { id, userId, deletedAt: null }, include: { source: true, match: true, description: true, applications: { where: { userId, deletedAt: null }, select: { id: true, stage: true }, take: 1 } } });
    if (!job) throw new NotFoundException('Job not found');
    return {
      ...toListItem(job),
      description: job.description?.sanitizedText ?? '',
      employmentType: job.employmentType,
      experienceMinMonths: job.experienceMinMonths,
      experienceMaxMonths: job.experienceMaxMonths,
      salaryRaw: job.salaryRaw,
      match: job.match ? toResult(job) : null,
      application: job.applications[0] ?? null,
    };
  }

  async update(userId: string, id: string, patch: { shortlisted?: boolean }): Promise<JobDetail> {
    const job = await this.prisma.job.findFirst({ where: { id, userId, deletedAt: null }, select: { id: true } });
    if (!job) throw new NotFoundException('Job not found');
    await this.prisma.job.update({ where: { id }, data: { ...(patch.shortlisted !== undefined ? { shortlisted: patch.shortlisted } : {}) } });
    await this.audit.record({ userId, action: patch.shortlisted ? 'job.shortlisted' : 'job.unshortlisted', source: 'USER', result: 'SUCCESS', metadata: { jobId: id } });
    return this.detail(userId, id);
  }

  // ---------------- assisted search ----------------

  async assistedLinks(userId: string, platform?: string): Promise<AssistedPresetLinks[]> {
    const presets = await this.prisma.jobSearchPreset.findMany({ where: { userId, ...(platform ? { OR: [{ platform }, { platform: null }] } : {}) }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
    return presets.map((p) => ({
      presetId: p.id,
      name: p.name,
      query: p.query,
      platform: p.platform,
      lastRunAt: p.lastRunAt?.toISOString() ?? null,
      links: buildAssistedLinks(p.query, (p.filters as Partial<JobFilters> | null) ?? {}, platform ?? p.platform),
    }));
  }

  /** Records that the user opened a saved search (search history / last-run timestamp). */
  async markPresetOpened(userId: string, presetId: string): Promise<void> {
    const res = await this.prisma.jobSearchPreset.updateMany({ where: { id: presetId, userId }, data: { lastRunAt: new Date(), lastSuccessAt: new Date() } });
    if (!res.count) throw new NotFoundException('Search strategy not found');
    await this.audit.record({ userId, action: 'assisted_search.opened', source: 'USER', result: 'SUCCESS', metadata: { presetId } });
  }

  quickLinks(query: string, filters: Partial<JobFilters>, platform?: string) {
    if (!query.trim()) throw new BadRequestException('Enter search keywords.');
    return buildAssistedLinks(query, filters, platform);
  }

  private async findFeed(userId: string, id: string) {
    const f = await this.prisma.jobFeed.findFirst({ where: { id, userId } });
    if (!f) throw new NotFoundException('Source not found');
    return f;
  }
}

function toFeed(r: Prisma.JobFeedGetPayload<object>): JobFeedInfo {
  return { id: r.id, provider: r.provider, token: r.token, label: r.label, enabled: r.enabled, lastRunAt: r.lastRunAt?.toISOString() ?? null, lastSuccessAt: r.lastSuccessAt?.toISOString() ?? null, lastError: r.lastError, lastFound: r.lastFound };
}

function toListItem(r: JobRow): JobListItem {
  return {
    id: r.id,
    title: r.title,
    companyName: r.companyName,
    location: r.location,
    workMode: r.workMode,
    salaryMinLpa: r.salaryMinLpa === null ? null : Number(r.salaryMinLpa),
    salaryMaxLpa: r.salaryMaxLpa === null ? null : Number(r.salaryMaxLpa),
    postedAt: r.postedAt?.toISOString() ?? null,
    discoveredAt: r.discoveredAt.toISOString(),
    sourceKey: r.source.key,
    sourceName: r.source.name,
    score: r.match?.overallScore ?? null,
    missingSkills: r.match?.missingSkills.length ?? 0,
    shortlisted: r.shortlisted,
    url: r.url || null,
    applyUrl: r.applyUrl,
  };
}

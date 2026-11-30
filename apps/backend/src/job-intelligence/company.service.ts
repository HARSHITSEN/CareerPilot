import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { CompanyDetail, CompanyReviewInfo, CompanySalaryPoint, CompanySummary, FactWithSource, VerificationStatus } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { decodeEntities } from '../job-sources/html';
import { safeFetch, safeFetchJson, SafeFetchError } from '../job-sources/safe-fetch';
import { PrismaService } from '../prisma/prisma.service';

type Provenance = Record<string, { source: string; url: string | null; retrievedAt: string; confidence: 'high' | 'medium' | 'low' }>;
type ReviewRow = Prisma.CompanyReviewGetPayload<object>;

/** Tests may point these at a fake server (NODE_ENV=test only). */
const wikiBase = () => (process.env['NODE_ENV'] === 'test' && process.env['WIKI_BASE']) || 'https://en.wikipedia.org';
const wikidataBase = () => (process.env['NODE_ENV'] === 'test' && process.env['WIKIDATA_BASE']) || 'https://www.wikidata.org';

const BUSINESS_WORDS = /\b(company|corporation|conglomerate|multinational|firm|business|enterprise|startup|provider|consultancy|bank|manufacturer|software|technology|services|retailer|platform|group|subsidiary)\b/i;

/**
 * Company intelligence from permitted sources only:
 *  - Wikipedia REST API + Wikidata (free, openly licensed, attributed)
 *  - the company's own website (public homepage metadata)
 *  - reviews / salary data points the user cites with a source link
 * Nothing is inferred or generated; missing facts are returned as null ("Insufficient data").
 */
@Injectable()
export class CompanyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  async list(userId: string): Promise<CompanySummary[]> {
    const companies = await this.prisma.company.findMany({
      where: { jobs: { some: { userId, deletedAt: null } } },
      include: { jobs: { where: { userId, deletedAt: null }, select: { match: { select: { overallScore: true } } } } },
      orderBy: { name: 'asc' },
    });
    return companies.map((c) => ({
      id: c.id,
      name: c.name,
      jobCount: c.jobs.length,
      bestScore: c.jobs.reduce<number | null>((best, j) => (j.match && (best === null || j.match.overallScore > best) ? j.match.overallScore : best), null),
      industry: c.industry,
      lastResearchedAt: c.lastResearchedAt?.toISOString() ?? null,
    }));
  }

  /** Users may only see companies connected to their own jobs or citations. */
  private async accessible(userId: string, companyId: string) {
    const c = await this.prisma.company.findFirst({ where: { id: companyId, OR: [{ jobs: { some: { userId } } }, { reviews: { some: { userId } } }] } });
    if (!c) throw new NotFoundException('Company not found');
    return c;
  }

  async detail(userId: string, companyId: string): Promise<CompanyDetail> {
    const c = await this.accessible(userId, companyId);
    const [reviews, salaries, jobs] = await Promise.all([
      this.prisma.companyReview.findMany({ where: { companyId, userId }, orderBy: { collectedAt: 'desc' } }),
      this.prisma.companySalary.findMany({ where: { companyId, userId }, orderBy: { collectedAt: 'desc' } }),
      this.prisma.job.findMany({
        where: { companyId, userId, deletedAt: null },
        select: { id: true, title: true, url: true, salaryMinLpa: true, salaryMaxLpa: true, discoveredAt: true, match: { select: { overallScore: true } }, verifications: { orderBy: { checkedAt: 'desc' }, take: 1, select: { status: true } } },
        orderBy: { discoveredAt: 'desc' },
      }),
    ]);
    const prov = (c.provenance as Provenance | null) ?? {};
    const fact = <T>(field: string, value: T | null): FactWithSource<T> => {
      const p = value === null || value === undefined ? undefined : prov[field];
      return { value: value ?? null, source: p?.source ?? null, sourceUrl: p?.url ?? null, retrievedAt: p?.retrievedAt ?? null, confidence: p?.confidence ?? null };
    };
    const rated = reviews.filter((r) => r.category !== 'risk' && r.rating !== null);
    const salaryPoints: CompanySalaryPoint[] = [
      ...salaries.map((s) => ({ id: s.id, role: s.role, minLpa: num(s.minLpa), maxLpa: num(s.maxLpa), source: s.source, sourceUrl: s.sourceUrl, collectedAt: s.collectedAt.toISOString() })),
      ...jobs
        .filter((j) => j.salaryMaxLpa !== null)
        .map((j) => ({ id: null, role: j.title, minLpa: num(j.salaryMinLpa), maxLpa: num(j.salaryMaxLpa), source: 'Job posting you collected', sourceUrl: j.url || null, collectedAt: j.discoveredAt.toISOString() })),
    ];
    return {
      id: c.id,
      name: c.name,
      overview: fact('overview', c.overview),
      website: fact('website', c.website),
      industry: fact('industry', c.industry),
      headquarters: fact('headquarters', c.headquarters),
      employeeCount: fact('employeeCount', c.employeeCount),
      foundedYear: fact('foundedYear', c.foundedYear),
      wikipediaUrl: c.wikipediaUrl,
      lastResearchedAt: c.lastResearchedAt?.toISOString() ?? null,
      reviews: reviews.filter((r) => r.category !== 'risk').map(toReview),
      riskNotes: reviews.filter((r) => r.category === 'risk').map(toReview),
      averageCitedRating: rated.length ? Math.round((rated.reduce((a, r) => a + Number(r.rating), 0) / rated.length) * 10) / 10 : null,
      salaries: salaryPoints,
      jobs: jobs.map((j) => ({ id: j.id, title: j.title, score: j.match?.overallScore ?? null, status: (j.verifications[0]?.status as VerificationStatus | undefined) ?? null })),
    };
  }

  /** Looks the company up on Wikipedia/Wikidata and its official website. User-triggered only. */
  async research(userId: string, companyId: string, opts: { website?: string } = {}): Promise<CompanyDetail> {
    const c = await this.accessible(userId, companyId);
    const now = new Date().toISOString();
    const prov: Provenance = { ...((c.provenance as Provenance | null) ?? {}) };
    const data: Prisma.CompanyUpdateInput = { lastResearchedAt: new Date() };
    const notes: string[] = [];

    // 1. Wikipedia: only accept a page that is clearly about a business with a matching name
    try {
      const search = await safeFetchJson<{ pages?: { key: string; title: string; description?: string }[] }>(`${wikiBase()}/w/rest.php/v1/search/page?q=${encodeURIComponent(c.name)}&limit=5`);
      const want = c.normalizedName.replace(/\s+/g, '');
      const page = (search.pages ?? []).find((p) => {
        const t = p.title.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
        return (t === want || t.startsWith(want) || want.startsWith(t)) && BUSINESS_WORDS.test(p.description ?? '');
      });
      if (page) {
        const sum = await safeFetchJson<{ type?: string; extract?: string; description?: string; wikibase_item?: string; content_urls?: { desktop?: { page?: string } } }>(`${wikiBase()}/api/rest_v1/page/summary/${encodeURIComponent(page.key)}`);
        if (sum.type === 'standard' && sum.extract && BUSINESS_WORDS.test(`${sum.description} ${sum.extract}`)) {
          const url = sum.content_urls?.desktop?.page ?? `${wikiBase()}/wiki/${encodeURIComponent(page.key)}`;
          data.overview = sum.extract.slice(0, 2000);
          data.wikipediaUrl = url;
          prov['overview'] = { source: 'Wikipedia', url, retrievedAt: now, confidence: 'medium' };
          if (sum.wikibase_item) {
            data.wikidataId = sum.wikibase_item;
            Object.assign(data, await this.wikidataFacts(sum.wikibase_item, prov, now));
          }
        } else notes.push('Wikipedia page found but it is not clearly about this company.');
      } else notes.push('No matching Wikipedia article.');
    } catch (e) {
      notes.push(`Wikipedia unavailable: ${e instanceof SafeFetchError ? e.message : 'error'}`);
    }

    // 2. Official website metadata (from Wikidata or a URL the user provides)
    if (opts.website) {
      data.website = opts.website;
      prov['website'] = { source: 'Provided by you', url: opts.website, retrievedAt: now, confidence: 'high' };
    }
    const website = (data.website as string | undefined) ?? c.website ?? null;
    if (website) {
      try {
        const page = await safeFetch(website);
        if (page.status < 400) {
          const desc = metaContent(page.body, 'description') ?? metaContent(page.body, 'og:description');
          if (desc && !data.overview && !c.overview) {
            data.overview = decodeEntities(desc).slice(0, 1000);
            prov['overview'] = { source: 'Official website', url: page.url, retrievedAt: now, confidence: 'medium' };
          }
          try {
            data.domain = new URL(page.url).hostname.replace(/^www\./, '');
          } catch {
            /* ignore */
          }
        }
      } catch (e) {
        notes.push(`Website unreachable: ${e instanceof SafeFetchError ? e.message : 'error'}`);
      }
    }

    data.provenance = prov as Prisma.InputJsonValue;
    await this.prisma.company.update({ where: { id: c.id }, data });
    await this.audit.record({ userId, action: 'company.researched', source: 'USER', result: 'SUCCESS', metadata: { companyId: c.id, found: Object.keys(prov), notes } });
    return this.detail(userId, companyId);
  }

  private async wikidataFacts(qid: string, prov: Provenance, now: string): Promise<Prisma.CompanyUpdateInput> {
    const out: Prisma.CompanyUpdateInput = {};
    type Claim = { mainsnak?: { datavalue?: { value?: unknown } } };
    const entity = await safeFetchJson<{ entities?: Record<string, { claims?: Record<string, Claim[]> }> }>(`${wikidataBase()}/wiki/Special:EntityData/${encodeURIComponent(qid)}.json`);
    const claims = entity.entities?.[qid]?.claims ?? {};
    const first = (p: string) => claims[p]?.[0]?.mainsnak?.datavalue?.value;
    const url = `https://www.wikidata.org/wiki/${qid}`;
    const site = first('P856');
    if (typeof site === 'string') {
      out.website = site;
      prov['website'] = { source: 'Wikidata', url, retrievedAt: now, confidence: 'high' };
    }
    const inception = first('P571') as { time?: string } | undefined;
    const year = inception?.time?.match(/^[+-](\d{4})/)?.[1];
    if (year) {
      out.foundedYear = Number(year);
      prov['foundedYear'] = { source: 'Wikidata', url, retrievedAt: now, confidence: 'high' };
    }
    const employees = (claims['P1128'] ?? []).map((cl) => Number((cl.mainsnak?.datavalue?.value as { amount?: string } | undefined)?.amount)).filter((n) => Number.isFinite(n) && n > 0);
    if (employees.length) {
      out.employeeCount = Math.round(employees[employees.length - 1]!);
      prov['employeeCount'] = { source: 'Wikidata', url, retrievedAt: now, confidence: 'medium' };
    }
    const ids = [first('P452'), first('P159')].map((v) => (v as { id?: string } | undefined)?.id).filter((x): x is string => !!x);
    if (ids.length) {
      const labels = await safeFetchJson<{ entities?: Record<string, { labels?: { en?: { value?: string } } }> }>(`${wikidataBase()}/w/api.php?action=wbgetentities&ids=${ids.join('|')}&props=labels&languages=en&format=json`);
      const label = (v: unknown) => labels.entities?.[(v as { id?: string } | undefined)?.id ?? '']?.labels?.en?.value ?? null;
      const industry = label(first('P452'));
      const hq = label(first('P159'));
      if (industry) {
        out.industry = industry;
        prov['industry'] = { source: 'Wikidata', url, retrievedAt: now, confidence: 'high' };
      }
      if (hq) {
        out.headquarters = hq;
        prov['headquarters'] = { source: 'Wikidata', url, retrievedAt: now, confidence: 'high' };
      }
    }
    return out;
  }

  async addReview(userId: string, companyId: string, dto: { source: string; sourceUrl: string; category?: string; rating?: number | null; summary?: string; sourceDate?: string | null }): Promise<CompanyDetail> {
    await this.accessible(userId, companyId);
    await this.prisma.companyReview.create({
      data: {
        companyId,
        userId,
        source: dto.source,
        sourceUrl: dto.sourceUrl,
        category: dto.category ?? 'review',
        rating: dto.category === 'risk' ? null : (dto.rating ?? null),
        summary: dto.summary ?? null,
        confidence: 70, // cited by the user with a link; not independently verified
        sourceDate: dto.sourceDate ? new Date(dto.sourceDate) : null,
      },
    });
    await this.audit.record({ userId, action: 'company.review_cited', source: 'USER', result: 'SUCCESS', metadata: { companyId, source: dto.source, category: dto.category ?? 'review' } });
    return this.detail(userId, companyId);
  }

  async deleteReview(userId: string, companyId: string, reviewId: string): Promise<CompanyDetail> {
    const res = await this.prisma.companyReview.deleteMany({ where: { id: reviewId, companyId, userId } });
    if (!res.count) throw new NotFoundException('Review not found');
    return this.detail(userId, companyId);
  }

  async addSalary(userId: string, companyId: string, dto: { role: string; minLpa?: number | null; maxLpa?: number | null; source: string; sourceUrl: string }): Promise<CompanyDetail> {
    await this.accessible(userId, companyId);
    if (dto.minLpa == null && dto.maxLpa == null) throw new BadRequestException('Enter at least a minimum or maximum salary.');
    if (dto.minLpa != null && dto.maxLpa != null && dto.maxLpa < dto.minLpa) throw new BadRequestException('Maximum must be at least the minimum.');
    await this.prisma.companySalary.create({ data: { companyId, userId, role: dto.role, minLpa: dto.minLpa ?? null, maxLpa: dto.maxLpa ?? null, source: dto.source, sourceUrl: dto.sourceUrl, confidence: 70 } });
    return this.detail(userId, companyId);
  }

  async deleteSalary(userId: string, companyId: string, salaryId: string): Promise<CompanyDetail> {
    const res = await this.prisma.companySalary.deleteMany({ where: { id: salaryId, companyId, userId } });
    if (!res.count) throw new NotFoundException('Salary entry not found');
    return this.detail(userId, companyId);
  }
}

function metaContent(html: string, name: string): string | null {
  const n = name.replace('.', '\\.');
  const re = new RegExp(`<meta[^>]+(?:name|property)=["']${n}["'][^>]*content=["']([^"']{10,500})["']|<meta[^>]+content=["']([^"']{10,500})["'][^>]*(?:name|property)=["']${n}["']`, 'i');
  const m = html.match(re);
  return m ? (m[1] ?? m[2] ?? null) : null;
}

const num = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));

function toReview(r: ReviewRow): CompanyReviewInfo {
  return { id: r.id, source: r.source, sourceUrl: r.sourceUrl, category: r.category, rating: num(r.rating), summary: r.summary, confidence: r.confidence, sourceDate: r.sourceDate?.toISOString() ?? null, collectedAt: r.collectedAt.toISOString() };
}

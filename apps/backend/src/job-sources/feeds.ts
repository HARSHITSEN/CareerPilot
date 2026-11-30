import type { FeedProvider } from '../generated/prisma/client';
import { htmlToText } from './html';
import type { SourceJob } from './jsonld';
import { safeFetchJson } from './safe-fetch';

/**
 * Official public job-board APIs. Each returns jobs in the common SourceJob shape.
 *  - Greenhouse Job Board API:  https://developers.greenhouse.io/job-board.html
 *  - Lever Postings API:        https://github.com/lever/postings-api
 *  - Ashby Job Posting API:     https://developers.ashbyhq.com/docs/public-job-posting-api
 *  - Remotive public API:       https://remotive.com/api-documentation (attribution, light use)
 */
const OFFICIAL: Record<FeedProvider, string> = {
  GREENHOUSE: 'https://boards-api.greenhouse.io',
  LEVER: 'https://api.lever.co',
  ASHBY: 'https://api.ashbyhq.com',
  REMOTIVE: 'https://remotive.com',
};

/** Tests may point a provider at a local fake server. Never honoured outside NODE_ENV=test. */
function base(p: FeedProvider): string {
  const override = process.env[`FEED_BASE_${p}`];
  return process.env['NODE_ENV'] === 'test' && override ? override : OFFICIAL[p];
}

const enc = encodeURIComponent;
const toDate = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(typeof v === 'number' ? v : String(v));
  return isNaN(d.getTime()) ? null : d;
};

export interface FeedResult {
  company: string | null;
  jobs: SourceJob[];
}

export async function fetchFeed(provider: FeedProvider, token: string): Promise<FeedResult> {
  switch (provider) {
    case 'GREENHOUSE':
      return greenhouse(token);
    case 'LEVER':
      return lever(token);
    case 'ASHBY':
      return ashby(token);
    case 'REMOTIVE':
      return remotive(token);
  }
}

async function greenhouse(token: string): Promise<FeedResult> {
  const board = await safeFetchJson<{ name?: string }>(`${base('GREENHOUSE')}/v1/boards/${enc(token)}`).catch(() => ({ name: undefined }));
  const data = await safeFetchJson<{ jobs?: { id: number; title: string; absolute_url: string; location?: { name?: string }; content?: string; updated_at?: string; first_published?: string }[] }>(
    `${base('GREENHOUSE')}/v1/boards/${enc(token)}/jobs?content=true`,
  );
  return {
    company: board.name ?? null,
    jobs: (data.jobs ?? []).map((j) => {
      const loc = j.location?.name ?? null;
      return {
        externalId: String(j.id),
        title: j.title,
        company: board.name ?? null,
        location: loc,
        workMode: loc && /remote/i.test(loc) ? 'REMOTE' : null,
        employmentType: null,
        description: htmlToText(j.content ?? ''),
        url: j.absolute_url,
        applyUrl: j.absolute_url,
        postedAt: toDate(j.first_published ?? j.updated_at),
        validThrough: null,
        salaryMinLpa: null,
        salaryMaxLpa: null,
      };
    }),
  };
}

interface LeverPosting {
  id: string;
  text: string;
  hostedUrl: string;
  applyUrl?: string;
  createdAt?: number;
  workplaceType?: string;
  categories?: { location?: string; commitment?: string; allLocations?: string[] };
  descriptionPlain?: string;
  lists?: { text: string; content: string }[];
  additionalPlain?: string;
}

async function lever(token: string): Promise<FeedResult> {
  const data = await safeFetchJson<LeverPosting[]>(`${base('LEVER')}/v0/postings/${enc(token)}?mode=json`);
  if (!Array.isArray(data)) return { company: null, jobs: [] };
  return {
    company: null,
    jobs: data.map((j) => ({
      externalId: j.id,
      title: j.text,
      company: null,
      location: j.categories?.allLocations?.join(' / ') || j.categories?.location || null,
      workMode: j.workplaceType === 'remote' ? 'REMOTE' : j.workplaceType === 'hybrid' ? 'HYBRID' : j.workplaceType === 'on-site' ? 'ONSITE' : null,
      employmentType: /full/i.test(j.categories?.commitment ?? '') ? 'FULL_TIME' : /contract/i.test(j.categories?.commitment ?? '') ? 'CONTRACT' : /intern/i.test(j.categories?.commitment ?? '') ? 'INTERNSHIP' : null,
      description: [j.descriptionPlain ?? '', ...(j.lists ?? []).map((l) => `${l.text}\n${htmlToText(l.content)}`), j.additionalPlain ?? ''].join('\n\n').trim(),
      url: j.hostedUrl,
      applyUrl: j.applyUrl ?? j.hostedUrl,
      postedAt: toDate(j.createdAt),
      validThrough: null,
      salaryMinLpa: null,
      salaryMaxLpa: null,
    })),
  };
}

interface AshbyJob {
  id: string;
  title: string;
  location?: string;
  isRemote?: boolean;
  workplaceType?: string;
  employmentType?: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  jobUrl: string;
  applyUrl?: string;
  publishedAt?: string;
}

async function ashby(token: string): Promise<FeedResult> {
  const data = await safeFetchJson<{ jobs?: AshbyJob[] }>(`${base('ASHBY')}/posting-api/job-board/${enc(token)}?includeCompensation=false`);
  return {
    company: null,
    jobs: (data.jobs ?? []).map((j) => ({
      externalId: j.id,
      title: j.title,
      company: null,
      location: j.location ?? null,
      workMode: j.isRemote || j.workplaceType === 'Remote' ? 'REMOTE' : j.workplaceType === 'Hybrid' ? 'HYBRID' : j.workplaceType === 'OnSite' ? 'ONSITE' : null,
      employmentType: j.employmentType === 'FullTime' ? 'FULL_TIME' : j.employmentType === 'PartTime' ? 'PART_TIME' : j.employmentType === 'Contract' ? 'CONTRACT' : j.employmentType === 'Intern' ? 'INTERNSHIP' : null,
      description: j.descriptionPlain ?? htmlToText(j.descriptionHtml ?? ''),
      url: j.jobUrl,
      applyUrl: j.applyUrl ?? j.jobUrl,
      postedAt: toDate(j.publishedAt),
      validThrough: null,
      salaryMinLpa: null,
      salaryMaxLpa: null,
    })),
  };
}

async function remotive(query: string): Promise<FeedResult> {
  const data = await safeFetchJson<{ jobs?: { id: number; url: string; title: string; company_name: string; job_type?: string; publication_date?: string; candidate_required_location?: string; description?: string }[] }>(
    `${base('REMOTIVE')}/api/remote-jobs?search=${enc(query)}&limit=50`,
  );
  return {
    company: null,
    jobs: (data.jobs ?? []).map((j) => ({
      externalId: String(j.id),
      title: j.title,
      company: j.company_name,
      location: `Remote${j.candidate_required_location ? ` (${j.candidate_required_location})` : ''}`,
      workMode: 'REMOTE',
      employmentType: j.job_type === 'full_time' ? 'FULL_TIME' : j.job_type === 'contract' ? 'CONTRACT' : j.job_type === 'part_time' ? 'PART_TIME' : j.job_type === 'internship' ? 'INTERNSHIP' : j.job_type === 'freelance' ? 'FREELANCE' : null,
      description: htmlToText(j.description ?? ''),
      url: j.url,
      applyUrl: j.url,
      postedAt: toDate(j.publication_date),
      validThrough: null,
      salaryMinLpa: null,
      salaryMaxLpa: null,
    })),
  };
}

/** Accepts a board token or a careers URL and returns the provider + token. */
export function parseBoardInput(input: string): { provider: FeedProvider; token: string } | null {
  const s = input.trim();
  const m =
    s.match(/^https?:\/\/(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/([\w-]+)/i) ?? s.match(/^https?:\/\/boards-api\.greenhouse\.io\/v1\/boards\/([\w-]+)/i);
  if (m) return { provider: 'GREENHOUSE', token: m[1]!.toLowerCase() };
  const l = s.match(/^https?:\/\/jobs\.(?:eu\.)?lever\.co\/([\w-]+)/i);
  if (l) return { provider: 'LEVER', token: l[1]!.toLowerCase() };
  const a = s.match(/^https?:\/\/jobs\.ashbyhq\.com\/([\w.-]+)/i);
  if (a) return { provider: 'ASHBY', token: a[1]! };
  return null;
}

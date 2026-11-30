import type { EmploymentType, WorkMode } from '@careerpilot/shared-types';
import { decodeEntities, htmlToText } from './html';

/** A job as reported by a source, before it becomes a Job row. */
export interface SourceJob {
  externalId: string | null;
  title: string;
  company: string | null;
  location: string | null;
  workMode: WorkMode | null;
  employmentType: EmploymentType | null;
  description: string;
  url: string;
  applyUrl: string | null;
  postedAt: Date | null;
  validThrough: Date | null;
  salaryMinLpa: number | null;
  salaryMaxLpa: number | null;
}

/**
 * Reads schema.org JobPosting data (JSON-LD) from a public job page. Many career sites,
 * job boards and ATS pages publish it for search engines; we read only that published data.
 */
export function extractJobPosting(html: string, pageUrl: string): SourceJob | null {
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]!);
  for (const raw of blocks) {
    let data: unknown;
    try {
      data = JSON.parse(raw.trim());
    } catch {
      try {
        data = JSON.parse(decodeEntities(raw.trim()));
      } catch {
        continue;
      }
    }
    const posting = findPosting(data);
    if (posting) return mapPosting(posting, pageUrl);
  }
  return null;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

function findPosting(data: unknown): Obj | null {
  if (Array.isArray(data)) {
    for (const d of data) {
      const p = findPosting(d);
      if (p) return p;
    }
    return null;
  }
  if (!isObj(data)) return null;
  const type = data['@type'];
  if (type === 'JobPosting' || (Array.isArray(type) && type.includes('JobPosting'))) return data;
  if (Array.isArray(data['@graph'])) return findPosting(data['@graph']);
  return null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);

function mapPosting(p: Obj, pageUrl: string): SourceJob | null {
  const title = str(p['title']) ?? str(p['name']);
  const description = str(p['description']);
  if (!title || !description) return null;
  const org = isObj(p['hiringOrganization']) ? str(p['hiringOrganization']['name']) : str(p['hiringOrganization']);
  const locations = (Array.isArray(p['jobLocation']) ? p['jobLocation'] : [p['jobLocation']]).filter(isObj).map((l) => {
    const a = isObj(l['address']) ? l['address'] : {};
    return [str(a['addressLocality']), str(a['addressRegion']), str(a['addressCountry']) ?? (isObj(a['addressCountry']) ? str(a['addressCountry']['name']) : null)].filter(Boolean).join(', ');
  });
  const remote = /telecommute/i.test(String(p['jobLocationType'] ?? '')) || p['applicantLocationRequirements'] !== undefined && !locations.length;
  const emp = String(Array.isArray(p['employmentType']) ? p['employmentType'][0] : p['employmentType'] ?? '').toUpperCase();
  const employmentType: EmploymentType | null = /FULL/.test(emp) ? 'FULL_TIME' : /PART/.test(emp) ? 'PART_TIME' : /CONTRACT|TEMP/.test(emp) ? 'CONTRACT' : /INTERN/.test(emp) ? 'INTERNSHIP' : null;
  const ident = isObj(p['identifier']) ? str(p['identifier']['value']) : str(p['identifier']);
  const salary = mapSalary(p['baseSalary']);
  return {
    externalId: ident,
    title: decodeEntities(title).slice(0, 160),
    company: org ? decodeEntities(org).slice(0, 160) : null,
    location: locations.filter(Boolean).slice(0, 3).join(' / ') || (remote ? 'Remote' : null),
    workMode: remote ? 'REMOTE' : null,
    employmentType,
    description: htmlToText(description),
    url: str(p['url']) ?? pageUrl,
    applyUrl: str(p['url']) ?? pageUrl,
    postedAt: date(p['datePosted']),
    validThrough: date(p['validThrough']),
    ...salary,
  };
}

function mapSalary(s: unknown): { salaryMinLpa: number | null; salaryMaxLpa: number | null } {
  const none = { salaryMinLpa: null, salaryMaxLpa: null };
  if (!isObj(s) || str(s['currency'])?.toUpperCase() !== 'INR') return none;
  const v = isObj(s['value']) ? s['value'] : s;
  const unit = String(v['unitText'] ?? s['unitText'] ?? 'YEAR').toUpperCase();
  const factor = unit === 'MONTH' ? 12 : unit === 'YEAR' ? 1 : 0;
  if (!factor) return none;
  const toLpa = (n: unknown) => (typeof n === 'number' || (typeof n === 'string' && n.trim() !== '' && !isNaN(Number(n))) ? Math.round((Number(n) * factor) / 1000) / 100 : null);
  const min = toLpa(v['minValue']) ?? toLpa(v['value']);
  const max = toLpa(v['maxValue']) ?? min;
  return min !== null && max !== null && max >= min && max < 1000 ? { salaryMinLpa: min, salaryMaxLpa: max } : none;
}

function date(v: unknown): Date | null {
  const s = str(v);
  if (!s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

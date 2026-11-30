import type { JobFilters, WorkMode } from '@careerpilot/shared-types';

/**
 * Builds search links for platforms that offer no permitted API (LinkedIn, Naukri, ...).
 * The user opens them in their own browser session - CareerPilot never logs in, scrapes,
 * or automates these sites.
 */
export type AssistedPlatform = 'linkedin_posts' | 'linkedin_jobs' | 'naukri' | 'indeed' | 'foundit' | 'glassdoor' | 'wellfound';

export interface AssistedLink {
  platform: AssistedPlatform;
  label: string;
  url: string;
}

const LI_WORKMODE: Record<WorkMode, string> = { ONSITE: '1', REMOTE: '2', HYBRID: '3' };
const slug = (s: string) => s.toLowerCase().replace(/["()]/g, '').replace(/\b(and|or)\b/gi, ' ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function buildAssistedLinks(query: string, f: Partial<JobFilters> = {}, platform?: string | null): AssistedLink[] {
  const q = query.trim();
  const city = f.cities?.[0] ?? '';
  const days = f.postedWithinDays ?? 7;
  const enc = encodeURIComponent;
  const links: AssistedLink[] = [];
  const want = (p: string) => !platform || platform === p;

  if (want('linkedin')) {
    // Hiring posts (the user's "Angular Developer AND (Hiring OR Requirements)" technique)
    const datePosted = days <= 1 ? 'past-24h' : days <= 7 ? 'past-week' : 'past-month';
    links.push({ platform: 'linkedin_posts', label: 'LinkedIn posts', url: `https://www.linkedin.com/search/results/content/?keywords=${enc(q)}&datePosted=${enc(`"${datePosted}"`)}&sortBy=${enc('"date_posted"')}` });
    const params = new URLSearchParams({ keywords: q.replace(/\s+AND\s+\(.*\)$/i, ''), sortBy: 'R' });
    if (city) params.set('location', city);
    params.set('f_TPR', `r${Math.min(days, 30) * 86400}`);
    const modes = (f.workModes ?? []).map((m) => LI_WORKMODE[m as WorkMode]).filter(Boolean);
    if (modes.length) params.set('f_WT', modes.join(','));
    links.push({ platform: 'linkedin_jobs', label: 'LinkedIn jobs (Top matches)', url: `https://www.linkedin.com/jobs/search/?${params}` });
  }
  const plain = q.replace(/\s+AND\s+\(.*\)$/i, '').replace(/["()]/g, '').replace(/\b(OR|AND)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (want('naukri')) {
    const exp = f.minExperienceMonths != null ? `&experience=${Math.floor(f.minExperienceMonths / 12)}` : '';
    links.push({ platform: 'naukri', label: 'Naukri', url: `https://www.naukri.com/${slug(plain)}-jobs${city ? `-in-${slug(city)}` : ''}?k=${enc(plain)}${city ? `&l=${enc(city)}` : ''}${exp}&jobAge=${Math.min(days, 30)}` });
  }
  if (want('indeed')) links.push({ platform: 'indeed', label: 'Indeed', url: `https://in.indeed.com/jobs?q=${enc(plain)}${city ? `&l=${enc(city)}` : ''}&fromage=${Math.min(days, 14)}` });
  if (want('foundit')) links.push({ platform: 'foundit', label: 'Foundit', url: `https://www.foundit.in/srp/results?query=${enc(plain)}${city ? `&locations=${enc(city)}` : ''}` });
  if (want('glassdoor')) links.push({ platform: 'glassdoor', label: 'Glassdoor', url: `https://www.glassdoor.co.in/Job/jobs.htm?sc.keyword=${enc(plain)}${city ? `&locKeyword=${enc(city)}` : ''}` });
  if (want('wellfound')) links.push({ platform: 'wellfound', label: 'Wellfound', url: `https://wellfound.com/jobs?query=${enc(plain)}` });
  return links;
}

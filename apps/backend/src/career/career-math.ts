import { canonicalSkill, normalizeSkillName } from '../resumes/parser/skill-dictionary';

/** Canonical key so aliases ("Node", "NodeJS", "Node.js") count as one skill. */
export function skillKey(name: string): string {
  return normalizeSkillName(canonicalSkill(name).name);
}

// ---------------- skill gaps ----------------

export interface JobSkillsInput {
  jobId: string;
  skills: { name: string; isRequired: boolean }[];
  /** Jobs you match well are more relevant to your next step */
  matchScore: number | null;
}

export interface SkillGapResult {
  skill: string;
  /** Weighted mentions: required = 2, nice-to-have = 1 */
  demand: number;
  jobCount: number;
  /** Share of analysed jobs asking for it (0-100) */
  share: number;
  requiredIn: number;
  priority: number;
  exampleJobIds: string[];
}

export const MIN_JOBS_FOR_GAPS = 3;

/** Skills the market (your collected jobs) asks for that your verified profile lacks, ranked. */
export function computeSkillGaps(jobs: JobSkillsInput[], have: string[], limit = 15): SkillGapResult[] {
  const owned = new Set(have.map(skillKey));
  const agg = new Map<string, { name: string; demand: number; jobs: Set<string>; required: number; relevance: number }>();
  for (const j of jobs) {
    const seen = new Set<string>();
    for (const s of j.skills) {
      const key = skillKey(s.name);
      if (!key || owned.has(key) || seen.has(key)) continue;
      seen.add(key);
      const a = agg.get(key) ?? { name: canonicalSkill(s.name).name, demand: 0, jobs: new Set<string>(), required: 0, relevance: 0 };
      a.demand += s.isRequired ? 2 : 1;
      a.required += s.isRequired ? 1 : 0;
      a.jobs.add(j.jobId);
      a.relevance += j.matchScore !== null && j.matchScore >= 60 ? 1 : 0;
      agg.set(key, a);
    }
  }
  const total = jobs.length || 1;
  return [...agg.values()]
    .map((a) => ({
      skill: a.name,
      demand: a.demand,
      jobCount: a.jobs.size,
      share: Math.round((a.jobs.size / total) * 100),
      requiredIn: a.required,
      // demand, boosted when it appears in jobs you already match well (closest to an offer)
      priority: Math.round(a.demand * 10 + a.relevance * 5 + (a.jobs.size / total) * 20),
      exampleJobIds: [...a.jobs].slice(0, 5),
    }))
    .filter((g) => g.jobCount >= 2 || (jobs.length < 6 && g.requiredIn > 0))
    .sort((a, b) => b.priority - a.priority || a.skill.localeCompare(b.skill))
    .slice(0, limit);
}

// ---------------- learning roadmap ----------------

/** Official documentation only (stable, free). Unknown skills get an honest web-search link. */
const RESOURCES: Record<string, { title: string; url: string }[]> = {
  angular: [{ title: 'Angular documentation', url: 'https://angular.dev/overview' }, { title: 'Angular tutorials', url: 'https://angular.dev/tutorials' }],
  typescript: [{ title: 'TypeScript Handbook', url: 'https://www.typescriptlang.org/docs/handbook/intro.html' }],
  javascript: [{ title: 'MDN JavaScript Guide', url: 'https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide' }],
  rxjs: [{ title: 'RxJS documentation', url: 'https://rxjs.dev/guide/overview' }],
  ngrx: [{ title: 'NgRx documentation', url: 'https://ngrx.io/docs' }],
  react: [{ title: 'React documentation', url: 'https://react.dev/learn' }],
  'next.js': [{ title: 'Next.js documentation', url: 'https://nextjs.org/docs' }],
  vue: [{ title: 'Vue.js guide', url: 'https://vuejs.org/guide/introduction.html' }],
  'node.js': [{ title: 'Node.js learn', url: 'https://nodejs.org/en/learn' }],
  nestjs: [{ title: 'NestJS documentation', url: 'https://docs.nestjs.com/' }],
  express: [{ title: 'Express guide', url: 'https://expressjs.com/en/guide/routing.html' }],
  graphql: [{ title: 'Learn GraphQL', url: 'https://graphql.org/learn/' }],
  docker: [{ title: 'Docker get started', url: 'https://docs.docker.com/get-started/' }],
  kubernetes: [{ title: 'Kubernetes tutorials', url: 'https://kubernetes.io/docs/tutorials/' }],
  aws: [{ title: 'AWS getting started', url: 'https://aws.amazon.com/getting-started/' }],
  azure: [{ title: 'Microsoft Learn: Azure', url: 'https://learn.microsoft.com/en-us/training/azure/' }],
  gcp: [{ title: 'Google Cloud documentation', url: 'https://cloud.google.com/docs' }],
  postgresql: [{ title: 'PostgreSQL tutorial', url: 'https://www.postgresql.org/docs/current/tutorial.html' }],
  mongodb: [{ title: 'MongoDB University (free)', url: 'https://learn.mongodb.com/' }],
  sql: [{ title: 'PostgreSQL SQL tutorial', url: 'https://www.postgresql.org/docs/current/tutorial-sql.html' }],
  redis: [{ title: 'Redis docs', url: 'https://redis.io/docs/latest/' }],
  jest: [{ title: 'Jest getting started', url: 'https://jestjs.io/docs/getting-started' }],
  cypress: [{ title: 'Cypress documentation', url: 'https://docs.cypress.io/' }],
  playwright: [{ title: 'Playwright documentation', url: 'https://playwright.dev/docs/intro' }],
  git: [{ title: 'Pro Git (free book)', url: 'https://git-scm.com/book/en/v2' }],
  'ci/cd': [{ title: 'GitHub Actions documentation', url: 'https://docs.github.com/en/actions' }],
  'github actions': [{ title: 'GitHub Actions documentation', url: 'https://docs.github.com/en/actions' }],
  html: [{ title: 'MDN HTML', url: 'https://developer.mozilla.org/en-US/docs/Web/HTML' }],
  css: [{ title: 'MDN CSS', url: 'https://developer.mozilla.org/en-US/docs/Web/CSS' }],
  'tailwind css': [{ title: 'Tailwind CSS docs', url: 'https://tailwindcss.com/docs' }],
  python: [{ title: 'The Python Tutorial', url: 'https://docs.python.org/3/tutorial/' }],
  java: [{ title: 'Dev.java learn', url: 'https://dev.java/learn/' }],
  'spring boot': [{ title: 'Spring Boot guides', url: 'https://spring.io/guides' }],
  go: [{ title: 'A Tour of Go', url: 'https://go.dev/tour/' }],
  'micro frontends': [{ title: 'Module Federation docs', url: 'https://module-federation.io/guide/start/' }],
  'web accessibility': [{ title: 'W3C WAI tutorials', url: 'https://www.w3.org/WAI/tutorials/' }],
};

export interface RoadmapItem {
  id: string;
  kind: 'learn' | 'practice' | 'project';
  title: string;
  url: string | null;
  done: boolean;
}

export interface RoadmapWeek {
  title: string;
  skill: string;
  weekStart: Date;
  items: RoadmapItem[];
}

export function resourcesFor(skill: string): { title: string; url: string }[] {
  const key = skillKey(skill);
  const found = RESOURCES[key] ?? RESOURCES[skill.toLowerCase()];
  return found ?? [{ title: `Search: ${skill} official documentation`, url: `https://duckduckgo.com/?q=${encodeURIComponent(`${skill} official documentation`)}` }];
}

/** One skill per week, starting next Monday: read the docs, practise, ship a small project. */
export function buildRoadmap(skills: string[], startFrom = new Date(), hoursPerWeek = 6): RoadmapWeek[] {
  const monday = new Date(Date.UTC(startFrom.getUTCFullYear(), startFrom.getUTCMonth(), startFrom.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() + ((8 - monday.getUTCDay()) % 7 || 7));
  return skills.slice(0, 12).map((skill, i) => {
    const weekStart = new Date(monday.getTime() + i * 7 * 86_400_000);
    const learn = resourcesFor(skill).map((r, k) => ({ id: `w${i}-l${k}`, kind: 'learn' as const, title: `Read: ${r.title} (~${Math.max(1, Math.round(hoursPerWeek * 0.4))} h)`, url: r.url, done: false }));
    return {
      title: `Week ${i + 1}: ${skill}`,
      skill,
      weekStart,
      items: [
        ...learn,
        { id: `w${i}-p`, kind: 'practice' as const, title: `Practise: rebuild one feature from your current work using ${skill} (~${Math.max(1, Math.round(hoursPerWeek * 0.3))} h)`, url: null, done: false },
        { id: `w${i}-x`, kind: 'project' as const, title: `Mini project: a small public repo that uses ${skill}, with a README explaining your decisions (~${Math.max(1, Math.round(hoursPerWeek * 0.3))} h)`, url: null, done: false },
      ],
    };
  });
}

export function progressOf(items: RoadmapItem[]): number {
  return items.length ? Math.round((items.filter((i) => i.done).length / items.length) * 100) : 0;
}

// ---------------- referrals ----------------

/** Search links opened in the user's own browser - CareerPilot never scrapes profiles. */
export function referralSearchLinks(company: string, role: string | null): { label: string; url: string }[] {
  const kw = [company, role].filter(Boolean).join(' ');
  return [
    { label: 'LinkedIn people search', url: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(kw)}` },
    { label: 'Web search (public LinkedIn profiles)', url: `https://duckduckgo.com/?q=${encodeURIComponent(`site:linkedin.com/in "${company}"${role ? ` "${role}"` : ''}`)}` },
    { label: 'Company "about/team" pages', url: `https://duckduckgo.com/?q=${encodeURIComponent(`"${company}" team engineering`)}` },
  ];
}

export function referralMessage(v: { contactName: string; candidateName: string; jobTitle: string | null; companyName: string; years: number | null; topSkills: string[]; jobUrl: string | null }): string {
  const first = v.contactName.trim().split(/\s+/)[0] ?? v.contactName;
  const lines = [
    `Hi ${first},`,
    '',
    `I came across your profile and noticed you work at ${v.companyName}. I'm applying for the ${v.jobTitle ?? 'open'} role there${v.jobUrl ? ` (${v.jobUrl})` : ''}.`,
    [v.years ? `I have ${v.years}+ years of experience` : null, v.topSkills.length ? `${v.years ? 'working with' : 'I work with'} ${v.topSkills.slice(0, 4).join(', ')}` : null].filter(Boolean).join(' ') + (v.years || v.topSkills.length ? '.' : ''),
    'Would you be open to referring me, or sharing any advice about the team? I am happy to send my resume.',
    '',
    'Thank you for your time,',
    v.candidateName,
  ];
  return lines
    .filter((l, i, arr) => !(l === '.' || (l === '' && arr[i - 1] === '')))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
}

// ---------------- analytics helpers ----------------

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : Math.round(((s[m - 1]! + s[m]!) / 2) * 10) / 10;
}

export function rate(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
}

export function bucket(values: number[], edges: number[]): { label: string; count: number }[] {
  return edges.slice(0, -1).map((lo, i) => {
    const hi = edges[i + 1]!;
    const last = i === edges.length - 2;
    return { label: `${lo}-${last ? hi : hi - 1}`, count: values.filter((v) => v >= lo && (last ? v <= hi : v < hi)).length };
  });
}

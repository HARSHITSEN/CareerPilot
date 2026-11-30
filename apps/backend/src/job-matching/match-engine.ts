import type { JobRequirements, MatchFactor, MatchFactorResult, MatchWeights, WorkMode } from '@careerpilot/shared-types';
import { findKnownSkills } from '../resumes/parser/skill-dictionary';

/**
 * Explainable, deterministic job-match scoring. Every factor returns a 0-100 score plus a
 * human-readable reason. When the job does not state a requirement, the factor is scored
 * neutrally and marked `known: false` instead of guessing. Missing skills lower the score
 * but never reject a job outright.
 */

export interface CandidateFacts {
  skills: string[];
  totalExperienceMonths: number | null;
  titles: string[];
  experienceText: string;
  educationLevel: EducationLevel | null;
  preferredLocations: string[];
  currentLocation: string | null;
  preferredWorkModes: WorkMode[];
  expectedSalaryLpa: number | null;
  noticePeriodDays: number | null;
}

export type EducationLevel = 'none' | 'diploma' | 'bachelor' | 'master' | 'phd';

export interface MatchInput {
  candidate: CandidateFacts;
  job: JobRequirements;
  jobText: string;
  weights: MatchWeights;
  /** Cosine similarity (0..1) between job and candidate experience embeddings, when available */
  semanticSimilarity?: number | null;
}

export interface MatchOutput {
  overallScore: number;
  factors: MatchFactorResult[];
  matchingSkills: string[];
  missingSkills: string[];
  reasons: string[];
  concerns: string[];
}

const LABELS: Record<MatchFactor, string> = {
  skills: 'Technical skills',
  experience: 'Experience',
  responsibilities: 'Responsibilities',
  education: 'Education',
  location: 'Location & work mode',
  salary: 'Salary',
};

const EDU_RANK: Record<EducationLevel, number> = { none: 0, diploma: 1, bachelor: 2, master: 3, phd: 4 };
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));
const yrs = (m: number) => `${Math.round((m / 12) * 10) / 10} yrs`;

export function scoreMatch(input: MatchInput): MatchOutput {
  const reasons: string[] = [];
  const concerns: string[] = [];
  const { candidate: c, job, weights } = input;

  // ---- skills (profile skills + skills evidenced in the candidate's own experience text)
  const have = new Set([...c.skills, ...findKnownSkills(c.experienceText).map((s) => s.name)].map((s) => s.toLowerCase()));
  const req = job.requiredSkills;
  const nice = job.niceToHaveSkills;
  const matchedReq = req.filter((s) => have.has(s.toLowerCase()));
  const matchedNice = nice.filter((s) => have.has(s.toLowerCase()));
  const missingReq = req.filter((s) => !have.has(s.toLowerCase()));
  let skills: MatchFactorResult;
  if (!req.length && !nice.length) {
    skills = f('skills', weights, 60, false, 'The job does not list recognisable technical skills.');
  } else {
    const reqPart = req.length ? matchedReq.length / req.length : 1;
    const nicePart = nice.length ? matchedNice.length / nice.length : reqPart;
    const score = req.length ? reqPart * 85 + nicePart * 15 : nicePart * 100;
    skills = f('skills', weights, score, true, req.length ? `You have ${matchedReq.length} of ${req.length} required skills${nice.length ? ` and ${matchedNice.length} of ${nice.length} nice-to-have` : ''}.` : `You have ${matchedNice.length} of ${nice.length} listed skills.`);
    if (req.length && reqPart >= 0.7) reasons.push(`Strong skill overlap: ${matchedReq.slice(0, 6).join(', ')}${matchedReq.length > 6 ? '…' : ''}.`);
    if (missingReq.length) concerns.push(`Missing required skills: ${missingReq.slice(0, 6).join(', ')}${missingReq.length > 6 ? '…' : ''}.`);
  }

  // ---- experience
  let experience: MatchFactorResult;
  const min = job.experienceMinMonths;
  const max = job.experienceMaxMonths;
  if (min === null && max === null) experience = f('experience', weights, 60, false, 'The job does not state an experience requirement.');
  else if (c.totalExperienceMonths === null) experience = f('experience', weights, 50, true, 'Add your total experience to your profile to score this.');
  else {
    const have = c.totalExperienceMonths;
    const range = `${min !== null ? yrs(min) : '?'}${max !== null ? ` – ${yrs(max)}` : '+'}`;
    if (min !== null && have < min) {
      const shortYears = (min - have) / 12;
      experience = f('experience', weights, 100 - shortYears * 30, true, `You have ${yrs(have)}; the job asks for ${range}.`);
      concerns.push(`About ${Math.ceil(shortYears * 10) / 10} year(s) short of the minimum experience.`);
    } else if (max !== null && have > max) {
      const overYears = (have - max) / 12;
      experience = f('experience', weights, Math.max(40, 100 - overYears * 15), true, `You have ${yrs(have)}; the job targets ${range} (you may be over-qualified).`);
    } else {
      experience = f('experience', weights, 100, true, `You have ${yrs(have)}, within the requested ${range}.`);
      reasons.push(`Your ${yrs(have)} of experience fits the ${range} range.`);
    }
  }

  // ---- responsibilities (semantic when available, else lexical) + title alignment
  let responsibilities: MatchFactorResult;
  if (!c.experienceText.trim()) responsibilities = f('responsibilities', weights, 50, true, 'Add work experience to your profile to compare responsibilities.');
  else {
    const titleSim = titleAlignment(c.titles, job.title);
    const content =
      input.semanticSimilarity !== null && input.semanticSimilarity !== undefined
        ? clamp(((input.semanticSimilarity - 0.45) / 0.4) * 100)
        : // Lexical cosine of real resumes vs JDs is typically 0.05-0.45; 0.45+ is treated as a full match.
          clamp((lexicalCosine(c.experienceText, job.responsibilities.length ? job.responsibilities.join('\n') : input.jobText) / 0.45) * 100);
    const score = content * 0.7 + titleSim * 100 * 0.3;
    responsibilities = f(
      'responsibilities',
      weights,
      score,
      true,
      `${input.semanticSimilarity != null ? 'Semantic' : 'Keyword'} similarity of your experience to the role: ${Math.round(content)}%. Title alignment: ${Math.round(titleSim * 100)}%.`,
    );
    if (titleSim >= 0.6) reasons.push(`Your titles align with "${job.title}".`);
  }

  // ---- education
  let education: MatchFactorResult;
  if (!job.education || job.education === 'none') education = f('education', weights, job.education === 'none' ? 100 : 70, job.education === 'none', job.education === 'none' ? 'No degree required.' : 'The job does not state an education requirement.');
  else if (!c.educationLevel) education = f('education', weights, 40, true, `The job asks for a ${job.education} degree - add your education to your profile.`);
  else {
    const need = EDU_RANK[job.education];
    const got = EDU_RANK[c.educationLevel];
    const score = got >= need ? 100 : got === need - 1 ? 55 : 25;
    education = f('education', weights, score, true, got >= need ? `Your ${c.educationLevel} degree meets the ${job.education} requirement.` : `The job asks for ${job.education}; your highest is ${c.educationLevel}.`);
    if (got < need) concerns.push(`Education requirement (${job.education}) is above your highest qualification.`);
  }

  // ---- location & work mode
  const location = scoreLocation(c, job, weights, reasons, concerns);

  // ---- salary
  let salary: MatchFactorResult;
  if (job.salaryMaxLpa === null) salary = f('salary', weights, 60, false, job.salaryRaw ? `Salary stated as "${job.salaryRaw}" (not in LPA).` : 'The job does not state a salary.');
  else if (c.expectedSalaryLpa === null) salary = f('salary', weights, 60, true, `Pays ${range(job.salaryMinLpa, job.salaryMaxLpa)} LPA - add your expected salary to score this.`);
  else if (job.salaryMaxLpa >= c.expectedSalaryLpa) {
    salary = f('salary', weights, 100, true, `Pays up to ${job.salaryMaxLpa} LPA; you expect ${c.expectedSalaryLpa} LPA.`);
    reasons.push(`Salary range (${range(job.salaryMinLpa, job.salaryMaxLpa)} LPA) meets your expectation.`);
  } else {
    const gap = (c.expectedSalaryLpa - job.salaryMaxLpa) / c.expectedSalaryLpa;
    salary = f('salary', weights, 100 - gap * 250, true, `Pays up to ${job.salaryMaxLpa} LPA, ${Math.round(gap * 100)}% below your expected ${c.expectedSalaryLpa} LPA.`);
    concerns.push(`Salary tops out ${Math.round(gap * 100)}% below your expectation.`);
  }

  if (job.immediateJoiner && c.noticePeriodDays !== null && c.noticePeriodDays > 30) concerns.push(`The job prefers immediate joiners; your notice period is ${c.noticePeriodDays} days.`);

  const factors = [skills, experience, responsibilities, education, location, salary];
  const totalWeight = factors.reduce((a, x) => a + x.weight, 0) || 1;
  const overallScore = Math.round(factors.reduce((a, x) => a + x.score * x.weight, 0) / totalWeight);

  return { overallScore, factors, matchingSkills: [...matchedReq, ...matchedNice], missingSkills: missingReq, reasons, concerns };
}

function f(factor: MatchFactor, weights: MatchWeights, score: number, known: boolean, detail: string): MatchFactorResult {
  return { factor, label: LABELS[factor], weight: weights[factor], score: Math.round(clamp(score)), known, detail };
}

const range = (a: number | null, b: number | null) => (a !== null && a !== b ? `${a}–${b}` : `${b}`);

function scoreLocation(c: CandidateFacts, job: JobRequirements, weights: MatchWeights, reasons: string[], concerns: string[]): MatchFactorResult {
  const prefs = [...c.preferredLocations, ...(c.currentLocation ? [c.currentLocation] : [])].map(normCity).filter(Boolean);
  const wantsRemote = c.preferredWorkModes.includes('REMOTE') || prefs.includes('remote');
  const jobCities = (job.location ?? '').split(/[,/|]| or /i).map(normCity).filter((x) => x && x !== 'remote' && x !== 'india');
  if (job.workMode === 'REMOTE') {
    const ok = !c.preferredWorkModes.length || wantsRemote;
    if (ok) reasons.push('Remote role matches your work-mode preference.');
    return f('location', weights, ok ? 100 : 80, true, ok ? 'Remote role.' : 'Remote role (you did not list remote as a preference).');
  }
  if (!jobCities.length && !job.workMode) return f('location', weights, 70, false, 'The job does not state a location or work mode.');
  if (!prefs.length && !c.preferredWorkModes.length) return f('location', weights, 70, true, 'Add preferred locations / work modes to score this.');
  const cityMatch = jobCities.some((jc) => prefs.some((p) => p === jc));
  const modeOk = !job.workMode || !c.preferredWorkModes.length || c.preferredWorkModes.includes(job.workMode);
  if (cityMatch && modeOk) {
    reasons.push(`Location (${job.location}) is one of your preferred locations.`);
    return f('location', weights, 100, true, `${job.location}${job.workMode ? ` · ${job.workMode.toLowerCase()}` : ''} matches your preferences.`);
  }
  if (cityMatch) return f('location', weights, 70, true, `${job.location} matches, but ${job.workMode?.toLowerCase()} is not one of your preferred work modes.`);
  if (!jobCities.length) return f('location', weights, modeOk ? 75 : 45, true, `Location not stated; work mode is ${job.workMode?.toLowerCase()}.`);
  concerns.push(`Location ${job.location} is not in your preferred locations.`);
  return f('location', weights, wantsRemote && job.workMode !== 'ONSITE' ? 35 : 25, true, `${job.location} is not in your preferred locations.`);
}

function normCity(s: string): string {
  const t = s.trim().toLowerCase().replace(/[^a-z ]/g, '').trim();
  const alias: Record<string, string> = { bangalore: 'bengaluru', gurgaon: 'gurugram', 'new delhi': 'delhi', cochin: 'kochi', trivandrum: 'thiruvananthapuram', mysore: 'mysuru', bombay: 'mumbai', madras: 'chennai', 'work from home': 'remote', wfh: 'remote' };
  return alias[t] ?? t;
}

const STOP = new Set('a an and are as at be by for from has have in is it of on or our the to we will with you your this that their they who what work working team teams using use including etc role job experience years year strong good knowledge ability able skills skill'.split(' '));

export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9+#. ]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ''))
    .filter((t) => t.length > 1 && !STOP.has(t));
}

export function lexicalCosine(a: string, b: string): number {
  const tf = (ts: string[]) => ts.reduce((m, t) => m.set(t, (m.get(t) ?? 0) + 1), new Map<string, number>());
  const A = tf(tokens(a));
  const B = tf(tokens(b));
  let dot = 0;
  for (const [t, v] of A) dot += v * (B.get(t) ?? 0);
  const norm = (m: Map<string, number>) => Math.sqrt([...m.values()].reduce((s, v) => s + v * v, 0));
  const d = norm(A) * norm(B);
  return d ? dot / d : 0;
}

const SENIORITY = /\b(senior|sr|junior|jr|lead|principal|staff|associate|trainee|intern|head|chief)\b/gi;

/** 0..1: overlap of role words between the candidate's titles and the job title (seniority ignored). */
export function titleAlignment(titles: string[], jobTitle: string): number {
  const jt = new Set(tokens(jobTitle.replace(SENIORITY, '')));
  if (!jt.size) return 0;
  let best = 0;
  for (const t of titles) {
    const ct = new Set(tokens(t.replace(SENIORITY, '')));
    const inter = [...jt].filter((x) => ct.has(x)).length;
    best = Math.max(best, inter / jt.size);
  }
  return best;
}

export function educationLevelOf(degrees: (string | null)[]): EducationLevel | null {
  let best: EducationLevel | null = null;
  const rank = (l: EducationLevel) => EDU_RANK[l];
  for (const d of degrees) {
    if (!d) continue;
    const l: EducationLevel = /ph\.?\s?d|doctor/i.test(d)
      ? 'phd'
      : /master|m\.?\s?tech|mca|m\.?\s?sc|mba|m\.?\s?e\b|m\.?\s?com|pgdm|post\s*grad/i.test(d)
        ? 'master'
        : /bachelor|b\.?\s?tech|b\.?\s?e\b|bca|b\.?\s?sc|b\.?\s?com|bba|b\.?\s?a\b|graduat/i.test(d)
          ? 'bachelor'
          : /diploma|polytechnic/i.test(d)
            ? 'diploma'
            : 'none';
    if (!best || rank(l) > rank(best)) best = l;
  }
  return best;
}

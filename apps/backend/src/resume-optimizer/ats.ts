import type { AtsCheck, ExperienceItem, ParsedResume } from '@careerpilot/shared-types';
import { findKnownSkills } from '../resumes/parser/skill-dictionary';
import { tokens } from '../job-matching/match-engine';

const ACTION_VERBS = new Set(
  'built developed designed led implemented created improved reduced increased migrated optimized optimised delivered owned architected launched automated mentored refactored integrated deployed managed established streamlined introduced collaborated drove achieved engineered scaled shipped resolved analysed analyzed coordinated maintained'.split(' '),
);

export interface AtsInput {
  text: string;
  parsed: ParsedResume | null;
  jobSkills: string[] | null;
  profileSkills: string[];
}

export interface AtsResult {
  atsScore: number;
  checks: AtsCheck[];
  keywordCoverage: number | null;
  keywordsPresent: string[];
  keywordsToAdd: string[];
  keywordsMissing: string[];
  suggestions: string[];
}

/** Deterministic ATS-readiness checks on the resume text (no AI). */
export function analyzeAts(input: AtsInput): AtsResult {
  const { text, parsed } = input;
  const checks: AtsCheck[] = [];
  const suggestions: string[] = [];
  const words = tokens(text).length;
  const bullets = parsed?.experiences.flatMap((e) => e.responsibilities) ?? [];

  const add = (key: string, label: string, status: AtsCheck['status'], detail: string, suggestion?: string) => {
    checks.push({ key, label, status, detail });
    if (suggestion && status !== 'pass') suggestions.push(suggestion);
  };

  const hasEmail = !!parsed?.contact.email;
  const hasPhone = !!parsed?.contact.phone;
  add('contact', 'Contact details', hasEmail && hasPhone ? 'pass' : hasEmail || hasPhone ? 'warn' : 'fail', hasEmail && hasPhone ? 'Email and phone found.' : `Missing ${[!hasEmail && 'email', !hasPhone && 'phone'].filter(Boolean).join(' and ')}.`, 'Put your email and phone number as plain text at the top of the resume.');

  const sections = new Set(parsed?.sectionsFound ?? []);
  const missingSections = ['experience', 'skills', 'education'].filter((s) => !sections.has(s));
  add('sections', 'Standard section headings', missingSections.length ? (missingSections.length > 1 ? 'fail' : 'warn') : 'pass', missingSections.length ? `ATS parsers look for these headings: ${missingSections.join(', ')}.` : 'Experience, Skills and Education headings found.', `Use standard headings such as "Experience", "Skills" and "Education".`);

  add('length', 'Length', words < 200 ? 'fail' : words > 1400 ? 'warn' : 'pass', `About ${words} meaningful words.`, words < 200 ? 'Your resume looks very short - describe your roles and achievements in more detail.' : 'Consider trimming to the most relevant 1-2 pages.');

  const dated = parsed?.experiences.filter((e) => e.startDate).length ?? 0;
  const roles = parsed?.experiences.length ?? 0;
  add('dates', 'Dated roles', roles === 0 ? 'fail' : dated === roles ? 'pass' : 'warn', roles === 0 ? 'No roles could be read.' : `${dated} of ${roles} roles have readable dates.`, 'Write role dates as "Jan 2022 – Present" on the same line as, or directly under, the job title.');

  add('bullets', 'Bullet points', bullets.length >= roles * 2 && roles > 0 ? 'pass' : bullets.length > 0 ? 'warn' : 'fail', `${bullets.length} bullet point(s) across ${roles} role(s).`, 'Describe each role with 3-6 bullet points.');

  const quantified = bullets.filter((b) => /\d/.test(b)).length;
  add('impact', 'Quantified impact', quantified >= 3 ? 'pass' : quantified >= 1 ? 'warn' : 'fail', `${quantified} bullet(s) contain numbers or percentages.`, 'Add measurable results you actually achieved (e.g. "reduced load time by 40%").');

  const action = bullets.filter((b) => ACTION_VERBS.has(b.split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, '') ?? '')).length;
  add('verbs', 'Action verbs', bullets.length && action / bullets.length >= 0.6 ? 'pass' : bullets.length ? 'warn' : 'fail', bullets.length ? `${action} of ${bullets.length} bullets start with an action verb.` : 'No bullets to evaluate.', 'Start bullets with verbs like Built, Led, Improved, Reduced.');

  const resumeSkills = new Set(findKnownSkills(text).map((s) => s.name.toLowerCase()));
  add('skills', 'Recognisable skills', resumeSkills.size >= 8 ? 'pass' : resumeSkills.size >= 4 ? 'warn' : 'fail', `${resumeSkills.size} recognisable technical skills.`, 'List your technical skills explicitly in a Skills section.');

  let keywordCoverage: number | null = null;
  let keywordsPresent: string[] = [];
  let keywordsToAdd: string[] = [];
  let keywordsMissing: string[] = [];
  if (input.jobSkills?.length) {
    const profile = new Set(input.profileSkills.map((s) => s.toLowerCase()));
    keywordsPresent = input.jobSkills.filter((s) => resumeSkills.has(s.toLowerCase()));
    keywordsToAdd = input.jobSkills.filter((s) => !resumeSkills.has(s.toLowerCase()) && profile.has(s.toLowerCase()));
    keywordsMissing = input.jobSkills.filter((s) => !resumeSkills.has(s.toLowerCase()) && !profile.has(s.toLowerCase()));
    keywordCoverage = Math.round((keywordsPresent.length / input.jobSkills.length) * 100);
    add('keywords', 'Job keyword coverage', keywordCoverage >= 70 ? 'pass' : keywordCoverage >= 40 ? 'warn' : 'fail', `${keywordsPresent.length} of ${input.jobSkills.length} job skills appear in your resume.`);
    if (keywordsToAdd.length) suggestions.unshift(`Mention these skills from your profile in the resume: ${keywordsToAdd.join(', ')}.`);
    if (keywordsMissing.length) suggestions.push(`The job also asks for ${keywordsMissing.join(', ')}. Only add them if you genuinely have that experience.`);
  }

  const points = checks.reduce((a, c) => a + (c.status === 'pass' ? 1 : c.status === 'warn' ? 0.5 : 0), 0);
  return { atsScore: Math.round((points / checks.length) * 100), checks, keywordCoverage, keywordsPresent, keywordsToAdd, keywordsMissing, suggestions };
}

/** Orders responsibilities so the most job-relevant come first. Nothing is added or reworded. */
export function prioritiseBullets(experiences: ExperienceItem[], jobKeywords: string[]): ExperienceItem[] {
  const kw = jobKeywords.map((k) => k.toLowerCase());
  const score = (b: string) => kw.filter((k) => b.toLowerCase().includes(k)).length;
  return experiences.map((e) => ({ ...e, responsibilities: [...e.responsibilities].sort((a, b) => score(b) - score(a)) }));
}

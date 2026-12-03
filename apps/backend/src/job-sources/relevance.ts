import { tokens } from '../job-matching/match-engine';
import { findKnownSkills } from '../resumes/parser/skill-dictionary';

/**
 * Words of a text, plus adjacent pairs joined ("Front End" / "Front-End" -> "frontend"), so target words
 * match whole words only: "ui" matches "UI Developer" but not "Build Engineer" or "Quality Analyst".
 */
export function titleWords(title: string): Set<string> {
  const w = tokens(title);
  return new Set([...w, ...w.slice(1).map((x, i) => w[i] + x)]);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when a whole target word or a whole keyword phrase appears in the title. */
export function titleMatches(title: string, roleWords: Iterable<string>, keywords: string[]): boolean {
  const words = titleWords(title);
  for (const w of roleWords) if (words.has(w)) return true;
  const lower = title.toLowerCase();
  return keywords.some((k) => k.trim().length > 1 && new RegExp(`(^|[^a-z0-9])${escape(k.trim().toLowerCase())}($|[^a-z0-9])`).test(lower));
}

/**
 * Title words that name a different discipline. A job whose title contains one is not relevant unless the word
 * is one of the user's own target words or skills (a PHP developer keeps "PHP" roles, a Python developer keeps "Python").
 */
const OTHER_DISCIPLINES = [
  'qa', 'quality', 'test', 'tester', 'testing', 'sdet',
  'data', 'scientist', 'analyst', 'analytics', 'ml',
  'devops', 'sre', 'infrastructure', 'security', 'network', 'cloud', 'platform',
  'python', 'java', 'golang', 'ruby', 'rails', 'scala', 'rust', 'c++', 'kotlin', 'elixir', 'django',
  'ios', 'android', 'mobile', 'embedded', 'firmware', 'hardware',
  'salesforce', 'sap', 'servicenow',
  'sales', 'marketing', 'recruiter', 'recruiting', 'hr', 'finance', 'accountant', 'legal', 'collection', 'collections',
  'support', 'designer', 'manager', 'director', 'intern', 'internship',
];

/** Titles with these words are a different job even when they also name a target role ("Frontend QA Engineer"). */
const NOT_A_DEVELOPER_ROLE = new Set(['qa', 'quality', 'test', 'tester', 'testing', 'sdet', 'sales', 'marketing', 'recruiter', 'recruiting', 'hr', 'designer', 'manager', 'director', 'intern', 'internship', 'collection', 'collections', 'support', 'accountant', 'legal', 'finance']);

export interface RelevanceInput {
  roleWords: Set<string>;
  keywords: string[];
  skills: string[];
}

/**
 * Keeps a discovered job when its title names one of the user's target roles, or - for generic titles such as
 * "Software Engineer" or "Web Developer" - when its description mentions a target role word AND at least three of
 * the user's skills. Titles from a different discipline are dropped either way.
 */
export function makeRelevance({ roleWords, keywords, skills }: RelevanceInput): (j: { title: string; description: string }) => boolean {
  const mine = new Set(skills.map((s) => s.toLowerCase()));
  const own = new Set([...roleWords, ...skills.flatMap((s) => tokens(s))]);
  const blocked = OTHER_DISCIPLINES.filter((w) => !own.has(w));
  const coreWords = [...roleWords].filter((w) => w.length >= 3);
  const blockedEvenForTargetTitles = blocked.filter((w) => NOT_A_DEVELOPER_ROLE.has(w));
  return (j) => {
    const title = titleWords(j.title);
    // "Frontend Engineer, Data Visualization" stays; "Frontend QA Engineer" or "UI/UX Designer" does not.
    if (titleMatches(j.title, roleWords, keywords)) return !blockedEvenForTargetTitles.some((w) => title.has(w));
    if (blocked.some((w) => title.has(w))) return false;
    if (roleWords.size === 0 && mine.size === 0) return true; // no profile yet: keep everything
    const text = `${j.title}\n${j.description.slice(0, 6000)}`;
    if (coreWords.length && !coreWords.some((w) => titleWords(text).has(w))) return false;
    return findKnownSkills(text).filter((s) => mine.has(s.name.toLowerCase())).length >= 3;
  };
}

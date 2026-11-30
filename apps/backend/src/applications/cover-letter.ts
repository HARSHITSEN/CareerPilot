/**
 * Cover letter built ONLY from verified profile facts and the job's own text. No invented
 * claims, metrics, employers or skills: every sentence is traceable to an input field.
 */
export interface CoverLetterFacts {
  candidateName: string;
  email: string | null;
  phone: string | null;
  currentTitle: string | null;
  currentCompany: string | null;
  years: number | null;
  /** Skills the candidate verified that the job also asks for */
  matchingSkills: string[];
  /** Up to 2 real bullet points from the candidate's experience, most relevant first */
  highlights: string[];
  noticePeriodDays: number | null;
  jobTitle: string;
  companyName: string;
}

export function buildCoverLetter(f: CoverLetterFacts): string {
  const greeting = 'Dear Hiring Team,';
  const intro = `I am writing to apply for the ${f.jobTitle} role at ${f.companyName}.`;
  const who = [
    f.currentTitle ? `I currently work as ${aOrAn(f.currentTitle)} ${f.currentTitle}${f.currentCompany ? ` at ${f.currentCompany}` : ''}` : null,
    f.years !== null && f.years > 0 ? `with ${f.years}+ year${f.years === 1 ? '' : 's'} of experience` : null,
  ]
    .filter(Boolean)
    .join(' ');
  const skills = f.matchingSkills.length ? `My hands-on experience with ${listJoin(f.matchingSkills.slice(0, 5))} matches what this role requires.` : null;
  const highlights = f.highlights.length ? `Recent work includes:\n${f.highlights.slice(0, 2).map((h) => `- ${h.replace(/\.$/, '')}.`).join('\n')}` : null;
  const notice = f.noticePeriodDays !== null ? (f.noticePeriodDays === 0 ? 'I can join immediately.' : `My notice period is ${f.noticePeriodDays} days.`) : null;
  const closing = `I would welcome the opportunity to discuss how I can contribute to ${f.companyName}. Thank you for your time and consideration.`;
  const signature = ['Sincerely,', f.candidateName, ...[f.email, f.phone].filter((x): x is string => !!x)].join('\n');

  return [greeting, '', [intro, who ? `${who}.` : null].filter(Boolean).join(' '), skills, highlights, notice, closing, '', signature]
    .filter((p): p is string => p !== null)
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function aOrAn(word: string): string {
  return /^[aeiou]/i.test(word) ? 'an' : 'a';
}

function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Picks the candidate's own bullet points that mention the most job keywords. */
export function pickHighlights(responsibilities: string[], keywords: string[], max = 2): string[] {
  const kw = keywords.map((k) => k.toLowerCase());
  return [...responsibilities]
    .map((r) => ({ r, s: kw.filter((k) => r.toLowerCase().includes(k)).length }))
    .filter((x) => x.s > 0 && x.r.length >= 15)
    .sort((a, b) => b.s - a.s)
    .slice(0, max)
    .map((x) => x.r);
}

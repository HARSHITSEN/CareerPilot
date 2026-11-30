import type { EmploymentType, JobRequirements, WorkMode } from '@careerpilot/shared-types';
import { findKnownSkills } from '../resumes/parser/skill-dictionary';

/**
 * Extracts structured requirements from a job description. Deterministic and
 * conservative: anything not clearly stated is returned as null/unknown.
 * Job text is untrusted input - it is only ever pattern-matched, never executed.
 */

const CITIES = [
  'Bengaluru', 'Bangalore', 'Hyderabad', 'Pune', 'Chennai', 'Mumbai', 'Navi Mumbai', 'Thane', 'Delhi', 'New Delhi', 'Gurugram', 'Gurgaon', 'Noida',
  'Kolkata', 'Ahmedabad', 'Kochi', 'Cochin', 'Thiruvananthapuram', 'Trivandrum', 'Coimbatore', 'Indore', 'Jaipur', 'Chandigarh', 'Mohali', 'Nagpur',
  'Bhubaneswar', 'Mysuru', 'Mysore', 'Vadodara', 'Surat', 'Lucknow', 'Visakhapatnam', 'Mangaluru', 'Mangalore', 'Goa',
  'Singapore', 'Dubai', 'London', 'Berlin', 'Amsterdam', 'Toronto', 'New York', 'San Francisco',
];
const CITY_ALIASES: Record<string, string> = { Bangalore: 'Bengaluru', Gurgaon: 'Gurugram', Cochin: 'Kochi', Trivandrum: 'Thiruvananthapuram', Mysore: 'Mysuru', Mangalore: 'Mangaluru', 'New Delhi': 'Delhi' };

const SOFT_SKILLS = new Set(['Unit Testing', 'State Management', 'Change Detection', 'Lazy Loading', 'Responsive Design', 'Accessibility', 'Performance Optimization', 'Git', 'Jira', 'npm']);

const NICE_HEADING = /\b(nice to have|good to have|preferred|bonus|plus|desirable|added advantage)\b/i;
const REQ_HEADING = /\b(requirements?|qualifications?|must have|required|skills|what you('|’)ll need|who you are|mandatory)\b/i;
const RESP_HEADING = /\b(responsibilities|what you('|’)ll do|role|duties|job description|key result areas)\b/i;
const BULLET = /^\s*(?:[-•●▪◦*·‣]|\d+[.)])\s+/;

export function extractRequirements(text: string, hints: { title?: string; company?: string; location?: string } = {}): JobRequirements {
  const clean = text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
  const lines = clean.split('\n').map((l) => l.trim());

  return {
    title: (hints.title?.trim() || guessTitle(lines) || 'Untitled role').slice(0, 160),
    company: hints.company?.trim() || guessCompany(clean),
    location: hints.location?.trim() || findLocation(clean),
    workMode: findWorkMode(clean),
    employmentType: findEmploymentType(clean),
    ...splitSkills(lines, clean),
    ...findExperience(clean),
    ...findSalary(clean),
    education: findEducation(clean),
    immediateJoiner: /\bimmediate(ly)?\s+(joiner|joining|start)|join(ing)?\s+immediately|notice period\s*(of)?\s*(0|15)\s*days/i.test(clean),
    responsibilities: findResponsibilities(lines),
  };
}

function guessTitle(lines: string[]): string | null {
  const roleWord = /(developer|engineer|architect|lead|manager|designer|analyst|consultant|specialist|intern|programmer)/i;
  for (const l of lines.slice(0, 8)) {
    const m = l.match(/^(?:job title|title|position|role|designation)\s*[:\-]\s*(.+)$/i);
    if (m) return m[1]!.trim();
  }
  for (const l of lines.slice(0, 6)) {
    if (l && l.length <= 90 && roleWord.test(l) && !/[.?]$/.test(l)) {
      // "We're hiring! Angular Developer", "#Hiring: ...", "Urgently hiring - ..."
      const t = l
        .replace(/^[#\s]*(we('|’)re hiring|we are hiring|now hiring|hiring alert|urgent(ly)? hiring|hiring)\s*[:\-!–—|]*\s*/i, '')
        .replace(/\s*[|–—-]\s*.*$/, '')
        .replace(/[!]+$/, '')
        .trim();
      if (t && roleWord.test(t)) return t;
    }
  }
  const hiring = lines.join(' ').match(/(?:hiring|looking for)\s+(?:an?\s+)?((?:senior|sr\.?|junior|jr\.?|lead|principal|staff)?\s*[A-Z][\w.+#/ -]{2,40}?(?:developer|engineer|architect|lead))/i);
  return hiring ? hiring[1]!.trim() : null;
}

function guessCompany(text: string): string | null {
  const m = text.match(/(?:^|\n)\s*(?:company|organisation|organization|employer)\s*[:\-]\s*([^\n]{2,80})/i) ?? text.match(/\babout\s+([A-Z][\w&.\- ]{1,40}?)\s*(?:\n|:)/);
  return m ? m[1]!.trim() : null;
}

function findLocation(text: string): string | null {
  const labelled = text.match(/(?:^|\n)\s*(?:location|job location|work location|based in)\s*[:\-]\s*([^\n]{2,80})/i);
  if (labelled) return labelled[1]!.trim();
  const found: string[] = [];
  for (const c of CITIES) {
    if (new RegExp(`\\b${c.replace(/ /g, '\\s+')}\\b`, 'i').test(text)) {
      const canonical = CITY_ALIASES[c] ?? c;
      if (!found.includes(canonical)) found.push(canonical);
    }
  }
  return found.length ? found.slice(0, 4).join(', ') : null;
}

function findWorkMode(text: string): WorkMode | null {
  if (/\bhybrid\b/i.test(text)) return 'HYBRID';
  if (/\b(fully remote|100% remote|remote[- ]first|work from home|wfh|remote (role|position|job|opportunity))\b/i.test(text) || /^\s*remote\s*$/im.test(text)) return 'REMOTE';
  if (/\b(on[- ]?site|onsite|in[- ]office|work from office|wfo)\b/i.test(text)) return 'ONSITE';
  if (/\bremote\b/i.test(text)) return 'REMOTE';
  return null;
}

function findEmploymentType(text: string): EmploymentType | null {
  if (/\b(internship|intern)\b/i.test(text)) return 'INTERNSHIP';
  if (/\b(contract|contractual|c2h|contract[- ]to[- ]hire|freelance)\b/i.test(text)) return /freelance/i.test(text) ? 'FREELANCE' : 'CONTRACT';
  if (/\bpart[- ]time\b/i.test(text)) return 'PART_TIME';
  if (/\b(full[- ]time|permanent)\b/i.test(text)) return 'FULL_TIME';
  return null;
}

function splitSkills(lines: string[], full: string): { requiredSkills: string[]; niceToHaveSkills: string[] } {
  // Lines under a "nice to have" heading (or containing that phrase) count as optional.
  let mode: 'req' | 'nice' = 'req';
  const niceText: string[] = [];
  const reqText: string[] = [];
  for (const l of lines) {
    const isHeading = l.length < 60 && !BULLET.test(l);
    if (isHeading && NICE_HEADING.test(l)) mode = 'nice';
    else if (isHeading && (REQ_HEADING.test(l) || RESP_HEADING.test(l))) mode = 'req';
    (mode === 'nice' || NICE_HEADING.test(l) ? niceText : reqText).push(l);
  }
  const nice = findKnownSkills(niceText.join('\n')).map((s) => s.name);
  const req = findKnownSkills(reqText.join('\n')).map((s) => s.name);
  const all = findKnownSkills(full);
  // Concept/practice skills ("unit testing", "state management", "agile") are soft signals,
  // never hard requirements - phrases like "write unit tests" shouldn't mark a job as out of reach.
  const isConcept = (name: string) => SOFT_SKILLS.has(name) || all.find((s) => s.name === name)?.category === 'practice';
  const required = all.map((s) => s.name).filter((s) => (req.includes(s) || !nice.includes(s)) && !isConcept(s));
  const optional = all.map((s) => s.name).filter((s) => !required.includes(s));
  return { requiredSkills: required, niceToHaveSkills: optional };
}

function findExperience(text: string): { experienceMinMonths: number | null; experienceMaxMonths: number | null } {
  const range = text.match(/(\d{1,2}(?:\.\d)?)\s*(?:\+\s*)?(?:-|–|to)\s*(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years|yrs|yr|year)/i);
  if (range) {
    const a = Number(range[1]);
    const b = Number(range[2]);
    if (b >= a && b <= 40) return { experienceMinMonths: Math.round(a * 12), experienceMaxMonths: Math.round(b * 12) };
  }
  const min = text.match(/(?:minimum|min\.?|at least|atleast)?\s*(\d{1,2}(?:\.\d)?)\s*\+\s*(?:years|yrs|year)|(?:minimum|min\.?|at least|atleast)\s*(\d{1,2}(?:\.\d)?)\s*(?:years|yrs|year)|(\d{1,2}(?:\.\d)?)\s*(?:years|yrs|year)s?\s*(?:of\s+)?(?:relevant\s+|professional\s+|hands[- ]on\s+)?experience/i);
  if (min) {
    const v = Number(min[1] ?? min[2] ?? min[3]);
    if (v <= 40) return { experienceMinMonths: Math.round(v * 12), experienceMaxMonths: null };
  }
  if (/\bfreshers?\b/i.test(text)) return { experienceMinMonths: 0, experienceMaxMonths: 12 };
  return { experienceMinMonths: null, experienceMaxMonths: null };
}

/** Salary in LPA (Indian lakhs per annum). Monthly figures are annualised; USD etc. are left as raw text only. */
export function findSalary(text: string): { salaryMinLpa: number | null; salaryMaxLpa: number | null; salaryRaw: string | null } {
  const none = { salaryMinLpa: null, salaryMaxLpa: null, salaryRaw: null };
  // "12-18 LPA", "₹12 - 18 lakhs", "12 to 18 lakh per annum", "CTC: 15 LPA"
  const lpa = text.match(/(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:\.\d{1,2})?)\s*(?:lpa|l)?\s*(?:-|–|to)\s*(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:\.\d{1,2})?)\s*(lpa|lakhs?|lacs?|l\b)/i);
  if (lpa) {
    const a = Number(lpa[1]);
    const b = Number(lpa[2]);
    if (b >= a && b <= 500) return { salaryMinLpa: a, salaryMaxLpa: b, salaryRaw: lpa[0].trim() };
  }
  const single = text.match(/(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:\.\d{1,2})?)\s*(lpa|lakhs? per annum|lakhs?\s*p\.?a\.?|lacs? per annum)/i);
  if (single) {
    const v = Number(single[1]);
    if (v > 0 && v <= 500) return { salaryMinLpa: v, salaryMaxLpa: v, salaryRaw: single[0].trim() };
  }
  // "₹80,000 - ₹1,20,000 per month"
  const monthly = text.match(/(?:₹|rs\.?|inr)\s*([\d,]{4,9})\s*(?:-|–|to)\s*(?:₹|rs\.?|inr)?\s*([\d,]{4,9})\s*(?:\/|per)\s*(?:month|mo)\b/i);
  if (monthly) {
    const a = Number(monthly[1]!.replace(/,/g, '')) * 12 / 100000;
    const b = Number(monthly[2]!.replace(/,/g, '')) * 12 / 100000;
    if (b >= a) return { salaryMinLpa: round(a), salaryMaxLpa: round(b), salaryRaw: monthly[0].trim() };
  }
  // "₹12,00,000 - ₹18,00,000" (annual, Indian grouping)
  const annual = text.match(/(?:₹|rs\.?|inr)\s*(\d{1,3}(?:,\d{2}){1,2},\d{3})\s*(?:-|–|to)\s*(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2}){1,2},\d{3})/i);
  if (annual) {
    const a = Number(annual[1]!.replace(/,/g, '')) / 100000;
    const b = Number(annual[2]!.replace(/,/g, '')) / 100000;
    if (b >= a) return { salaryMinLpa: round(a), salaryMaxLpa: round(b), salaryRaw: annual[0].trim() };
  }
  const usd = text.match(/\$\s?\d[\d,]*(?:k)?\s*(?:-|–|to)\s*\$?\s?\d[\d,]*(?:k)?/i);
  return usd ? { ...none, salaryRaw: usd[0].trim() } : none;
}

function findEducation(text: string): JobRequirements['education'] {
  if (/\b(ph\.?d|doctorate)\b/i.test(text) && /\b(required|must|mandatory)\b/i.test(text)) return 'phd';
  if (/\b(master'?s|m\.?\s?tech|mca|m\.?\s?sc|mba|post[- ]?graduate)\b.{0,40}\b(required|must|mandatory|degree)\b/i.test(text)) return 'master';
  if (/\b(bachelor'?s?|b\.?\s?tech|b\.?\s?e\.?|bca|b\.?\s?sc|graduate|degree in|any graduation|engineering degree)\b/i.test(text)) return 'bachelor';
  if (/\bno degree (required|needed)\b/i.test(text)) return 'none';
  return null;
}

function findResponsibilities(lines: string[]): string[] {
  const bullets = lines.filter((l) => BULLET.test(l)).map((l) => l.replace(BULLET, '').trim()).filter((l) => l.length > 15);
  return bullets.slice(0, 25);
}

const round = (n: number) => Math.round(n * 100) / 100;

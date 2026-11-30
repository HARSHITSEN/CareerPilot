import type { CertificationItem, EducationItem, ExperienceItem, ParsedResume, ProjectItem } from '@careerpilot/shared-types';
import { canonicalSkill, findKnownSkills } from './skill-dictionary';

/**
 * Deterministic resume parser. Extracts only what literally appears in the text and
 * reports what it could not find as warnings. Output is a *draft* the user reviews
 * and corrects before anything is saved to their profile. AI-assisted refinement
 * (local Ollama) is added in Phase 3 on top of this baseline.
 */

type SectionKey = 'summary' | 'skills' | 'experience' | 'education' | 'projects' | 'certifications' | 'achievements' | 'other';

const HEADINGS: [SectionKey, RegExp][] = [
  ['summary', /^(professional\s+|career\s+)?(summary|profile|objective|about\s+me|overview)$/i],
  ['skills', /^(technical\s+|key\s+|core\s+)?(skills|skill\s+set|competencies|core\s+competencies|technologies|tech\s+stack|technical\s+expertise)(\s+&\s+tools)?$/i],
  ['experience', /^(work\s+|professional\s+|employment\s+|relevant\s+)?(experience|history|employment(\s+history)?|work\s+history|career\s+history)$/i],
  ['education', /^(education(al)?(\s+(background|qualifications?|details))?|academic(s|\s+(background|qualifications?|details))?|qualifications?)$/i],
  ['projects', /^((key|academic|personal|professional|major)\s+)?projects?(\s+(undertaken|handled|details))?$/i],
  ['certifications', /^(certifications?|certificates?|licen[cs]es?(\s+&\s+certifications?)?|courses|trainings?)$/i],
  ['achievements', /^(achievements?|awards?(\s+&\s+achievements?)?|accomplishments?|honou?rs?)$/i],
  ['other', /^(languages|hobbies|interests|personal\s+(details|information)|declaration|references|extra[-\s]?curricular(\s+activities)?)$/i],
];

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const MONTH_RE = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const DATE_RE = `(?:${MONTH_RE}\\s*'?\\d{2,4}|\\d{1,2}[/.-]\\d{4}|\\d{4}[/.-]\\d{1,2}|\\d{4})`;
const RANGE_RE = new RegExp(`(${DATE_RE})\\s*(?:-|–|—|to|till|until)\\s*(${DATE_RE}|present|current|now|till\\s+date|date|ongoing)`, 'i');
const BULLET_RE = /^\s*(?:[-•●▪◦*·‣⁃]|\d+[.)])\s+/;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_RE = /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,5}\)?[\s-]?)?\d{3,5}[\s-]?\d{4,5}/;
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s|,;]+|\b(?:linkedin\.com|github\.com|gitlab\.com)\/[^\s|,;]+/gi;

const DEGREE_RE = /\b(b\.?\s?tech|b\.?\s?e\.?|m\.?\s?tech|m\.?\s?e\.?|b\.?\s?sc|m\.?\s?sc|bca|mca|b\.?\s?com|m\.?\s?com|bba|mba|ph\.?\s?d|diploma|bachelor(?:'s)?|master(?:'s)?|associate|hsc|ssc|12th|10th|higher secondary|secondary school|intermediate|pgdm|b\.?a\.?|m\.?a\.?)\b/i;
const INSTITUTION_RE = /\b(university|college|institute|institution|school|academy|iit|nit|iiit|bits|vidyalaya|polytechnic)\b/i;

export function parseResume(rawText: string, now = new Date()): ParsedResume {
  const text = normalise(rawText);
  const lines = text.split('\n').map((l) => l.trim());
  const warnings: string[] = [];
  const sections = splitSections(lines);

  const contact = extractContact(lines);
  if (!contact.name) warnings.push('Could not identify your name - please enter it.');
  if (!contact.email) warnings.push('No email address found in the document.');
  if (!contact.phone) warnings.push('No phone number found in the document.');

  const skills = extractSkills(sections.get('skills') ?? [], text);
  if (!sections.has('skills')) warnings.push('No dedicated skills section found; skills were recognised from the full text.');

  const experiences = extractExperiences(sections.get('experience') ?? [], now);
  if (!sections.has('experience')) warnings.push('No work-experience section detected.');
  else if (!experiences.length) warnings.push('An experience section exists but no dated roles could be read - add them manually.');

  const educations = extractEducation(sections.get('education') ?? []);
  if (!sections.has('education')) warnings.push('No education section detected.');

  const summaryLines = sections.get('summary') ?? [];
  const summary = summaryLines.filter(Boolean).join(' ').trim() || null;

  return {
    contact,
    headline: extractHeadline(lines, contact.name),
    summary: summary ? summary.slice(0, 2000) : null,
    skills,
    experiences,
    educations,
    projects: extractProjects(sections.get('projects') ?? []),
    certifications: extractCertifications(sections.get('certifications') ?? []),
    achievements: bulletItems(sections.get('achievements') ?? []).slice(0, 30),
    totalExperienceMonths: totalMonths(experiences, now) ?? statedYears(text),
    sectionsFound: [...sections.keys()].filter((k) => k !== 'header'),
    warnings,
  };
}

// ---------------------------------------------------------------------------

function normalise(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[  -​]/g, ' ')
    .replace(/[‘’]/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function headingOf(line: string): SectionKey | null {
  const cleaned = line.replace(/[:|_=*#]+$/g, '').replace(/^[#*\s]+/, '').trim();
  if (!cleaned || cleaned.length > 45) return null;
  for (const [key, re] of HEADINGS) if (re.test(cleaned)) return key;
  return null;
}

/** Map of section -> lines. Lines before the first heading are stored as 'header'. */
function splitSections(lines: string[]): Map<SectionKey | 'header', string[]> {
  const out = new Map<SectionKey | 'header', string[]>();
  let current: SectionKey | 'header' = 'header';
  out.set('header', []);
  for (const line of lines) {
    const h = headingOf(line);
    if (h) {
      current = h;
      if (!out.has(h)) out.set(h, []);
      continue;
    }
    out.get(current)!.push(line);
  }
  return out;
}

function extractContact(lines: string[]): ParsedResume['contact'] {
  const head = lines.slice(0, 15).join('\n');
  const all = lines.join('\n');
  const email = (head.match(EMAIL_RE) ?? all.match(EMAIL_RE))?.[0] ?? null;

  let phone: string | null = null;
  for (const l of lines.slice(0, 20)) {
    if (RANGE_RE.test(l)) continue; // don't mistake date ranges for phone numbers
    const m = l.replace(EMAIL_RE, '').match(PHONE_RE);
    if (m && m[0].replace(/\D/g, '').length >= 10 && m[0].replace(/\D/g, '').length <= 13) {
      phone = m[0].trim();
      break;
    }
  }

  const links = [...new Set((all.match(URL_RE) ?? []).map((u) => u.replace(/[).]+$/, '')))].slice(0, 6);

  let name: string | null = null;
  for (const l of lines.slice(0, 6)) {
    const candidate = l.split(/[|,•]/)[0]!.trim();
    if (!candidate || EMAIL_RE.test(candidate) || /\d/.test(candidate) || headingOf(candidate)) continue;
    if (/^(curriculum vitae|resume|cv)$/i.test(candidate)) continue;
    const words = candidate.split(/\s+/);
    // Every word capitalised (or all-caps), no sentence punctuation: "Priya Sharma", "PRIYA SHARMA", "Ravi K. Iyer"
    if (words.length >= 2 && words.length <= 4 && words.every((w) => /^[A-Z][A-Za-z.'-]*$/.test(w)) && !/[.!?]$/.test(candidate) && candidate.length <= 40) {
      name = words.map((w) => (w === w.toUpperCase() && w.length > 2 ? w[0] + w.slice(1).toLowerCase() : w)).join(' ');
      break;
    }
  }

  let location: string | null = null;
  for (const l of lines.slice(0, 8)) {
    const m = l.match(/(?:location|address|based in)\s*[:\-]\s*([A-Za-z ,]+)/i);
    if (m) {
      location = m[1]!.trim();
      break;
    }
  }
  return { name, email, phone, location, links };
}

function extractHeadline(lines: string[], name: string | null): string | null {
  const start = name ? lines.findIndex((l) => l.includes(name.split(' ')[0]!)) + 1 : 0;
  for (const l of lines.slice(Math.max(0, start), start + 4)) {
    if (!l || EMAIL_RE.test(l) || PHONE_RE.test(l) || headingOf(l)) continue;
    if (/(developer|engineer|architect|designer|lead|manager|consultant|analyst|specialist)/i.test(l) && l.length <= 80) return l;
  }
  return null;
}

function extractSkills(sectionLines: string[], fullText: string): string[] {
  const out = new Map<string, string>();
  const add = (raw: string) => {
    const cleaned = raw.replace(/^[^:]{2,30}:\s*/, '').trim(); // drop "Frontend:" style labels
    if (!cleaned || cleaned.length > 40 || /^(and|etc\.?)$/i.test(cleaned)) return;
    const { name } = canonicalSkill(cleaned);
    const key = name.toLowerCase();
    if (!out.has(key)) out.set(key, name);
  };
  for (const line of sectionLines) {
    if (!line) continue;
    const body = line.replace(BULLET_RE, '');
    const labelled = body.match(/^([^:]{2,30}):\s*(.+)$/);
    const list = labelled ? labelled[2]! : body;
    for (const part of list.split(/[,|;•·/]|\s{2,}|\band\b/)) add(part);
  }
  for (const s of findKnownSkills(fullText)) {
    const key = s.name.toLowerCase();
    if (!out.has(key)) out.set(key, s.name);
  }
  return [...out.values()].slice(0, 80);
}

function parseDate(raw: string): { y: number; m: number } | null {
  const s = raw.toLowerCase().trim().replace(/\.$/, '');
  let m = s.match(new RegExp(`^(${MONTH_RE})\\s*'?(\\d{2,4})$`));
  if (m) {
    const month = MONTHS[m[1]!.replace(/\.$/, '').slice(0, 4)] ?? MONTHS[m[1]!.slice(0, 3)];
    let year = Number(m[2]);
    if (year < 100) year += 2000;
    return month ? { y: year, m: month } : null;
  }
  m = s.match(/^(\d{1,2})[/.-](\d{4})$/);
  if (m) return Number(m[1]) >= 1 && Number(m[1]) <= 12 ? { y: Number(m[2]), m: Number(m[1]) } : null;
  m = s.match(/^(\d{4})[/.-](\d{1,2})$/);
  if (m) return Number(m[2]) >= 1 && Number(m[2]) <= 12 ? { y: Number(m[1]), m: Number(m[2]) } : null;
  m = s.match(/^(\d{4})$/);
  if (m) return { y: Number(m[1]), m: 1 };
  return null;
}

const ym = (d: { y: number; m: number }) => `${d.y}-${String(d.m).padStart(2, '0')}`;

function splitTitleCompany(text: string): { title: string; company: string } {
  const t = text.replace(BULLET_RE, '').replace(/[|,–—-]\s*$/, '').trim();
  const at = t.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
  if (at) return { title: at[1]!.trim(), company: at[2]!.trim() };
  const parts = t.split(/\s*[|–—,]\s*|\s+-\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const roleFirst = /(developer|engineer|architect|designer|lead|manager|intern|consultant|analyst|specialist|programmer|trainee)/i.test(parts[0]!);
    return roleFirst ? { title: parts[0]!, company: parts[1]! } : { title: parts[1]!, company: parts[0]! };
  }
  return { title: t, company: '' };
}

function extractExperiences(section: string[], now: Date): ExperienceItem[] {
  const anchors: number[] = [];
  section.forEach((l, i) => {
    if (RANGE_RE.test(l)) anchors.push(i);
  });
  const items: ExperienceItem[] = [];
  anchors.forEach((idx, n) => {
    const line = section[idx]!;
    const range = line.match(RANGE_RE)!;
    const start = parseDate(range[1]!);
    const endRaw = range[2]!.toLowerCase();
    const isCurrent = /present|current|now|date|ongoing/.test(endRaw);
    const end = isCurrent ? null : parseDate(range[2]!);

    // Title/company: text on the same line before the dates, else the 1-2 preceding non-bullet lines.
    const sameLine = line.replace(RANGE_RE, '').replace(/[()|,–—-]+\s*$/, '').trim();
    const prevStart = n > 0 ? anchors[n - 1]! + 1 : 0;
    const before = section.slice(Math.max(prevStart, idx - 2), idx).filter((l) => l && !BULLET_RE.test(l));
    let title = '';
    let company = '';
    if (sameLine && sameLine.length > 2) {
      ({ title, company } = splitTitleCompany(sameLine));
      if (!company && before.length) company = before[before.length - 1]!;
    } else if (before.length >= 2) {
      const a = splitTitleCompany(before[before.length - 2]!);
      const b = before[before.length - 1]!;
      if (a.company) ({ title, company } = a);
      else {
        title = a.title;
        company = b;
      }
    } else if (before.length === 1) {
      ({ title, company } = splitTitleCompany(before[0]!));
    }

    const nextAnchor = anchors[n + 1] ?? section.length;
    const bodyEnd = nextAnchor - (nextAnchor < section.length ? countHeaderLines(section, nextAnchor, idx) : 0);
    const body = section.slice(idx + 1, bodyEnd).filter(Boolean);
    const responsibilities = body.filter((l) => BULLET_RE.test(l)).map((l) => l.replace(BULLET_RE, '').trim());
    const description = body.filter((l) => !BULLET_RE.test(l)).join(' ').trim() || null;

    if (!title && !company) return;
    items.push({
      title: title.slice(0, 120),
      company: company.slice(0, 160),
      location: null,
      startDate: start ? ym(start) : null,
      endDate: end ? ym(end) : null,
      isCurrent,
      description: description ? description.slice(0, 2000) : null,
      responsibilities: responsibilities.slice(0, 25),
    });
  });
  void now;
  return items;
}

/** Lines just above the next anchor that belong to the next role's title/company. */
function countHeaderLines(section: string[], nextAnchor: number, floor: number): number {
  const sameLineHasTitle = section[nextAnchor]!.replace(RANGE_RE, '').trim().length > 2;
  let n = 0;
  for (let i = nextAnchor - 1; i > floor && n < (sameLineHasTitle ? 1 : 2); i--) {
    if (!section[i] || BULLET_RE.test(section[i]!)) break;
    n++;
  }
  return n;
}

function extractEducation(section: string[]): EducationItem[] {
  const lines = section.filter(Boolean).map((l) => l.replace(BULLET_RE, '').trim());
  const isAnchor = (l: string) => DEGREE_RE.test(l) || INSTITUTION_RE.test(l);
  const items: EducationItem[] = [];
  let i = 0;
  while (i < lines.length) {
    if (!isAnchor(lines[i]!)) {
      i++;
      continue;
    }
    // An entry is this line plus following non-anchor lines (dates, grade), max 3 lines.
    const block = [lines[i]!];
    let j = i + 1;
    while (j < lines.length && block.length < 3 && !isAnchor(lines[j]!)) block.push(lines[j++]!);
    // A degree-only line directly followed by an institution-only line is one entry.
    const next = lines[j];
    const degreeOnly = (l: string) => DEGREE_RE.test(l) && !INSTITUTION_RE.test(l);
    const institutionOnly = (l: string) => INSTITUTION_RE.test(l) && !DEGREE_RE.test(l);
    if (block.length === 1 && next && ((degreeOnly(block[0]!) && institutionOnly(next)) || (institutionOnly(block[0]!) && degreeOnly(next)))) {
      block.push(lines[j++]!);
      while (j < lines.length && block.length < 4 && !isAnchor(lines[j]!)) block.push(lines[j++]!);
    }
    i = j;

    const joined = block.join(' | ');
    const range = joined.match(RANGE_RE);
    const years = joined.match(/\b(?:19|20)\d{2}\b/g) ?? [];
    const grade = joined.match(/\b(?:cgpa|gpa|percentage|score|grade)\s*[:\-]?\s*([\d.]+\s*(?:\/\s*10|%)?)|\b(\d{2}(?:\.\d+)?\s*%)/i);

    // Split into parts and classify each: institution, degree (+ field), or noise (dates, grade).
    const parts = block
      .flatMap((l) => l.split(/\s*[|,–—]\s*|\s+-\s+/))
      .map((p) =>
        p
          .replace(RANGE_RE, '')
          .replace(/\(?\s*\b(?:19|20)\d{2}\b\s*\)?/g, '')
          .replace(/\b(?:cgpa|gpa|percentage|score|grade)\b.*$/i, '')
          .trim(),
      )
      .filter((p) => p.length > 1);
    const institution = parts.find((p) => INSTITUTION_RE.test(p) && !DEGREE_RE.test(p)) ?? parts.find((p) => INSTITUTION_RE.test(p)) ?? null;
    const degreePart = parts.find((p) => DEGREE_RE.test(p) && p !== institution) ?? null;
    let degree: string | null = null;
    let field: string | null = null;
    if (degreePart) {
      const m = degreePart.match(/^(.*?)\s+(?:in|of)\s+(.+)$/i);
      degree = (m ? m[1]! : degreePart).trim();
      field = m ? m[2]!.trim() : null;
    }
    if (!institution && !degree) continue;

    const start = range ? parseDate(range[1]!) : years.length >= 2 ? { y: Number(years[0]), m: 1 } : null;
    const end = range ? parseDate(range[2]!) : years.length ? { y: Number(years[years.length - 1]), m: 1 } : null;
    items.push({
      institution: (institution ?? degree ?? '').slice(0, 160),
      degree: degree ? degree.slice(0, 120) : null,
      fieldOfStudy: field ? field.slice(0, 120) : null,
      startDate: start ? ym(start) : null,
      endDate: end ? ym(end) : null,
      grade: grade ? (grade[1] ?? grade[2] ?? '').replace(/\s+/g, '') : null,
    });
  }
  const seen = new Set<string>();
  return items
    .filter((e) => {
      const k = `${e.institution}|${e.degree}`.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 10);
}

function extractProjects(section: string[]): ProjectItem[] {
  const items: ProjectItem[] = [];
  let current: { name: string; lines: string[] } | null = null;
  const flush = () => {
    if (!current) return;
    const body = current.lines.join(' ');
    const techLine = current.lines.find((l) => /^(tech(nologies|\s*stack)?|tools|built with|stack)\s*[:\-]/i.test(l.replace(BULLET_RE, '')));
    const technologies = techLine
      ? techLine.replace(BULLET_RE, '').replace(/^[^:\-]+[:\-]\s*/, '').split(/[,|/]/).map((t) => canonicalSkill(t).name).filter(Boolean)
      : findKnownSkills(`${current.name} ${body}`).map((s) => s.name);
    const url = (body.match(URL_RE) ?? [])[0] ?? null;
    const description = current.lines.filter((l) => l !== techLine).map((l) => l.replace(BULLET_RE, '')).join(' ').trim();
    items.push({ name: current.name.slice(0, 160), description: description ? description.slice(0, 1500) : null, technologies: [...new Set(technologies)].slice(0, 20), url });
    current = null;
  };
  for (const raw of section) {
    if (!raw) continue;
    const isBullet = BULLET_RE.test(raw);
    const looksLikeTitle = !isBullet && raw.length <= 90 && !/[.]$/.test(raw) && !/^(tech(nologies|\s*stack)?|tools|built with|stack)\s*[:\-]/i.test(raw);
    if (looksLikeTitle && (!current || current.lines.length > 0)) {
      flush();
      current = { name: raw.replace(/[:|–—-]\s*$/, '').trim(), lines: [] };
    } else if (current) {
      current.lines.push(raw);
    } else {
      current = { name: raw.replace(BULLET_RE, '').slice(0, 90), lines: [] };
    }
  }
  flush();
  return items.slice(0, 15);
}

function extractCertifications(section: string[]): CertificationItem[] {
  return bulletItems(section)
    .slice(0, 20)
    .map((line) => {
      const year = line.match(/\b(19|20)\d{2}\b/);
      const parts = line.split(/\s*[|–—,]\s*|\s+-\s+/).filter(Boolean);
      const issuer = parts.length > 1 ? parts.find((p, i) => i > 0 && !/^\d{4}$/.test(p) && !RANGE_RE.test(p)) ?? null : null;
      return {
        name: parts[0]!.replace(/\(\s*(19|20)\d{2}\s*\)/, '').trim().slice(0, 200),
        issuer: issuer ? issuer.replace(/\b(19|20)\d{2}\b/, '').trim() || null : null,
        issuedAt: year ? `${year[0]}-01` : null,
        credentialUrl: (line.match(URL_RE) ?? [])[0] ?? null,
      };
    });
}

function bulletItems(section: string[]): string[] {
  return section
    .filter(Boolean)
    .map((l) => l.replace(BULLET_RE, '').trim())
    .filter((l) => l.length > 2);
}

/** Months of experience from dated roles, merging overlaps so concurrent roles aren't double counted. */
export function totalMonths(experiences: ExperienceItem[], now: Date): number | null {
  const toIdx = (s: string) => Number(s.slice(0, 4)) * 12 + Number(s.slice(5, 7)) - 1;
  const nowIdx = now.getUTCFullYear() * 12 + now.getUTCMonth();
  const ranges = experiences
    .filter((e) => e.startDate)
    .map((e) => [toIdx(e.startDate!), e.isCurrent || !e.endDate ? nowIdx : toIdx(e.endDate)] as [number, number])
    .filter(([s, e]) => e >= s && s <= nowIdx)
    .sort((a, b) => a[0] - b[0]);
  if (!ranges.length) return null;
  let total = 0;
  let [cs, ce] = ranges[0]!;
  for (const [s, e] of ranges.slice(1)) {
    if (s <= ce + 1) ce = Math.max(ce, e);
    else {
      total += ce - cs + 1;
      [cs, ce] = [s, e];
    }
  }
  total += ce - cs + 1;
  return total;
}

/** "5+ years of experience" stated in the text - used only when no dated roles were found. */
function statedYears(text: string): number | null {
  const m = text.match(/(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:years|yrs)\s+(?:of\s+)?(?:professional\s+|total\s+|overall\s+|industry\s+)?experience/i);
  return m ? Math.round(Number(m[1]) * 12) : null;
}

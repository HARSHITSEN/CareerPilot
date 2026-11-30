import type { CandidateProfile, CandidateProfileUpdate, ExperienceItem, ParsedResume } from '@careerpilot/shared-types';

export type AutofillMode = 'fill-empty' | 'overwrite';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const URL_RE = /^(https?:\/\/)?[\w.-]+\.[a-z]{2,}(\/\S*)?$/i;
const PHONE_RE = /^\+?[0-9 ()-]{7,20}$/;

const cut = (s: string | null | undefined, n: number) => (s && s.trim() ? s.trim().slice(0, n) : null);
const month = (s: string | null | undefined) => (s && MONTH.test(s) ? s : null);
const nowYm = () => new Date().toISOString().slice(0, 7);

/**
 * Builds a profile update purely from what the parser found in the resume.
 *  - fill-empty: profile fields the user already filled are kept; empty ones are filled.
 *  - overwrite: resume values replace profile fields wherever the resume has a value.
 * Sections (experience, education, projects, certifications) are replaced only when the
 * resume contains that section. Skills are always merged (never silently dropped).
 * Every value is sanitised to pass the same validation as a manual save.
 */
export function buildAutofillUpdate(parsed: ParsedResume, saved: CandidateProfile, mode: AutofillMode): CandidateProfileUpdate {
  const p = saved.profile;
  const current = parsed.experiences.find((e) => e.isCurrent) ?? null;
  const fromResume = {
    fullName: cut(parsed.contact.name, 120),
    phone: parsed.contact.phone && PHONE_RE.test(parsed.contact.phone) ? parsed.contact.phone : null,
    currentLocation: cut(parsed.contact.location, 160),
    currentDesignation: cut(current?.title ?? parsed.headline, 120),
    currentCompany: cut(current?.company, 160),
    totalExperienceMonths: parsed.totalExperienceMonths !== null && parsed.totalExperienceMonths <= 720 ? parsed.totalExperienceMonths : null,
  };
  const profile: NonNullable<CandidateProfileUpdate['profile']> = {};
  for (const [key, value] of Object.entries(fromResume) as [keyof typeof fromResume, string | number | null][]) {
    if (value === null || value === '') continue;
    const existing = p[key];
    const isEmpty = existing === null || existing === undefined || existing === '';
    if (mode === 'overwrite' || isEmpty) (profile as Record<string, unknown>)[key] = value;
  }

  const seen = new Set<string>();
  const skills = [...saved.skills.map((s) => s.name), ...parsed.skills]
    .map((s) => s.trim().slice(0, 60))
    .filter((s) => {
      const k = s.toLowerCase();
      if (!s || seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 150)
    .map((name) => ({ name }));

  const update: CandidateProfileUpdate = { profile, skills };

  const experiences = parsed.experiences
    .filter((e) => e.title.trim() || e.company.trim())
    .slice(0, 30)
    .map((e): ExperienceItem => {
      let start = month(e.startDate);
      let end = e.isCurrent ? null : month(e.endDate);
      if (start && start > nowYm()) start = null;
      if (start && end && end < start) end = null;
      return {
        title: (e.title.trim() || 'Role').slice(0, 120),
        company: (e.company.trim() || 'Company not stated').slice(0, 160),
        location: cut(e.location, 120),
        startDate: start,
        endDate: end,
        isCurrent: e.isCurrent,
        description: cut(e.description, 4000),
        responsibilities: [...new Set(e.responsibilities.map((r) => r.trim().slice(0, 600)).filter(Boolean))].slice(0, 30),
      };
    });
  if (experiences.length) update.experiences = experiences;

  const educations = parsed.educations
    .filter((e) => e.institution.trim())
    .slice(0, 15)
    .map((e) => {
      const start = month(e.startDate);
      let end = month(e.endDate);
      if (start && end && end < start) end = null;
      return { institution: e.institution.trim().slice(0, 160), degree: cut(e.degree, 120), fieldOfStudy: cut(e.fieldOfStudy, 120), startDate: start && start <= nowYm() ? start : null, endDate: end, grade: cut(e.grade, 40) };
    });
  if (educations.length) update.educations = educations;

  const projects = parsed.projects
    .filter((x) => x.name.trim())
    .slice(0, 30)
    .map((x) => ({
      name: x.name.trim().slice(0, 160),
      description: cut(x.description, 3000),
      technologies: [...new Set(x.technologies.map((t) => t.trim().slice(0, 60)).filter(Boolean))].slice(0, 30),
      url: x.url && URL_RE.test(x.url) ? x.url.slice(0, 500) : null,
    }));
  if (projects.length) update.projects = projects;

  const certifications = parsed.certifications
    .filter((c) => c.name.trim())
    .slice(0, 30)
    .map((c) => ({ name: c.name.trim().slice(0, 200), issuer: cut(c.issuer, 160), issuedAt: month(c.issuedAt), credentialUrl: c.credentialUrl && URL_RE.test(c.credentialUrl) ? c.credentialUrl.slice(0, 500) : null }));
  if (certifications.length) update.certifications = certifications;

  return update;
}

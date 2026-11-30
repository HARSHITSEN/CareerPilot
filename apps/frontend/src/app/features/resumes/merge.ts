import type { CandidateProfile, ParsedResume } from '@careerpilot/shared-types';
import type { ProfileEditorValue } from '../profile/profile-editor.component';

/**
 * Builds the review draft from a parsed resume plus the saved profile:
 *  - basics: keep saved values, fill gaps from the resume
 *  - skills: union (saved skills are never dropped silently)
 *  - sections: resume sections when found, otherwise the saved ones
 */
export function mergeParsedIntoProfile(parsed: ParsedResume, saved: CandidateProfile): ProfileEditorValue {
  const p = saved.profile;
  const firstRole = parsed.experiences[0];
  const seen = new Set<string>();
  const skills = [...saved.skills.map((s) => s.name), ...parsed.skills].filter((s) => {
    const k = s.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return {
    profile: {
      ...p,
      fullName: p.fullName || parsed.contact.name || '',
      phone: p.phone ?? parsed.contact.phone,
      currentLocation: p.currentLocation ?? parsed.contact.location,
      currentDesignation: p.currentDesignation ?? (firstRole?.isCurrent ? firstRole.title : null) ?? parsed.headline,
      currentCompany: p.currentCompany ?? (firstRole?.isCurrent ? firstRole.company : null),
      totalExperienceMonths: parsed.totalExperienceMonths ?? p.totalExperienceMonths,
    },
    skills,
    experiences: parsed.experiences.length ? parsed.experiences : saved.experiences,
    educations: parsed.educations.length ? parsed.educations : saved.educations,
    projects: parsed.projects.length ? parsed.projects : saved.projects,
    certifications: parsed.certifications.length ? parsed.certifications : saved.certifications,
  };
}

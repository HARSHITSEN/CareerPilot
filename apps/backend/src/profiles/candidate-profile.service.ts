import { BadRequestException, Injectable } from '@nestjs/common';
import type { CandidateProfile, EducationItem, ExperienceItem } from '@careerpilot/shared-types';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { PrismaService } from '../prisma/prisma.service';
import { canonicalSkill, normalizeSkillName } from '../resumes/parser/skill-dictionary';
import { totalMonths } from '../resumes/parser/resume-parser';
import { isValidTimezone, toProfile } from '../users/users.service';
import { CandidateProfileUpdateDto } from './dto/candidate-profile.dto';

const toDate = (ym: string | null | undefined) => (ym ? new Date(`${ym}-01T00:00:00Z`) : null);
const toYm = (d: Date | null) => (d ? d.toISOString().slice(0, 7) : null);

@Injectable()
export class CandidateProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  async get(userId: string): Promise<CandidateProfile> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        profile: true,
        skills: { orderBy: { name: 'asc' } },
        experiences: { orderBy: [{ isCurrent: 'desc' }, { startDate: 'desc' }] },
        educations: { orderBy: { endDate: 'desc' } },
        projects: { orderBy: { createdAt: 'asc' } },
        certifications: { orderBy: { issuedAt: 'desc' } },
      },
    });
    if (!user.profile) throw new BadRequestException('Profile missing');
    const result: Omit<CandidateProfile, 'completeness'> = {
      profile: toProfile(user.profile),
      skills: user.skills.map((s) => ({ name: s.name, category: s.category, yearsOfExperience: s.yearsOfExperience === null ? null : Number(s.yearsOfExperience), verified: s.verified })),
      experiences: user.experiences.map((e) => ({
        company: e.company,
        title: e.title,
        location: e.location,
        startDate: toYm(e.startDate),
        endDate: toYm(e.endDate),
        isCurrent: e.isCurrent,
        description: e.description,
        responsibilities: e.responsibilities,
      })),
      educations: user.educations.map((e) => ({ institution: e.institution, degree: e.degree, fieldOfStudy: e.fieldOfStudy, startDate: toYm(e.startDate), endDate: toYm(e.endDate), grade: e.grade })),
      projects: user.projects.map((p) => ({ name: p.name, description: p.description, technologies: p.technologies, url: p.url })),
      certifications: user.certifications.map((c) => ({ name: c.name, issuer: c.issuer, issuedAt: toYm(c.issuedAt), credentialUrl: c.credentialUrl })),
      onboardingCompleted: !!user.onboardingCompletedAt,
    };
    return { ...result, completeness: completeness(result) };
  }

  /** Saves the user-confirmed profile. Each provided section replaces the stored one atomically. */
  async save(userId: string, dto: CandidateProfileUpdateDto): Promise<CandidateProfile> {
    if (dto.profile?.timezone && !isValidTimezone(dto.profile.timezone)) throw new BadRequestException('Unknown timezone');
    for (const e of dto.experiences ?? []) validateRange(e.startDate, e.isCurrent ? null : e.endDate, `${e.title} at ${e.company}`);
    for (const e of dto.educations ?? []) validateRange(e.startDate, e.endDate, e.institution);
    if (dto.sourceResumeId) {
      const owns = await this.prisma.resume.count({ where: { id: dto.sourceResumeId, userId } });
      if (!owns) throw new BadRequestException('Unknown resume');
    }

    // Keep experience months in sync with dated roles unless the user set it explicitly.
    const profilePatch = { ...(dto.profile ?? {}) };
    if (dto.experiences && profilePatch.totalExperienceMonths === undefined) {
      const months = totalMonths(dto.experiences as ExperienceItem[], new Date());
      if (months !== null) profilePatch.totalExperienceMonths = months;
    }

    await this.prisma.$transaction(async (tx) => {
      if (Object.keys(profilePatch).length) await tx.userProfile.update({ where: { userId }, data: profilePatch });
      if (dto.skills) {
        const unique = new Map<string, { name: string; category: string | null; years: number | null }>();
        for (const s of dto.skills) {
          const c = canonicalSkill(s.name);
          const key = normalizeSkillName(c.name);
          if (!unique.has(key)) unique.set(key, { name: c.name, category: s.category ?? c.category, years: s.yearsOfExperience ?? null });
        }
        await tx.resumeSkill.deleteMany({ where: { userId } });
        await tx.resumeSkill.createMany({
          data: [...unique.entries()].map(([normalizedName, s]) => ({
            userId,
            resumeId: dto.sourceResumeId ?? null,
            name: s.name,
            normalizedName,
            category: s.category,
            yearsOfExperience: s.years,
            verified: true, // saved by the user = confirmed by the user
          })),
        });
      }
      if (dto.experiences) {
        await tx.experience.deleteMany({ where: { userId } });
        await tx.experience.createMany({
          data: dto.experiences.map((e) => ({
            userId,
            company: e.company,
            title: e.title,
            location: e.location ?? null,
            startDate: toDate(e.startDate),
            endDate: e.isCurrent ? null : toDate(e.endDate),
            isCurrent: e.isCurrent,
            description: e.description ?? null,
            responsibilities: e.responsibilities,
          })),
        });
      }
      if (dto.educations) {
        await tx.education.deleteMany({ where: { userId } });
        await tx.education.createMany({
          data: dto.educations.map((e: EducationItem) => ({ userId, institution: e.institution, degree: e.degree ?? null, fieldOfStudy: e.fieldOfStudy ?? null, startDate: toDate(e.startDate), endDate: toDate(e.endDate), grade: e.grade ?? null })),
        });
      }
      if (dto.projects) {
        await tx.project.deleteMany({ where: { userId } });
        await tx.project.createMany({ data: dto.projects.map((p) => ({ userId, name: p.name, description: p.description ?? null, technologies: p.technologies, url: p.url ?? null })) });
      }
      if (dto.certifications) {
        await tx.certification.deleteMany({ where: { userId } });
        await tx.certification.createMany({ data: dto.certifications.map((c) => ({ userId, name: c.name, issuer: c.issuer ?? null, issuedAt: toDate(c.issuedAt), credentialUrl: c.credentialUrl ?? null })) });
      }
    });

    await this.audit.record({
      userId,
      action: 'profile.candidate_saved',
      source: 'USER',
      result: 'SUCCESS',
      metadata: { sections: Object.keys(dto).filter((k) => k !== 'sourceResumeId'), sourceResumeId: dto.sourceResumeId ?? null },
    });
    return this.get(userId);
  }

  async completeOnboarding(userId: string): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { onboardingCompletedAt: new Date() } });
    await this.audit.record({ userId, action: 'onboarding.completed', source: 'USER', result: 'SUCCESS' });
  }
}

function validateRange(start: string | null | undefined, end: string | null | undefined, label: string): void {
  if (start && end && end < start) throw new BadRequestException(`End date is before start date for "${label}"`);
  const nowYm = new Date().toISOString().slice(0, 7);
  if (start && start > nowYm) throw new BadRequestException(`Start date is in the future for "${label}"`);
}

/** Simple, explainable completeness score used by onboarding and the dashboard. */
export function completeness(p: Omit<CandidateProfile, 'completeness'>): CandidateProfile['completeness'] {
  const checks: [boolean, string, number][] = [
    [!!p.profile.fullName, 'Full name', 5],
    [!!p.profile.phone, 'Phone number', 5],
    [!!p.profile.currentDesignation, 'Current designation', 10],
    [!!p.profile.targetDesignation, 'Target designation', 15],
    [p.profile.totalExperienceMonths !== null, 'Total experience', 5],
    [!!p.profile.currentLocation, 'Current location', 5],
    [p.profile.preferredLocations.length > 0 || p.profile.preferredWorkModes.includes('REMOTE'), 'Preferred locations', 5],
    [p.profile.expectedSalaryLpa !== null, 'Expected salary', 5],
    [p.profile.noticePeriodDays !== null, 'Notice period', 5],
    [p.skills.length >= 5, 'At least 5 skills', 15],
    [p.experiences.length > 0, 'Work experience', 15],
    [p.educations.length > 0, 'Education', 10],
  ];
  const score = checks.reduce((acc, [ok, , w]) => acc + (ok ? w : 0), 0);
  return { score, missing: checks.filter(([ok]) => !ok).map(([, label]) => label) };
}

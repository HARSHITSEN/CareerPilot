import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { UserProfileInfo } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { PasswordService } from '../auth/password.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    private readonly passwords: PasswordService,
  ) {}

  async getProfile(userId: string): Promise<UserProfileInfo> {
    const p = await this.prisma.userProfile.findUnique({ where: { userId } });
    if (!p) throw new NotFoundException('Profile not found');
    return toProfile(p);
  }

  async updateProfile(userId: string, dto: UpdateProfileDto): Promise<UserProfileInfo> {
    if (dto.timezone && !isValidTimezone(dto.timezone)) throw new BadRequestException('Unknown timezone');
    const p = await this.prisma.userProfile.update({ where: { userId }, data: dto });
    await this.audit.record({ userId, action: 'profile.updated', source: 'USER', result: 'SUCCESS', metadata: { fields: Object.keys(dto) } });
    return toProfile(p);
  }
  

  /** Full export of the user's own data (privacy right). Secrets and hashes are excluded. */
  async exportData(userId: string): Promise<Record<string, unknown>> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        createdAt: true,
        profile: true,
        jobPreference: true,
        resumes: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true, parsedData: true, isMaster: true } },
        resumeVersions: true,
        skills: true,
        educations: true,
        experiences: true,
        projects: true,
        certifications: true,
        searchPresets: true,
        platformConnections: { select: { platform: true, status: true, scopes: true, connectedAt: true, lastSyncAt: true } },
        jobs: { include: { description: true, skills: true, match: true, verifications: true } },
        applications: { include: { events: true, documents: true } },
        recruiters: true,
        emailMessages: true,
        emailTemplates: true,
        followUps: true,
        interviews: true,
        calendarEvents: true,
        interviewQuestions: true,
        mockInterviews: { include: { answers: true } },
        salaryEstimates: true,
        skillGaps: true,
        learningPlans: true,
        automationConfig: true,
        automationExecutions: true,
        notifications: true,
        auditLogs: true,
        consents: true,
        referrals: true,
      },
    });
    await this.audit.record({ userId, action: 'privacy.data_exported', source: 'USER', result: 'SUCCESS' });
    return { exportedAt: new Date().toISOString(), format: 'careerpilot-export-v1', data: user };
  }

  /** Permanently deletes the account; every user-owned row cascades. */
  async deleteAccount(userId: string, password: string): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      await this.audit.record({ userId, action: 'privacy.account_delete', source: 'USER', result: 'FAILURE', errorDetails: 'wrong password' });
      throw new BadRequestException('Password is incorrect');
    }
    await this.prisma.user.delete({ where: { id: userId } });
    // userId is gone, so record a system-level entry without personal data.
    await this.audit.record({ action: 'privacy.account_deleted', source: 'USER', result: 'SUCCESS' });
  }
}

type ProfileRow = Prisma.UserProfileGetPayload<object>;

export function toProfile(p: ProfileRow): UserProfileInfo {
  return {
    fullName: p.fullName,
    phone: p.phone,
    currentDesignation: p.currentDesignation,
    targetDesignation: p.targetDesignation,
    totalExperienceMonths: p.totalExperienceMonths,
    currentCompany: p.currentCompany,
    currentLocation: p.currentLocation,
    noticePeriodDays: p.noticePeriodDays,
    timezone: p.timezone,
    currentSalaryLpa: p.currentSalaryLpa === null ? null : Number(p.currentSalaryLpa),
    expectedSalaryLpa: p.expectedSalaryLpa === null ? null : Number(p.expectedSalaryLpa),
    preferredLocations: p.preferredLocations,
    preferredWorkModes: p.preferredWorkModes,
    careerGoals: p.careerGoals,
  };
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DEFAULT_MATCH_WEIGHTS, type JobFilters, type JobPreferencesInfo, type MatchWeights, type SearchPresetInfo } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { PrismaService } from '../prisma/prisma.service';
import { JobPreferencesDto, SearchPresetDto } from './dto/candidate-profile.dto';

const MAX_PRESETS = 50;
type PrefRow = Prisma.JobPreferenceGetPayload<object>;
type PresetRow = Prisma.JobSearchPresetGetPayload<object>;

/** The LinkedIn hiring-post strategy from the product brief, offered as a starting point. */
export const SUGGESTED_PRESETS = (role: string) => {
  // Seniority variant: "Senior X" for a plain role; the plain role for an already-senior one.
  const base = role.replace(/^(senior|sr\.?|lead|principal)\s+/i, '').trim();
  const variant = base === role ? `Senior ${role}` : base;
  return [
    { name: `${role} - hiring posts`, platform: 'linkedin', query: `${role} AND (Hiring OR Requirements)` },
    { name: `${role} - immediate joiner`, platform: 'linkedin', query: `"${role}" "Immediate Joiner"` },
    { name: `${role} - openings & walk-ins`, platform: 'linkedin', query: `"${role}" (Opening OR "Walk-in" OR "Job Opportunity")` },
    { name: `${variant} - hiring`, platform: 'linkedin', query: `"${variant}" Hiring` },
    { name: `${role} - Naukri`, platform: 'naukri', query: role },
  ];
};

@Injectable()
export class PreferencesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  async get(userId: string): Promise<JobPreferencesInfo> {
    const row = await this.prisma.jobPreference.upsert({ where: { userId }, create: { userId }, update: {} });
    return toPrefs(row);
  }

  async update(userId: string, dto: JobPreferencesDto): Promise<JobPreferencesInfo> {
    const current = await this.get(userId);
    const merged = { ...current, ...dto };
    if (merged.minSalaryLpa !== null && merged.maxSalaryLpa !== null && merged.maxSalaryLpa < merged.minSalaryLpa) {
      throw new BadRequestException('Maximum salary must be at least the minimum salary');
    }
    if (merged.minExperienceMonths !== null && merged.maxExperienceMonths !== null && merged.maxExperienceMonths < merged.minExperienceMonths) {
      throw new BadRequestException('Maximum experience must be at least the minimum experience');
    }
    if (dto.matchWeights) {
      const total = Object.values(dto.matchWeights).reduce((a, b) => a + b, 0);
      if (total !== 100) throw new BadRequestException(`Match weights must add up to 100 (currently ${total})`);
    }
    const { matchWeights, ...rest } = dto;
    const row = await this.prisma.jobPreference.update({
      where: { userId },
      data: { ...rest, ...(matchWeights ? { matchWeights: matchWeights as unknown as Prisma.InputJsonValue } : {}) },
    });
    await this.audit.record({ userId, action: 'preferences.updated', source: 'USER', result: 'SUCCESS', metadata: { fields: Object.keys(dto) } });
    return toPrefs(row);
  }

  /** Default job filters derived from preferences, falling back to the candidate profile. */
  async defaultFilters(userId: string): Promise<JobFilters> {
    const [prefs, profile, skills] = await Promise.all([
      this.get(userId),
      this.prisma.userProfile.findUnique({ where: { userId } }),
      this.prisma.resumeSkill.findMany({ where: { userId, verified: true }, select: { name: true }, take: 15, orderBy: { name: 'asc' } }),
    ]);
    const expMonths = profile?.totalExperienceMonths ?? null;
    return {
      keywords: prefs.keywords,
      titles: prefs.targetTitles.length ? prefs.targetTitles : profile?.targetDesignation ? [profile.targetDesignation] : [],
      skills: prefs.requiredSkills.length ? prefs.requiredSkills : skills.map((s) => s.name),
      minSalaryLpa: prefs.minSalaryLpa ?? (profile?.expectedSalaryLpa !== null && profile?.expectedSalaryLpa !== undefined ? Number(profile.expectedSalaryLpa) : null),
      maxSalaryLpa: prefs.maxSalaryLpa,
      currency: prefs.currency,
      minExperienceMonths: prefs.minExperienceMonths ?? (expMonths !== null ? Math.max(0, expMonths - 24) : null),
      maxExperienceMonths: prefs.maxExperienceMonths ?? (expMonths !== null ? expMonths + 24 : null),
      fresher: expMonths !== null && expMonths < 12,
      workModes: prefs.workModes.length ? prefs.workModes : profile?.preferredWorkModes ?? [],
      countries: prefs.countries,
      cities: prefs.cities.length ? prefs.cities : profile?.preferredLocations ?? [],
      remoteOnly: prefs.workModes.length === 1 && prefs.workModes[0] === 'REMOTE',
      employmentTypes: prefs.employmentTypes,
      industries: prefs.industries,
      companySizes: prefs.companySizes,
      postedWithinDays: 14,
      minMatchScore: prefs.minMatchScore,
      minCompanyRating: null,
      noticePeriodDays: profile?.noticePeriodDays ?? null,
      applicationMethods: [],
    };
  }

  // ---------- presets ----------

  async listPresets(userId: string): Promise<SearchPresetInfo[]> {
    const rows = await this.prisma.jobSearchPreset.findMany({ where: { userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
    return rows.map(toPreset);
  }

  async createPreset(userId: string, dto: SearchPresetDto): Promise<SearchPresetInfo> {
    if ((await this.prisma.jobSearchPreset.count({ where: { userId } })) >= MAX_PRESETS) throw new BadRequestException(`Up to ${MAX_PRESETS} presets are allowed`);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        if (dto.isDefault) await tx.jobSearchPreset.updateMany({ where: { userId }, data: { isDefault: false } });
        return tx.jobSearchPreset.create({ data: { userId, name: dto.name, platform: dto.platform ?? null, query: dto.query, filters: (dto.filters ?? {}) as Prisma.InputJsonValue, isDefault: dto.isDefault ?? false } });
      });
      await this.audit.record({ userId, action: 'search_preset.created', source: 'USER', result: 'SUCCESS', metadata: { presetId: row.id } });
      return toPreset(row);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A preset with this name already exists');
      throw e;
    }
  }

  async updatePreset(userId: string, id: string, dto: SearchPresetDto): Promise<SearchPresetInfo> {
    await this.findPreset(userId, id);
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        if (dto.isDefault) await tx.jobSearchPreset.updateMany({ where: { userId, NOT: { id } }, data: { isDefault: false } });
        return tx.jobSearchPreset.update({ where: { id }, data: { name: dto.name, platform: dto.platform ?? null, query: dto.query, filters: (dto.filters ?? {}) as Prisma.InputJsonValue, isDefault: dto.isDefault ?? false } });
      });
      return toPreset(row);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A preset with this name already exists');
      throw e;
    }
  }

  async deletePreset(userId: string, id: string): Promise<void> {
    await this.findPreset(userId, id);
    await this.prisma.jobSearchPreset.delete({ where: { id } });
    await this.audit.record({ userId, action: 'search_preset.deleted', source: 'USER', result: 'SUCCESS', metadata: { presetId: id } });
  }

  /** Adds the suggested hiring-post strategies for the user's target role (skips names that exist). */
  async addSuggestedPresets(userId: string): Promise<SearchPresetInfo[]> {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId }, select: { targetDesignation: true, currentDesignation: true } });
    const role = profile?.targetDesignation ?? profile?.currentDesignation;
    if (!role) throw new BadRequestException('Set a target designation first so suggestions match your role.');
    const existing = new Set((await this.prisma.jobSearchPreset.findMany({ where: { userId }, select: { name: true } })).map((p) => p.name));
    const toCreate = SUGGESTED_PRESETS(role).filter((p) => !existing.has(p.name));
    if (toCreate.length) {
      await this.prisma.jobSearchPreset.createMany({ data: toCreate.map((p, i) => ({ userId, ...p, filters: {}, isDefault: existing.size === 0 && i === 0 })) });
    }
    return this.listPresets(userId);
  }

  private async findPreset(userId: string, id: string): Promise<PresetRow> {
    const row = await this.prisma.jobSearchPreset.findFirst({ where: { id, userId } });
    if (!row) throw new NotFoundException('Preset not found');
    return row;
  }
}

function toPrefs(r: PrefRow): JobPreferencesInfo {
  const num = (d: Prisma.Decimal | null) => (d === null ? null : Number(d));
  return {
    targetTitles: r.targetTitles,
    keywords: r.keywords,
    requiredSkills: r.requiredSkills,
    minSalaryLpa: num(r.minSalaryLpa),
    maxSalaryLpa: num(r.maxSalaryLpa),
    currency: r.currency,
    minExperienceMonths: r.minExperienceMonths,
    maxExperienceMonths: r.maxExperienceMonths,
    workModes: r.workModes,
    countries: r.countries,
    cities: r.cities,
    employmentTypes: r.employmentTypes,
    industries: r.industries,
    companySizes: r.companySizes,
    minMatchScore: r.minMatchScore,
    matchWeights: { ...DEFAULT_MATCH_WEIGHTS, ...((r.matchWeights as Partial<MatchWeights> | null) ?? {}) },
  };
}

function toPreset(r: PresetRow): SearchPresetInfo {
  return {
    id: r.id,
    name: r.name,
    platform: r.platform,
    query: r.query,
    filters: (r.filters as Partial<JobFilters> | null) ?? {},
    isDefault: r.isDefault,
    lastRunAt: r.lastRunAt?.toISOString() ?? null,
    lastSuccessAt: r.lastSuccessAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

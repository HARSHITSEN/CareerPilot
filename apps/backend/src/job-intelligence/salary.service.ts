import { Injectable, NotFoundException } from '@nestjs/common';
import type { NegotiationAdvice, OfferInput, SalaryMarketStats, TakeHomeInput } from '@careerpilot/shared-types';
import { tokens } from '../job-matching/match-engine';
import { PrismaService } from '../prisma/prisma.service';
import { compareOffers, negotiationAdvice, takeHome } from './salary-math';

const MIN_SAMPLES = 3;
const SENIORITY = /\b(senior|sr|junior|jr|lead|principal|staff|associate|trainee|intern)\b/gi;

/**
 * Salary intelligence from real data only: the job postings this user has collected
 * that state a salary. No third-party salary figures are invented or scraped.
 */
@Injectable()
export class SalaryService {
  constructor(private readonly prisma: PrismaService) {}

  async market(userId: string, roleInput?: string, experienceYears?: number | null): Promise<SalaryMarketStats> {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId }, select: { targetDesignation: true, currentDesignation: true, totalExperienceMonths: true } });
    const role = (roleInput?.trim() || profile?.targetDesignation || profile?.currentDesignation || '').slice(0, 120);
    const years = experienceYears ?? (profile?.totalExperienceMonths != null ? Math.floor(profile.totalExperienceMonths / 12) : null);
    const roleWords = tokens(role.replace(SENIORITY, '')).filter((w) => w.length > 2);

    const jobs = await this.prisma.job.findMany({
      where: { userId, deletedAt: null, isDemo: false, salaryMaxLpa: { not: null } },
      select: { id: true, title: true, companyName: true, url: true, salaryMinLpa: true, salaryMaxLpa: true, experienceMinMonths: true, experienceMaxMonths: true },
      take: 1000,
    });
    const matches = jobs.filter((j) => {
      const t = j.title.toLowerCase();
      if (roleWords.length && !roleWords.every((w) => t.includes(w))) return false;
      if (years === null) return true;
      const min = j.experienceMinMonths != null ? j.experienceMinMonths / 12 : null;
      const max = j.experienceMaxMonths != null ? j.experienceMaxMonths / 12 : null;
      // keep postings whose experience band is within ±2 years of the candidate (unknown bands are kept)
      return (min === null || min <= years + 2) && (max === null || max >= years - 2);
    });
    const samples = matches.map((j) => ({
      jobId: j.id,
      title: j.title,
      companyName: j.companyName,
      minLpa: Number(j.salaryMinLpa ?? j.salaryMaxLpa),
      maxLpa: Number(j.salaryMaxLpa),
      experienceMinYears: j.experienceMinMonths != null ? Math.round(j.experienceMinMonths / 12) : null,
      url: j.url || null,
    }));
    const mids = samples.map((s) => (s.minLpa + s.maxLpa) / 2).sort((a, b) => a - b);
    const insufficient = samples.length < MIN_SAMPLES;
    return {
      role: role || 'All roles',
      experienceYears: years,
      sampleSize: samples.length,
      minLpa: samples.length ? Math.min(...samples.map((s) => s.minLpa)) : null,
      medianLpa: insufficient ? null : round(quantile(mids, 0.5)),
      p75Lpa: insufficient ? null : round(quantile(mids, 0.75)),
      maxLpa: samples.length ? Math.max(...samples.map((s) => s.maxLpa)) : null,
      insufficientData: insufficient,
      samples: samples.slice(0, 50),
    };
  }

  takeHome(input: TakeHomeInput) {
    return takeHome(input);
  }

  compare(offers: OfferInput[], base: Omit<TakeHomeInput, 'ctcLpa' | 'variablePercent'>) {
    return compareOffers(offers, base);
  }

  async negotiate(userId: string, dto: { offerLpa: number; competingOfferLpa?: number | null; jobId?: string; company?: string }): Promise<NegotiationAdvice> {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId } });
    let role = profile?.targetDesignation ?? profile?.currentDesignation ?? 'this role';
    let company = dto.company ?? null;
    let strengths: string[] = [];
    if (dto.jobId) {
      const job = await this.prisma.job.findFirst({ where: { id: dto.jobId, userId }, select: { title: true, companyName: true, match: { select: { matchingSkills: true } } } });
      if (!job) throw new NotFoundException('Job not found');
      role = job.title;
      company ??= job.companyName;
      strengths = job.match?.matchingSkills ?? [];
    }
    if (!strengths.length) strengths = (await this.prisma.resumeSkill.findMany({ where: { userId, verified: true }, select: { name: true }, take: 4 })).map((s) => s.name);
    const market = await this.market(userId, role);
    return negotiationAdvice({
      offerLpa: dto.offerLpa,
      expectedLpa: profile?.expectedSalaryLpa != null ? Number(profile.expectedSalaryLpa) : null,
      currentLpa: profile?.currentSalaryLpa != null ? Number(profile.currentSalaryLpa) : null,
      marketMedianLpa: market.medianLpa,
      marketP75Lpa: market.p75Lpa,
      competingOfferLpa: dto.competingOfferLpa ?? null,
      strengths,
      years: profile?.totalExperienceMonths != null ? Math.floor(profile.totalExperienceMonths / 12) : null,
      role,
      company,
    });
  }
}

function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

const round = (n: number) => Math.round(n * 10) / 10;

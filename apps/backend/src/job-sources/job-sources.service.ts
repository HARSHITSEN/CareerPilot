import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Reference catalog of job sources. `automatedApplyAllowed` stays false for every source
 * unless the platform explicitly permits automated submission (none currently do).
 */
export const JOB_SOURCES = [
  { key: 'manual', name: 'Manual import', accessMethod: 'MANUAL_IMPORT', baseUrl: null, notes: 'Job descriptions pasted or imported by the user.' },
  { key: 'linkedin', name: 'LinkedIn', accessMethod: 'USER_ASSISTED', baseUrl: 'https://www.linkedin.com', notes: 'No public job API. Assisted search in the user\'s browser + import.' },
  { key: 'naukri', name: 'Naukri', accessMethod: 'USER_ASSISTED', baseUrl: 'https://www.naukri.com', notes: 'No public candidate API. Assisted search + import.' },
  { key: 'indeed', name: 'Indeed', accessMethod: 'USER_ASSISTED', baseUrl: 'https://in.indeed.com', notes: 'Assisted search + import.' },
  { key: 'foundit', name: 'Foundit', accessMethod: 'USER_ASSISTED', baseUrl: 'https://www.foundit.in', notes: 'Assisted search + import.' },
  { key: 'wellfound', name: 'Wellfound', accessMethod: 'USER_ASSISTED', baseUrl: 'https://wellfound.com', notes: 'Assisted search + import.' },
  { key: 'glassdoor', name: 'Glassdoor', accessMethod: 'USER_ASSISTED', baseUrl: 'https://www.glassdoor.co.in', notes: 'Assisted search + import.' },
  { key: 'greenhouse', name: 'Greenhouse job boards', accessMethod: 'PUBLIC_FEED', baseUrl: 'https://boards-api.greenhouse.io', notes: 'Official public Job Board API.' },
  { key: 'lever', name: 'Lever job boards', accessMethod: 'PUBLIC_FEED', baseUrl: 'https://api.lever.co', notes: 'Official public Postings API.' },
  { key: 'ashby', name: 'Ashby job boards', accessMethod: 'PUBLIC_FEED', baseUrl: 'https://api.ashbyhq.com', notes: 'Official public Job Posting API.' },
  { key: 'remotive', name: 'Remotive', accessMethod: 'PUBLIC_FEED', baseUrl: 'https://remotive.com', notes: 'Public remote-jobs API (attribution required, rate-limited).' },
  { key: 'adzuna', name: 'Adzuna India', accessMethod: 'OFFICIAL_API', baseUrl: 'https://api.adzuna.com', notes: 'Official Jobs API with your own free key (developer.adzuna.com). Aggregates many Indian job sites; listings link to the original posting via Adzuna.' },
  { key: 'url_import', name: 'Job page import', accessMethod: 'MANUAL_IMPORT', baseUrl: null, notes: 'Public job pages imported by URL (schema.org JobPosting).' },
] as const;

export type JobSourceKey = (typeof JOB_SOURCES)[number]['key'];

@Injectable()
export class JobSourcesService implements OnModuleInit {
  private readonly logger = new Logger(JobSourcesService.name);
  private ids = new Map<string, string>();

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureCatalog();
    } catch (e) {
      this.logger.error(`Could not seed job sources: ${(e as Error).message}`);
    }
  }

  async ensureCatalog(): Promise<void> {
    for (const s of JOB_SOURCES) {
      const row = await this.prisma.jobSource.upsert({
        where: { key: s.key },
        create: { key: s.key, name: s.name, accessMethod: s.accessMethod, baseUrl: s.baseUrl, notes: s.notes, automatedApplyAllowed: false },
        update: { name: s.name, accessMethod: s.accessMethod, baseUrl: s.baseUrl, notes: s.notes },
      });
      this.ids.set(s.key, row.id);
    }
  }

  async idFor(key: JobSourceKey): Promise<string> {
    if (!this.ids.has(key)) await this.ensureCatalog();
    return this.ids.get(key)!;
  }
}

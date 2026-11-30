import { Injectable, NotFoundException } from '@nestjs/common';
import type { RecruiterInfo } from '@careerpilot/shared-types';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { normalizeCompany } from '../job-matching/matching.service';
import { PrismaService } from '../prisma/prisma.service';
import { toRecruiter } from './applications.service';

export interface RecruiterInput {
  name?: string;
  title?: string | null;
  email?: string | null;
  phone?: string | null;
  profileUrl?: string | null;
  companyName?: string | null;
  source?: string | null;
  notes?: string | null;
}

const INCLUDE = { company: { select: { name: true } }, _count: { select: { applications: true } } } as const;

/** Recruiter contacts the user records themselves - nothing is scraped or guessed. */
@Injectable()
export class RecruitersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
  ) {}

  async list(userId: string): Promise<RecruiterInfo[]> {
    const rows = await this.prisma.recruiter.findMany({ where: { userId }, include: INCLUDE, orderBy: { name: 'asc' }, take: 500 });
    return rows.map(toRecruiter);
  }

  async create(userId: string, input: RecruiterInput & { name: string }): Promise<RecruiterInfo> {
    const row = await this.prisma.recruiter.create({ data: { userId, ...(await this.fields(input)) }, include: INCLUDE });
    await this.audit.record({ userId, action: 'recruiter.created', source: 'USER', result: 'SUCCESS', metadata: { recruiterId: row.id } });
    return toRecruiter(row);
  }

  async update(userId: string, id: string, input: RecruiterInput): Promise<RecruiterInfo> {
    await this.find(userId, id);
    const row = await this.prisma.recruiter.update({ where: { id }, data: await this.fields(input), include: INCLUDE });
    return toRecruiter(row);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.find(userId, id);
    await this.prisma.recruiter.delete({ where: { id } }); // applications keep existing (recruiterId -> null)
    await this.audit.record({ userId, action: 'recruiter.deleted', source: 'USER', result: 'SUCCESS', metadata: { recruiterId: id } });
  }

  private async find(userId: string, id: string) {
    const r = await this.prisma.recruiter.findFirst({ where: { id, userId } });
    if (!r) throw new NotFoundException('Recruiter not found');
    return r;
  }

  private async fields(i: RecruiterInput) {
    const clean = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() || null);
    let companyId: string | null | undefined;
    if (i.companyName !== undefined) {
      const name = i.companyName?.trim();
      companyId = name ? (await this.prisma.company.upsert({ where: { normalizedName: normalizeCompany(name) }, create: { name, normalizedName: normalizeCompany(name) }, update: {} })).id : null;
    }
    return {
      ...(i.name !== undefined ? { name: i.name.trim() } : {}),
      title: clean(i.title),
      email: clean(i.email)?.toLowerCase() ?? clean(i.email),
      phone: clean(i.phone),
      profileUrl: clean(i.profileUrl),
      source: clean(i.source),
      notes: clean(i.notes),
      ...(companyId !== undefined ? { companyId } : {}),
    } as { name: string };
  }
}

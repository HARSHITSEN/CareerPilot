import { Injectable, Logger } from '@nestjs/common';
import type { AuditLogItem, Paginated } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditEntry {
  userId?: string | null;
  action: string;
  source: 'USER' | 'SYSTEM' | 'AUTOMATION' | 'INTEGRATION';
  result: 'SUCCESS' | 'FAILURE' | 'BLOCKED';
  approvalStatus?: string;
  errorDetails?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Records an audit entry. Audit failures are logged loudly but never break the calling action. */
  async record(entry: AuditEntry): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: entry.userId ?? null,
          action: entry.action,
          source: entry.source,
          result: entry.result,
          approvalStatus: entry.approvalStatus,
          errorDetails: entry.errorDetails,
          metadata: (entry.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
          ipAddress: entry.ipAddress ?? null,
        },
      });
    } catch (err) {
      this.logger.error(`Failed to write audit log for ${entry.action}: ${(err as Error).message}`);
    }
  }

  async listForUser(userId: string, page: number, pageSize: number): Promise<Paginated<AuditLogItem>> {
    const where = { userId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.auditLog.count({ where }),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        action: r.action,
        source: r.source,
        result: r.result,
        approvalStatus: r.approvalStatus,
        errorDetails: r.errorDetails,
        metadata: (r.metadata as Record<string, unknown> | null) ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      page,
      pageSize,
    };
  }
}

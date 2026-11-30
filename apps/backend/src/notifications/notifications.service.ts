import { Injectable, NotFoundException } from '@nestjs/common';
import type { NotificationItem, NotificationSeverity, Paginated } from '@careerpilot/shared-types';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateNotification {
  userId: string;
  type: string;
  severity?: NotificationSeverity;
  title: string;
  body: string;
  link?: string;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(n: CreateNotification): Promise<void> {
    await this.prisma.notification.create({
      data: { userId: n.userId, type: n.type, severity: n.severity ?? 'INFO', title: n.title, body: n.body, link: n.link },
    });
  }

  async list(userId: string, page: number, pageSize: number, unreadOnly: boolean): Promise<Paginated<NotificationItem> & { unread: number }> {
    const where = { userId, ...(unreadOnly ? { readAt: null } : {}) };
    const [rows, total, unread] = await this.prisma.$transaction([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return {
      items: rows.map((r) => ({
        id: r.id,
        type: r.type,
        severity: r.severity,
        title: r.title,
        body: r.body,
        link: r.link,
        readAt: r.readAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      unread,
      page,
      pageSize,
    };
  }

  async markRead(userId: string, id: string): Promise<void> {
    // userId in the filter enforces per-user isolation
    const res = await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    if (res.count === 0) {
      const exists = await this.prisma.notification.count({ where: { id, userId } });
      if (!exists) throw new NotFoundException('Notification not found');
    }
  }

  async markAllRead(userId: string): Promise<number> {
    const res = await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
    return res.count;
  }
}

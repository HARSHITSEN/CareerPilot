import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { ApplicationStage, InterviewInfo, InterviewStatus, InterviewType, InviteProposalInfo } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { GmailConnectionService } from '../email/gmail-connection.service';
import { CalendarEventBody, deleteEvent, findEvents, GoogleApiError, insertEvent, patchEvent } from '../email/google.client';
import { PrismaService } from '../prisma/prisma.service';
import { buildIcs } from './ics';
import { parseInvite } from './invite-parser';

const INCLUDE = {
  application: { select: { job: { select: { title: true, companyName: true } } } },
  calendarEvents: { where: { provider: 'google' }, orderBy: { syncedAt: 'desc' as const }, take: 1 },
} satisfies Prisma.InterviewInclude;
type Row = Prisma.InterviewGetPayload<{ include: typeof INCLUDE }>;

const ORDER: ApplicationStage[] = ['DISCOVERED', 'SHORTLISTED', 'VERIFICATION_PENDING', 'READY_TO_APPLY', 'AWAITING_APPROVAL', 'APPLIED', 'RECRUITER_CONTACTED', 'RESPONSE_RECEIVED', 'ASSESSMENT', 'INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED', 'OFFER_RECEIVED'];

export interface InterviewInput {
  title?: string;
  companyName?: string;
  type?: InterviewType;
  scheduledStart?: string;
  scheduledEnd?: string | null;
  timezone?: string;
  meetingUrl?: string | null;
  location?: string | null;
  notes?: string | null;
  applicationId?: string | null;
  sourceEmailId?: string | null;
}

export function isValidZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

@Injectable()
export class InterviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly google: GmailConnectionService,
    private readonly audit: AuditLogService,
  ) {}

  async list(userId: string): Promise<InterviewInfo[]> {
    const rows = await this.prisma.interview.findMany({ where: { userId }, include: INCLUDE, orderBy: { scheduledStart: 'asc' }, take: 300 });
    return rows.map(toInfo);
  }

  async get(userId: string, id: string): Promise<InterviewInfo> {
    return toInfo(await this.find(userId, id));
  }

  async create(userId: string, input: InterviewInput & { title: string; companyName: string; scheduledStart: string; timezone: string }): Promise<InterviewInfo> {
    this.validate(input);
    if (input.applicationId) await this.ownApplication(userId, input.applicationId);
    if (input.sourceEmailId) {
      const e = await this.prisma.emailMessage.findFirst({ where: { id: input.sourceEmailId, userId } });
      if (!e) throw new NotFoundException('Email not found');
      if (await this.prisma.interview.findFirst({ where: { userId, sourceEmailId: input.sourceEmailId } })) throw new ConflictException('An interview was already created from this email.');
    }
    const row = await this.prisma.interview.create({
      data: {
        userId,
        title: input.title.trim(),
        companyName: input.companyName.trim(),
        type: input.type ?? 'OTHER',
        scheduledStart: new Date(input.scheduledStart),
        scheduledEnd: input.scheduledEnd ? new Date(input.scheduledEnd) : null,
        timezone: input.timezone,
        meetingUrl: input.meetingUrl?.trim() || null,
        location: input.location?.trim() || null,
        notes: input.notes?.trim() || null,
        applicationId: input.applicationId ?? null,
        sourceEmailId: input.sourceEmailId ?? null,
      },
      include: INCLUDE,
    });
    if (row.applicationId) await this.advance(row.applicationId, 'INTERVIEW_SCHEDULED', `Interview scheduled: ${row.title}`);
    await this.audit.record({ userId, action: 'interview.created', source: 'USER', result: 'SUCCESS', metadata: { interviewId: row.id, fromEmail: !!input.sourceEmailId } });
    return toInfo(row);
  }

  async update(userId: string, id: string, input: InterviewInput): Promise<InterviewInfo> {
    const cur = await this.find(userId, id);
    this.validate({ ...input, scheduledStart: input.scheduledStart ?? cur.scheduledStart.toISOString(), timezone: input.timezone ?? cur.timezone, scheduledEnd: input.scheduledEnd === undefined ? cur.scheduledEnd?.toISOString() : input.scheduledEnd });
    if (input.applicationId) await this.ownApplication(userId, input.applicationId);
    const timeChanged = (input.scheduledStart && new Date(input.scheduledStart).getTime() !== cur.scheduledStart.getTime()) || (input.scheduledEnd !== undefined && (input.scheduledEnd ? new Date(input.scheduledEnd).getTime() : null) !== (cur.scheduledEnd?.getTime() ?? null));
    await this.prisma.interview.update({
      where: { id },
      data: {
        ...(input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(input.companyName !== undefined ? { companyName: input.companyName.trim() } : {}),
        ...(input.type ? { type: input.type } : {}),
        ...(input.scheduledStart ? { scheduledStart: new Date(input.scheduledStart) } : {}),
        ...(input.scheduledEnd !== undefined ? { scheduledEnd: input.scheduledEnd ? new Date(input.scheduledEnd) : null } : {}),
        ...(input.timezone ? { timezone: input.timezone } : {}),
        ...(input.meetingUrl !== undefined ? { meetingUrl: input.meetingUrl?.trim() || null } : {}),
        ...(input.location !== undefined ? { location: input.location?.trim() || null } : {}),
        ...(input.notes !== undefined ? { notes: input.notes?.trim() || null } : {}),
        ...(input.applicationId !== undefined ? { applicationId: input.applicationId } : {}),
        ...(timeChanged && cur.status === 'SCHEDULED' ? { status: 'RESCHEDULED' } : {}),
      },
    });
    // A synced Google event is now out of date - updating it needs your approval.
    await this.prisma.calendarEvent.updateMany({ where: { interviewId: id, provider: 'google', status: 'SYNCED' }, data: { status: 'NEEDS_UPDATE' } });
    return this.get(userId, id);
  }

  async setStatus(userId: string, id: string, status: InterviewStatus): Promise<InterviewInfo> {
    const cur = await this.find(userId, id);
    await this.prisma.interview.update({ where: { id }, data: { status } });
    if (status === 'COMPLETED' && cur.applicationId) await this.advance(cur.applicationId, 'INTERVIEW_COMPLETED', `Interview completed: ${cur.title}`);
    if (status === 'CANCELLED') await this.prisma.calendarEvent.updateMany({ where: { interviewId: id, provider: 'google', status: { in: ['SYNCED', 'NEEDS_UPDATE'] } }, data: { status: 'NEEDS_REMOVAL' } });
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.find(userId, id);
    await this.prisma.interview.delete({ where: { id } });
  }

  /** Interview invitations from Gmail that have no interview yet, with what could be read from them. */
  async proposals(userId: string, defaultZone = 'Asia/Kolkata'): Promise<InviteProposalInfo[]> {
    const used = new Set((await this.prisma.interview.findMany({ where: { userId, sourceEmailId: { not: null } }, select: { sourceEmailId: true } })).map((i) => i.sourceEmailId));
    const emails = await this.prisma.emailMessage.findMany({
      where: { userId, direction: 'INBOUND', category: 'INTERVIEW_INVITE' },
      include: { application: { select: { job: { select: { title: true, companyName: true } } } } },
      orderBy: { receivedAt: 'desc' },
      take: 30,
    });
    return emails
      .filter((e) => !used.has(e.id))
      .map((e) => {
        const p = parseInvite(e.subject, e.bodyText ?? '', defaultZone, e.receivedAt ?? new Date());
        return {
          emailId: e.id,
          subject: e.subject,
          fromAddress: e.fromAddress,
          receivedAt: e.receivedAt?.toISOString() ?? null,
          applicationId: e.applicationId,
          companyName: e.application?.job.companyName ?? null,
          title: e.application ? `${INTERVIEW_TITLE[p.type]}: ${e.application.job.title}` : e.subject.slice(0, 120),
          ...p,
        };
      });
  }

  async ics(userId: string, id: string): Promise<{ body: string; fileName: string }> {
    const i = await this.find(userId, id);
    const body = buildIcs({ uid: i.id, title: `${i.title} - ${i.companyName}`, start: i.scheduledStart, end: i.scheduledEnd, description: [i.meetingUrl ? `Join: ${i.meetingUrl}` : null, i.notes].filter(Boolean).join('\n'), location: i.location ?? i.meetingUrl, url: i.meetingUrl, cancelled: i.status === 'CANCELLED' });
    return { body, fileName: `interview-${i.companyName.replace(/[^\w-]+/g, '_').slice(0, 40)}.ics` };
  }

  // ---------------- Google Calendar (explicit user action = approval) ----------------

  async syncToGoogle(userId: string, id: string): Promise<InterviewInfo> {
    const i = await this.find(userId, id);
    const cfg = await this.prisma.automationConfig.findUnique({ where: { userId }, select: { state: true } });
    if (cfg?.state === 'EMERGENCY_STOPPED') throw new ConflictException('Emergency stop is active - no calendar events are created until you clear it.');
    const token = await this.google.calendarSession(userId);
    const existing = i.calendarEvents[0];
    try {
      if (i.status === 'CANCELLED') {
        if (existing) await deleteEvent(token, existing.externalEventId);
        if (existing) await this.prisma.calendarEvent.update({ where: { id: existing.id }, data: { status: 'DELETED', syncedAt: new Date() } });
        return this.get(userId, id);
      }
      const body = eventBody(i);
      let externalId = existing && existing.status !== 'DELETED' ? existing.externalEventId : null;
      if (!externalId) {
        // Duplicate detection: an event we created earlier for this interview (e.g. before a restore) is reused.
        const window = { min: new Date(i.scheduledStart.getTime() - 86_400_000).toISOString(), max: new Date(i.scheduledStart.getTime() + 86_400_000).toISOString() };
        externalId = (await findEvents(token, `careerpilotInterviewId=${i.id}`, window.min, window.max))[0]?.id ?? null;
      }
      const ev = externalId ? await patchEvent(token, externalId, body) : await insertEvent(token, body);
      await this.prisma.calendarEvent.upsert({
        where: { userId_provider_externalEventId: { userId, provider: 'google', externalEventId: ev.id } },
        create: { userId, interviewId: i.id, provider: 'google', externalEventId: ev.id, status: 'SYNCED', startAt: i.scheduledStart, endAt: i.scheduledEnd, timezone: i.timezone },
        update: { interviewId: i.id, status: 'SYNCED', startAt: i.scheduledStart, endAt: i.scheduledEnd, timezone: i.timezone, syncedAt: new Date() },
      });
      await this.audit.record({ userId, action: externalId ? 'calendar.event_updated' : 'calendar.event_created', source: 'USER', result: 'SUCCESS', approvalStatus: 'USER_CONFIRMED', metadata: { interviewId: id } });
      return this.get(userId, id);
    } catch (e) {
      if (e instanceof GoogleApiError) throw new ConflictException(e.authRequired ? 'Google Calendar access was revoked or expired. Please reconnect.' : e.message);
      throw e;
    }
  }

  async removeFromGoogle(userId: string, id: string): Promise<InterviewInfo> {
    const i = await this.find(userId, id);
    const existing = i.calendarEvents[0];
    if (!existing || existing.status === 'DELETED') throw new BadRequestException('This interview is not in Google Calendar.');
    const token = await this.google.calendarSession(userId);
    try {
      await deleteEvent(token, existing.externalEventId);
    } catch (e) {
      if (e instanceof GoogleApiError) throw new ConflictException(e.message);
      throw e;
    }
    await this.prisma.calendarEvent.update({ where: { id: existing.id }, data: { status: 'DELETED', syncedAt: new Date() } });
    await this.audit.record({ userId, action: 'calendar.event_deleted', source: 'USER', result: 'SUCCESS', approvalStatus: 'USER_CONFIRMED', metadata: { interviewId: id } });
    return this.get(userId, id);
  }

  // ---------------- internals ----------------

  private validate(i: InterviewInput): void {
    if (i.scheduledStart && isNaN(new Date(i.scheduledStart).getTime())) throw new BadRequestException('Invalid start time');
    if (i.scheduledEnd && i.scheduledStart && new Date(i.scheduledEnd) <= new Date(i.scheduledStart)) throw new BadRequestException('The end time must be after the start time.');
    if (i.timezone && !isValidZone(i.timezone)) throw new BadRequestException(`Unknown time zone "${i.timezone}"`);
    if (i.meetingUrl && !/^https:\/\/\S+$/.test(i.meetingUrl.trim())) throw new BadRequestException('The meeting link must start with https://');
  }

  private async ownApplication(userId: string, id: string): Promise<void> {
    if (!(await this.prisma.application.findFirst({ where: { id, userId, deletedAt: null } }))) throw new NotFoundException('Application not found');
  }

  /** Moves an application forward only (closed applications are untouched). */
  private async advance(applicationId: string, to: ApplicationStage, note: string): Promise<void> {
    const app = await this.prisma.application.findUnique({ where: { id: applicationId }, select: { stage: true } });
    if (!app || app.stage === 'REJECTED' || app.stage === 'WITHDRAWN' || ORDER.indexOf(app.stage) >= ORDER.indexOf(to)) return;
    const moved = await this.prisma.application.updateMany({ where: { id: applicationId, stage: app.stage }, data: { stage: to } });
    if (moved.count) await this.prisma.applicationEvent.create({ data: { applicationId, fromStage: app.stage, toStage: to, source: 'USER', note } });
  }

  private async find(userId: string, id: string): Promise<Row> {
    const row = await this.prisma.interview.findFirst({ where: { id, userId }, include: INCLUDE });
    if (!row) throw new NotFoundException('Interview not found');
    return row;
  }
}

const INTERVIEW_TITLE: Record<InterviewType, string> = { PHONE_SCREEN: 'Phone screen', TECHNICAL: 'Technical interview', CODING: 'Coding interview', SYSTEM_DESIGN: 'System design interview', HR: 'HR interview', MANAGERIAL: 'Managerial interview', OTHER: 'Interview' };

function eventBody(i: Row): CalendarEventBody {
  const end = i.scheduledEnd ?? new Date(i.scheduledStart.getTime() + 60 * 60_000);
  return {
    summary: `${i.title} - ${i.companyName}`,
    description: [i.meetingUrl ? `Join: ${i.meetingUrl}` : null, i.notes, 'Added by CareerPilot AI'].filter(Boolean).join('\n\n'),
    location: i.location ?? i.meetingUrl ?? undefined,
    start: { dateTime: i.scheduledStart.toISOString(), timeZone: i.timezone },
    end: { dateTime: end.toISOString(), timeZone: i.timezone },
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }, { method: 'popup', minutes: 24 * 60 }] },
    extendedProperties: { private: { careerpilotInterviewId: i.id } },
  };
}

function toInfo(r: Row): InterviewInfo {
  const ev = r.calendarEvents[0];
  return {
    id: r.id,
    applicationId: r.applicationId,
    applicationLabel: r.application ? `${r.application.job.title} · ${r.application.job.companyName}` : null,
    sourceEmailId: r.sourceEmailId,
    title: r.title,
    companyName: r.companyName,
    type: r.type,
    status: r.status,
    scheduledStart: r.scheduledStart.toISOString(),
    scheduledEnd: r.scheduledEnd?.toISOString() ?? null,
    timezone: r.timezone,
    meetingUrl: r.meetingUrl,
    location: r.location,
    notes: r.notes,
    calendar: ev ? { provider: ev.provider, status: ev.status, syncedAt: ev.syncedAt.toISOString() } : null,
  };
}

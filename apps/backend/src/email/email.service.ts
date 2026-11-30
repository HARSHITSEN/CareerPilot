import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { ApplicationStage, DraftResult, EmailCategory, EmailMessageInfo, EmailSyncResult, EmailTemplateInfo, FollowUpInfo } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { addressOf, classifyEmail, domainMatchesCompany, stageForEmail } from './email-classifier';
import { DAILY_SEND_LIMIT, GmailConnectionService } from './gmail-connection.service';
import { getMessage, GoogleApiError, listMessageIds, sendMessage } from './google.client';
import { buildRawEmail, HeaderInjectionError, isValidAddress, parseGmailMessage } from './mime';
import { DEFAULT_TEMPLATES, renderTemplate, TemplateVars, unknownPlaceholders } from './templates';

const MAX_SYNC = 50;
const FOLLOW_UP_AFTER_DAYS = 7;
const MAX_FOLLOW_UPS = 2;
const EDITABLE = ['DRAFT', 'AWAITING_APPROVAL', 'FAILED'] as const;

const MSG_INCLUDE = { application: { select: { job: { select: { title: true, companyName: true } } } } } satisfies Prisma.EmailMessageInclude;
type MsgRow = Prisma.EmailMessageGetPayload<{ include: typeof MSG_INCLUDE }>;

const STAGE_LABEL: Partial<Record<ApplicationStage, string>> = { RESPONSE_RECEIVED: 'Response received', OFFER_RECEIVED: 'Offer received', REJECTED: 'Rejected' };

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly gmail: GmailConnectionService,
    private readonly audit: AuditLogService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------- sync ----------------

  /**
   * Reads recent mail and keeps ONLY job-search emails: from a recruiter you recorded, from the company of an
   * application you track, or clearly job-related (interview, offer, rejection, application receipt).
   * Everything else is ignored and never stored.
   */
  async sync(userId: string, opts: { trigger?: 'USER' | 'AUTOMATION' } = {}): Promise<EmailSyncResult> {
    const { accessToken, email: me } = await this.gmail.session(userId);
    const conn = await this.prisma.platformConnection.findUnique({ where: { userId_platform: { userId, platform: 'gmail' } }, select: { lastSyncAt: true } });
    const since = conn?.lastSyncAt ? Math.floor((conn.lastSyncAt.getTime() - 86_400_000) / 1000) : null;
    const q = `${since ? `after:${since}` : 'newer_than:30d'} -category:promotions -category:social -in:chats`;
    const result: EmailSyncResult = { checked: 0, stored: 0, skippedUnrelated: 0, linked: 0, stageUpdates: 0, byCategory: {} };

    let ids: string[];
    try {
      ids = await listMessageIds(accessToken, q, MAX_SYNC);
    } catch (e) {
      await this.gmail.markError(userId, e);
      throw toHttp(e);
    }
    const known = new Set(
      (await this.prisma.emailMessage.findMany({ where: { userId, providerMessageId: { in: ids } }, select: { providerMessageId: true } })).map((m) => m.providerMessageId),
    );
    const [recruiters, applications] = await Promise.all([
      this.prisma.recruiter.findMany({ where: { userId, email: { not: null } }, select: { id: true, email: true, applications: { select: { id: true }, orderBy: { updatedAt: 'desc' }, take: 1 } } }),
      this.prisma.application.findMany({ where: { userId, deletedAt: null }, select: { id: true, stage: true, job: { select: { companyName: true } } }, orderBy: { updatedAt: 'desc' } }),
    ]);
    const recruiterByEmail = new Map(recruiters.map((r) => [r.email!.toLowerCase(), r]));

    for (const id of ids) {
      if (known.has(id)) continue;
      result.checked++;
      let parsed;
      try {
        parsed = parseGmailMessage(await getMessage(accessToken, id));
      } catch (e) {
        await this.gmail.markError(userId, e);
        throw toHttp(e);
      }
      const from = addressOf(parsed.from);
      const outbound = from === me;
      const counterpart = outbound ? (parsed.to[0] ? addressOf(parsed.to[0]) : '') : from;
      const { category, note } = classifyEmail(parsed.subject, parsed.text);

      const recruiter = recruiterByEmail.get(counterpart);
      let applicationId = recruiter?.applications[0]?.id ?? null;
      if (!applicationId) {
        const haystack = `${parsed.subject}\n${parsed.text.slice(0, 4000)}`.toLowerCase();
        const app = applications.find((a) => domainMatchesCompany(counterpart, a.job.companyName) || (category !== 'OTHER' && a.job.companyName.length >= 4 && new RegExp(`\\b${escapeRe(a.job.companyName.toLowerCase())}\\b`).test(haystack)));
        applicationId = app?.id ?? null;
      }
      if (!recruiter && !applicationId && category === 'OTHER') {
        result.skippedUnrelated++;
        continue; // not job-related: never stored
      }

      const row = await this.prisma.emailMessage.upsert({
        where: { userId_providerMessageId: { userId, providerMessageId: id } },
        create: {
          userId,
          providerMessageId: id,
          threadId: parsed.threadId,
          direction: outbound ? 'OUTBOUND' : 'INBOUND',
          status: outbound ? 'SENT' : 'RECEIVED',
          category: outbound && category === 'OTHER' ? 'FOLLOW_UP' : category,
          classificationNote: note,
          subject: parsed.subject,
          fromAddress: parsed.from.slice(0, 300),
          toAddresses: parsed.to.slice(0, 20),
          snippet: parsed.snippet,
          bodyText: parsed.text,
          applicationId,
          recruiterId: recruiter?.id ?? null,
          ...(outbound ? { sentAt: parsed.date } : { receivedAt: parsed.date }),
        },
        update: {},
      });
      result.stored++;
      result.byCategory[row.category] = (result.byCategory[row.category] ?? 0) + 1;
      if (applicationId) result.linked++;
      if (!outbound && applicationId && !row.processedAt && (await this.applyToApplication(userId, applicationId, row.category, parsed.subject, row.id))) result.stageUpdates++;
    }

    await this.gmail.markSynced(userId);
    await this.audit.record({ userId, action: 'gmail.sync', source: opts.trigger ?? 'USER', result: 'SUCCESS', metadata: { ...result } });
    return result;
  }

  /** Moves the application forward (never backward) and cancels pending follow-ups once the company replied. */
  private async applyToApplication(userId: string, applicationId: string, category: EmailCategory, subject: string, emailId: string): Promise<boolean> {
    await this.prisma.emailMessage.update({ where: { id: emailId }, data: { processedAt: new Date() } });
    const app = await this.prisma.application.findFirst({ where: { id: applicationId, userId }, include: { job: { select: { title: true, companyName: true } } } });
    if (!app) return false;
    if (category !== 'APPLICATION' && category !== 'OTHER') {
      const pending = await this.prisma.followUp.findMany({ where: { applicationId, status: { in: ['SCHEDULED', 'AWAITING_APPROVAL'] } }, select: { id: true, emailMessageId: true } });
      if (pending.length) {
        await this.prisma.followUp.updateMany({ where: { id: { in: pending.map((p) => p.id) } }, data: { status: 'CANCELLED' } });
        await this.prisma.emailMessage.deleteMany({ where: { id: { in: pending.map((p) => p.emailMessageId).filter((x): x is string => !!x) }, status: { in: ['DRAFT', 'AWAITING_APPROVAL'] } } });
      }
    }
    const target = stageForEmail(app.stage, category);
    if (!target) return false;
    const moved = await this.prisma.application.updateMany({ where: { id: app.id, stage: app.stage }, data: { stage: target } });
    if (!moved.count) return false;
    const label = category === 'INTERVIEW_INVITE' ? 'Interview invitation received' : `${STAGE_LABEL[target] ?? target}`;
    await this.prisma.applicationEvent.create({ data: { applicationId: app.id, fromStage: app.stage, toStage: target, source: 'EMAIL_EVENT', note: `${label} - email "${subject.slice(0, 150)}"` } });
    await this.notifications.create({
      userId,
      type: 'email',
      severity: category === 'REJECTION' ? 'INFO' : 'SUCCESS',
      title: category === 'OFFER' ? `Offer email from ${app.job.companyName}` : category === 'REJECTION' ? `Update from ${app.job.companyName}` : category === 'INTERVIEW_INVITE' ? `Interview invitation from ${app.job.companyName}` : `Reply from ${app.job.companyName}`,
      body: `${app.job.title}: "${subject.slice(0, 120)}". The application moved to ${STAGE_LABEL[target] ?? target}.`,
      link: `/applications/${app.id}`,
    });
    return true;
  }

  // ---------------- messages ----------------

  async list(userId: string, q: { direction?: 'INBOUND' | 'OUTBOUND'; status?: string; category?: EmailCategory; applicationId?: string } = {}): Promise<EmailMessageInfo[]> {
    const rows = await this.prisma.emailMessage.findMany({
      where: {
        userId,
        ...(q.direction ? { direction: q.direction } : {}),
        ...(q.status === 'drafts' ? { status: { in: [...EDITABLE] } } : q.status ? { status: q.status as 'SENT' } : {}),
        ...(q.category ? { category: q.category } : {}),
        ...(q.applicationId ? { applicationId: q.applicationId } : {}),
      },
      include: MSG_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map(toInfo);
  }

  async get(userId: string, id: string): Promise<EmailMessageInfo> {
    return toInfo(await this.find(userId, id));
  }

  /** Corrects the classifier (and links it to an application). Never changes the application stage by itself. */
  async reclassify(userId: string, id: string, patch: { category?: EmailCategory; applicationId?: string | null }): Promise<EmailMessageInfo> {
    await this.find(userId, id);
    if (patch.applicationId) await this.findApplication(userId, patch.applicationId);
    const row = await this.prisma.emailMessage.update({
      where: { id },
      data: { ...(patch.category ? { category: patch.category, classificationNote: 'Set by you' } : {}), ...(patch.applicationId !== undefined ? { applicationId: patch.applicationId } : {}) },
      include: MSG_INCLUDE,
    });
    return toInfo(row);
  }

  // ---------------- templates ----------------

  async templates(userId: string): Promise<EmailTemplateInfo[]> {
    if ((await this.prisma.emailTemplate.count({ where: { userId } })) === 0) {
      await this.prisma.emailTemplate.createMany({ data: DEFAULT_TEMPLATES.map((t) => ({ userId, ...t })), skipDuplicates: true });
    }
    const rows = await this.prisma.emailTemplate.findMany({ where: { userId }, orderBy: { name: 'asc' } });
    return rows.map((t) => ({ id: t.id, name: t.name, purpose: t.purpose, subject: t.subject, body: t.body, updatedAt: t.updatedAt.toISOString() }));
  }

  async saveTemplate(userId: string, id: string | null, input: { name?: string; purpose?: string; subject?: string; body?: string }): Promise<EmailTemplateInfo[]> {
    const unknown = unknownPlaceholders(`${input.subject ?? ''}\n${input.body ?? ''}`);
    if (unknown.length) throw new BadRequestException(`Unknown placeholder(s): ${unknown.map((u) => `{{${u}}}`).join(', ')}`);
    try {
      if (id) {
        const t = await this.prisma.emailTemplate.findFirst({ where: { id, userId } });
        if (!t) throw new NotFoundException('Template not found');
        await this.prisma.emailTemplate.update({ where: { id }, data: input });
      } else {
        await this.prisma.emailTemplate.create({ data: { userId, name: input.name!, purpose: input.purpose ?? 'CUSTOM', subject: input.subject!, body: input.body! } });
      }
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('A template with this name already exists.');
      throw e;
    }
    return this.templates(userId);
  }

  async deleteTemplate(userId: string, id: string): Promise<void> {
    const t = await this.prisma.emailTemplate.findFirst({ where: { id, userId } });
    if (!t) throw new NotFoundException('Template not found');
    await this.prisma.emailTemplate.delete({ where: { id } });
  }

  // ---------------- drafts & sending ----------------

  private async vars(userId: string, applicationId: string | null): Promise<{ vars: TemplateVars; recruiterEmail: string | null; threadId: string | null }> {
    const [profile, user] = await Promise.all([this.prisma.userProfile.findUnique({ where: { userId } }), this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } })]);
    const gmail = await this.gmail.info(userId);
    const base: TemplateVars = { candidateName: profile?.fullName ?? null, candidatePhone: profile?.phone ?? null, candidateEmail: gmail.email ?? user.email };
    if (!applicationId) return { vars: base, recruiterEmail: null, threadId: null };
    const app = await this.findApplication(userId, applicationId);
    const lastInbound = await this.prisma.emailMessage.findFirst({ where: { userId, applicationId, direction: 'INBOUND', threadId: { not: null } }, orderBy: { receivedAt: 'desc' }, select: { threadId: true, fromAddress: true } });
    return {
      vars: {
        ...base,
        jobTitle: app.job.title,
        companyName: app.job.companyName,
        recruiterName: app.recruiter?.name?.split(/\s+/)[0] ?? (lastInbound ? displayFirstName(lastInbound.fromAddress) : null),
        appliedDate: app.appliedAt ? app.appliedAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : null,
      },
      recruiterEmail: app.recruiter?.email ?? (lastInbound ? addressOf(lastInbound.fromAddress) : null),
      threadId: lastInbound?.threadId ?? null,
    };
  }

  async createDraft(userId: string, input: { applicationId?: string | null; templateId?: string | null; to?: string[]; subject?: string; body?: string }, opts: { status?: 'DRAFT' | 'AWAITING_APPROVAL' } = {}): Promise<DraftResult> {
    const ctx = await this.vars(userId, input.applicationId ?? null);
    let subject = input.subject ?? '';
    let body = input.body ?? '';
    const missing = new Set<string>();
    if (input.templateId) {
      const t = await this.prisma.emailTemplate.findFirst({ where: { id: input.templateId, userId } });
      if (!t) throw new NotFoundException('Template not found');
      const s = renderTemplate(t.subject, ctx.vars);
      const b = renderTemplate(t.body, ctx.vars);
      subject = input.subject ?? s.text;
      body = input.body ?? b.text;
      [...s.missing, ...b.missing].forEach((m) => missing.add(m));
    }
    const to = input.to?.length ? input.to : ctx.recruiterEmail ? [ctx.recruiterEmail] : [];
    const gmail = await this.gmail.info(userId);
    const row = await this.prisma.emailMessage.create({
      data: {
        userId,
        applicationId: input.applicationId ?? null,
        direction: 'OUTBOUND',
        status: opts.status ?? 'DRAFT',
        category: 'FOLLOW_UP',
        subject: subject.slice(0, 500) || '(no subject)',
        fromAddress: gmail.email ?? '',
        toAddresses: to.map((a) => a.trim().toLowerCase()),
        bodyText: body,
        snippet: body.slice(0, 200),
        threadId: ctx.threadId,
      },
      include: MSG_INCLUDE,
    });
    return { draft: toInfo(row), missing: [...missing] };
  }

  async updateDraft(userId: string, id: string, patch: { to?: string[]; subject?: string; body?: string }): Promise<EmailMessageInfo> {
    const m = await this.find(userId, id);
    if (m.direction !== 'OUTBOUND' || !(EDITABLE as readonly string[]).includes(m.status)) throw new ConflictException('Only unsent drafts can be edited.');
    const row = await this.prisma.emailMessage.update({
      where: { id },
      data: {
        ...(patch.to ? { toAddresses: patch.to.map((a) => a.trim().toLowerCase()) } : {}),
        ...(patch.subject !== undefined ? { subject: patch.subject } : {}),
        ...(patch.body !== undefined ? { bodyText: patch.body, snippet: patch.body.slice(0, 200) } : {}),
      },
      include: MSG_INCLUDE,
    });
    return toInfo(row);
  }

  async deleteDraft(userId: string, id: string): Promise<void> {
    const m = await this.find(userId, id);
    if (m.direction !== 'OUTBOUND' || !(EDITABLE as readonly string[]).includes(m.status)) throw new ConflictException('Sent and received emails cannot be deleted here.');
    await this.prisma.followUp.updateMany({ where: { emailMessageId: id, status: { in: ['SCHEDULED', 'AWAITING_APPROVAL'] } }, data: { status: 'SKIPPED' } });
    await this.prisma.emailMessage.delete({ where: { id } });
  }

  /** Sends one draft through Gmail. Only ever called from an explicit user action with confirm=true. */
  async send(userId: string, id: string): Promise<EmailMessageInfo> {
    const m = await this.find(userId, id);
    if (m.direction !== 'OUTBOUND' || !(EDITABLE as readonly string[]).includes(m.status)) throw new ConflictException('This email was already sent.');
    const cfg = await this.prisma.automationConfig.findUnique({ where: { userId }, select: { state: true } });
    if (cfg?.state === 'EMERGENCY_STOPPED') throw new ConflictException('Emergency stop is active - no emails are sent until you clear it.');
    if (!m.toAddresses.length || !m.toAddresses.every(isValidAddress)) throw new BadRequestException('Add at least one valid recipient address.');
    if (!m.subject.trim() || !m.bodyText?.trim()) throw new BadRequestException('Subject and message cannot be empty.');
    if (/\{\{\s*\w+\s*\}\}/.test(`${m.subject}${m.bodyText}`)) throw new BadRequestException('Fill in or remove the remaining {{placeholders}} first.');
    const info = await this.gmail.info(userId);
    if (info.sentToday >= DAILY_SEND_LIMIT) throw new HttpException(`Daily sending limit (${DAILY_SEND_LIMIT}) reached - this protects your Gmail account's reputation.`, HttpStatus.TOO_MANY_REQUESTS);

    const { accessToken, email } = await this.gmail.session(userId);
    // Claim the draft first so a double click cannot send twice.
    const claimed = await this.prisma.emailMessage.updateMany({ where: { id, status: m.status }, data: { status: 'SENT', fromAddress: email } });
    if (!claimed.count) throw new ConflictException('This email is already being sent.');
    try {
      const raw = buildRawEmail({ from: email, to: m.toAddresses, subject: m.subject, body: m.bodyText! });
      const sent = await sendMessage(accessToken, raw, m.threadId);
      const row = await this.prisma.emailMessage.update({ where: { id }, data: { providerMessageId: sent.id, threadId: sent.threadId, sentAt: new Date(), processedAt: new Date() }, include: MSG_INCLUDE });
      await this.afterSent(userId, row.id, row.applicationId, `Email sent: "${m.subject.slice(0, 120)}"`);
      await this.audit.record({ userId, action: 'email.sent', source: 'USER', result: 'SUCCESS', approvalStatus: 'USER_CONFIRMED', metadata: { emailId: id, to: m.toAddresses, applicationId: m.applicationId } });
      return toInfo(row);
    } catch (e) {
      await this.prisma.emailMessage.update({ where: { id }, data: { status: 'FAILED' } });
      await this.gmail.markError(userId, e);
      await this.audit.record({ userId, action: 'email.sent', source: 'USER', result: 'FAILURE', errorDetails: e instanceof Error ? e.message.slice(0, 300) : 'unknown' });
      if (e instanceof HeaderInjectionError) throw new BadRequestException(e.message);
      throw toHttp(e);
    }
  }

  /** For users without Gmail connected: they sent it from their own mail app. */
  async markSentManually(userId: string, id: string): Promise<EmailMessageInfo> {
    const m = await this.find(userId, id);
    if (m.direction !== 'OUTBOUND' || !(EDITABLE as readonly string[]).includes(m.status)) throw new ConflictException('This email was already sent.');
    const row = await this.prisma.emailMessage.update({ where: { id }, data: { status: 'SENT', sentAt: new Date(), processedAt: new Date() }, include: MSG_INCLUDE });
    await this.afterSent(userId, id, row.applicationId, `Email sent from your own mail app: "${m.subject.slice(0, 120)}"`);
    await this.audit.record({ userId, action: 'email.marked_sent', source: 'USER', result: 'SUCCESS', approvalStatus: 'USER_CONFIRMED', metadata: { emailId: id } });
    return toInfo(row);
  }

  private async afterSent(userId: string, emailId: string, applicationId: string | null, note: string): Promise<void> {
    await this.prisma.followUp.updateMany({ where: { emailMessageId: emailId }, data: { status: 'SENT' } });
    if (!applicationId) return;
    const app = await this.prisma.application.findFirst({ where: { id: applicationId, userId }, select: { stage: true } });
    if (app) await this.prisma.applicationEvent.create({ data: { applicationId, fromStage: app.stage, toStage: app.stage, source: 'USER', note } });
  }

  // ---------------- follow-ups ----------------

  /**
   * Prepares follow-up drafts (never sends them): 7 days after applying with no reply, then once more
   * 7 days after the first follow-up was sent. At most 2 per application. A date you set on the
   * application ("follow-up date") also triggers one.
   */
  async generateFollowUps(userId: string, now = new Date()): Promise<{ created: number }> {
    const cutoff = new Date(now.getTime() - FOLLOW_UP_AFTER_DAYS * 86_400_000);
    const apps = await this.prisma.application.findMany({
      where: { userId, deletedAt: null, stage: 'APPLIED', OR: [{ appliedAt: { lte: cutoff } }, { followUpAt: { lte: now } }] },
      include: { followUps: { orderBy: { attemptNumber: 'desc' } }, emailMessages: { where: { direction: 'INBOUND' }, select: { receivedAt: true } } },
      take: 100,
    });
    const templates = await this.templates(userId);
    const first = templates.find((t) => t.name === 'Follow-up after applying') ?? templates.find((t) => t.purpose === 'FOLLOW_UP');
    const second = templates.find((t) => t.name === 'Second follow-up') ?? first;
    let created = 0;
    for (const a of apps) {
      if (a.emailMessages.some((m) => m.receivedAt && a.appliedAt && m.receivedAt > a.appliedAt)) continue; // they replied
      const last = a.followUps[0];
      if (last && last.attemptNumber >= MAX_FOLLOW_UPS) continue;
      if (last && last.status !== 'SENT' && last.status !== 'SKIPPED') continue; // one pending at a time
      if (last?.status === 'SKIPPED' && !(a.followUpAt && a.followUpAt <= now && a.followUpAt > last.createdAt)) continue;
      if (last?.status === 'SENT') {
        const sentAt = last.emailMessageId ? (await this.prisma.emailMessage.findUnique({ where: { id: last.emailMessageId }, select: { sentAt: true } }))?.sentAt : null;
        if (!sentAt || sentAt > cutoff) continue;
      }
      const attempt = (last?.attemptNumber ?? 0) + 1;
      const template = attempt === 1 ? first : second;
      try {
        const { draft } = await this.createDraft(userId, { applicationId: a.id, templateId: template?.id ?? null }, { status: 'AWAITING_APPROVAL' });
        await this.prisma.followUp.create({ data: { userId, applicationId: a.id, attemptNumber: attempt, scheduledFor: now, status: 'AWAITING_APPROVAL', emailMessageId: draft.id } });
        created++;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') continue; // already created concurrently
        throw e;
      }
    }
    if (created) {
      await this.notifications.create({ userId, type: 'email', severity: 'INFO', title: `${created} follow-up${created === 1 ? '' : 's'} ready for review`, body: 'Drafts were prepared for applications without a reply. Nothing is sent until you approve each one.', link: '/email' });
    }
    return { created };
  }

  async followUps(userId: string): Promise<FollowUpInfo[]> {
    const rows = await this.prisma.followUp.findMany({ where: { userId }, include: { application: { select: { job: { select: { title: true, companyName: true } } } } }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((f) => ({ id: f.id, applicationId: f.applicationId, applicationLabel: `${f.application.job.title} · ${f.application.job.companyName}`, attemptNumber: f.attemptNumber, scheduledFor: f.scheduledFor.toISOString(), status: f.status, draftId: f.emailMessageId }));
  }

  async skipFollowUp(userId: string, id: string): Promise<FollowUpInfo[]> {
    const f = await this.prisma.followUp.findFirst({ where: { id, userId } });
    if (!f) throw new NotFoundException('Follow-up not found');
    if (f.status === 'SENT') throw new ConflictException('This follow-up was already sent.');
    await this.prisma.followUp.update({ where: { id }, data: { status: 'SKIPPED' } });
    if (f.emailMessageId) await this.prisma.emailMessage.deleteMany({ where: { id: f.emailMessageId, status: { in: [...EDITABLE] } } });
    return this.followUps(userId);
  }

  // ---------------- internals ----------------

  private async find(userId: string, id: string): Promise<MsgRow> {
    const m = await this.prisma.emailMessage.findFirst({ where: { id, userId }, include: MSG_INCLUDE });
    if (!m) throw new NotFoundException('Email not found');
    return m;
  }

  private async findApplication(userId: string, id: string) {
    const app = await this.prisma.application.findFirst({ where: { id, userId, deletedAt: null }, include: { job: { select: { title: true, companyName: true } }, recruiter: { select: { name: true, email: true } } } });
    if (!app) throw new NotFoundException('Application not found');
    return app;
  }
}

function toInfo(m: MsgRow): EmailMessageInfo {
  return {
    id: m.id,
    direction: m.direction,
    category: m.category,
    status: m.status,
    subject: m.subject,
    fromAddress: m.fromAddress,
    toAddresses: m.toAddresses,
    snippet: m.snippet,
    bodyText: m.bodyText,
    classificationNote: m.classificationNote,
    applicationId: m.applicationId,
    applicationLabel: m.application ? `${m.application.job.title} · ${m.application.job.companyName}` : null,
    recruiterId: m.recruiterId,
    threadId: m.threadId,
    sentAt: m.sentAt?.toISOString() ?? null,
    receivedAt: m.receivedAt?.toISOString() ?? null,
    createdAt: m.createdAt.toISOString(),
  };
}

/** First name from a header like `"Priya Sharma" <p@x.com>`; generic senders (HR, Careers, no-reply) give null. */
export function displayFirstName(header: string): string | null {
  const m = header.match(/^\s*"?([^"<]+?)"?\s*</);
  const first = m?.[1]?.trim().split(/\s+/)[0];
  if (!first || first.includes('@') || /^(hr|talent|careers?|jobs?|recruit\w*|team|no-?reply|hiring|people|the)$/i.test(first)) return null;
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toHttp(e: unknown): unknown {
  if (e instanceof GoogleApiError) {
    if (e.status === 429) return new HttpException(e.message, HttpStatus.TOO_MANY_REQUESTS);
    return new ConflictException(e.authRequired ? 'Gmail access was revoked or expired. Please reconnect Gmail.' : e.message);
  }
  return e;
}

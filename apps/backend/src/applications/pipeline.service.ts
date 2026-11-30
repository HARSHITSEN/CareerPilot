import { ConflictException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { PipelineTaskInfo, ScamRiskLevel, VerificationStatus } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { VerificationService } from '../job-intelligence/verification.service';
import { DiscoveryService } from '../job-sources/discovery.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { ApplicationsService } from './applications.service';
import { selectCandidates } from './candidate-selection';
import { QueueService, TaskCancelled, TaskRow } from './queue.service';

export const PIPELINE_RUN = 'PIPELINE_RUN';
export const PREPARE_APPLICATION = 'PREPARE_APPLICATION';

/**
 * Deterministic automation pipeline:
 *   discovery -> verification -> candidate selection (score, verification, rules, limits)
 *   -> one PREPARE_APPLICATION task per job -> application AWAITING_APPROVAL.
 * Nothing is ever submitted: the user approves and applies on the official site.
 * Every step re-checks the automation state, so pause / stop / emergency stop take effect immediately.
 */
@Injectable()
export class PipelineService implements OnModuleInit {
  private readonly logger = new Logger(PipelineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: QueueService,
    private readonly discovery: DiscoveryService,
    private readonly verification: VerificationService,
    private readonly applications: ApplicationsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditLogService,
  ) {}

  onModuleInit(): void {
    this.queue.register(PIPELINE_RUN, (t) => this.runPipeline(t));
    this.queue.register(PREPARE_APPLICATION, (t) => this.prepare(t));
    this.queue.onTick(async () => void (await this.scheduleDue()));
  }

  /** Enqueues a run for every RUNNING user whose next run is due. */
  async scheduleDue(now = new Date()): Promise<number> {
    const due = await this.prisma.automationConfig.findMany({ where: { state: 'RUNNING', OR: [{ nextScheduledRunAt: null }, { nextScheduledRunAt: { lte: now } }] }, select: { userId: true, searchFrequencyHours: true, nextScheduledRunAt: true } });
    for (const c of due) {
      // Claim the slot first so a second scheduler tick cannot enqueue the same run twice.
      const claimed = await this.prisma.automationConfig.updateMany({ where: { userId: c.userId, state: 'RUNNING', nextScheduledRunAt: c.nextScheduledRunAt }, data: { nextScheduledRunAt: new Date(now.getTime() + c.searchFrequencyHours * 3_600_000) } });
      if (claimed.count) await this.queue.enqueue(c.userId, PIPELINE_RUN, { trigger: 'SCHEDULED' }, { idempotencyKey: `run:${c.userId}:${now.toISOString().slice(0, 16)}`, maxAttempts: 2 });
    }
    return due.length;
  }

  /** "Run now" from the UI (automation must be running). Returns immediately; work continues in the background. */
  async runNow(userId: string): Promise<PipelineTaskInfo> {
    const cfg = await this.prisma.automationConfig.findUnique({ where: { userId } });
    if (cfg?.state !== 'RUNNING') throw new ConflictException('Start automation first - the pipeline only runs while automation is running.');
    const active = await this.prisma.automationTask.findFirst({ where: { userId, type: PIPELINE_RUN, status: { in: ['PENDING', 'RUNNING', 'RETRYING'] } } });
    if (active) return toTaskInfo(active);
    const { task } = await this.queue.enqueue(userId, PIPELINE_RUN, { trigger: 'MANUAL' }, { idempotencyKey: `run:${userId}:manual:${Date.now()}`, maxAttempts: 2 });
    this.queue.kick();
    return toTaskInfo(task);
  }

  async tasks(userId: string, limit = 50): Promise<PipelineTaskInfo[]> {
    const rows = await this.prisma.automationTask.findMany({ where: { userId }, orderBy: { scheduledAt: 'desc' }, take: limit });
    return rows.map(toTaskInfo);
  }

  // ---------------- handlers ----------------

  private async assertRunning(userId: string): Promise<{ applicationMode: 'AUTOMATIC' | 'APPROVAL_REQUIRED' | 'MANUAL'; minMatchScore: number; minVerificationConfidence: number; minSalaryLpa: Prisma.Decimal | null; locationRestrictions: string[]; preferredPlatforms: string[]; dailyApplicationLimit: number; weeklyApplicationLimit: number }> {
    const cfg = await this.prisma.automationConfig.findUnique({ where: { userId } });
    if (!cfg || cfg.state !== 'RUNNING') throw new TaskCancelled(`Automation is ${cfg ? cfg.state.toLowerCase().replace('_', ' ') : 'not configured'}`);
    return cfg;
  }

  private async step(userId: string, label: string | null): Promise<void> {
    await this.prisma.automationConfig.updateMany({ where: { userId }, data: { currentTask: label } });
  }

  private async runPipeline(task: TaskRow): Promise<Prisma.InputJsonValue> {
    const userId = task.userId;
    await this.assertRunning(userId);
    const execution = await this.prisma.automationExecution.create({ data: { userId, trigger: `PIPELINE_${(task.payload as { trigger?: string } | null)?.trigger ?? 'SCHEDULED'}`, status: 'RUNNING' } });
    await this.prisma.automationTask.update({ where: { id: task.id }, data: { executionId: execution.id } });
    try {
      await this.step(userId, 'Discovering jobs');
      const disc = await this.discovery.run(userId, { trigger: 'SCHEDULED', internal: true });

      await this.assertRunning(userId);
      await this.step(userId, 'Verifying jobs');
      const ver = await this.verification.verifyPending(userId);

      const cfg = await this.assertRunning(userId);
      await this.step(userId, 'Selecting jobs to prepare');
      const counts = await this.applications.automationCounts(userId);
      const jobs = await this.prisma.job.findMany({
        where: { userId, deletedAt: null, isDemo: false, status: 'ACTIVE', match: { overallScore: { gte: cfg.minMatchScore } } },
        include: { source: { select: { key: true } }, match: { select: { overallScore: true } }, verifications: { orderBy: { checkedAt: 'desc' }, take: 1 }, applications: { select: { id: true } } },
        orderBy: { match: { overallScore: 'desc' } },
        take: 200,
      });
      const selection = selectCandidates(
        jobs.map((j) => ({
          id: j.id,
          sourceKey: j.source.key,
          score: j.match?.overallScore ?? null,
          verification: j.verifications[0] ? { status: j.verifications[0].status as VerificationStatus, scamRisk: j.verifications[0].scamRisk as ScamRiskLevel, confidence: j.verifications[0].confidence } : null,
          salaryMaxLpa: j.salaryMaxLpa === null ? null : Number(j.salaryMaxLpa),
          location: j.location,
          workMode: j.workMode,
          hasApplication: j.applications.length > 0,
          status: j.status,
        })),
        {
          minMatchScore: cfg.minMatchScore,
          minVerificationConfidence: cfg.minVerificationConfidence,
          minSalaryLpa: cfg.minSalaryLpa === null ? null : Number(cfg.minSalaryLpa),
          locationRestrictions: cfg.locationRestrictions,
          preferredPlatforms: cfg.preferredPlatforms,
          remainingDaily: cfg.dailyApplicationLimit - counts.today,
          remainingWeekly: cfg.weeklyApplicationLimit - counts.week,
        },
      );
      for (const jobId of selection.selected) {
        await this.queue.enqueue(userId, PREPARE_APPLICATION, { jobId }, { idempotencyKey: `app:${userId}:${jobId}`, executionId: execution.id });
      }

      const summary = `Pipeline: ${disc.totals.created} new job(s), ${ver.checked} verified, ${selection.selected.length} application(s) queued for preparation${selection.limitReached ? ' (limit reached)' : ''}.`;
      const stats = { discovery: disc.totals, verified: ver.byStatus, selected: selection.selected.length, skipped: selection.skipped.length, limitReached: selection.limitReached, skippedReasons: selection.skipped.slice(0, 20) };
      await this.prisma.automationExecution.update({ where: { id: execution.id }, data: { status: 'SUCCEEDED', finishedAt: new Date(), summary, stats: stats as unknown as Prisma.InputJsonValue } });
      await this.prisma.automationConfig.updateMany({ where: { userId }, data: { lastSuccessfulRunAt: new Date(), currentTask: selection.selected.length ? 'Preparing applications' : null } });
      await this.audit.record({ userId, action: 'automation.pipeline_run', source: 'AUTOMATION', result: 'SUCCESS', metadata: { executionId: execution.id, selected: selection.selected.length } });
      if (selection.selected.length) {
        await this.notifications.create({ userId, type: 'automation', severity: 'INFO', title: `${selection.selected.length} application${selection.selected.length === 1 ? '' : 's'} being prepared`, body: 'Tailored resumes and cover letters are being prepared. Review them in the approval queue - nothing is sent without you.', link: '/applications' });
      }
      return stats as unknown as Prisma.InputJsonValue;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      await this.prisma.automationExecution.update({ where: { id: execution.id }, data: { status: e instanceof TaskCancelled ? 'CANCELLED' : 'FAILED', finishedAt: new Date(), error: message.slice(0, 1000), summary: e instanceof TaskCancelled ? `Pipeline stopped: ${message}` : 'Pipeline failed' } });
      await this.step(userId, null);
      if (!(e instanceof TaskCancelled)) this.logger.error(`Pipeline failed for ${userId}`, e instanceof Error ? e.stack : message);
      throw e;
    }
  }

  private async prepare(task: TaskRow): Promise<Prisma.InputJsonValue> {
    const userId = task.userId;
    const cfg = await this.assertRunning(userId);
    const jobId = (task.payload as { jobId?: string } | null)?.jobId;
    if (!jobId) throw new TaskCancelled('Task has no job');
    const counts = await this.applications.automationCounts(userId);
    if (counts.today >= cfg.dailyApplicationLimit || counts.week >= cfg.weeklyApplicationLimit) throw new TaskCancelled('Daily or weekly application limit reached');
    const app = await this.applications.prepare(userId, jobId, { createdBy: 'AUTOMATION', mode: cfg.applicationMode });
    const remaining = await this.prisma.automationTask.count({ where: { userId, type: PREPARE_APPLICATION, status: { in: ['PENDING', 'RETRYING'] } } });
    if (!remaining) await this.step(userId, null);
    return { applicationId: app.id, stage: app.stage };
  }
}

function toTaskInfo(t: TaskRow): PipelineTaskInfo {
  return { id: t.id, type: t.type, status: t.status, attempts: t.attempts, lastError: t.lastError, scheduledAt: t.scheduledAt.toISOString(), finishedAt: t.finishedAt?.toISOString() ?? null };
}

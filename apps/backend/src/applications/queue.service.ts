import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { backoffMs } from './candidate-selection';

export type TaskRow = Awaited<ReturnType<PrismaService['automationTask']['findUniqueOrThrow']>>;
export type TaskHandler = (task: TaskRow) => Promise<Prisma.InputJsonValue | null>;

/** Thrown by a handler to finish a task as CANCELLED instead of failing/retrying it. */
export class TaskCancelled extends Error {}

const POLL_MS = 15_000;

/**
 * Durable task queue on PostgreSQL (AutomationTask table) - no Redis required.
 *  - idempotent enqueue (unique idempotencyKey: retries never duplicate work)
 *  - atomic claim (updateMany on status guards against double processing)
 *  - exponential backoff retries, then FAILED with the error kept
 *  - tasks left RUNNING by a crash are recovered at boot
 * The poll loop is disabled under NODE_ENV=test; tests call drain().
 */
@Injectable()
export class QueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private readonly handlers = new Map<string, TaskHandler>();
  private readonly tickHooks: (() => Promise<void>)[] = [];
  private timer: NodeJS.Timeout | null = null;
  private draining: Promise<number> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    const recovered = await this.prisma.automationTask.updateMany({ where: { status: 'RUNNING' }, data: { status: 'RETRYING', lastError: 'Interrupted by a server restart', scheduledAt: new Date() } });
    if (recovered.count) this.logger.warn(`Recovered ${recovered.count} interrupted task(s)`);
    if (process.env['NODE_ENV'] !== 'test' && process.env['AUTOMATION_WORKER'] !== 'false') {
      this.timer = setInterval(() => void this.tick(), POLL_MS);
      this.timer.unref();
    }
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  register(type: string, handler: TaskHandler): void {
    this.handlers.set(type, handler);
  }

  /** Runs before every poll (the scheduler uses this to enqueue due pipeline runs). */
  onTick(hook: () => Promise<void>): void {
    this.tickHooks.push(hook);
  }

  /** Returns the existing task when the idempotency key was already used. */
  async enqueue(userId: string, type: string, payload: Prisma.InputJsonValue, opts: { idempotencyKey: string; executionId?: string | null; delayMs?: number; maxAttempts?: number }): Promise<{ task: TaskRow; created: boolean }> {
    const existing = await this.prisma.automationTask.findUnique({ where: { idempotencyKey: opts.idempotencyKey } });
    if (existing) return { task: existing, created: false };
    try {
      const task = await this.prisma.automationTask.create({
        data: { userId, type, payload, idempotencyKey: opts.idempotencyKey, executionId: opts.executionId ?? null, maxAttempts: opts.maxAttempts ?? 3, scheduledAt: new Date(Date.now() + (opts.delayMs ?? 0)) },
      });
      return { task, created: true };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        return { task: await this.prisma.automationTask.findUniqueOrThrow({ where: { idempotencyKey: opts.idempotencyKey } }), created: false };
      }
      throw e;
    }
  }

  async tick(): Promise<void> {
    for (const hook of this.tickHooks) {
      try {
        await hook();
      } catch (e) {
        this.logger.error('Scheduler hook failed', e instanceof Error ? e.stack : String(e));
      }
    }
    await this.drain();
  }

  /** Processes due tasks until none are left (or max reached). Concurrent callers share one run. */
  drain(max = 200): Promise<number> {
    this.draining ??= this.process(max).finally(() => (this.draining = null));
    return this.draining;
  }

  /** Kicks processing without waiting (used after a user action enqueues work). */
  kick(): void {
    void this.drain().catch((e) => this.logger.error('Queue drain failed', e instanceof Error ? e.stack : String(e)));
  }

  /** Cancels a user's queued work (stop / emergency stop). */
  async cancelPending(userId: string, reason: string): Promise<number> {
    const r = await this.prisma.automationTask.updateMany({ where: { userId, status: { in: ['PENDING', 'RETRYING'] } }, data: { status: 'CANCELLED', lastError: reason, finishedAt: new Date() } });
    return r.count;
  }

  private async process(max: number): Promise<number> {
    let done = 0;
    while (done < max) {
      const task = await this.claimNext();
      if (!task) break;
      await this.run(task);
      done++;
    }
    return done;
  }

  private async claimNext(): Promise<TaskRow | null> {
    for (let i = 0; i < 5; i++) {
      const next = await this.prisma.automationTask.findFirst({ where: { status: { in: ['PENDING', 'RETRYING'] }, scheduledAt: { lte: new Date() } }, orderBy: { scheduledAt: 'asc' } });
      if (!next) return null;
      const claimed = await this.prisma.automationTask.updateMany({ where: { id: next.id, status: next.status }, data: { status: 'RUNNING', startedAt: new Date(), attempts: { increment: 1 } } });
      if (claimed.count === 1) return this.prisma.automationTask.findUniqueOrThrow({ where: { id: next.id } });
    }
    return null;
  }

  private async run(task: TaskRow): Promise<void> {
    const handler = this.handlers.get(task.type);
    try {
      if (!handler) throw new Error(`No handler for task type ${task.type}`);
      const result = await handler(task);
      await this.prisma.automationTask.update({ where: { id: task.id }, data: { status: 'SUCCEEDED', result: result ?? Prisma.JsonNull, lastError: null, finishedAt: new Date() } });
    } catch (e) {
      const message = (e instanceof Error ? e.message : String(e)).slice(0, 1000);
      if (e instanceof TaskCancelled) {
        await this.prisma.automationTask.update({ where: { id: task.id }, data: { status: 'CANCELLED', lastError: message, finishedAt: new Date() } });
        return;
      }
      const final = task.attempts >= task.maxAttempts;
      if (final) this.logger.warn(`Task ${task.id} (${task.type}) failed permanently: ${message}`);
      await this.prisma.automationTask.update({
        where: { id: task.id },
        data: final ? { status: 'FAILED', lastError: message, finishedAt: new Date() } : { status: 'RETRYING', lastError: message, scheduledAt: new Date(Date.now() + backoffMs(task.attempts)) },
      });
    }
  }
}

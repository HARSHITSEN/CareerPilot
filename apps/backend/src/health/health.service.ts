import { Injectable } from '@nestjs/common';
import net from 'node:net';
import type { HealthReport, ServiceHealth } from '@careerpilot/shared-types';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../prisma/prisma.service';

const TIMEOUT_MS = 1500;

/** Live checks only - never reports a dependency as up without actually reaching it. */
@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  async report(): Promise<HealthReport> {
    const services = await Promise.all([this.checkDatabase(), this.checkTaskQueue(), this.checkRedis(), this.checkOllama()]);
    const db = services[0];
    return {
      status: db.state === 'up' ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      services,
    };
  }

  async checkDatabase(): Promise<ServiceHealth> {
    const started = Date.now();
    try {
      // First query after idle opens a new pooled connection, which can take a few seconds on Windows.
      await withTimeout(this.prisma.$queryRaw`SELECT 1`, 5000);
      return { name: 'PostgreSQL', state: 'up', detail: 'Connected', latencyMs: Date.now() - started };
    } catch (e) {
      return { name: 'PostgreSQL', state: 'down', detail: `Unreachable: ${shortError(e)}` };
    }
  }

  /**
   * The background task queue lives in PostgreSQL (AutomationTask). Reports tasks waiting, running and
   * failed in the last 24 h; a task RUNNING for over 30 minutes is reported as stalled.
   */
  async checkTaskQueue(): Promise<ServiceHealth> {
    const started = Date.now();
    try {
      const since = new Date(Date.now() - 24 * 3600_000);
      const stalledBefore = new Date(Date.now() - 30 * 60_000);
      const [waiting, running, stalled, failed] = await withTimeout(
        Promise.all([
          this.prisma.automationTask.count({ where: { status: { in: ['PENDING', 'RETRYING'] } } }),
          this.prisma.automationTask.count({ where: { status: 'RUNNING' } }),
          this.prisma.automationTask.count({ where: { status: 'RUNNING', startedAt: { lt: stalledBefore } } }),
          this.prisma.automationTask.count({ where: { status: 'FAILED', finishedAt: { gte: since } } }),
        ]),
        5000,
      );
      const parts = [`${waiting} waiting`, `${running} running`, `${failed} failed in 24 h`];
      if (stalled) parts.push(`${stalled} stalled`);
      return { name: 'Task queue', state: 'up', detail: `PostgreSQL queue: ${parts.join(', ')}`, latencyMs: Date.now() - started };
    } catch (e) {
      return { name: 'Task queue', state: 'down', detail: `Unavailable: ${shortError(e)}` };
    }
  }

  /** Redis is optional (the task queue runs on PostgreSQL). A TCP + PING check avoids a client dependency. */
  async checkRedis(): Promise<ServiceHealth> {
    const url = this.config.redisUrl;
    if (!url) return { name: 'Redis', state: 'not_configured', detail: 'Optional - not needed (the task queue runs on PostgreSQL)' };
    const { hostname, port } = new URL(url);
    const started = Date.now();
    const ok = await new Promise<boolean>((resolve) => {
      const socket = net.connect({ host: hostname, port: Number(port || 6379) });
      const done = (v: boolean) => {
        socket.destroy();
        resolve(v);
      };
      socket.setTimeout(TIMEOUT_MS, () => done(false));
      socket.once('error', () => done(false));
      socket.once('connect', () => socket.write('PING\r\n'));
      socket.once('data', (d) => done(d.toString().startsWith('+PONG') || d.toString().startsWith('-NOAUTH')));
    });
    return ok
      ? { name: 'Redis', state: 'up', detail: 'Responding', latencyMs: Date.now() - started }
      : { name: 'Redis', state: 'down', detail: `Not reachable at ${hostname}:${port || 6379} (optional - not needed)` };
  }

  async checkOllama(): Promise<ServiceHealth> {
    const base = this.config.ollamaBaseUrl;
    if (!base) return { name: 'Ollama', state: 'not_configured', detail: 'Optional - OLLAMA_BASE_URL not set (local AI features off)' };
    const started = Date.now();
    try {
      const res = await fetch(new URL('/api/tags', base), { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) return { name: 'Ollama', state: 'down', detail: `HTTP ${res.status}` };
      const body = (await res.json()) as { models?: { name: string }[] };
      const count = body.models?.length ?? 0;
      return { name: 'Ollama', state: 'up', detail: count ? `${count} local model(s) available` : 'Running, but no models pulled yet', latencyMs: Date.now() - started };
    } catch (e) {
      return { name: 'Ollama', state: 'down', detail: `Not reachable at ${base} (optional - local AI features off)` };
    }
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

function shortError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.split('\n').find((l) => l.trim().length > 0)?.slice(0, 160) ?? 'unknown error';
}

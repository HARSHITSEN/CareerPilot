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
    const services = await Promise.all([this.checkDatabase(), this.checkRedis(), this.checkOllama()]);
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

  /** Redis is required from Phase 6 (BullMQ). A TCP + PING check avoids a client dependency now. */
  async checkRedis(): Promise<ServiceHealth> {
    const url = this.config.redisUrl;
    if (!url) return { name: 'Redis', state: 'not_configured', detail: 'REDIS_URL not set (needed from Phase 6)' };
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
      : { name: 'Redis', state: 'down', detail: `Not reachable at ${hostname}:${port || 6379} (needed from Phase 6)` };
  }

  async checkOllama(): Promise<ServiceHealth> {
    const base = this.config.ollamaBaseUrl;
    if (!base) return { name: 'Ollama', state: 'not_configured', detail: 'OLLAMA_BASE_URL not set (needed from Phase 3)' };
    const started = Date.now();
    try {
      const res = await fetch(new URL('/api/tags', base), { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) return { name: 'Ollama', state: 'down', detail: `HTTP ${res.status}` };
      const body = (await res.json()) as { models?: { name: string }[] };
      const count = body.models?.length ?? 0;
      return { name: 'Ollama', state: 'up', detail: count ? `${count} local model(s) available` : 'Running, but no models pulled yet', latencyMs: Date.now() - started };
    } catch (e) {
      return { name: 'Ollama', state: 'down', detail: `Not reachable at ${base} (needed from Phase 3)` };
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

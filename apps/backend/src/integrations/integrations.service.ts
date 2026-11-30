import { Injectable } from '@nestjs/common';
import type { IntegrationInfo, ServiceHealth } from '@careerpilot/shared-types';
import { HealthService } from '../health/health.service';
import { PrismaService } from '../prisma/prisma.service';
import { INTEGRATION_CATALOG } from './integration-catalog';

@Injectable()
export class IntegrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly health: HealthService,
  ) {}

  async list(userId: string): Promise<IntegrationInfo[]> {
    const connections = await this.prisma.platformConnection.findMany({
      where: { userId },
      select: { platform: true, status: true, lastSyncAt: true, updatedAt: true },
    });
    const byKey = new Map(connections.map((c) => [c.platform, c]));

    const platforms: IntegrationInfo[] = INTEGRATION_CATALOG.map((entry) => {
      const conn = byKey.get(entry.key);
      return {
        key: entry.key,
        name: entry.name,
        category: entry.category,
        status: conn?.status ?? entry.defaultStatus,
        description: entry.description,
        accessNote: entry.accessNote,
        availableFromPhase: entry.availableFromPhase,
        lastCheckedAt: conn?.updatedAt.toISOString() ?? null,
      };
    });

    // Local infrastructure is probed live.
    const now = new Date().toISOString();
    const [ollama, redis] = await Promise.all([this.health.checkOllama(), this.health.checkRedis()]);
    return [
      ...platforms,
      fromHealth('ollama', 'Ollama (local AI)', 'ai', ollama, 'Runs local LLMs and embedding models for matching summaries, semantic similarity and resume suggestions. Configure models in Settings → Local AI.', 3, now),
      fromHealth('redis', 'Redis', 'infrastructure', redis, 'Optional. Automation uses a durable PostgreSQL task queue, so Redis is not required.', 6, now),
    ];
  }
}

function fromHealth(
  key: string,
  name: string,
  category: IntegrationInfo['category'],
  h: ServiceHealth,
  description: string,
  phase: number,
  checkedAt: string,
): IntegrationInfo {
  return {
    key,
    name,
    category,
    status: h.state === 'up' ? 'CONNECTED' : 'NOT_CONNECTED',
    description,
    accessNote: h.detail,
    availableFromPhase: phase,
    lastCheckedAt: checkedAt,
  };
}

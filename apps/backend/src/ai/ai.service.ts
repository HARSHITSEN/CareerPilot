import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { AiModelInfo, AiStatus } from '@careerpilot/shared-types';
import { Prisma } from '../generated/prisma/client';
import { AppConfigService } from '../config/app-config.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit-logs/audit-log.service';
import { ChatMessage, isEmbeddingModel, OllamaClient, OllamaModel, OllamaUnavailableError } from './ollama.client';
import { dataBlock, parseJsonReply, SAFETY_RULES } from './prompt-safety';

const CHAT_PREFERENCE = [/qwen/i, /llama/i, /gemma/i, /mistral/i, /phi/i];
const EMBED_PREFERENCE = [/nomic-embed/i, /mxbai-embed/i, /bge/i, /all-minilm/i, /embed/i];
const STATUS_TTL_MS = 15_000;

export interface AiContext {
  chatModel: string | null;
  embeddingModel: string | null;
}

/**
 * Local-AI gateway. Every feature must work when this returns "unavailable": callers fall
 * back to deterministic logic and the UI says AI was not used.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly client: OllamaClient;
  private modelsCache: { at: number; models: OllamaModel[] | null; error: string | null } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditLogService,
    config: AppConfigService,
  ) {
    this.baseUrl = config.ollamaBaseUrl ?? 'http://127.0.0.1:11434';
    this.client = new OllamaClient(this.baseUrl);
  }

  readonly baseUrl: string;

  /** Test seam. */
  setClientForTests(client: OllamaClient): void {
    (this as unknown as { client: OllamaClient }).client = client;
    this.modelsCache = null;
  }

  private async models(force = false): Promise<{ models: OllamaModel[] | null; error: string | null }> {
    if (!force && this.modelsCache && Date.now() - this.modelsCache.at < STATUS_TTL_MS) return this.modelsCache;
    try {
      const models = await this.client.listModels();
      this.modelsCache = { at: Date.now(), models, error: null };
    } catch (e) {
      this.modelsCache = { at: Date.now(), models: null, error: (e as Error).message };
    }
    return this.modelsCache;
  }

  private async settings(userId: string) {
    return this.prisma.aiSettings.upsert({ where: { userId }, create: { userId }, update: {} });
  }

  async status(userId: string, force = false): Promise<AiStatus> {
    const [{ models, error }, s] = await Promise.all([this.models(force), this.settings(userId)]);
    const list: AiModelInfo[] = (models ?? []).map((m) => ({ name: m.name, sizeBytes: m.size ?? null, family: m.details?.family ?? null, kind: isEmbeddingModel(m) ? 'embedding' : 'chat' }));
    const effective = this.resolve(models, s);
    return {
      reachable: models !== null,
      baseUrl: this.baseUrl,
      detail:
        models === null
          ? `${error}. Install Ollama from ollama.com, then run e.g. "ollama pull qwen2.5:7b" and "ollama pull nomic-embed-text".`
          : !s.enabled
            ? 'Local AI is turned off in your settings.'
            : list.length === 0
              ? 'Ollama is running but no models are installed. Run e.g. "ollama pull qwen2.5:7b".'
              : `${list.length} model(s) installed.`,
      models: list,
      settings: { enabled: s.enabled, chatModel: s.chatModel, embeddingModel: s.embeddingModel },
      effective,
    };
  }

  async updateSettings(userId: string, patch: { enabled?: boolean; chatModel?: string | null; embeddingModel?: string | null }): Promise<AiStatus> {
    const { models } = await this.models(true);
    const names = new Set((models ?? []).map((m) => m.name));
    for (const key of ['chatModel', 'embeddingModel'] as const) {
      const v = patch[key];
      if (v && models !== null && !names.has(v)) throw new BadRequestException(`Model "${v}" is not installed in Ollama`);
    }
    await this.prisma.aiSettings.upsert({ where: { userId }, create: { userId, ...patch }, update: patch });
    await this.audit.record({ userId, action: 'ai.settings_updated', source: 'USER', result: 'SUCCESS', metadata: patch });
    return this.status(userId);
  }

  /** Models to use right now for this user (null when AI is off or unavailable). */
  async context(userId: string): Promise<AiContext> {
    const [{ models }, s] = await Promise.all([this.models(), this.settings(userId)]);
    return this.resolve(models, s);
  }

  private resolve(models: OllamaModel[] | null, s: { enabled: boolean; chatModel: string | null; embeddingModel: string | null }): AiContext {
    if (!s.enabled || !models?.length) return { chatModel: null, embeddingModel: null };
    const names = new Set(models.map((m) => m.name));
    const chats = models.filter((m) => !isEmbeddingModel(m)).map((m) => m.name);
    const embeds = models.filter((m) => isEmbeddingModel(m)).map((m) => m.name);
    const pick = (list: string[], prefs: RegExp[]) => prefs.map((p) => list.find((n) => p.test(n))).find(Boolean) ?? list[0] ?? null;
    return {
      chatModel: s.chatModel && names.has(s.chatModel) ? s.chatModel : pick(chats, CHAT_PREFERENCE),
      embeddingModel: s.embeddingModel && names.has(s.embeddingModel) ? s.embeddingModel : pick(embeds, EMBED_PREFERENCE),
    };
  }

  /**
   * Asks the local model for a JSON answer about untrusted data. Returns null when AI is
   * unavailable or the reply is invalid - callers must handle null.
   */
  async chatJson(userId: string, task: string, data: Record<string, string>, opts: { timeoutMs?: number } = {}): Promise<{ value: unknown; model: string } | null> {
    const ctx = await this.context(userId);
    if (!ctx.chatModel) return null;
    const messages: ChatMessage[] = [
      { role: 'system', content: `You are a careful career assistant.\n${SAFETY_RULES}` },
      { role: 'user', content: `${task}\n\n${Object.entries(data).map(([k, v]) => dataBlock(k, v)).join('\n\n')}` },
    ];
    try {
      const raw = await this.client.chat(ctx.chatModel, messages, { json: true, timeoutMs: opts.timeoutMs ?? 90_000 });
      const value = parseJsonReply(raw);
      return value === null ? null : { value, model: ctx.chatModel };
    } catch (e) {
      if (e instanceof OllamaUnavailableError) {
        this.logger.warn(`AI chat skipped: ${e.message}`);
        this.modelsCache = null;
        return null;
      }
      throw e;
    }
  }

  /** Embeds texts with a content-addressed cache. Returns null when unavailable. */
  async embed(userId: string, texts: string[]): Promise<{ vectors: number[][]; model: string } | null> {
    const ctx = await this.context(userId);
    if (!ctx.embeddingModel || !texts.length) return null;
    const model = ctx.embeddingModel;
    const hashes = texts.map((t) => createHash('sha256').update(t).digest('hex'));
    const cached = await this.prisma.embeddingCache.findMany({ where: { model, contentHash: { in: hashes } } });
    const byHash = new Map(cached.map((c) => [c.contentHash, c.vector as number[]]));
    const missing = texts.map((t, i) => ({ t, h: hashes[i]! })).filter((x) => !byHash.has(x.h));
    if (missing.length) {
      try {
        const vectors = await this.client.embed(model, missing.map((m) => m.t.slice(0, 8000)));
        await this.prisma.embeddingCache.createMany({
          data: missing.map((m, i) => ({ model, contentHash: m.h, vector: vectors[i]! as unknown as Prisma.InputJsonValue })),
          skipDuplicates: true,
        });
        missing.forEach((m, i) => byHash.set(m.h, vectors[i]!));
      } catch (e) {
        if (e instanceof OllamaUnavailableError) {
          this.logger.warn(`Embedding skipped: ${e.message}`);
          this.modelsCache = null;
          return null;
        }
        throw e;
      }
    }
    return { vectors: hashes.map((h) => byHash.get(h)!), model };
  }
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

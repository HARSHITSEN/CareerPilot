/**
 * Minimal Ollama REST client (https://github.com/ollama/ollama/blob/main/docs/api.md).
 * No SDK dependency; every call has a timeout so a missing or busy model can't hang requests.
 */
export class OllamaUnavailableError extends Error {}

export interface OllamaModel {
  name: string;
  size?: number;
  details?: { family?: string; families?: string[] | null };
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export class OllamaClient {
  constructor(
    private readonly baseUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async listModels(timeoutMs = 3000): Promise<OllamaModel[]> {
    const body = await this.request<{ models?: OllamaModel[] }>('GET', '/api/tags', undefined, timeoutMs);
    return body.models ?? [];
  }

  /** Chat completion. With json=true Ollama constrains output to valid JSON. */
  async chat(model: string, messages: ChatMessage[], opts: { json?: boolean; timeoutMs?: number; temperature?: number } = {}): Promise<string> {
    const body = await this.request<{ message?: { content?: string } }>(
      'POST',
      '/api/chat',
      { model, messages, stream: false, ...(opts.json ? { format: 'json' } : {}), options: { temperature: opts.temperature ?? 0.2 } },
      opts.timeoutMs ?? 120_000,
    );
    return body.message?.content ?? '';
  }

  async embed(model: string, input: string[], timeoutMs = 60_000): Promise<number[][]> {
    const body = await this.request<{ embeddings?: number[][] }>('POST', '/api/embed', { model, input }, timeoutMs);
    if (!body.embeddings || body.embeddings.length !== input.length) throw new OllamaUnavailableError('Unexpected embedding response');
    return body.embeddings;
  }

  private async request<T>(method: 'GET' | 'POST', path: string, body: unknown, timeoutMs: number): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(new URL(path, this.baseUrl), {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const timeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
      throw new OllamaUnavailableError(timeout ? `Ollama did not respond within ${Math.round(timeoutMs / 1000)}s` : `Ollama is not reachable at ${this.baseUrl}`);
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new OllamaUnavailableError(`Ollama returned HTTP ${res.status}${text ? `: ${text.slice(0, 200)}` : ''}`);
    }
    return (await res.json()) as T;
  }
}

/** Embedding-only model families/names (they cannot be used for chat). */
export function isEmbeddingModel(m: OllamaModel): boolean {
  const name = m.name.toLowerCase();
  const fams = [m.details?.family, ...(m.details?.families ?? [])].filter(Boolean).map((f) => String(f).toLowerCase());
  return /embed|minilm|bge-|e5-|gte-|nomic-bert/.test(name) || fams.some((f) => /bert|nomic/.test(f));
}

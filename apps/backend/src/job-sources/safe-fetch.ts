import { lookup } from 'node:dns/promises';
import net from 'node:net';

/**
 * Fetch for untrusted, user-supplied URLs (SSRF protection):
 *  - http/https only, default ports only (80/443)
 *  - every hostname (including each redirect hop) must resolve to public IPs only
 *  - max 3 redirects, 10 s timeout, 3 MB body cap, no cookies/credentials sent
 */
export class SafeFetchError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

const MAX_BYTES = 3 * 1024 * 1024;
const UA = 'Mozilla/5.0 (compatible; CareerPilot/0.1; personal job assistant; +local)';

/** Test-only escape hatch so e2e tests can use a local fake server. */
const allowPrivate = () => process.env['NODE_ENV'] === 'test' && process.env['ALLOW_PRIVATE_FETCH'] === 'true';

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith('::ffff:')) return isPrivateIp(v6.slice(7));
  return v6 === '::' || v6 === '::1' || v6.startsWith('fc') || v6.startsWith('fd') || v6.startsWith('fe80') || v6.startsWith('ff');
}

async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new SafeFetchError('Only http and https links are supported.');
  if (url.username || url.password) throw new SafeFetchError('Links with embedded credentials are not allowed.');
  if (url.port && !['80', '443'].includes(url.port) && !allowPrivate()) throw new SafeFetchError('Non-standard ports are not allowed.');
  if (allowPrivate()) return;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (/^(localhost|.*\.local|.*\.internal)$/i.test(host)) throw new SafeFetchError('Local addresses are not allowed.');
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => {
    throw new SafeFetchError('That website could not be found.');
  });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new SafeFetchError('Links to private or local network addresses are not allowed.');
}

export async function safeFetch(rawUrl: string, opts: { accept?: string; timeoutMs?: number } = {}): Promise<{ url: string; status: number; contentType: string; body: string }> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SafeFetchError('That is not a valid link.');
  }
  for (let hop = 0; hop <= 3; hop++) {
    await assertPublic(url);
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: 'manual',
        headers: { 'User-Agent': UA, Accept: opts.accept ?? 'text/html,application/json;q=0.9,*/*;q=0.5', 'Accept-Language': 'en-IN,en;q=0.9' },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
        credentials: 'omit',
      });
    } catch (e) {
      throw new SafeFetchError((e as Error).name === 'TimeoutError' ? 'The website took too long to respond.' : 'Could not connect to that website.');
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location')!, url);
      continue;
    }
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
          await reader.cancel();
          throw new SafeFetchError('The page is too large to import.');
        }
        chunks.push(value);
      }
    }
    return { url: url.toString(), status: res.status, contentType: res.headers.get('content-type') ?? '', body: Buffer.concat(chunks).toString('utf8') };
  }
  throw new SafeFetchError('Too many redirects.');
}

/** JSON helper for official public APIs (same protections). */
export async function safeFetchJson<T>(url: string, timeoutMs = 15_000): Promise<T> {
  const r = await safeFetch(url, { accept: 'application/json', timeoutMs });
  if (r.status === 404) throw new SafeFetchError('Not found - check the company board name.', 404);
  if (r.status === 429) throw new SafeFetchError('Rate limited by the source - try again later.', 429);
  if (r.status >= 400) throw new SafeFetchError(`The source returned HTTP ${r.status}.`, r.status);
  try {
    return JSON.parse(r.body) as T;
  } catch {
    throw new SafeFetchError('The source returned an unexpected response.');
  }
}

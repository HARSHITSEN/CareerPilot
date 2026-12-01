import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import helmet from 'helmet';

/**
 * Strict policy for the web app. Scripts only from this origin (no inline JS anywhere); inline styles are
 * allowed because the component library injects theme styles at runtime. No third-party origins at all.
 */
export const WEB_CSP = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'"],
  imgSrc: ["'self'", 'data:', 'blob:'],
  fontSrc: ["'self'", 'data:'],
  connectSrc: ["'self'"],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
  upgradeInsecureRequests: null,
};

type Req = { method: string; path: string; headers: Record<string, string | string[] | undefined> };
type Res = { setHeader: (k: string, v: string) => void; sendFile: (p: string, opts?: object, cb?: (err?: Error) => void) => void; status: (n: number) => Res; end: () => void };
type Next = (err?: unknown) => void;
type Express = { use: (...h: unknown[]) => void };

/**
 * Production single-port mode: the API also serves the built Angular app, so only one loopback port
 * exists (ideal behind Cloudflare Tunnel). Hashed assets are cached for a year; index.html is never cached.
 */
export function serveWebApp(app: INestApplication, webDir: string): boolean {
  const index = path.join(webDir, 'index.html');
  if (!existsSync(index)) return false;
  const http = app.getHttpAdapter().getInstance() as Express;
  const isApi = (p: string) => p === '/api' || p.startsWith('/api/');

  const webHeaders = helmet({ contentSecurityPolicy: { useDefaults: false, directives: WEB_CSP }, crossOriginEmbedderPolicy: false, referrerPolicy: { policy: 'no-referrer' } });
  http.use((req: Req, res: Res, next: Next) => (isApi(req.path) ? next() : webHeaders(req as never, res as never, next)));

  http.use((req: Req, res: Res, next: Next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || isApi(req.path)) return next();
    let rel: string;
    try {
      rel = decodeURIComponent(req.path).replace(/^\/+/, '');
    } catch {
      return res.status(400).end(); // malformed percent-encoding
    }
    if (rel.includes('\0')) return res.status(400).end();
    const file = path.resolve(webDir, rel);
    // Path traversal guard: only files inside the build folder are served.
    if (rel && file.startsWith(path.resolve(webDir) + path.sep) && existsSync(file) && statSync(file).isFile()) {
      const hashed = /-[A-Z0-9]{8}\.(js|css)$/.test(file) || /\/media\//.test(file.replace(/\\/g, '/'));
      res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
      return res.sendFile(file, { dotfiles: 'deny' }, (err) => err && next(err));
    }
    // Client-side routes (e.g. /jobs/123) fall back to index.html; missing asset files are a real 404.
    if (/\.[a-z0-9]{2,5}$/i.test(rel)) return res.status(404).end();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(index, {}, (err) => err && next(err));
  });
  return true;
}

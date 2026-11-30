// Shared helpers for the Windows/Node operational scripts.
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function loadEnv() {
  const file = path.join(root, '.env');
  const out = {};
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  }
  return { ...out, ...process.env };
}

/** Checks IPv4 and IPv6 loopback: the Angular dev server binds "localhost", which may be ::1 only. */
export async function portOpen(port, host, timeoutMs = 1000) {
  if (host) return probe(port, host, timeoutMs);
  return (await probe(port, '127.0.0.1', timeoutMs)) || (await probe(port, '::1', timeoutMs));
}

function probe(port, host, timeoutMs) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port });
    const done = (v) => {
      s.destroy();
      resolve(v);
    };
    s.setTimeout(timeoutMs, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}

export async function waitForPort(port, label, timeoutMs = 120000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await portOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.error(`Timed out waiting for ${label} on port ${port}`);
  return false;
}

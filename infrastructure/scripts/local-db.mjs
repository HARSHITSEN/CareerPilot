#!/usr/bin/env node
/**
 * Local PostgreSQL runner using the `embedded-postgres` npm package.
 * Real PostgreSQL 17 binaries; data persists in infrastructure/database/data.
 * Alternative: use docker-compose.yml when Docker Desktop is installed.
 *
 *   node infrastructure/scripts/local-db.mjs start   # init (first run), start, ensure databases; stays in foreground
 *   node infrastructure/scripts/local-db.mjs stop    # graceful shutdown via pg_ctl
 *   node infrastructure/scripts/local-db.mjs status
 */
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const dataDir = path.join(root, 'infrastructure', 'database', 'data');

function loadEnv() {
  const file = path.join(root, '.env');
  const out = {};
  if (!existsSync(file)) return out;
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

const env = { ...loadEnv(), ...process.env };
const port = Number(env.LOCAL_DB_PORT ?? 5433);
const user = env.LOCAL_DB_USER ?? 'careerpilot';
const password = env.LOCAL_DB_PASSWORD;
const databases = ['careerpilot', 'careerpilot_test'];

if (!password) {
  console.error('LOCAL_DB_PASSWORD is not set. Copy .env.example to .env first.');
  process.exit(1);
}

function portOpen() {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    socket.once('connect', () => { socket.end(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

async function pgCtlPath() {
  // The platform package exports absolute paths to its binaries.
  const pkg = { win32: '@embedded-postgres/windows-x64', darwin: process.arch === 'arm64' ? '@embedded-postgres/darwin-arm64' : '@embedded-postgres/darwin-x64', linux: '@embedded-postgres/linux-x64' }[process.platform];
  return (await import(pkg)).pg_ctl;
}

async function start() {
  if (await portOpen()) {
    console.log(`Port ${port} already accepting connections - PostgreSQL appears to be running.`);
    return;
  }
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user,
    password,
    port,
    persistent: true,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
    onError: (e) => console.error('[postgres]', String(e).trim()),
  });

  if (!existsSync(path.join(dataDir, 'PG_VERSION'))) {
    console.log('Initialising new PostgreSQL cluster in', dataDir);
    await pg.initialise();
  }
  await pg.start();
  for (const db of databases) {
    try {
      await pg.createDatabase(db);
      console.log(`Created database "${db}"`);
    } catch (e) {
      if (!String(e?.message ?? e).includes('already exists')) throw e;
    }
  }
  console.log(`PostgreSQL ready on 127.0.0.1:${port} (databases: ${databases.join(', ')}). Ctrl+C to stop.`);

  let stopping = false;
  const shutdown = async () => {
    if (stopping) return;
    stopping = true;
    console.log('Stopping PostgreSQL...');
    await pg.stop().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('SIGBREAK', shutdown);
  setInterval(() => {}, 1 << 30); // keep process alive
}

async function stop() {
  if (!existsSync(path.join(dataDir, 'postmaster.pid'))) {
    console.log('PostgreSQL is not running (no postmaster.pid).');
    return;
  }
  const r = spawnSync(await pgCtlPath(), ['stop', '-D', dataDir, '-m', 'fast', '-w'], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}

async function status() {
  const up = await portOpen();
  console.log(up ? `PostgreSQL: UP on 127.0.0.1:${port}` : `PostgreSQL: DOWN (port ${port})`);
  process.exit(up ? 0 : 1);
}

const cmd = process.argv[2];
if (cmd === 'start') await start();
else if (cmd === 'stop') await stop();
else if (cmd === 'status') await status();
else if (cmd === 'wait') {
  const until = Date.now() + 120000;
  while (Date.now() < until && !(await portOpen())) await new Promise((r) => setTimeout(r, 1000));
  const up = await portOpen();
  console.log(up ? 'PostgreSQL is ready.' : 'Timed out waiting for PostgreSQL.');
  process.exit(up ? 0 : 1);
}
else {
  console.log('Usage: local-db.mjs <start|stop|status|wait>');
  process.exit(1);
}

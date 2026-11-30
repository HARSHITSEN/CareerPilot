#!/usr/bin/env node
/**
 * Database + uploaded-file backup.
 *  - If `pg_dump` is on PATH (native PostgreSQL / Docker), writes a logical dump (.dump, custom format).
 *  - Otherwise (embedded PostgreSQL), takes an ONLINE physical backup using PostgreSQL's
 *    documented low-level API (pg_backup_start / pg_backup_stop), which is consistent while
 *    the database keeps running.
 * Backups go to infrastructure/database/backups/<timestamp>/. Restore steps are in docs/operations.md.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';
import { loadEnv, portOpen, root } from './_env.mjs';

const env = loadEnv();
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = path.join(root, 'infrastructure', 'database', 'backups', stamp);
const dataDir = path.join(root, 'infrastructure', 'database', 'data');
const dbUrl = env.DATABASE_URL;

if (!dbUrl) {
  console.error('DATABASE_URL not set');
  process.exit(1);
}
if (!(await portOpen(Number(new URL(dbUrl).port || 5432), new URL(dbUrl).hostname))) {
  console.error('PostgreSQL is not running. Start it first (start-project.bat or npm run db:start).');
  process.exit(1);
}
mkdirSync(outDir, { recursive: true });

const hasPgDump = spawnSync('pg_dump', ['--version'], { encoding: 'utf8', shell: process.platform === 'win32' }).status === 0;
if (hasPgDump) {
  const file = path.join(outDir, 'careerpilot.dump');
  const r = spawnSync('pg_dump', ['--format=custom', `--file=${file}`, dbUrl.replace(/\?schema=.*$/, '')], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) process.exit(r.status ?? 1);
  console.log(`Logical backup written to ${file}`);
} else {
  if (!existsSync(path.join(dataDir, 'PG_VERSION'))) {
    console.error('pg_dump not found and embedded data directory missing - cannot back up.');
    process.exit(1);
  }
  const require = createRequire(path.join(root, 'package.json'));
  const pg = require('pg');
  const client = new pg.Client({ connectionString: dbUrl.replace(/\?schema=.*$/, '') });
  await client.connect();
  try {
    // Non-exclusive backup: must stay on this connection until pg_backup_stop.
    await client.query("SELECT pg_backup_start($1, true)", [`careerpilot-${stamp}`]);
    const target = path.join(outDir, 'data');
    cpSync(dataDir, target, {
      recursive: true,
      filter: (src) => !/[\\/](postmaster\.pid|postmaster\.opts)$/.test(src) && !/[\\/]pg_wal[\\/]/.test(src),
    });
    const { rows } = await client.query('SELECT labelfile, spcmapfile FROM pg_backup_stop(true)');
    // Copy WAL generated during the backup, then write the backup label.
    mkdirSync(path.join(target, 'pg_wal'), { recursive: true });
    for (const f of readdirSync(path.join(dataDir, 'pg_wal'))) {
      if (/^[0-9A-F]{24}$/.test(f)) cpSync(path.join(dataDir, 'pg_wal', f), path.join(target, 'pg_wal', f));
    }
    writeFileSync(path.join(target, 'backup_label'), rows[0].labelfile);
    if (rows[0].spcmapfile) writeFileSync(path.join(target, 'tablespace_map'), rows[0].spcmapfile);
    console.log(`Online physical backup written to ${target}`);
  } finally {
    await client.end();
  }
}

const storage = path.resolve(root, env.STORAGE_DIR ?? './storage');
if (existsSync(storage)) {
  cpSync(storage, path.join(outDir, 'storage'), { recursive: true });
  console.log('Uploaded files copied.');
}
console.log(`Backup complete: ${outDir}`);

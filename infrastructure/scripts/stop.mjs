#!/usr/bin/env node
/**
 * Stops CareerPilot: frontend (4200) and API (3000) process trees, then PostgreSQL gracefully.
 * Only processes LISTENING on those ports are stopped.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { loadEnv, root } from './_env.mjs';

const env = loadEnv();
const ports = [
  [4200, 'Frontend'],
  [Number(env.PORT ?? 3000), 'API'],
];

function listeningPids(port) {
  if (process.platform !== 'win32') {
    const r = spawnSync('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN'], { encoding: 'utf8' });
    return [...new Set((r.stdout ?? '').split(/\s+/).filter(Boolean))];
  }
  const out = execFileSync('netstat', ['-ano'], { encoding: 'utf8' });
  const pids = new Set();
  for (const line of out.split(/\r?\n/)) {
    const cols = line.trim().split(/\s+/);
    // IPv4 (127.0.0.1:4200) and IPv6 ([::1]:4200) listeners
    if (cols.length >= 5 && cols[0] === 'TCP' && cols[3] === 'LISTENING' && cols[1].endsWith(`:${port}`) && cols[4] !== '0') pids.add(cols[4]);
  }
  return [...pids];
}

for (const [port, label] of ports) {
  const pids = listeningPids(port);
  if (!pids.length) {
    console.log(`${label}: not running`);
    continue;
  }
  for (const pid of pids) {
    const r = process.platform === 'win32' ? spawnSync('taskkill', ['/PID', pid, '/T', '/F'], { encoding: 'utf8' }) : spawnSync('kill', [pid]);
    console.log(`${label}: stopped PID ${pid}${r.status === 0 ? '' : ' (taskkill reported an error)'}`);
  }
}

// Graceful PostgreSQL shutdown (flushes WAL) - never kill the database process.
const r = spawnSync(process.execPath, [path.join(root, 'infrastructure', 'scripts', 'local-db.mjs'), 'stop'], { stdio: 'inherit' });
process.exit(r.status ?? 0);

#!/usr/bin/env node
/**
 * E2E runner: points the app at TEST_DATABASE_URL (never the main DB),
 * applies migrations, then runs Jest. Tables are truncated by the tests themselves.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.resolve(backendDir, '../../.env');
const fileEnv = {};
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) fileEnv[m[1]] = m[2];
  }
}
const merged = { ...fileEnv, ...process.env };
const testUrl = merged.TEST_DATABASE_URL;
if (!testUrl) {
  console.error('TEST_DATABASE_URL is not set');
  process.exit(1);
}
if (testUrl === merged.DATABASE_URL) {
  console.error('Refusing to run: TEST_DATABASE_URL must differ from DATABASE_URL');
  process.exit(1);
}

const env = {
  ...merged,
  NODE_ENV: 'test',
  DATABASE_URL: testUrl,
  REGISTRATION_MODE: 'open',
  DISABLE_RATE_LIMIT: 'true',
  // Uploaded test files go to a throwaway folder, never the real storage directory.
  STORAGE_DIR: path.join(os.tmpdir(), 'careerpilot-e2e-storage'),
  REDIS_URL: merged.REDIS_URL ?? 'redis://127.0.0.1:6379',
};

const run = (cmd, args) => spawnSync(cmd, args, { cwd: backendDir, env, stdio: 'inherit', shell: process.platform === 'win32' });

let r = run('npx', ['prisma', 'migrate', 'deploy']);
if (r.status !== 0) process.exit(r.status ?? 1);
r = run('npx', ['jest', '--config', 'jest-e2e.config.js', '--runInBand', ...process.argv.slice(2)]);
process.exit(r.status ?? 1);

#!/usr/bin/env node
/**
 * Isolated browser E2E run - never touches your real data or running app.
 *   - wipes and migrates the careerpilot_test database
 *   - compiles the API to apps/backend/dist-e2e and runs it on :3100
 *   - serves the web app on :4300 (proxying to :3100)
 *   - runs Playwright, then stops both servers
 * Requires PostgreSQL to be running (start-project.bat or npm run db:start).
 *
 *   npm run test:browser            # all browser tests
 *   npm run test:browser -- -g onboarding
 *   npm run test:browser -- --prod  # production build served by the API on one port (strict CSP)
 */
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { loadEnv, portOpen, root, waitForPort } from './_env.mjs';

const env = loadEnv();
const prod = process.argv.includes('--prod');
const playwrightArgs = process.argv.slice(2).filter((a) => a !== '--prod');
const testDb = env.TEST_DATABASE_URL;
if (!testDb || testDb === env.DATABASE_URL) {
  console.error('TEST_DATABASE_URL must be set and differ from DATABASE_URL');
  process.exit(1);
}
for (const p of [3100, 4300]) {
  if (await portOpen(p)) {
    console.error(`Port ${p} is already in use - stop the previous test run first.`);
    process.exit(1);
  }
}

const backend = path.join(root, 'apps', 'backend');
const frontend = path.join(root, 'apps', 'frontend');
const isWin = process.platform === 'win32';
const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { stdio: 'inherit', shell: isWin, ...opts });
const apiEnv = {
  ...env,
  NODE_ENV: 'test',
  PORT: '3100',
  DATABASE_URL: testDb,
  APP_ORIGIN: 'http://localhost:4300',
  REGISTRATION_MODE: 'single-user',
  DISABLE_RATE_LIMIT: 'true',
  STORAGE_DIR: path.join(os.tmpdir(), 'careerpilot-browser-e2e-storage'),
};

console.log('> Resetting test database');
const require = createRequire(path.join(backend, 'package.json'));
const pg = require('pg');
const client = new pg.Client({ connectionString: testDb.replace(/\?.*$/, '') });
await client.connect();
await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
await client.end();
if (run('npx', ['prisma', 'migrate', 'deploy'], { cwd: backend, env: apiEnv, stdio: 'ignore' }).status !== 0) process.exit(1);

console.log('> Compiling API (separate output folder)');
if (run('npx', ['tsc', '-p', 'tsconfig.build.json', '--outDir', 'dist-e2e'], { cwd: backend }).status !== 0) process.exit(1);

const children = [];
const stopAll = () => {
  for (const c of children) {
    if (c.exitCode !== null) continue;
    if (isWin) spawnSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
    else c.kill('SIGTERM');
  }
};
process.on('exit', stopAll);
process.on('SIGINT', () => process.exit(130));

// Build the web app once and serve the static files: far lighter than a second `ng serve`
// (which also deadlocks when it shares .angular/cache with the user's running dev server).
console.log('> Building web app (separate output folder, no shared cache)');
const webOut = path.join(os.tmpdir(), 'careerpilot-e2e-web');
if (
  run('npx', ['ng', 'build', '--configuration', prod ? 'production' : 'development', '--output-path', webOut], {
    cwd: frontend,
    env: { ...process.env, NG_CLI_ANALYTICS: 'false', NG_PERSISTENT_BUILD_CACHE: '0' },
    stdio: ['ignore', 'ignore', 'inherit'],
  }).status !== 0
)
  process.exit(1);

if (prod) {
  // Single-port production mode: the compiled API serves the production web build itself.
  console.log('> Starting API + web app (production single-port mode) on :4300');
  children.push(spawn(process.execPath, ['dist-e2e/main.js'], { cwd: backend, env: { ...apiEnv, PORT: '4300', SERVE_WEB_DIR: path.join(webOut, 'browser') }, stdio: ['ignore', 'ignore', 'inherit'] }));
  if (!(await waitForPort(4300, 'API + web app', 120_000))) process.exit(1);
} else {
  console.log('> Starting API on :3100 and web app on :4300');
  children.push(spawn(process.execPath, ['dist-e2e/main.js'], { cwd: backend, env: apiEnv, stdio: ['ignore', 'ignore', 'inherit'] }));
  children.push(spawn(process.execPath, [path.join(root, 'infrastructure', 'scripts', 'static-proxy.mjs'), path.join(webOut, 'browser'), '4300', '3100'], { stdio: 'ignore' }));
  if (!(await waitForPort(3100, 'API', 120_000)) || !(await waitForPort(4300, 'web app', 30_000))) process.exit(1);
}

console.log('> Running Playwright');
// shell:true on Windows joins args with spaces - quote any that contain spaces or shell metacharacters.
const quote = (a) => (isWin && /[\s|&<>^"]/.test(a) ?`"${a.replace(/"/g, '\\"')}"` : a);
const result = run('npx', ['playwright', 'test', ...playwrightArgs.map(quote)], {
  cwd: frontend,
  env: { ...process.env, E2E_BASE_URL: 'http://localhost:4300', E2E_ISOLATED: '1', ...(prod ? { E2E_PROD: '1' } : {}), E2E_EMAIL: 'first.run@example.com', E2E_PASSWORD: 'FirstRun12345' },
});
process.exit(result.status ?? 1);

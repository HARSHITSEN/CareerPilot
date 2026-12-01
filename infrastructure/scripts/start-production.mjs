#!/usr/bin/env node
/**
 * Production single-port mode: builds everything, applies migrations and runs the compiled API, which
 * also serves the web app. One loopback port (default 8080) - put Cloudflare Tunnel in front of it.
 *
 *   node infrastructure/scripts/start-production.mjs            build + run
 *   node infrastructure/scripts/start-production.mjs --no-build run the existing build
 *
 * Environment (from .env or the shell):
 *   PROD_PORT   port to listen on (default 8080, so it never clashes with the dev stack on 3000/4200)
 *   PUBLIC_URL  the URL people open, e.g. https://careerpilot.example.com (Cloudflare Tunnel).
 *               Defaults to http://localhost:<PROD_PORT>. An https URL turns on Secure cookies.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { loadEnv, root } from './_env.mjs';

const env = loadEnv();
const port = env.PROD_PORT || '8080';
const publicUrl = (env.PUBLIC_URL || `http://localhost:${port}`).replace(/\/$/, '');
const isWin = process.platform === 'win32';
const run = (cmd, args) => spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: isWin, env: { ...env, NODE_ENV: 'production' } });
const step = (label, cmd, args) => {
  console.log(`> ${label}`);
  const r = run(cmd, args);
  if (r.status !== 0) {
    console.error(`[x] ${label} failed`);
    process.exit(r.status ?? 1);
  }
};

if (!process.argv.includes('--no-build')) {
  step('Building shared types', 'npm', ['run', 'build', '-w', '@careerpilot/shared-types']);
  step('Generating database client', 'npm', ['run', 'prisma:generate', '-w', '@careerpilot/backend']);
  step('Building API', 'npm', ['run', 'build', '-w', '@careerpilot/backend']);
  step('Building web app (production)', 'npm', ['run', 'build', '-w', '@careerpilot/frontend']);
}
const webDir = path.join(root, 'apps', 'frontend', 'dist', 'frontend', 'browser');
const main = path.join(root, 'apps', 'backend', 'dist', 'main.js');
if (!existsSync(main) || !existsSync(path.join(webDir, 'index.html'))) {
  console.error('[x] Build output missing - run without --no-build first.');
  process.exit(1);
}
step('Applying database migrations', 'npm', ['run', 'prisma:migrate', '-w', '@careerpilot/backend']);

console.log(`> Starting CareerPilot on http://127.0.0.1:${port} (public URL: ${publicUrl})`);
const child = spawn(process.execPath, [main], {
  cwd: path.join(root, 'apps', 'backend'),
  stdio: 'inherit',
  env: { ...env, NODE_ENV: 'production', PORT: port, APP_ORIGIN: publicUrl, COOKIE_SECURE: publicUrl.startsWith('https://') ? 'true' : 'false', SERVE_WEB_DIR: webDir },
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code ?? 0));

#!/usr/bin/env node
// Prints the status of every local service. Exit code 1 if a required service is down.
import { loadEnv, portOpen } from './_env.mjs';

const env = loadEnv();
const apiPort = Number(env.PORT ?? 3000);
const rows = [];
let requiredDown = false;

const dbUp = await portOpen(Number(env.LOCAL_DB_PORT ?? 5433));
rows.push(['PostgreSQL', dbUp ? 'UP' : 'DOWN', 'required']);

// Production mode serves the API and the web app on one port (PROD_PORT); development uses PORT + 4200.
const prodPort = Number(env.PROD_PORT ?? 8080);
async function health(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(8000) });
    return { ok: res.ok, body: await res.json() };
  } catch {
    return null;
  }
}
let mode = 'development';
let result = await health(apiPort);
if (!result && (await portOpen(prodPort))) {
  result = await health(prodPort);
  if (result) mode = 'production';
}
const api = result?.body ?? null;
rows.push(['API', result ? (result.ok ? 'UP' : 'DEGRADED') : 'DOWN', `required (${mode}${mode === 'production' ? `, port ${prodPort}` : ''})`]);
if (mode === 'production') {
  rows.push(['Web app', 'UP', `required (served by the API on http://localhost:${prodPort})`]);
} else {
  rows.push(['Frontend', (await portOpen(4200)) ? 'UP' : 'DOWN', 'required (dev server)']);
}
for (const s of api?.services ?? []) {
  if (s.name === 'PostgreSQL') continue;
  rows.push([s.name, s.state.toUpperCase(), s.detail]);
}

for (const [name, state, note] of rows) {
  if (note.startsWith('required') && state !== 'UP') requiredDown = true;
  console.log(`${name.padEnd(12)} ${state.padEnd(14)} ${note}`);
}
process.exit(requiredDown ? 1 : 0);

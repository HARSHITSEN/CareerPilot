#!/usr/bin/env node
// Prints the status of every local service. Exit code 1 if a required service is down.
import { loadEnv, portOpen } from './_env.mjs';

const env = loadEnv();
const apiPort = Number(env.PORT ?? 3000);
const rows = [];
let requiredDown = false;

const dbUp = await portOpen(Number(env.LOCAL_DB_PORT ?? 5433));
rows.push(['PostgreSQL', dbUp ? 'UP' : 'DOWN', 'required']);

let api = null;
try {
  const res = await fetch(`http://127.0.0.1:${apiPort}/api/health`, { signal: AbortSignal.timeout(8000) });
  api = await res.json();
  rows.push(['API', res.ok ? 'UP' : 'DEGRADED', 'required']);
} catch {
  rows.push(['API', 'DOWN', 'required']);
}
rows.push(['Frontend', (await portOpen(4200)) ? 'UP' : 'DOWN', 'required (dev server)']);
for (const s of api?.services ?? []) {
  if (s.name === 'PostgreSQL') continue;
  rows.push([s.name, s.state.toUpperCase(), s.detail]);
}

for (const [name, state, note] of rows) {
  if (note.startsWith('required') && state !== 'UP') requiredDown = true;
  console.log(`${name.padEnd(12)} ${state.padEnd(14)} ${note}`);
}
process.exit(requiredDown ? 1 : 0);

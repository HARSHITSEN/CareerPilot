#!/usr/bin/env node
// Usage: node wait-for-port.mjs <port> <label> [timeoutSeconds]
import { waitForPort } from './_env.mjs';

const [port, label = 'service', timeout = '120'] = process.argv.slice(2);
const ok = await waitForPort(Number(port), label, Number(timeout) * 1000);
if (ok) console.log(`${label} is accepting connections on port ${port}.`);
process.exit(ok ? 0 : 1);

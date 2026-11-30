#!/usr/bin/env node
// Creates .env from .env.example with freshly generated secrets. Never overwrites an existing .env.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { root } from './_env.mjs';

const target = path.join(root, '.env');
if (existsSync(target)) {
  console.log('.env already exists - leaving it unchanged.');
  process.exit(0);
}
const example = readFileSync(path.join(root, '.env.example'), 'utf8');
const dbPassword = randomBytes(18).toString('base64url');
const out = example
  .replace(/change-me-local-db-password/g, dbPassword)
  .replace('replace-with-a-long-random-secret-at-least-32-chars', randomBytes(48).toString('base64url'))
  .replace('replace-with-32-byte-base64-key', randomBytes(32).toString('base64'));
writeFileSync(target, out, { encoding: 'utf8', flag: 'wx' });
console.log('Created .env with newly generated secrets.');

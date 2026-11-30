#!/usr/bin/env node
/**
 * Clears the Angular/Vite dev cache when dependencies changed since it was built.
 * A stale pre-bundled cache can load two copies of @angular/core, which shows up as a
 * blank page with "Cannot read properties of null (reading 'firstCreatePass')".
 */
import { existsSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { root } from './_env.mjs';

const cache = path.join(root, 'apps', 'frontend', '.angular', 'cache');
const lock = path.join(root, 'node_modules', '.package-lock.json');
if (existsSync(cache) && existsSync(lock) && statSync(lock).mtimeMs > statSync(cache).mtimeMs) {
  rmSync(cache, { recursive: true, force: true });
  console.log('  [..] Dependencies changed - cleared the web app build cache (first load will be slower).');
}

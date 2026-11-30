#!/usr/bin/env node
/**
 * Tiny static server for a built Angular app with an /api proxy - used by the browser
 * tests instead of a second (memory-hungry) `ng serve`.
 *   node static-proxy.mjs <dir> <port> <apiPort>
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [, , dirArg, portArg, apiPortArg] = process.argv;
const root = path.resolve(dirArg);
const port = Number(portArg);
const apiPort = Number(apiPortArg);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.json': 'application/json', '.map': 'application/json' };

http
  .createServer((req, res) => {
    if (req.url.startsWith('/api')) {
      const proxied = http.request({ host: '127.0.0.1', port: apiPort, path: req.url, method: req.method, headers: req.headers }, (r) => {
        res.writeHead(r.statusCode ?? 502, r.headers);
        r.pipe(res);
      });
      proxied.on('error', () => {
        res.writeHead(502);
        res.end('API unavailable');
      });
      req.pipe(proxied);
      return;
    }
    const urlPath = decodeURIComponent(req.url.split('?')[0]);
    let file = path.join(root, urlPath);
    if (!file.startsWith(root) || !existsSync(file) || statSync(file).isDirectory()) file = path.join(root, 'index.html'); // SPA fallback
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  })
  .listen(port, '127.0.0.1', () => console.log(`static app on http://localhost:${port} -> api :${apiPort}`));

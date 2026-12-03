import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/bootstrap';
import { serveWebApp } from '../src/common/serve-web';
import { PrismaService } from '../src/prisma/prisma.service';
import { Client, resetDatabase } from './helpers';

/** Phase 10: production single-port serving (built SPA + API on one port) and health reporting. */
describe('Phase 10: production serving & reliability (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let webDir: string;

  beforeAll(async () => {
    webDir = mkdtempSync(path.join(os.tmpdir(), 'cp-web-'));
    writeFileSync(path.join(webDir, 'index.html'), '<!doctype html><html><head><script src="main-ABCDEFGH.js" type="module"></script></head><body><app-root></app-root></body></html>');
    writeFileSync(path.join(webDir, 'main-ABCDEFGH.js'), 'console.log("app")');
    writeFileSync(path.join(webDir, 'theme-init.js'), '/* theme */');
    mkdirSync(path.join(webDir, 'media'));
    writeFileSync(path.join(webDir, 'media', 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    writeFileSync(path.join(os.tmpdir(), 'cp-secret.txt'), 'outside the web folder');

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    expect(serveWebApp(app, webDir)).toBe(true);
    await app.init();
    prisma = app.get(PrismaService);
    await resetDatabase(prisma);
  });
  afterAll(async () => {
    await app.close();
    rmSync(webDir, { recursive: true, force: true });
  });

  it('refuses a folder without index.html', () => {
    const empty = mkdtempSync(path.join(os.tmpdir(), 'cp-empty-'));
    expect(serveWebApp(app, empty)).toBe(false);
    rmSync(empty, { recursive: true, force: true });
  });

  it('serves index.html for client routes with a strict CSP and no caching', async () => {
    for (const p of ['/', '/dashboard', '/jobs/abc123', '/settings']) {
      const res = await request(app.getHttpServer()).get(p).expect(200);
      expect(res.text).toContain('<app-root>');
      expect(res.headers['cache-control']).toBe('no-cache');
      const csp = res.headers['content-security-policy'];
      expect(csp).toContain("script-src 'self'");
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).not.toContain('unsafe-eval');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    }
  });

  it('caches hashed assets for a year, other files never', async () => {
    const js = await request(app.getHttpServer()).get('/main-ABCDEFGH.js').expect(200);
    expect(js.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect((await request(app.getHttpServer()).get('/media/logo.svg').expect(200)).headers['cache-control']).toContain('immutable');
    expect((await request(app.getHttpServer()).get('/theme-init.js').expect(200)).headers['cache-control']).toBe('no-cache');
  });

  it('missing assets are 404, traversal and malformed paths never escape the folder', async () => {
    const srv = app.getHttpServer();
    await request(srv).get('/missing-file-123.js').expect(404);
    for (const p of ['/..%2fcp-secret.txt', '/%2e%2e/cp-secret.txt', '/..%5ccp-secret.txt', '/%E0%A4%A', '/a%00b']) {
      const res = await request(srv).get(p);
      expect(res.text ?? '').not.toContain('outside the web folder');
      expect(res.status).not.toBe(500);
    }
    expect((await request(srv).get('/%E0%A4%A')).status).toBe(400);
  });

  it('API routes keep working (and keep their own JSON 404s) next to the web app', async () => {
    const srv = app.getHttpServer();
    await request(srv).get('/api/health/live').expect(200);
    const missing = await request(srv).get('/api/does-not-exist').expect(404);
    expect(missing.body).toHaveProperty('requestId');
    expect(missing.text).not.toContain('<app-root>');
    // state-changing requests are still CSRF-protected
    await request(srv).post('/api/auth/login').send({ email: 'a@example.com', password: 'x' }).expect(403);
    // non-GET requests to web paths are not served the SPA
    expect((await request(srv).post('/dashboard')).text ?? '').not.toContain('<app-root>');
  });

  it('a shorter search interval pulls the next scheduled run in, a longer one never pushes it out', async () => {
    const c = await new Client(app).init();
    await c.signup('sched@example.com');
    const user = await prisma.user.findFirstOrThrow({ where: { email: 'sched@example.com' } });
    const far = new Date(Date.now() + 12 * 3600_000);
    await prisma.automationConfig.update({ where: { userId: user.id }, data: { searchFrequencyHours: 12, nextScheduledRunAt: far } });
    expect((await c.send('put', '/api/automation/settings', { searchFrequencyHours: 4 })).status).toBe(200);
    const next = (await prisma.automationConfig.findUniqueOrThrow({ where: { userId: user.id } })).nextScheduledRunAt!.getTime();
    expect(Math.abs(next - (Date.now() + 4 * 3600_000))).toBeLessThan(60_000);
    expect((await c.send('put', '/api/automation/settings', { searchFrequencyHours: 24 })).status).toBe(200);
    expect((await prisma.automationConfig.findUniqueOrThrow({ where: { userId: user.id } })).nextScheduledRunAt!.getTime()).toBe(next);
  });

  it('health reports the PostgreSQL task queue; Redis and Ollama are optional', async () => {
    const c = await new Client(app).init();
    await c.signup('ops@example.com');
    const user = await prisma.user.findFirstOrThrow({ where: { email: 'ops@example.com' } });
    const old = new Date(Date.now() - 2 * 3600_000);
    await prisma.automationTask.createMany({
      data: [
        { userId: user.id, type: 'PIPELINE_RUN', idempotencyKey: 'h1', status: 'PENDING' },
        { userId: user.id, type: 'PIPELINE_RUN', idempotencyKey: 'h2', status: 'RUNNING', startedAt: old },
        { userId: user.id, type: 'PIPELINE_RUN', idempotencyKey: 'h3', status: 'FAILED', finishedAt: new Date() },
      ],
    });
    const res = await request(app.getHttpServer()).get('/api/health');
    const names = res.body.services.map((s: { name: string }) => s.name);
    expect(names).toEqual(['PostgreSQL', 'Task queue', 'Redis', 'Ollama']);
    const queue = res.body.services[1];
    expect(queue.state).toBe('up');
    expect(queue.detail).toContain('1 waiting');
    expect(queue.detail).toContain('1 running');
    expect(queue.detail).toContain('1 failed in 24 h');
    expect(queue.detail).toContain('1 stalled');
    for (const s of res.body.services.slice(2)) {
      if (s.state !== 'up') expect(s.detail).toMatch(/optional/i);
    }
    expect(JSON.stringify(res.body)).not.toMatch(/needed from Phase/);
  });
});

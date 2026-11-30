import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { Client, createTestApp, resetDatabase } from './helpers';

describe('Data isolation, automation, analytics and privacy (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let alice: Client;
  let bob: Client;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    alice = await new Client(app).init();
    await alice.signup('alice@example.com', 'CorrectHorse42', 'Alice');
    bob = await new Client(app).init();
    await bob.signup('bob@example.com', 'CorrectHorse42', 'Bob');
  });
  afterAll(async () => app.close());

  it('users only see their own notifications and cannot mark others as read', async () => {
    const a = await alice.get('/api/notifications').expect(200);
    const b = await bob.get('/api/notifications').expect(200);
    expect(a.body.items).toHaveLength(1);
    expect(b.body.items).toHaveLength(1);
    expect(a.body.items[0].id).not.toBe(b.body.items[0].id);

    const res = await bob.send('post', `/api/notifications/${a.body.items[0].id}/read`);
    expect(res.status).toBe(404);
    const after = await alice.get('/api/notifications?unreadOnly=true').expect(200);
    expect(after.body.unread).toBe(1);
  });

  it('users cannot revoke each other\'s sessions', async () => {
    const aSessions = await alice.get('/api/auth/sessions').expect(200);
    expect(aSessions.body).toHaveLength(1);
    expect(aSessions.body[0].current).toBe(true);
    expect((await bob.send('delete', `/api/auth/sessions/${aSessions.body[0].id}`)).status).toBe(400);
    await alice.get('/api/auth/me').expect(200);
  });

  it('audit logs are scoped per user', async () => {
    const a = await alice.get('/api/audit-logs').expect(200);
    const bobId = (await prisma.user.findUniqueOrThrow({ where: { email: 'bob@example.com' } })).id;
    const aliceIds = new Set((await prisma.auditLog.findMany({ where: { userId: { not: bobId } } })).map((x) => x.id));
    for (const item of a.body.items) expect(aliceIds.has(item.id)).toBe(true);
    expect(a.body.items.some((i: { action: string }) => i.action === 'auth.signup')).toBe(true);
  });

  it('profile updates validate input and stay isolated', async () => {
    expect((await alice.send('patch', '/api/users/me/profile', { targetDesignation: 'Senior Angular Developer', noticePeriodDays: 30 })).status).toBe(200);
    expect((await alice.send('patch', '/api/users/me/profile', { timezone: 'Mars/Olympus' })).status).toBe(400);
    expect((await alice.send('patch', '/api/users/me/profile', { noticePeriodDays: -5 })).status).toBe(400);
    const b = await bob.get('/api/users/me/profile').expect(200);
    expect(b.body.targetDesignation).toBeNull();
  });

  it('automation start is blocked with explicit reasons when prerequisites are missing', async () => {
    const res = await alice.send('post', '/api/automation/start');
    expect(res.status).toBe(409);
    expect(res.body.message.some((m: string) => m.startsWith('Master resume parsed'))).toBe(true);
    const status = await alice.get('/api/automation/status').expect(200);
    expect(status.body.state).toBe('IDLE');
    expect(status.body.canStart).toBe(false);
  });

  it('emergency stop halts automation, is isolated, and requires explicit confirmation to clear', async () => {
    const stop = await alice.send('post', '/api/automation/emergency-stop');
    expect(stop.status).toBe(200);
    expect(stop.body.state).toBe('EMERGENCY_STOPPED');
    expect((await bob.get('/api/automation/status')).body.state).toBe('IDLE');

    expect((await alice.send('post', '/api/automation/start')).status).toBe(409);
    expect((await alice.send('post', '/api/automation/emergency-stop/clear', {})).status).toBe(400);
    const cleared = await alice.send('post', '/api/automation/emergency-stop/clear', { confirmation: 'CONFIRM' });
    expect(cleared.status).toBe(200);
    expect(cleared.body.state).toBe('STOPPED');
  });

  it('automation settings are validated and persisted', async () => {
    const ok = await alice.send('put', '/api/automation/settings', { dailyApplicationLimit: 5, weeklyApplicationLimit: 20, minMatchScore: 80, preferredPlatforms: ['naukri'] });
    expect(ok.status).toBe(200);
    expect(ok.body.settings.minMatchScore).toBe(80);
    expect((await alice.send('put', '/api/automation/settings', { dailyApplicationLimit: 30, weeklyApplicationLimit: 10 })).status).toBe(400);
    expect((await alice.send('put', '/api/automation/settings', { preferredPlatforms: ['myspace'] })).status).toBe(400);
    expect((await alice.send('put', '/api/automation/settings', { dailyApplicationLimit: 999 })).status).toBe(400);
  });

  it('dashboard reports real zeros for a new user and ignores demo rows', async () => {
    const empty = await alice.get('/api/analytics/dashboard').expect(200);
    expect(empty.body.hasAnyData).toBe(false);
    expect(empty.body.applicationsPerWeek).toHaveLength(8);

    const aliceId = (await prisma.user.findUniqueOrThrow({ where: { email: 'alice@example.com' } })).id;
    const source = await prisma.jobSource.create({ data: { key: 'test-src', name: 'Test', accessMethod: 'MANUAL_IMPORT' } });
    await prisma.job.create({ data: { userId: aliceId, sourceId: source.id, url: 'https://x.test/1', title: 'Demo', companyName: 'Demo Co', dedupeHash: 'd1', isDemo: true } });
    await prisma.job.create({ data: { userId: aliceId, sourceId: source.id, url: 'https://x.test/2', title: 'Real', companyName: 'Real Co', dedupeHash: 'r1' } });

    const after = await alice.get('/api/analytics/dashboard').expect(200);
    expect(after.body.metrics.jobsDiscovered).toBe(1);
    expect((await bob.get('/api/analytics/dashboard')).body.metrics.jobsDiscovered).toBe(0);
  });

  it('integrations report honest statuses', async () => {
    const res = await alice.get('/api/integrations').expect(200);
    const linkedin = res.body.find((i: { key: string }) => i.key === 'linkedin');
    expect(linkedin.status).toBe('MANUAL_WORKFLOW');
    expect(res.body.every((i: { status: string; key: string }) => i.status !== 'CONNECTED' || ['ollama', 'redis'].includes(i.key))).toBe(true);
  });

  it('exports own data without secrets, and deletes the account after password confirmation', async () => {
    const exp = await alice.get('/api/users/me/export').expect(200);
    const text = JSON.stringify(exp.body);
    expect(text).toContain('alice@example.com');
    expect(text).not.toContain('passwordHash');
    expect(text).not.toContain('refreshTokenHash');
    expect(text).not.toContain('bob@example.com');

    expect((await alice.send('post', '/api/users/me/delete', { password: 'wrong', confirmation: 'DELETE' })).status).toBe(400);
    expect((await alice.send('post', '/api/users/me/delete', { password: 'CorrectHorse42', confirmation: 'DELETE' })).status).toBe(204);
    expect(await prisma.user.count({ where: { email: 'alice@example.com' } })).toBe(0);
    expect(await prisma.notification.count({ where: { user: { email: 'alice@example.com' } } })).toBe(0);
    await alice.get('/api/auth/me').expect(401);
    await bob.get('/api/auth/me').expect(200);
  });
});

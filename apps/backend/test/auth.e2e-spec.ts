import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { Client, createTestApp, resetDatabase } from './helpers';

describe('Auth (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp());
  });
  beforeEach(async () => resetDatabase(prisma));
  afterAll(async () => app.close());

  it('rejects state-changing requests without a CSRF token', async () => {
    await request(app.getHttpServer()).post('/api/auth/login').send({ email: 'a@b.co', password: 'x' }).expect(403);
  });

  it('signs up, sets httpOnly cookies and creates default records', async () => {
    const c = await new Client(app).init();
    const res = await c.signup('New.User@Example.com');
    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe('new.user@example.com');
    const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
    expect(cookies.find((x) => x.startsWith('cp_at='))).toMatch(/HttpOnly/i);
    expect(cookies.find((x) => x.startsWith('cp_rt='))).toMatch(/Path=\/api\/auth/);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'new.user@example.com' }, include: { profile: true, automationConfig: true } });
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.profile?.fullName).toBe('Test User');
    expect(user.automationConfig?.applicationMode).toBe('APPROVAL_REQUIRED');
    expect(await prisma.notification.count({ where: { userId: user.id } })).toBe(1);
  });

  it('validates signup input', async () => {
    const c = await new Client(app).init();
    expect((await c.signup('not-an-email')).status).toBe(400);
    expect((await c.signup('a@b.co', 'onlyletters')).status).toBe(400);
    const extra = await c.send('post', '/api/auth/signup', { email: 'a@b.co', password: 'CorrectHorse42', fullName: 'X Y', isAdmin: true });
    expect(extra.status).toBe(400); // forbidNonWhitelisted
  });

  it('rejects duplicate emails', async () => {
    const c = await new Client(app).init();
    await c.signup('dup@example.com');
    const c2 = await new Client(app).init();
    expect((await c2.signup('DUP@example.com')).status).toBe(409);
  });

  it('logs in, returns /me, and rejects wrong passwords generically', async () => {
    await (await new Client(app).init()).signup('login@example.com');
    const c = await new Client(app).init();
    const bad = await c.send('post', '/api/auth/login', { email: 'login@example.com', password: 'WrongPass99' });
    expect(bad.status).toBe(401);
    const unknown = await c.send('post', '/api/auth/login', { email: 'nobody@example.com', password: 'WrongPass99' });
    expect(unknown.status).toBe(401);
    expect(unknown.body.message).toBe(bad.body.message);

    expect((await c.send('post', '/api/auth/login', { email: 'login@example.com', password: 'CorrectHorse42' })).status).toBe(200);
    const me = await c.get('/api/auth/me').expect(200);
    expect(me.body.user.email).toBe('login@example.com');
  });

  it('requires authentication on protected routes', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    await request(app.getHttpServer()).get('/api/analytics/dashboard').expect(401);
    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', 'cp_at=forged.jwt.token').expect(401);
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const c = await new Client(app).init();
    const signup = await c.signup('rotate@example.com');
    const firstRt = ([] as string[]).concat(signup.headers['set-cookie']).find((x) => x.startsWith('cp_rt='))!.split(';')[0]!;

    expect((await c.send('post', '/api/auth/refresh')).status).toBe(204);
    await c.get('/api/auth/me').expect(200);

    // Replay the first (now rotated) refresh token from an "attacker" client.
    const replay = await request(app.getHttpServer()).post('/api/auth/refresh').set('X-CSRF-Token', 'attacker-csrf').set('Cookie', `${firstRt}; cp_csrf=attacker-csrf`);
    expect(replay.status).toBe(401);

    // The legitimate session is now revoked too.
    await c.get('/api/auth/me').expect(401);
    expect(await prisma.auditLog.count({ where: { action: 'auth.refresh_token_reuse_detected' } })).toBe(1);
  });

  it('logout ends the session immediately', async () => {
    const c = await new Client(app).init();
    await c.signup('logout@example.com');
    await c.get('/api/auth/me').expect(200);
    expect((await c.send('post', '/api/auth/logout')).status).toBe(204);
    await c.get('/api/auth/me').expect(401);
  });

  it('resets a password with a single-use token and signs out all sessions', async () => {
    const c = await new Client(app).init();
    await c.signup('reset@example.com');
    const token = await app.get(AuthService).requestPasswordReset('reset@example.com', {});
    expect(token).toBeTruthy();

    const anon = await new Client(app).init();
    expect((await anon.send('post', '/api/auth/password-reset/request', { email: 'nobody@example.com' })).status).toBe(202);
    expect((await anon.send('post', '/api/auth/password-reset/confirm', { token, newPassword: 'BrandNewPass77' })).status).toBe(204);
    expect((await anon.send('post', '/api/auth/password-reset/confirm', { token, newPassword: 'AnotherPass88' })).status).toBe(400);

    await c.get('/api/auth/me').expect(401);
    expect((await anon.send('post', '/api/auth/login', { email: 'reset@example.com', password: 'BrandNewPass77' })).status).toBe(200);
  });

  it('enforces single-user registration mode', async () => {
    const auth = app.get(AuthService);
    const cfg = (auth as unknown as { config: { registrationMode: string } }).config;
    const spy = jest.spyOn(cfg, 'registrationMode', 'get').mockReturnValue('single-user');
    try {
      const c = await new Client(app).init();
      expect((await c.signup('first@example.com')).status).toBe(201);
      const c2 = await new Client(app).init();
      expect((await c2.signup('second@example.com')).status).toBe(403);
    } finally {
      spy.mockRestore();
    }
  });
});

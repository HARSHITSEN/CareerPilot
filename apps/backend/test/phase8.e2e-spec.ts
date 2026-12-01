import { INestApplication } from '@nestjs/common';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { Client, createTestApp, resetDatabase } from './helpers';

const CLIENT_ID = '1234567890-abcdef.apps.googleusercontent.com';
const CLIENT_SECRET = 'GOCSPX-super-secret-value';

/** Fake Google: token endpoint (no PKCE check here - covered in Phase 7) + Calendar events API. */
function fakeGoogle() {
  const state = { events: new Map<string, Record<string, unknown>>(), seq: 0, inserts: 0, patches: 0, deletes: 0 };
  const server = http.createServer((req, res) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      const json = (b: unknown, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(b));
      };
      const url = new URL(req.url ?? '/', 'http://x');
      if (url.pathname === '/token') return json({ access_token: 'cal-access', refresh_token: 'cal-refresh', expires_in: 3600, scope: 'https://www.googleapis.com/auth/calendar.events' });
      if (url.pathname === '/revoke') return json({});
      if (req.headers.authorization !== 'Bearer cal-access') return json({ error: { status: 'UNAUTHENTICATED' } }, 401);
      const base = '/calendar/v3/calendars/primary/events';
      if (url.pathname === base && req.method === 'POST') {
        state.inserts++;
        const id = `ev${++state.seq}`;
        state.events.set(id, JSON.parse(data));
        return json({ id });
      }
      if (url.pathname === base && req.method === 'GET') {
        const prop = url.searchParams.get('privateExtendedProperty') ?? '';
        const [k, v] = prop.split('=');
        return json({ items: [...state.events.entries()].filter(([, e]) => (e['extendedProperties'] as { private: Record<string, string> }).private[k!] === v).map(([id]) => ({ id })) });
      }
      const id = decodeURIComponent(url.pathname.slice(base.length + 1));
      if (req.method === 'PATCH' && state.events.has(id)) {
        state.patches++;
        state.events.set(id, JSON.parse(data));
        return json({ id });
      }
      if (req.method === 'DELETE') {
        state.deletes++;
        state.events.delete(id);
        res.writeHead(204);
        return res.end();
      }
      json({ error: { message: 'not found' } }, 404);
    });
  });
  return new Promise<{ base: string; state: typeof state; close: () => Promise<void> }>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, state, close: () => new Promise((r) => server.close(() => r())) })),
  );
}

describe('Phase 8: interviews (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let google: Awaited<ReturnType<typeof fakeGoogle>>;
  let alice: Client;
  let bob: Client;

  beforeAll(async () => {
    google = await fakeGoogle();
    process.env['GOOGLE_AUTH_BASE'] = google.base;
    process.env['GOOGLE_TOKEN_BASE'] = google.base;
    process.env['GOOGLE_CALENDAR_BASE'] = google.base;
    ({ app, prisma } = await createTestApp());
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    google.state.events.clear();
    alice = await new Client(app).init();
    await alice.signup('alice@example.com', 'CorrectHorse42', 'Alice Mehta');
    bob = await new Client(app).init();
    await bob.signup('bob@example.com');
  });
  afterAll(async () => {
    await app.close();
    await google.close();
  });

  async function application(): Promise<string> {
    const job = (await alice.send('post', '/api/matching/analyze', { description: 'Senior Angular Developer\nCompany: Orbit Labs\nLocation: Pune\nWe need Angular, RxJS, NgRx and TypeScript.' })).body;
    return (await alice.send('post', '/api/applications', { jobId: job.jobId, stage: 'APPLIED' })).body.id;
  }

  describe('preparation & mock interviews', () => {
    it('builds a prep plan from the job skills (HR always included), honest about AI', async () => {
      const appId = await application();
      const topics = (await alice.get('/api/interviews/prep/topics')).body;
      expect(topics.find((t: { key: string }) => t.key === 'angular').questionCount).toBeGreaterThan(3);
      const plan = (await alice.send('post', '/api/interviews/prep', { applicationId: appId, useAi: true })).body;
      expect(plan.topics).toEqual(expect.arrayContaining(['angular', 'rxjs', 'ngrx', 'typescript', 'hr']));
      expect(plan).toMatchObject({ jobTitle: 'Senior Angular Developer', companyName: 'Orbit Labs', aiQuestions: [] });
      expect(plan.aiNote).toMatch(/not available/);
      expect(plan.questions[0]).toMatchObject({ source: 'BANK' });
      expect(plan.questions[0].keyPoints.length).toBeGreaterThan(1);
      expect((await bob.send('post', '/api/interviews/prep', { applicationId: appId })).status).toBe(404);
    });

    it('runs a mock interview with rubric feedback and a final score', async () => {
      const m = (await alice.send('post', '/api/interviews/mock', { topic: 'rxjs', count: 2 })).body;
      expect(m).toMatchObject({ status: 'IN_PROGRESS', topicLabel: 'RxJS' });
      expect(m.questions).toHaveLength(2);
      const [q1, q2] = m.questions;
      const strong = 'switchMap cancels the previous request, mergeMap runs in parallel, concatMap keeps order, exhaustMap ignores clicks while busy. Subject multicasts, BehaviorSubject has a current value, ReplaySubject replays values. Use the async pipe or takeUntilDestroyed to unsubscribe. For example in my project we used switchMap for search.';
      const a1 = (await alice.send('post', `/api/interviews/mock/${m.id}/answers`, { questionId: q1.id, answerText: strong, timeTakenSec: 90 })).body;
      const fb = a1.questions[0].answer;
      expect(fb.score).toBeGreaterThan(50);
      expect(fb.covered.length).toBeGreaterThan(0);
      expect(fb.modelAnswer.length).toBeGreaterThan(20);
      expect((await alice.send('post', `/api/interviews/mock/${m.id}/answers`, { questionId: q1.id, answerText: 'again' })).status).toBe(409);
      expect((await alice.send('post', `/api/interviews/mock/${m.id}/answers`, { questionId: 'ng-1', answerText: 'x' })).status).toBe(400);
      expect((await bob.send('post', `/api/interviews/mock/${m.id}/answers`, { questionId: q2.id, answerText: 'x' })).status).toBe(404);
      const done = (await alice.send('post', `/api/interviews/mock/${m.id}/answers`, { questionId: q2.id, answerText: 'No idea.' })).body;
      expect(done.status).toBe('COMPLETED'); // finished automatically after the last answer
      expect(done.overallScore).toBe(Math.round((fb.score + done.questions[1].answer.score) / 2));
      expect(done.level).toBeTruthy();
      expect((await alice.get('/api/interviews/mock')).body).toHaveLength(1);
      expect((await bob.get('/api/interviews/mock')).body).toEqual([]);
    });
  });

  describe('interviews & calendar', () => {
    it('creates an interview from a Gmail invite proposal and advances the application', async () => {
      const appId = await application();
      const email = await prisma.emailMessage.create({
        data: {
          userId: (await prisma.user.findFirstOrThrow({ where: { email: 'alice@example.com' } })).id,
          applicationId: appId,
          direction: 'INBOUND',
          status: 'RECEIVED',
          category: 'INTERVIEW_INVITE',
          subject: 'Technical interview - Orbit Labs',
          fromAddress: 'Priya <talent@orbitlabs.com>',
          toAddresses: ['alice@example.com'],
          bodyText: 'Your technical round is on 8 December 2026 from 3:00 PM - 3:45 PM IST. Join: https://meet.google.com/abc-defg-hij',
          receivedAt: new Date('2026-12-01T06:00:00Z'),
          providerMessageId: 'g1',
        },
      });
      const proposals = (await alice.get('/api/interviews/proposals')).body;
      expect(proposals).toHaveLength(1);
      const p = proposals[0];
      expect(p).toMatchObject({ emailId: email.id, start: '2026-12-08T09:30:00.000Z', end: '2026-12-08T10:15:00.000Z', timezone: 'Asia/Kolkata', meetingUrl: 'https://meet.google.com/abc-defg-hij', type: 'TECHNICAL', title: 'Technical interview: Senior Angular Developer', companyName: 'Orbit Labs' });

      const created = await alice.send('post', '/api/interviews', { title: p.title, companyName: p.companyName, type: p.type, scheduledStart: p.start, scheduledEnd: p.end, timezone: p.timezone, meetingUrl: p.meetingUrl, applicationId: appId, sourceEmailId: p.emailId });
      expect(created.status).toBe(201);
      expect((await alice.get('/api/interviews/proposals')).body).toEqual([]); // used
      expect((await alice.send('post', '/api/interviews', { title: 'Again', companyName: 'Orbit', scheduledStart: p.start, timezone: 'Asia/Kolkata', sourceEmailId: p.emailId })).status).toBe(409);
      const detail = (await alice.get(`/api/applications/${appId}`)).body;
      expect(detail.stage).toBe('INTERVIEW_SCHEDULED');

      const done = (await alice.send('post', `/api/interviews/${created.body.id}/status`, { status: 'COMPLETED' })).body;
      expect(done.status).toBe('COMPLETED');
      expect((await alice.get(`/api/applications/${appId}`)).body.stage).toBe('INTERVIEW_COMPLETED');
    });

    it('validates times, zones and links; exports .ics; is isolated', async () => {
      const base = { title: 'HR round', companyName: 'Globex', scheduledStart: '2026-12-10T05:30:00.000Z', timezone: 'Asia/Kolkata' };
      expect((await alice.send('post', '/api/interviews', { ...base, timezone: 'Mars/Olympus' })).status).toBe(400);
      expect((await alice.send('post', '/api/interviews', { ...base, scheduledEnd: '2026-12-10T05:00:00.000Z' })).status).toBe(400);
      expect((await alice.send('post', '/api/interviews', { ...base, meetingUrl: 'javascript:alert(1)' })).status).toBe(400);
      const i = (await alice.send('post', '/api/interviews', { ...base, type: 'HR' })).body;
      const ics = await alice.get(`/api/interviews/${i.id}/ics`).expect(200);
      expect(ics.headers['content-type']).toContain('text/calendar');
      expect(ics.text).toContain('DTSTART:20261210T053000Z');
      expect(ics.text).toContain('SUMMARY:HR round - Globex');
      expect((await bob.get(`/api/interviews/${i.id}`)).status).toBe(404);
      expect((await bob.get(`/api/interviews/${i.id}/ics`)).status).toBe(404);
      expect((await bob.get('/api/interviews')).body).toEqual([]);

      const moved = (await alice.send('patch', `/api/interviews/${i.id}`, { scheduledStart: '2026-12-11T05:30:00.000Z' })).body;
      expect(moved.status).toBe('RESCHEDULED');
    });

    it('Google Calendar: separate consent, explicit approval, no duplicates, updates and removal', async () => {
      const i = (await alice.send('post', '/api/interviews', { title: 'Technical interview', companyName: 'Orbit Labs', scheduledStart: '2026-12-08T09:30:00.000Z', scheduledEnd: '2026-12-08T10:15:00.000Z', timezone: 'Asia/Kolkata', meetingUrl: 'https://meet.google.com/abc-defg-hij' })).body;
      expect((await alice.send('post', `/api/interviews/${i.id}/google`, { confirm: true })).body.message).toMatch(/Connect Google Calendar/);
      expect((await alice.send('post', '/api/interviews/calendar/connect')).status).toBe(400); // needs the OAuth client first

      await alice.send('put', '/api/email/google-client', { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
      const url = new URL((await alice.send('post', '/api/interviews/calendar/connect')).body.url);
      expect(url.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/calendar.events');
      const cb = await request(app.getHttpServer()).get(`/api/email/oauth/callback?state=${encodeURIComponent(url.searchParams.get('state')!)}&code=c`);
      expect(cb.headers['location']).toBe('/interviews/calendar?google=connected');
      expect((await alice.get('/api/interviews/calendar/connection')).body).toMatchObject({ connected: true });
      expect((await alice.get('/api/email/connection')).body.connected).toBe(false); // Gmail is a separate consent

      expect((await alice.send('post', `/api/interviews/${i.id}/google`, {})).status).toBe(400); // explicit confirmation required
      const synced = (await alice.send('post', `/api/interviews/${i.id}/google`, { confirm: true })).body;
      expect(synced.calendar).toMatchObject({ provider: 'google', status: 'SYNCED' });
      const ev = [...google.state.events.values()][0]!;
      expect(ev).toMatchObject({ summary: 'Technical interview - Orbit Labs', start: { dateTime: '2026-12-08T09:30:00.000Z', timeZone: 'Asia/Kolkata' } });
      expect((ev['reminders'] as { overrides: unknown[] }).overrides).toHaveLength(2);

      // syncing again updates the same event (no duplicate)
      await alice.send('post', `/api/interviews/${i.id}/google`, { confirm: true });
      expect(google.state.events.size).toBe(1);
      // a lost local record is matched by its private property instead of creating a duplicate
      await prisma.calendarEvent.deleteMany({});
      await alice.send('post', `/api/interviews/${i.id}/google`, { confirm: true });
      expect(google.state.events.size).toBe(1);

      // rescheduling marks the event out of date until you approve the update
      const moved = (await alice.send('patch', `/api/interviews/${i.id}`, { scheduledStart: '2026-12-09T09:30:00.000Z', scheduledEnd: '2026-12-09T10:15:00.000Z' })).body;
      expect(moved.calendar.status).toBe('NEEDS_UPDATE');
      await alice.send('post', `/api/interviews/${i.id}/google`, { confirm: true });
      expect([...google.state.events.values()][0]!['start']).toMatchObject({ dateTime: '2026-12-09T09:30:00.000Z' });

      expect((await bob.send('post', `/api/interviews/${i.id}/google`, { confirm: true })).status).toBe(404);
      await alice.send('post', '/api/automation/emergency-stop');
      expect((await alice.send('post', `/api/interviews/${i.id}/google`, { confirm: true })).status).toBe(409);
      await alice.send('post', '/api/automation/emergency-stop/clear', { confirmation: 'CONFIRM' });

      const removed = (await alice.send('delete', `/api/interviews/${i.id}/google`)).body;
      expect(removed.calendar.status).toBe('DELETED');
      expect(google.state.events.size).toBe(0);
      expect((await alice.send('post', '/api/interviews/calendar/disconnect')).body.connected).toBe(false);
    });
  });
});

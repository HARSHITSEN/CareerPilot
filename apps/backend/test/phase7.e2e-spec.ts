import { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { Client, createTestApp, resetDatabase } from './helpers';

const CLIENT_ID = '1234567890-abcdef.apps.googleusercontent.com';
const CLIENT_SECRET = 'GOCSPX-super-secret-value';
const ME = 'alice.mehta@gmail.com';
const b64 = (s: string) => Buffer.from(s).toString('base64url');

type FakeMail = { id: string; threadId: string; from: string; subject: string; body: string };

/** Fake Google: OAuth token endpoint (verifies PKCE) + Gmail API. */
function fakeGoogle() {
  const state = {
    challenge: '' as string,
    revoked: false,
    refreshes: 0,
    revokeCalls: 0,
    sent: [] as { raw: string; threadId?: string }[],
    inbox: [] as FakeMail[],
  };
  const server = http.createServer((req, res) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      const json = (b: unknown, status = 200) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(b));
      };
      const url = new URL(req.url ?? '/', 'http://x');
      const authed = req.headers.authorization === 'Bearer access-1';
      if (url.pathname === '/token') {
        const f = new URLSearchParams(data);
        if (f.get('client_id') !== CLIENT_ID || f.get('client_secret') !== CLIENT_SECRET) return json({ error: 'invalid_client' }, 401);
        if (f.get('grant_type') === 'authorization_code') {
          const ok = f.get('code') === 'good-code' && createHash('sha256').update(f.get('code_verifier') ?? '').digest('base64url') === state.challenge;
          return ok ? json({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 60, scope: 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send' }) : json({ error: 'invalid_grant', error_description: 'Bad code or PKCE verifier' }, 400);
        }
        if (f.get('grant_type') === 'refresh_token') {
          state.refreshes++;
          return state.revoked || f.get('refresh_token') !== 'refresh-1' ? json({ error: 'invalid_grant', error_description: 'Token has been expired or revoked.' }, 400) : json({ access_token: 'access-1', expires_in: 60 });
        }
      }
      if (url.pathname === '/revoke') {
        state.revokeCalls++;
        return json({});
      }
      if (url.pathname.startsWith('/gmail/')) {
        if (!authed) return json({ error: { status: 'UNAUTHENTICATED', message: 'Invalid credentials' } }, 401);
        if (url.pathname === '/gmail/v1/users/me/profile') return json({ emailAddress: ME });
        if (url.pathname === '/gmail/v1/users/me/messages' && req.method === 'GET') return json({ messages: state.inbox.map((m) => ({ id: m.id })) });
        if (url.pathname === '/gmail/v1/users/me/messages/send') {
          const body = JSON.parse(data) as { raw: string; threadId?: string };
          state.sent.push(body);
          return json({ id: `sent-${state.sent.length}`, threadId: body.threadId ?? `t-sent-${state.sent.length}` });
        }
        const m = state.inbox.find((x) => url.pathname === `/gmail/v1/users/me/messages/${x.id}`);
        if (m)
          return json({
            id: m.id,
            threadId: m.threadId,
            snippet: m.body.slice(0, 50),
            internalDate: String(Date.now()),
            payload: { mimeType: 'multipart/alternative', headers: [{ name: 'From', value: m.from }, { name: 'To', value: ME }, { name: 'Subject', value: m.subject }], parts: [{ mimeType: 'text/plain', body: { data: b64(m.body) } }] },
          });
      }
      json({ error: 'not found' }, 404);
    });
  });
  return new Promise<{ base: string; state: typeof state; close: () => Promise<void> }>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, state, close: () => new Promise((r) => server.close(() => r())) })),
  );
}

const JD = (company: string) => `Senior Angular Developer
Company: ${company}
Location: Pune
We need Angular, RxJS and TypeScript experience (3-6 years).`;

describe('Phase 7: Gmail communication (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let google: Awaited<ReturnType<typeof fakeGoogle>>;
  let alice: Client;
  let bob: Client;

  beforeAll(async () => {
    google = await fakeGoogle();
    process.env['GOOGLE_AUTH_BASE'] = google.base;
    process.env['GOOGLE_TOKEN_BASE'] = google.base;
    process.env['GMAIL_API_BASE'] = google.base;
    ({ app, prisma } = await createTestApp());
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    google.state.inbox = [];
    google.state.sent = [];
    google.state.revoked = false;
    alice = await new Client(app).init();
    await alice.signup('alice@example.com', 'CorrectHorse42', 'Alice Mehta');
    bob = await new Client(app).init();
    await bob.signup('bob@example.com');
  });
  afterAll(async () => {
    await app.close();
    await google.close();
  });

  async function connect(): Promise<void> {
    expect((await alice.send('put', '/api/email/google-client', { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET })).status).toBe(200);
    const start = await alice.send('post', '/api/email/oauth/start');
    const url = new URL(start.body.url);
    google.state.challenge = url.searchParams.get('code_challenge')!;
    const cb = await request(app.getHttpServer()).get(`/api/email/oauth/callback?state=${encodeURIComponent(url.searchParams.get('state')!)}&code=good-code`);
    expect(cb.status).toBe(302);
    expect(cb.headers['location']).toBe('/email?gmail=connected');
  }

  async function appliedApplication(company: string): Promise<string> {
    const job = (await alice.send('post', '/api/matching/analyze', { description: JD(company) })).body;
    return (await alice.send('post', '/api/applications', { jobId: job.jobId, stage: 'APPLIED' })).body.id;
  }

  describe('connection', () => {
    it('stores your own OAuth client encrypted, never returns the secret, and connects with PKCE + single-use state', async () => {
      expect((await alice.get('/api/email/connection')).body).toMatchObject({ clientConfigured: false, connected: false, redirectUri: expect.stringMatching(/\/api\/email\/oauth\/callback$/) });
      expect((await alice.send('put', '/api/email/google-client', { clientId: 'not-a-google-client-id-xx', clientSecret: CLIENT_SECRET })).status).toBe(400);
      const saved = await alice.send('put', '/api/email/google-client', { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
      expect(saved.body.clientConfigured).toBe(true);
      expect(JSON.stringify(saved.body)).not.toContain(CLIENT_SECRET);
      const row = await prisma.platformConnection.findFirstOrThrow({ where: { platform: 'gmail' } });
      expect(row.encryptedCredentials).not.toContain(CLIENT_SECRET);

      const start = (await alice.send('post', '/api/email/oauth/start')).body;
      const url = new URL(start.url);
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      google.state.challenge = url.searchParams.get('code_challenge')!;
      const state = url.searchParams.get('state')!;

      // forged state is rejected
      const forged = await request(app.getHttpServer()).get('/api/email/oauth/callback?state=forged&code=good-code');
      expect(forged.headers['location']).toMatch(/gmail=error/);
      const ok = await request(app.getHttpServer()).get(`/api/email/oauth/callback?state=${encodeURIComponent(state)}&code=good-code`);
      expect(ok.headers['location']).toBe('/email?gmail=connected');
      // state is single-use
      const replay = await request(app.getHttpServer()).get(`/api/email/oauth/callback?state=${encodeURIComponent(state)}&code=good-code`);
      expect(replay.headers['location']).toMatch(/gmail=error.*expired/);

      const info = (await alice.get('/api/email/connection')).body;
      expect(info).toMatchObject({ connected: true, email: ME, status: 'CONNECTED' });
      expect(JSON.stringify(info)).not.toMatch(/refresh-1|access-1/);
      expect((await bob.get('/api/email/connection')).body).toMatchObject({ clientConfigured: false, connected: false });
    });

    it('reports a declined consent honestly; disconnect revokes the token but keeps the client', async () => {
      await alice.send('put', '/api/email/google-client', { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
      const url = new URL((await alice.send('post', '/api/email/oauth/start')).body.url);
      const denied = await request(app.getHttpServer()).get(`/api/email/oauth/callback?state=${encodeURIComponent(url.searchParams.get('state')!)}&error=access_denied`);
      expect(decodeURIComponent(denied.headers['location'] as string)).toContain('declined access');

      await connect();
      const before = google.state.revokeCalls;
      const d = (await alice.send('post', '/api/email/disconnect')).body;
      expect(d).toMatchObject({ connected: false, clientConfigured: true });
      expect(google.state.revokeCalls).toBe(before + 1);
    });

    it('a revoked refresh token marks the connection as needing re-authorisation', async () => {
      await connect();
      google.state.revoked = true;
      const r = await alice.send('post', '/api/email/sync');
      expect(r.status).toBe(409);
      expect(r.body.message).toMatch(/reconnect/i);
      expect((await alice.get('/api/email/connection')).body.status).toBe('AUTH_REQUIRED');
    });
  });

  describe('sync & reply detection', () => {
    it('stores only job-related mail, links it to the application and moves the stage forward', async () => {
      await connect();
      const appId = await appliedApplication('Orbit Labs');
      google.state.inbox = [
        { id: 'g1', threadId: 'th1', from: 'Priya <talent@orbitlabs.com>', subject: 'Interview - Senior Angular Developer', body: 'Hi Alice, we would like to invite you for a technical interview. Please share your availability.' },
        { id: 'g2', threadId: 'th2', from: 'Shop <deals@shop.example>', subject: 'Weekend sale', body: 'Everything 50% off' },
        { id: 'g3', threadId: 'th3', from: 'HR <hr@globex.example>', subject: 'Your application', body: 'Unfortunately, we have decided to move forward with other candidates.' },
      ];
      const r = (await alice.send('post', '/api/email/sync')).body;
      expect(r).toMatchObject({ checked: 3, stored: 2, skippedUnrelated: 1, linked: 1, stageUpdates: 1 });
      expect(await prisma.emailMessage.count({ where: { providerMessageId: 'g2' } })).toBe(0); // unrelated mail never stored

      const inbox = (await alice.get('/api/email/messages?direction=INBOUND')).body;
      const invite = inbox.find((m: { subject: string }) => m.subject.startsWith('Interview'));
      expect(invite).toMatchObject({ category: 'INTERVIEW_INVITE', applicationId: appId, applicationLabel: 'Senior Angular Developer · Orbit Labs' });
      expect(invite.classificationNote).toMatch(/interview invitation/);
      expect(inbox.find((m: { subject: string }) => m.subject === 'Your application')).toMatchObject({ category: 'REJECTION', applicationId: null });

      const detail = (await alice.get(`/api/applications/${appId}`)).body;
      expect(detail.stage).toBe('RESPONSE_RECEIVED');
      expect(detail.events[0]).toMatchObject({ source: 'EMAIL_EVENT', toStage: 'RESPONSE_RECEIVED' });
      expect(detail.events[0].note).toMatch(/Interview invitation received/);

      // re-sync never duplicates or re-applies
      const again = (await alice.send('post', '/api/email/sync')).body;
      expect(again.stored).toBe(0);
      expect(await prisma.emailMessage.count()).toBe(2);
      // isolation
      expect((await bob.get('/api/email/messages')).body).toEqual([]);
      expect((await bob.get(`/api/email/messages/${invite.id}`)).status).toBe(404);
    });

    it('the user can correct a classification without changing the stage', async () => {
      await connect();
      google.state.inbox = [{ id: 'g9', threadId: 't9', from: 'hr@globex.example', subject: 'Thank you for applying', body: 'We received your application.' }];
      await alice.send('post', '/api/email/sync');
      const m = (await alice.get('/api/email/messages')).body[0];
      const fixed = (await alice.send('patch', `/api/email/messages/${m.id}`, { category: 'RECRUITER_REPLY' })).body;
      expect(fixed).toMatchObject({ category: 'RECRUITER_REPLY', classificationNote: 'Set by you' });
    });
  });

  describe('drafts, approval and sending', () => {
    it('drafts from a template, requires explicit confirmation, sends once through Gmail in the same thread', async () => {
      await connect();
      const appId = await appliedApplication('Orbit Labs');
      google.state.inbox = [{ id: 'g1', threadId: 'th1', from: 'Priya <talent@orbitlabs.com>', subject: 'Your Angular application', body: 'I came across your profile for the role. What is your notice period?' }];
      await alice.send('post', '/api/email/sync');

      const templates = (await alice.get('/api/email/templates')).body;
      expect(templates.map((t: { name: string }) => t.name)).toEqual(expect.arrayContaining(['Follow-up after applying', 'Reply to recruiter', 'Thank you after interview']));
      expect((await alice.send('post', '/api/email/templates', { name: 'Bad', subject: 'Hi {{salary}}', body: 'x' })).status).toBe(400);

      const reply = templates.find((t: { name: string }) => t.name === 'Reply to recruiter');
      const d = (await alice.send('post', '/api/email/drafts', { applicationId: appId, templateId: reply.id })).body;
      expect(d.draft).toMatchObject({ status: 'DRAFT', toAddresses: ['talent@orbitlabs.com'], threadId: 'th1', subject: 'Re: Senior Angular Developer at Orbit Labs' });
      expect(d.draft.bodyText).toContain('Hi Priya,');
      expect(d.draft.bodyText).toContain('Alice Mehta');
      expect(d.draft.bodyText).not.toMatch(/\{\{/);

      const edited = (await alice.send('patch', `/api/email/drafts/${d.draft.id}`, { body: `${d.draft.bodyText}\n\nMy notice period is 30 days.` })).body;
      expect(edited.bodyText).toContain('30 days');

      expect((await alice.send('post', `/api/email/drafts/${d.draft.id}/send`, {})).status).toBe(400); // no confirmation
      expect((await bob.send('post', `/api/email/drafts/${d.draft.id}/send`, { confirm: true })).status).toBe(404);
      const sent = await alice.send('post', `/api/email/drafts/${d.draft.id}/send`, { confirm: true });
      expect(sent.status).toBe(200);
      expect(sent.body).toMatchObject({ status: 'SENT', fromAddress: ME });
      expect(google.state.sent).toHaveLength(1);
      expect(google.state.sent[0]!.threadId).toBe('th1');
      const raw = Buffer.from(google.state.sent[0]!.raw, 'base64url').toString('utf8');
      expect(raw).toContain('To: talent@orbitlabs.com');
      expect(raw).toContain(`From: ${ME}`);
      expect((await alice.send('post', `/api/email/drafts/${d.draft.id}/send`, { confirm: true })).status).toBe(409); // never twice
      expect((await alice.send('delete', `/api/email/drafts/${d.draft.id}`)).status).toBe(409);
      expect((await alice.get(`/api/applications/${appId}`)).body.events[0].note).toMatch(/Email sent/);
      expect((await alice.get('/api/email/connection')).body.sentToday).toBe(1);
    });

    it('refuses to send during an emergency stop, with placeholders left, or to invalid recipients', async () => {
      await connect();
      const d = (await alice.send('post', '/api/email/drafts', { to: ['hr@orbit.example'], subject: 'Hello', body: 'Hi {{recruiterName}}' })).body.draft;
      expect((await alice.send('post', `/api/email/drafts/${d.id}/send`, { confirm: true })).body.message).toMatch(/placeholders/);
      await alice.send('patch', `/api/email/drafts/${d.id}`, { body: 'Hi there' });
      expect((await alice.send('patch', `/api/email/drafts/${d.id}`, { to: ['bad address'] })).status).toBe(400);
      await alice.send('post', '/api/automation/emergency-stop');
      const blocked = await alice.send('post', `/api/email/drafts/${d.id}/send`, { confirm: true });
      expect(blocked.status).toBe(409);
      expect(blocked.body.message).toMatch(/Emergency stop/);
      expect(google.state.sent).toHaveLength(0);
    });

    it('without Gmail: drafts can be marked as sent from your own mail app', async () => {
      const d = (await alice.send('post', '/api/email/drafts', { to: ['hr@orbit.example'], subject: 'Hello', body: 'Hi' })).body.draft;
      expect((await alice.send('post', `/api/email/drafts/${d.id}/send`, { confirm: true })).body.message).toMatch(/Connect Gmail/);
      expect((await alice.send('post', `/api/email/drafts/${d.id}/mark-sent`)).body.status).toBe('SENT');
    });
  });

  describe('follow-ups', () => {
    it('prepares at most one pending follow-up draft per silent application; never sends it', async () => {
      const silent = await appliedApplication('Orbit Labs');
      const fresh = await appliedApplication('Globex');
      await prisma.application.update({ where: { id: silent }, data: { appliedAt: new Date(Date.now() - 8 * 86_400_000) } });

      const g = (await alice.send('post', '/api/email/follow-ups/generate')).body;
      expect(g.created).toBe(1);
      expect((await alice.send('post', '/api/email/follow-ups/generate')).body.created).toBe(0); // idempotent
      const list = (await alice.get('/api/email/follow-ups')).body;
      expect(list).toHaveLength(1);
      expect(list[0]).toMatchObject({ applicationId: silent, attemptNumber: 1, status: 'AWAITING_APPROVAL' });
      const draft = (await alice.get(`/api/email/messages/${list[0].draftId}`)).body;
      expect(draft).toMatchObject({ status: 'AWAITING_APPROVAL', subject: 'Following up on my application for Senior Angular Developer' });
      expect(draft.bodyText).toContain('Hi Hiring Team,');
      expect(list.some((f: { applicationId: string }) => f.applicationId === fresh)).toBe(false);
      expect((await alice.get('/api/notifications')).body.items.some((n: { title: string }) => n.title === '1 follow-up ready for review')).toBe(true);

      // skipping removes the draft; sending it (manually) marks the follow-up sent
      const skipped = (await alice.send('post', `/api/email/follow-ups/${list[0].id}/skip`)).body;
      expect(skipped[0].status).toBe('SKIPPED');
      expect((await alice.get(`/api/email/messages/${list[0].draftId}`)).status).toBe(404);
      expect((await bob.send('post', `/api/email/follow-ups/${list[0].id}/skip`)).status).toBe(404);
    });

    it('a reply from the company cancels the pending follow-up', async () => {
      await connect();
      const appId = await appliedApplication('Orbit Labs');
      await prisma.application.update({ where: { id: appId }, data: { appliedAt: new Date(Date.now() - 8 * 86_400_000) } });
      await alice.send('post', '/api/email/follow-ups/generate');
      google.state.inbox = [{ id: 'g5', threadId: 't5', from: 'talent@orbitlabs.com', subject: 'Re: your application', body: 'Unfortunately, we will not be moving forward with your application.' }];
      await alice.send('post', '/api/email/sync');
      expect((await alice.get('/api/email/follow-ups')).body[0].status).toBe('CANCELLED');
      expect((await alice.get(`/api/applications/${appId}`)).body.stage).toBe('REJECTED');
    });
  });
});

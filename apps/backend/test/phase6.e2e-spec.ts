import { INestApplication } from '@nestjs/common';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { PipelineService } from '../src/applications/pipeline.service';
import { QueueService } from '../src/applications/queue.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { makePdf, RESUME_LINES } from './fixtures';
import { Client, createTestApp, resetDatabase } from './helpers';

const JD = (company: string) => `Senior Angular Developer
Company: ${company}
Location: Pune (Hybrid)
We are hiring an Angular Developer with 3-6 years of experience in Angular, RxJS, NgRx and TypeScript.
- Build dashboards for our payments platform
- Write unit tests with Jasmine
Apply through our careers page. Interview: 3 technical rounds.`;

function fakeBoard() {
  const server = http.createServer((req, res) => {
    const json = (b: unknown) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(b));
    };
    if (req.url === '/gh/v1/boards/orbit') return json({ name: 'Orbit Labs' });
    if (req.url === '/gh/v1/boards/orbit/jobs?content=true')
      return json({
        jobs: [
          { id: 7, title: 'Senior Angular Developer', absolute_url: 'https://orbit.example/jobs/7', location: { name: 'Pune' }, content: JD('Orbit Labs'), first_published: new Date(Date.now() - 2 * 86_400_000).toISOString() },
          { id: 8, title: 'Angular Engineer', absolute_url: 'https://orbit.example/jobs/8', location: { name: 'Pune' }, content: JD('Orbit Labs').replace('payments', 'lending'), first_published: new Date(Date.now() - 86_400_000).toISOString() },
        ],
      });
    res.statusCode = 404;
    res.end('{}');
  });
  return new Promise<{ base: string; close: () => Promise<void> }>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((r) => server.close(() => r())) })),
  );
}

describe('Phase 6: application pipeline & CRM (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let pipeline: PipelineService;
  let queue: QueueService;
  let board: Awaited<ReturnType<typeof fakeBoard>>;
  let alice: Client;
  let bob: Client;

  const runPipeline = async () => {
    await pipeline.scheduleDue(new Date(Date.now() + 365 * 86_400_000)); // pretend the next run is due
    await queue.drain();
  };

  beforeAll(async () => {
    board = await fakeBoard();
    process.env['ALLOW_PRIVATE_FETCH'] = 'true';
    process.env['FEED_BASE_GREENHOUSE'] = `${board.base}/gh`;
    ({ app, prisma } = await createTestApp());
    pipeline = app.get(PipelineService);
    queue = app.get(QueueService);
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    alice = await new Client(app).init();
    await alice.signup('alice@example.com');
    bob = await new Client(app).init();
    await bob.signup('bob@example.com');
    await alice.agent.post('/api/resumes').set('X-CSRF-Token', alice.csrf).field('consent', 'true').field('autofill', 'fill-empty').attach('file', makePdf(RESUME_LINES), 'cv.pdf');
    await alice.send('put', '/api/candidate-profile', { profile: { targetDesignation: 'Senior Angular Developer', noticePeriodDays: 30 } });
  });
  afterAll(async () => {
    await app.close();
    await board.close();
  });

  async function startAutomation(settings: object = {}) {
    await alice.send('post', '/api/discovery/feeds', { provider: 'GREENHOUSE', token: 'orbit' });
    await alice.send('put', '/api/automation/settings', { minMatchScore: 40, ...settings });
    const res = await alice.send('post', '/api/automation/start');
    if (res.status !== 200) console.log('DEBUG start', JSON.stringify(res.body));
    expect(res.status).toBe(200);
    expect(res.body.readiness.every((r: { passed: boolean }) => r.passed)).toBe(true);
    return res.body;
  }

  describe('automation pipeline', () => {
    it('discovers, verifies and prepares applications that wait for approval - never submitted', async () => {
      const status = await startAutomation();
      expect(status.readiness.find((r: { key: string }) => r.key === 'queue').detail).toMatch(/PostgreSQL/);
      expect(status.nextScheduledRunAt).not.toBeNull();

      await runPipeline();
      const list = (await alice.get('/api/applications').expect(200)).body;
      expect(list).toHaveLength(2);
      for (const a of list) expect(a).toMatchObject({ stage: 'AWAITING_APPROVAL', mode: 'APPROVAL_REQUIRED', createdBy: 'AUTOMATION', platform: 'career_pages', verificationStatus: 'VERIFIED', appliedAt: null });

      const detail = (await alice.get(`/api/applications/${list[0].id}`).expect(200)).body;
      expect(detail.documents.map((d: { type: string }) => d.type).sort()).toEqual(['COVER_LETTER', 'RESUME']);
      const letter = detail.documents.find((d: { type: string }) => d.type === 'COVER_LETTER').content;
      expect(letter).toContain('role at Orbit Labs');
      expect(letter).toContain('Test User'); // the account name (autofill never overwrites it)
      expect(letter).toContain('notice period is 30 days');
      expect(detail.submissionNote).toMatch(/never submits/);
      expect(detail.resumeVersionLabel).toMatch(/^Tailored:/);
      expect(detail.events[0]).toMatchObject({ toStage: 'AWAITING_APPROVAL', source: 'AUTOMATION' });

      const executions = (await alice.get('/api/automation/executions')).body;
      expect(executions.some((e: { trigger: string; status: string }) => e.trigger === 'PIPELINE_SCHEDULED' && e.status === 'SUCCEEDED')).toBe(true);
      const tasks = (await alice.get('/api/automation/tasks')).body;
      expect(tasks.filter((t: { type: string; status: string }) => t.type === 'PREPARE_APPLICATION' && t.status === 'SUCCEEDED')).toHaveLength(2);
      expect((await alice.get('/api/automation/status')).body.counters.pendingApprovals).toBe(2);

      // a second run never duplicates applications
      await runPipeline();
      expect((await alice.get('/api/applications')).body).toHaveLength(2);
      // bob sees none of it
      expect((await bob.get('/api/applications')).body).toEqual([]);
      expect((await bob.get(`/api/applications/${list[0].id}`)).status).toBe(404);
      expect((await bob.send('post', `/api/applications/${list[0].id}/approve`)).status).toBe(404);
    });

    it('respects the daily limit and the minimum match score', async () => {
      await startAutomation({ dailyApplicationLimit: 1 });
      await runPipeline();
      expect((await alice.get('/api/applications')).body).toHaveLength(1);
      const exec = await prisma.automationExecution.findFirstOrThrow({ where: { trigger: 'PIPELINE_SCHEDULED' } });
      expect((exec.stats as { limitReached: boolean }).limitReached).toBe(true);

      await prisma.application.deleteMany({});
      await prisma.automationTask.deleteMany({});
      await alice.send('put', '/api/automation/settings', { minMatchScore: 100, dailyApplicationLimit: 10 });
      await runPipeline();
      expect((await alice.get('/api/applications')).body).toHaveLength(0);
    });

    it('stop and emergency stop cancel queued work; run-now needs a running automation', async () => {
      await startAutomation();
      await pipeline.scheduleDue(new Date(Date.now() + 86_400_000)); // queued, not processed
      expect((await prisma.automationTask.findMany({ where: { status: 'PENDING' } })).length).toBe(1);
      await alice.send('post', '/api/automation/emergency-stop');
      expect((await prisma.automationTask.findMany({ where: { status: 'CANCELLED' } })).length).toBe(1);
      await queue.drain();
      expect((await alice.get('/api/applications')).body).toEqual([]);
      expect((await alice.send('post', '/api/automation/run-now')).status).toBe(409);
    });

    it('a pipeline task that finds automation paused is cancelled, not failed', async () => {
      await startAutomation();
      await pipeline.scheduleDue(new Date(Date.now() + 86_400_000));
      await alice.send('post', '/api/automation/pause');
      await queue.drain();
      const t = await prisma.automationTask.findFirstOrThrow({ where: { type: 'PIPELINE_RUN' } });
      expect(t.status).toBe('CANCELLED');
      expect(t.lastError).toMatch(/paused/);
    });
  });

  describe('approval center & CRM', () => {
    async function prepared() {
      await startAutomation();
      await runPipeline();
      return (await alice.get('/api/applications')).body as { id: string; jobId: string }[];
    }

    it('approve -> ready to apply -> user confirms applied; reject withdraws', async () => {
      const [a, b] = await prepared();
      const approved = (await alice.send('post', `/api/applications/${a!.id}/approve`)).body;
      expect(approved.stage).toBe('READY_TO_APPLY');
      expect(approved.approvedAt).not.toBeNull();
      expect((await alice.send('post', `/api/applications/${a!.id}/approve`)).status).toBe(409);
      const applied = (await alice.send('post', `/api/applications/${a!.id}/applied`)).body;
      expect(applied.stage).toBe('APPLIED');
      expect(applied.appliedAt).not.toBeNull();
      expect(applied.events.map((e: { toStage: string }) => e.toStage)).toEqual(['APPLIED', 'READY_TO_APPLY', 'AWAITING_APPROVAL']);
      expect((await alice.send('post', `/api/applications/${a!.id}/reject`)).status).toBe(409);

      const rejected = (await alice.send('post', `/api/applications/${b!.id}/reject`, { reason: 'Not interested in lending' })).body;
      expect(rejected.stage).toBe('WITHDRAWN');
      expect(rejected.events[0].note).toContain('Not interested in lending');
      expect((await alice.get('/api/applications?stage=AWAITING_APPROVAL')).body).toEqual([]);
      expect((await alice.get('/api/automation/status')).body.counters.applicationsSubmitted).toBe(1);
    });

    it('user-prepared and manually tracked applications; stages, notes, follow-ups', async () => {
      const job = (await alice.send('post', '/api/matching/analyze', { description: JD('Acme Corp') })).body;
      const app1 = await alice.send('post', '/api/applications/prepare', { jobId: job.jobId });
      expect(app1.status).toBe(201);
      expect(app1.body).toMatchObject({ stage: 'READY_TO_APPLY', mode: 'MANUAL', createdBy: 'USER', platform: 'manual' });
      expect((await alice.send('post', '/api/applications/prepare', { jobId: job.jobId })).status).toBe(409);
      expect((await bob.send('post', '/api/applications/prepare', { jobId: job.jobId })).status).toBe(404);

      const job2 = (await alice.send('post', '/api/matching/analyze', { description: JD('Globex') })).body;
      const tracked = (await alice.send('post', '/api/applications', { jobId: job2.jobId, notes: 'Applied via referral' })).body;
      expect(tracked).toMatchObject({ stage: 'APPLIED', notes: 'Applied via referral', documents: [] });

      const s = await alice.send('post', `/api/applications/${tracked.id}/stage`, { stage: 'INTERVIEW_SCHEDULED', note: 'Round 1 on Monday' });
      expect(s.body.stage).toBe('INTERVIEW_SCHEDULED');
      expect((await alice.send('post', `/api/applications/${tracked.id}/stage`, { stage: 'AWAITING_APPROVAL' })).status).toBe(400);
      const follow = new Date(Date.now() + 3 * 86_400_000).toISOString();
      const upd = (await alice.send('patch', `/api/applications/${tracked.id}`, { followUpAt: follow, notes: 'Ask about team size' })).body;
      expect(upd.followUpAt).toBe(follow);
      expect(upd.notes).toBe('Ask about team size');
      expect((await alice.get('/api/applications?q=globex')).body).toHaveLength(1);
      await alice.send('delete', `/api/applications/${tracked.id}`).then((r) => expect(r.status).toBe(204));
      expect((await alice.get('/api/applications')).body).toHaveLength(1);
    });

    it('exports DOCX documents and a CSV safe from formula injection', async () => {
      const [a] = await prepared();
      const d = (await alice.get(`/api/applications/${a!.id}`)).body;
      for (const doc of d.documents) {
        const res = await alice.get(`/api/applications/${a!.id}/documents/${doc.id}/docx`).buffer(true).parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        });
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toContain('wordprocessingml');
        expect(res.headers['content-disposition']).toMatch(/\.docx"$/);
        expect((res.body as Buffer).subarray(0, 2).toString()).toBe('PK');
      }
      expect((await bob.get(`/api/applications/${a!.id}/documents/${d.documents[0].id}/docx`)).status).toBe(404);

      await prisma.job.update({ where: { id: a!.jobId }, data: { title: '=HYPERLINK("http://evil")' } });
      const csv = await alice.get('/api/applications/export.csv').expect(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.text.split('\r\n')[0]).toContain('Job title,Company');
      expect(csv.text).toContain(`"'=HYPERLINK(""http://evil"")"`);
    });

    it('recruiters CRUD, linking to applications, isolation', async () => {
      const [a] = await prepared();
      const bad = await alice.send('post', '/api/recruiters', { name: 'Priya', email: 'not-an-email' });
      expect(bad.status).toBe(400);
      const r = (await alice.send('post', '/api/recruiters', { name: 'Priya Sharma', title: 'Talent Partner', email: 'Priya@Orbit.example', companyName: 'Orbit Labs', source: 'LinkedIn' })).body;
      expect(r).toMatchObject({ name: 'Priya Sharma', email: 'priya@orbit.example', companyName: 'Orbit Labs', applicationCount: 0 });
      const linked = (await alice.send('patch', `/api/applications/${a!.id}`, { recruiterId: r.id })).body;
      expect(linked.recruiter).toMatchObject({ name: 'Priya Sharma', applicationCount: 1 });
      expect((await bob.send('patch', `/api/applications/${a!.id}`, { recruiterId: r.id })).status).toBe(404);
      expect((await bob.get('/api/recruiters')).body).toEqual([]);
      expect((await bob.send('delete', `/api/recruiters/${r.id}`)).status).toBe(404);
      const upd = (await alice.send('patch', `/api/recruiters/${r.id}`, { phone: '+91 90000 00000', companyName: '' })).body;
      expect(upd).toMatchObject({ phone: '+91 90000 00000', companyName: null });
      expect((await alice.send('delete', `/api/recruiters/${r.id}`)).status).toBe(204);
      expect((await alice.get(`/api/applications/${a!.id}`)).body.recruiter).toBeNull();
    });
  });
});

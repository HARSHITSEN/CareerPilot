import { INestApplication } from '@nestjs/common';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { PrismaService } from '../src/prisma/prisma.service';
import { makePdf, RESUME_LINES } from './fixtures';
import { Client, createTestApp, resetDatabase } from './helpers';

const GOOD_ID = 'abcd1234';
const GOOD_KEY = 'k3y-0123456789abcdef';
const ANGULAR = 'We are hiring an Angular developer: Angular, TypeScript, RxJS, HTML, CSS and REST APIs. 3-5 years of experience.';

/** Fake Adzuna Jobs API (India). Records every request so the test can check the parameters. */
function fakeAdzuna() {
  const requests: URL[] = [];
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    requests.push(url);
    const json = (b: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(b));
    };
    if (!url.pathname.startsWith('/v1/api/jobs/in/search/')) return json({}, 404);
    if (url.searchParams.get('app_id') !== GOOD_ID || url.searchParams.get('app_key') !== GOOD_KEY) return json({ exception: 'AUTH_FAIL' }, 401);
    if (url.searchParams.get('what') === 'developer') return json({ results: [] }); // key check
    return json({
      count: 3,
      results: [
        {
          id: 5001,
          title: '<strong>Angular</strong> Developer',
          description: ANGULAR,
          redirect_url: 'https://www.adzuna.in/land/ad/5001',
          created: '2026-11-30T08:00:00Z',
          company: { display_name: 'Infosys' },
          location: { display_name: 'New Delhi, Delhi' },
          contract_time: 'full_time',
          salary_min: 900000,
          salary_max: 1400000,
          salary_is_predicted: '0',
        },
        {
          id: 5002,
          title: 'Frontend Engineer (Angular)',
          description: ANGULAR,
          redirect_url: 'https://www.adzuna.in/land/ad/5002',
          created: '2026-11-29T08:00:00Z',
          company: { display_name: 'Paytm' },
          location: { display_name: 'Noida, Uttar Pradesh' },
          salary_min: 1200000,
          salary_max: 1200000,
          salary_is_predicted: '1',
        },
        { id: 5003, title: 'Quality Analyst', description: `${ANGULAR} Manual testing.`, redirect_url: 'https://www.adzuna.in/land/ad/5003', company: { display_name: 'TCS' }, location: { display_name: 'Delhi' } },
      ],
    });
  });
  return new Promise<{ base: string; requests: URL[]; close: () => Promise<void> }>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, requests, close: () => new Promise((r) => server.close(() => r())) })),
  );
}

describe('Adzuna India source (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fake: Awaited<ReturnType<typeof fakeAdzuna>>;
  let alice: Client;
  let bob: Client;

  beforeAll(async () => {
    fake = await fakeAdzuna();
    process.env['ALLOW_PRIVATE_FETCH'] = 'true';
    process.env['FEED_BASE_ADZUNA'] = fake.base;
    ({ app, prisma } = await createTestApp());
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    fake.requests.length = 0;
    alice = await new Client(app).init();
    await alice.signup('alice@example.com');
    bob = await new Client(app).init();
    await bob.signup('bob@example.com');
    await alice.agent.post('/api/resumes').set('X-CSRF-Token', alice.csrf).field('consent', 'true').field('autofill', 'fill-empty').attach('file', makePdf(RESUME_LINES), 'cv.pdf');
    await alice.send('put', '/api/candidate-profile', { profile: { targetDesignation: 'Angular Developer' } });
  });
  afterAll(async () => {
    await app.close();
    await fake.close();
    delete process.env['ALLOW_PRIVATE_FETCH'];
    delete process.env['FEED_BASE_ADZUNA'];
  });

  it('needs a verified key, stores it encrypted and never returns it', async () => {
    expect((await alice.get('/api/discovery/adzuna-key').expect(200)).body).toEqual({ configured: false, appIdHint: null });
    const noKey = await alice.send('post', '/api/discovery/feeds', { provider: 'ADZUNA', token: 'angular developer' });
    expect(noKey.status).toBe(400);
    expect(noKey.body.message).toMatch(/Adzuna API key/);

    const bad = await alice.send('post', '/api/discovery/adzuna-key', { appId: GOOD_ID, appKey: 'wrong-key-123456' });
    expect(bad.status).toBe(400);
    expect(bad.body.message).toMatch(/did not accept/);
    expect((await alice.get('/api/discovery/adzuna-key')).body.configured).toBe(false);

    const ok = await alice.send('post', '/api/discovery/adzuna-key', { appId: GOOD_ID, appKey: GOOD_KEY });
    expect(ok.status).toBe(201);
    expect(ok.body).toEqual({ configured: true, appIdHint: '…1234' });
    const row = await prisma.platformConnection.findFirstOrThrow({ where: { platform: 'adzuna' } });
    expect(row.encryptedCredentials).not.toContain(GOOD_KEY);
    expect(JSON.stringify((await alice.get('/api/discovery/adzuna-key')).body)).not.toContain(GOOD_KEY);
    expect((await bob.get('/api/discovery/adzuna-key')).body.configured).toBe(false); // per user

    expect((await alice.send('delete', '/api/discovery/adzuna-key')).body.configured).toBe(false);
  });

  it('searches India with the saved key and keeps only relevant jobs and published salaries', async () => {
    await alice.send('post', '/api/discovery/adzuna-key', { appId: GOOD_ID, appKey: GOOD_KEY });
    const feed = await alice.send('post', '/api/discovery/feeds', { provider: 'ADZUNA', token: 'angular developer@Delhi' });
    expect(feed.status).toBe(201);
    expect(feed.body).toMatchObject({ provider: 'ADZUNA', token: 'angular developer @ Delhi', label: 'Adzuna India: angular developer @ Delhi' });
    const search = fake.requests.find((u) => u.searchParams.get('what') === 'angular developer')!;
    expect(search.pathname).toBe('/v1/api/jobs/in/search/1');
    expect(search.searchParams.get('where')).toBe('Delhi');
    expect(search.searchParams.get('max_days_old')).toBe('30');

    const run = (await alice.send('post', '/api/discovery/run', {})).body;
    expect(run.feeds[0]).toMatchObject({ fetched: 3, relevant: 2, created: 2, error: null });

    const jobs = await prisma.job.findMany({ where: { deletedAt: null }, include: { source: true }, orderBy: { title: 'asc' } });
    expect(jobs.map((j) => j.title)).toEqual(['Angular Developer', 'Frontend Engineer (Angular)']); // tags stripped, QA dropped
    expect(jobs.every((j) => j.source.key === 'adzuna')).toBe(true);
    const infosys = jobs.find((j) => j.companyName === 'Infosys')!;
    expect([Number(infosys.salaryMinLpa), Number(infosys.salaryMaxLpa)]).toEqual([9, 14]); // published salary in LPA
    const paytm = jobs.find((j) => j.companyName === 'Paytm')!;
    expect(paytm.salaryMinLpa).toBeNull(); // Adzuna's estimate is never stored as a salary
    expect(infosys.applyUrl).toBe('https://www.adzuna.in/land/ad/5001');

    // Verification never fetches the click-tracked Adzuna link
    const v = (await alice.send('post', `/api/jobs/${infosys.id}/verify`, {})).body;
    expect(JSON.stringify(v)).not.toMatch(/HTTP \d{3}/);
    expect(fake.requests.some((u) => u.pathname.startsWith('/land/'))).toBe(false);
  });

  it('a rejected key shows on the source instead of failing the whole run', async () => {
    await alice.send('post', '/api/discovery/adzuna-key', { appId: GOOD_ID, appKey: GOOD_KEY });
    await alice.send('post', '/api/discovery/feeds', { provider: 'ADZUNA', token: 'angular developer' });
    await prisma.platformConnection.deleteMany({ where: { platform: 'adzuna' } }); // key removed later
    const run = (await alice.send('post', '/api/discovery/run', {})).body;
    expect(run.feeds[0].error).toMatch(/Adzuna API key/);
    const feeds = (await alice.get('/api/discovery/feeds')).body;
    expect(feeds[0].lastError).toMatch(/Adzuna API key/);
  });
});

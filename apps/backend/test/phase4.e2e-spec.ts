import { INestApplication } from '@nestjs/common';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { PrismaService } from '../src/prisma/prisma.service';
import { makePdf, RESUME_LINES } from './fixtures';
import { Client, createTestApp, resetDatabase } from './helpers';

const ANGULAR_JD = '<p>We need an Angular developer with 3-6 years of experience.</p><ul><li>Angular, RxJS, NgRx, TypeScript</li><li>Build dashboards</li></ul><p>Location: Pune</p>';
const SALES_JD = '<p>Enterprise sales role. Manage accounts and quotas.</p>';

/** Fake versions of the Greenhouse / Lever / Ashby / Remotive APIs and some job pages. */
function fakeSources() {
  let greenhouseExtra = false;
  const server = http.createServer((req, res) => {
    const url = req.url ?? '';
    const json = (b: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(b));
    };
    if (url === '/gh/v1/boards/acme') return json({ name: 'Acme Corp' });
    if (url === '/gh/v1/boards/acme/jobs?content=true')
      return json({
        jobs: [
          { id: 1, title: 'Senior Angular Developer', absolute_url: 'https://acme.example/jobs/1', location: { name: 'Pune' }, content: ANGULAR_JD.replace(/</g, '&lt;').replace(/>/g, '&gt;'), first_published: '2026-11-25T10:00:00Z' },
          { id: 2, title: 'Account Executive', absolute_url: 'https://acme.example/jobs/2', location: { name: 'Mumbai' }, content: SALES_JD },
          ...(greenhouseExtra ? [{ id: 3, title: 'Angular Engineer (Payments)', absolute_url: 'https://acme.example/jobs/3', location: { name: 'Remote' }, content: ANGULAR_JD.replace('dashboards', 'payment flows') }] : []),
        ],
      });
    if (url.startsWith('/gh/v1/boards/missing')) return json({ error: 'not found' }, 404);
    if (url === '/lever/v0/postings/globex?mode=json')
      return json([
        { id: 'l1', text: 'Frontend Developer - Angular', hostedUrl: 'https://jobs.lever.co/globex/l1', applyUrl: 'https://jobs.lever.co/globex/l1/apply', workplaceType: 'hybrid', categories: { location: 'Bengaluru', commitment: 'Full-time' }, descriptionPlain: 'Angular, TypeScript and RxJS. 4+ years of experience.', lists: [], createdAt: Date.parse('2026-11-20') },
      ]);
    if (url === '/ashby/posting-api/job-board/acme?includeCompensation=false')
      // Acme also lists the same vacancy (same text) on Ashby under a different title -> duplicate
      return json({ jobs: [{ id: 'a1', title: 'Angular Developer (Senior)', isRemote: false, location: 'Pune', employmentType: 'FullTime', descriptionHtml: ANGULAR_JD, jobUrl: 'https://jobs.ashbyhq.com/acme/a1' }] });
    if (url.startsWith('/remotive/api/remote-jobs?search=angular'))
      return json({ jobs: [{ id: 99, url: 'https://remotive.com/remote-jobs/99', title: 'Remote Angular Engineer', company_name: 'Hooli', job_type: 'full_time', candidate_required_location: 'India', description: ANGULAR_JD.replace('Pune', 'anywhere in India') }] });
    if (url === '/job-page')
      return res.end(
        `<html><head><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'JobPosting', title: 'Angular Lead', description: ANGULAR_JD, hiringOrganization: { name: 'Umbrella' }, jobLocation: { address: { addressLocality: 'Hyderabad', addressCountry: 'IN' } }, baseSalary: { currency: 'INR', value: { minValue: 2000000, maxValue: 3000000, unitText: 'YEAR' } }, datePosted: '2026-11-28' })}</script></head></html>`,
      );
    if (url === '/expired-page')
      return res.end(`<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', title: 'Old job', description: 'Angular role', validThrough: '2020-01-01' })}</script>`);
    if (url === '/plain-page') return res.end('<html><body>No structured data</body></html>');
    if (url === '/gone') {
      res.statusCode = 410;
      return res.end('gone');
    }
    res.statusCode = 404;
    res.end('{}');
  });
  return new Promise<{ base: string; addGreenhouseJob: () => void; close: () => Promise<void> }>((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      resolve({ base, addGreenhouseJob: () => (greenhouseExtra = true), close: () => new Promise((r) => server.close(() => r())) });
    }),
  );
}

describe('Phase 4: job discovery (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fake: Awaited<ReturnType<typeof fakeSources>>;
  let alice: Client;
  let bob: Client;

  beforeAll(async () => {
    fake = await fakeSources();
    process.env['ALLOW_PRIVATE_FETCH'] = 'true';
    process.env['FEED_BASE_GREENHOUSE'] = `${fake.base}/gh`;
    process.env['FEED_BASE_LEVER'] = `${fake.base}/lever`;
    process.env['FEED_BASE_ASHBY'] = `${fake.base}/ashby`;
    process.env['FEED_BASE_REMOTIVE'] = `${fake.base}/remotive`;
    ({ app, prisma } = await createTestApp());
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    alice = await new Client(app).init();
    await alice.signup('alice@example.com');
    bob = await new Client(app).init();
    await bob.signup('bob@example.com');
    // Alice has a profile so relevance filtering and scoring have something to work with
    await alice.agent.post('/api/resumes').set('X-CSRF-Token', alice.csrf).field('consent', 'true').field('autofill', 'fill-empty').attach('file', makePdf(RESUME_LINES), 'cv.pdf');
    await alice.send('put', '/api/candidate-profile', { profile: { targetDesignation: 'Senior Angular Developer', preferredLocations: ['Pune'] } });
  });
  afterAll(async () => {
    await app.close();
    await fake.close();
    delete process.env['ALLOW_PRIVATE_FETCH'];
  });

  it('adds verified sources (token or careers URL) and rejects bad ones', async () => {
    const gh = await alice.send('post', '/api/discovery/feeds', { token: 'https://boards.greenhouse.io/acme' });
    expect(gh.status).toBe(201);
    expect(gh.body).toMatchObject({ provider: 'GREENHOUSE', token: 'acme', label: 'Acme Corp (greenhouse)', lastFound: 2 });
    expect((await alice.send('post', '/api/discovery/feeds', { provider: 'GREENHOUSE', token: 'acme' })).status).toBe(409);
    const missing = await alice.send('post', '/api/discovery/feeds', { provider: 'GREENHOUSE', token: 'missing' });
    expect(missing.status).toBe(400);
    expect(missing.body.message).toMatch(/Could not verify/);
    expect((await alice.send('post', '/api/discovery/feeds', { token: 'acme' })).status).toBe(400); // provider unknown
    expect((await alice.send('post', '/api/discovery/feeds', { provider: 'LEVER', token: '../../etc' })).status).toBe(400);
    expect((await bob.get('/api/discovery/feeds')).body).toEqual([]);
  });

  it('runs discovery: relevance filter, cross-source duplicates, scoring, re-run updates, notification', async () => {
    for (const body of [{ provider: 'GREENHOUSE', token: 'acme' }, { provider: 'LEVER', token: 'globex' }, { provider: 'ASHBY', token: 'acme', label: 'Acme Corp' }, { provider: 'REMOTIVE', token: 'angular' }]) {
      expect((await alice.send('post', '/api/discovery/feeds', body)).status).toBe(201);
    }
    const run = (await alice.send('post', '/api/discovery/run', {})).body;
    expect(run.totals).toMatchObject({ fetched: 5, relevant: 4, created: 3, duplicates: 1, errors: 0 });
    expect(run.feeds.find((f: { label: string }) => f.label.startsWith('Acme')).relevant).toBe(1); // sales job filtered out

    const list = (await alice.get('/api/jobs').expect(200)).body;
    expect(list.total).toBe(3);
    expect(list.items.every((j: { score: number | null }) => typeof j.score === 'number')).toBe(true);
    expect(list.items[0].score).toBeGreaterThanOrEqual(list.items[2].score); // sorted by score
    expect(list.items.map((j: { sourceKey: string }) => j.sourceKey).sort()).toEqual(['greenhouse', 'lever', 'remotive']);
    const remote = list.items.find((j: { sourceKey: string }) => j.sourceKey === 'remotive');
    expect(remote).toMatchObject({ companyName: 'Hooli', workMode: 'REMOTE' });

    // re-run: existing job updated, one new posting appears
    fake.addGreenhouseJob();
    const again = (await alice.send('post', '/api/discovery/run', {})).body;
    expect(again.totals.created).toBe(1);
    expect(again.totals.updated).toBeGreaterThanOrEqual(2);
    expect((await alice.get('/api/jobs')).body.total).toBe(4);

    const aliceId = (await prisma.user.findUniqueOrThrow({ where: { email: 'alice@example.com' } })).id;
    expect(await prisma.notification.count({ where: { userId: aliceId, type: 'discovery' } })).toBe(2);
    expect(await prisma.automationExecution.count({ where: { userId: aliceId, trigger: 'DISCOVERY', status: 'SUCCEEDED' } })).toBe(2);
    // the automation readiness "sources" check now passes
    const status = (await alice.get('/api/automation/status')).body;
    expect(status.readiness.find((r: { key: string }) => r.key === 'sources').passed).toBe(true);
    // bob sees none of it
    expect((await bob.get('/api/jobs')).body.total).toBe(0);
  });

  it('records source errors without failing the whole run', async () => {
    await alice.send('post', '/api/discovery/feeds', { provider: 'LEVER', token: 'globex' });
    await prisma.jobFeed.create({ data: { userId: (await prisma.user.findUniqueOrThrow({ where: { email: 'alice@example.com' } })).id, provider: 'GREENHOUSE', token: 'missing', label: 'Broken board' } });
    const run = (await alice.send('post', '/api/discovery/run', {})).body;
    expect(run.totals.errors).toBe(1);
    expect(run.feeds.find((f: { label: string }) => f.label === 'Broken board').error).toMatch(/Not found/);
    expect(run.totals.created).toBe(1);
    const feeds = (await alice.get('/api/discovery/feeds')).body;
    expect(feeds.find((f: { label: string }) => f.label === 'Broken board').lastError).toMatch(/Not found/);
  });

  it('filters, searches, shortlists and shows job details', async () => {
    await alice.send('post', '/api/discovery/feeds', { provider: 'LEVER', token: 'globex' });
    await alice.send('post', '/api/discovery/feeds', { provider: 'REMOTIVE', token: 'angular' });
    await alice.send('post', '/api/discovery/run', {});
    expect((await alice.get('/api/jobs?workMode=REMOTE')).body.total).toBe(1);
    expect((await alice.get('/api/jobs?q=globex')).body.total).toBe(1); // company falls back to the board name
    expect((await alice.get('/api/jobs?q=frontend')).body.total).toBe(1);
    expect((await alice.get('/api/jobs?source=lever')).body.total).toBe(1);
    expect((await alice.get('/api/jobs?minScore=101')).status).toBe(400);

    const id = (await alice.get('/api/jobs?source=lever')).body.items[0].id;
    const detail = (await alice.send('patch', `/api/jobs/${id}`, { shortlisted: true })).body;
    expect(detail.shortlisted).toBe(true);
    expect(detail.description).toContain('Angular, TypeScript and RxJS');
    expect(detail.match.factors).toHaveLength(6);
    expect(detail.applyUrl).toBe('https://jobs.lever.co/globex/l1/apply');
    expect((await alice.get('/api/jobs?shortlisted=true')).body.total).toBe(1);
    await bob.get(`/api/jobs/${id}`).expect(404);
    expect((await bob.send('patch', `/api/jobs/${id}`, { shortlisted: true })).status).toBe(404);
  });

  it('imports a job page by URL from published structured data', async () => {
    const r = await alice.send('post', '/api/discovery/import-url', { url: `${fake.base}/job-page` });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ title: 'Angular Lead', companyName: 'Umbrella', source: 'Job page import' });
    expect(r.body.requirements).toMatchObject({ salaryMinLpa: 20, salaryMaxLpa: 30 });

    const plain = await alice.send('post', '/api/discovery/import-url', { url: `${fake.base}/plain-page` });
    expect(plain.status).toBe(400);
    expect(plain.body.message).toMatch(/Paste job/);
    expect((await alice.send('post', '/api/discovery/import-url', { url: `${fake.base}/gone` })).body.message).toMatch(/removed/);
    expect((await alice.send('post', '/api/discovery/import-url', { url: `${fake.base}/expired-page` })).body.message).toMatch(/expired/);
    const li = await alice.send('post', '/api/discovery/import-url', { url: 'https://www.linkedin.com/jobs/view/123' });
    expect(li.status).toBe(400);
    expect(li.body.message).toMatch(/signed in/);
    expect((await alice.send('post', '/api/discovery/import-url', { url: 'ftp://example.com/x' })).status).toBe(400);
  });

  it('builds assisted searches from saved strategies and records when they are opened', async () => {
    await alice.send('post', '/api/search-presets/suggested');
    const all = (await alice.get('/api/discovery/assisted').expect(200)).body;
    const hiring = all.find((p: { query: string }) => p.query === 'Senior Angular Developer AND (Hiring OR Requirements)');
    expect(hiring.links.map((l: { platform: string }) => l.platform)).toEqual(['linkedin_posts', 'linkedin_jobs']);
    const naukri = (await alice.get('/api/discovery/assisted?platform=naukri')).body;
    expect(naukri.every((p: { links: { platform: string }[] }) => p.links.every((l) => l.platform === 'naukri'))).toBe(true);

    expect((await alice.send('post', `/api/discovery/assisted/${hiring.presetId}/opened`)).status).toBe(204);
    expect((await alice.get('/api/discovery/assisted')).body.find((p: { presetId: string }) => p.presetId === hiring.presetId).lastRunAt).not.toBeNull();
    expect((await bob.send('post', `/api/discovery/assisted/${hiring.presetId}/opened`)).status).toBe(404);

    const quick = (await alice.send('post', '/api/discovery/assisted/quick', { query: 'Angular Developer', platform: 'linkedin', filters: { workModes: ['REMOTE'] } })).body;
    expect(quick[1].url).toContain('f_WT=2');
  });

  it('attributes pasted jobs to the platform they came from', async () => {
    const r = await alice.send('post', '/api/matching/analyze', { description: 'Angular Developer\nCompany: Wayne Tech\nWe are hiring an Angular developer with RxJS and NgRx experience, 3-5 years.', source: 'linkedin' });
    expect(r.status).toBe(201);
    expect(r.body.source).toBe('LinkedIn');
    expect((await alice.get('/api/jobs?source=linkedin')).body.total).toBe(1);
  });
});

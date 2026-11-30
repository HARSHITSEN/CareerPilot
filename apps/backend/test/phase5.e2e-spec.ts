import { INestApplication } from '@nestjs/common';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { PrismaService } from '../src/prisma/prisma.service';
import { makePdf, RESUME_LINES } from './fixtures';
import { Client, createTestApp, resetDatabase } from './helpers';

const LEGIT = (company: string, extra = '') => `Angular Developer
Company: ${company}
Location: Pune (Hybrid)
We are hiring an Angular Developer with 3-6 years of experience in Angular, RxJS, NgRx and TypeScript.
- Build dashboards for our payments platform
- Write unit tests with Jasmine and Karma
- Work with designers and backend engineers
Apply through our careers page. Interview: 3 technical rounds. ${extra}`;

const SCAM = `Angular Developer - Work From Home
HR Team: Earn ₹5,000 per day! No interview required, direct joining.
Selected candidates must pay a refundable registration fee of Rs 1999 before joining.
Contact on WhatsApp only. Email hr.desk.jobs@gmail.com`;

function fakeWeb() {
  let boardHasJob = true;
  const server = http.createServer((req, res) => {
    const url = req.url ?? '';
    const json = (b: unknown, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(b));
    };
    if (url === '/live') return res.end('<html><body><h1>Angular Developer</h1><p>Apply now</p></body></html>');
    if (url === '/expired') return res.end('<html><body><p>Sorry, this job is no longer accepting applications.</p></body></html>');
    if (url === '/gone') {
      res.statusCode = 404;
      return res.end('not found');
    }
    // Greenhouse board for "orbit"
    if (url === '/gh/v1/boards/orbit') return json({ name: 'Orbit Labs' });
    if (url === '/gh/v1/boards/orbit/jobs?content=true')
      return json({ jobs: boardHasJob ? [{ id: 7, title: 'Senior Angular Developer', absolute_url: 'https://orbit.example/jobs/7', location: { name: 'Pune' }, content: LEGIT('Orbit Labs'), first_published: new Date(Date.now() - 3 * 86_400_000).toISOString() }] : [] });
    // Wikipedia + Wikidata
    if (url.startsWith('/wiki/w/rest.php/v1/search/page?q=Infosys')) return json({ pages: [{ key: 'Infosys', title: 'Infosys', description: 'Indian multinational information technology company' }] });
    if (url.startsWith('/wiki/w/rest.php/v1/search/page')) return json({ pages: [{ key: 'Orbit', title: 'Orbit', description: 'Curved path of an object in space' }] });
    if (url === '/wiki/api/rest_v1/page/summary/Infosys')
      return json({ type: 'standard', title: 'Infosys', description: 'Indian multinational IT company', extract: 'Infosys Limited is an Indian multinational technology company that provides business consulting and IT services.', wikibase_item: 'Q26810', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Infosys' } } });
    if (url === '/wd/wiki/Special:EntityData/Q26810.json')
      return json({
        entities: {
          Q26810: {
            claims: {
              P856: [{ mainsnak: { datavalue: { value: `http://127.0.0.1:${(server.address() as AddressInfo).port}/infosys-home` } } }],
              P571: [{ mainsnak: { datavalue: { value: { time: '+1981-07-02T00:00:00Z' } } } }],
              P1128: [{ mainsnak: { datavalue: { value: { amount: '+300000' } } } }, { mainsnak: { datavalue: { value: { amount: '+317240' } } } }],
              P452: [{ mainsnak: { datavalue: { value: { id: 'Q11661' } } } }],
              P159: [{ mainsnak: { datavalue: { value: { id: 'Q1355' } } } }],
            },
          },
        },
      });
    if (url.startsWith('/wd/w/api.php?action=wbgetentities')) return json({ entities: { Q11661: { labels: { en: { value: 'information technology' } } }, Q1355: { labels: { en: { value: 'Bengaluru' } } } } });
    if (url === '/infosys-home') return res.end('<html><head><meta name="description" content="Infosys is a global leader in next-generation digital services and consulting."></head></html>');
    res.statusCode = 404;
    res.end('{}');
  });
  return new Promise<{ base: string; removeBoardJob: () => void; close: () => Promise<void> }>((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      resolve({ base, removeBoardJob: () => (boardHasJob = false), close: () => new Promise((r) => server.close(() => r())) });
    }),
  );
}

describe('Phase 5: job intelligence (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let web: Awaited<ReturnType<typeof fakeWeb>>;
  let alice: Client;
  let bob: Client;
  const analyze = (c: Client, description: string, extra: object = {}) => c.send('post', '/api/matching/analyze', { description, ...extra });

  beforeAll(async () => {
    web = await fakeWeb();
    process.env['ALLOW_PRIVATE_FETCH'] = 'true';
    process.env['FEED_BASE_GREENHOUSE'] = `${web.base}/gh`;
    process.env['WIKI_BASE'] = `${web.base}/wiki`;
    process.env['WIKIDATA_BASE'] = `${web.base}/wd`;
    ({ app, prisma } = await createTestApp());
  });
  beforeEach(async () => {
    await resetDatabase(prisma);
    alice = await new Client(app).init();
    await alice.signup('alice@example.com');
    bob = await new Client(app).init();
    await bob.signup('bob@example.com');
    await alice.agent.post('/api/resumes').set('X-CSRF-Token', alice.csrf).field('consent', 'true').field('autofill', 'fill-empty').attach('file', makePdf(RESUME_LINES), 'cv.pdf');
    await alice.send('put', '/api/candidate-profile', { profile: { targetDesignation: 'Senior Angular Developer', expectedSalaryLpa: 20, currentSalaryLpa: 14 } });
  });
  afterAll(async () => {
    await app.close();
    await web.close();
  });

  describe('ghost-job verification', () => {
    it('a pasted job without a link needs verification and is not safe to auto-apply', async () => {
      const job = (await analyze(alice, LEGIT('Acme'))).body;
      const v = (await alice.get(`/api/jobs/${job.jobId}/verification`).expect(200)).body;
      expect(v).toMatchObject({ status: 'NEEDS_VERIFICATION', scamRisk: 'LOW', safeToAutoApply: false });
      expect(v.evidence.find((e: { check: string }) => e.check === 'url').result).toBe('unknown');
    });

    it('checks the job link: live, removed and expired pages', async () => {
      const live = (await analyze(alice, LEGIT('Live Co'), { url: `${web.base}/live` })).body;
      expect((await alice.get(`/api/jobs/${live.jobId}/verification`)).body.status).toBe('LIKELY_ACTIVE');
      const gone = (await analyze(alice, LEGIT('Gone Co'), { url: `${web.base}/gone` })).body;
      const gv = (await alice.get(`/api/jobs/${gone.jobId}/verification`)).body;
      expect(gv.status).toBe('CLOSED');
      expect(gv.evidence.find((e: { check: string }) => e.check === 'url').detail).toMatch(/404/);
      expect((await prisma.job.findUniqueOrThrow({ where: { id: gone.jobId } })).status).toBe('ARCHIVED');
      const exp = (await analyze(alice, LEGIT('Expired Co'), { url: `${web.base}/expired` })).body;
      expect((await alice.get(`/api/jobs/${exp.jobId}/verification`)).body.status).toBe('EXPIRED');
    });

    it('does not try to read sign-in sites; says so honestly', async () => {
      const job = (await analyze(alice, LEGIT('Wayne Tech'), { url: 'https://www.linkedin.com/jobs/view/123', source: 'linkedin' })).body;
      const v = (await alice.get(`/api/jobs/${job.jobId}/verification`)).body;
      const url = v.evidence.find((e: { check: string }) => e.check === 'url');
      expect(url.result).toBe('unknown');
      expect(url.detail).toMatch(/requires signing in/);
    });

    it('flags scams with the exact triggering text and blocks automation', async () => {
      const job = (await analyze(alice, SCAM)).body;
      const v = (await alice.get(`/api/jobs/${job.jobId}/verification`)).body;
      expect(v.status).toBe('SUSPICIOUS');
      expect(v.scamRisk).toBe('CRITICAL');
      expect(v.safeToAutoApply).toBe(false);
      expect(v.scamSignals.find((s: { key: string }) => s.key === 'fee').excerpt).toContain('registration fee');
      expect(v.scamSignals.map((s: { key: string }) => s.key)).toEqual(expect.arrayContaining(['no_interview', 'messaging_only', 'personal_email', 'easy_money']));
    });

    it('official-board jobs are verified, then marked closed when the company removes them', async () => {
      await alice.send('post', '/api/discovery/feeds', { provider: 'GREENHOUSE', token: 'orbit' });
      await alice.send('post', '/api/discovery/run', {});
      const jobId = (await alice.get('/api/jobs')).body.items[0].id;
      const v = (await alice.get(`/api/jobs/${jobId}/verification`)).body;
      expect(v).toMatchObject({ status: 'VERIFIED', scamRisk: 'LOW', safeToAutoApply: true });
      expect(v.evidence.find((e: { check: string }) => e.check === 'official_board').result).toBe('pass');

      web.removeBoardJob();
      await alice.send('post', '/api/discovery/run', {});
      const after = (await alice.get(`/api/jobs/${jobId}/verification`)).body;
      expect(after.status).toBe('CLOSED');
      expect(after.reasons.join(' ')).toMatch(/removed this job/);
    });

    it('overrides need a reason and confirmation, keep evidence, and are isolated', async () => {
      const job = (await analyze(alice, LEGIT('Acme'))).body;
      expect((await alice.send('post', `/api/jobs/${job.jobId}/verification/override`, { status: 'VERIFIED', reason: 'Called HR' })).status).toBe(400); // no confirm
      expect((await alice.send('post', `/api/jobs/${job.jobId}/verification/override`, { status: 'VERIFIED', reason: 'ok', confirm: true })).status).toBe(400); // reason too short
      const o = await alice.send('post', `/api/jobs/${job.jobId}/verification/override`, { status: 'VERIFIED', reason: 'Confirmed by phone with the hiring manager', confirm: true });
      expect(o.status).toBe(200);
      expect(o.body).toMatchObject({ status: 'VERIFIED', overriddenByUser: true });
      expect(o.body.evidence.length).toBeGreaterThan(0);
      expect((await bob.send('post', `/api/jobs/${job.jobId}/verification/override`, { status: 'CLOSED', reason: 'not mine at all', confirm: true })).status).toBe(400);
      await bob.get(`/api/jobs/${job.jobId}/verification`).expect(200).expect((r) => expect(r.body).toEqual({}));
      expect((await bob.get('/api/verification')).body).toEqual([]);
    });

    it('lists by status and verifies pending jobs in bulk', async () => {
      await analyze(alice, LEGIT('Acme'));
      await analyze(alice, SCAM);
      const all = (await alice.get('/api/verification').expect(200)).body;
      expect(all).toHaveLength(2);
      expect((await alice.get('/api/verification?status=SUSPICIOUS')).body).toHaveLength(1);
      // make one stale, then bulk re-verify it
      await prisma.jobVerification.updateMany({ data: { checkedAt: new Date(Date.now() - 2 * 86_400_000) } });
      const run = (await alice.send('post', '/api/verification/run')).body;
      expect(run.checked).toBe(2);
    });
  });

  describe('company intelligence', () => {
    it('researches a company from Wikipedia/Wikidata/website with sources for every fact', async () => {
      await analyze(alice, LEGIT('Infosys'));
      const list = (await alice.get('/api/companies').expect(200)).body;
      const infosys = list.find((c: { name: string }) => c.name === 'Infosys');
      expect(infosys.jobCount).toBe(1);
      const before = (await alice.get(`/api/companies/${infosys.id}`)).body;
      expect(before.overview).toMatchObject({ value: null, source: null }); // insufficient data until researched

      const c = (await alice.send('post', `/api/companies/${infosys.id}/research`, {})).body;
      expect(c.overview).toMatchObject({ source: 'Wikipedia', sourceUrl: 'https://en.wikipedia.org/wiki/Infosys', confidence: 'medium' });
      expect(c.overview.value).toContain('Indian multinational');
      expect(c.industry).toMatchObject({ value: 'information technology', source: 'Wikidata' });
      expect(c.headquarters.value).toBe('Bengaluru');
      expect(c.foundedYear.value).toBe(1981);
      expect(c.employeeCount.value).toBe(317240);
      expect(c.website.source).toBe('Wikidata');
      expect(c.overview.retrievedAt).not.toBeNull();
    });

    it('never attaches an unrelated Wikipedia page', async () => {
      await analyze(alice, LEGIT('Orbit Labs'));
      const id = (await alice.get('/api/companies')).body[0].id;
      const c = (await alice.send('post', `/api/companies/${id}/research`, {})).body;
      expect(c.overview.value).toBeNull(); // "Orbit" (physics) is not a business
      expect(c.wikipediaUrl).toBeNull();
    });

    it('stores user-cited reviews, risk notes and salaries privately', async () => {
      await analyze(alice, LEGIT('Acme'));
      await analyze(bob, LEGIT('Acme'));
      const id = (await alice.get('/api/companies')).body[0].id;
      expect((await alice.send('post', `/api/companies/${id}/reviews`, { source: 'Glassdoor', rating: 4 })).status).toBe(400); // link required
      await alice.send('post', `/api/companies/${id}/reviews`, { source: 'Glassdoor', sourceUrl: 'https://www.glassdoor.co.in/Reviews/acme', rating: 4.2, category: 'review', summary: 'Good learning culture' });
      await alice.send('post', `/api/companies/${id}/reviews`, { source: 'AmbitionBox', sourceUrl: 'https://www.ambitionbox.com/reviews/acme', rating: 3.6 });
      const withRisk = (await alice.send('post', `/api/companies/${id}/reviews`, { source: 'Economic Times', sourceUrl: 'https://economictimes.example/acme-layoffs', category: 'risk', summary: 'Reported layoffs in 2025' })).body;
      expect(withRisk.reviews).toHaveLength(2);
      expect(withRisk.riskNotes).toHaveLength(1);
      expect(withRisk.averageCitedRating).toBe(3.9);
      const sal = (await alice.send('post', `/api/companies/${id}/salaries`, { role: 'Angular Developer', minLpa: 12, maxLpa: 18, source: 'AmbitionBox', sourceUrl: 'https://www.ambitionbox.com/salaries/acme' })).body;
      expect(sal.salaries.find((s: { source: string }) => s.source === 'AmbitionBox')).toMatchObject({ minLpa: 12, maxLpa: 18 });
      expect((await alice.send('post', `/api/companies/${id}/salaries`, { role: 'X', minLpa: 20, maxLpa: 10, source: 'S', sourceUrl: 'https://s.example' })).status).toBe(400);

      // bob sees the same public company but none of alice's citations
      const bobView = (await bob.get(`/api/companies/${id}`).expect(200)).body;
      expect(bobView.reviews).toEqual([]);
      expect(bobView.salaries.filter((s: { id: string | null }) => s.id)).toEqual([]);
      expect((await bob.send('delete', `/api/companies/${id}/reviews/${withRisk.reviews[0].id}`)).status).toBe(404);
    });

    it("hides companies the user has no connection to", async () => {
      await analyze(alice, LEGIT('Secret Startup'));
      const id = (await alice.get('/api/companies')).body[0].id;
      await bob.get(`/api/companies/${id}`).expect(404);
      expect((await bob.get('/api/companies')).body).toEqual([]);
    });
  });

  describe('salary intelligence', () => {
    it('reports insufficient data until enough real postings exist, then statistics with samples', async () => {
      await analyze(alice, LEGIT('A1', 'CTC 14-20 LPA'));
      let m = (await alice.get('/api/salary/market?role=Angular%20Developer').expect(200)).body;
      expect(m).toMatchObject({ sampleSize: 1, insufficientData: true, medianLpa: null });
      await analyze(alice, LEGIT('A2', 'CTC 16-22 LPA'));
      await analyze(alice, LEGIT('A3', 'CTC 18-26 LPA'));
      m = (await alice.get('/api/salary/market?role=Angular%20Developer').expect(200)).body;
      expect(m).toMatchObject({ sampleSize: 3, insufficientData: false, minLpa: 14, maxLpa: 26, medianLpa: 19 });
      expect(m.samples).toHaveLength(3);
      expect((await bob.get('/api/salary/market?role=Angular%20Developer')).body.sampleSize).toBe(0);
    });

    it('calculates take-home with stated assumptions and compares offers', async () => {
      const t = (await alice.send('post', '/api/salary/take-home', { ctcLpa: 12 })).body;
      expect(t.inHandMonthly).toBe(87800);
      expect(t.assumptions.length).toBeGreaterThan(5);
      expect((await alice.send('post', '/api/salary/take-home', { ctcLpa: -1 })).status).toBe(400);
      const cmp = (await alice.send('post', '/api/salary/compare', { offers: [{ label: 'Acme', ctcLpa: 18, variablePercent: 10 }, { label: 'Globex', ctcLpa: 17, joiningBonus: 100000 }] })).body;
      expect(cmp).toHaveLength(2);
      expect(cmp[1].firstYearCash).toBe(cmp[1].takeHome.inHandAnnual + 100000);
    });

    it('gives negotiation guidance from the profile, market and job match', async () => {
      const job = (await analyze(alice, LEGIT('Acme', 'CTC 18-24 LPA'))).body;
      const a = (await alice.send('post', '/api/salary/negotiate', { offerLpa: 18, jobId: job.jobId })).body;
      expect(a.suggestedCounterLpa).toBeGreaterThan(18);
      expect(a.suggestedCounterLpa).toBeLessThanOrEqual(23.5);
      expect(a.script).toContain('Acme');
      expect(a.disclaimer).toMatch(/not a guarantee/);
      expect((await bob.send('post', '/api/salary/negotiate', { offerLpa: 18, jobId: job.jobId })).status).toBe(404);
    });
  });
});

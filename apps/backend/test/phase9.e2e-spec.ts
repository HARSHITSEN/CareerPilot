import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { makePdf, RESUME_LINES } from './fixtures';
import { Client, createTestApp, resetDatabase } from './helpers';

const JD = (title: string, company: string, skills: string) => `${title}
Company: ${company}
Location: Pune
Requirements: ${skills}. 3-6 years of experience.`;

describe('Phase 9: career intelligence (e2e)', () => {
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
    await alice.signup('alice@example.com', 'CorrectHorse42', 'Alice Mehta');
    bob = await new Client(app).init();
    await bob.signup('bob@example.com');
    await alice.agent.post('/api/resumes').set('X-CSRF-Token', alice.csrf).field('consent', 'true').field('autofill', 'fill-empty').attach('file', makePdf(RESUME_LINES), 'cv.pdf');
  });
  afterAll(async () => {
    await app.close();
  });

  const analyze = (c: Client, d: string) => c.send('post', '/api/matching/analyze', { description: d });

  it('skill gaps need enough data, then rank what jobs ask for that the profile lacks', async () => {
    await analyze(alice, JD('Angular Developer', 'Orbit Labs', 'Angular, Docker, AWS'));
    const few = (await alice.get('/api/career/skill-gaps').expect(200)).body;
    expect(few).toMatchObject({ insufficientData: true, gaps: [] });

    await analyze(alice, JD('Frontend Engineer', 'Globex', 'Angular, Docker, GraphQL'));
    await analyze(alice, JD('UI Developer', 'Initech', 'TypeScript, Docker, AWS'));
    const r = (await alice.get('/api/career/skill-gaps')).body;
    expect(r.insufficientData).toBe(false);
    expect(r.analyzedJobs).toBe(3);
    const names = r.gaps.map((g: { skill: string }) => g.skill);
    expect(names[0]).toBe('Docker');
    expect(names).toContain('AWS');
    expect(names).not.toContain('Angular'); // on the resume
    expect(r.gaps[0].exampleJobs.length).toBe(3);
    expect((await bob.get('/api/career/skill-gaps')).body.analyzedJobs).toBe(0);
  });

  it('learning roadmap: weekly plan with official resources and progress tracking', async () => {
    const weeks = (await alice.send('post', '/api/career/roadmap', { skills: ['Docker', 'AWS'] })).body;
    expect(weeks).toHaveLength(2);
    expect(weeks[0]).toMatchObject({ title: 'Week 1: Docker', skill: 'Docker', progress: 0 });
    expect(weeks[0].items.find((i: { kind: string }) => i.kind === 'learn').url).toBe('https://docs.docker.com/get-started/');
    let w = weeks[0];
    for (const it of w.items) w = (await alice.send('patch', `/api/career/roadmap/${w.id}/items/${it.id}`, { done: true })).body;
    expect(w).toMatchObject({ progress: 100, status: 'COMPLETED' });
    // a new plan keeps weeks with progress and replaces untouched ones
    const again = (await alice.send('post', '/api/career/roadmap', { skills: ['GraphQL'] })).body;
    expect(again.map((x: { skill: string }) => x.skill)).toEqual(['Docker', 'GraphQL']);
    expect((await bob.send('patch', `/api/career/roadmap/${w.id}/items/${w.items[0].id}`, { done: false })).status).toBe(404);
    expect((await alice.send('post', '/api/career/roadmap', { skills: [] })).status).toBe(400);
  });

  it('referrals: browser search links, drafted message from verified facts, status history, isolation', async () => {
    const job = (await analyze(alice, JD('Senior Angular Developer', 'Orbit Labs', 'Angular, RxJS'))).body;
    const s = (await alice.get(`/api/referrals/search?jobId=${job.jobId}`)).body;
    expect(s.links[0].url).toContain('linkedin.com/search/results/people/?keywords=Orbit%20Labs');
    expect((await bob.get(`/api/referrals/search?jobId=${job.jobId}`)).status).toBe(404);

    expect((await alice.send('post', '/api/referrals', { contactName: 'Priya', profileUrl: 'javascript:alert(1)' })).status).toBe(400);
    const r = (await alice.send('post', '/api/referrals', { contactName: 'Priya Sharma', contactTitle: 'Staff Engineer', jobId: job.jobId, source: 'LinkedIn' })).body;
    expect(r).toMatchObject({ status: 'IDENTIFIED', companyName: 'Orbit Labs', jobTitle: 'Senior Angular Developer' });
    const d = (await alice.send('post', `/api/referrals/${r.id}/draft`)).body;
    expect(d.status).toBe('MESSAGE_DRAFTED');
    expect(d.messageDraft).toContain('Hi Priya,');
    expect(d.messageDraft).toContain('Senior Angular Developer role');
    expect(d.messageDraft).toContain('Angular');
    const sent = (await alice.send('patch', `/api/referrals/${r.id}`, { status: 'REQUESTED' })).body;
    expect(sent.sentAt).not.toBeNull();
    const done = (await alice.send('patch', `/api/referrals/${r.id}`, { status: 'REFERRED' })).body;
    expect(done.respondedAt).not.toBeNull();
    expect((await bob.get('/api/referrals')).body).toEqual([]);
    expect((await bob.send('delete', `/api/referrals/${r.id}`)).status).toBe(404);
  });

  it('analytics report: funnel, honest nulls for small samples, CSV', async () => {
    const empty = (await alice.get('/api/analytics/report').expect(200)).body;
    expect(empty.funnel).toMatchObject({ applied: 0, responseRate: null });
    expect(empty.weekly).toHaveLength(12);
    expect(empty.weeklyReport.join(' ')).toMatch(/No applications marked as applied yet/);

    const ids: string[] = [];
    for (const c of ['A Co', 'B Co', 'C Co', 'D Co']) {
      const job = (await analyze(alice, JD('Angular Developer', c, 'Angular, Docker'))).body;
      ids.push((await alice.send('post', '/api/applications', { jobId: job.jobId, stage: 'APPLIED' })).body.id);
    }
    await alice.send('post', `/api/applications/${ids[0]}/stage`, { stage: 'RESPONSE_RECEIVED' });
    await alice.send('post', `/api/applications/${ids[1]}/stage`, { stage: 'INTERVIEW_SCHEDULED' });
    const r = (await alice.get('/api/analytics/report')).body;
    expect(r.funnel).toMatchObject({ applied: 4, responded: 2, interviewing: 1, responseRate: 50, interviewRate: 25 });
    expect(r.medianDaysToResponse).toBe(0);
    expect(r.byPlatform[0]).toMatchObject({ label: 'Added by you', applications: 4, responseRate: 50 });
    expect(r.weekly[11].applied).toBe(4);
    const csv = await alice.get('/api/analytics/report.csv').expect(200);
    expect(csv.text).toContain('Platform,Added by you,4,2,1,0,50,25');
    expect((await bob.get('/api/analytics/report')).body.funnel.applied).toBe(0);
  });
});

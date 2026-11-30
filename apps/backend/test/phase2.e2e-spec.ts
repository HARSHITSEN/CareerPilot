import { INestApplication } from '@nestjs/common';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { AppConfigService } from '../src/config/app-config.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { makeDocx, makePdf, RESUME_LINES } from './fixtures';
import { Client, createTestApp, resetDatabase } from './helpers';

describe('Phase 2: resumes, candidate profile, preferences, presets (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let alice: Client;
  let bob: Client;

  const upload = (c: Client, name: string, buf: Buffer, consent = true) =>
    c.agent.post('/api/resumes').set('X-CSRF-Token', c.csrf).field('consent', String(consent)).attach('file', buf, name);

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

  describe('resume upload & parsing', () => {
    it('parses a real PDF, makes it master, records consent and notifies', async () => {
      const res = await upload(alice, 'Arjun CV.pdf', makePdf(RESUME_LINES));
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ fileName: 'Arjun CV.pdf', parseStatus: 'PARSED', isMaster: true, mimeType: 'application/pdf' });
      expect(res.body.parsed.contact).toMatchObject({ name: 'Arjun Mehta', email: 'arjun.mehta@example.com' });
      expect(res.body.parsed.skills).toEqual(expect.arrayContaining(['Angular', 'TypeScript', 'RxJS', 'NgRx']));
      expect(res.body.parsed.experiences).toHaveLength(2);
      expect(res.body.parsed.experiences[0]).toMatchObject({ company: 'Nimbus Tech', startDate: '2021-03', isCurrent: true });
      expect(res.body.parsed.educations[0].institution).toContain('Pune University');

      const aliceId = (await prisma.user.findUniqueOrThrow({ where: { email: 'alice@example.com' } })).id;
      expect(await prisma.userConsent.count({ where: { userId: aliceId, type: 'RESUME_PROCESSING', granted: true } })).toBe(1);
      expect(await prisma.notification.count({ where: { userId: aliceId, type: 'resume' } })).toBe(1);

      // the automation readiness "resume" check now passes
      const status = await alice.get('/api/automation/status').expect(200);
      expect(status.body.readiness.find((r: { key: string }) => r.key === 'resume').passed).toBe(true);
    });

    it('parses a real DOCX', async () => {
      const res = await upload(alice, 'resume.docx', await makeDocx(RESUME_LINES));
      expect(res.status).toBe(201);
      expect(res.body.parseStatus).toBe('PARSED');
      expect(res.body.parsed.contact.email).toBe('arjun.mehta@example.com');
      expect(res.body.parsed.experiences.length).toBe(2);
    });

    it('validates by content, size, consent and duplicates', async () => {
      expect((await upload(alice, 'cv.pdf', makePdf(RESUME_LINES), false)).status).toBe(400);
      expect((await upload(alice, 'cv.pdf', Buffer.from('just text pretending to be a pdf'))).status).toBe(400);
      expect((await upload(alice, 'cv.doc', Buffer.from('legacy'))).status).toBe(400);
      expect((await upload(alice, 'evil.exe', Buffer.from('MZ\x90\x00'))).status).toBe(400);
      expect((await upload(alice, 'cv.docx', makePdf(RESUME_LINES))).status).toBe(400); // pdf bytes, docx name
      expect((await upload(alice, 'big.pdf', Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(5 * 1024 * 1024 + 10)]))).status).toBe(413);
      const pdf = makePdf(RESUME_LINES);
      expect((await upload(alice, 'a.pdf', pdf)).status).toBe(201);
      expect((await upload(alice, 'a-copy.pdf', pdf)).status).toBe(409);
    });

    it('records a failed parse honestly for a PDF without text', async () => {
      const res = await upload(alice, 'scan.pdf', makePdf([]));
      expect(res.status).toBe(201);
      expect(res.body.parseStatus).toBe('FAILED');
      expect(res.body.parseError).toMatch(/No readable text/);
      expect(res.body.parsed).toBeNull();
    });

    it('sanitises file names and stores files under random names', async () => {
      const res = await upload(alice, '../../etc/<passwd>.pdf', makePdf(RESUME_LINES));
      expect(res.status).toBe(201);
      expect(res.body.fileName).toBe('_passwd_.pdf');
      const row = await prisma.resume.findUniqueOrThrow({ where: { id: res.body.id } });
      expect(row.storagePath).toMatch(/^resumes[\\/]\w+[\\/][0-9a-f-]{36}\.pdf$/);
    });

    it('isolates resumes between users', async () => {
      const id = (await upload(alice, 'a.pdf', makePdf(RESUME_LINES))).body.id as string;
      await bob.get(`/api/resumes/${id}`).expect(404);
      await bob.get(`/api/resumes/${id}/file`).expect(404);
      expect((await bob.send('delete', `/api/resumes/${id}`)).status).toBe(404);
      expect((await bob.send('post', `/api/resumes/${id}/master`)).status).toBe(404);
      expect((await bob.get('/api/resumes').expect(200)).body).toEqual([]);
    });

    it('downloads the original bytes, switches master, and deletes files from disk', async () => {
      const pdf = makePdf(RESUME_LINES);
      const first = (await upload(alice, 'first.pdf', pdf)).body;
      const second = (await upload(alice, 'second.docx', await makeDocx(RESUME_LINES))).body;
      expect(second.isMaster).toBe(false);

      const dl = await alice.get(`/api/resumes/${first.id}/file`).buffer(true).parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
      expect(dl.status).toBe(200);
      expect(Buffer.compare(dl.body as Buffer, pdf)).toBe(0);
      expect(dl.headers['content-disposition']).toContain('first.pdf');

      const listed = (await alice.send('post', `/api/resumes/${second.id}/master`)).body;
      expect(listed.find((r: { id: string }) => r.id === second.id).isMaster).toBe(true);
      expect(listed.find((r: { id: string }) => r.id === first.id).isMaster).toBe(false);

      const storageRoot = app.get(AppConfigService).storageRoot;
      const row = await prisma.resume.findUniqueOrThrow({ where: { id: second.id } });
      const abs = path.join(storageRoot, row.storagePath);
      expect(existsSync(abs)).toBe(true);
      const after = (await alice.send('delete', `/api/resumes/${second.id}`)).body;
      expect(existsSync(abs)).toBe(false);
      expect(after).toHaveLength(1);
      expect(after[0].isMaster).toBe(true); // remaining resume promoted
    });
  });

  describe('auto-fill profile from resume', () => {
    const uploadAuto = (c: Client, name: string, buf: Buffer, autofill: string) =>
      c.agent.post('/api/resumes').set('X-CSRF-Token', c.csrf).field('consent', 'true').field('autofill', autofill).attach('file', buf, name);

    it('fills every profile section from the resume on upload', async () => {
      const res = await uploadAuto(alice, 'cv.pdf', makePdf(RESUME_LINES), 'fill-empty');
      expect(res.status).toBe(201);
      expect(res.body.autofilled).toBe(true);
      const p = (await alice.get('/api/candidate-profile').expect(200)).body;
      // signup name "Alice" is kept in fill-empty mode; empty fields come from the resume
      expect(p.profile).toMatchObject({ fullName: 'Alice', phone: '+91 91234 56789', currentDesignation: 'Angular Developer', currentCompany: 'Nimbus Tech' });
      expect(p.profile.totalExperienceMonths).toBeGreaterThan(90);
      expect(p.skills.map((s: { name: string }) => s.name)).toEqual(expect.arrayContaining(['Angular', 'TypeScript', 'RxJS', 'NgRx']));
      expect(p.experiences.map((e: { company: string }) => e.company)).toEqual(['Nimbus Tech', 'PixelWorks']);
      expect(p.educations[0]).toMatchObject({ institution: 'Pune University', degree: 'B.E.', fieldOfStudy: 'Information Technology' });
      // bob is untouched
      expect((await bob.get('/api/candidate-profile')).body.experiences).toEqual([]);
    });

    it('overwrite mode replaces filled fields; fill-empty keeps them; skills are never dropped', async () => {
      await alice.send('put', '/api/candidate-profile', { profile: { currentCompany: 'My Own Co', phone: '+91 90000 00000' }, skills: [{ name: 'Figma' }] });
      const id = (await upload(alice, 'cv.pdf', makePdf(RESUME_LINES))).body.id as string;

      expect((await alice.send('post', `/api/resumes/${id}/autofill`, { mode: 'fill-empty' })).status).toBe(204);
      let p = (await alice.get('/api/candidate-profile')).body;
      expect(p.profile).toMatchObject({ currentCompany: 'My Own Co', phone: '+91 90000 00000', currentDesignation: 'Angular Developer' });
      expect(p.skills.map((s: { name: string }) => s.name)).toContain('Figma');

      expect((await alice.send('post', '/api/resumes/autofill-from-master', { mode: 'overwrite' })).status).toBe(204);
      p = (await alice.get('/api/candidate-profile')).body;
      expect(p.profile).toMatchObject({ currentCompany: 'Nimbus Tech', phone: '+91 91234 56789', fullName: 'Arjun Mehta' });
      expect(p.skills.map((s: { name: string }) => s.name)).toContain('Figma');
    });

    it('validates the mode, ownership, and parse state', async () => {
      expect((await alice.send('post', '/api/resumes/autofill-from-master', { mode: 'fill-empty' })).status).toBe(400); // no resume
      const id = (await upload(alice, 'cv.pdf', makePdf(RESUME_LINES))).body.id as string;
      expect((await alice.send('post', `/api/resumes/${id}/autofill`, { mode: 'everything' })).status).toBe(400);
      expect((await bob.send('post', `/api/resumes/${id}/autofill`, { mode: 'overwrite' })).status).toBe(404);
      const failed = (await upload(alice, 'scan.pdf', makePdf([]))).body.id as string;
      expect((await alice.send('post', `/api/resumes/${failed}/autofill`, { mode: 'overwrite' })).status).toBe(400);
      expect((await uploadAuto(alice, 'x.pdf', makePdf(RESUME_LINES.concat(['extra'])), 'sometimes')).status).toBe(400);
    });
  });

  describe('candidate profile', () => {
    const profileBody = {
      profile: { targetDesignation: 'Senior Angular Developer', currentDesignation: 'Angular Developer', expectedSalaryLpa: 24.5, preferredLocations: ['Pune', 'Remote'], preferredWorkModes: ['REMOTE', 'HYBRID'] },
      skills: [{ name: 'angular' }, { name: 'Angular' }, { name: 'html5' }, { name: 'TypeScript' }, { name: 'RxJS' }, { name: 'NgRx' }],
      experiences: [
        { company: 'Nimbus Tech', title: 'Angular Developer', location: null, startDate: '2021-03', endDate: null, isCurrent: true, description: null, responsibilities: ['Built dashboards', ' ', 'Built dashboards'] },
        { company: 'PixelWorks', title: 'Frontend Developer', location: 'Pune', startDate: '2018-07', endDate: '2021-02', isCurrent: false, description: null, responsibilities: [] },
      ],
      educations: [{ institution: 'Pune University', degree: 'B.E.', fieldOfStudy: 'IT', startDate: '2014-07', endDate: '2018-05', grade: '8.1' }],
      projects: [{ name: 'Expense Tracker', description: null, technologies: ['Angular'], url: 'https://github.com/arjun/expense' }],
      certifications: [{ name: 'AWS Cloud Practitioner', issuer: 'AWS', issuedAt: '2022-01', credentialUrl: null }],
    };

    it('saves sections, canonicalises and confirms skills, and derives total experience', async () => {
      const res = await alice.send('put', '/api/candidate-profile', profileBody);
      expect(res.status).toBe(200);
      expect(res.body.skills.map((s: { name: string }) => s.name).sort()).toEqual(['Angular', 'HTML', 'NgRx', 'RxJS', 'TypeScript']);
      expect(res.body.skills.every((s: { verified: boolean }) => s.verified)).toBe(true);
      expect(res.body.experiences[0]).toMatchObject({ company: 'Nimbus Tech', isCurrent: true, endDate: null, responsibilities: ['Built dashboards'] });
      expect(res.body.profile.totalExperienceMonths).toBeGreaterThanOrEqual(31 + 68);
      expect(res.body.profile.expectedSalaryLpa).toBe(24.5);
      expect(res.body.completeness.score).toBeGreaterThan(60);
      expect(res.body.completeness.missing).toContain('Phone number');

      // bob unaffected
      expect((await bob.get('/api/candidate-profile').expect(200)).body.skills).toEqual([]);
    });

    it('replaces only the sections that are sent', async () => {
      await alice.send('put', '/api/candidate-profile', profileBody);
      const res = await alice.send('put', '/api/candidate-profile', { skills: [{ name: 'Vue' }] });
      expect(res.body.skills.map((s: { name: string }) => s.name)).toEqual(['Vue.js']);
      expect(res.body.experiences).toHaveLength(2);
    });

    it('rejects invalid data', async () => {
      const bad = (body: object) => alice.send('put', '/api/candidate-profile', body).then((r) => r.status);
      expect(await bad({ experiences: [{ ...profileBody.experiences[1], startDate: '2021-05', endDate: '2020-01' }] })).toBe(400);
      expect(await bad({ experiences: [{ ...profileBody.experiences[1], startDate: '2021-13' }] })).toBe(400);
      expect(await bad({ experiences: [{ ...profileBody.experiences[1], startDate: '2999-01', endDate: null, isCurrent: true }] })).toBe(400);
      expect(await bad({ projects: [{ ...profileBody.projects[0], url: 'javascript:alert(1)' }] })).toBe(400);
      expect(await bad({ skills: [{ name: '' }] })).toBe(400);
      expect(await bad({ profile: { expectedSalaryLpa: -1 } })).toBe(400);
      expect(await bad({ profile: { preferredWorkModes: ['MARS'] } })).toBe(400);
      expect(await bad({ unknownSection: [] })).toBe(400);
    });

    it("cannot reference another user's resume as the source", async () => {
      const bobResume = (await upload(bob, 'b.pdf', makePdf(RESUME_LINES))).body.id;
      expect((await alice.send('put', '/api/candidate-profile', { skills: [{ name: 'Angular' }], sourceResumeId: bobResume })).status).toBe(400);
    });

    it('completes onboarding', async () => {
      expect((await alice.get('/api/auth/me')).body.user.onboardingCompleted).toBe(false);
      expect((await alice.send('post', '/api/candidate-profile/onboarding/complete')).status).toBe(204);
      expect((await alice.get('/api/auth/me')).body.user.onboardingCompleted).toBe(true);
    });
  });

  describe('job preferences & filters', () => {
    it('updates preferences with validation', async () => {
      const ok = await alice.send('put', '/api/preferences', { targetTitles: ['Angular Developer', 'Angular Developer', ' '], minSalaryLpa: 15, maxSalaryLpa: 30, workModes: ['REMOTE'], cities: ['Pune'] });
      expect(ok.status).toBe(200);
      expect(ok.body.targetTitles).toEqual(['Angular Developer']);
      expect(ok.body.matchWeights).toEqual({ skills: 35, experience: 25, responsibilities: 15, education: 10, location: 10, salary: 5 });
      expect((await alice.send('put', '/api/preferences', { minSalaryLpa: 40 })).status).toBe(400); // > max 30
      expect((await alice.send('put', '/api/preferences', { matchWeights: { skills: 50, experience: 50, responsibilities: 10, education: 0, location: 0, salary: 0 } })).status).toBe(400);
      expect((await alice.send('put', '/api/preferences', { matchWeights: { skills: 40, experience: 20, responsibilities: 15, education: 10, location: 10, salary: 5 } })).status).toBe(200);
    });

    it('derives default filters from the profile when preferences are empty', async () => {
      await alice.send('put', '/api/candidate-profile', { profile: { targetDesignation: 'Angular Developer', totalExperienceMonths: 60, preferredLocations: ['Bengaluru'], noticePeriodDays: 30 }, skills: [{ name: 'Angular' }] });
      const f = (await alice.get('/api/preferences/default-filters').expect(200)).body;
      expect(f).toMatchObject({ titles: ['Angular Developer'], cities: ['Bengaluru'], skills: ['Angular'], minExperienceMonths: 36, maxExperienceMonths: 84, noticePeriodDays: 30, fresher: false });
    });
  });

  describe('search presets', () => {
    it('creates, updates, enforces unique names and single default', async () => {
      const a = await alice.send('post', '/api/search-presets', { name: 'Hiring posts', platform: 'linkedin', query: 'Angular Developer AND (Hiring OR Requirements)', isDefault: true, filters: { workModes: ['REMOTE'], postedWithinDays: 7 } });
      expect(a.status).toBe(201);
      expect(a.body.filters).toMatchObject({ workModes: ['REMOTE'], postedWithinDays: 7 });
      expect((await alice.send('post', '/api/search-presets', { name: 'Hiring posts', query: 'x' })).status).toBe(409);
      const b = await alice.send('post', '/api/search-presets', { name: 'Naukri', platform: 'naukri', query: 'Angular', isDefault: true });
      const list = (await alice.get('/api/search-presets')).body;
      expect(list.filter((p: { isDefault: boolean }) => p.isDefault).map((p: { id: string }) => p.id)).toEqual([b.body.id]);
      expect((await alice.send('post', '/api/search-presets', { name: 'bad', query: 'x', filters: { postedWithinDays: 500 } })).status).toBe(400);
      expect((await alice.send('post', '/api/search-presets', { name: 'bad', platform: 'myspace', query: 'x' })).status).toBe(400);
    });

    it('adds suggested LinkedIn hiring-post strategies for the target role', async () => {
      expect((await alice.send('post', '/api/search-presets/suggested')).status).toBe(400); // no target yet
      await alice.send('put', '/api/candidate-profile', { profile: { targetDesignation: 'Angular Developer' } });
      const list = (await alice.send('post', '/api/search-presets/suggested')).body;
      expect(list.map((p: { query: string }) => p.query)).toContain('Angular Developer AND (Hiring OR Requirements)');
      const again = (await alice.send('post', '/api/search-presets/suggested')).body;
      expect(again).toHaveLength(list.length); // idempotent
    });

    it('isolates presets between users', async () => {
      const id = (await alice.send('post', '/api/search-presets', { name: 'Mine', query: 'Angular' })).body.id;
      expect((await bob.send('delete', `/api/search-presets/${id}`)).status).toBe(404);
      expect((await bob.send('put', `/api/search-presets/${id}`, { name: 'Stolen', query: 'x' })).status).toBe(404);
      expect((await bob.get('/api/search-presets')).body).toEqual([]);
    });
  });
});

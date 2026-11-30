import { DEFAULT_MATCH_WEIGHTS } from '@careerpilot/shared-types';
import { extractRequirements, findSalary } from './job-text';
import { CandidateFacts, educationLevelOf, lexicalCosine, scoreMatch, titleAlignment } from './match-engine';

const JD = `Senior Angular Developer
Company: Nimbus Fintech
Location: Pune (Hybrid)

We are looking for a Senior Angular Developer with 5-8 years of experience.

Responsibilities:
- Build and maintain enterprise dashboards using Angular and RxJS
- Own state management with NgRx and improve performance
- Write unit tests with Jasmine and Karma

Requirements:
- Strong TypeScript, HTML5, SCSS
- Bachelor's degree in Computer Science or equivalent

Nice to have:
- Experience with Node.js and Docker

CTC: 18-28 LPA. Immediate joiners preferred.`;

const candidate: CandidateFacts = {
  skills: ['Angular', 'TypeScript', 'RxJS', 'NgRx', 'HTML', 'SCSS', 'Jasmine', 'Karma', 'Git'],
  totalExperienceMonths: 76,
  titles: ['Angular Developer', 'Senior Angular Developer'],
  experienceText: 'Built enterprise dashboards with Angular and RxJS. Introduced NgRx store, improved performance. Wrote unit tests with Jasmine.',
  educationLevel: 'bachelor',
  preferredLocations: ['Pune', 'Bengaluru'],
  currentLocation: 'Pune',
  preferredWorkModes: ['HYBRID', 'REMOTE'],
  expectedSalaryLpa: 24,
  noticePeriodDays: 30,
};

describe('extractRequirements', () => {
  const r = extractRequirements(JD);
  it('reads title, company, location, work mode', () => {
    expect(r).toMatchObject({ title: 'Senior Angular Developer', company: 'Nimbus Fintech', location: 'Pune (Hybrid)', workMode: 'HYBRID' });
  });
  it('separates required from nice-to-have skills', () => {
    expect(r.requiredSkills).toEqual(expect.arrayContaining(['Angular', 'RxJS', 'NgRx', 'TypeScript', 'HTML', 'SCSS', 'Jasmine', 'Karma']));
    expect(r.niceToHaveSkills).toEqual(expect.arrayContaining(['Node.js', 'Docker']));
    expect(r.requiredSkills).not.toContain('Docker');
  });
  it('reads experience, salary, education, immediate joiner and responsibilities', () => {
    expect(r).toMatchObject({ experienceMinMonths: 60, experienceMaxMonths: 96, salaryMinLpa: 18, salaryMaxLpa: 28, education: 'bachelor', immediateJoiner: true });
    expect(r.responsibilities.length).toBeGreaterThanOrEqual(3);
  });
  it.each([
    ["We're hiring! Angular Developer", 'Angular Developer'],
    ['#Hiring: Senior Frontend Engineer', 'Senior Frontend Engineer'],
    ['Urgently hiring - React Developer', 'React Developer'],
    ['Angular Developer | Pune', 'Angular Developer'],
  ])('cleans hiring-post title "%s"', (line, title) => {
    expect(extractRequirements(`${line}\nSome description text.`).title).toBe(title);
  });

  it('returns unknowns instead of guessing', () => {
    const sparse = extractRequirements('We need someone great to join us.');
    expect(sparse).toMatchObject({ location: null, workMode: null, experienceMinMonths: null, salaryMaxLpa: null, education: null, requiredSkills: [] });
  });
});

describe('findSalary', () => {
  it.each([
    ['Salary 12 - 18 LPA', 12, 18],
    ['₹15 to 20 lakhs per annum', 15, 20],
    ['CTC 22 LPA', 22, 22],
    ['₹80,000 - ₹1,20,000 per month', 9.6, 14.4],
    ['₹12,00,000 - ₹18,00,000 per year', 12, 18],
  ])('%s', (text, min, max) => {
    expect(findSalary(text)).toMatchObject({ salaryMinLpa: min, salaryMaxLpa: max });
  });
  it('keeps foreign currency as raw text only', () => {
    expect(findSalary('$120k - $150k')).toEqual({ salaryMinLpa: null, salaryMaxLpa: null, salaryRaw: '$120k - $150k' });
  });
});

describe('scoreMatch', () => {
  const job = extractRequirements(JD);
  const strong = scoreMatch({ candidate, job, jobText: JD, weights: DEFAULT_MATCH_WEIGHTS });

  it('scores a strong match highly with explanations', () => {
    expect(strong.overallScore).toBeGreaterThanOrEqual(80);
    expect(strong.missingSkills).toEqual([]);
    expect(strong.matchingSkills).toEqual(expect.arrayContaining(['Angular', 'NgRx']));
    expect(strong.factors.map((f) => f.factor)).toEqual(['skills', 'experience', 'responsibilities', 'education', 'location', 'salary']);
    expect(strong.factors.find((f) => f.factor === 'experience')!.score).toBe(100);
    expect(strong.reasons.length).toBeGreaterThan(2);
  });

  it('missing skills lower the score but do not reject the job', () => {
    const weaker = scoreMatch({ candidate: { ...candidate, skills: ['Angular', 'TypeScript'], experienceText: 'Built enterprise dashboards with Angular.' }, job, jobText: JD, weights: DEFAULT_MATCH_WEIGHTS });
    expect(weaker.overallScore).toBeLessThan(strong.overallScore);
    expect(weaker.overallScore).toBeGreaterThan(40);
    expect(weaker.missingSkills).toEqual(expect.arrayContaining(['RxJS', 'NgRx']));
    expect(weaker.concerns.some((c) => c.startsWith('Missing required skills'))).toBe(true);
  });

  it('penalises being under-experienced and salary below expectation', () => {
    const junior = scoreMatch({ candidate: { ...candidate, totalExperienceMonths: 24, expectedSalaryLpa: 40 }, job, jobText: JD, weights: DEFAULT_MATCH_WEIGHTS });
    const exp = junior.factors.find((f) => f.factor === 'experience')!;
    const sal = junior.factors.find((f) => f.factor === 'salary')!;
    expect(exp.score).toBe(10);
    expect(sal.score).toBe(25); // 30% below expectation
    expect(junior.concerns.join(' ')).toMatch(/short of the minimum experience/);
  });

  it('treats unstated requirements as unknown (neutral), not as failures', () => {
    const r = scoreMatch({ candidate, job: extractRequirements('Angular developer wanted.'), jobText: 'Angular developer wanted.', weights: DEFAULT_MATCH_WEIGHTS });
    expect(r.factors.filter((f) => !f.known).map((f) => f.factor)).toEqual(expect.arrayContaining(['experience', 'education', 'salary', 'location']));
  });

  it('respects configurable weights', () => {
    const skillsOnly = { skills: 100, experience: 0, responsibilities: 0, education: 0, location: 0, salary: 0 };
    const r = scoreMatch({ candidate: { ...candidate, skills: [], experienceText: '' }, job, jobText: JD, weights: skillsOnly });
    expect(r.overallScore).toBe(0);
  });

  it('flags immediate-joiner conflicts with long notice periods', () => {
    const r = scoreMatch({ candidate: { ...candidate, noticePeriodDays: 90 }, job, jobText: JD, weights: DEFAULT_MATCH_WEIGHTS });
    expect(r.concerns.join(' ')).toMatch(/immediate joiners/);
  });

  it('uses semantic similarity when provided', () => {
    const hi = scoreMatch({ candidate, job, jobText: JD, weights: DEFAULT_MATCH_WEIGHTS, semanticSimilarity: 0.85 });
    const lo = scoreMatch({ candidate, job, jobText: JD, weights: DEFAULT_MATCH_WEIGHTS, semanticSimilarity: 0.4 });
    expect(hi.factors[2]!.score).toBeGreaterThan(lo.factors[2]!.score);
    expect(hi.factors[2]!.detail).toMatch(/^Semantic/);
  });
});

describe('helpers', () => {
  it('titleAlignment ignores seniority words', () => {
    expect(titleAlignment(['Angular Developer'], 'Senior Angular Developer')).toBe(1);
    expect(titleAlignment(['Java Developer'], 'Angular Developer')).toBe(0.5);
    expect(titleAlignment(['Data Analyst'], 'Angular Developer')).toBe(0);
  });
  it('educationLevelOf picks the highest degree', () => {
    expect(educationLevelOf(['B.Tech', 'MCA'])).toBe('master');
    expect(educationLevelOf(['Diploma in CS'])).toBe('diploma');
    expect(educationLevelOf([])).toBeNull();
  });
  it('lexicalCosine is higher for related text', () => {
    expect(lexicalCosine('angular rxjs dashboards', 'build angular dashboards with rxjs')).toBeGreaterThan(lexicalCosine('angular rxjs dashboards', 'payroll accounting tally'));
  });
});

import { bucket, buildRoadmap, computeSkillGaps, median, progressOf, rate, referralMessage, referralSearchLinks, resourcesFor } from './career-math';

describe('computeSkillGaps', () => {
  const jobs = [
    { jobId: 'a', matchScore: 80, skills: [{ name: 'Angular', isRequired: true }, { name: 'Docker', isRequired: true }, { name: 'GraphQL', isRequired: false }] },
    { jobId: 'b', matchScore: 75, skills: [{ name: 'Angular', isRequired: true }, { name: 'Docker', isRequired: false }, { name: 'AWS', isRequired: true }] },
    { jobId: 'c', matchScore: 40, skills: [{ name: 'React', isRequired: true }, { name: 'AWS', isRequired: true }, { name: 'docker', isRequired: true }] },
  ];
  it('ranks skills you lack by demand, ignoring skills you have (case/alias insensitive)', () => {
    const g = computeSkillGaps(jobs, ['angular', 'TypeScript']);
    expect(g.map((x) => x.skill)).toEqual(['Docker', 'AWS', 'React']); // a single nice-to-have mention is not a gap
    expect(g[0]).toMatchObject({ jobCount: 3, share: 100, requiredIn: 2, demand: 5 });
    expect(g.find((x) => x.skill === 'Angular')).toBeUndefined();
  });
  it('drops one-off nice-to-haves once there are enough jobs', () => {
    const many = [...jobs, ...['d', 'e', 'f'].map((id) => ({ jobId: id, matchScore: null, skills: [{ name: 'Docker', isRequired: true }] }))];
    expect(computeSkillGaps(many, []).map((x) => x.skill)).not.toContain('GraphQL');
  });
});

describe('roadmap', () => {
  it('plans one skill per week from next Monday with official resources', () => {
    const r = buildRoadmap(['Docker', 'Obscure Tool'], new Date('2026-12-02T10:00:00Z'));
    expect(r[0]!.weekStart.toISOString()).toBe('2026-12-07T00:00:00.000Z');
    expect(r[1]!.weekStart.toISOString()).toBe('2026-12-14T00:00:00.000Z');
    expect(r[0]!.items.find((i) => i.kind === 'learn')!.url).toBe('https://docs.docker.com/get-started/');
    expect(r[1]!.items[0]!.title).toMatch(/^Read: Search: Obscure Tool/); // honest fallback, no invented course
    expect(progressOf([{ id: '1', kind: 'learn', title: '', url: null, done: true }, { id: '2', kind: 'project', title: '', url: null, done: false }])).toBe(50);
    expect(resourcesFor('nodejs')[0]!.url).toContain('nodejs.org');
  });
});

describe('referrals', () => {
  it('builds browser search links and a message from verified facts only', () => {
    expect(referralSearchLinks('Orbit Labs', 'Angular Developer')[0]!.url).toBe('https://www.linkedin.com/search/results/people/?keywords=Orbit%20Labs%20Angular%20Developer');
    const m = referralMessage({ contactName: 'Priya Sharma', candidateName: 'Alice Mehta', jobTitle: 'Senior Angular Developer', companyName: 'Orbit Labs', years: 6, topSkills: ['Angular', 'RxJS'], jobUrl: null });
    expect(m).toContain('Hi Priya,');
    expect(m).toContain('6+ years of experience working with Angular, RxJS.');
    const bare = referralMessage({ contactName: 'Sam', candidateName: 'A', jobTitle: null, companyName: 'X', years: null, topSkills: [], jobUrl: null });
    expect(bare).not.toMatch(/years|working with/);
  });
});

describe('analytics helpers', () => {
  it('median, rate and buckets', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
    expect(rate(1, 3)).toBe(33.3);
    expect(rate(1, 0)).toBeNull();
    expect(bucket([0, 45, 50, 99, 100], [0, 50, 100])).toEqual([{ label: '0-49', count: 2 }, { label: '50-100', count: 3 }]);
  });
});

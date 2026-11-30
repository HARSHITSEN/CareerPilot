import { backoffMs, CandidateJob, platformOf, selectCandidates, SelectionRules } from './candidate-selection';
import { buildCoverLetter, pickHighlights } from './cover-letter';

const rules: SelectionRules = { minMatchScore: 70, minVerificationConfidence: 70, minSalaryLpa: null, locationRestrictions: [], preferredPlatforms: ['linkedin', 'naukri', 'career_pages'], remainingDaily: 10, remainingWeekly: 40 };
const ok = { status: 'VERIFIED' as const, scamRisk: 'LOW' as const, confidence: 90 };
const job = (over: Partial<CandidateJob> = {}): CandidateJob => ({ id: 'j1', sourceKey: 'greenhouse', score: 85, verification: ok, salaryMaxLpa: null, location: 'Pune', workMode: 'HYBRID', hasApplication: false, status: 'ACTIVE', ...over });

describe('selectCandidates', () => {
  it('selects verified, well-matched jobs, best score first', () => {
    const r = selectCandidates([job({ id: 'a', score: 75 }), job({ id: 'b', score: 92 })], rules);
    expect(r.selected).toEqual(['b', 'a']);
    expect(r.skipped).toEqual([]);
  });
  it('never selects jobs that are not safe to automate - with reasons', () => {
    const r = selectCandidates(
      [
        job({ id: 'low', score: 50 }),
        job({ id: 'unverified', verification: null }),
        job({ id: 'scam', verification: { status: 'VERIFIED', scamRisk: 'HIGH', confidence: 95 } }),
        job({ id: 'medium', verification: { status: 'LIKELY_ACTIVE', scamRisk: 'MEDIUM', confidence: 80 } }),
        job({ id: 'needs', verification: { status: 'NEEDS_VERIFICATION', scamRisk: 'LOW', confidence: 40 } }),
        job({ id: 'closed', status: 'ARCHIVED' }),
      ],
      rules,
    );
    expect(r.selected).toEqual([]);
    expect(r.skipped.map((s) => s.jobId).sort()).toEqual(['closed', 'low', 'medium', 'needs', 'scam', 'unverified']);
    expect(r.skipped.find((s) => s.jobId === 'scam')!.reason).toMatch(/scam risk high/);
  });
  it('skips jobs already applied to (no duplicates)', () => {
    expect(selectCandidates([job({ hasApplication: true })], rules)).toEqual({ selected: [], skipped: [], limitReached: false });
  });
  it('enforces platform, salary and location rules', () => {
    const r = selectCandidates(
      [job({ id: 'indeed', sourceKey: 'indeed' }), job({ id: 'cheap', salaryMaxLpa: 8 }), job({ id: 'far', location: 'Delhi' }), job({ id: 'remote', location: 'Anywhere', workMode: 'REMOTE' }), job({ id: 'good' })],
      { ...rules, minSalaryLpa: 12, locationRestrictions: ['Pune'] },
    );
    expect(r.selected.sort()).toEqual(['good', 'remote']);
  });
  it('respects the smaller of daily and weekly limits', () => {
    const jobs = ['a', 'b', 'c', 'd'].map((id, i) => job({ id, score: 90 - i }));
    const r = selectCandidates(jobs, { ...rules, remainingDaily: 3, remainingWeekly: 2 });
    expect(r.selected).toEqual(['a', 'b']);
    expect(r.limitReached).toBe(true);
    expect(selectCandidates(jobs, { ...rules, remainingDaily: 0 }).selected).toEqual([]);
  });
  it('maps sources to platform settings', () => {
    expect(platformOf('lever')).toBe('career_pages');
    expect(platformOf('naukri')).toBe('naukri');
  });
  it('backs off exponentially, capped at an hour', () => {
    expect([1, 2, 3].map(backoffMs)).toEqual([30_000, 60_000, 120_000]);
    expect(backoffMs(20)).toBe(3_600_000);
  });
});

describe('buildCoverLetter', () => {
  const letter = buildCoverLetter({
    candidateName: 'Arjun Mehta',
    email: 'arjun@example.com',
    phone: '+91 91234 56789',
    currentTitle: 'Angular Developer',
    currentCompany: 'Nimbus Tech',
    years: 6,
    matchingSkills: ['Angular', 'RxJS', 'NgRx'],
    highlights: ['Built dashboards with Angular and RxJS'],
    noticePeriodDays: 30,
    jobTitle: 'Senior Angular Developer',
    companyName: 'Orbit Labs',
  });
  it('uses only the supplied facts', () => {
    expect(letter).toContain('Senior Angular Developer role at Orbit Labs');
    expect(letter).toContain('an Angular Developer at Nimbus Tech with 6+ years of experience');
    expect(letter).toContain('Angular, RxJS and NgRx');
    expect(letter).toContain('- Built dashboards with Angular and RxJS.');
    expect(letter).toContain('notice period is 30 days');
    expect(letter.endsWith('+91 91234 56789')).toBe(true);
    expect(letter).not.toMatch(/\d+%|led a team|award/i); // no invented achievements
  });
  it('omits sections when facts are missing instead of inventing them', () => {
    const minimal = buildCoverLetter({ candidateName: 'A B', email: null, phone: null, currentTitle: null, currentCompany: null, years: null, matchingSkills: [], highlights: [], noticePeriodDays: null, jobTitle: 'Dev', companyName: 'X' });
    expect(minimal).not.toMatch(/experience with|Recent work|notice period|currently work/);
    expect(minimal).toContain('Dev role at X');
  });
  it('picks the most relevant real bullets', () => {
    expect(pickHighlights(['Fixed CSS bugs in legacy app', 'Migrated Angular app to standalone with NgRx', 'Wrote documentation'], ['Angular', 'NgRx'])).toEqual(['Migrated Angular app to standalone with NgRx']);
  });
});

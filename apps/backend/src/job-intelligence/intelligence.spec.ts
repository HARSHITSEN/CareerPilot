import { assessGhost, GhostSignals, safeToAutoApply } from './ghost-detector';
import { negotiationAdvice, newRegimeTax, slabTax, takeHome } from './salary-math';
import { detectScam } from './scam-detector';

const NOW = new Date('2026-11-30T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000);
const base: GhostSignals = {
  now: NOW,
  postedAt: daysAgo(5),
  discoveredAt: daysAgo(2),
  validThrough: null,
  officialSource: false,
  listedOnOfficialBoardAt: null,
  removedFromOfficialBoard: false,
  urlCheck: null,
  duplicateTextOtherCompanies: 0,
  repostCount: 0,
  descriptionLength: 1500,
  scamRisk: 'LOW',
};

describe('assessGhost', () => {
  it('verifies only with official-board evidence and a recent posting', () => {
    const r = assessGhost({ ...base, officialSource: true, listedOnOfficialBoardAt: daysAgo(0) });
    expect(r.status).toBe('VERIFIED');
    expect(r.confidence).toBeGreaterThanOrEqual(85);
    expect(r.evidence.find((e) => e.check === 'official_board')!.result).toBe('pass');
  });
  it('a pasted job without a link needs verification - never assumed real', () => {
    const r = assessGhost(base);
    expect(r.status).toBe('NEEDS_VERIFICATION');
    expect(r.evidence.find((e) => e.check === 'url')!.result).toBe('unknown');
  });
  it('a live, recent job page is likely active', () => {
    expect(assessGhost({ ...base, urlCheck: { status: 200, ok: true, expiredText: null, skippedReason: null, url: 'https://x' } }).status).toBe('LIKELY_ACTIVE');
  });
  it('detects closed and expired postings with evidence', () => {
    expect(assessGhost({ ...base, urlCheck: { status: 404, ok: false, expiredText: null, skippedReason: null, url: 'https://x' } }).status).toBe('CLOSED');
    expect(assessGhost({ ...base, urlCheck: { status: 200, ok: true, expiredText: 'no longer accepting applications', skippedReason: null, url: 'https://x' } }).status).toBe('EXPIRED');
    expect(assessGhost({ ...base, validThrough: daysAgo(1) }).status).toBe('EXPIRED');
    expect(assessGhost({ ...base, officialSource: true, removedFromOfficialBoard: true }).status).toBe('CLOSED');
  });
  it('flags stale, reposted, duplicated or scammy postings', () => {
    expect(assessGhost({ ...base, postedAt: daysAgo(100) }).status).toBe('SUSPICIOUS');
    expect(assessGhost({ ...base, repostCount: 3, duplicateTextOtherCompanies: 2 }).status).toBe('SUSPICIOUS');
    expect(assessGhost({ ...base, officialSource: true, scamRisk: 'HIGH' }).status).toBe('SUSPICIOUS');
    const stale = assessGhost({ ...base, officialSource: true, postedAt: daysAgo(50) });
    expect(stale.status).toBe('LIKELY_ACTIVE');
  });
  it('gates automation on status, scam risk and confidence', () => {
    expect(safeToAutoApply('VERIFIED', 'LOW', 90, 70)).toBe(true);
    expect(safeToAutoApply('VERIFIED', 'MEDIUM', 90, 70)).toBe(false);
    expect(safeToAutoApply('NEEDS_VERIFICATION', 'LOW', 90, 70)).toBe(false);
    expect(safeToAutoApply('LIKELY_ACTIVE', 'LOW', 60, 70)).toBe(false);
  });
});

describe('detectScam', () => {
  const scan = (text: string, extra: Partial<Parameters<typeof detectScam>[0]> = {}) => detectScam({ text, companyName: null, urls: [], salaryMaxLpa: null, experienceMinMonths: null, ...extra });

  it('legitimate postings are low risk with no signals', () => {
    const r = scan('Angular Developer. Apply via our careers page at https://careers.acme.com/jobs/123. Interview: 3 rounds.');
    expect(r).toEqual({ risk: 'LOW', signals: [] });
  });
  it('fees and bank/OTP requests are critical, with the triggering excerpt', () => {
    const r = scan('Selected candidates must pay a refundable security deposit of Rs 2500 before joining. Share OTP for verification.');
    expect(r.risk).toBe('CRITICAL');
    expect(r.signals.map((s) => s.key)).toEqual(expect.arrayContaining(['fee', 'bank']));
    expect(r.signals.find((s) => s.key === 'fee')!.excerpt).toContain('security deposit');
  });
  it('flags the classic WhatsApp / no-interview / easy-money pattern', () => {
    const r = scan('HR Team: Earn ₹5,000 per day from home! No interview required. Contact on WhatsApp only. hr.desk.jobs@gmail.com https://bit.ly/abc');
    expect(r.risk).toBe('HIGH');
    expect(r.signals.map((s) => s.key)).toEqual(expect.arrayContaining(['easy_money', 'no_interview', 'messaging_only', 'personal_email', 'shortener']));
  });
  it('detects lookalike domains and unrealistic pay for freshers', () => {
    const r = scan('Apply at https://infosys-careers-hr.xyz/apply', { companyName: 'Infosys', salaryMaxLpa: 40, experienceMinMonths: 0 });
    expect(r.signals.map((s) => s.key)).toEqual(expect.arrayContaining(['lookalike', 'risky_domain', 'unrealistic_salary']));
  });
  it('does not flag normal mentions of fees or WhatsApp', () => {
    expect(scan('We cover your relocation and certification fees. Our team uses WhatsApp groups for social events.').risk).toBe('LOW');
  });
});

describe('Indian take-home (new regime FY 2025-26)', () => {
  it('slab tax and 87A rebate with marginal relief', () => {
    expect(slabTax(1_200_000)).toBe(60_000);
    expect(newRegimeTax(1_200_000)).toBe(0);
    expect(newRegimeTax(1_210_000)).toBe(10_000); // marginal relief: no more than income above 12L
    expect(newRegimeTax(1_805_000)).toBe(161_000);
    expect(newRegimeTax(2_500_000)).toBe(330_000);
  });
  it('12 LPA: no income tax; worked example', () => {
    const t = takeHome({ ctcLpa: 12 });
    expect(t).toMatchObject({ employerPfAnnual: 72_000, employeePfAnnual: 72_000, grossSalaryAnnual: 1_128_000, taxableIncome: 1_053_000, totalTax: 0, inHandAnnual: 1_053_600 });
    expect(t.inHandMonthly).toBe(87_800);
  });
  it('20 LPA: slabs + 4% cess; worked example', () => {
    const t = takeHome({ ctcLpa: 20 });
    expect(t.taxableIncome).toBe(1_805_000);
    expect(t.incomeTax).toBe(161_000);
    expect(t.cess).toBe(6_440);
    // 18,80,000 gross - 1,20,000 employee PF - 2,400 PT - 1,67,440 tax
    expect(t.inHandAnnual).toBe(1_590_160);
  });
  it('variable pay and PF options change the result and are stated as assumptions', () => {
    const t = takeHome({ ctcLpa: 20, variablePercent: 10, pfCapped: true });
    expect(t.variableAnnual).toBe(200_000);
    expect(t.employerPfAnnual).toBe(21_600);
    expect(t.inHandMonthlyFixedOnly).toBeLessThan(t.inHandMonthly);
    expect(t.assumptions.join(' ')).toMatch(/Variable pay 10%/);
    expect(t.assumptions.join(' ')).toMatch(/not a guarantee/);
  });
});

describe('negotiationAdvice', () => {
  it('anchors on market/expectation/competing offers within a credible band', () => {
    const a = negotiationAdvice({ offerLpa: 20, expectedLpa: 24, currentLpa: 16, marketMedianLpa: 21, marketP75Lpa: 25, competingOfferLpa: null, strengths: ['Angular', 'NgRx'], years: 6, role: 'Senior Angular Developer', company: 'Acme' });
    expect(a.suggestedCounterLpa).toBe(25);
    expect(a.walkAwayLpa).toBe(23);
    expect(a.script).toContain('25 LPA');
    expect(a.talkingPoints[0]).toContain('6+ years');
  });
  it('never suggests more than +30% of the offer', () => {
    expect(negotiationAdvice({ offerLpa: 10, expectedLpa: 30, currentLpa: null, marketMedianLpa: null, marketP75Lpa: null, competingOfferLpa: null, strengths: [], years: null, role: 'Dev', company: null }).suggestedCounterLpa).toBe(13);
  });
});

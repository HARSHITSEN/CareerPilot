import type { NegotiationAdvice, OfferInput, TakeHomeInput, TakeHomeResult } from '@careerpilot/shared-types';

/**
 * Indian salary maths. Estimates only - every assumption is returned with the result.
 * Tax: new regime (default from FY 2023-24), slabs and rebate as per Union Budget 2025
 * for FY 2025-26: 0-4L nil, 4-8L 5%, 8-12L 10%, 12-16L 15%, 16-20L 20%, 20-24L 25%, >24L 30%;
 * Section 87A rebate makes tax nil up to ₹12L taxable income (with marginal relief);
 * standard deduction ₹75,000; health & education cess 4%.
 */
const LAKH = 100_000;
const SLABS: [number, number][] = [
  [4 * LAKH, 0],
  [8 * LAKH, 0.05],
  [12 * LAKH, 0.1],
  [16 * LAKH, 0.15],
  [20 * LAKH, 0.2],
  [24 * LAKH, 0.25],
  [Infinity, 0.3],
];
export const STANDARD_DEDUCTION = 75_000;
const REBATE_LIMIT = 12 * LAKH;
const PF_RATE = 0.12;
const PF_WAGE_CEILING_ANNUAL = 15_000 * 12;

const r2 = (n: number) => Math.round(n * 100) / 100;

export function slabTax(taxable: number): number {
  let tax = 0;
  let lower = 0;
  for (const [upper, rate] of SLABS) {
    if (taxable > lower) tax += (Math.min(taxable, upper) - lower) * rate;
    lower = upper;
  }
  return tax;
}

/** Income tax before cess under the new regime, including the 87A rebate and its marginal relief. */
export function newRegimeTax(taxable: number): number {
  if (taxable <= REBATE_LIMIT) return 0;
  const tax = slabTax(taxable);
  // Marginal relief: tax payable cannot exceed the income above ₹12L
  return Math.min(tax, taxable - REBATE_LIMIT);
}

function surchargeRate(taxable: number): number {
  if (taxable > 2 * 100 * LAKH) return 0.25; // capped at 25% under the new regime
  if (taxable > 100 * LAKH) return 0.15;
  if (taxable > 50 * LAKH) return 0.1;
  return 0;
}

export function takeHome(input: TakeHomeInput): TakeHomeResult {
  const ctc = Math.max(0, input.ctcLpa) * LAKH;
  const variablePct = clampPct(input.variablePercent ?? 0);
  const basicPct = clampPct(input.basicPercent ?? 50);
  const employerPfInCtc = input.employerPfInCtc ?? true;
  const pfCapped = input.pfCapped ?? false;
  const professionalTax = Math.max(0, input.professionalTaxAnnual ?? 2_400);
  const otherDeductions = Math.max(0, input.otherDeductionsAnnual ?? 0);

  const variable = (ctc * variablePct) / 100;
  const fixed = ctc - variable;
  const basic = (fixed * basicPct) / 100;
  const pfBase = pfCapped ? Math.min(basic, PF_WAGE_CEILING_ANNUAL) : basic;
  const employerPf = employerPfInCtc ? pfBase * PF_RATE : 0;
  const employeePf = pfBase * PF_RATE;
  const gross = ctc - employerPf; // salary actually paid to the employee (fixed + variable)
  // Only the standard deduction applies in the new regime (other deductions reduce in-hand pay, not tax).
  const taxable = Math.max(0, gross - STANDARD_DEDUCTION);
  const income = newRegimeTax(taxable);
  const surcharge = income * surchargeRate(taxable);
  const cess = (income + surcharge) * 0.04;
  const totalTax = income + surcharge + cess;
  const inHandAnnual = gross - employeePf - professionalTax - totalTax - otherDeductions;

  // Fixed-only month: variable pay excluded, tax apportioned by share of gross
  const fixedGross = fixed - employerPf;
  const share = gross > 0 ? fixedGross / gross : 0;
  const inHandFixedOnlyMonthly = (fixedGross - employeePf - professionalTax - totalTax * share - otherDeductions) / 12;

  return {
    ctcAnnual: r2(ctc),
    fixedAnnual: r2(fixed),
    variableAnnual: r2(variable),
    basicAnnual: r2(basic),
    employerPfAnnual: r2(employerPf),
    employeePfAnnual: r2(employeePf),
    grossSalaryAnnual: r2(gross),
    taxableIncome: r2(taxable),
    incomeTax: r2(income),
    cess: r2(cess),
    surcharge: r2(surcharge),
    totalTax: r2(totalTax),
    professionalTax: r2(professionalTax),
    inHandAnnual: r2(inHandAnnual),
    inHandMonthly: r2(inHandAnnual / 12),
    inHandMonthlyFixedOnly: r2(inHandFixedOnlyMonthly),
    assumptions: [
      'New tax regime, FY 2025-26 slabs (0-4L nil, 4-8L 5%, 8-12L 10%, 12-16L 15%, 16-20L 20%, 20-24L 25%, above 24L 30%).',
      'Section 87A rebate: no tax up to ₹12,00,000 taxable income, with marginal relief just above it.',
      `Standard deduction ₹${STANDARD_DEDUCTION.toLocaleString('en-IN')}; health & education cess 4%.`,
      `Basic salary assumed at ${basicPct}% of fixed pay (varies by employer).`,
      `Provident fund 12% of basic${pfCapped ? ' capped at the ₹15,000/month wage ceiling' : ''}; employer PF ${employerPfInCtc ? 'is' : 'is not'} part of CTC.`,
      `Professional tax ₹${professionalTax.toLocaleString('en-IN')}/year (depends on your state).`,
      variablePct ? `Variable pay ${variablePct}% of CTC assumed paid in full; actual payout depends on performance.` : 'No variable pay.',
      'Gratuity, insurance and other benefits are not modelled. HRA and other exemptions do not apply in the new regime.',
      ...(taxable > 50 * LAKH ? ['Surcharge applied without its marginal relief - consult a tax professional above ₹50L income.'] : []),
      'This is an estimate, not a guarantee. Check the actual salary structure in your offer letter.',
    ],
  };
}

function clampPct(n: number): number {
  return Math.max(0, Math.min(100, n));
}

export function compareOffers(offers: OfferInput[], base: Omit<TakeHomeInput, 'ctcLpa' | 'variablePercent'> = {}) {
  return offers.map((o) => {
    const t = takeHome({ ...base, ctcLpa: o.ctcLpa, variablePercent: o.variablePercent ?? 0 });
    return { ...o, takeHome: t, firstYearCash: r2(t.inHandAnnual + (o.joiningBonus ?? 0)) };
  });
}

export interface NegotiationInput {
  offerLpa: number;
  expectedLpa: number | null;
  currentLpa: number | null;
  marketMedianLpa: number | null;
  marketP75Lpa: number | null;
  competingOfferLpa: number | null;
  strengths: string[];
  years: number | null;
  role: string;
  company: string | null;
}

/** Deterministic negotiation guidance built only from the numbers and facts provided. */
export function negotiationAdvice(n: NegotiationInput): NegotiationAdvice {
  const rationale: string[] = [];
  const anchors: number[] = [n.offerLpa * 1.1];
  if (n.expectedLpa) {
    anchors.push(n.expectedLpa);
    rationale.push(`Your stated expectation is ${n.expectedLpa} LPA.`);
  }
  if (n.marketP75Lpa) {
    anchors.push(n.marketP75Lpa);
    rationale.push(`Comparable postings you collected reach ${n.marketP75Lpa} LPA at the 75th percentile (median ${n.marketMedianLpa ?? '-'} LPA).`);
  }
  if (n.competingOfferLpa) {
    anchors.push(n.competingOfferLpa);
    rationale.push(`You hold a competing offer of ${n.competingOfferLpa} LPA.`);
  }
  if (n.currentLpa) {
    const hike = ((n.offerLpa - n.currentLpa) / n.currentLpa) * 100;
    rationale.push(`The offer is a ${Math.round(hike)}% change on your current ${n.currentLpa} LPA.`);
    if (hike < 20) anchors.push(n.currentLpa * 1.3);
  }
  // Ask for the strongest justified anchor, but stay within a credible band (+5% to +30% of the offer).
  const counter = Math.max(n.offerLpa * 1.05, Math.min(Math.max(...anchors), n.offerLpa * 1.3));
  const suggested = Math.round(counter * 2) / 2;
  const walkAway = n.expectedLpa ? Math.round(Math.min(n.expectedLpa, suggested) * 0.95 * 2) / 2 : null;
  const talkingPoints = [
    ...(n.years ? [`${n.years}+ years of relevant experience as ${n.role}.`] : []),
    ...n.strengths.slice(0, 4).map((s) => `Hands-on with ${s}, which the role requires.`),
    ...(n.competingOfferLpa ? ['I have another offer in hand and would prefer to join you if we can close the gap.'] : []),
    'Ask whether part of the gap can come as a joining bonus or an earlier salary review if base pay is fixed.',
  ];
  const script = [
    `Thank you for the offer${n.company ? ` from ${n.company}` : ''} - I'm excited about the ${n.role} role.`,
    `Based on my experience${n.strengths.length ? ` with ${n.strengths.slice(0, 3).join(', ')}` : ''} and the market for this role, I was expecting a fixed CTC closer to ${suggested} LPA.`,
    'Is there flexibility to revise the offer? I am keen to make this work.',
  ].join(' ');
  return {
    offerLpa: n.offerLpa,
    marketMedianLpa: n.marketMedianLpa,
    marketP75Lpa: n.marketP75Lpa,
    expectedLpa: n.expectedLpa,
    suggestedCounterLpa: suggested,
    walkAwayLpa: walkAway,
    rationale: rationale.length ? rationale : ['Not enough market data collected yet - the suggestion is a standard 10% counter.'],
    talkingPoints,
    script,
    disclaimer: 'Guidance only, based on the numbers you entered and postings you collected. It is not a guarantee of any outcome.',
  };
}

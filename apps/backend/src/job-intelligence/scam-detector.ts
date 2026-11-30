import type { ScamRiskLevel, ScamSignal } from '@careerpilot/shared-types';

/**
 * Deterministic job-scam signals. Every signal carries the exact excerpt that triggered it,
 * so the user can judge it themselves. Signals are evidence, not proof.
 */
export interface ScamInput {
  text: string;
  companyName: string | null;
  urls: string[];
  salaryMaxLpa: number | null;
  experienceMinMonths: number | null;
}

interface Rule {
  key: string;
  label: string;
  severity: ScamSignal['severity'];
  re: RegExp;
}

const RULES: Rule[] = [
  { key: 'fee', label: 'Asks for a registration, training, processing or security fee', severity: 'critical', re: /\b(registration|processing|training|onboarding|joining|security|refundable|documentation|verification|interview)\s+(fee|fees|charges?|deposit|amount)\b|\bpay\s+(rs\.?|₹|inr)?\s*\d[\d,]*\s*(\/-)?\s*(to|for|before)\s+(join|register|apply|confirm|book)/i },
  { key: 'bank', label: 'Asks for bank, card or OTP details', severity: 'critical', re: /\b(otp|cvv|upi\s*pin|atm\s*pin|net\s*banking\s*(password|credentials)|bank\s*(account\s*)?(password|login|credentials)|debit\s*card\s*(number|details))\b/i },
  { key: 'identity', label: 'Asks for Aadhaar/PAN/passport before any interview', severity: 'high', re: /\b(send|share|submit|whatsapp)\b.{0,40}\b(aadhaar|aadhar|pan\s*card|passport|bank\s*statement)\b/i },
  { key: 'messaging_only', label: 'Contact only via WhatsApp/Telegram', severity: 'medium', re: /\b(whatsapp|telegram)\b.{0,30}\b(only|immediately|now|directly|to apply)\b|\b(apply|contact|message|dm)\b.{0,20}\b(on|via)\s+(whatsapp|telegram)\b/i },
  { key: 'no_interview', label: 'Promises a job without an interview', severity: 'high', re: /\b(no\s+interview|without\s+(any\s+)?interview|direct\s+(joining|selection)|100%\s*(job|placement)\s*guarantee|guaranteed\s+(job|placement|selection))\b/i },
  { key: 'easy_money', label: 'Unrealistic easy-money language', severity: 'high', re: /\b(earn|income|salary)\b.{0,25}(₹|rs\.?|inr)?\s*[\d,]{4,}\s*(per|\/|a)\s*(day|daily|week|hour)\b|\b(data\s*entry|copy\s*paste|form\s*filling|like\s*and\s*share|typing)\s+(job|work)\b.{0,40}\b(earn|daily|per\s*day)/i },
  { key: 'urgency', label: 'High-pressure urgency', severity: 'medium', re: /\b(limited\s+(seats|slots|vacancies)|pay\s+within\s+\d+\s*(hours?|hrs)|last\s+chance|offer\s+expires\s+today|act\s+now)\b/i },
  { key: 'crypto', label: 'Payment in crypto or gift cards', severity: 'high', re: /\b(bitcoin|usdt|crypto(currency)?|gift\s*cards?)\b.{0,30}\b(pay|payment|deposit|send)\b|\b(pay|payment|deposit|send)\b.{0,30}\b(bitcoin|usdt|crypto|gift\s*cards?)\b/i },
];

const PERSONAL_DOMAINS = /@(gmail|yahoo|ymail|hotmail|outlook|live|rediffmail|aol|proton(mail)?|icloud)\.(com|co\.in|in|me)\b/i;
const SHORTENERS = /\b(bit\.ly|tinyurl\.com|t\.co|goo\.gl|cutt\.ly|rb\.gy|is\.gd|shorturl\.at|ow\.ly)\//i;
const RISKY_TLDS = /https?:\/\/[^\s/]+\.(xyz|top|click|loan|work|buzz|gq|tk|ml|cf|ga|rest|monster|cyou)(\/|\b)/i;

export interface ScamResult {
  risk: ScamRiskLevel;
  signals: ScamSignal[];
}

function excerpt(text: string, m: RegExpMatchArray): string {
  const i = m.index ?? 0;
  return text.slice(Math.max(0, i - 30), Math.min(text.length, i + m[0].length + 30)).replace(/\s+/g, ' ').trim();
}

export function detectScam(input: ScamInput): ScamResult {
  const t = input.text;
  const signals: ScamSignal[] = [];
  for (const r of RULES) {
    const m = t.match(r.re);
    if (m) signals.push({ key: r.key, label: r.label, severity: r.severity, excerpt: excerpt(t, m) });
  }

  const email = t.match(new RegExp(`[A-Za-z0-9._%+-]+${PERSONAL_DOMAINS.source}`, 'i'));
  if (email && /\b(hr|recruit|hiring|talent|careers?|team)\b/i.test(t)) {
    signals.push({ key: 'personal_email', label: 'Recruiter uses a free personal email address', severity: 'medium', excerpt: email[0] });
  }

  const allLinks = [...input.urls, ...(t.match(/https?:\/\/[^\s)"'<>]+/gi) ?? [])];
  const short = allLinks.find((u) => SHORTENERS.test(u));
  if (short) signals.push({ key: 'shortener', label: 'Uses a link shortener that hides the destination', severity: 'medium', excerpt: short });
  const risky = allLinks.find((u) => RISKY_TLDS.test(u));
  if (risky) signals.push({ key: 'risky_domain', label: 'Link on a domain type often used for spam', severity: 'medium', excerpt: risky });

  // Lookalike domains: "<brand>-careers-hr.com" style impersonation of a well-known company name
  if (input.companyName) {
    const brand = input.companyName.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (brand.length >= 3) {
      const look = allLinks.find((u) => {
        const host = safeHost(u);
        return host && host.replace(/[^a-z0-9]/g, '').includes(brand) && /(career|job|hr|hiring|recruit|apply|offer)/.test(host) && /[-]/.test(host.split('.')[0] ?? '');
      });
      if (look) signals.push({ key: 'lookalike', label: `Website name imitates "${input.companyName}"`, severity: 'high', excerpt: look });
    }
  }

  // Unrealistic pay for the stated experience
  if (input.salaryMaxLpa !== null && input.experienceMinMonths !== null && input.experienceMinMonths <= 12 && input.salaryMaxLpa >= 35) {
    signals.push({ key: 'unrealistic_salary', label: `Up to ${input.salaryMaxLpa} LPA for 0-1 years' experience is unusually high`, severity: 'medium', excerpt: null });
  }

  return { risk: riskLevel(signals), signals };
}

function safeHost(u: string): string | null {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function riskLevel(signals: ScamSignal[]): ScamRiskLevel {
  if (signals.some((s) => s.severity === 'critical')) return 'CRITICAL';
  const high = signals.filter((s) => s.severity === 'high').length;
  const medium = signals.filter((s) => s.severity === 'medium').length;
  if (high >= 1 && high + medium >= 2) return 'HIGH';
  if (high >= 1 || medium >= 2) return 'MEDIUM';
  if (medium === 1) return 'LOW';
  return 'LOW';
}

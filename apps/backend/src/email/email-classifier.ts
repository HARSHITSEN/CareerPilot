import type { ApplicationStage, EmailCategory } from '@careerpilot/shared-types';

/**
 * Deterministic email classifier. Every result carries the phrase that triggered it so the
 * user can see why. Order matters: an offer that mentions "interview" is still an offer.
 */
const RULES: { category: EmailCategory; label: string; patterns: RegExp[] }[] = [
  {
    category: 'OFFER',
    label: 'offer',
    patterns: [/\b(pleased|happy|delighted|excited) to (extend|offer|make) (you )?(an |the |a formal )?offer\b/i, /\boffer letter\b/i, /\bletter of (offer|intent)\b/i, /\bwe('d| would) like to offer you\b/i, /\bcompensation (package|details) (is|are) attached\b/i],
  },
  {
    category: 'REJECTION',
    label: 'rejection',
    patterns: [
      /\b(regret|sorry) to inform you\b/i,
      /\bnot (be )?(moving|move|proceed|proceeding) forward with your (application|candidacy)\b/i,
      /\bdecided to (move|proceed) forward with other candidates\b/i,
      /\b(pursue|pursuing) other candidates\b/i,
      /\bunfortunately,? (we|you|your application)\b/i,
      /\bposition has been filled\b/i,
      /\bwill not be (moving|progressing)\b/i,
    ],
  },
  {
    category: 'INTERVIEW_INVITE',
    label: 'interview invitation',
    patterns: [
      /\b(invite|invitation|invited) (you )?(for|to) (an? )?(\w+ )?(interview|discussion|technical round|call)\b/i,
      /\bschedule (an? |the |your )?(\w+ )?(interview|call|round|chat)\b/i,
      /\b(share|send|let us know) your availability\b/i,
      /\binterview (is )?scheduled\b/i,
      /\bcalendly\.com\//i,
      /\b(technical|hr|first|second|final) (round|interview)\b/i,
      /\b(online )?assessment link\b/i,
    ],
  },
  {
    category: 'APPLICATION',
    label: 'application acknowledgement',
    patterns: [/\bthank you for (applying|your application|your interest)\b/i, /\bwe('ve| have) received your application\b/i, /\byour application (for|to) .{2,80} (has been|was) (received|submitted)\b/i, /\bapplication (received|submitted|confirmation)\b/i],
  },
  {
    category: 'RECRUITER_REPLY',
    label: 'recruiter message',
    patterns: [/\b(your|the) (profile|resume|cv)\b.{0,60}\b(role|position|opening|opportunity)\b/i, /\b(role|position|opening|opportunity)\b.{0,60}\b(your|the) (profile|resume|cv)\b/i, /\b(recruiter|talent acquisition|hiring manager|hr team)\b/i, /\bnotice period\b/i, /\b(current|expected) ctc\b/i],
  },
];

export interface Classification {
  category: EmailCategory;
  note: string | null;
}

export function classifyEmail(subject: string, body: string): Classification {
  const text = `${subject}\n${body}`.replace(/\s+/g, ' ');
  for (const rule of RULES) {
    for (const p of rule.patterns) {
      const m = text.match(p);
      if (m) return { category: rule.category, note: `Detected ${rule.label}: "${m[0].trim().slice(0, 120)}"` };
    }
  }
  return { category: 'OTHER', note: null };
}

/** Stage an email moves the linked application to. Forward-only: an email never moves an application backwards. */
const ORDER: ApplicationStage[] = ['DISCOVERED', 'SHORTLISTED', 'VERIFICATION_PENDING', 'READY_TO_APPLY', 'AWAITING_APPROVAL', 'APPLIED', 'RECRUITER_CONTACTED', 'RESPONSE_RECEIVED', 'ASSESSMENT', 'INTERVIEW_SCHEDULED', 'INTERVIEW_COMPLETED', 'OFFER_RECEIVED'];
const TARGET: Partial<Record<EmailCategory, ApplicationStage>> = { RECRUITER_REPLY: 'RESPONSE_RECEIVED', INTERVIEW_INVITE: 'RESPONSE_RECEIVED', OFFER: 'OFFER_RECEIVED', REJECTION: 'REJECTED' };

export function stageForEmail(current: ApplicationStage, category: EmailCategory): ApplicationStage | null {
  const target = TARGET[category];
  if (!target || current === 'REJECTED' || current === 'WITHDRAWN') return null;
  // Emails only count once the user has actually applied (prepared-but-unsent applications stay put).
  if (ORDER.indexOf(current) < ORDER.indexOf('APPLIED')) return null;
  if (target === 'REJECTED') return current === 'OFFER_RECEIVED' ? null : 'REJECTED';
  return ORDER.indexOf(target) > ORDER.indexOf(current) ? target : null;
}

/** Lower-cased email address from a header like `"Priya" <priya@orbit.example>`. */
export function addressOf(header: string): string {
  const m = header.match(/<([^>]+)>/);
  return (m ? m[1]! : header).trim().toLowerCase();
}

export function domainOf(address: string): string {
  return addressOf(address).split('@')[1] ?? '';
}

const FREE_MAIL = /^(gmail|googlemail|yahoo|outlook|hotmail|live|icloud|proton|protonmail|rediffmail|aol|zoho)\./i;

/** True when the sender's domain plausibly belongs to the company (e.g. orbit-labs.com for "Orbit Labs"). */
export function domainMatchesCompany(address: string, company: string): boolean {
  const domain = domainOf(address);
  if (!domain || FREE_MAIL.test(domain)) return false;
  const host = domain.replace(/^(mail|careers|jobs|hr|talent|recruiting)\./, '').split('.').slice(0, -1).join('').replace(/[^a-z0-9]/g, '');
  const name = company
    .toLowerCase()
    .replace(/\b(pvt|private|ltd|limited|inc|llc|llp|corp|corporation|technologies|technology|solutions|software|labs?|india|co)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
  return name.length >= 3 && (host.includes(name) || (host.length >= 4 && name.includes(host)));
}

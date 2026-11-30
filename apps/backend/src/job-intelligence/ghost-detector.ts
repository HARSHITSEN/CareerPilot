import type { EvidenceItem, ScamRiskLevel, VerificationStatus } from '@careerpilot/shared-types';

/**
 * Ghost-job assessment. Deterministic, evidence-based and conservative:
 * "VERIFIED" requires positive evidence from an official source; missing information
 * yields "NEEDS_VERIFICATION", never a guess.
 */
export interface GhostSignals {
  now: Date;
  postedAt: Date | null;
  discoveredAt: Date;
  validThrough: Date | null;
  /** Listed on the company's own ATS board (Greenhouse/Lever/Ashby API) */
  officialSource: boolean;
  /** Seen on that official board in its latest successful run */
  listedOnOfficialBoardAt: Date | null;
  /** The feed ran successfully after the job was last listed - i.e. it was removed */
  removedFromOfficialBoard: boolean;
  urlCheck: { status: number | null; ok: boolean; expiredText: string | null; skippedReason: string | null; url: string | null } | null;
  /** Other live jobs for this user with identical text at a different company */
  duplicateTextOtherCompanies: number;
  /** Earlier listings of the same role at the same company in the last 120 days */
  repostCount: number;
  descriptionLength: number;
  scamRisk: ScamRiskLevel;
}

export interface GhostResult {
  status: VerificationStatus;
  confidence: number;
  evidence: EvidenceItem[];
  reasons: string[];
}

const day = 86_400_000;
const days = (a: Date, b: Date) => Math.floor((a.getTime() - b.getTime()) / day);

export const EXPIRED_PHRASES = /(no longer (accepting|available|open)|this (job|position|posting|role) (has )?(expired|closed|been filled)|position (has been )?filled|job (is )?closed|applications? (are )?closed|not accepting applications)/i;

export function assessGhost(s: GhostSignals): GhostResult {
  const evidence: EvidenceItem[] = [];
  const reasons: string[] = [];
  let status: VerificationStatus | null = null;

  // ---- hard closure / expiry evidence
  if (s.validThrough && s.validThrough < s.now) {
    evidence.push({ check: 'valid_through', label: 'Published expiry date', result: 'fail', detail: `The posting says it was valid until ${s.validThrough.toISOString().slice(0, 10)}.` });
    status = 'EXPIRED';
    reasons.push('The posting has passed its published expiry date.');
  }
  if (s.removedFromOfficialBoard) {
    evidence.push({ check: 'official_board', label: "Company's official job board", result: 'fail', detail: 'No longer listed on the company board in its latest check.' });
    status = 'CLOSED';
    reasons.push('The company removed this job from its official board.');
  }
  if (s.urlCheck && !s.urlCheck.skippedReason) {
    const u = s.urlCheck;
    if (u.status === 404 || u.status === 410) {
      evidence.push({ check: 'url', label: 'Job link', result: 'fail', detail: `The job page returns HTTP ${u.status} (not found).`, sourceUrl: u.url });
      status = 'CLOSED';
      reasons.push('The job page no longer exists.');
    } else if (u.expiredText) {
      evidence.push({ check: 'url', label: 'Job page text', result: 'fail', detail: `Page says: "${u.expiredText}".`, sourceUrl: u.url });
      status = status ?? 'EXPIRED';
      reasons.push('The job page says it is no longer accepting applications.');
    } else if (u.ok) {
      evidence.push({ check: 'url', label: 'Job link', result: 'pass', detail: `The job page is live (HTTP ${u.status}).`, sourceUrl: u.url });
    } else {
      evidence.push({ check: 'url', label: 'Job link', result: 'warn', detail: u.status ? `The job page returned HTTP ${u.status}.` : 'The job page could not be reached.', sourceUrl: u.url });
    }
  } else if (s.urlCheck?.skippedReason) {
    evidence.push({ check: 'url', label: 'Job link', result: 'unknown', detail: s.urlCheck.skippedReason, sourceUrl: s.urlCheck.url });
  } else if (!s.officialSource) {
    evidence.push({ check: 'url', label: 'Job link', result: 'unknown', detail: 'No link to check - the job was pasted without a URL.' });
  }

  // ---- official source
  if (s.officialSource && !s.removedFromOfficialBoard) {
    const when = s.listedOnOfficialBoardAt;
    evidence.push({ check: 'official_board', label: "Company's official job board", result: 'pass', detail: when ? `Listed on the company's own careers board (confirmed ${when.toISOString().slice(0, 16).replace('T', ' ')} UTC).` : "Imported from the company's own careers board." });
  } else if (!s.officialSource) {
    evidence.push({ check: 'official_board', label: "Company's official job board", result: 'unknown', detail: 'Not confirmed on an official company board. Check the company careers page before applying.' });
  }

  // ---- age
  const posted = s.postedAt ?? null;
  const age = posted ? days(s.now, posted) : null;
  if (age === null) evidence.push({ check: 'age', label: 'Posting date', result: 'unknown', detail: `Posting date not published (first seen ${days(s.now, s.discoveredAt)} day(s) ago).` });
  else if (age <= 30) evidence.push({ check: 'age', label: 'Posting date', result: 'pass', detail: `Posted ${age} day(s) ago.` });
  else if (age <= 60) evidence.push({ check: 'age', label: 'Posting date', result: 'warn', detail: `Posted ${age} days ago - may already be filled.` });
  else {
    evidence.push({ check: 'age', label: 'Posting date', result: 'fail', detail: `Posted ${age} days ago - long-open postings are often "ghost" jobs.` });
    reasons.push(`Open for ${age} days.`);
  }

  // ---- reposts & duplicated text
  if (s.repostCount >= 2) {
    evidence.push({ check: 'reposts', label: 'Reposting', result: 'warn', detail: `Posted ${s.repostCount + 1} times in the last 120 days.` });
    reasons.push('Repeatedly reposted.');
  } else evidence.push({ check: 'reposts', label: 'Reposting', result: 'pass', detail: 'No repeated reposting detected.' });
  if (s.duplicateTextOtherCompanies > 0) {
    evidence.push({ check: 'duplicate_text', label: 'Duplicated description', result: 'warn', detail: `The identical description appears under ${s.duplicateTextOtherCompanies} other company name(s) - common with recruitment agencies and fake listings.` });
    reasons.push('Same description used by other company names.');
  }
  if (s.descriptionLength < 300) evidence.push({ check: 'detail', label: 'Description detail', result: 'warn', detail: 'Very short description - details are missing.' });

  // ---- scam risk
  if (s.scamRisk === 'HIGH' || s.scamRisk === 'CRITICAL') {
    evidence.push({ check: 'scam', label: 'Scam signals', result: 'fail', detail: `Scam risk ${s.scamRisk.toLowerCase()} - see the scam signals.` });
    reasons.push(`Scam risk is ${s.scamRisk.toLowerCase()}.`);
    status = status ?? 'SUSPICIOUS';
  } else if (s.scamRisk === 'MEDIUM') {
    evidence.push({ check: 'scam', label: 'Scam signals', result: 'warn', detail: 'Some scam-like signals were found - review them.' });
  } else evidence.push({ check: 'scam', label: 'Scam signals', result: 'pass', detail: 'No scam signals found in the text.' });

  // ---- classification when not already closed/expired/suspicious
  const warns = evidence.filter((e) => e.result === 'warn').length;
  const fails = evidence.filter((e) => e.result === 'fail').length;
  const urlPass = evidence.some((e) => e.check === 'url' && e.result === 'pass');
  const officialPass = evidence.some((e) => e.check === 'official_board' && e.result === 'pass');
  if (!status) {
    if (fails >= 1 || (s.duplicateTextOtherCompanies > 0 && warns >= 2)) status = 'SUSPICIOUS';
    else if (officialPass && (age === null || age <= 45) && warns === 0) status = 'VERIFIED';
    else if (officialPass || (urlPass && (age === null || age <= 30))) status = 'LIKELY_ACTIVE';
    else status = 'NEEDS_VERIFICATION';
  }

  let confidence: number;
  switch (status) {
    case 'VERIFIED':
      confidence = 90 - warns * 5;
      reasons.unshift('Confirmed on the company\'s official careers board and recently posted.');
      break;
    case 'LIKELY_ACTIVE':
      confidence = 70 - warns * 7 + (officialPass ? 5 : 0);
      reasons.unshift(officialPass ? 'Listed on the official board, with minor concerns.' : 'The job page is live and recent, but not confirmed on an official board.');
      break;
    case 'NEEDS_VERIFICATION':
      confidence = 40;
      reasons.unshift('Not enough evidence to confirm this vacancy is real and open.');
      break;
    default:
      confidence = Math.min(95, 60 + fails * 15 + warns * 5);
  }
  return { status, confidence: Math.max(5, Math.min(99, Math.round(confidence))), evidence, reasons };
}

/** Automation may only act on verified/likely-active jobs with low scam risk; everything else needs the user. */
export function safeToAutoApply(status: VerificationStatus, scamRisk: ScamRiskLevel, confidence: number, minConfidence: number): boolean {
  return (status === 'VERIFIED' || status === 'LIKELY_ACTIVE') && scamRisk === 'LOW' && confidence >= minConfidence;
}

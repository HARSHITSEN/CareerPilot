import type { ScamRiskLevel, VerificationStatus } from '@careerpilot/shared-types';
import { safeToAutoApply } from '../job-intelligence/ghost-detector';

/**
 * Which jobs automation may prepare applications for. Pure and deterministic so every
 * rule is unit-testable; returns a reason for each rejected job.
 */
export interface CandidateJob {
  id: string;
  sourceKey: string;
  score: number | null;
  verification: { status: VerificationStatus; scamRisk: ScamRiskLevel; confidence: number } | null;
  salaryMaxLpa: number | null;
  location: string | null;
  workMode: string | null;
  hasApplication: boolean;
  status: 'ACTIVE' | 'ARCHIVED';
}

export interface SelectionRules {
  minMatchScore: number;
  minVerificationConfidence: number;
  minSalaryLpa: number | null;
  locationRestrictions: string[];
  preferredPlatforms: string[];
  remainingDaily: number;
  remainingWeekly: number;
}

/** Maps a job source to the platform keys users choose in automation settings. */
export function platformOf(sourceKey: string): string {
  if (['greenhouse', 'lever', 'ashby', 'url_import', 'remotive'].includes(sourceKey)) return 'career_pages';
  return sourceKey; // adzuna, linkedin, naukri, indeed, foundit, wellfound, glassdoor, manual
}

export interface SelectionResult {
  selected: string[];
  skipped: { jobId: string; reason: string }[];
  limitReached: boolean;
}

export function selectCandidates(jobs: CandidateJob[], r: SelectionRules): SelectionResult {
  const skipped: SelectionResult['skipped'] = [];
  const eligible: CandidateJob[] = [];
  for (const j of jobs) {
    const skip = (reason: string) => skipped.push({ jobId: j.id, reason });
    if (j.hasApplication) continue; // already tracked - never prepare twice
    if (j.status !== 'ACTIVE') {
      skip('Job is no longer active');
      continue;
    }
    if (j.score === null || j.score < r.minMatchScore) {
      skip(`Match score ${j.score ?? 'n/a'} is below your minimum of ${r.minMatchScore}`);
      continue;
    }
    if (!j.verification) {
      skip('Not verified yet');
      continue;
    }
    if (!safeToAutoApply(j.verification.status, j.verification.scamRisk, j.verification.confidence, r.minVerificationConfidence)) {
      skip(`Verification "${j.verification.status.toLowerCase().replace('_', ' ')}", scam risk ${j.verification.scamRisk.toLowerCase()}, confidence ${j.verification.confidence}% - not safe to automate`);
      continue;
    }
    const platform = platformOf(j.sourceKey);
    // Company boards and searches the user added themselves are always allowed.
    if (platform !== 'manual' && platform !== 'career_pages' && platform !== 'adzuna' && r.preferredPlatforms.length && !r.preferredPlatforms.includes(platform)) {
      skip(`Platform ${platform} is not in your preferred platforms`);
      continue;
    }
    if (r.minSalaryLpa !== null && j.salaryMaxLpa !== null && j.salaryMaxLpa < r.minSalaryLpa) {
      skip(`Salary up to ${j.salaryMaxLpa} LPA is below your minimum of ${r.minSalaryLpa} LPA`);
      continue;
    }
    if (r.locationRestrictions.length && j.workMode !== 'REMOTE') {
      const loc = (j.location ?? '').toLowerCase();
      if (!r.locationRestrictions.some((l) => loc.includes(l.toLowerCase()) || (l.toLowerCase() === 'remote' && /remote/.test(loc)))) {
        skip(`Location "${j.location ?? 'not stated'}" is outside your allowed locations`);
        continue;
      }
    }
    eligible.push(j);
  }
  eligible.sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const room = Math.max(0, Math.min(r.remainingDaily, r.remainingWeekly));
  const selected = eligible.slice(0, room).map((j) => j.id);
  for (const j of eligible.slice(room)) skipped.push({ jobId: j.id, reason: 'Daily or weekly application limit reached' });
  return { selected, skipped, limitReached: eligible.length > room };
}

/** Exponential backoff for task retries: 30s, 60s, 120s, ... capped at 1 hour. */
export function backoffMs(attempt: number): number {
  return Math.min(3_600_000, 30_000 * 2 ** Math.max(0, attempt - 1));
}

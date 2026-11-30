import type { IntegrationCategory } from '@careerpilot/shared-types';

export interface CatalogEntry {
  key: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  /** Honest statement of what access actually exists. Shown verbatim in the UI. */
  accessNote: string;
  availableFromPhase: number;
  /** Status when the user has no connection row. */
  defaultStatus: 'NOT_CONNECTED' | 'API_UNAVAILABLE' | 'MANUAL_WORKFLOW';
}

/**
 * Integration catalog. No entry here is claimed to work until its adapter ships
 * and a real connection/health check succeeds.
 */
export const INTEGRATION_CATALOG: CatalogEntry[] = [
  {
    key: 'linkedin',
    name: 'LinkedIn',
    category: 'job_platform',
    description: 'Hiring-post search strategies, job import and assisted applications.',
    accessNote:
      'LinkedIn does not offer a public job-search or job-application API to individuals. Planned: saved search strategies that open LinkedIn in your browser, job URL / description import, and manual apply links.',
    availableFromPhase: 4,
    defaultStatus: 'MANUAL_WORKFLOW',
  },
  {
    key: 'naukri',
    name: 'Naukri',
    category: 'job_platform',
    description: 'Job discovery and assisted applications for the Indian market.',
    accessNote:
      'Naukri has no public candidate API. Planned: assisted search links, job URL / description import, and manual apply links.',
    availableFromPhase: 4,
    defaultStatus: 'MANUAL_WORKFLOW',
  },
  {
    key: 'indeed',
    name: 'Indeed',
    category: 'job_platform',
    description: 'Additional job source.',
    accessNote: 'Publisher job-search API access is restricted. Planned: job URL import and assisted search.',
    availableFromPhase: 4,
    defaultStatus: 'MANUAL_WORKFLOW',
  },
  {
    key: 'foundit',
    name: 'Foundit',
    category: 'job_platform',
    description: 'Additional job source.',
    accessNote: 'No public API. Planned: job URL import and assisted search.',
    availableFromPhase: 4,
    defaultStatus: 'MANUAL_WORKFLOW',
  },
  {
    key: 'wellfound',
    name: 'Wellfound',
    category: 'job_platform',
    description: 'Startup jobs.',
    accessNote: 'No public API. Planned: job URL import and assisted search.',
    availableFromPhase: 4,
    defaultStatus: 'MANUAL_WORKFLOW',
  },
  {
    key: 'glassdoor',
    name: 'Glassdoor',
    category: 'job_platform',
    description: 'Jobs and company reviews.',
    accessNote: 'Public API is discontinued. Planned: user-provided links as cited sources for company intelligence.',
    availableFromPhase: 5,
    defaultStatus: 'API_UNAVAILABLE',
  },
  {
    key: 'career_pages',
    name: 'Company career pages',
    category: 'job_platform',
    description: 'Official vacancies via public ATS feeds (e.g. Greenhouse, Lever JSON boards) where published.',
    accessNote: 'Several ATS providers publish public job-board feeds. Adapter planned for Phase 4.',
    availableFromPhase: 4,
    defaultStatus: 'NOT_CONNECTED',
  },
  {
    key: 'gmail',
    name: 'Gmail',
    category: 'communication',
    description: 'Detect recruiter replies and interview invites; send approved emails.',
    accessNote: 'Connect on the Email Center page with your own free Google Cloud OAuth client (Gmail API). Reads job-related mail; sends only emails you approve.',
    availableFromPhase: 7,
    defaultStatus: 'NOT_CONNECTED',
  },
  {
    key: 'google_calendar',
    name: 'Google Calendar',
    category: 'calendar',
    description: 'Create interview events with reminders after your approval.',
    accessNote: 'Requires your own free Google Cloud OAuth client (Calendar API). Planned for Phase 8.',
    availableFromPhase: 8,
    defaultStatus: 'NOT_CONNECTED',
  },
];

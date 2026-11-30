/**
 * Single source of truth for navigation. app.routes.ts builds routes from this
 * list, so every sidebar entry is guaranteed to resolve (covered by a unit test).
 * `phase` > 1 means the page renders a clearly labelled "planned" screen.
 */
export interface NavItem {
  label: string;
  path: string;
  icon: string;
  /** Development phase the feature ships in. 1 = available now. */
  phase: number;
  summary: string;
  planned?: string[];
  /** Hidden from the sidebar (detail pages, onboarding). */
  hidden?: boolean;
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

export const CURRENT_PHASE = 3;

export const NAV_SECTIONS: NavSection[] = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', path: 'dashboard', icon: 'pi pi-home', phase: 1, summary: 'Your job search at a glance.' },
      { label: 'Automation', path: 'automation', icon: 'pi pi-bolt', phase: 1, summary: 'Control the career agent.' },
      {
        label: 'Analytics',
        path: 'analytics',
        icon: 'pi pi-chart-line',
        phase: 9,
        summary: 'Deep performance analytics across platforms, resume versions and time.',
        planned: ['Interview and response conversion rates', 'Platform and resume-version performance', 'Salary and match distributions', 'AI-generated weekly reports', 'CSV export'],
      },
    ],
  },
  {
    label: 'Jobs',
    items: [
      {
        label: 'Job Discovery',
        path: 'jobs',
        icon: 'pi pi-search',
        phase: 4,
        summary: 'One unified feed of opportunities from every connected source.',
        planned: ['Common job model across all platforms', 'Advanced filters and saved presets', 'Duplicate detection', 'Paste a job URL or description to import it'],
      },
      {
        label: 'LinkedIn Jobs',
        path: 'jobs/linkedin',
        icon: 'pi pi-linkedin',
        phase: 4,
        summary: 'Your hiring-post search strategy, e.g. "Angular Developer AND (Hiring OR Requirements)".',
        planned: ['Saved keyword strategies with variations', 'Opens searches in your own browser session (no scraping behind login)', 'Import posts and job URLs', 'Search history and last-success timestamps'],
      },
      {
        label: 'Naukri Jobs',
        path: 'jobs/naukri',
        icon: 'pi pi-briefcase',
        phase: 4,
        summary: 'Assisted discovery for Naukri listings.',
        planned: ['Assisted search links from your preferences', 'Job URL / description import', 'Official apply links'],
      },
      {
        label: 'AI Job Matching',
        path: 'matching',
        icon: 'pi pi-sparkles',
        phase: 3,
        summary: 'Explainable compatibility scores using local Ollama embeddings.',
        planned: ['Weighted, configurable scoring', 'Matching vs missing skills', 'Experience, salary and location fit', 'Reasons for each recommendation'],
      },
      {
        label: 'Job Verification',
        path: 'verification',
        icon: 'pi pi-verified',
        phase: 5,
        summary: 'Ghost-job and scam detection with evidence for every verdict.',
        planned: ['Posting age, repost and duplicate checks', 'Official careers-page cross-check', 'Scam signals: fees, banking requests, suspicious domains', 'Manual override with confirmation'],
      },
      {
        label: 'Companies',
        path: 'companies',
        icon: 'pi pi-building',
        phase: 5,
        summary: 'Company intelligence with sources, dates and confidence - or "Insufficient data".',
        planned: ['Company profile and business model', 'Cited employee-review summaries', 'Salary evidence', 'Layoff and risk signals'],
      },
    ],
  },
  {
    label: 'Applications',
    items: [
      {
        label: 'Applications',
        path: 'applications',
        icon: 'pi pi-send',
        phase: 6,
        summary: 'Application CRM with Kanban, table and timeline views.',
        planned: ['14 application stages', 'Exact resume version stored per application', 'Approval queue', 'CSV export'],
      },
      { label: 'Recruiters', path: 'recruiters', icon: 'pi pi-users', phase: 6, summary: 'Recruiter CRM and communication history.', planned: ['Recruiter records linked to applications', 'Credibility signals', 'Follow-up scheduling'] },
      { label: 'Referrals', path: 'referrals', icon: 'pi pi-share-alt', phase: 9, summary: 'Find relevant employees from public information and track referral requests.', planned: ['Public professional profiles only', 'Referral message drafts', 'Attempt history'] },
      { label: 'Email Center', path: 'email', icon: 'pi pi-envelope', phase: 7, summary: 'Gmail-powered recruiter communication with your approval.', planned: ['Gmail OAuth', 'Reply / interview / rejection / offer detection', 'Templates and personalised drafts', 'Approval before sending'] },
    ],
  },
  {
    label: 'Profile',
    items: [
      { label: 'Candidate Profile', path: 'profile', icon: 'pi pi-id-card', phase: 2, summary: 'Structured career profile built from your resume.', planned: ['Experience, education, projects, certifications', 'Skills you confirm', 'Job preferences that drive default filters'] },
      { label: 'Resumes', path: 'resume', icon: 'pi pi-file', phase: 2, summary: 'Upload once (PDF/DOCX), verify the extraction, manage versions.' },
      { label: 'Resume Optimizer', path: 'resume/optimizer', icon: 'pi pi-wrench', phase: 3, summary: 'ATS analysis and job-specific versions using only verified facts.', planned: ['ATS compatibility check', 'Keyword gap vs a job description', 'Suggestions - never invented experience'] },
    ],
  },
  {
    label: 'Interviews',
    items: [
      { label: 'Interview Prep', path: 'interviews/prep', icon: 'pi pi-book', phase: 8, summary: 'Role- and company-specific preparation.', planned: ['Angular, TypeScript, RxJS, NgRx and more', 'Beginner to advanced questions', 'HR preparation'] },
      { label: 'Mock Interview', path: 'interviews/mock', icon: 'pi pi-comments', phase: 8, summary: 'Timed text interviews with an AI interviewer and feedback.', planned: ['Answer evaluation', 'Technical and communication feedback', 'Performance history'] },
      { label: 'Calendar', path: 'interviews/calendar', icon: 'pi pi-calendar', phase: 8, summary: 'Interview schedule synced with Google Calendar after approval.', planned: ['Invite detection from Gmail', 'Timezone-correct events', 'Duplicate detection and reminders'] },
    ],
  },
  {
    label: 'Growth',
    items: [
      { label: 'Salary Intelligence', path: 'salary', icon: 'pi pi-indian-rupee', phase: 5, summary: 'Market estimates in LPA and monthly in-hand, with stated assumptions.', planned: ['Role and experience benchmarks', 'Fixed vs variable CTC', 'Offer comparison and negotiation help'] },
      { label: 'Skill Gaps', path: 'skills', icon: 'pi pi-chart-bar', phase: 9, summary: 'What the market asks for that your profile lacks.', planned: ['Demand from real job descriptions', 'Prioritised gaps'] },
      { label: 'Learning Roadmap', path: 'learning', icon: 'pi pi-map', phase: 9, summary: 'Weekly plans to close your skill gaps.', planned: ['Weekly plans', 'Exercises and projects', 'Progress tracking'] },
    ],
  },
  {
    label: 'System',
    items: [
      { label: 'Integrations', path: 'integrations', icon: 'pi pi-link', phase: 1, summary: 'Connection status for every platform and local service.' },
      { label: 'Notifications', path: 'notifications', icon: 'pi pi-bell', phase: 1, summary: 'Alerts from the agent and your account.' },
      { label: 'Settings', path: 'settings', icon: 'pi pi-cog', phase: 1, summary: 'Profile basics, appearance and password.' },
      { label: 'Privacy & Security', path: 'privacy', icon: 'pi pi-shield', phase: 1, summary: 'Sessions, audit trail, data export and deletion.' },
    ],
  },
];

/** Non-sidebar routes that still need a planned screen. */
export const HIDDEN_ITEMS: NavItem[] = [
  { label: 'Review resume', path: 'resume/:id/review', icon: 'pi pi-file', phase: 2, summary: 'Review and correct the details extracted from a resume.', hidden: true },
  { label: 'Job Details', path: 'jobs/:id', icon: 'pi pi-search', phase: 4, summary: 'Full job details with match, verification and company research.', hidden: true },
  { label: 'Application Details', path: 'applications/:id', icon: 'pi pi-send', phase: 6, summary: 'Timeline, documents and communication for one application.', hidden: true },
];

export const ALL_NAV_ITEMS: NavItem[] = [...NAV_SECTIONS.flatMap((s) => s.items), ...HIDDEN_ITEMS];

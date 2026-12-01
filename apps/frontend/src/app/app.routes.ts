import { Routes } from '@angular/router';
import { authGuard, guestGuard, loginGuard, onboardingGuard, signupGuard } from './core/auth/auth.guards';
import { ALL_NAV_ITEMS, NAV_SECTIONS, NavItem } from './core/navigation/nav.config';

const sectionOf = (item: NavItem) => NAV_SECTIONS.find((s) => s.items.includes(item))?.label ?? '';

/** Pages with real implementations, keyed by nav path. Lazy-loaded. */
const LIVE_PAGES: Record<string, () => Promise<unknown>> = {
  dashboard: () => import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  automation: () => import('./features/automation/automation.component').then((m) => m.AutomationComponent),
  integrations: () => import('./features/integrations/integrations.component').then((m) => m.IntegrationsComponent),
  notifications: () => import('./features/notifications/notifications.component').then((m) => m.NotificationsComponent),
  settings: () => import('./features/settings/settings.component').then((m) => m.SettingsComponent),
  privacy: () => import('./features/privacy/privacy.component').then((m) => m.PrivacyComponent),
  profile: () => import('./features/profile/profile.component').then((m) => m.ProfileComponent),
  resume: () => import('./features/resumes/resumes.component').then((m) => m.ResumesComponent),
  'resume/:id/review': () => import('./features/resumes/resume-review.component').then((m) => m.ResumeReviewComponent),
  matching: () => import('./features/matching/matching.component').then((m) => m.MatchingComponent),
  'resume/optimizer': () => import('./features/resume-optimizer/resume-optimizer.component').then((m) => m.ResumeOptimizerComponent),
  jobs: () => import('./features/jobs/jobs.component').then((m) => m.JobsComponent),
  'jobs/linkedin': () => import('./features/jobs/assisted-platform.component').then((m) => m.AssistedPlatformComponent),
  'jobs/naukri': () => import('./features/jobs/assisted-platform.component').then((m) => m.AssistedPlatformComponent),
  'jobs/:id': () => import('./features/jobs/job-detail.component').then((m) => m.JobDetailComponent),
  verification: () => import('./features/verification/verification.component').then((m) => m.VerificationComponent),
  companies: () => import('./features/companies/companies.component').then((m) => m.CompaniesComponent),
  salary: () => import('./features/salary/salary.component').then((m) => m.SalaryComponent),
  applications: () => import('./features/applications/applications.component').then((m) => m.ApplicationsComponent),
  'applications/:id': () => import('./features/applications/application-detail.component').then((m) => m.ApplicationDetailComponent),
  recruiters: () => import('./features/applications/recruiters.component').then((m) => m.RecruitersComponent),
  email: () => import('./features/email/email-center.component').then((m) => m.EmailCenterComponent),
  'interviews/prep': () => import('./features/interviews/interview-prep.component').then((m) => m.InterviewPrepComponent),
  'interviews/mock': () => import('./features/interviews/mock-interview.component').then((m) => m.MockInterviewComponent),
  'interviews/calendar': () => import('./features/interviews/interview-calendar.component').then((m) => m.InterviewCalendarComponent),
  skills: () => import('./features/career/skill-gaps.component').then((m) => m.SkillGapsComponent),
  learning: () => import('./features/career/learning.component').then((m) => m.LearningComponent),
  referrals: () => import('./features/career/referrals.component').then((m) => m.ReferralsComponent),
  analytics: () => import('./features/career/analytics.component').then((m) => m.AnalyticsComponent),
};

/** Extra route data per page (bound to component inputs). */
const PAGE_DATA: Record<string, Record<string, unknown>> = {
  'jobs/linkedin': { platform: 'linkedin' },
  'jobs/naukri': { platform: 'naukri' },
};

/** Extra guards per page. */
const PAGE_GUARDS: Record<string, Routes[number]['canActivate']> = {
  // New users land in the onboarding wizard until they finish or skip it.
  dashboard: [onboardingGuard],
};

const loadPlanned = () => import('./features/planned/planned-feature.component').then((m) => m.PlannedFeatureComponent);

/** Every nav item becomes a route: a live page, or an explicitly labelled planned page. */
export const featureRoutes: Routes = ALL_NAV_ITEMS.map((item) => {
  const live = LIVE_PAGES[item.path];
  return {
    path: item.path,
    title: `${item.label} · CareerPilot`,
    data: { navLabel: item.label, navSection: sectionOf(item), feature: item, ...(PAGE_DATA[item.path] ?? {}) },
    loadComponent: (live ?? loadPlanned) as () => Promise<never>,
    ...(PAGE_GUARDS[item.path] ? { canActivate: PAGE_GUARDS[item.path] } : {}),
  };
});

export const routes: Routes = [
  // The root URL must not fall into the empty-path auth layout below. Send it to the app;
  // authGuard then picks /signup (no account yet), /login, or lets signed-in users through.
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  // Friendly aliases
  { path: 'auth/login', redirectTo: 'login', pathMatch: 'full' },
  { path: 'auth/signup', redirectTo: 'signup', pathMatch: 'full' },
  { path: 'auth', redirectTo: 'login', pathMatch: 'full' },
  // Full-screen onboarding wizard (outside the app shell)
  {
    path: 'onboarding',
    title: 'Set up · CareerPilot',
    canActivate: [authGuard],
    loadComponent: () => import('./features/onboarding/onboarding.component').then((m) => m.OnboardingComponent),
  },
  {
    path: '',
    loadComponent: () => import('./features/auth/auth-layout.component').then((m) => m.AuthLayoutComponent),
    canActivate: [guestGuard],
    children: [
      { path: 'login', title: 'Sign in · CareerPilot', canActivate: [loginGuard], loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent) },
      { path: 'signup', title: 'Create account · CareerPilot', canActivate: [signupGuard], loadComponent: () => import('./features/auth/signup.component').then((m) => m.SignupComponent) },
      { path: 'forgot-password', title: 'Reset password · CareerPilot', loadComponent: () => import('./features/auth/forgot-password.component').then((m) => m.ForgotPasswordComponent) },
      { path: 'reset-password', title: 'New password · CareerPilot', loadComponent: () => import('./features/auth/reset-password.component').then((m) => m.ResetPasswordComponent) },
    ],
  },
  {
    path: '',
    loadComponent: () => import('./layouts/app-shell.component').then((m) => m.AppShellComponent),
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      ...featureRoutes,
      { path: '**', title: 'Not found · CareerPilot', data: { navLabel: 'Not found' }, loadComponent: () => import('./features/not-found/not-found.component').then((m) => m.NotFoundComponent) },
    ],
  },
];

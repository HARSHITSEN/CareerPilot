import { expect, test } from '@playwright/test';

/** Phase 6 journey (no internet): prepare an application from a job, apply on the official site, track it, recruiters. */
const EMAIL = 'first.run@example.com';
const PASSWORD = 'FirstRun12345';
const SHOTS = process.env['E2E_SCREENSHOTS'];
const shot = (name: string) => (SHOTS ? `${SHOTS}/${name}.png` : undefined);

const JD = `Senior Angular Developer
Company: Orbit Labs
Location: Pune (Hybrid)
We are hiring an Angular Developer with 3-6 years of experience in Angular, RxJS, NgRx and TypeScript.
- Build dashboards for our payments platform
Apply through our careers page.`;

test.describe.configure({ mode: 'serial' });
test.skip(!process.env['E2E_ISOLATED'], 'Requires the isolated stack: npm run test:browser');
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto('/login');
  await page.getByLabel('Email').fill(EMAIL);
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('prepare an application from a job: tailored resume + cover letter, never auto-submitted', async ({ page }) => {
  await page.goto('/jobs');
  await page.getByRole('button', { name: 'Import job' }).click();
  await page.getByLabel('Job description').fill(JD);
  await page.getByRole('button', { name: 'Import & score' }).click();
  await expect(page).toHaveURL(/\/jobs\/[a-z0-9]+$/);

  await page.getByRole('button', { name: 'Prepare application' }).click();
  await expect(page).toHaveURL(/\/applications\/[a-z0-9]+$/);
  await expect(page.getByRole('heading', { name: 'Tailored resume' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cover letter' })).toBeVisible();
  await expect(page.getByText(/role at Orbit Labs/)).toBeVisible();
  await expect(page.getByText(/CareerPilot never submits applications on your behalf/)).toBeVisible();
  await expect(page.getByText('Ready to apply').first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('50-application-detail'), fullPage: true });

  await page.getByRole('button', { name: "I've applied" }).click();
  await expect(page.getByText('Marked as applied')).toBeVisible();
  await expect(page.getByText('You confirmed you applied on the official site.')).toBeVisible();

  // the job page now links to the application instead of preparing a second one
  await page.getByRole('button', { name: 'Job details' }).click();
  await expect(page.getByRole('button', { name: 'View application' })).toBeVisible();
});

test('applications: approvals, board and table views', async ({ page }) => {
  await page.goto('/applications');
  await expect(page.getByRole('heading', { name: 'Applications' })).toBeVisible();
  await expect(page.getByText('Nothing waiting for approval')).toBeVisible();
  await page.getByText('Board', { exact: true }).click();
  await expect(page.getByRole('heading', { name: /^Applied/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Senior Angular Developer/ }).first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('51-applications-board'), fullPage: true });
  await page.getByText('Table', { exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Stage' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Export CSV' })).toHaveAttribute('href', '/api/applications/export.csv');
  if (SHOTS) await page.screenshot({ path: shot('52-applications-table'), fullPage: true });
});

test('recruiters can be added and linked to an application', async ({ page }) => {
  await page.goto('/recruiters');
  await page.getByLabel('Name').fill('Priya Sharma');
  await page.getByLabel('Title').fill('Talent Partner');
  await page.getByLabel('Company').fill('Orbit Labs');
  await page.getByLabel('Email').fill('priya@orbit.example');
  await page.getByRole('button', { name: 'Add recruiter' }).click();
  await expect(page.getByText('Recruiter added')).toBeVisible();
  await expect(page.getByText('Talent Partner · Orbit Labs')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('53-recruiters'), fullPage: true });

  await page.goto('/applications');
  await page.getByText('Table', { exact: true }).click();
  await page.getByRole('link', { name: 'Senior Angular Developer' }).first().click();
  await page.getByRole('combobox', { name: 'Recruiter' }).click();
  await page.getByRole('option', { name: 'Priya Sharma' }).click();
  await expect(page.getByText('Saved')).toBeVisible();
});

test('automation center shows the live task queue and readiness', async ({ page }) => {
  await page.goto('/automation');
  await expect(page.getByRole('heading', { name: 'Task queue' })).toBeVisible();
  await expect(page.getByText('Background task queue')).toBeVisible();
  await expect(page.getByText(/CareerPilot never submits an application for you/)).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('54-automation'), fullPage: true });
});

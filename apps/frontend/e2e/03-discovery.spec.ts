import { expect, test } from '@playwright/test';

/** Phase 4 journey (no internet needed): import a LinkedIn job by paste → job details; assisted search pages. */
const EMAIL = 'first.run@example.com';
const PASSWORD = 'FirstRun12345';
const SHOTS = process.env['E2E_SCREENSHOTS'];
const shot = (name: string) => (SHOTS ? `${SHOTS}/${name}.png` : undefined);

const LINKEDIN_POST = `We're hiring! Angular Developer
Company: Stark Digital
Location: Bengaluru (Hybrid)
Looking for an Angular Developer with 3-6 years of experience in Angular, RxJS, NgRx and TypeScript.
- Build enterprise dashboards
- Write unit tests with Jasmine
Immediate joiners preferred. CTC 15-22 LPA.`;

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

test('LinkedIn page: strategies open LinkedIn searches; pasted job is scored and attributed', async ({ page }) => {
  await page.goto('/jobs/linkedin');
  await expect(page.getByRole('heading', { name: 'LinkedIn jobs' })).toBeVisible();
  // suggested strategies were added in 01-first-run
  await expect(page.getByText('Senior Angular Developer AND (Hiring OR Requirements)')).toBeVisible();
  await expect(page.getByRole('button', { name: /LinkedIn posts/ }).first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('30-linkedin'), fullPage: true });

  await page.getByRole('button', { name: 'Paste a LinkedIn job' }).click();
  await page.getByLabel('Job description').fill(LINKEDIN_POST);
  await page.getByRole('button', { name: 'Import & score' }).click();
  await expect(page).toHaveURL(/\/jobs\/[a-z0-9]+$/);
  await expect(page.getByText('Stark Digital', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('Score breakdown')).toBeVisible();
  await expect(page.getByText('LinkedIn', { exact: true }).first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('31-job-detail'), fullPage: true });

  await page.getByRole('button', { name: 'Shortlist' }).click();
  await expect(page.getByRole('button', { name: 'Shortlisted' })).toBeVisible();
});

test('Job discovery feed lists, filters and shortlists jobs', async ({ page }) => {
  await page.goto('/jobs');
  await expect(page.getByRole('heading', { name: 'Job discovery' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Automatic sources' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Angular Developer' }).first()).toBeVisible();
  await page.getByLabel('Shortlisted').check();
  await expect(page.getByText(/^1 job$/)).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('32-discovery'), fullPage: true });
});

test('Naukri page builds assisted searches with filters', async ({ page }) => {
  await page.goto('/jobs/naukri');
  await expect(page.getByRole('heading', { name: 'Naukri jobs' })).toBeVisible();
  await page.getByLabel('Keywords').fill('Angular Developer');
  await page.getByLabel('City').fill('Pune');
  await page.getByRole('button', { name: 'Build searches' }).click();
  const link = page.getByRole('link', { name: /Naukri/ }).last();
  await expect(link).toHaveAttribute('href', /naukri\.com\/angular-developer-jobs-in-pune/);
  await expect(link).toHaveAttribute('target', '_blank');
});

test('Adzuna source asks for the user\'s own free key before a search can be added', async ({ page }) => {
  await page.goto('/jobs');
  await page.getByRole('combobox', { name: 'Source type' }).click();
  await page.getByRole('option', { name: 'Adzuna India (all job sites)' }).click();
  const form = page.getByTestId('adzuna-key-form');
  await expect(form).toBeVisible();
  await expect(form.getByRole('link', { name: 'developer.adzuna.com' })).toHaveAttribute('href', 'https://developer.adzuna.com/signup');
  await expect(page.getByRole('button', { name: 'Add source' })).toHaveCount(0); // no search without a key
  const save = page.getByRole('button', { name: 'Save Adzuna key' });
  await expect(save).toBeDisabled();
  await page.getByLabel('Adzuna application ID').fill('abcd1234');
  await page.getByLabel('Adzuna application key').fill('0123456789abcdef');
  await expect(save).toBeEnabled();
  await expect(page.getByLabel('Adzuna application key')).toHaveAttribute('type', 'password');
});

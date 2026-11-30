import { expect, test } from '@playwright/test';
import { makePdf, RESUME_LINES } from '../../backend/test/fixtures';

/**
 * First-run journey on a FRESH installation. Only runs in the isolated stack
 * (`npm run test:browser`), which starts from an empty test database.
 */
const EMAIL = 'first.run@example.com';
const PASSWORD = 'FirstRun12345';
const SHOTS = process.env['E2E_SCREENSHOTS'];
const shot = (name: string) => (SHOTS ? `${SHOTS}/${name}.png` : undefined);

test.describe.configure({ mode: 'serial' });
test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
});
test.skip(!process.env['E2E_ISOLATED'], 'Requires the isolated stack: npm run test:browser');

test('fresh install: localhost root, /login and /auth/login all redirect to /signup', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/signup$/);
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await page.goto('/login');
  await expect(page).toHaveURL(/\/signup$/);
  await page.goto('/auth/login');
  await expect(page).toHaveURL(/\/signup$/);
  await page.goto('/automation');
  await expect(page).toHaveURL(/\/signup$/);
});

test('signup leads into onboarding: resume upload auto-fills the profile → check → preferences → dashboard', async ({ page }) => {
  await page.goto('/signup');
  await page.getByLabel('Full name').fill('Arjun Mehta');
  await page.getByLabel('Email').fill(EMAIL);
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();

  // Step 1 - resume first; auto-fill is on by default, consent is required
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole('heading', { name: 'Start with your resume' })).toBeVisible();
  await expect(page.locator('#resume-autofill')).toBeChecked();
  if (SHOTS) await page.screenshot({ path: shot('10-onboarding-resume'), fullPage: true });
  const file = { name: 'Arjun Mehta CV.pdf', mimeType: 'application/pdf', buffer: makePdf(RESUME_LINES) };
  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByText('Please tick the consent box')).toBeVisible();
  await page.locator('#resume-consent').check({ force: true });
  await page.locator('input[type=file]').setInputFiles({ ...file });

  // Step 2 - everything was filled automatically from the resume
  await expect(page.getByRole('heading', { name: 'Your profile is filled in' })).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('input[formcontrolname=phone]')).toHaveValue('+91 91234 56789');
  await expect(page.locator('input[formcontrolname=currentDesignation]')).toHaveValue('Angular Developer');
  await expect(page.locator('input[formcontrolname=currentCompany]')).toHaveValue('Nimbus Tech');
  await expect(page.getByText('NgRx', { exact: true })).toBeVisible();
  await expect(page.locator('input[formcontrolname=company]').first()).toHaveValue('Nimbus Tech');
  await expect(page.locator('input[formcontrolname=institution]').first()).toHaveValue('Pune University');
  await page.locator('input[formcontrolname=targetDesignation]').fill('Senior Angular Developer');
  if (SHOTS) await page.screenshot({ path: shot('11-onboarding-review'), fullPage: true });
  await page.getByRole('button', { name: 'Save to profile' }).click();

  // Step 3 - preferences
  await expect(page.getByRole('heading', { name: 'What jobs should we look for?' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip this step' }).click();

  // Done
  await expect(page.getByRole('heading', { name: "You're all set" })).toBeVisible();
  await page.getByRole('button', { name: 'Go to dashboard' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText('Master resume parsed')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('12-dashboard-after-onboarding'), fullPage: true });
});

test('profile page: saved data, auto-fill menu, completeness, and suggested search strategies', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(EMAIL);
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/); // onboarding finished -> no wizard

  await page.goto('/profile');
  await expect(page.getByRole('img', { name: /Profile \d+% complete/ })).toBeVisible();
  await expect(page.locator('input[formcontrolname=company]').nth(1)).toHaveValue('PixelWorks');
  if (SHOTS) await page.screenshot({ path: shot('13-profile'), fullPage: true });

  await page.getByRole('button', { name: 'Auto-fill from resume' }).click();
  await page.getByRole('menuitem', { name: 'Fill empty fields only' }).click();
  await expect(page.getByText('Profile filled from your resume')).toBeVisible();
  await expect(page.locator('input[formcontrolname=targetDesignation]')).toHaveValue('Senior Angular Developer');

  await page.getByRole('tab', { name: 'Search strategies' }).click();
  await page.getByRole('button', { name: 'Add suggested' }).click();
  await expect(page.getByText('Senior Angular Developer AND (Hiring OR Requirements)')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('14-presets'), fullPage: true });

  await page.goto('/resume');
  await expect(page.getByText('Arjun Mehta CV.pdf')).toBeVisible();
  await expect(page.getByText('Master', { exact: true })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('15-resumes'), fullPage: true });
});

test('once an account exists: root -> /login, /signup -> /login', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/signup');
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/auth/signup');
  await expect(page).toHaveURL(/\/login$/);
});

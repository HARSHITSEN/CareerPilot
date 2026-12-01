import { expect, test } from '@playwright/test';

/** Phase 9 journey: skill gaps → learning roadmap, referrals, analytics. */
const EMAIL = 'first.run@example.com';
const PASSWORD = 'FirstRun12345';
const SHOTS = process.env['E2E_SCREENSHOTS'];
const shot = (name: string) => (SHOTS ? `${SHOTS}/${name}.png` : undefined);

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

test('skill gaps are computed from collected jobs, or honestly reported as insufficient', async ({ page }) => {
  await page.goto('/skills');
  await expect(page.getByRole('heading', { name: 'Skill gaps' })).toBeVisible();
  await expect(page.getByText(/Insufficient data|Based on \d+ job/)).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('80-skill-gaps'), fullPage: true });
});

test('learning roadmap: add a skill, tick an item', async ({ page }) => {
  await page.goto('/learning');
  await page.getByLabel('Skills to learn').fill('Docker');
  await page.getByRole('button', { name: 'Add to roadmap' }).click();
  await expect(page.getByRole('heading', { name: 'Week 1: Docker' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Open Read: Docker get started/ })).toHaveAttribute('href', 'https://docs.docker.com/get-started/');
  await page.locator('p-checkbox').first().click();
  await expect(page.getByText(/Overall progress: \d+%/)).toBeVisible();
  await expect(page.getByText('Overall progress: 0%')).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: shot('81-learning'), fullPage: true });
});

test('referrals: record a contact and draft a request', async ({ page }) => {
  await page.goto('/referrals');
  await page.getByLabel('Contact name').fill('Priya Sharma');
  await page.getByLabel('Company').fill('Orbit Labs');
  await page.getByRole('button', { name: 'Add contact' }).click();
  await expect(page.getByText('Contact added')).toBeVisible();
  await page.getByRole('button', { name: 'Draft request message' }).first().click();
  await expect(page.getByText('Hi Priya,')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('82-referrals'), fullPage: true });
});

test('analytics shows the funnel, weekly report and CSV export', async ({ page }) => {
  await page.goto('/analytics');
  await expect(page.getByRole('heading', { name: 'Weekly report' })).toBeVisible();
  await expect(page.getByText('Response rate')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Export CSV' })).toHaveAttribute('href', '/api/analytics/report.csv');
  if (SHOTS) await page.screenshot({ path: shot('83-analytics'), fullPage: true });
});

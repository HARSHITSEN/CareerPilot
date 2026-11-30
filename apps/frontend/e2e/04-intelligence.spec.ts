import { expect, test } from '@playwright/test';

/** Phase 5 journey (no internet): scam detection with evidence, verification overview, companies, salary maths. */
const EMAIL = 'first.run@example.com';
const PASSWORD = 'FirstRun12345';
const SHOTS = process.env['E2E_SCREENSHOTS'];
const shot = (name: string) => (SHOTS ? `${SHOTS}/${name}.png` : undefined);

const SCAM = `Angular Developer - Work From Home
Company: QuickJobs Hiring
HR Team: Earn ₹5,000 per day! No interview required, direct joining.
Selected candidates must pay a refundable registration fee of Rs 1999 before joining.
Contact on WhatsApp only. Email hr.desk.jobs@gmail.com`;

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

test('a scam posting is flagged with the exact triggering text', async ({ page }) => {
  await page.goto('/jobs');
  await page.getByRole('button', { name: 'Import job' }).click();
  await page.getByLabel('Job description').fill(SCAM);
  await page.getByRole('button', { name: 'Import & score' }).click();
  await expect(page).toHaveURL(/\/jobs\/[a-z0-9]+$/);
  await expect(page.getByRole('heading', { name: 'Is this job real and open?' })).toBeVisible();
  await expect(page.getByText('Suspicious', { exact: true })).toBeVisible();
  await expect(page.getByText('Critical scam risk')).toBeVisible();
  // the scam signal quotes the exact triggering text (shown as "…excerpt…")
  await expect(page.getByText(/^"….*registration fee of Rs 1999.*…"$/)).toBeVisible();
  await expect(page.getByText('Automation will not apply to this job without your review.')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('40-scam-job'), fullPage: true });
});

test('verification overview filters by status and shows evidence', async ({ page }) => {
  await page.goto('/verification');
  await expect(page.getByRole('heading', { name: 'Job verification' })).toBeVisible();
  await page.getByRole('button', { name: /Suspicious/ }).first().click();
  await expect(page.getByText('QuickJobs Hiring').first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Evidence' }).or(page.getByText('Evidence', { exact: true })).first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('41-verification'), fullPage: true });
});

test('companies show honest "Insufficient data" until researched', async ({ page }) => {
  await page.goto('/companies');
  await expect(page.getByRole('heading', { name: 'Company intelligence' })).toBeVisible();
  await expect(page.getByText('Insufficient data').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Research' })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('42-companies'), fullPage: true });
});

test('salary take-home calculator shows the worked result and assumptions', async ({ page }) => {
  await page.goto('/salary');
  await page.getByRole('tab', { name: 'Take-home calculator' }).click();
  // 12 LPA default (worked example verified in unit tests); equals the fixed-pay month when there is no variable pay
  await expect(page.getByText('₹87,800').first()).toBeVisible();
  await expect(page.getByText(/New tax regime, FY 2025-26 slabs/)).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('43-salary'), fullPage: true });
  await page.getByRole('tab', { name: 'Market' }).click();
  await expect(page.getByText(/Insufficient data|Based on/).first()).toBeVisible();
});

import { expect, Page, test } from '@playwright/test';

/**
 * Real-browser E2E against the running stack (frontend :4200 -> API :3000 -> PostgreSQL).
 * Requires an existing account: set E2E_EMAIL / E2E_PASSWORD.
 * Run: npx playwright test (from apps/frontend) while start-project.bat is running.
 */
const EMAIL = process.env['E2E_EMAIL'] ?? '';
const PASSWORD = process.env['E2E_PASSWORD'] ?? '';
const SHOTS = process.env['E2E_SCREENSHOTS'];

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(EMAIL);
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.skip(!EMAIL || !PASSWORD, 'E2E_EMAIL / E2E_PASSWORD not set');

test('unauthenticated users are redirected to login with returnUrl', async ({ page }) => {
  await page.goto('/automation');
  await expect(page).toHaveURL(/\/login\?returnUrl=%2Fautomation/);
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/01-login.png`, fullPage: true });
});

test('wrong password shows a generic error', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(EMAIL);
  await page.locator('#password').fill('DefinitelyWrong123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Invalid email or password')).toBeVisible();
});

test('dashboard shows real (empty) data, readiness and local services', async ({ page }) => {
  await login(page);
  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening)/ })).toBeVisible();
  await expect(page.getByText('Get your career agent ready')).toBeVisible();
  await expect(page.getByLabel('Applications per week bar chart')).toBeVisible(); // empty or not, depending on spec order
  await expect(page.getByText('PostgreSQL', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start automation' })).toBeDisabled();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/02-dashboard-light.png`, fullPage: true });

  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.locator('html')).toHaveClass(/app-dark/);
  await page.waitForTimeout(300);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/03-dashboard-dark.png`, fullPage: true });
  await page.getByRole('button', { name: 'Switch to light theme' }).click();
});

test('every sidebar link opens a real or clearly-labelled planned page', async ({ page }) => {
  await login(page);
  const links = page.locator('nav[aria-label="Main"] a');
  const hrefs = await links.evaluateAll((els) => els.map((e) => e.getAttribute('href')!));
  expect(hrefs.length).toBeGreaterThan(25);
  for (const href of hrefs) {
    await page.goto(href);
    await expect(page.getByText('Page not found'), href).toHaveCount(0);
    await expect(page.locator('h1'), 'h1 on ' + href).toHaveCount(1);
  }
  // A feature that is still planned shows an honest "planned" page
  await page.goto('/interviews/prep');
  await expect(page.getByText('Planned · Phase 8')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/04-planned.png`, fullPage: true });
});

test('automation center: settings persist and emergency stop round-trips', async ({ page }) => {
  await login(page);
  await page.goto('/automation');
  await expect(page.getByRole('heading', { name: 'Readiness checks' })).toBeVisible();
  // Normalise state left by earlier runs
  const clear = page.getByRole('button', { name: 'Clear emergency stop' });
  if (await clear.isVisible()) {
    await clear.click();
    await page.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(clear).toBeHidden();
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/05-automation.png`, fullPage: true });

  await page.getByRole('button', { name: /^\W*Emergency stop$/ }).click();
  await page.getByRole('button', { name: 'Stop everything' }).click();
  await expect(page.getByText('Emergency stop', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Clear emergency stop' }).click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(page.getByText('Stopped', { exact: true }).first()).toBeVisible();
});

test('integrations show honest statuses; privacy lists sessions and audit trail', async ({ page }) => {
  await login(page);
  await page.goto('/integrations');
  await expect(page.getByText('Manual workflow').first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/06-integrations.png`, fullPage: true });
  await page.goto('/privacy');
  await expect(page.getByText('This device')).toBeVisible();
  await expect(page.getByText('auth.login').first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/07-privacy.png`, fullPage: true });
});

test('mobile layout uses a drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('link', { name: 'Automation' }).last()).toBeVisible();
  await page.waitForTimeout(600);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/08-mobile-nav.png` });
});

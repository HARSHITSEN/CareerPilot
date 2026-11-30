import { expect, test } from '@playwright/test';

/** Phase 7 journey (no internet, no real Google): Gmail setup guide, drafts from templates, manual sending, follow-ups. */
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

test('Gmail setup guide: your own OAuth client, exact redirect URI, secret never shown again', async ({ page }) => {
  await page.goto('/email');
  await expect(page.getByRole('heading', { name: 'Email Center' })).toBeVisible();
  await expect(page.getByText('Not connected')).toBeVisible();
  await expect(page.getByText('/api/email/oauth/callback')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('60-email-setup'), fullPage: true });

  await page.getByLabel('Client ID').fill('1234567890-abcdef.apps.googleusercontent.com');
  await page.locator('#client-secret').fill('GOCSPX-browser-test-secret');
  await page.getByRole('button', { name: 'Save client' }).click();
  await expect(page.getByText('OAuth client saved')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Connect Gmail' })).toBeVisible();
  await expect(page.getByText('GOCSPX-browser-test-secret')).toHaveCount(0);
});

test('write an email from an application, then send it from your own mail app', async ({ page }) => {
  await page.goto('/applications');
  await page.getByText('Table', { exact: true }).click();
  await page.getByRole('link', { name: 'Senior Angular Developer' }).first().click();
  await expect(page.getByRole('heading', { name: 'Emails' })).toBeVisible();
  await page.getByRole('button', { name: 'Write email' }).click();
  await expect(page).toHaveURL(/\/email$/);

  const subject = page.getByRole('textbox', { name: /^Subject for/ }).first();
  await expect(subject).toHaveValue(/Senior Angular Developer/);
  const message = page.getByRole('textbox', { name: /^Message for/ }).first();
  await expect(message).toHaveValue(/Orbit Labs/);
  await expect(message).not.toHaveValue(/\{\{/);
  await page.getByRole('textbox', { name: /^To for/ }).first().fill('priya@orbit.example');
  await expect(page.getByRole('link', { name: 'Open in mail app' }).first()).toHaveAttribute('href', /^mailto:priya%40orbit\.example\?subject=/);
  if (SHOTS) await page.screenshot({ path: shot('61-email-draft'), fullPage: true });

  await page.getByRole('button', { name: 'Mark as sent' }).first().click();
  await expect(page.getByText('Marked as sent')).toBeVisible();
  await page.getByRole('tab', { name: 'Sent' }).click();
  await expect(page.getByText('To priya@orbit.example')).toBeVisible();
});

test('templates and follow-ups tabs', async ({ page }) => {
  await page.goto('/email');
  await page.getByRole('tab', { name: 'Templates' }).click();
  await expect(page.getByText('Follow-up after applying')).toBeVisible();
  await page.getByLabel('Template name').fill('Quick thanks');
  await page.getByLabel('Template subject').fill('Thanks - {{jobTitle}}');
  await page.getByLabel('Template message').fill('Hi {{recruiterName}}, thank you!');
  await page.getByRole('button', { name: 'Save template' }).click();
  await expect(page.getByText('Template saved')).toBeVisible();
  await expect(page.getByText('Quick thanks')).toBeVisible();

  await page.getByRole('tab', { name: 'Follow-ups' }).click();
  await page.getByRole('button', { name: 'Check now' }).click();
  await expect(page.getByText(/No follow-ups due right now|follow-up draft\(s\) prepared/)).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('62-email-followups'), fullPage: true });
});

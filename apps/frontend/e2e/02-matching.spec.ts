import { expect, test } from '@playwright/test';

/** Phase 3 journey: paste a JD → explainable score → optimize resume → tailored version. Runs after 01-first-run. */
const EMAIL = 'first.run@example.com';
const PASSWORD = 'FirstRun12345';
const SHOTS = process.env['E2E_SCREENSHOTS'];
const shot = (name: string) => (SHOTS ? `${SHOTS}/${name}.png` : undefined);

const JD = `Senior Angular Developer
Company: Orbit Payments
Location: Pune (Hybrid)

We are hiring a Senior Angular Developer with 3-6 years of experience.
Responsibilities:
- Build dashboards with Angular and RxJS
- Manage state with NgRx
Requirements:
- TypeScript, SCSS, Jasmine
- Bachelor's degree
Nice to have: Docker
CTC 18-26 LPA`;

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

test('analyze a pasted job and see an explainable breakdown', async ({ page }) => {
  await page.goto('/matching');
  await expect(page.getByRole('heading', { name: 'AI job matching' })).toBeVisible();
  await page.getByLabel('Job description').fill(JD);
  await page.getByRole('button', { name: 'Analyze match' }).click();
  await expect(page.getByRole('heading', { name: 'Senior Angular Developer', level: 2 })).toBeVisible();
  await expect(page.getByText('Score breakdown')).toBeVisible();
  await expect(page.getByText('Technical skills', { exact: false }).first()).toBeVisible();
  await expect(page.getByText(/Not generated - no local AI model/)).toBeVisible();
  await expect(page.getByRole('img', { name: /Match score \d+ out of 100/ }).first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('20-matching'), fullPage: true });
});

test('optimize the resume for that job and create a tailored version', async ({ page }) => {
  await page.goto('/matching');
  await page.getByRole('button', { name: 'Optimize resume for this job' }).click();
  await expect(page).toHaveURL(/\/resume\/optimizer\?jobId=/);
  await expect(page.getByRole('heading', { name: /ATS readiness \d+\/100/ })).toBeVisible();
  await expect(page.getByText('Job keyword coverage')).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('21-optimizer'), fullPage: true });
  await page.getByRole('button', { name: 'Create tailored version' }).click();
  await expect(page.getByRole('dialog')).toContainText('Arjun Mehta');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('complementary', { name: 'Resume versions' }).getByText('Tailored: Senior Angular Developer')).toBeVisible();
});

test('settings show local AI status honestly', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Local AI (Ollama)' })).toBeVisible();
  await expect(page.getByText('Not connected')).toBeVisible();
  await expect(page.getByText(/ollama pull qwen2.5:7b/).first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('22-settings-ai'), fullPage: true });
});

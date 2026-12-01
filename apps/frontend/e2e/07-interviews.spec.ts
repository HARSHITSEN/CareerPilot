import { expect, test } from '@playwright/test';

/** Phase 8 journey (no internet): prep questions, a timed mock interview with feedback, calendar with .ics. */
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

test('interview prep shows curated questions with key points and model answers', async ({ page }) => {
  await page.goto('/interviews/prep');
  await expect(page.getByRole('heading', { name: 'Interview preparation' })).toBeVisible();
  const first = page.locator('article button').first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(page.getByText('Key points to cover').first()).toBeVisible();
  await expect(page.getByText('Model answer').first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('70-interview-prep'), fullPage: true });
});

test('mock interview: answer, get rubric feedback, finish with a score', async ({ page }) => {
  await page.goto('/interviews/mock');
  await page.getByRole('combobox', { name: 'Topic' }).click();
  await page.getByRole('option', { name: 'RxJS' }).click();
  await page.getByRole('spinbutton', { name: 'Number of questions' }).fill('1');
  await page.getByRole('button', { name: 'Start interview' }).click();
  await expect(page.getByText('question 1 of 1')).toBeVisible();
  await page.getByLabel('Your answer').fill('switchMap cancels the previous request and mergeMap runs in parallel; concatMap keeps order and exhaustMap ignores while busy. Subjects multicast; BehaviorSubject keeps the current value. Use the async pipe or takeUntilDestroyed. For example in my project we used switchMap for search.');
  await page.getByRole('button', { name: 'Submit answer' }).click();
  await expect(page.getByText(/Interview complete: \d+\/100/)).toBeVisible();
  await expect(page.getByText(/^Covered:/).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: shot('71-mock-interview'), fullPage: true });
});

test('calendar: add an interview in its own time zone and download .ics', async ({ page }) => {
  await page.goto('/interviews/calendar');
  await expect(page.getByRole('heading', { name: 'Interview calendar' })).toBeVisible();
  await page.getByLabel('Title').fill('Technical round');
  await page.getByLabel('Company').fill('Orbit Labs');
  const nextYear = new Date().getFullYear() + 1;
  await page.getByLabel('Start time').fill(`${nextYear}-01-15T15:00`);
  await page.getByLabel('Meeting link').fill('https://meet.google.com/abc-defg-hij');
  await page.getByRole('button', { name: 'Add interview' }).click();
  await expect(page.getByText('Interview added')).toBeVisible();
  await expect(page.getByText('Technical round').first()).toBeVisible();
  await expect(page.getByRole('link', { name: '.ics' }).first()).toHaveAttribute('href', /\/api\/interviews\/[a-z0-9]+\/ics$/);
  await expect(page.getByRole('link', { name: /Join/ }).first()).toHaveAttribute('href', 'https://meet.google.com/abc-defg-hij');
  if (SHOTS) await page.screenshot({ path: shot('72-interview-calendar'), fullPage: true });
});

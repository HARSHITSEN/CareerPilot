import { expect, test } from '@playwright/test';

/** Production single-port mode only (npm run test:browser -- --prod): headers, caching and a CSP-clean app. */
test.skip(!process.env['E2E_PROD'], 'Runs only against the production build: npm run test:browser -- --prod');

test('serves the app with a strict Content-Security-Policy and sane caching', async ({ request }) => {
  const res = await request.get('/dashboard');
  expect(res.status()).toBe(200);
  const csp = res.headers()['content-security-policy'];
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(res.headers()['cache-control']).toBe('no-cache');
  expect(res.headers()['x-content-type-options']).toBe('nosniff');
  expect(await res.text()).not.toMatch(/<script>(?!\s*<\/script>)/); // no inline scripts in index.html

  const html = await res.text();
  const asset = html.match(/src="(main-[A-Z0-9]+\.js)"/)?.[1];
  expect(asset).toBeTruthy();
  const js = await request.get(`/${asset}`);
  expect(js.headers()['cache-control']).toContain('immutable');
  expect((await request.get('/missing-file-123.js')).status()).toBe(404);
  expect((await request.get('/..%2f..%2fpackage.json')).status()).not.toBe(200);
  expect((await request.get('/api/health/live')).status()).toBe(200);
});

test('no page violates the Content-Security-Policy', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to (execute|load|apply)/i.test(m.text())) violations.push(m.text());
  });
  page.on('pageerror', (e) => violations.push(e.message));
  await page.goto('/login');
  await page.getByLabel('Email').fill('first.run@example.com');
  await page.locator('#password').fill('FirstRun12345');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  for (const path of ['/dashboard', '/jobs', '/applications', '/email', '/interviews/calendar', '/analytics', '/settings']) {
    await page.goto(path);
    await expect(page.locator('h1')).toHaveCount(1);
  }
  // Styles applied (critical CSS is not inlined, the stylesheet must load under the CSP)
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).not.toBe('rgba(0, 0, 0, 0)');
  expect(violations).toEqual([]);
});

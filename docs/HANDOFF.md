# Work-in-progress handoff

_Updated: 2026-12-01 · **All 10 phases complete** (branches phase-4 … phase-10, each containing the previous ones; the user merges them into main via PRs)._

## Environment notes (important)
- PC has 7.8 GB RAM and is usually under memory pressure while the user's stack runs.
- **Always build/test with `NG_PERSISTENT_BUILD_CACHE=0`** and a separate `--output-path`: a second Angular build
  sharing `apps/frontend/.angular/cache` with the user's running dev server hangs indefinitely.
- Don't use `node -e` with backticks or `${}` inside bash heredocs/strings - use the Write/Edit tools.
- Prisma 7: after `prisma migrate dev`, run `npx prisma generate` (not automatic).
- Git: one branch per phase (phase-N), push when tested; user merges into main (prod) via PR. Never push to main.
- Browser tests build the web app once and serve it statically (no second ng serve).
- Tests: backend unit `npx jest --config jest.config.js`; backend e2e `node test/run-e2e.mjs`;
  frontend unit `NG_PERSISTENT_BUILD_CACHE=0 npx ng test --watch=false`; browser `node infrastructure/scripts/browser-e2e.mjs`.
- The user has a real account in the main DB - never touch it; tests use the test DB.

## Phase notes
- **4 Job discovery:** DONE (branch phase-4). Identical JD text at *different* companies is kept on purpose -
  Phase 5 ghost detection should flag it (JobDescription.contentHash).
- **5 Job intelligence:** DONE (branch phase-5). Phase 6 must call VerificationService + safeToAutoApply before acting on any job.
- Full backend e2e now takes > 5 min on this PC - run it in the background (`run_in_background`) and wait for the notification.
- **6 Application automation:** DONE (branch phase-6). Code in `apps/backend/src/applications/`:
  queue.service.ts (PostgreSQL queue, poll loop off in NODE_ENV=test - tests call `scheduleDue()` + `drain()`),
  pipeline.service.ts (PIPELINE_RUN / PREPARE_APPLICATION handlers, every step re-checks state),
  candidate-selection.ts (pure rules + limits), cover-letter.ts (facts only, no AI), applications/recruiters services.
  Start/resume sets nextScheduledRunAt=now; stop/emergency cancels queued tasks. Nothing is ever submitted.
  Phase 7 should add EMAIL_EVENT ApplicationEvents (source 'EMAIL_EVENT') and use Application.followUpAt.
- **7 Communication:** DONE (branch phase-7). `apps/backend/src/email/`: google.client.ts (endpoints overridable only in
  NODE_ENV=test via GOOGLE_AUTH_BASE/GOOGLE_TOKEN_BASE/GMAIL_API_BASE), gmail-connection.service.ts (OAuthState table, PKCE,
  encrypted creds in PlatformConnection 'gmail'), email.service.ts (sync/classify/link, drafts, send, follow-ups),
  EmailScheduler (queue tick hook, hourly). Phase 8 can read INTERVIEW_INVITE emails (EmailMessage.category) to propose interviews.
- **8 Interviews:** DONE (branch phase-8). `apps/backend/src/interviews/`: question-bank.ts (curated, offline), scoring.ts
  (rubric), invite-parser.ts (dates/zones/links with evidence), ics.ts, prep.service.ts (mock interviews; bank ids in
  MockInterview.questionIds), interviews.service.ts (CRUD, proposals, Google Calendar sync with explicit confirm).
  Calendar OAuth lives in email/gmail-connection.service.ts (provider 'google_calendar', same OAuth client, same callback).
- **9 Career intelligence:** DONE (branch phase-9). `apps/backend/src/career/`: career-math.ts (pure: gaps, roadmap,
  referral text, stats helpers), career.service.ts (gaps, roadmap, referrals), insights.service.ts (analytics report + CSV).
- **10 Reliability:** DONE (branch phase-10). `apps/backend/src/common/serve-web.ts` (SERVE_WEB_DIR → SPA + strict CSP),
  `infrastructure/scripts/start-production.mjs`, health task-queue check, docs/deployment.md, SECURITY.md.
  Browser suite in production mode: `node infrastructure/scripts/browser-e2e.mjs --prod` (E2E_PROD=1 enables e2e/09-production).
  No inline scripts allowed in index.html (CSP) - put startup code in `public/*.js`.
- **After Phase 10 (2026-12-02):** Adzuna India feed (`feeds.ts` adzuna(), key in `adzuna-key.service.ts`, PlatformConnection
  'adzuna', migration `20261202120000_adzuna_feed`); relevance rules in `job-sources/relevance.ts` (`makeRelevance`);
  e2e `test/adzuna.e2e-spec.ts` uses a fake Adzuna server (FEED_BASE_ADZUNA).

# Development status

_Last updated: 2026-12-01 · Current phase: **10 - Reliability & production (complete)** · **All 10 phases complete**_

## Phase overview

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Foundation: monorepo, Angular, NestJS, Tailwind, PrimeNG, DB, design system, auth, layout | ✅ Complete |
| 2 | Resume upload & parsing, candidate profile, onboarding, job preferences, filters | ✅ Complete |
| 3 | Ollama integration, model config, embeddings, resume intelligence, job matching | ✅ Complete |
| 4 | Common job model, LinkedIn/Naukri/other adapters, hiring-post search strategy, de-duplication | ✅ Complete |
| 5 | Ghost-job & scam detection, company research, salary intelligence | ✅ Complete |
| 6 | Tailored resumes, cover letters, application engine, approval center, CRM, task queue | ✅ Complete |
| 7 | Gmail OAuth, drafting, approved sending, reply detection, follow-ups | ✅ Complete |
| 8 | Interview prep, mock interviews, Google Calendar | ✅ Complete |
| 9 | Referrals, negotiation, skill gaps, learning roadmap, analytics | ✅ Complete |
| 10 | Hardening, security audit, performance, Cloudflare Tunnel, production serving | ✅ Complete |

## Post-release improvements (2026-12-02)

- **Adzuna India source:** an official job-search API that aggregates many Indian job sites. You create a free key at
  developer.adzuna.com and paste it once on Job Discovery (verified with a test search, stored AES-256-GCM encrypted,
  never returned by the API). Searches like `angular developer` or `angular developer @ Delhi` fetch the newest 100 jobs
  from the last 30 days. Adzuna's estimated salaries are discarded (only published salaries are stored), and its
  click-tracked links are never fetched automatically.
- **Stricter discovery relevance:** target titles match whole words ("UI" no longer matches "Build" or "Quality");
  titles from another discipline (QA/test, data, Python/Java/Rails, DevOps, design, sales, …) are dropped unless that
  discipline is one of your own skills; generic titles ("Full-Stack Developer") need one of your role words *and* 3+ of
  your skills in the description.
- **Schedule:** lowering "Search every (hours)" now pulls the next run in immediately instead of waiting for the old slot.

## Completed (Phase 10)

- **Production single-port mode** (`start-production.bat`): builds the web app and API, applies migrations and serves both
  from one loopback port (`PROD_PORT`, default 8080). `--no-build` reruns the last build. `PUBLIC_URL=https://…` turns on Secure cookies.
- **Strict Content-Security-Policy** for the web app: `script-src 'self'` (no inline JavaScript: the theme bootstrap moved to
  `theme-init.js` and critical-CSS inlining is off), no third-party origins, `frame-ancestors 'none'`, `object-src 'none'`,
  `no-referrer`. The whole browser suite runs CSP-clean against the production build (`npm run test:browser -- --prod`).
- Hashed assets cached for a year (`immutable`), `index.html` never cached; SPA fallback for client routes; unknown assets
  are a real 404; path traversal, NUL bytes and malformed URL encodings are rejected (400) instead of crashing.
- **Health:** `/api/health` and `check-health.bat` report the PostgreSQL task queue (waiting / running / failed in 24 h /
  stalled > 30 min); Redis and Ollama are reported as optional. `check-health.bat` detects development or production mode.
- **Queue recovery:** tasks interrupted by a crash or restart are re-queued at boot (Phase 6), now visible in health.
- **Remote access:** Cloudflare Tunnel guide with Cloudflare Access ([docs/deployment.md](docs/deployment.md)); never an open router port.
- **Security review:** [SECURITY.md](SECURITY.md) lists every control.
- **Dependency audit (2026-12-01):** `npm audit --omit=dev` → **0 vulnerabilities** in shipped dependencies. The full tree reports
  30 moderate/high advisories, all in development tooling (Angular CLI / npm packaging helpers) that never runs in the app.
- Docs refreshed (architecture without Redis, operations, Windows setup); live updates use polling (automation page during a run,
  notification badge every 60 s) - WebSockets/SSE were not needed.

## Completed (Phase 9)

- **Skill gaps** from the jobs you collected (last 120 days): skills the job descriptions ask for that your verified profile lacks, with how many jobs ask, how often it is required, and example jobs. Aliases count once (Node / NodeJS / Node.js); a single nice-to-have mention is not a gap; skills in jobs you already match well rank higher. Fewer than 3 jobs with skills shows "Insufficient data".
- **Learning roadmap:** one skill per week from next Monday - official documentation (angular.dev, rxjs.dev, docs.docker.com, …; unknown skills get an honest search link, never an invented course), a practice task and a mini project - with checkboxes and progress. New plans keep weeks you already started.
- **Referrals:** search links that open LinkedIn / web searches in your own browser (nothing scraped), contacts you record with status history (identified → drafted → requested → responded → referred/declined, with dates), and a short request message built from your verified profile and the job, to copy and send yourself.
- **Analytics:** funnel (applied → responded → interviewing → offers) with rates, median days to a response, rates by platform, resume version and who prepared the application, 12-week activity, match-score and salary distributions, mock-interview score trend, email counts, a plain-language weekly report and CSV export. Groups with fewer than 3 applications show "–" instead of a misleading rate.
- **Negotiation** (counter-offer band, walk-away figure, talking points, script) shipped in Phase 5 on the Salary page.
- Every page in the navigation is now live; the "planned" placeholder is no longer used.

## Completed (Phase 8)

- **Interview preparation** from a curated offline question bank (11 topics: Angular, TypeScript, JavaScript, RxJS, NgRx/state, HTML & CSS, testing, web performance & security, Node.js & APIs, frontend system design, HR & behavioural) with beginner → advanced difficulty, the key points a strong answer covers and a model answer. Pick an application to focus on its skills (HR is always included). Optional extra questions from your local model are labelled "AI-generated"; when Ollama is unavailable the page says so.
- **Mock interviews:** timed text interviews; each answer is scored by an explainable rubric (70% key-point coverage, 15% depth, 15% structure - STAR and measurable results for behavioural answers, concrete examples or code for technical ones). Feedback lists exactly what you covered and missed, with the model answer; optional local-AI feedback. History and score trend are kept.
- **Interviews & calendar:** interviews are stored with their own IANA time zone and shown in it (plus your local time when different). Interview invitations detected in Gmail become proposals: date, time range, duration, time zone (IST, PST, EST, CET, …), meeting link (Meet, Zoom, Teams, Webex) and round type are read deterministically, with the exact text used as evidence; anything not found is left for you to fill in. Linking an interview moves the application to "Interview scheduled" (completing it → "Interview completed"), forward only.
- **Calendar sync:** an `.ics` download works with every calendar app (reminders 1 day and 30 minutes before). Google Calendar uses the same OAuth client with its own consent and the narrow `calendar.events` scope. Each event is added or updated only after you confirm it; duplicates are prevented (matched by a private event property even if local records are lost); rescheduling marks the Google event "out of date" until you approve the update; cancelled interviews can be removed. Blocked during emergency stop.
- **Pages:** Interview Prep, Mock Interview, Calendar.

## Completed (Phase 7)

- **Gmail with your own Google Cloud OAuth client** (free; no CareerPilot servers). The Email Center walks you through creating it and shows the exact redirect URI. The client secret and tokens are AES-256-GCM encrypted and never returned by the API. Authorization code flow with **PKCE** and a single-use, 10-minute state; least-privilege scopes (`gmail.readonly` + `gmail.send` - no delete/modify). Disconnect revokes the token at Google. A revoked or expired grant is detected and shown as "Reconnect needed".
- **Sync keeps only job-search mail:** messages from recruiters you recorded, from the domain of a company you applied to, or clearly job-related. Everything else is skipped and **never stored**. Promotions/social are excluded in the Gmail query.
- **Reply detection:** a deterministic classifier (offer, rejection, interview invitation, application receipt, recruiter message) shows the exact phrase that matched; you can correct it. Linked applications move **forward only** (reply / interview invite → Response received, offer → Offer received, rejection → Rejected) with an "email" event on the timeline and a notification. Applications you haven't applied to yet are never changed.
- **Drafts & approved sending:** editable templates with placeholders (missing values are left blank or "Hiring Team", never invented; unknown placeholders are rejected). Replies go to the right person and stay in the same Gmail thread. Sending needs an explicit confirmation for that exact email, is blocked during emergency stop, refuses leftover placeholders, protects against header injection, cannot send twice, and is capped at 20 per day. Without Gmail you can open the draft in your own mail app and mark it as sent.
- **Follow-ups:** 7 days after applying with no reply, a follow-up draft is prepared for your review (at most two per application; a second one 7 days after the first was sent; a follow-up date you set also triggers one). A reply from the company cancels pending follow-ups. While automation runs, Gmail is synced every 3 hours and follow-ups are checked hourly - **nothing is ever sent automatically**.
- **Pages:** Email Center (setup, Drafts & approvals, Job emails, Sent, Follow-ups, Templates); Application details lists the application's emails with a "Write email" button.

## Completed (Phase 6)

- **Application pipeline (approval-first):** when automation is running, each scheduled run (every *search frequency* hours, or "Run now") does discovery → verification → candidate selection → preparation. A job is only selected when its match score reaches your minimum, its latest verification is safe to automate (Verified/Likely active, low scam risk, enough confidence), it passes your salary, location and platform rules, and it has no application yet. Daily and weekly limits count only applications automation prepared. Every skipped job is recorded with its reason in the run summary.
- **Never submits for you.** No current source permits automated applications, so prepared applications wait in the **approval queue** whatever the mode. Approve → "Ready to apply" with the official link; apply yourself, then click "I've applied". "Not interested" withdraws it. The app says this on every application.
- **Prepared documents:** a tailored resume version (verified profile only, ordered for the job) and a cover letter assembled sentence by sentence from your verified facts (current role, years, skills the job asks for, two of your own bullet points, notice period). Missing facts are omitted, never invented. No AI rewriting is applied to the letter, so it cannot introduce claims. Both download as simple ATS-friendly **DOCX** files or can be copied.
- **Durable task queue on PostgreSQL** (no Redis needed): idempotent tasks (one application per job, even on retries), atomic claiming, exponential backoff (30 s, 60 s, 120 s… capped at 1 h), recovery of tasks interrupted by a restart, and immediate cancellation of queued work on Stop / Emergency stop. Running tasks re-check the automation state before every step, so Pause takes effect at once.
- **Application CRM:** 14 stages with a full timeline (who moved it and why), notes, follow-up date, linked recruiter, the exact resume version used, approval/applied timestamps, search, **CSV export** (protected against spreadsheet formula injection). Track applications you made elsewhere too.
- **Recruiters:** contacts you record yourself (nothing scraped), linked to applications.
- **Pages:** Applications (Approvals / Board / Table views, CSV), Application details (next step, documents, tracking, timeline), Recruiters; Automation center now has "Run now", a live task queue, run summaries and a link to pending approvals; Job Details has "Prepare application" / "View application".

## Completed (Phase 5)

- **Ghost-job detection** (deterministic, evidence-first): published expiry date, removal from the company's official board (detected on the next discovery run), job-link liveness (404/410 = closed; "no longer accepting applications" = expired; sign-in sites are not fetched and are honestly marked "check manually"), posting age, reposting at the same company, identical text under other company names, very short descriptions, scam risk. Six verdicts: Verified, Likely active, Needs verification, Suspicious, Expired, Closed, each with a confidence score, reasons, evidence and source links. **"Verified" requires positive evidence from an official company board.** Pasted jobs without a link start as "Needs verification". Closed and expired jobs are archived.
- **Scam detection:** registration/training/security fees, bank/OTP/CVV requests, Aadhaar/PAN before an interview, WhatsApp/Telegram-only contact, "no interview / guaranteed job", easy-money claims, urgency pressure, crypto/gift-card payment, recruiters on free personal email, link shorteners, spam-prone domains, look-alike company domains, unrealistic fresher pay. Each signal shows the exact text that triggered it. Risk levels are Low, Medium, High and Critical.
- **Automation gate:** `safeToAutoApply` only for Verified/Likely-active jobs with low scam risk and at least your minimum verification confidence. A manual override needs a reason and confirmation, keeps the evidence, is audited, and never unlocks automation for high-risk scams.
- **Every discovered or imported job is verified automatically.** Official-board jobs use the fresh listing as evidence (no extra request); imported pages reuse the fetch already made; pasted jobs with a link get one polite check.
- **Company intelligence:** every job is linked to a shared `Company` record (public facts only). Research uses the Wikipedia REST API (a page is only accepted if it is clearly about a business with a matching name), Wikidata (website, industry, headquarters, employees, founding year) and the official website's meta description. Each fact stores its source, link, retrieval date and confidence; anything missing shows "Insufficient data". Reviews, culture notes, risk notes (e.g. layoffs) and salary figures come only from sources **you** cite with a link, are private to your account, and are never scraped from Glassdoor or AmbitionBox.
- **Salary intelligence:** market range (lowest, median, 75th percentile, highest) built only from postings you collected that state a salary, filtered by role and ±2 years of experience; fewer than 3 data points shows "Insufficient data". Indian take-home calculator under the new regime for FY 2025-26 (slabs, Section 87A rebate up to ₹12L with marginal relief, ₹75,000 standard deduction, 4% cess, surcharge above ₹50L), with PF, professional tax, variable pay and every assumption listed. Offer comparison including first-year cash with joining bonus. Negotiation advice: a counter-offer within a credible +5% to +30% band, a walk-away figure, talking points from your verified skills and a message script, clearly labelled as guidance.
- **Pages:** Job Verification (status summary with filters, evidence panel, re-check, confirmed override), Companies (sourced facts, research, cited reviews, risk notes and salaries, your jobs there), Salary Intelligence (Market, Take-home, Compare offers, Negotiate), plus a "Is this job real and open?" panel on Job Details. Rupee amounts use Indian digit grouping (₹12,00,000).

## Completed (Phase 4)

- **Automatic sources (official public APIs):** Greenhouse Job Board API, Lever Postings API, Ashby Job Posting API (per watched company) and the Remotive remote-jobs API, and (since 2026-12-02) Adzuna India with your own free key. Add a source by careers link (`boards.greenhouse.io/…`, `jobs.lever.co/…`, `jobs.ashbyhq.com/…`) or by name; each is verified by fetching it once. Sources can be enabled or disabled, show the last run and last error, and are stored in the new `JobFeed` table.
- **Discovery runs:** "Find jobs now" checks every enabled source. Jobs are kept only if relevant to your target roles, keywords or at least 3 of your skills (big company boards don't flood the feed). Each run is recorded as an `AutomationExecution`, creates a notification for new jobs, and is limited to one run per 2 minutes. A failing source is reported without stopping the others.
- **Duplicate handling:** the same title + company + location is one job, and identical text at the same company is a duplicate listing (kept once). Removed or deleted jobs are never revived by later runs. Identical text at *different* companies is kept, to be flagged by ghost-job detection in Phase 5.
- **Import by URL:** reads schema.org JobPosting data (title, company, location, remote flag, employment type, INR salary per year or month, posted date, expiry) from public job pages. Expired, removed and unstructured pages get honest messages. LinkedIn, Naukri, Indeed and Glassdoor links are refused with "paste the description instead", because those sites require sign-in.
- **SSRF-safe fetching:** http/https only, standard ports only, no embedded credentials, DNS checked against private, loopback, link-local and metadata ranges on every redirect hop, 10 s timeout, 3 MB cap.
- **LinkedIn & Naukri (user-assisted):** search links built from your saved strategies (LinkedIn *posts* with your exact `Role AND (Hiring OR Requirements)` query, LinkedIn *jobs* / Top matches with location, work-mode and freshness filters, Naukri with city, experience and job age, plus Indeed, Foundit, Glassdoor and Wellfound). They open in your own browser. Opening one records a search-history timestamp. Pasted jobs are attributed to the platform they came from.
- **Pages:** Job Discovery (unified feed with search, score, work mode, source, posted-within, shortlisted filters, sorting, pagination, import dialog and sources panel), LinkedIn Jobs and Naukri Jobs (strategies, quick search, paste import, imported jobs), Job Details (full description as plain text, facts, explainable match, shortlist, official apply link, optimize resume).
- **Automation readiness:** the "Automatic job sources" check passes once at least one source is enabled.
- **Browser tests** now build the web app once and serve the static files. That's much lighter than a second dev server on a memory-constrained PC.

## Completed (Phase 3)

- **Auto-fill from resume:** "Fill my profile automatically" is on by default when uploading. It copies name, phone, location, current role/company, total experience, skills, experience, education, projects and certifications from the resume (fill-empty mode keeps your own entries; overwrite mode replaces them). The profile page has an "Auto-fill from resume" menu and each resume has an "Auto-fill profile" button. Onboarding now starts with the resume.
- **Local AI (Ollama):** REST client with timeouts; status, installed models (chat vs embedding) and per-user settings (on/off, chat and embedding model, or automatic choice of the best installed). Install guidance is shown when Ollama isn't running.
- **Prompt-injection defence:** untrusted text goes into labelled data blocks whose delimiters can't be forged; every system prompt carries safety rules; replies must be JSON and are validated (verified by e2e tests against a fake Ollama server).
- **Embeddings:** cached by model + SHA-256 (`EmbeddingCache` table); cosine similarity in Node.
- **Job-description analyzer:** title, company, location, work mode, employment type, required vs nice-to-have skills (concept skills like "unit testing" are soft signals), experience range, salary (LPA / lakhs / monthly / annual INR; foreign currency kept as raw text), education level, immediate-joiner flag, responsibilities.
- **Explainable matching engine:** six weighted factors from `JobPreference.matchWeights`. Unstated requirements are scored neutrally and marked "not stated". Missing skills never auto-reject a job. Skills evidenced in your own experience text count. Reasons and concerns are listed; responsibilities scoring is semantic when embeddings are available, keyword-based otherwise. An optional AI summary never affects the score.
- **AI Job Matching page:** paste a job description, get the score ring, factor bars, matching/missing skills, reasons and concerns, detected requirements and the AI summary (or an honest "not generated"). Re-score one job or all; delete. Jobs are stored as real `Job` rows (source: manual import), duplicate-safe.
- **Resume Optimizer:** 9 deterministic ATS checks; keyword coverage split into *in resume*, *safe to add* (in your verified profile) and *not in your profile*; AI suggestions when available. Tailored versions are built only from verified profile facts (job-relevant skills, bullets and projects first) and can be previewed or downloaded as .txt.
- **Job source catalog** seeded at startup (all sources: automated apply = not allowed).

## Completed (Phase 2)

- **Entry redirects:** signed-out visits to `/` go to `/signup` on a fresh install (no account yet), otherwise `/login`; deep links keep `returnUrl`. `/auth/login` and `/auth/signup` are aliases. After signup, users enter the onboarding wizard, and the dashboard redirects there until it's finished or skipped.
- **Resume upload:** PDF/DOCX only, validated by file content (magic bytes) rather than extension. 5 MB limit, explicit consent (stored in `UserConsent`), duplicate detection (SHA-256), random storage names inside a per-user folder, path-traversal guard, max 20 per user. The first upload becomes the master. Also: switch master, download, re-parse, and permanent delete (the file is removed from disk).
- **Sandboxed extraction:** text is extracted in a separate Node process (`apps/backend/scripts/extract-text.mjs`, 256 MB heap, 20 s timeout) using `unpdf` and `mammoth`. Scanned PDFs fail with an honest message.
- **Deterministic parser** (`resumes/parser/`): contact, headline, summary, skills (from the skills section plus a ~100-entry dictionary with aliases), dated roles with title/company/bullets, total experience (overlaps merged), education (degree/field/institution/dates/grade), projects with technologies, certifications, achievements. Missing data produces warnings; nothing is invented.
- **Candidate profile:** structured editor (basics, salary, locations, work modes, skills, experience, education, projects, certifications), saved transactionally per section. Skills are canonicalised, de-duplicated and marked as user-verified. Dates are validated. The completeness score is explainable.
- **Review & apply:** parsed data is merged with the saved profile (saved values kept, gaps filled, skills combined) and only saved after the user confirms.
- **Job preferences:** titles, keywords, required skills, salary range and currency, experience range, work modes, countries/cities, employment types, industries, company sizes, minimum match score, and configurable match weights (must total 100). `GET /api/preferences/default-filters` derives the default filters from preferences and the profile.
- **Search strategies:** create/edit/delete presets with filters and a single default. One click adds the suggested LinkedIn hiring-post strategies (`<role> AND (Hiring OR Requirements)`, immediate joiner, openings/walk-ins, senior roles, Naukri).
- **Onboarding wizard:** About you → Resume → Review → Preferences → Done. Every step can be skipped.
- **Isolated browser tests:** `npm run test:browser` starts a throwaway API (:3100) and web app (:4300) on the test database, so real data is never touched.

## Completed (Phase 1)

**Backend (NestJS 11 + Prisma 7 + PostgreSQL 17)**
- Full normalized schema: 46 models (all 42 from the spec plus Session, PasswordResetToken, ApplicationEvent and Referral) with relations, FKs, unique constraints, indexes, timestamps, soft-delete columns, per-user cascade deletion. Initial migration `20261129150212_init`.
- Auth: signup, login, logout, refresh (rotating, family-based reuse detection), password reset (single-use, 30 min), change password, session list/revoke. Argon2id hashing, constant-time unknown-email handling.
- Security: httpOnly cookies (refresh scoped to `/api/auth`), double-submit CSRF guard, global auth guard (`@Public()` opt-out), rate limiting (global + strict on auth), Helmet, strict CORS, whitelist-validated DTOs (`forbidNonWhitelisted`), API bound to 127.0.0.1, AES-256-GCM helper for stored credentials, env validation that rejects placeholder secrets in production.
- Single-user registration mode (default), multi-user-ready data model.
- Automation control: deterministic state machine (start/pause/resume/stop/emergency stop/clear), readiness gating, optimistic concurrency, validated settings (limits, mode, thresholds, platforms, approvals).
- Analytics dashboard endpoint computed from real rows only (demo rows excluded).
- Health endpoints (live DB / task queue / optional Redis / Ollama probes), integration catalog with honest access notes.
- Notifications, audit log (every important action), data export (no secrets), account deletion.
- Centralized error filter, request IDs, structured request logging.

**Frontend (Angular 21 zoneless + PrimeNG 21 + Tailwind 4)**
- Design tokens (light/dark) shared by Tailwind utilities, PrimeNG preset and ECharts; no-flash theme init; layer ordering instead of global PrimeNG overrides.
- Responsive shell: collapsible sidebar (persisted), mobile drawer, topbar with breadcrumbs, theme toggle, unread badge, account menu, skip link.
- Pages: Login, Signup, Forgot/Reset password, Dashboard, Automation Center, Integrations, Notifications, Settings, Privacy & Security, plus labelled "planned" pages for all 22 future pages (no dead links; all built by Phase 9), Not found.
- Session restore on startup, single-flight 401 → refresh → replay, open-redirect-safe returnUrl.

**Ops**
- Embedded PostgreSQL (no Docker/admin needed), optional `docker-compose.yml` (Postgres + Redis, loopback only).
- `start/stop/restart-project.bat`, `check-health.bat`, `backup-database.bat` (online physical backup, restore verified).

## Tests (all passing on 2026-12-01)

| Suite | Count | Command |
| --- | --- | --- |
| Backend unit (Jest) | 166 | `npm run test -w @careerpilot/backend` |
| Backend e2e (Supertest, real PostgreSQL test DB, real PDF/DOCX files, fake job-board, Ollama and Wikipedia servers, fake Google OAuth/Gmail/Calendar, production single-port serving, fake Adzuna API) | 106 | `npm run test:e2e -w @careerpilot/backend` |
| Frontend unit (Vitest) | 46 | `npm run test -w @careerpilot/frontend` |
| Browser E2E (Playwright, isolated stack) | 38 (36 in dev mode + 2 production-only) | `npm run test:browser` · `npm run test:browser -- --prod` |

Covered (Phase 2): resume parsing (contact/skills/roles/education/projects/certs, sparse input, no invented data), upload validation (consent, magic bytes, legacy .doc, renamed executables, size limit, duplicates, image-only PDFs), filename sanitisation, per-user isolation of resumes/presets/profile, master switching and file deletion on disk, profile section replacement and validation, preference ranges and weight totals, default filters, suggested strategies, onboarding completion, entry-redirect guards, review merge logic, and the full first-run browser journey (fresh install → signup → onboarding → PDF upload → review → dashboard).

Covered (Phase 1): auth flows, CSRF, refresh-token reuse, logout invalidation, password reset, single-user mode, multi-user data isolation (notifications, sessions, audit, profile, automation, analytics), automation state machine & readiness gating, settings validation, export/deletion, route coverage (no dead links), interceptor refresh logic, theme switching, mobile drawer.

## Pending (by phase)

Nothing - all phases are complete. Possible future work: AI-assisted resume parsing for unusual layouts, OCR for scanned PDFs,
Angular 22 once Node ≥ 22.22.3 is installed.

## Blockers / constraints

- **Node 22.19** is below Angular 22's minimum (22.22.3), so the project uses Angular 21.2 (LTS). Upgrading Node allows moving to Angular 22 + PrimeNG 22.
- **No Docker, Redis or Ollama installed.** PostgreSQL runs embedded. Redis is not required: the task queue runs on PostgreSQL. Ollama is optional (AI summaries and suggestions).
- **LinkedIn and Naukri have no public candidate APIs.** CareerPilot uses assisted search + URL/description import, never scraping behind login.
- npm 10 crashes resolving Vitest's optional peers in workspaces; `.npmrc` sets `legacy-peer-deps=true` (all required peers are declared explicitly).

## Known issues

- Resume parsing is rule-based. Unusual layouts (multi-column PDFs, tables, heavily designed templates) may only be partly extracted; the review screen shows what was missed. With Ollama running, the optimizer and matching use local AI, but parsing itself stays rule-based.
- Scanned (image-only) PDFs aren't supported yet (no OCR).
- In dev mode, the first visit to each page can take a few seconds while the dev server compiles it.

- Password-reset links are printed to the API console (the app's Gmail connection is per user and is not used for system mail). The UI says so explicitly.
- Frontend unit tests (Vitest) occasionally crash with "Worker exited unexpectedly" when free RAM is low; rerunning passes.
- `start-project.bat` runs the API in `nest start --watch` dev mode; use `start-production.bat` for the compiled single-port mode.
- PrimeIcons glyphs contribute a private-use character to some buttons' accessible names (cosmetic for screen readers).
- `prisma` CLI advertises an 8.0 release candidate; intentionally staying on stable 7.10.1.

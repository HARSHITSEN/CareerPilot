# Work-in-progress handoff

_Updated: 2026-11-30 · Phases 1-4 complete · Now: **Phase 5 - Job intelligence** · User asked: do all phases one by one without stopping; update UI after each._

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

## Phase plan (remaining)
- **4 Job discovery:** DONE (branch phase-4). Identical JD text at *different* companies is kept on purpose -
  Phase 5 ghost detection should flag it (JobDescription.contentHash).
- **5 Job intelligence:** ghost-job + scam detection engines with evidence, company intelligence (website metadata, Wikipedia
  summary, user-cited reviews), salary intelligence (market from collected postings, India take-home calculator with stated
  assumptions, offer comparison, negotiation tips). Pages: Verification, Companies, Salary.
- **6 Application automation:** Postgres-backed durable task queue (Redis/BullMQ optional), pipeline (discover → verify → match →
  prepare → approval/manual), cover letters, DOCX export, approval center, application CRM (kanban/table/timeline/CSV), recruiters.
- **7 Communication:** Google OAuth (user-supplied client), Gmail sync/classify/draft/approved send, templates, follow-ups.
- **8 Interviews:** question bank, mock interviews with rubric, interview records, Google Calendar + .ics fallback.
- **9 Career intelligence:** skill gaps from postings, learning roadmap, referral finder (assisted), analytics page.
- **10 Reliability:** single-port production serving, security headers/CSP, SSE live updates, queue recovery, Cloudflare Tunnel docs.

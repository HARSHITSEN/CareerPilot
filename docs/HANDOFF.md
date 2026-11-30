# Work-in-progress handoff

_Updated: 2026-11-30 · Phases 1-3 complete · Now: **Phase 4 - Job discovery** · User asked: do all phases one by one without stopping; update UI after each._

## Environment notes (important)
- PC has 7.8 GB RAM and is usually under memory pressure while the user's stack runs.
- **Always build/test with `NG_PERSISTENT_BUILD_CACHE=0`** and a separate `--output-path`: a second Angular build
  sharing `apps/frontend/.angular/cache` with the user's running dev server hangs indefinitely.
- Don't use `node -e` with backticks or `${}` inside bash heredocs/strings - use the Write/Edit tools.
- Prisma 7: after `prisma migrate dev`, run `npx prisma generate` (not automatic).
- Tests: backend unit `npx jest --config jest.config.js`; backend e2e `node test/run-e2e.mjs`;
  frontend unit `NG_PERSISTENT_BUILD_CACHE=0 npx ng test --watch=false`; browser `node infrastructure/scripts/browser-e2e.mjs`.
- The user has a real account in the main DB - never touch it; tests use the test DB.

## Phase plan (remaining)
- **4 Job discovery:** URL import (schema.org JobPosting, SSRF-safe fetch), public ATS feeds (Greenhouse/Lever/Ashby
  watched companies) + Remotive, LinkedIn/Naukri assisted search launchers from presets, unified discovery feed with
  filters, job details page, dedupe, auto-scoring, discovery run endpoint. Mark sources capability true.
- **5 Job intelligence:** ghost-job + scam detection engines with evidence, company intelligence (website metadata, Wikipedia
  summary, user-cited reviews), salary intelligence (market from collected postings, India take-home calculator with stated
  assumptions, offer comparison, negotiation tips). Pages: Verification, Companies, Salary.
- **6 Application automation:** Postgres-backed durable task queue (Redis/BullMQ optional), pipeline (discover → verify → match →
  prepare → approval/manual), cover letters, DOCX export, approval center, application CRM (kanban/table/timeline/CSV), recruiters.
- **7 Communication:** Google OAuth (user-supplied client), Gmail sync/classify/draft/approved send, templates, follow-ups.
- **8 Interviews:** question bank, mock interviews with rubric, interview records, Google Calendar + .ics fallback.
- **9 Career intelligence:** skill gaps from postings, learning roadmap, referral finder (assisted), analytics page.
- **10 Reliability:** single-port production serving, security headers/CSP, SSE live updates, queue recovery, Cloudflare Tunnel docs.

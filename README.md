# CareerPilot AI

A local-first, zero-subscription AI career agent: upload your resume once, set your preferences,
and let the agent discover, verify, match and prepare job applications - with you in control.

> **Status: all 10 phases complete.** Authentication, the dashboard and automation center, resume upload
> and parsing with profile auto-fill, onboarding, local-AI job matching (Ollama optional), resume optimizer,
> job discovery from official company boards and assisted LinkedIn/Naukri search, ghost-job and scam detection,
> company and salary intelligence, approval-first application preparation (tailored resume + cover letter,
> application CRM, recruiters), Gmail communication (reply detection, approved sending, follow-ups), interviews
> (prep, scored mock interviews, time-zone-aware calendar with .ics and approved Google Calendar sync), career
> intelligence (skill gaps, learning roadmap, referrals, analytics) and a hardened single-port production mode
> with optional Cloudflare Tunnel access.
> CareerPilot never submits an application or sends an email without your confirmation, and never shows fabricated data.
> Details: [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) · Security: [SECURITY.md](SECURITY.md).

## Quick start (Windows)

Prerequisite: **Node.js 22.12+** (22.19 tested). Nothing else is required -
PostgreSQL runs embedded from npm, no Docker or admin rights needed.

```bat
start-project.bat
```

First run creates `.env` with random secrets, installs dependencies, initialises PostgreSQL,
applies migrations and opens http://localhost:4200. On a fresh install that takes you to sign-up
(single-user mode: the first account is the only one), followed by a short onboarding wizard.

| Script | Purpose |
| --- | --- |
| `start-project.bat` | Start PostgreSQL, API and web app (each in its own window) |
| `stop-project.bat` | Stop web app and API, shut PostgreSQL down gracefully |
| `restart-project.bat` | Stop then start |
| `start-production.bat` | Production mode: build once, then API + web app on one port (http://localhost:8080) - see [docs/deployment.md](docs/deployment.md) |
| `check-health.bat` | Status of every service (DB, API, web app, task queue, optional Ollama) |
| `backup-database.bat` | Online database + uploaded-file backup |

Full guide: [docs/windows-setup.md](docs/windows-setup.md) · Operations & restore: [docs/operations.md](docs/operations.md)

## Manual commands

```bash
npm install
node infrastructure/scripts/setup-env.mjs   # create .env with generated secrets
npm run db:start                            # embedded PostgreSQL 17 on 127.0.0.1:5433 (foreground)
npm run build -w @careerpilot/shared-types
npm run prisma:generate -w @careerpilot/backend
npm run db:migrate
npm run dev:backend                         # API  http://127.0.0.1:3000/api
npm run dev:frontend                        # Web  http://localhost:4200 (proxies /api)
```

## Tests

```bash
npm run test -w @careerpilot/backend        # Jest unit tests
npm run test:e2e -w @careerpilot/backend    # Supertest e2e against the careerpilot_test database
npm run test -w @careerpilot/frontend       # Angular + Vitest unit tests
npm run test:browser                        # Playwright on an isolated throwaway stack (PostgreSQL must be running)
npm run test:browser -- --prod              # same suite against the production build (single port, strict CSP)
```

## Stack

| Layer | Choice | Notes |
| --- | --- | --- |
| Frontend | Angular 21.2 (standalone, zoneless, signals), PrimeNG 21, Tailwind CSS 4, SCSS, ECharts 6 | Angular 22 needs Node ≥ 22.22.3 - upgrade Node to move up |
| Backend | NestJS 11, Prisma 7, PostgreSQL 17 | NestJS 12 is ESM-only; 11 keeps Jest/Supertest reliable |
| Auth | Argon2id, httpOnly cookies, rotating refresh tokens with reuse detection, double-submit CSRF | |
| Background work | Durable task queue on PostgreSQL (retries, idempotency, recovery) | Redis not required |
| AI | Ollama (local LLM + embeddings), optional | Free / self-hosted |
| Email & calendar | Gmail / Google Calendar APIs, optional | Free, your own OAuth client |

## Repository layout

```
apps/frontend         Angular app (core/ shared/ features/ layouts/)
apps/backend          NestJS API + Prisma schema & migrations
packages/shared-types API contract shared by both apps
packages/ai-engine    reserved (AI code lives in apps/backend/src/ai)
packages/integration-adapters reserved (adapters live in apps/backend/src/job-sources)
infrastructure/       scripts, Docker init, local DB data & backups (git-ignored)
docs/                 setup, operations, architecture, deployment (production mode, Cloudflare Tunnel)
```

## Principles

- No paid service is ever mandatory. Integrations show their real status
  (Connected / Not connected / Auth required / API unavailable / Rate limited / Manual workflow).
- Never bypass logins, CAPTCHAs, rate limits or platform rules; assisted workflows where no permitted API exists.
- Never fabricate jobs, reviews, salaries or analytics. Demo rows are flagged `isDemo` and excluded from real metrics.
- Approval-first automation, hard limits, an emergency stop, and a full audit trail.

# Architecture

## Runtime

```
Browser (Angular SPA)
   │  development: ng serve :4200 + dev proxy for /api
   │  production:  the API serves the built SPA on one loopback port (PROD_PORT, default 8080) with a strict CSP
   │  same-origin /api · httpOnly cookies · X-CSRF-Token
   ▼
NestJS API (127.0.0.1:3000 dev / 127.0.0.1:8080 prod)
   guards: Throttler → CSRF → JWT auth (global, @Public opt-out)
   pipes:  ValidationPipe (whitelist + forbidNonWhitelisted)
   filter: AllExceptionsFilter → ApiError { statusCode, message, requestId }
   │
   ├── PostgreSQL 17 (Prisma 7, driver adapter pg)  127.0.0.1:5433   data + durable task queue
   ├── Ollama (optional, local AI)                  127.0.0.1:11434
   └── Google OAuth / Gmail / Calendar (optional, your own OAuth client, explicit confirmation per action)

Remote access (optional): Cloudflare Tunnel → 127.0.0.1:PROD_PORT. No router ports are opened. See deployment.md.
Redis is not used: background work runs on a PostgreSQL task queue (retries, idempotency, restart recovery).
```

## Backend modules (apps/backend/src)

| Module | Responsibility |
| --- | --- |
| `config` | Validated env (`env.validation.ts`), typed `AppConfigService` |
| `prisma` | `PrismaService` (global) |
| `auth` | Signup/login/refresh/logout/reset, `TokenService` (JWT + rotating refresh families), cookies, global guard |
| `users` | Profile, data export, account deletion |
| `automation` | Pure state machine + service (readiness, limits, emergency stop) |
| `analytics` | Dashboard metrics from real rows |
| `health` | Live dependency probes (PostgreSQL, task queue, optional Redis/Ollama) |
| `resumes`, `profiles`, `resume-optimizer` | Upload + sandboxed parsing, verified profile, ATS optimizer |
| `ai`, `job-matching` | Local Ollama client (optional) and deterministic match scoring |
| `job-sources`, `job-intelligence` | Public ATS feeds, assisted search, URL import (SSRF-guarded); ghost-job/scam checks, company and salary intelligence |
| `applications` | PostgreSQL task queue, approval-first pipeline, applications CRM, recruiters, DOCX/CSV export |
| `email` | Gmail + Calendar OAuth (PKCE), classifier, templates, approved sending, follow-ups |
| `interviews` | Question bank, rubric-scored mock interviews, invite parser, .ics, Google Calendar sync |
| `career` | Skill gaps, learning roadmap, referrals, analytics report + CSV |
| `integrations` | Catalog with honest access notes + connection status |
| `notifications`, `audit-logs` | Per-user notifications; audit trail for every important action |
| `common` | Filters, decorators, CSRF guard, crypto, request-id middleware |

Sensitive operations (authorization, state transitions, duplicate prevention, submissions) are
deterministic code. AI (Phase 3+) is used for analysis and content generation only.

## Frontend (apps/frontend/src/app)

| Folder | Contents |
| --- | --- |
| `core/` | auth (service, interceptor, guards), api services (all HTTP), theme, layout, navigation config |
| `shared/` | presentational components (stat card, empty state, chart, status pill, page header), pipes, form validation |
| `layouts/` | app shell, sidebar, topbar |
| `features/` | one folder per page; lazy-loaded |

`core/navigation/nav.config.ts` is the single source of truth for the sidebar **and** the routes,
so every navigation item resolves (enforced by `app.routes.spec.ts`). Every page is implemented
(the browser suite asserts that no page shows a "planned" placeholder).

Production serving: `apps/backend/src/common/serve-web.ts` serves the built SPA when `SERVE_WEB_DIR` is set
(strict CSP, immutable caching of hashed assets, SPA fallback, path-traversal guard). The theme bootstrap is an
external script (`public/theme-init.js`) so no inline script is needed; critical-CSS inlining is disabled for the same reason.
Live updates use polling (automation page while a run is active, notification badge every 60 s).

Styling: CSS custom-property tokens in `tailwind.css` (light + `.app-dark`) → exposed as Tailwind
colors (`bg-surface`, `text-muted`, …) → mirrored in the PrimeNG preset (`core/theme/preset.ts`) →
read by ECharts at render time. CSS layers order `theme, base, primeng, components, utilities`.

## Data model

`apps/backend/prisma/schema.prisma` - every user-owned table has `userId` with `onDelete: Cascade`;
queries always filter by the authenticated `userId` (isolation is covered by e2e tests).
`Job.isDemo` / `Application.isDemo` mark demo data so it never reaches real analytics.
Idempotency: `Application.idempotencyKey`, `AutomationTask.idempotencyKey`, unique `(userId, jobId)`
and `(userId, dedupeHash)` constraints.

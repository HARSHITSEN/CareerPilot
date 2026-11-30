# Architecture

## Runtime

```
Browser (Angular SPA, :4200)
   │  same-origin /api via dev proxy · httpOnly cookies · X-CSRF-Token
   ▼
NestJS API (127.0.0.1:3000)
   guards: Throttler → CSRF → JWT auth (global, @Public opt-out)
   pipes:  ValidationPipe (whitelist + forbidNonWhitelisted)
   filter: AllExceptionsFilter → ApiError { statusCode, message, requestId }
   │
   ├── PostgreSQL 17 (Prisma 7, driver adapter pg)  127.0.0.1:5433
   ├── Redis + BullMQ (Phase 6)                     127.0.0.1:6379
   └── Ollama (Phase 3)                             127.0.0.1:11434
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
| `health` | Live dependency probes |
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
so every navigation item resolves (enforced by `app.routes.spec.ts`). Unbuilt features render
`PlannedFeatureComponent`, which states the phase and shows no data.

Styling: CSS custom-property tokens in `tailwind.css` (light + `.app-dark`) → exposed as Tailwind
colors (`bg-surface`, `text-muted`, …) → mirrored in the PrimeNG preset (`core/theme/preset.ts`) →
read by ECharts at render time. CSS layers order `theme, base, primeng, components, utilities`.

## Data model

`apps/backend/prisma/schema.prisma` - every user-owned table has `userId` with `onDelete: Cascade`;
queries always filter by the authenticated `userId` (isolation is covered by e2e tests).
`Job.isDemo` / `Application.isDemo` mark demo data so it never reaches real analytics.
Idempotency: `Application.idempotencyKey`, `AutomationTask.idempotencyKey`, unique `(userId, jobId)`
and `(userId, dedupeHash)` constraints.

# Security

CareerPilot is a single-user, local-first application. Your data stays in a PostgreSQL database on your PC.
This document lists the controls in place and how to report a problem.

## Controls

| Area | Control |
| --- | --- |
| Network | API binds to `127.0.0.1` only. Remote access only through Cloudflare Tunnel (+ Access) - see `docs/deployment.md`. `trust proxy` is limited to loopback |
| Accounts | `REGISTRATION_MODE=single-user` by default. Passwords hashed with Argon2id. Generic login errors. Login, signup and reset are rate-limited |
| Sessions | Short-lived JWT access cookie + rotating refresh cookie (httpOnly, SameSite) with token-family reuse detection; logout revokes the family |
| CSRF | Double-submit token (`cp_csrf` cookie + `X-CSRF-Token` header) on every state-changing request; the Google OAuth callback is protected by a single-use, hashed, 10-minute `state` plus PKCE |
| Input | Global `ValidationPipe` (whitelist + forbid unknown fields) on every DTO; uploads checked by magic bytes, size and type; text extraction runs in a sandboxed child process with memory/time limits |
| Outbound requests | Job pages are fetched through an SSRF guard (no private/loopback addresses, redirect re-validation, size and time limits); sign-in-only sites are never fetched |
| Secrets | OAuth client secrets, tokens and the Adzuna API key are AES-256-GCM encrypted at rest and never returned by the API; `.env` is git-ignored; production refuses placeholder secrets |
| Web app | Production mode (single loopback port) sends a strict CSP (no inline scripts, no third-party origins, `frame-ancestors 'none'`); Angular escapes all bindings; no `innerHTML` with untrusted content; static file serving rejects path traversal, NUL bytes and malformed URL encodings |
| Email | Header-injection-safe MIME builder, explicit confirmation per email, 20 sends/day, blocked during emergency stop; unrelated mail is never stored |
| AI | Local Ollama only; untrusted text (job descriptions, emails) is passed as delimited data with safety rules, and AI output is never executed or used to submit anything |
| Automation | Approval-first; nothing is submitted, sent or added to a calendar without explicit confirmation; emergency stop halts everything |
| Privacy | Full JSON export and permanent account deletion (cascading) on the Privacy page; audit log of every sensitive action |
| Exports | CSV exports neutralise spreadsheet formulas (`=`, `+`, `-`, `@`) |

## Dependency audit

Run `npm audit --omit=dev` from the repository root. Result on 2026-12-01: **0 vulnerabilities** in production
dependencies. Advisories reported by a full `npm audit` are limited to development tooling (Angular CLI and npm
packaging helpers) that is not part of the running app.

## Reporting

Open a private security advisory on the GitHub repository, or contact the repository owner directly.
Please do not file public issues for vulnerabilities.

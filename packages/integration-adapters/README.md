# @careerpilot/integration-adapters (Phase 4+)

Not implemented yet. Planned: one adapter per job source, each mapping into the common `Job`
model and declaring honestly what it can do (`OFFICIAL_API`, `PUBLIC_FEED`, `USER_ASSISTED`,
`MANUAL_IMPORT`) and whether automated submission is permitted (default: **no**).

Adapters must never bypass logins, CAPTCHAs, rate limits or platform terms. Where no permitted
API exists (LinkedIn, Naukri), the adapter provides assisted search links and URL / description import.

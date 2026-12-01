# @careerpilot/integration-adapters (reserved)

The job-source adapters ship inside the API rather than in this package:

- `apps/backend/src/job-sources/` - public ATS feeds (`feeds.ts`), assisted LinkedIn/Naukri search links
  (`assisted-search.ts`), URL / description import with an SSRF guard (`safe-fetch.ts`, `jsonld.ts`).
- `apps/backend/src/email/` - Gmail and Google Calendar (your own OAuth client, explicit confirmation per action).

Every adapter declares honestly what it can do; none bypasses logins, CAPTCHAs, rate limits or platform terms,
and nothing is submitted automatically. This package is a placeholder with no code today.

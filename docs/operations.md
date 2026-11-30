# Operations: health, backup, restore

## Health

- `check-health.bat` - PostgreSQL, API, web app (required) plus Redis and Ollama (later phases).
- `GET /api/health` - JSON dependency report; HTTP 503 when the database is down.
- `GET /api/health/live` - process liveness only.

## Backup

`backup-database.bat` writes to `infrastructure/database/backups/<timestamp>/`:

- **Embedded PostgreSQL** (default): an *online physical backup* using PostgreSQL's low-level backup API
  (`pg_backup_start` / `pg_backup_stop`). Safe while the app is running.
- **Native/Docker PostgreSQL with `pg_dump` on PATH**: a logical dump `careerpilot.dump`.
- Uploaded files (`storage/`) are copied alongside.

Copy the backups folder to another drive or cloud storage you control - a backup on the same disk
does not protect against disk failure.

## Restore (embedded PostgreSQL)

1. `stop-project.bat`
2. Rename `infrastructure\database\data` to `data.old` (keep it until the restore is verified).
3. Copy `infrastructure\database\backups\<timestamp>\data` to `infrastructure\database\data`.
4. If present, copy `<timestamp>\storage` back to `storage`.
5. `start-project.bat`. PostgreSQL replays the included WAL and starts normally.

This procedure was verified on 2026-11-29 by booting a backup copy and querying it.

## Restore (pg_dump backup)

```bat
pg_restore --clean --if-exists --dbname "postgresql://careerpilot:PASSWORD@127.0.0.1:5433/careerpilot" infrastructure\database\backups\<timestamp>\careerpilot.dump
```

## Logs

The API logs one structured JSON line per request (`id, method, path, status, ms`) and echoes the
id as `X-Request-Id`; error responses include the same `requestId`, so a UI error can be matched to
the server log. Security-relevant and automation actions are also written to the audit log
(Privacy & Security page).

## Public access (planned, Phase 10)

Cloudflare Tunnel can expose the app over HTTPS without opening router ports. It is not set up yet.
When it is: the computer must stay on and online (no uptime guarantee), `COOKIE_SECURE=true`,
only the web/API origin is tunnelled - never PostgreSQL, Redis or Ollama - and a temporary Quick
Tunnel is not production hosting.

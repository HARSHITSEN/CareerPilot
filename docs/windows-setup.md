# Windows installation guide

Tested on Windows 11 with Node.js 22.19. Everything below is free.

## 1. Required: Node.js

Install the **Node.js 22 LTS** (22.12 or newer) from <https://nodejs.org>. Verify in a new terminal:

```bat
node --version
npm --version
```

The Angular CLI does not need a global install - the project uses its local copy (`npx ng ...`).

## 2. Start the project

Double-click `start-project.bat` (or run it from a terminal in the project folder). The first run:

1. Creates `.env` from `.env.example` with freshly generated secrets.
2. Runs `npm install` (several minutes).
3. Starts **embedded PostgreSQL 17** on `127.0.0.1:5433` - real PostgreSQL binaries downloaded by npm,
   data stored in `infrastructure/database/data`. No admin rights or Windows service required.
4. Applies database migrations.
5. Starts the API (`http://127.0.0.1:3000/api`) and web app (`http://localhost:4200`) in separate windows.

Keep the three windows (DB, API, Web) open while you use the app. Stop everything with `stop-project.bat`.

## 3. Optional now, required later

| Component | Needed from | Install |
| --- | --- | --- |
| **Ollama** (local AI) | Phase 3 | <https://ollama.com/download/windows>, then e.g. `ollama pull qwen2.5:7b` and `ollama pull nomic-embed-text` |
| **Redis** (job queue) | Phase 6 | Docker Desktop then `docker compose up -d redis`, or Memurai Developer (free), or Redis in WSL |
| **Docker Desktop** | optional | <https://www.docker.com/products/docker-desktop/> - lets you run PostgreSQL + Redis via `docker-compose.yml` |
| **Google Cloud OAuth client** | Phase 7-8 | Free; created in your own Google Cloud project for Gmail + Calendar |

`check-health.bat` shows which of these are reachable.

## 4. Environment variables

All configuration lives in `.env` at the project root (backend only - Angular never sees secrets).
See `.env.example` for every variable. Important ones:

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection (defaults to the embedded DB) |
| `JWT_ACCESS_SECRET`, `CREDENTIALS_ENCRYPTION_KEY` | Generated automatically. Keep private. |
| `REGISTRATION_MODE` | `single-user` (default) or `open` |
| `COOKIE_SECURE` | Set `true` when served over HTTPS (e.g. Cloudflare Tunnel, Phase 10) |

## 5. Database commands

```bat
npm run db:start      &REM start embedded PostgreSQL in the foreground
npm run db:status
npm run db:stop
npm run db:migrate    &REM apply pending migrations
npm run prisma:studio -w @careerpilot/backend   &REM browse data in a local web UI
```

## 6. Using Docker instead of embedded PostgreSQL

Stop the embedded database first (`npm run db:stop`), then:

```bat
docker compose --profile postgres up -d
```

It uses the same port and credentials from `.env`, so nothing else changes. `start-project.bat`
detects that the port is already serving and skips the embedded database.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| "Cannot reach the CareerPilot server" in the UI | The API window closed or crashed - run `check-health.bat`, then `restart-project.bat` |
| `EADDRINUSE` on 3000/4200 | Another copy is running: `stop-project.bat` |
| PostgreSQL won't start after a crash | Delete `infrastructure\database\data\postmaster.pid` only if no `postgres.exe` is running in Task Manager |
| Forgot password | Use "Forgot password" - the reset link appears in the **API** window |
| Blank area where a page or form should be; browser console shows `reading 'firstCreatePass'` | The dev server's dependency cache is stale (usually after an update). Close the **CareerPilot Web** window, delete `apps\frontend\.angular\cache`, then run `start-project.bat`. The first load takes a minute while it rebuilds. |

@echo off
setlocal
cd /d "%~dp0"
title CareerPilot launcher

echo.
echo  CareerPilot AI - starting local stack
echo  ------------------------------------------

where node >nul 2>nul
if errorlevel 1 (
  echo  [x] Node.js is not installed. See docs\windows-setup.md
  goto :fail
)

node infrastructure\scripts\setup-env.mjs || goto :fail

if not exist node_modules (
  echo  [..] Installing dependencies - first run only, this takes several minutes
  call npm install || goto :fail
)

echo  [..] Preparing shared types and database client
call npm run build -w @careerpilot/shared-types >nul || goto :fail
call npm run prisma:generate -w @careerpilot/backend >nul || goto :fail

node infrastructure\scripts\local-db.mjs status >nul 2>nul
if errorlevel 1 (
  echo  [..] Starting PostgreSQL
  start "CareerPilot DB" /min cmd /c "node infrastructure\scripts\local-db.mjs start"
)
node infrastructure\scripts\local-db.mjs wait || goto :fail

echo  [..] Applying database migrations
call npm run prisma:migrate -w @careerpilot/backend >nul || goto :fail

echo  [..] Starting API on http://127.0.0.1:3000
start "CareerPilot API" cmd /k "npm run start:dev -w @careerpilot/backend"
node infrastructure\scripts\wait-for-port.mjs 3000 API 180 || goto :fail

node infrastructure\scripts\clear-stale-cache.mjs
echo  [..] Starting web app on http://localhost:4200
start "CareerPilot Web" cmd /k "npm run start -w @careerpilot/frontend"
node infrastructure\scripts\wait-for-port.mjs 4200 "Web app" 300 || goto :fail

echo.
echo  [ok] CareerPilot is running: http://localhost:4200
echo       Keep the DB / API / Web windows open. Use stop-project.bat to shut down.
start "" http://localhost:4200
exit /b 0

:fail
echo.
echo  [x] Startup failed. Check the messages above, then run check-health.bat.
pause
exit /b 1

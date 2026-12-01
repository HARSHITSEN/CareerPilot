@echo off
setlocal
cd /d "%~dp0"
title CareerPilot (production)
echo.
echo  CareerPilot AI - production single-port mode
echo  ------------------------------------------
echo  Builds the app, applies migrations and serves everything on one port (default 8080).
echo  Make sure PostgreSQL is running (start-project.bat starts it, or: node infrastructure\scripts\local-db.mjs start).
echo.
node infrastructure\scripts\setup-env.mjs || goto :fail
node infrastructure\scripts\local-db.mjs status >nul 2>nul
if errorlevel 1 (
  echo  [..] Starting PostgreSQL
  start "CareerPilot DB" /min cmd /c "node infrastructure\scripts\local-db.mjs start"
)
node infrastructure\scripts\local-db.mjs wait || goto :fail
node infrastructure\scripts\start-production.mjs %* || goto :fail
exit /b 0
:fail
echo  [x] Production start failed. Check the messages above.
pause
exit /b 1

@echo off
setlocal
cd /d "%~dp0"
echo  CareerPilot AI - backing up database and uploaded files
node infrastructure\scripts\backup-db.mjs
echo.
pause

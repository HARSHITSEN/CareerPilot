@echo off
setlocal
cd /d "%~dp0"
echo  CareerPilot AI - stopping (web app, API, then PostgreSQL gracefully)
node infrastructure\scripts\stop.mjs
echo  Done.

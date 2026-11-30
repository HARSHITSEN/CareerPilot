@echo off
setlocal
cd /d "%~dp0"
echo  CareerPilot AI - service health
echo  ------------------------------------------
node infrastructure\scripts\check-health.mjs
echo.
pause

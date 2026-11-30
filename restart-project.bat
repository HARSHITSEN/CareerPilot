@echo off
setlocal
cd /d "%~dp0"
call stop-project.bat
timeout /t 2 /nobreak >nul
call start-project.bat

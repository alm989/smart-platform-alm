@echo off
cd /d "%~dp0"
node scripts\apply-orchestrator-routes.js
if errorlevel 1 pause
echo.
echo Restart START.bat then test API.
pause

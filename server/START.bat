@echo off
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install LTS from https://nodejs.org
  pause
  exit /b 1
)

if not exist "data\users.json" (
  if exist "scripts\init-data.js" node scripts\init-data.js
)

REM --- Safe: ensure Orchestrator API routes without breaking syntax ---
if exist "scripts\apply-orchestrator-routes.js" (
  echo [safe] ensuring orchestrator routes...
  node scripts\apply-orchestrator-routes.js
  if errorlevel 1 (
    echo [safe] inject failed — try: git checkout -- server.js then re-run START
  )
)

node --check server.js 2>nul
if errorlevel 1 (
  echo [safe] server.js has syntax error.
  echo Restore: git checkout -- server/server.js
  echo Then: node server/scripts/apply-orchestrator-routes.js
  pause
  exit /b 1
)

echo Starting Smart Suite on http://127.0.0.1:8787/suite.html
node server.js
if errorlevel 1 (
  echo.
  echo If you see EADDRINUSE, port 8787 is busy.
  echo Run: netstat -ano ^| findstr :8787
  echo Then: taskkill /PID ^<pid^> /F
)
pause

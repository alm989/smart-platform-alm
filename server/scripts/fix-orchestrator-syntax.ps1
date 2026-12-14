# Fix broken orchestrator inject then re-apply
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)  # server/
Set-Location (Split-Path (Get-Location) -Parent) # repo root

Write-Host '1) Restore clean server.js from git...'
git checkout -- server/server.js

Write-Host '2) Re-apply orchestrator routes...'
node server/scripts/apply-orchestrator-routes.js
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '3) Syntax check...'
node --check server/server.js
Write-Host 'OK. Run server\START.bat'

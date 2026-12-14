# Safe full local upgrade for smart-platform-alm
# Run from repo root: powershell -ExecutionPolicy Bypass -File .\Apply-Safe-Upgrade.ps1
$ErrorActionPreference = 'Continue'
$Root = $PSScriptRoot
if (-not $Root) { $Root = Get-Location }
Set-Location $Root

Write-Host "=== Safe Upgrade ===" -ForegroundColor Cyan
Write-Host "Root: $Root"

if (Get-Command git -ErrorAction SilentlyContinue) {
  Write-Host "[1] git pull origin main..."
  git pull origin main 2>&1 | Out-Host
} else {
  Write-Host "[1] git not found — skip pull" -ForegroundColor Yellow
}

Write-Host "[2] syntax check / restore server.js if needed..."
$srv = Join-Path $Root "server\server.js"
$check = & node --check $srv 2>&1
if ($LASTEXITCODE -ne 0) {
  Write-Host "server.js broken — restoring from git..." -ForegroundColor Yellow
  git checkout -- server/server.js 2>&1 | Out-Host
}

Write-Host "[3] apply orchestrator routes..."
& node (Join-Path $Root "server\scripts\apply-orchestrator-routes.js")
if ($LASTEXITCODE -ne 0) {
  Write-Host "FAIL inject" -ForegroundColor Red
  exit 1
}

Write-Host "[4] final syntax check..."
& node --check $srv
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host "[5] load orchestrator-core smoke..."
& node -e "require('./orchestrator-core'); console.log('orchestrator-core OK')"
if ($LASTEXITCODE -ne 0) { exit 1 }

Write-Host ""
Write-Host "DONE. Next:" -ForegroundColor Green
Write-Host "  cd server"
Write-Host "  .\START.bat"
Write-Host "Test:"
Write-Host '  Invoke-RestMethod http://127.0.0.1:8787/api/orchestrator/status'

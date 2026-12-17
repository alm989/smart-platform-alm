# Apply accounting engine routes into server.js (idempotent)
# powershell -ExecutionPolicy Bypass -File .\server\scripts\Apply-Accounting-Engine.ps1
$ErrorActionPreference = 'Stop'
$serverJs = Join-Path $PSScriptRoot '..\server.js'
$serverJs = (Resolve-Path $serverJs).Path
$txt = Get-Content $serverJs -Raw -Encoding UTF8

if ($txt -notmatch 'accounting-routes') {
  $anchor = "const { modulesForRole, canAccessModule } = require('./lib/rbac-modules');"
  if ($txt -notlike "*$anchor*") { throw 'rbac-modules require not found' }
  $txt = $txt.Replace($anchor, $anchor + "`r`nconst accountingRoutes = require('./lib/accounting-routes');")
  Write-Host 'Added require accounting-routes'
} else {
  Write-Host 'require already present'
}

if ($txt -notmatch 'Accounting engine API') {
  $cart = "  if (pathname === '/api/cartable') {"
  if ($txt -notlike "*$cart*") { throw '/api/cartable block not found' }
  $hook = @"
  // ---- Accounting engine API ----
  if (typeof accountingRoutes !== 'undefined' && accountingRoutes.handle) {
    const accDone = await accountingRoutes.handle({
      req, res, url, pathname, method,
      tokenGet, can, canAccessModule, loadJson, saveJson, modPath, appendAudit, readBody, send
    });
    if (accDone) return;
  }

$cart
"@
  $txt = $txt.Replace($cart, $hook)
  Write-Host 'Hooked accounting routes before cartable'
} else {
  Write-Host 'hook already present'
}

Set-Content -Path $serverJs -Value $txt -Encoding UTF8
Write-Host "OK: $serverJs"
Write-Host 'Open http://127.0.0.1:8787/accounting-pro.html'

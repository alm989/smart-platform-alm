# Apply accounting engine routes into server.js (idempotent)
# powershell -ExecutionPolicy Bypass -File .\server\scripts\Apply-Accounting-Engine.ps1
$ErrorActionPreference = 'Stop'
$serverJs = Join-Path $PSScriptRoot '..\server.js'
$serverJs = (Resolve-Path $serverJs).Path
$txt = Get-Content $serverJs -Raw -Encoding UTF8

if ($txt -notmatch 'accounting-routes') {
  if ($txt -notmatch "require\('\./lib/rbac-modules'\)") {
    throw 'Could not find rbac-modules require anchor in server.js'
  }
  $txt = $txt -replace "(const \{ modulesForRole, canAccessModule \} = require\('\./lib/rbac-modules'\);)", "`$1`r`nconst accountingRoutes = require('./lib/accounting-routes');"
}

$hook = @'
  // ---- Accounting engine API ----
  if (typeof accountingRoutes !== 'undefined' && accountingRoutes.handle) {
    const accDone = await accountingRoutes.handle({
      req, res, url, pathname, method,
      tokenGet, can, canAccessModule, loadJson, saveJson, modPath, appendAudit, readBody, send
    });
    if (accDone) return;
  }

'@

if ($txt -notmatch 'Accounting engine API') {
  if ($txt -notmatch "pathname === '/api/cartable'") {
    throw 'Could not find /api/cartable anchor'
  }
  $txt = $txt -replace "(  if \(pathname === '/api/cartable'\) \{)", ($hook + '  if (pathname === ''/api/cartable'') {')
}

Set-Content -Path $serverJs -Value $txt -Encoding UTF8
Write-Host "OK: accounting routes wired in server.js"
Write-Host "Open: http://127.0.0.1:8787/accounting-pro.html"

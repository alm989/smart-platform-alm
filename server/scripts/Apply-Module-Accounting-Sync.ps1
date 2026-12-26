# Wire module sync into accounting-routes + UI (ASCII)
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
if (-not (Test-Path (Join-Path $root 'server\lib'))) {
  Write-Host 'Run from D:\smart-platform-alm'
  exit 1
}
$base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'

# download lib + ui
@(
  'server/lib/accounting-module-sync.js',
  'server/public/accounting-module-sync-ui.js'
) | ForEach-Object {
  $local = Join-Path $root ($_ -replace '/', '\')
  $dir = Split-Path $local -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  Invoke-WebRequest -Uri "$base/$_" -OutFile $local -UseBasicParsing
  Write-Host "OK $_"
}

$routes = Join-Path $root 'server\lib\accounting-routes.js'
if (-not (Test-Path $routes)) { Write-Host 'accounting-routes.js missing'; exit 1 }
$c = [System.IO.File]::ReadAllText($routes)

if ($c -notmatch 'accounting-module-sync') {
  $requireLine = "const modSync = safeRequire('./accounting-module-sync');`r`n"
  if ($c -match "const company = safeRequire") {
    $c = $c -replace "(const company = safeRequire)", ($requireLine + '$1')
  } else {
    $c = $c -replace "(const engine = require\('./accounting-engine'\);)", "`$1`r`n$requireLine"
  }
}

$marker = "/api/accounting/sync-modules"
if ($c -notmatch [regex]::Escape($marker)) {
  $block = @'

  if (pathname === '/api/accounting/sync-modules/preview' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'no read' }); return true; }
    if (!modSync) { send(res, 500, { ok: false, error: 'module-sync not installed' }); return true; }
    const dataDir = path.dirname(modPath('accounting'));
    const mods = (url.searchParams.get('modules') || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    const collected = modSync.collectEffects(dataDir, { modules: mods.length ? mods : undefined });
    send(res, 200, { ok: true, effectCount: collected.effects.length, stats: collected.stats, sample: collected.effects.slice(0, 15) });
    return true;
  }

  if (pathname === '/api/accounting/sync-modules' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'no write' }); return true; }
    if (!modSync) { send(res, 500, { ok: false, error: 'module-sync not installed' }); return true; }
    const body = await readBody(req);
    if (!body || body.confirm !== true) {
      send(res, 400, { ok: false, error: 'confirm:true required' }); return true;
    }
    const dataDir = path.dirname(modPath('accounting'));
    const db = loadDb();
    const mods = Array.isArray(body.modules) ? body.modules : undefined;
    const r = modSync.syncModulesToAccounting(db, dataDir, s.user, { modules: mods });
    if (r.imported > 0) saveDb(db, s.user);
    try { appendAudit({ action: 'module_sync_accounting', user: s.user, imported: r.imported, skipped: r.skipped }); } catch (e) {}
    send(res, 200, r); return true;
  }

'@
  # insert before close-period handler if present
  if ($c -match "pathname === '/api/accounting/close-period'") {
    $c = $c.Replace("if (pathname === '/api/accounting/close-period'", $block + "if (pathname === '/api/accounting/close-period'")
  } elseif ($c -match "pathname === '/api/accounting/trial-balance'") {
    $c = $c.Replace("if (pathname === '/api/accounting/trial-balance'", $block + "if (pathname === '/api/accounting/trial-balance'")
  } else {
    Write-Host 'WARN: could not find insert point; appending before module.exports'
    $c = $c -replace "(module\.exports)", ($block + "`r`n`$1")
  }
  Write-Host 'Routes patched'
} else {
  Write-Host 'Routes already have sync-modules'
}

$utf8 = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($routes, $c, $utf8)

# inject UI script
$htmlPaths = @(
  (Join-Path $root 'server\public\accounting.html'),
  (Join-Path $root 'accounting.html')
)
$tag = '<script src="accounting-module-sync-ui.js"></script>'
foreach ($hp in $htmlPaths) {
  if (-not (Test-Path $hp)) { continue }
  $h = [System.IO.File]::ReadAllText($hp)
  if ($h -notmatch 'accounting-module-sync-ui\.js') {
    if ($h -match '</body>') { $h = $h.Replace('</body>', "$tag`r`n</body>") }
    else { $h = $h + "`r`n$tag" }
    [System.IO.File]::WriteAllText($hp, $h, $utf8)
    Write-Host "UI injected: $hp"
  } else {
    Write-Host "UI already: $hp"
  }
}

Write-Host 'DONE. Restart server. Ctrl+Shift+R'
Write-Host 'Dashboard: Sync modules to accounting'

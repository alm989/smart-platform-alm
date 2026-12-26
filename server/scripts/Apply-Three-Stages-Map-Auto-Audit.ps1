# Stages 1-2-3: account map, auto-sync, audit (ASCII)
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
if (-not (Test-Path (Join-Path $root 'server\lib'))) { Write-Host 'Run from project root'; exit 1 }
$base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
@(
  'server/lib/accounting-account-map.js',
  'server/lib/accounting-module-sync.js',
  'server/public/accounting-account-map-ui.js',
  'server/public/suite-auto-sync-hook.js'
) | ForEach-Object {
  $local = Join-Path $root ($_ -replace '/', '\')
  $dir = Split-Path $local -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  Invoke-WebRequest -Uri "$base/$_" -OutFile $local -UseBasicParsing
  Write-Host "OK $_"
}

$routes = Join-Path $root 'server\lib\accounting-routes.js'
$c = [System.IO.File]::ReadAllText($routes)
if ($c -notmatch 'accounting-account-map') {
  $c = $c -replace "(const engine = require\('./accounting-engine'\);)", "`$1`r`nconst acctMapLib = safeRequire('./accounting-account-map');"
}
if ($c -notmatch 'accounting-module-sync') {
  $c = $c -replace "(const engine = require\('./accounting-engine'\);)", "`$1`r`nconst modSync = safeRequire('./accounting-module-sync');"
}
if ($c -notmatch "/api/accounting/account-map") {
  $block = @'

  if (pathname === '/api/accounting/account-map' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'no read' }); return true; }
    if (!acctMapLib) { send(res, 500, { ok: false, error: 'account-map missing' }); return true; }
    const db = loadDb();
    send(res, 200, { ok: true, map: acctMapLib.getMap(db), labels: acctMapLib.LABELS_FA, settings: acctMapLib.getSettings(db) });
    return true;
  }
  if (pathname === '/api/accounting/account-map' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'no write' }); return true; }
    if (!acctMapLib) { send(res, 500, { ok: false, error: 'account-map missing' }); return true; }
    const body = await readBody(req);
    const db = loadDb();
    const r = acctMapLib.setMap(db, body, s.user);
    saveDb(db, s.user);
    try { appendAudit({ action: 'account_map_save', user: s.user }); } catch (e) {}
    send(res, 200, r); return true;
  }
  if (pathname === '/api/accounting/sync-settings' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'no write' }); return true; }
    if (!acctMapLib) { send(res, 500, { ok: false, error: 'account-map missing' }); return true; }
    const body = await readBody(req);
    const db = loadDb();
    const r = acctMapLib.setSettings(db, body, s.user);
    saveDb(db, s.user);
    try { appendAudit({ action: 'sync_settings_save', user: s.user, autoSync: !!(body && body.autoSync) }); } catch (e) {}
    send(res, 200, r); return true;
  }
  if (pathname === '/api/accounting/sync-audit' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'no read' }); return true; }
    if (!modSync) { send(res, 500, { ok: false, error: 'modSync missing' }); return true; }
    send(res, 200, { ok: true, items: modSync.listSyncAudit(loadDb(), 40) }); return true;
  }
  if (pathname === '/api/accounting/sync-modules/auto' && method === 'POST') {
    if (!can(s, 'write') && !can(s, '*')) { send(res, 403, { ok: false, error: 'no write' }); return true; }
    if (!modSync || !acctMapLib) { send(res, 500, { ok: false, error: 'sync libs missing' }); return true; }
    const body = await readBody(req);
    const db = loadDb();
    const settings = acctMapLib.getSettings(db);
    if (!settings.autoSync) { send(res, 200, { ok: true, skipped: true, reason: 'autoSync disabled' }); return true; }
    const mod = String((body && body.module) || '').toLowerCase();
    const allowed = settings.autoSyncModules || [];
    if (mod && allowed.indexOf(mod) < 0) { send(res, 200, { ok: true, skipped: true, reason: 'module not in auto list' }); return true; }
    const dataDir = path.dirname(modPath('accounting'));
    const r = modSync.syncModulesToAccounting(db, dataDir, s.user, {
      mode: 'auto',
      modules: mod ? [mod] : allowed
    });
    if (r.imported > 0) saveDb(db, s.user);
    try { appendAudit({ action: 'module_sync_auto', user: s.user, module: mod, imported: r.imported }); } catch (e) {}
    send(res, 200, r); return true;
  }

'@
  if ($c -match "pathname === '/api/accounting/close-period'") {
    $c = $c.Replace("if (pathname === '/api/accounting/close-period'", $block + "if (pathname === '/api/accounting/close-period'")
  } elseif ($c -match "pathname === '/api/accounting/summary'") {
    $c = $c.Replace("if (pathname === '/api/accounting/summary'", $block + "if (pathname === '/api/accounting/summary'")
  }
  Write-Host 'Routes for map/settings/auto/audit injected'
} else {
  Write-Host 'Routes already present'
}
$utf8 = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($routes, $c, $utf8)

# inject scripts into accounting + common module pages
$tags = @(
  '<script src="accounting-account-map-ui.js"></script>',
  '<script src="suite-auto-sync-hook.js"></script>'
)
$htmls = Get-ChildItem (Join-Path $root 'server\public') -Filter '*.html' -File | Where-Object {
  $_.Name -match 'accounting|sales|bank|cashbox|purchase|payroll|warehouse|petty'
}
foreach ($hp in $htmls) {
  $h = [System.IO.File]::ReadAllText($hp.FullName)
  $changed = $false
  foreach ($tag in $tags) {
    $needle = [regex]::Escape(($tag -replace '.*src="([^"]+)".*','$1'))
    if ($h -notmatch $needle) {
      if ($h -match '</body>') { $h = $h.Replace('</body>', "$tag`r`n</body>"); $changed = $true }
    }
  }
  if ($changed) {
    [System.IO.File]::WriteAllText($hp.FullName, $h, $utf8)
    Write-Host "Injected $($hp.Name)"
  }
}
Write-Host 'DONE. Restart server. Ctrl+Shift+R'
Write-Host '1 Map UI on accounting dashboard'
Write-Host '2 Enable autoSync checkbox then save'
Write-Host '3 Sync audit button shows history'

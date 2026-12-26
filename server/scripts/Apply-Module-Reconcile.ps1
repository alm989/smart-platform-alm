# Module vs GL reconcile + extend routes/UI (ASCII)
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
if (-not (Test-Path (Join-Path $root 'server\lib'))) {
  Write-Host 'Run from D:\smart-platform-alm'
  exit 1
}
$base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
@(
  'server/lib/accounting-module-sync.js',
  'server/lib/accounting-module-reconcile.js',
  'server/public/accounting-module-sync-ui.js',
  'server/public/accounting-module-reconcile-ui.js'
) | ForEach-Object {
  $local = Join-Path $root ($_ -replace '/', '\')
  $dir = Split-Path $local -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  Invoke-WebRequest -Uri "$base/$_" -OutFile $local -UseBasicParsing
  Write-Host "OK $_"
}

$routes = Join-Path $root 'server\lib\accounting-routes.js'
$c = [System.IO.File]::ReadAllText($routes)
if ($c -notmatch 'accounting-module-reconcile') {
  $req = "const modRecon = safeRequire('./accounting-module-reconcile');`r`n"
  if ($c -match 'accounting-module-sync') {
    $c = $c -replace "(const modSync = safeRequire\('./accounting-module-sync'\);)", "`$1`r`n$req"
  } else {
    $c = $c -replace "(const engine = require\('./accounting-engine'\);)", "`$1`r`nconst modSync = safeRequire('./accounting-module-sync');`r`n$req"
  }
}
if ($c -notmatch "/api/accounting/module-reconcile") {
  $block = @'

  if (pathname === '/api/accounting/module-reconcile' && method === 'GET') {
    if (!can(s, 'read') && !can(s, '*')) { send(res, 403, { ok: false, error: 'no read' }); return true; }
    if (!modRecon) { send(res, 500, { ok: false, error: 'module-reconcile not installed' }); return true; }
    const dataDir = path.dirname(modPath('accounting'));
    send(res, 200, modRecon.buildReconcile(loadDb(), dataDir, {
      onlyPosted: url.searchParams.get('all') !== '1'
    }));
    return true;
  }

'@
  if ($c -match "pathname === '/api/accounting/sync-modules/preview'") {
    $c = $c.Replace("if (pathname === '/api/accounting/sync-modules/preview'", $block + "if (pathname === '/api/accounting/sync-modules/preview'")
  } elseif ($c -match "pathname === '/api/accounting/close-period'") {
    $c = $c.Replace("if (pathname === '/api/accounting/close-period'", $block + "if (pathname === '/api/accounting/close-period'")
  } else {
    Write-Host 'WARN: insert point missing'
  }
  Write-Host 'Route module-reconcile added'
} else {
  Write-Host 'Route already present'
}
$utf8 = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($routes, $c, $utf8)

$tag = '<script src="accounting-module-reconcile-ui.js"></script>'
@((Join-Path $root 'server\public\accounting.html'), (Join-Path $root 'accounting.html')) | ForEach-Object {
  if (-not (Test-Path $_)) { return }
  $h = [System.IO.File]::ReadAllText($_)
  if ($h -notmatch 'accounting-module-reconcile-ui\.js') {
    if ($h -match '</body>') { $h = $h.Replace('</body>', "$tag`r`n</body>") }
    else { $h = $h + "`r`n$tag" }
    [System.IO.File]::WriteAllText($_, $h, $utf8)
    Write-Host "Injected $_"
  }
}
Write-Host 'DONE. Restart server. Ctrl+Shift+R'

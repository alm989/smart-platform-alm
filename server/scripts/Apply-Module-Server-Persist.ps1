# Safe module persist install (ASCII only, simple replace)
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
$serverDir = Join-Path $root 'server'
if (-not (Test-Path $serverDir)) {
  Write-Host 'Run from D:\smart-platform-alm'
  exit 1
}

$base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
$files = @(
  'server/lib/module-persist.js',
  'server/lib/module-api.js',
  'server/public/suite-module-persist.js'
)
foreach ($f in $files) {
  $local = Join-Path $root ($f.Replace('/', '\'))
  $dir = Split-Path $local -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  Invoke-WebRequest -Uri ($base + '/' + $f) -OutFile $local -UseBasicParsing
  Write-Host ('OK ' + $f)
}

$serverJs = Join-Path $serverDir 'server.js'
if (-not (Test-Path $serverJs)) {
  Write-Host 'server.js missing'
  exit 1
}

# backup
$bak = Join-Path $serverDir ('server.js.bak-modapi-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
Copy-Item $serverJs $bak -Force
Write-Host ('Backup: ' + $bak)

$sj = [System.IO.File]::ReadAllText($serverJs)

# 1) require once
$reqLine = "const moduleApi = require('./lib/module-api');"
if ($sj -notmatch 'lib/module-api') {
  if ($sj -match "require\('./lib/rbac") {
    $sj = $sj.Replace("require('./lib/rbac-modules');", "require('./lib/rbac-modules');`r`n" + $reqLine)
  } elseif ($sj -match "'use strict';") {
    $sj = $sj.Replace("'use strict';", "'use strict';`r`n" + $reqLine)
  } else {
    $sj = $reqLine + "`r`n" + $sj
  }
  Write-Host 'require added'
} else {
  Write-Host 'require already present'
}

# 2) call near start of handleApi - unique marker
$marker = 'MODULE_API_HOOK_V1'
if ($sj -notmatch $marker) {
  $hook = @"

  // $marker
  try {
    if (typeof moduleApi !== 'undefined' && moduleApi && typeof moduleApi.tryHandle === 'function') {
      const _modUser = (typeof s !== 'undefined' && s && s.user) ? s.user : 'admin';
      const _handledMod = await moduleApi.tryHandle(req, res, url, {
        send: typeof send === 'function' ? send : (typeof sendJson === 'function' ? sendJson : null),
        readBody: typeof readBody === 'function' ? readBody : null,
        DATA: typeof DATA !== 'undefined' ? DATA : path.join(ROOT, 'data'),
        user: _modUser
      });
      if (_handledMod) return;
    }
  } catch (_modErr) {
    try {
      if (typeof send === 'function') return send(res, 500, { ok: false, error: String(_modErr && _modErr.message || _modErr) });
    } catch (_e2) {}
  }

"@
  $needle = 'async function handleApi(req, res, url) {'
  if ($sj.Contains($needle)) {
    $sj = $sj.Replace($needle, $needle + $hook)
    Write-Host 'hook inserted in handleApi'
  } else {
    $needle2 = 'async function handleApi(req, res, url)'
    if ($sj.Contains($needle2)) {
      Write-Host 'WARN: handleApi signature differs; trying brace search'
      $idx = $sj.IndexOf($needle2)
      $brace = $sj.IndexOf('{', $idx)
      if ($brace -gt 0) {
        $sj = $sj.Insert($brace + 1, $hook)
        Write-Host 'hook inserted after handleApi brace'
      } else {
        Write-Host 'ERROR: could not find insert point'
        Copy-Item $bak $serverJs -Force
        exit 1
      }
    } else {
      Write-Host 'ERROR: handleApi not found - restored backup'
      Copy-Item $bak $serverJs -Force
      exit 1
    }
  }
} else {
  Write-Host 'hook already present'
}

$utf8 = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($serverJs, $sj, $utf8)

# syntax check
Push-Location $serverDir
$check = & node --check .\server.js 2>&1
if ($LASTEXITCODE -ne 0) {
  Write-Host 'SYNTAX ERROR - restoring backup'
  Write-Host $check
  Copy-Item $bak $serverJs -Force
  Pop-Location
  exit 1
}
Write-Host 'syntax OK'
Pop-Location

# inject script into module html pages
$tag = '<script src="suite-module-persist.js"></script>'
$pub = Join-Path $serverDir 'public'
Get-ChildItem $pub -Filter '*.html' -File -ErrorAction SilentlyContinue | Where-Object {
  $_.Name -match 'sales|bank|cashbox|purchase|payroll|warehouse|petty|tax|budget|contract|project|fleet|personnel|suite|accounting'
} | ForEach-Object {
  $h = [System.IO.File]::ReadAllText($_.FullName)
  if ($h -notmatch 'suite-module-persist\.js') {
    if ($h -match '</body>') {
      $h = $h.Replace('</body>', $tag + "`r`n</body>")
      [System.IO.File]::WriteAllText($_.FullName, $h, $utf8)
      Write-Host ('Injected ' + $_.Name)
    }
  }
}

Write-Host 'DONE. Restart server.'
Write-Host 'Test: GET http://127.0.0.1:8787/api/modules'

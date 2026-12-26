# Apply-Module-Persist-v2.ps1
# Clean installer - no complex regex
$ErrorActionPreference = 'Stop'
Write-Host '=== Module Persist v2 ==='

$root = (Get-Location).Path
$serverDir = Join-Path $root 'server'
if (-not (Test-Path (Join-Path $serverDir 'server.js'))) {
  Write-Host 'ERROR: run from D:\smart-platform-alm'
  exit 1
}

$base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'

function Get-Raw([string]$rel, [string]$dest) {
  $dir = Split-Path $dest -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $url = $base + '/' + $rel + '?t=' + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
  Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing
  Write-Host ('OK ' + $rel)
}

Get-Raw 'server/lib/module-persist.js' (Join-Path $root 'server\lib\module-persist.js')
Get-Raw 'server/lib/module-api.js' (Join-Path $root 'server\lib\module-api.js')
Get-Raw 'server/public/suite-module-persist.js' (Join-Path $root 'server\public\suite-module-persist.js')

$serverJs = Join-Path $serverDir 'server.js'
$bak = Join-Path $serverDir ('server.js.bak-modv2-' + (Get-Date -Format 'yyyyMMddHHmmss'))
Copy-Item $serverJs $bak -Force
Write-Host ('Backup ' + $bak)

$sj = [System.IO.File]::ReadAllText($serverJs)

# require
if ($sj.IndexOf('lib/module-api') -lt 0) {
  $req = "const moduleApi = require('./lib/module-api');"
  $markerStrict = "'use strict';"
  $i = $sj.IndexOf($markerStrict)
  if ($i -ge 0) {
    $sj = $sj.Insert($i + $markerStrict.Length, "`r`n" + $req)
    Write-Host 'require inserted'
  } else {
    $sj = $req + "`r`n" + $sj
    Write-Host 'require prepended'
  }
} else {
  Write-Host 'require exists'
}

# hook
$hookFlag = 'MODULE_API_HOOK_V2'
if ($sj.IndexOf($hookFlag) -lt 0) {
  $hookLines = @(
    '',
    ('  // ' + $hookFlag),
    '  try {',
    '    if (typeof moduleApi !== "undefined" && moduleApi && moduleApi.tryHandle) {',
    '      var _mu = (typeof s !== "undefined" && s && s.user) ? s.user : "admin";',
    '      var _mh = await moduleApi.tryHandle(req, res, url, {',
    '        send: (typeof send === "function" ? send : null),',
    '        readBody: (typeof readBody === "function" ? readBody : null),',
    '        DATA: (typeof DATA !== "undefined" ? DATA : path.join(ROOT, "data")),',
    '        user: _mu',
    '      });',
    '      if (_mh) return;',
    '    }',
    '  } catch (_me) {',
    '    try { if (typeof send === "function") return send(res, 500, { ok: false, error: String(_me && _me.message || _me) }); } catch (_e) {}',
    '  }',
    ''
  )
  $hook = [string]::Join("`r`n", $hookLines)

  $fn = 'async function handleApi(req, res, url) {'
  $pos = $sj.IndexOf($fn)
  if ($pos -lt 0) {
    Write-Host 'ERROR: handleApi not found'
    Copy-Item $bak $serverJs -Force
    exit 1
  }
  $insertAt = $pos + $fn.Length
  $sj = $sj.Insert($insertAt, "`r`n" + $hook)
  Write-Host 'hook inserted'
} else {
  Write-Host 'hook exists'
}

$utf8 = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($serverJs, $sj, $utf8)

Push-Location $serverDir
$out = & node --check .\server.js 2>&1 | Out-String
if ($LASTEXITCODE -ne 0) {
  Write-Host 'SYNTAX ERROR - restore backup'
  Write-Host $out
  Copy-Item $bak $serverJs -Force
  Pop-Location
  exit 1
}
Write-Host 'syntax OK'
Pop-Location

$tag = '<script src="suite-module-persist.js"></script>'
$pub = Join-Path $serverDir 'public'
$names = @('sales.html','bank.html','cashbox.html','purchase.html','payroll.html','warehouse.html','pettycash.html','tax.html','budget.html','contracts.html','projects.html','fleet.html','personnel.html','suite.html','accounting.html')
foreach ($n in $names) {
  $fp = Join-Path $pub $n
  if (-not (Test-Path $fp)) { continue }
  $h = [System.IO.File]::ReadAllText($fp)
  if ($h.IndexOf('suite-module-persist.js') -ge 0) { continue }
  $bi = $h.LastIndexOf('</body>')
  if ($bi -lt 0) { $bi = $h.LastIndexOf('</BODY>') }
  if ($bi -ge 0) {
    $h = $h.Insert($bi, $tag + "`r`n")
    [System.IO.File]::WriteAllText($fp, $h, $utf8)
    Write-Host ('Injected ' + $n)
  }
}

Write-Host 'DONE. Restart server.'
Write-Host 'Test: Invoke-RestMethod http://127.0.0.1:8787/api/modules'

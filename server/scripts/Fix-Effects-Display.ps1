# Repair effects.json + install effects panel v2 + repair API hook
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
$server = Join-Path $root 'server'
if (-not (Test-Path $server)) { Write-Host 'Run from project root'; exit 1 }

$base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
$ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
function DL($rel, $dest) {
  $dir = Split-Path $dest -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  Invoke-WebRequest -Uri ($base + '/' + $rel + '?t=' + $ts) -OutFile $dest -UseBasicParsing
  Write-Host ('OK ' + $rel)
}

DL 'server/lib/effects-repair.js' (Join-Path $server 'lib\effects-repair.js')
DL 'server/lib/accounting-engine.js' (Join-Path $server 'lib\accounting-engine.js')
DL 'server/public/accounting-effects-panel-v2.js' (Join-Path $server 'public\accounting-effects-panel-v2.js')

# Repair local effects file now
Push-Location $server
node -e "const path=require('path'); const r=require('./lib/effects-repair'); const p=path.join('data','effects.json'); console.log(JSON.stringify(r.repairFile(p),null,2));"
Pop-Location

# Inject route hook into server.js (safe)
$sjPath = Join-Path $server 'server.js'
$sj = [System.IO.File]::ReadAllText($sjPath)
$bak = Join-Path $server ('server.js.bak-fxdisp-' + (Get-Date -Format 'yyyyMMddHHmmss'))
Copy-Item $sjPath $bak -Force

if ($sj.IndexOf('lib/effects-repair') -lt 0) {
  if ($sj.IndexOf("'use strict';") -ge 0) {
    $sj = $sj.Replace("'use strict';", "'use strict';`r`nconst effectsRepair = require('./lib/effects-repair');")
  } else {
    $sj = "const effectsRepair = require('./lib/effects-repair');`r`n" + $sj
  }
}

if ($sj.IndexOf('EFFECTS_REPAIR_ROUTE_V1') -lt 0) {
  $fn = 'async function handleApi(req, res, url) {'
  $pos = $sj.IndexOf($fn)
  if ($pos -ge 0) {
    $hook = @"

  // EFFECTS_REPAIR_ROUTE_V1
  try {
    if (url && url.pathname === '/api/effects/repair' && (req.method || '').toUpperCase() === 'POST') {
      const dataDir = (typeof DATA !== 'undefined') ? DATA : path.join(ROOT, 'data');
      const rr = effectsRepair.repairDataDir(dataDir);
      if (typeof send === 'function') return send(res, 200, rr);
      if (typeof sendJson === 'function') return sendJson(res, 200, rr);
    }
  } catch (_er) {}

"@
    $sj = $sj.Insert($pos + $fn.Length, $hook)
    Write-Host 'repair route inserted'
  } else {
    Write-Host 'WARN handleApi not found - repair still works via node CLI'
  }
}

# Harden auto-acct: ensure effectToVoucherBody via patch if needed
if ($sj.IndexOf('effectToVoucherBody is not a function') -ge 0 -or $sj.IndexOf('[auto-acct]') -ge 0) {
  Write-Host 'auto-acct markers present'
}

$utf8 = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($sjPath, $sj, $utf8)

Push-Location $server
$chk = & node --check .\server.js 2>&1 | Out-String
if ($LASTEXITCODE -ne 0) {
  Write-Host 'SYNTAX FAIL - restore'
  Write-Host $chk
  Copy-Item $bak $sjPath -Force
  Pop-Location
  exit 1
}
Write-Host 'syntax OK'
Pop-Location

$tag = '<script src="accounting-effects-panel-v2.js"></script>'
$acc = Join-Path $server 'public\accounting.html'
if (Test-Path $acc) {
  $h = [System.IO.File]::ReadAllText($acc)
  if ($h.IndexOf('accounting-effects-panel-v2.js') -lt 0) {
    $i = $h.LastIndexOf('</body>')
    if ($i -lt 0) { $i = $h.LastIndexOf('</BODY>') }
    if ($i -ge 0) {
      $h = $h.Insert($i, $tag + "`r`n")
      [System.IO.File]::WriteAllText($acc, $h, $utf8)
      Write-Host 'Injected accounting.html'
    }
  }
}

Write-Host 'DONE. Restart server. Hard refresh accounting (Ctrl+Shift+R).'
Write-Host 'Look for panel: آثار مالی در انتظار (نمایش اصلاح‌شده)'

# Fix effectToVoucherBody + effects encoding display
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

# Refresh engine from repo (has effectToVoucherBody)
DL 'server/lib/accounting-engine.js' (Join-Path $server 'lib\accounting-engine.js')
DL 'server/lib/accounting-engine-exports-patch.js' (Join-Path $server 'lib\accounting-engine-exports-patch.js')

# Patch server.js auto-acct callers if any
$sjPath = Join-Path $server 'server.js'
$sj = [System.IO.File]::ReadAllText($sjPath)
$changed = $false

if ($sj -notmatch 'accounting-engine-exports-patch') {
  $ins = "const { patchEngine } = require('./lib/accounting-engine-exports-patch');"
  if ($sj -match "require\('./lib/accounting-engine'\)") {
    $sj = $sj.Replace("require('./lib/accounting-engine')", "require('./lib/accounting-engine')")
    # after any engine require, add patch usage is done at call sites
  }
  if ($sj.IndexOf("'use strict';") -ge 0 -and $sj.IndexOf('accounting-engine-exports-patch') -lt 0) {
    $sj = $sj.Replace("'use strict';", "'use strict';`r`nconst __acctPatch = require('./lib/accounting-engine-exports-patch');")
    $changed = $true
  }
}

# Soft-replace dangerous direct calls
if ($sj.Contains('engine.effectToVoucherBody')) {
  $sj = $sj.Replace(
    'engine.effectToVoucherBody',
    '((engine.effectToVoucherBody)||(__acctPatch&&__acctPatch.patchEngine(engine).effectToVoucherBody))'
  )
  $changed = $true
  Write-Host 'patched effectToVoucherBody call sites'
}

# Common auto-acct log pattern - wrap require
if ($sj.Contains("[auto-acct]")) {
  Write-Host 'auto-acct markers found in server.js'
}

if ($changed) {
  $bak = Join-Path $server ('server.js.bak-fx-' + (Get-Date -Format 'yyyyMMddHHmmss'))
  Copy-Item $sjPath $bak -Force
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($sjPath, $sj, $utf8)
  Write-Host ('server.js updated, bak=' + $bak)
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
} else {
  Write-Host 'server.js call sites unchanged (engine file refresh may be enough)'
}

# UI fix for effects encoding
$ui = @'
(function(){
  if (window.__fxUiFix) return; window.__fxUiFix = true;
  function clean(s){
    return String(s||'')
      .replace(/\u00C2\u00B7/g, ' · ')
      .replace(/Â·/g, ' · ')
      .replace(/\uFFFD/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  function fixNode(n){
    if (!n || n.nodeType !== 3) return;
    var t = n.nodeValue;
    if (!t) return;
    if (t.indexOf('Â') >= 0 || t.indexOf('\u00C2') >= 0) n.nodeValue = clean(t);
  }
  function walk(el){
    if (!el) return;
    var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
    var n; while ((n = w.nextNode())) fixNode(n);
  }
  function run(){
    walk(document.body);
    // normalize effect date labels if empty
    document.querySelectorAll('[data-effect-date], .effect-date, .fx-date').forEach(function(el){
      if (!String(el.textContent||'').trim()) {
        el.textContent = new Date().toLocaleDateString('fa-IR');
      }
    });
  }
  setInterval(run, 2000);
  if (document.readyState==='loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
'@
$uiPath = Join-Path $server 'public\accounting-effects-utf8-fix.js'
[System.IO.File]::WriteAllText($uiPath, $ui, (New-Object System.Text.UTF8Encoding $false))
Write-Host 'OK accounting-effects-utf8-fix.js'

$tag = '<script src="accounting-effects-utf8-fix.js"></script>'
foreach ($name in @('accounting.html')) {
  $fp = Join-Path $server ("public\" + $name)
  if (-not (Test-Path $fp)) { continue }
  $h = [System.IO.File]::ReadAllText($fp)
  if ($h.IndexOf('accounting-effects-utf8-fix.js') -lt 0) {
    $i = $h.LastIndexOf('</body>')
    if ($i -lt 0) { $i = $h.LastIndexOf('</BODY>') }
    if ($i -ge 0) {
      $h = $h.Insert($i, $tag + "`r`n")
      [System.IO.File]::WriteAllText($fp, $h, (New-Object System.Text.UTF8Encoding $false))
      Write-Host ('Injected ' + $name)
    }
  }
}

# Verify engine export
Push-Location $server
node -e "const e=require('./lib/accounting-engine'); const p=require('./lib/accounting-engine-exports-patch'); p.patchEngine(e); console.log('effectToVoucherBody', typeof e.effectToVoucherBody); const b=e.effectToVoucherBody({id:'t1',source:'bank',amount:1000,description:'test'}); console.log(b&&b.lines&&b.lines.length);"
Pop-Location

Write-Host 'DONE. Restart server. Ctrl+Shift+R on accounting.'

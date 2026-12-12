# Apply-Orchestrator-Security.ps1
# نصب guard + درج چک JWT روی مسیرهای /api/orchestrator
$ErrorActionPreference = 'Stop'
$Root = if (Test-Path '.\server\server.js') { (Get-Location).Path } else { 'D:\smart-platform-alm' }
Set-Location $Root

$Base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
$guardDir = Join-Path $Root 'server\lib'
if (!(Test-Path $guardDir)) { New-Item -ItemType Directory -Path $guardDir -Force | Out-Null }
Invoke-WebRequest -Uri "$Base/server/lib/orchestrator-guard.js" -OutFile (Join-Path $guardDir 'orchestrator-guard.js') -UseBasicParsing
Write-Host 'OK orchestrator-guard.js'

$modDir = Join-Path $Root 'orchestrator-core\src\lib'
if (!(Test-Path $modDir)) { New-Item -ItemType Directory -Path $modDir -Force | Out-Null }
Invoke-WebRequest -Uri "$Base/orchestrator-core/src/lib/ModuleData.js" -OutFile (Join-Path $modDir 'ModuleData.js') -UseBasicParsing
Write-Host 'OK ModuleData.js'

$serverPath = Join-Path $Root 'server\server.js'
$src = Get-Content $serverPath -Raw -Encoding UTF8

if ($src -notmatch 'orchestrator-guard') {
  $src = $src -replace "(const \{ URL \} = require\('url'\);)", "`$1`r`nconst { checkOrchestratorAccess } = require('./lib/orchestrator-guard');"
  Write-Host 'Inserted require checkOrchestratorAccess'
}

$gate = @'
  // ---------- Orchestrator security gate ----------
  if (pathname.indexOf('/api/orchestrator') === 0) {
    const session = tokenGet(req);
    const gate = checkOrchestratorAccess({
      session,
      pathname,
      method,
      cfg,
      ip: (req.socket && req.socket.remoteAddress) || 'unknown'
    });
    if (!gate.ok) {
      return send(res, gate.code || 401, { ok: false, error: gate.error });
    }
    req._orchUser = gate.userId;
  }

'@

if ($src -notmatch 'Orchestrator security gate') {
  if ($src -match "async function handleApi\(req, res, url\) \{") {
    $src = $src -replace '(async function handleApi\(req, res, url\) \{[\s\S]*?const method = req\.method \|\| ''GET'';)', "`$1`r`n$gate"
    Write-Host 'Inserted security gate in handleApi'
  } else {
    Write-Host 'WARN: could not auto-insert gate — add manually from docs/ORCHESTRATOR-SECURITY-APPLY.md'
  }
}

# body.userId -> req._orchUser در confirm/request اگر ساده قابل جایگزینی باشد
$src = $src -replace 'body\.userId \|\| ''admin''', "(req._orchUser || body.userId || 'admin')"
$src = $src -replace 'data\.userId \|\| ''admin''', "(req._orchUser || data.userId || 'admin')"

Set-Content -Path $serverPath -Value $src -Encoding UTF8
Write-Host 'server.js updated'

# config orchestrator block
$cfgPath = Join-Path $Root 'server\config.json'
if (Test-Path $cfgPath) {
  try {
    $cfg = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if (-not $cfg.orchestrator) {
      $cfg | Add-Member -NotePropertyName orchestrator -NotePropertyValue (@{
        requireAuth = $false
        writeRoles = @('admin','ceo','manager')
        readRoles = @('admin','ceo','manager','user')
        rateLimitPerMin = 60
      }) -Force
      ($cfg | ConvertTo-Json -Depth 8) | Set-Content $cfgPath -Encoding UTF8
      Write-Host 'config.json: orchestrator.requireAuth=false (برای تست محلی). برای تولید true کنید.'
    } else {
      Write-Host 'config.json already has orchestrator section'
    }
  } catch {
    Write-Host 'WARN config.json parse:' $_.Exception.Message
  }
}

Write-Host ''
Write-Host 'Done. Restart server. With requireAuth=false local tests work without token.'
Write-Host 'Set requireAuth=true in server/config.json for production JWT lock.'

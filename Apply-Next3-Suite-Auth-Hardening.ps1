# Apply-Next3-Suite-Auth-Hardening.ps1
# 1) لینک Orchestrator در suite
# 2) requireAuth=true در config
# 3) hardening: rate limit confirm سخت‌تر + یادآوری رمز
$ErrorActionPreference = 'Stop'
$Root = if (Test-Path '.\server\server.js') { (Get-Location).Path } else { 'D:\smart-platform-alm' }
Set-Location $Root
Write-Host "Root: $Root"

# --- 1) Suite link ---
$snippet = @'
      <a class="mod" href="orchestrator.html" data-id="orchestrator" data-n="Orchestrator"><div class="ic">🤖</div><div class="nm">Orchestrator</div><div class="ds">ایجنت</div></a>
'@

$suitePaths = @(
  (Join-Path $Root 'server\public\suite.html'),
  (Join-Path $Root 'suite.html')
)

foreach ($sp in $suitePaths) {
  if (!(Test-Path $sp)) { Write-Host "SKIP suite not found: $sp"; continue }
  $html = Get-Content $sp -Raw -Encoding UTF8
  if ($html -match 'orchestrator.html') {
    Write-Host "OK already has orchestrator link: $sp"
    continue
  }
  # بعد از لینک حسابداری
  if ($html -match 'href="accounting.html"') {
    $html = $html -replace '(<a class="mod" href="accounting.html"[\s\S]*?</a>)', "`$1`r`n$snippet"
    Set-Content -Path $sp -Value $html -Encoding UTF8
    Write-Host "OK inserted orchestrator after accounting: $sp"
  } else {
    Write-Host "WARN could not find accounting.html anchor in $sp — add manually"
  }
}

# --- 2) config requireAuth true ---
$cfgPath = Join-Path $Root 'server\config.json'
if (Test-Path $cfgPath) {
  try {
    $raw = Get-Content $cfgPath -Raw -Encoding UTF8
    $cfg = $raw | ConvertFrom-Json
    if (-not $cfg.orchestrator) {
      $cfg | Add-Member -NotePropertyName orchestrator -NotePropertyValue ([pscustomobject]@{}) -Force
    }
    $cfg.orchestrator | Add-Member -NotePropertyName requireAuth -NotePropertyValue $true -Force
    $cfg.orchestrator | Add-Member -NotePropertyName writeRoles -NotePropertyValue @('admin','ceo','manager') -Force
    $cfg.orchestrator | Add-Member -NotePropertyName readRoles -NotePropertyValue @('admin','ceo','manager','user') -Force
    $cfg.orchestrator | Add-Member -NotePropertyName rateLimitPerMin -NotePropertyValue 40 -Force
    $cfg.orchestrator | Add-Member -NotePropertyName confirmRateLimitPerMin -NotePropertyValue 20 -Force
    ($cfg | ConvertTo-Json -Depth 10) | Set-Content $cfgPath -Encoding UTF8
    Write-Host 'OK config.json orchestrator.requireAuth = true'
  } catch {
    Write-Host "WARN config update failed: $($_.Exception.Message)"
    Write-Host 'Set manually: "orchestrator": { "requireAuth": true, ... }'
  }
}

# --- 3) refresh guard from GitHub ---
$Base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
$guardOut = Join-Path $Root 'server\lib\orchestrator-guard.js'
Invoke-WebRequest -Uri "$Base/server/lib/orchestrator-guard.js" -OutFile $guardOut -UseBasicParsing
Write-Host 'OK refreshed orchestrator-guard.js'

# ensure public UI files
$pub = Join-Path $Root 'server\public'
Invoke-WebRequest -Uri "$Base/server/public/orchestrator.html" -OutFile (Join-Path $pub 'orchestrator.html') -UseBasicParsing
Invoke-WebRequest -Uri "$Base/server/public/orchestrator-ui.js" -OutFile (Join-Path $pub 'orchestrator-ui.js') -UseBasicParsing
Write-Host 'OK orchestrator UI files'

Write-Host ''
Write-Host '=== NEXT ==='
Write-Host '1) Restart server (taskkill PID of :8787 then node server.js)'
Write-Host '2) Open http://127.0.0.1:8787/suite.html — tile Orchestrator'
Write-Host '3) Open orchestrator.html — Login with real password + pin, then request'
Write-Host '4) Without token, /api/orchestrator/status must return 401'
Write-Host '5) Change admin password if still weak (users.json / sysadmin UI)'

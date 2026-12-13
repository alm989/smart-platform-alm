# Apply-Next3-Suite-Auth-Hardening.ps1 (ASCII-safe)
$ErrorActionPreference = 'Stop'
$Root = (Get-Location).Path
if (-not (Test-Path (Join-Path $Root 'server\server.js'))) {
  $Root = 'D:\smart-platform-alm'
}
Set-Location $Root
Write-Host "Root: $Root"

$snippet = '      <a class="mod" href="orchestrator.html" data-id="orchestrator" data-n="Orchestrator"><div class="ic">&#129302;</div><div class="nm">Orchestrator</div><div class="ds">Agent</div></a>'

$suitePaths = @(
  (Join-Path $Root 'server\public\suite.html'),
  (Join-Path $Root 'suite.html')
)

foreach ($sp in $suitePaths) {
  if (-not (Test-Path $sp)) {
    Write-Host "SKIP missing $sp"
    continue
  }
  $html = Get-Content $sp -Raw -Encoding UTF8
  if ($html -match 'orchestrator.html') {
    Write-Host "OK link exists: $sp"
    continue
  }
  if ($html -match 'href="accounting.html"') {
    $html = [regex]::Replace(
      $html,
      '(<a class="mod" href="accounting.html"[\s\S]*?</a>)',
      ('$1' + "`r`n" + $snippet),
      1
    )
    Set-Content -Path $sp -Value $html -Encoding UTF8
    Write-Host "OK inserted link: $sp"
  } else {
    Write-Host "WARN no accounting anchor in $sp"
  }
}

$cfgPath = Join-Path $Root 'server\config.json'
if (Test-Path $cfgPath) {
  try {
    $cfg = Get-Content $cfgPath -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($null -eq $cfg.orchestrator) {
      $orch = [pscustomobject]@{
        requireAuth = $true
        writeRoles = @('admin','ceo','manager')
        readRoles = @('admin','ceo','manager','user')
        rateLimitPerMin = 40
        confirmRateLimitPerMin = 20
      }
      $cfg | Add-Member -NotePropertyName orchestrator -NotePropertyValue $orch -Force
    } else {
      $cfg.orchestrator | Add-Member -NotePropertyName requireAuth -NotePropertyValue $true -Force
      $cfg.orchestrator | Add-Member -NotePropertyName writeRoles -NotePropertyValue @('admin','ceo','manager') -Force
      $cfg.orchestrator | Add-Member -NotePropertyName readRoles -NotePropertyValue @('admin','ceo','manager','user') -Force
      $cfg.orchestrator | Add-Member -NotePropertyName rateLimitPerMin -NotePropertyValue 40 -Force
      $cfg.orchestrator | Add-Member -NotePropertyName confirmRateLimitPerMin -NotePropertyValue 20 -Force
    }
    $cfg | ConvertTo-Json -Depth 12 | Set-Content $cfgPath -Encoding UTF8
    Write-Host 'OK config requireAuth=true'
  } catch {
    Write-Host ('WARN config: ' + $_.Exception.Message)
  }
}

$Base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
$lib = Join-Path $Root 'server\lib'
if (-not (Test-Path $lib)) { New-Item -ItemType Directory -Path $lib -Force | Out-Null }
Invoke-WebRequest -Uri ($Base + '/server/lib/orchestrator-guard.js') -OutFile (Join-Path $lib 'orchestrator-guard.js') -UseBasicParsing
Write-Host 'OK guard'

$pub = Join-Path $Root 'server\public'
Invoke-WebRequest -Uri ($Base + '/server/public/orchestrator.html') -OutFile (Join-Path $pub 'orchestrator.html') -UseBasicParsing
Invoke-WebRequest -Uri ($Base + '/server/public/orchestrator-ui.js') -OutFile (Join-Path $pub 'orchestrator-ui.js') -UseBasicParsing
Write-Host 'OK UI files'
Write-Host 'DONE. Restart server then test 401 without token.'

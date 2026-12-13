# CLEANUP-SAFE.ps1 - archive clutter, never delete data
# Default: report only. Apply with: -Apply
param([switch]$Apply)
$WhatIf = -not $Apply
$ErrorActionPreference = 'Stop'

$Root = (Get-Location).Path
if (-not (Test-Path (Join-Path $Root 'server\server.js'))) {
  if (Test-Path 'D:\smart-platform-alm\server\server.js') {
    $Root = 'D:\smart-platform-alm'
    Set-Location $Root
  } else {
    throw 'Run from project root'
  }
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$Archive = Join-Path $Root ('_archive_cleanup_' + $stamp)
$Report = New-Object System.Collections.Generic.List[string]

function Log([string]$m) {
  [void]$Report.Add($m)
  Write-Host $m
}

function Move-Safe([string]$rel) {
  $src = Join-Path $Root $rel
  if (-not (Test-Path -LiteralPath $src)) { return }
  if ($WhatIf) {
    Log ("WOULD MOVE: " + $rel)
    return
  }
  $dest = Join-Path $Archive $rel
  $destDir = Split-Path $dest -Parent
  if (-not (Test-Path $Archive)) { New-Item -ItemType Directory -Path $Archive -Force | Out-Null }
  if (-not (Test-Path $destDir)) { New-Item -ItemType Directory -Path $destDir -Force | Out-Null }
  Move-Item -LiteralPath $src -Destination $dest -Force
  Log ("MOVED: " + $rel)
}

Log '=== CLEANUP-SAFE ==='
Log ('Root: ' + $Root)
if ($WhatIf) { Log 'Mode: REPORT ONLY. Re-run with -Apply to move files.' } else { Log 'Mode: APPLY' }

$oneShot = @(
  'Apply-Accounting-Orch-Panel.ps1',
  'Apply-Fix-Orch-Expenses.ps1',
  'Apply-Next3-Suite-Auth-Hardening.ps1',
  'Apply-Orchestrator-Security.ps1',
  'apply-phase0-core.ps1',
  'apply-phase0-hide-credentials.ps1',
  'apply-facilities-to-all.ps1',
  'apply-facilities-to-all.sh',
  'Sync-Orchestrator-Full.ps1',
  'PHASE1A-APPLY.txt',
  'sw - Copy.js'
)
foreach ($f in $oneShot) { Move-Safe $f }

Get-ChildItem -Path $Root -File -ErrorAction SilentlyContinue | Where-Object {
  $_.Name -match '\.(bak|tmp|old)$' -or $_.Name -match '\.bak-'
} | ForEach-Object { Move-Safe $_.Name }

if (Test-Path (Join-Path $Root 'server\server.js.bak-p1b')) {
  Move-Safe 'server\server.js.bak-p1b'
}

Get-ChildItem -Path $Root -File -Filter 'smart-platform*.zip' -ErrorAction SilentlyContinue | ForEach-Object {
  Move-Safe $_.Name
}

$pub = Join-Path $Root 'server\public'
if (Test-Path $pub) {
  Get-ChildItem -Path $Root -Filter '*.html' -File -ErrorAction SilentlyContinue | ForEach-Object {
    $name = $_.Name
    $pubFile = Join-Path $pub $name
    if (-not (Test-Path $pubFile)) { return }
    $h1 = (Get-FileHash $_.FullName -Algorithm SHA256).Hash
    $h2 = (Get-FileHash $pubFile -Algorithm SHA256).Hash
    if ($h1 -eq $h2) {
      Log ('DUPLICATE same as public: ' + $name)
      Move-Safe $name
    } else {
      Log ('KEEP root (DIFFERS from public): ' + $name)
    }
  }
}

Log 'PROTECTED: server\data, config.json, logs, orchestrator-core, .git'

if (-not $WhatIf) {
  if (-not (Test-Path $Archive)) { New-Item -ItemType Directory -Path $Archive -Force | Out-Null }
  $Report | Set-Content -Path (Join-Path $Archive 'CLEANUP-REPORT.txt') -Encoding UTF8
  Log 'Report saved in archive folder'
}

Log '=== DONE ==='

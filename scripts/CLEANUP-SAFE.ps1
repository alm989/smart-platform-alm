# CLEANUP-SAFE.ps1
# آرشیو امن شلوغی ریشه پروژه — هیچ‌وقت data/users/config/orchestrator-core را حذف نمی‌کند
# پیش‌فرض: فقط گزارش (-WhatIf). برای اجرا: -Apply
param(
  [switch]$Apply,
  [switch]$WhatIf
)
if (-not $Apply) { $WhatIf = $true }

$ErrorActionPreference = 'Stop'
$Root = (Get-Location).Path
if (-not (Test-Path (Join-Path $Root 'server\server.js'))) {
  if (Test-Path 'D:\smart-platform-alm\server\server.js') { $Root = 'D:\smart-platform-alm'; Set-Location $Root }
  else { throw 'Run from project root (smart-platform-alm)' }
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$Archive = Join-Path $Root ('_archive_cleanup_' + $stamp)
$Report = New-Object System.Collections.Generic.List[string]

function Log([string]$m) { $Report.Add($m); Write-Host $m }

function Move-Safe([string]$rel) {
  $src = Join-Path $Root $rel
  if (-not (Test-Path $src)) { return }
  $dest = Join-Path $Archive $rel
  $destDir = Split-Path $dest -Parent
  if ($WhatIf) {
    Log "WOULD MOVE: $rel"
    return
  }
  if (-not (Test-Path $destDir)) { New-Item -ItemType Directory -Path $destDir -Force | Out-Null }
  if (-not (Test-Path $Archive)) { New-Item -ItemType Directory -Path $Archive -Force | Out-Null }
  Move-Item -LiteralPath $src -Destination $dest -Force
  Log "MOVED: $rel -> _archive_cleanup_$stamp\$rel"
}

Log '=== CLEANUP-SAFE ==='
Log ("Root: $Root")
Log ("Mode: " + $(if ($WhatIf) { 'REPORT ONLY (-WhatIf). Re-run with -Apply to move.' } else { 'APPLY (move to archive)' }))

# 1) One-shot Apply scripts at root (already applied)
$oneShot = @(
  'Apply-Accounting-Orch-Panel.ps1',
  'Apply-Fix-Orch-Expenses.ps1',
  'Apply-Next3-Suite-Auth-Hardening.ps1',
  'Apply-Orchestrator-Security.ps1',
  'apply-phase0-core.ps1',
  'apply-phase0-hide-credentials.ps1',
  'apply-facilities-to-all.ps1',
  'apply-facilities-to-all.sh',
  'PHASE1A-APPLY.txt'
)
foreach ($f in $oneShot) { Move-Safe $f }

# 2) Backup / temp at known places
Get-ChildItem -Path $Root -File -ErrorAction SilentlyContinue | Where-Object {
  $_.Name -match '\.(bak|tmp|old)$' -or $_.Name -match '\.bak-' -or $_.Name -match '^server\.js\.bak'
} | ForEach-Object { Move-Safe $_.Name }

if (Test-Path (Join-Path $Root 'server\server.js.bak-p1b')) {
  Move-Safe 'server\server.js.bak-p1b'
}

# 3) Root HTML duplicates when identical to server/public (canonical runtime)
$pub = Join-Path $Root 'server\public'
if (Test-Path $pub) {
  Get-ChildItem -Path $Root -Filter '*.html' -File -ErrorAction SilentlyContinue | ForEach-Object {
    $name = $_.Name
    $pubFile = Join-Path $pub $name
    if (-not (Test-Path $pubFile)) { return }
    $h1 = (Get-FileHash $_.FullName -Algorithm SHA256).Hash
    $h2 = (Get-FileHash $pubFile -Algorithm SHA256).Hash
    if ($h1 -eq $h2) {
      Log "DUPLICATE identical to server/public: $name"
      Move-Safe $name
    } else {
      Log "KEEP root $name (DIFFERS from server/public — merge manually if needed)"
    }
  }
}

# 4) Never touch these
Log 'PROTECTED (never moved): server\data, server\config.json, server\logs, orchestrator-core, .git'

if (-not $WhatIf) {
  $reportPath = Join-Path $Archive 'CLEANUP-REPORT.txt'
  if (-not (Test-Path $Archive)) { New-Item -ItemType Directory -Path $Archive -Force | Out-Null }
  $Report | Set-Content -Path $reportPath -Encoding UTF8
  Log "Report: $reportPath"
}

Log '=== DONE ==='
Log 'Canonical runtime: server\server.js + server\public\* + orchestrator-core\*'
Log 'Sync check: git status / git pull'

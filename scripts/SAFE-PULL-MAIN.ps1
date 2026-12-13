# SAFE-PULL-MAIN.ps1
# 1) backup config + server.js
# 2) move untracked files that block merge into archive
# 3) stash tracked local edits
# 4) git pull --ff-only
# 5) restore config.json from backup
$ErrorActionPreference = 'Stop'
$Root = (Get-Location).Path
if (-not (Test-Path (Join-Path $Root '.git'))) { throw 'Not a git repo root' }

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$Bak = Join-Path $Root ('_sync_backup_' + $stamp)
New-Item -ItemType Directory -Path $Bak -Force | Out-Null
Write-Host ('Backup folder: ' + $Bak)

# Critical copies
$crit = @(
  'server\config.json',
  'server\server.js',
  'server\public\accounting.html',
  'server\public\suite.html'
)
foreach ($c in $crit) {
  $p = Join-Path $Root $c
  if (Test-Path $p) {
    $dest = Join-Path $Bak $c
    $d = Split-Path $dest -Parent
    if (-not (Test-Path $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
    Copy-Item $p $dest -Force
    Write-Host ('Backed up: ' + $c)
  }
}

# Move untracked blockers that exist on origin (so pull can write them)
$blockers = @(
  'Apply-Accounting-Orch-Panel.ps1',
  'Apply-Fix-Orch-Expenses.ps1',
  'Apply-Next3-Suite-Auth-Hardening.ps1',
  'Apply-Orchestrator-Security.ps1',
  'Sync-Orchestrator-Full.ps1',
  'server\lib\orchestrator-guard.js',
  'server\public\accounting-orch-panel.js',
  'server\public\fix-orch-expenses-fetch.js',
  'server\public\orchestrator-ui.js',
  'server\public\orchestrator.html'
)
$arc = Join-Path $Bak 'moved_untracked'
New-Item -ItemType Directory -Path $arc -Force | Out-Null
foreach ($b in $blockers) {
  $p = Join-Path $Root $b
  if (Test-Path $p) {
    $dest = Join-Path $arc $b
    $dd = Split-Path $dest -Parent
    if (-not (Test-Path $dd)) { New-Item -ItemType Directory -Path $dd -Force | Out-Null }
    Move-Item -LiteralPath $p -Destination $dest -Force
    Write-Host ('Moved untracked blocker: ' + $b)
  }
}

# orchestrator-core if untracked entire tree blocks pull
if (Test-Path (Join-Path $Root 'orchestrator-core')) {
  $oc = Join-Path $Root 'orchestrator-core'
  $tracked = git ls-files orchestrator-core 2>$null
  if (-not $tracked) {
    $destOc = Join-Path $arc 'orchestrator-core'
    if (Test-Path $destOc) { Remove-Item $destOc -Recurse -Force -ErrorAction SilentlyContinue }
    Move-Item -LiteralPath $oc -Destination $destOc -Force
    Write-Host 'Moved untracked orchestrator-core to backup (pull will restore from GitHub)'
  }
}

# Stash local modifications on tracked files
git stash push -m ('pre-pull-' + $stamp) -- .gitignore accounting.html suite.html server/server.js server/public/accounting.html server/public/suite.html 2>$null
Write-Host 'Stash attempted for tracked local edits'

git pull origin main --ff-only
Write-Host 'Pull OK'

# Always restore local config (secrets / requireAuth)
$cfgBak = Join-Path $Bak 'server\config.json'
if (Test-Path $cfgBak) {
  Copy-Item $cfgBak (Join-Path $Root 'server\config.json') -Force
  Write-Host 'Restored server/config.json from backup'
}

Write-Host ''
Write-Host 'NEXT:'
Write-Host '1) Compare server.js if needed: backup in' $Bak
Write-Host '2) git stash list   then optionally git stash pop'
Write-Host '3) node server/server.js and test /api/health'
Write-Host '4) Run CLEANUP-SAFE.ps1 -Apply for root clutter'

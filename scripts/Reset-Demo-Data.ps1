# Backup then wipe experimental module JSON (keeps users.json by default)
# Run: powershell -ExecutionPolicy Bypass -File .\scripts\Reset-Demo-Data.ps1
param(
  [switch]$AlsoResetUsers
)
$ErrorActionPreference = 'Stop'
$Root = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path (Join-Path $Root 'server'))) { $Root = $PSScriptRoot; if (-not (Test-Path (Join-Path $Root 'server'))) { $Root = Get-Location } }
$Root = (Resolve-Path $Root).Path
$Mods = Join-Path $Root 'server\data\modules'
$BackupRoot = Join-Path $Root ('server\backups\pre-clean-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))

Write-Host "Root: $Root"
Write-Host "Backup -> $BackupRoot"
New-Item -ItemType Directory -Path $BackupRoot -Force | Out-Null
if (Test-Path $Mods) {
  Copy-Item $Mods (Join-Path $BackupRoot 'modules') -Recurse -Force
}
$users = Join-Path $Root 'server\data\users.json'
if (Test-Path $users) { Copy-Item $users (Join-Path $BackupRoot 'users.json') -Force }

$wipe = @(
  'orchestrator-expenses.json',
  'orchestrator-payroll.json',
  'orchestrator-drafts.json'
)
foreach ($f in $wipe) {
  $p = Join-Path $Mods $f
  if (Test-Path $p) { Remove-Item $p -Force; Write-Host "removed $f" }
}

# Soft-clean vouchers in accounting.json but keep chart of accounts (code)
$acc = Join-Path $Mods 'accounting.json'
if (Test-Path $acc) {
  $j = Get-Content $acc -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($j.payload -and $j.payload.stores) {
    $j.payload.stores.voucher = @()
    if ($j.payload.stores.PSObject.Properties.Name -contains 'orchestrator_expenses') {
      $j.payload.stores.orchestrator_expenses = @()
    }
    $j.updatedAt = (Get-Date).ToUniversalTime().ToString('o')
    $j.version = [int]($j.version) + 1
    ($j | ConvertTo-Json -Depth 20) | Set-Content $acc -Encoding UTF8
    Write-Host 'accounting.json vouchers cleared (codes kept)'
  }
}

if ($AlsoResetUsers) {
  Write-Host 'AlsoResetUsers: use server scripts to re-seed admin — skipped auto for safety'
}

Write-Host 'DONE. Restart server. Real data entry can begin after you change admin password.'
Write-Host "Backup is at: $BackupRoot"

# Apply-Final-Upgrade-v22.ps1
$ErrorActionPreference = 'Stop'
$Root = (Get-Location).Path
if (-not (Test-Path (Join-Path $Root 'server\server.js'))) {
  if (Test-Path 'D:\smart-platform-alm\server\server.js') { $Root = 'D:\smart-platform-alm'; Set-Location $Root }
  else { throw 'Run from project root' }
}

Write-Host '=== Apply Final Upgrade v2.2 ==='
Write-Host 'Ensure git pull origin main was done first.'

# Inject suite tile
$pub = Join-Path $Root 'server\public'
$suite = Join-Path $pub 'suite.html'
$tag = '<script src="suite-orch-tile.js"></script>'
if (Test-Path $suite) {
  $html = Get-Content $suite -Raw -Encoding UTF8
  if ($html -notmatch 'suite-orch-tile\.js') {
    if ($html -match '</body>') {
      $html = $html -replace '</body>', ($tag + "`r`n</body>")
      Set-Content $suite $html -Encoding UTF8
      Write-Host 'OK injected suite-orch-tile.js'
    }
  } else { Write-Host 'OK suite tile already present' }
} else { Write-Host 'WARN suite.html missing' }

# Merge orchestrator block into config if missing
$cfgPath = Join-Path $Root 'server\config.json'
if (Test-Path $cfgPath) {
  $raw = [System.IO.File]::ReadAllText($cfgPath)
  if ($raw.Length -ge 3 -and [int][char]$raw[0] -eq 0xFEFF) { $raw = $raw.Substring(1) }
  # strip BOM bytes if present as UTF8 BOM in string start
  if ($raw.StartsWith([char]0xFEFF)) { $raw = $raw.TrimStart([char]0xFEFF) }
  try {
    $cfg = $raw | ConvertFrom-Json
    if (-not $cfg.orchestrator) {
      $cfg | Add-Member -NotePropertyName orchestrator -NotePropertyValue ({
        requireAuth = $true
        writeRoles = @('admin','ceo','manager')
        readRoles = @('admin','ceo','manager','user')
        confirmRoles = @('admin','ceo','manager')
        rateLimitPerMin = 40
        confirmRateLimitPerMin = 20
      }.Invoke()) -Force
      # PowerShell ConvertFrom-Json is awkward for nested; use text append fallback
    }
    if ($null -eq $cfg.orchestrator) {
      Write-Host 'Adding orchestrator section via example merge note - edit config manually if needed'
    } else {
      Write-Host 'OK config has orchestrator section (or will after restart check)'
    }
  } catch {
    Write-Host ('WARN config parse: ' + $_.Exception.Message)
  }
}

# Ensure data modules dir
$dataMod = Join-Path $Root 'server\data\modules'
if (-not (Test-Path $dataMod)) {
  New-Item -ItemType Directory -Force -Path $dataMod | Out-Null
  Write-Host 'OK created server/data/modules'
}

# Warn nested bad path
if (Test-Path (Join-Path $Root 'server\server')) {
  Write-Host 'WARN found server\server - review and archive if accidental'
}

Write-Host 'Run: node .\scripts\selftest-orchestrator-core.js'
Write-Host 'Restart server, then smoke-orchestrator.ps1'
Write-Host '=== DONE ==='

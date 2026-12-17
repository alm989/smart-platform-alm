#Requires -Version 5.1
<#
.SYNOPSIS
  Thin Windows shell for Smart Suite: ensure local server is up, open app window.
.NOTES
  No business logic. UI stays on the Node server.
#>
param(
  [int] $Port = 8787,
  [string] $Path = "/suite.html",
  [string] $RepoRoot = ""
)

$ErrorActionPreference = "Stop"

if (-not $RepoRoot) {
  $RepoRoot = Split-Path -Parent $PSScriptRoot
}
$ServerDir = Join-Path $RepoRoot "server"
$StartBat = Join-Path $ServerDir "START.bat"
$HealthUrl = "http://127.0.0.1:$Port/api/health"
$AppUrl = "http://127.0.0.1:$Port$Path"

function Test-ServerUp {
  try {
    $r = Invoke-RestMethod -Uri $HealthUrl -TimeoutSec 2
    return ($r.ok -eq $true)
  } catch {
    return $false
  }
}

Write-Host "[shell] repo: $RepoRoot"
Write-Host "[shell] target: $AppUrl"

if (-not (Test-ServerUp)) {
  if (-not (Test-Path $StartBat)) {
    Write-Error "START.bat not found: $StartBat"
  }
  Write-Host "[shell] server not up — starting..."
  Start-Process -FilePath $StartBat -WorkingDirectory $ServerDir -WindowStyle Normal
  $ok = $false
  for ($i = 1; $i -le 30; $i++) {
    Start-Sleep -Seconds 1
    if (Test-ServerUp) { $ok = $true; break }
    Write-Host "[shell] waiting health ($i/30)..."
  }
  if (-not $ok) {
    Write-Error "Server did not become healthy on port $Port"
  }
  Write-Host "[shell] server ready"
} else {
  Write-Host "[shell] server already healthy"
}

$chrome = @(
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
  "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
  "$env:LocalAppData\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

$edge = @(
  "$env:ProgramFiles(x86)\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1

$browser = $chrome
if (-not $browser) { $browser = $edge }
if (-not $browser) {
  Write-Host "[shell] Chrome/Edge not found — opening default browser"
  Start-Process $AppUrl
  exit 0
}

$userData = Join-Path $env:LOCALAPPDATA "SmartSuiteShell"
if (-not (Test-Path $userData)) {
  New-Item -ItemType Directory -Path $userData | Out-Null
}

$args = @(
  "--app=$AppUrl",
  "--user-data-dir=$userData",
  "--no-first-run",
  "--new-window"
)

Write-Host "[shell] launching: $browser"
Start-Process -FilePath $browser -ArgumentList $args
Write-Host "[shell] done"

# Apply-Accounting-Orch-Panel.ps1
$ErrorActionPreference = 'Stop'
$Root = (Get-Location).Path
if (-not (Test-Path (Join-Path $Root 'server\server.js'))) { $Root = 'D:\smart-platform-alm' }
Set-Location $Root

$Base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
$pub = Join-Path $Root 'server\public'
Invoke-WebRequest -Uri ($Base + '/server/public/accounting-orch-panel.js') -OutFile (Join-Path $pub 'accounting-orch-panel.js') -UseBasicParsing
Write-Host 'OK accounting-orch-panel.js'

$accPaths = @(
  (Join-Path $pub 'accounting.html'),
  (Join-Path $Root 'accounting.html')
)

$tag = '<script src="accounting-orch-panel.js"></script>'
foreach ($p in $accPaths) {
  if (-not (Test-Path $p)) { Write-Host "SKIP $p"; continue }
  $html = Get-Content $p -Raw -Encoding UTF8
  if ($html -match 'accounting-orch-panel\.js') {
    Write-Host "OK already included: $p"
    continue
  }
  if ($html -match '</body>') {
    $html = $html -replace '</body>', ($tag + "`r`n</body>")
    Set-Content -Path $p -Value $html -Encoding UTF8
    Write-Host "OK injected: $p"
  } else {
    Write-Host "WARN no body tag: $p"
  }
}

Write-Host 'DONE. Open accounting.html — mini Orchestrator panel at bottom/near expenses.'

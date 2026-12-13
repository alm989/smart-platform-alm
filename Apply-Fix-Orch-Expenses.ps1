$ErrorActionPreference = 'Stop'
$Root = (Get-Location).Path
if (-not (Test-Path (Join-Path $Root 'server\server.js'))) { $Root = 'D:\smart-platform-alm' }
Set-Location $Root
$Base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
$pub = Join-Path $Root 'server\public'
Invoke-WebRequest -Uri ($Base + '/server/public/fix-orch-expenses-fetch.js') -OutFile (Join-Path $pub 'fix-orch-expenses-fetch.js') -UseBasicParsing
Write-Host 'OK fix-orch-expenses-fetch.js'

$tag = '<script src="fix-orch-expenses-fetch.js"></script>'
foreach ($p in @((Join-Path $pub 'accounting.html'), (Join-Path $Root 'accounting.html'))) {
  if (-not (Test-Path $p)) { continue }
  $html = Get-Content $p -Raw -Encoding UTF8
  if ($html -match 'fix-orch-expenses-fetch\.js') { Write-Host "OK already: $p"; continue }
  if ($html -match '</body>') {
    $html = $html -replace '</body>', ($tag + "`r`n</body>")
    Set-Content $p $html -Encoding UTF8
    Write-Host "OK injected: $p"
  }
}
Write-Host 'DONE'

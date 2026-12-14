# bootstrap-local.ps1 — after git pull
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
Write-Host 'Agency Control Center FINAL @' $Root
New-Item -ItemType Directory -Force -Path (Join-Path $Root 'data'), (Join-Path $Root 'handoff'), (Join-Path $Root 'results') | Out-Null
py -3 -m unittest discover -s tests -v
if ($LASTEXITCODE -ne 0) { throw 'tests failed' }
Write-Host 'OK — run: py -3 control_center.py'

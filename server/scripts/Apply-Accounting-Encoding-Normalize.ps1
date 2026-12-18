# Inject encoding normalize into accounting-engine.js normalizeDb
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not (Test-Path (Join-Path $root 'server\lib\accounting-engine.js'))) { $root = 'D:\smart-platform-alm' }
$eng = Join-Path $root 'server\lib\accounting-engine.js'
$txt = Get-Content $eng -Raw -Encoding UTF8

if ($txt -notmatch "accounting-encoding") {
  $txt = $txt -replace "('use strict';)", "`$1`r`nconst acctEnc = require('./accounting-encoding');"
}

if ($txt -notmatch 'normalizeAccountingFile') {
  $txt = $txt -replace "(function normalizeDb\(raw\) \{)", "`$1`r`n  try { raw = acctEnc.normalizeAccountingFile(raw); } catch (eEnc) {}"
}

$utf8 = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($eng, $txt, $utf8)
Write-Host "Engine encoding normalize applied: $eng"

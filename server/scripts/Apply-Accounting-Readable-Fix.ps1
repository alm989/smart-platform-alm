# 1) Latin toFa in HTML source  2) inject readable-fix.js
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
& (Join-Path $here 'Apply-Accounting-LatinDigits.ps1')

$root = Split-Path (Split-Path $here -Parent) -Parent
if (-not (Test-Path (Join-Path $root 'server\public\accounting.html'))) { $root = 'D:\smart-platform-alm' }

$files = @(
  (Join-Path $root 'server\public\accounting.html'),
  (Join-Path $root 'accounting.html')
) | Where-Object { Test-Path $_ }

$tag = '<script src="accounting-readable-fix.js"></script>'
$utf8 = New-Object System.Text.UTF8Encoding $false

foreach ($f in $files) {
  $txt = [System.IO.File]::ReadAllText($f, [System.Text.Encoding]::UTF8)
  # ensure latest readable fix script tag exists once
  if ($txt -notmatch 'accounting-readable-fix\.js') {
    if ($txt -match 'accounting-engine-bridge\.js"></script>') {
      $txt = $txt -replace '(accounting-engine-bridge\.js"></script>)', ("`$1`r`n" + $tag)
    } elseif ($txt -match 'server-bridge\.js"></script>') {
      $txt = $txt -replace '(server-bridge\.js"></script>)', ("`$1`r`n" + $tag)
    }
  }
  [System.IO.File]::WriteAllText($f, $txt, $utf8)
  Write-Host "ok: $f"
}
Write-Host ''
Write-Host 'Ctrl+F5 — clock must stay stable Latin digits (no blink).'

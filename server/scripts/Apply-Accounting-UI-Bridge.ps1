# Inject accounting-engine-bridge.js into accounting.html (classic UI)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not (Test-Path (Join-Path $root 'server\public\accounting.html'))) {
  $root = 'D:\smart-platform-alm'
}
$files = @(
  (Join-Path $root 'server\public\accounting.html'),
  (Join-Path $root 'accounting.html')
) | Where-Object { Test-Path $_ }

$tag = '<script src="accounting-engine-bridge.js"></script>'
foreach ($f in $files) {
  $txt = Get-Content $f -Raw -Encoding UTF8
  if ($txt -match 'accounting-engine-bridge\.js') {
    Write-Host "skip (already): $f"
    continue
  }
  if ($txt -match 'facilities-autoload\.js"></script>') {
    $txt = $txt -replace '(facilities-autoload\.js"></script>)', ("`$1`r`n" + $tag)
  } elseif ($txt -match 'server-bridge\.js"></script>') {
    $txt = $txt -replace '(server-bridge\.js"></script>)', ("`$1`r`n" + $tag)
  } else {
    Write-Host "WARN: no anchor in $f"
    continue
  }
  Set-Content -Path $f -Value $txt -Encoding UTF8
  Write-Host "patched: $f"
}
Write-Host 'Done. Hard-refresh accounting.html (Ctrl+F5)'

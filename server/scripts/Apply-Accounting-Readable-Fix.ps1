# Inject accounting-readable-fix.js into accounting.html
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not (Test-Path (Join-Path $root 'server\public\accounting.html'))) { $root = 'D:\smart-platform-alm' }

$files = @(
  (Join-Path $root 'server\public\accounting.html'),
  (Join-Path $root 'accounting.html')
) | Where-Object { Test-Path $_ }

$tag = '<script src="accounting-readable-fix.js"></script>'
$utf8 = New-Object System.Text.UTF8Encoding $false

foreach ($f in $files) {
  $txt = [System.IO.File]::ReadAllText($f, [System.Text.Encoding]::UTF8)
  if ($txt -match 'accounting-readable-fix\.js') {
    Write-Host "already: $f"
    continue
  }
  if ($txt -match 'accounting-engine-bridge\.js"></script>') {
    $txt = $txt -replace '(accounting-engine-bridge\.js"></script>)', ("`$1`r`n" + $tag)
  } elseif ($txt -match 'accounting-encoding-ui\.js"></script>') {
    $txt = $txt -replace '(accounting-encoding-ui\.js"></script>)', ("`$1`r`n" + $tag)
  } elseif ($txt -match 'server-bridge\.js"></script>') {
    $txt = $txt -replace '(server-bridge\.js"></script>)', ("`$1`r`n" + $tag)
  } else {
    Write-Host "WARN no anchor: $f"
    continue
  }
  [System.IO.File]::WriteAllText($f, $txt, $utf8)
  Write-Host "patched: $f"
}
Write-Host 'Done. Ctrl+F5 on accounting.html — clock/numbers should be Latin digits (readable).'

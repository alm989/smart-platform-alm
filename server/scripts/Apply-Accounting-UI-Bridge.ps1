# Inject encoding-ui + engine bridge into accounting.html (UTF-8 no BOM)
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not (Test-Path (Join-Path $root 'server\public\accounting.html'))) {
  $root = 'D:\smart-platform-alm'
}
$files = @(
  (Join-Path $root 'server\public\accounting.html'),
  (Join-Path $root 'accounting.html')
) | Where-Object { Test-Path $_ }

$tags = @(
  '<script src="accounting-encoding-ui.js"></script>',
  '<script src="accounting-engine-bridge.js"></script>'
)
$utf8 = New-Object System.Text.UTF8Encoding $false

foreach ($f in $files) {
  $txt = [System.IO.File]::ReadAllText($f, [System.Text.Encoding]::UTF8)
  $changed = $false
  foreach ($tag in $tags) {
    $src = if ($tag -match 'src="([^"]+)"') { $Matches[1] } else { '' }
    if ($src -and $txt -match [regex]::Escape($src)) {
      Write-Host "skip script $src in $f"
      continue
    }
    if ($txt -match 'facilities-autoload\.js"></script>') {
      $txt = $txt -replace '(facilities-autoload\.js"></script>)', ("`$1`r`n" + $tag)
      $changed = $true
    } elseif ($txt -match 'server-bridge\.js"></script>') {
      $txt = $txt -replace '(server-bridge\.js"></script>)', ("`$1`r`n" + $tag)
      $changed = $true
    } else {
      Write-Host "WARN: no anchor for $tag in $f"
    }
  }
  if ($changed) {
    [System.IO.File]::WriteAllText($f, $txt, $utf8)
    Write-Host "patched: $f"
  }
}
Write-Host 'Done. Run Fix-Accounting-Encoding.ps1 if data keys still garbled.'
Write-Host 'Then restart server + Ctrl+F5'

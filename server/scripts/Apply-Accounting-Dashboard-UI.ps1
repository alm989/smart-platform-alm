$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not (Test-Path (Join-Path $root 'server\public\accounting.html'))) {
  $root = 'D:\smart-platform-alm'
}
$js = Join-Path $root 'server\public\accounting-dashboard-ui.js'
if (-not (Test-Path $js)) {
  Write-Host "ERROR: missing $js"
  Write-Host 'Run: git pull origin main'
  exit 1
}
$files = @(
  (Join-Path $root 'server\public\accounting.html'),
  (Join-Path $root 'accounting.html')
) | Where-Object { Test-Path $_ }
$tag = '<script src="accounting-dashboard-ui.js"></script>'
$utf8 = New-Object System.Text.UTF8Encoding $false
foreach ($f in $files) {
  $txt = [System.IO.File]::ReadAllText($f, [System.Text.Encoding]::UTF8)
  $txt = $txt -replace '\s*<script src="accounting-dashboard-ui\.js"></script>\s*', "`r`n"
  if ($txt -match '</body>') {
    $txt = $txt -replace '</body>', ($tag + "`r`n</body>")
  } else {
    $txt = $txt + "`r`n" + $tag
  }
  [System.IO.File]::WriteAllText($f, $txt, $utf8)
  Write-Host "injected: $f"
}
Write-Host 'Done. Restart server for API, then Ctrl+F5'
Write-Host 'Button: Dashboard (orange)'

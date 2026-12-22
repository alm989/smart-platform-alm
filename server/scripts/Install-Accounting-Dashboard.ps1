$ErrorActionPreference = 'Stop'
$root = 'D:\smart-platform-alm'
if (-not (Test-Path (Join-Path $root 'server'))) {
  $root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
}
Write-Host "Root: $root"
Set-Location $root

git pull origin main 2>$null | Out-Host

$need = @(
  'server\lib\accounting-dashboard.js',
  'server\lib\accounting-routes.js',
  'server\public\accounting-dashboard-ui.js'
)
foreach ($f in $need) {
  $p = Join-Path $root $f
  if (-not (Test-Path $p)) { Write-Host "MISSING: $p"; exit 1 }
  Write-Host "OK $f"
}

$files = @(
  (Join-Path $root 'server\public\accounting.html'),
  (Join-Path $root 'accounting.html')
) | Where-Object { Test-Path $_ }

$tag = '<script src="accounting-dashboard-ui.js"></script>'
$utf8 = New-Object System.Text.UTF8Encoding $false
foreach ($f in $files) {
  $txt = [IO.File]::ReadAllText($f, [Text.Encoding]::UTF8)
  $txt = $txt -replace '\s*<script src="accounting-dashboard-ui\.js"></script>\s*', "`r`n"
  if ($txt -match '</body>') {
    $txt = $txt -replace '</body>', ($tag + "`r`n</body>")
  } else {
    $txt = $txt + "`r`n" + $tag
  }
  [IO.File]::WriteAllText($f, $txt, $utf8)
  Write-Host "injected: $f"
}

Write-Host ''
Write-Host '1) Restart server: cd server ; .\START.bat'
Write-Host '2) Open accounting.html, login, Ctrl+F5'
Write-Host '3) Orange floating button bottom-left: KPI bank/cashbox'

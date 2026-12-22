$ErrorActionPreference = 'Stop'
$root = 'D:\smart-platform-alm'
if (-not (Test-Path (Join-Path $root 'server'))) {
  $root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
}
Write-Host "Root: $root"

$filesToGet = @(
  @{ remote = 'server/public/accounting-reports-ui.js'; local = 'server\public\accounting-reports-ui.js' },
  @{ remote = 'server/lib/accounting-bank-reconcile.js'; local = 'server\lib\accounting-bank-reconcile.js' },
  @{ remote = 'server/lib/accounting-routes.js'; local = 'server\lib\accounting-routes.js' }
)

foreach ($item in $filesToGet) {
  $url = "https://raw.githubusercontent.com/alm989/smart-platform-alm/main/$($item.remote)"
  $out = Join-Path $root $item.local
  $dir = Split-Path $out -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  Invoke-WebRequest -Uri $url -OutFile $out -UseBasicParsing
  Write-Host "OK $($item.local)"
}

$html = Join-Path $root 'server\public\accounting.html'
if (Test-Path $html) {
  $tag = '<script src="accounting-reports-ui.js"></script>'
  $txt = [IO.File]::ReadAllText($html, [Text.Encoding]::UTF8)
  $txt = $txt -replace '\s*<script src="accounting-reports-ui\.js"></script>\s*', "`r`n"
  if ($txt -match '</body>') {
    $txt = $txt -replace '</body>', ($tag + "`r`n</body>")
  } else {
    $txt = $txt + "`r`n" + $tag
  }
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [IO.File]::WriteAllText($html, $txt, $utf8)
  Write-Host 'injected accounting-reports-ui.js'
}

Write-Host ''
Write-Host 'Restart server, then Ctrl+Shift+R'
Write-Host 'Green button bottom-right: period reports'
Write-Host 'API: GET /api/accounting/bank-reconcile/suggest'

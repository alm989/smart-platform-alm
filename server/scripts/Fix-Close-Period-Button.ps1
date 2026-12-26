# Fix close-period button feedback + pnl v2
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not (Test-Path (Join-Path $root 'server\public'))) {
  $root = Get-Location
}
Write-Host "Root: $root"

$base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
$files = @(
  'server/lib/accounting-pnl.js',
  'server/public/accounting-close-ops-patch.js',
  'server/public/accounting-reports-ui.js'
)
foreach ($f in $files) {
  $local = Join-Path $root ($f -replace '/', '\')
  $dir = Split-Path $local -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  Invoke-WebRequest "$base/$f" -OutFile $local -UseBasicParsing
  Write-Host "OK $f"
}

$htmlPaths = @(
  (Join-Path $root 'server\public\accounting.html'),
  (Join-Path $root 'accounting.html')
)
$needle = 'accounting-close-ops-patch.js'
$tag = '<script src="accounting-close-ops-patch.js"></script>'
$repTag = '<script src="accounting-reports-ui.js"></script>'

foreach ($hp in $htmlPaths) {
  if (-not (Test-Path $hp)) { continue }
  $c = [System.IO.File]::ReadAllText($hp)
  if ($c -notmatch [regex]::Escape($needle)) {
    if ($c -match [regex]::Escape($repTag)) {
      $c = $c.Replace($repTag, "$repTag`r`n$tag")
    } elseif ($c -match '</body>') {
      $c = $c.Replace('</body>', "$tag`r`n</body>")
    } else {
      $c = $c + "`r`n$tag`r`n"
    }
    $utf8 = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText($hp, $c, $utf8)
    Write-Host "Injected patch into $hp"
  } else {
    Write-Host "Already injected: $hp"
  }
}

Write-Host "DONE. Restart server, Ctrl+Shift+R, then: گزارش دوره > عملیات دوره > بستن دوره"

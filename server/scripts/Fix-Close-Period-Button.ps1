# ASCII-only installer for close-period feedback
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
if (-not (Test-Path (Join-Path $root 'server\public'))) {
  Write-Host 'Run from project root D:\smart-platform-alm'
  exit 1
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
  Invoke-WebRequest -Uri "$base/$f" -OutFile $local -UseBasicParsing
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
  $changed = $false
  if ($c -notmatch [regex]::Escape($repTag)) {
    if ($c -match '</body>') {
      $c = $c.Replace('</body>', "$repTag`r`n</body>")
      $changed = $true
      Write-Host "Injected reports-ui into $hp"
    }
  }
  if ($c -notmatch [regex]::Escape($needle)) {
    if ($c -match [regex]::Escape($repTag)) {
      $c = $c.Replace($repTag, "$repTag`r`n$tag")
      $changed = $true
    } elseif ($c -match '</body>') {
      $c = $c.Replace('</body>', "$tag`r`n</body>")
      $changed = $true
    }
    if ($changed) { Write-Host "Injected close-ops patch into $hp" }
  } else {
    Write-Host "Already has patch: $hp"
  }
  if ($changed) {
    $utf8 = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText($hp, $c, $utf8)
  }
}

Write-Host 'DONE. Restart server. Hard refresh browser (Ctrl+Shift+R).'
Write-Host 'Then open Reports Period > Period Ops > Close Period'

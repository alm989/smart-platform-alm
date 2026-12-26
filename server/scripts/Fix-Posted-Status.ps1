# Fix posted detection + post-all UI (ASCII only)
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
if (-not (Test-Path (Join-Path $root 'server\public'))) {
  Write-Host 'Run from D:\smart-platform-alm'
  exit 1
}
$base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'
$files = @(
  'server/lib/accounting-engine.js',
  'server/lib/accounting-pnl.js',
  'server/public/accounting-post-all.js',
  'server/public/accounting-close-ops-patch.js'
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
$tag = '<script src="accounting-post-all.js"></script>'
foreach ($hp in $htmlPaths) {
  if (-not (Test-Path $hp)) { continue }
  $c = [System.IO.File]::ReadAllText($hp)
  if ($c -notmatch 'accounting-post-all\.js') {
    if ($c -match '</body>') {
      $c = $c.Replace('</body>', "$tag`r`n</body>")
    } else {
      $c = $c + "`r`n$tag"
    }
    $utf8 = New-Object System.Text.UTF8Encoding $false
    [System.IO.File]::WriteAllText($hp, $c, $utf8)
    Write-Host "Injected post-all into $hp"
  } else {
    Write-Host "Already has post-all: $hp"
  }
}
Write-Host 'DONE. Restart server. Ctrl+Shift+R'
Write-Host '1) Dashboard button: post all on server'
Write-Host '2) Then close period again'

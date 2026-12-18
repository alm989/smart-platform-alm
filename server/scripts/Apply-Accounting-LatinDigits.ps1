# Permanent fix: toFa() returns Latin digits; FA array = ASCII; stops mojibake clock/KPI/calendar
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not (Test-Path (Join-Path $root 'server\public\accounting.html'))) { $root = 'D:\smart-platform-alm' }

$files = @(
  (Join-Path $root 'server\public\accounting.html'),
  (Join-Path $root 'accounting.html')
) | Where-Object { Test-Path $_ }

$utf8 = New-Object System.Text.UTF8Encoding $false

foreach ($f in $files) {
  $txt = [System.IO.File]::ReadAllText($f, [System.Text.Encoding]::UTF8)
  $orig = $txt

  # FA array -> ASCII digits (source of corruption when file encoding breaks)
  $txt = [regex]::Replace($txt, 'var FA = \[[^\]]*\];', 'var FA = ["0","1","2","3","4","5","6","7","8","9"];')

  # function toFa(n) { return String(n).replace(...FA...) }  -> identity Latin
  $txt = [regex]::Replace(
    $txt,
    'function toFa\(n\) \{\s*return String\(n\)\.replace\(/\\d/g,\s*function \(d\) \{ return FA\[\+d\]; \}\);\s*\}',
    'function toFa(n) { return String(n == null ? "" : n); }'
  )

  # SmartCore override of toFa — neutralize if present
  $txt = [regex]::Replace(
    $txt,
    'toFa = function \(n\) \{ return SmartCore\.date\.toFa\(n\); \};',
    'toFa = function (n) { return String(n == null ? "" : n); };'
  )

  # Other toFa helpers in same file that use FA string "۰۱۲..."
  $txt = [regex]::Replace(
    $txt,
    'var FA = "[^"\r\n]*";\s*function toEn',
    'var FA = "0123456789"; function toEn'
  )
  $txt = [regex]::Replace(
    $txt,
    'function toFa\(s\) \{\s*return String\(s \|\| ""\)\.replace\(/\[0-9\]/g,\s*function \(d\) \{ return FA\[\+d\]; \}\);\s*\}',
    'function toFa(s) { return String(s == null ? "" : s); }'
  )
  $txt = [regex]::Replace(
    $txt,
    'function toFa\(s\) \{ return String\(s \|\| ""\)\.replace\(/\[0-9\]/g,\s*function \(d\) \{ return FA\[\+d\]; \}\); \}',
    'function toFa(s) { return String(s == null ? "" : s); }'
  )

  if ($txt -eq $orig) {
    Write-Host "no pattern change (may already patched): $f"
  } else {
    [System.IO.File]::WriteAllText($f, $txt, $utf8)
    Write-Host "latin digits applied: $f"
  }
}
Write-Host 'Restart not required for static HTML. Hard refresh Ctrl+F5.'

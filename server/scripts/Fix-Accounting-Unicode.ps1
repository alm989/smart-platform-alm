$ErrorActionPreference = 'Stop'
$path = 'D:\smart-platform-alm\server\public\accounting.html'
if (-not (Test-Path $path)) { throw "missing $path" }

$bytes = [IO.File]::ReadAllBytes((Resolve-Path $path))
$text = [Text.Encoding]::UTF8.GetString($bytes)

# Common broken pattern: incomplete \u escape before Persian letter
# Fix status key on 5101 seed row and any \u062 without full hex
$before = $text.Length

# Fix known broken 5101 line variants
$text = $text -replace '"\\u0648\\u0636\\u0639\\u06cc\\u062[^"a-fA-F0-9]', '"\u0648\u0636\u0639\u06cc\u062a"'
$text = $text -replace '\\u062ت', '\u062a'
$text = $text -replace '\\u06cc\\u062[^"a-fA-F0-9\\]', '\u06cc\u062a'

# Ensure 5101 row uses valid escapes only
$pattern = '(?s)(\{\s*"\\u06a9\\u062f"\s*:\s*"5101".*?\})'
$text2 = [regex]::Replace($text, $pattern, {
  param($m)
  $s = $m.Value
  $s = $s -replace '\\u062[^"0-9a-fA-F]', '\u062a'
  if ($s -notmatch '\\u0648\\u0636\\u0639\\u06cc\\u062a') {
    $s = $s -replace '"\\u0646\\u0627\\u0645"\s*:\s*"\\u062e\\u0631\\u06cc\\u062f"[^}]*}', '"\u0646\u0627\u0645": "\u062e\u0631\u06cc\u062f", "\u0648\u0636\u0639\u06cc\u062a": "\u0641\u0639\u0627\u0644" }'
  }
  return $s
})

if ($text2) { $text = $text2 }

$utf8 = New-Object System.Text.UTF8Encoding $false
[IO.File]::WriteAllText((Resolve-Path $path), $text, $utf8)
Write-Host "Fixed accounting.html (len $before -> $($text.Length))"
Write-Host 'Hard refresh browser (Ctrl+Shift+R)'

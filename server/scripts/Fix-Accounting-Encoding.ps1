# Repair UTF-8 mojibake in accounting data (Ø´Ù…Ø§Ø±Ù‡ -> شماره)
# Run: powershell -ExecutionPolicy Bypass -File .\server\scripts\Fix-Accounting-Encoding.ps1
$ErrorActionPreference = 'Stop'

$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not (Test-Path (Join-Path $root 'server\data'))) { $root = 'D:\smart-platform-alm' }

function Test-LooksMojibake([string]$s) {
  if ([string]::IsNullOrEmpty($s)) { return $false }
  # common UTF-8-as-Latin1 patterns for Persian
  return ($s -match 'Ã.|Â.|Ø.|Ù.|Û.|Ú.|Ä.|Å.') -and ($s -notmatch '^[\x00-\x7F]*$')
}

function Repair-MojibakeString([string]$s) {
  if ([string]::IsNullOrEmpty($s)) { return $s }
  if (-not (Test-LooksMojibake $s)) { return $s }
  try {
    $enc1252 = [System.Text.Encoding]::GetEncoding(1252)
    $bytes = $enc1252.GetBytes($s)
    $fixed = [System.Text.Encoding]::UTF8.GetString($bytes)
    # accept if has Arabic/Persian letters or fewer replacement chars
    if ($fixed -match '[\u0600-\u06FF]') { return $fixed }
    if ($fixed.Length -gt 0 -and ($fixed.ToCharArray() | Where-Object { $_ -eq [char]0xFFFD }).Count -eq 0) {
      if (Test-LooksMojibake $fixed) { return $s }
      return $fixed
    }
  } catch {}
  return $s
}

# Known broken key -> correct Persian key
$keyMap = @{
  'Ø´Ù…Ø§Ø±Ù‡' = 'شماره'
  'ØªØ§Ø±ÛŒØ®' = 'تاریخ'
  'Ù†ÙˆØ¹' = 'نوع'
  'ÙˆØ¶Ø¹ÛŒØª' = 'وضعیت'
  'Ø´Ø±Ø­' = 'شرح'
  'Ø¨Ø¯Ù‡Ú©Ø§Ø±' = 'بدهکار'
  'Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±' = 'بستانکار'
  'Ú©Ø¯ Ø­Ø³Ø§Ø¨' = 'کد حساب'
  'Ø±Ø¯ÛŒÙ‡â€ŒÙ‡Ø§' = 'ردیف‌ها'
  'Ø±Ø¯ÛŒÙ‡‌Ù‡Ø§' = 'ردیف‌ها'
  'Ú©Ø¯' = 'کد'
  'Ù†Ø§Ù…' = 'نام'
  'Ø¹Ù†ÙˆØ§Ù†' = 'عنوان'
  'Ø§Ø² ØªØ§Ø±ÛŒØ®' = 'از تاریخ'
  'ØªØ§ ØªØ§Ø±ÛŒØ®' = 'تا تاریخ'
  'Ø³Ø§Ù„' = 'سال'
}

function Repair-Object($obj) {
  if ($null -eq $obj) { return $obj }
  if ($obj -is [string]) { return (Repair-MojibakeString $obj) }
  if ($obj -is [System.Collections.IDictionary] -or $obj -is [hashtable] -or $obj.PSObject.Properties['Keys']) {
    # PSCustomObject / hashtable
    $isHash = $obj -is [hashtable] -or $obj -is [System.Collections.IDictionary]
    if ($isHash) {
      $new = @{}
      foreach ($k in @($obj.Keys)) {
        $nk = $k
        if ($keyMap.ContainsKey([string]$k)) { $nk = $keyMap[[string]$k] }
        else { $nk = Repair-MojibakeString ([string]$k) }
        $new[$nk] = Repair-Object $obj[$k]
      }
      return $new
    }
    # PSCustomObject: rebuild as ordered hashtable then convert
    $props = $obj.PSObject.Properties
    $ht = [ordered]@{}
    foreach ($p in $props) {
      $k = [string]$p.Name
      $nk = if ($keyMap.ContainsKey($k)) { $keyMap[$k] } else { Repair-MojibakeString $k }
      $ht[$nk] = Repair-Object $p.Value
    }
    return [pscustomobject]$ht
  }
  if ($obj -is [System.Collections.IEnumerable] -and -not ($obj -is [string])) {
    $arr = @()
    foreach ($item in $obj) { $arr += ,(Repair-Object $item) }
    return $arr
  }
  return $obj
}

$files = @(
  (Join-Path $root 'server\data\modules\accounting.json'),
  (Join-Path $root 'server\data\modules\orchestrator-expenses.json'),
  (Join-Path $root 'server\data\effects.json')
) | Where-Object { Test-Path $_ }

if (-not $files.Count) {
  Write-Host 'No data files found under server\data'
  exit 1
}

foreach ($f in $files) {
  Write-Host "Repairing: $f"
  $bak = "$f.bak-encoding-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
  Copy-Item $f $bak -Force
  $raw = Get-Content $f -Raw -Encoding UTF8
  $obj = $raw | ConvertFrom-Json
  $fixed = Repair-Object $obj
  # ConvertTo-Json depth
  $json = $fixed | ConvertTo-Json -Depth 30
  # PowerShell 5 may escape unicode; force UTF8 no BOM write via .NET
  $utf8NoBom = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($f, $json, $utf8NoBom)
  Write-Host "  backup: $bak"
  Write-Host "  done"
}

Write-Host ''
Write-Host 'Restart server, then hard-refresh accounting.html (Ctrl+F5)'
Write-Host 'If still bad, open accounting.json and confirm keys are شماره تاریخ شرح ...'

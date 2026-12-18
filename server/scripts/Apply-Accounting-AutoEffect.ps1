# Wire /api/effects POST+PATCH -> accounting engine auto voucher
$ErrorActionPreference = 'Stop'
$root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
if (-not (Test-Path (Join-Path $root 'server\server.js'))) { $root = 'D:\smart-platform-alm' }
$server = Join-Path $root 'server\server.js'
$txt = Get-Content $server -Raw -Encoding UTF8

if ($txt -notmatch "accounting-routes") {
  Write-Host 'WARN: Apply-Accounting-Engine.ps1 first (routes missing)'
}

if ($txt -match 'effect-to-accounting') {
  Write-Host 'Auto-effect already applied'
  exit 0
}

# require near top after other requires - find a safe place after 'use strict' block of requires
if ($txt -notmatch "require\('./lib/effect-to-accounting'\)") {
  if ($txt -match "require\('./lib/accounting-routes'\)") {
    $txt = $txt -replace "(require\('./lib/accounting-routes'\);)", "`$1`r`nconst effectToAccounting = require('./lib/effect-to-accounting');"
  } else {
    $txt = $txt -replace "('use strict';)", "`$1`r`nconst effectToAccounting = require('./lib/effect-to-accounting');"
  }
}

$postHook = @'
    // AUTO_ACCT_EFFECT_POST
    try {
      const ar = effectToAccounting.applyEffectToAccounting(item, {
        loadJson, saveJson, modPath, appendAudit, user: s.user
      }, { post: false });
      if (ar && ar.ok && ar.voucherRef) {
        item.voucherRef = ar.voucherRef;
        const db2 = loadEffects();
        db2.items = (db2.items || []).map(function (x) {
          if (x && x.id === item.id) { x.voucherRef = ar.voucherRef; return x; }
          return x;
        });
        saveEffects(db2);
      }
    } catch (eAuto) { try { console.warn('[auto-acct]', eAuto.message); } catch (_) {} }
'@

if ($txt -notmatch 'AUTO_ACCT_EFFECT_POST') {
  $txt = $txt -replace "(saveEffects\(db\);\s*try \{ appendAudit\(\{ action: 'effect_create')", ($postHook + "`r`n    `$1")
}

$patchHook = @'
    // AUTO_ACCT_EFFECT_PATCH
    try {
      if (found && found.status === 'posted') {
        const ar = effectToAccounting.applyEffectToAccounting(found, {
          loadJson, saveJson, modPath, appendAudit, user: s.user
        }, { post: true });
        if (ar && ar.ok && ar.voucherRef) {
          found.voucherRef = ar.voucherRef;
          const db3 = loadEffects();
          db3.items = (db3.items || []).map(function (x) {
            if (x && x.id === found.id) { x.voucherRef = ar.voucherRef; return x; }
            return x;
          });
          saveEffects(db3);
        }
      }
    } catch (eAuto2) { try { console.warn('[auto-acct-patch]', eAuto2.message); } catch (_) {} }
'@

if ($txt -notmatch 'AUTO_ACCT_EFFECT_PATCH') {
  $txt = $txt -replace "(saveEffects\(db\);\s*try \{ appendAudit\(\{ action: 'effect_patch')", ($patchHook + "`r`n    `$1")
}

Set-Content -Path $server -Value $txt -Encoding UTF8
Write-Host "Applied auto-effect hooks to $server"
Write-Host 'Restart server after Apply-Accounting-Engine.ps1 if needed.'

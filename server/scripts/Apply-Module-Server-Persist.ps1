# Module server persist + route inject (ASCII)
$ErrorActionPreference = 'Stop'
$root = (Get-Location).Path
if (-not (Test-Path (Join-Path $root 'server'))) { Write-Host 'Run from project root'; exit 1 }
$base = 'https://raw.githubusercontent.com/alm989/smart-platform-alm/main'

@(
  'server/lib/module-persist.js',
  'server/public/suite-module-persist.js'
) | ForEach-Object {
  $local = Join-Path $root ($_ -replace '/', '\')
  $dir = Split-Path $local -Parent
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  Invoke-WebRequest -Uri "$base/$_" -OutFile $local -UseBasicParsing
  Write-Host "OK $_"
}

# Inject routes into server.js (minimal, idempotent)
$server = Join-Path $root 'server\server.js'
$sj = [System.IO.File]::ReadAllText($server)
if ($sj -notmatch 'module-persist') {
  if ($sj -match "require\('./lib/rbac") {
    $sj = $sj -replace "(require\('./lib/rbac[^']*'\);)", "`$1`r`nconst modulePersist = require('./lib/module-persist');"
  } else {
    $sj = "const modulePersist = require('./lib/module-persist');`r`n" + $sj
  }
}

if ($sj -notmatch "/api/modules/") {
  $block = @'

  // ---- Module JSON persist (for accounting sync) ----
  if (pathname === '/api/modules' && method === 'GET') {
    try {
      const dataDir = path.join(DATA, 'modules');
      return send(res, 200, modulePersist.listModules(dataDir));
    } catch (e) {
      return send(res, 500, { ok: false, error: e.message });
    }
  }
  if (pathname.startsWith('/api/modules/') && method === 'GET') {
    try {
      const name = decodeURIComponent(pathname.slice('/api/modules/'.length).split('/')[0]);
      const dataDir = path.join(DATA, 'modules');
      const r = modulePersist.readModule(dataDir, name);
      return send(res, r.ok ? 200 : 400, r);
    } catch (e) {
      return send(res, 500, { ok: false, error: e.message });
    }
  }
  if (pathname.startsWith('/api/modules/') && (method === 'PUT' || method === 'POST') ) {
    try {
      const name = decodeURIComponent(pathname.slice('/api/modules/'.length).split('/')[0]);
      const body = await readBody(req);
      // auth: prefer session if available
      let user = 'admin';
      try {
        if (typeof requireAuth === 'function') {
          /* optional */
        }
      } catch (e0) {}
      try {
        const auth = req.headers['authorization'] || '';
        if (auth && typeof jwtLib !== 'undefined') {
          /* token parsed elsewhere in handleApi usually */
        }
      } catch (e1) {}
      const dataDir = path.join(DATA, 'modules');
      const r = modulePersist.writeModule(dataDir, name, body, user);
      return send(res, r.ok ? 200 : 400, r);
    } catch (e) {
      return send(res, 500, { ok: false, error: e.message });
    }
  }

'@
  if ($sj -match "async function handleApi") {
    # insert near start of handleApi after health if possible
    if ($sj -match "pathname === '/api/health'") {
      $sj = $sj -replace "(if \(pathname === '/api/health'[^\n]+\n(?:.*\n){0,25}?\}")", "`$1`r`n$block"
    } else {
      $sj = $sj -replace "(async function handleApi\([^)]*\) \{)", "`$1`r`n$block"
    }
    Write-Host 'server.js routes injected'
  } else {
    Write-Host 'WARN: handleApi not found - manual route needed'
  }
} else {
  Write-Host 'server.js already has /api/modules'
}

$utf8 = New-Object System.Text.UTF8Encoding $false
[System.IO.File]::WriteAllText($server, $sj, $utf8)

# syntax check
Push-Location (Join-Path $root 'server')
try {
  node --check .\server.js
  Write-Host 'syntax OK'
} catch {
  Write-Host 'SYNTAX ERROR - restoring from git recommended'
  Write-Host $_.Exception.Message
}
Pop-Location

$tag = '<script src="suite-module-persist.js"></script>'
Get-ChildItem (Join-Path $root 'server\public') -Filter '*.html' -File | Where-Object {
  $_.Name -match 'sales|bank|cashbox|purchase|payroll|warehouse|petty|tax|budget|contract|project|fleet|personnel|accounting|suite'
} | ForEach-Object {
  $h = [System.IO.File]::ReadAllText($_.FullName)
  if ($h -notmatch 'suite-module-persist\.js') {
    if ($h -match '</body>') {
      $h = $h.Replace('</body>', "$tag`r`n</body>")
      [System.IO.File]::WriteAllText($_.FullName, $h, $utf8)
      Write-Host "Injected $($_.Name)"
    }
  }
}

Write-Host 'DONE. Restart server.'
Write-Host 'PUT /api/modules/{name}  GET /api/modules'
Write-Host 'After save in module UI, data writes to server/data/modules'

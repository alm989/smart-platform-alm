#!/usr/bin/env node
/**
 * Inject /api/orchestrator/* into server.js (idempotent, safe newlines).
 * Run: node server/scripts/apply-orchestrator-routes.js
 */
'use strict';

const fs = require('fs');
const path = require('path');

const serverPath = path.join(__dirname, '..', 'server.js');
let t = fs.readFileSync(serverPath, 'utf8');

// Remove previous broken inject if present (between marker comments)
if (t.includes('// ---------- Orchestrator API (injected) ----------')) {
  t = t.replace(
    /\s*\/\/ ---------- Orchestrator API \(injected\) ----------[\s\S]*?return send\(res, 404, \{ ok: false, error: 'orchestrator path not found' \}\);\s*\}\s*/,
    '\n'
  );
  console.log('[orch] removed previous inject block');
}

// Fix common broken split line from bad inject
t = t.replace(
  /\.split\(\/\s*[\r\n]+\s*\^?\s*\/?\s*\)/g,
  ".split(/\\n/)"
);
t = t.replace(
  /\.trim\(\)\.split\(\/[\s\S]*?\)\.filter\(Boolean\)/g,
  '.trim().split(/\\n/).filter(Boolean)'
);

if (t.includes("/api/orchestrator/request") && t.includes('orchestrator-core')) {
  // still may need clean re-inject if syntax broken
  try {
    require('vm').runInNewContext(t.slice(0, 200)); // not full parse
  } catch (_) {}
}

const requireBlock =
  "\n" +
  "const { createSmartPlatformOrchestrator } = require('../orchestrator-core');\n" +
  "let orch;\n" +
  "try {\n" +
  "  orch = createSmartPlatformOrchestrator({\n" +
  "    userId: 'admin',\n" +
  "    logDir: path.join(ROOT, 'logs', 'audit')\n" +
  "  });\n" +
  "  console.log('[orch] orchestrator-core ready');\n" +
  "} catch (e) {\n" +
  "  console.warn('[orch] init failed:', e.message);\n" +
  "  orch = null;\n" +
  "}\n";

if (!t.includes('createSmartPlatformOrchestrator')) {
  if (!t.includes('const ROOT = __dirname;')) {
    console.error('[orch] ROOT marker missing');
    process.exit(1);
  }
  t = t.replace('const ROOT = __dirname;', 'const ROOT = __dirname;' + requireBlock);
}

const routesBlock =
  "\n" +
  "  // ---------- Orchestrator API (injected) ----------\n" +
  "  if (pathname.indexOf('/api/orchestrator') === 0) {\n" +
  "    if (!orch) {\n" +
  "      return send(res, 503, { ok: false, error: 'orchestrator not loaded' });\n" +
  "    }\n" +
  "    const sess = tokenGet(req);\n" +
  "    const orchCfg = (cfg && cfg.orchestrator) || {};\n" +
  "    const requireAuth = orchCfg.requireAuth === true;\n" +
  "    if (requireAuth && !sess) {\n" +
  "      return send(res, 401, { ok: false, error: 'ورود لازم است (JWT)' });\n" +
  "    }\n" +
  "    const uid = (sess && sess.user) || 'admin';\n" +
  "\n" +
  "    if (pathname === '/api/orchestrator/request' && method === 'POST') {\n" +
  "      try {\n" +
  "        const body = await readBody(req);\n" +
  "        const result = await orch.handleUserRequest(body.text || '', body.userId || uid);\n" +
  "        return send(res, 200, result);\n" +
  "      } catch (e) {\n" +
  "        return send(res, 500, { ok: false, error: e.message });\n" +
  "      }\n" +
  "    }\n" +
  "    if (pathname === '/api/orchestrator/confirm' && method === 'POST') {\n" +
  "      try {\n" +
  "        const body = await readBody(req);\n" +
  "        const result = await orch.confirm(body.token, body.approved !== false, body.userId || uid);\n" +
  "        return send(res, 200, result);\n" +
  "      } catch (e) {\n" +
  "        return send(res, 500, { ok: false, error: e.message });\n" +
  "      }\n" +
  "    }\n" +
  "    if (pathname === '/api/orchestrator/status' && method === 'GET') {\n" +
  "      return send(res, 200, orch.getStatus());\n" +
  "    }\n" +
  "    if (pathname === '/api/orchestrator/expenses' && method === 'GET') {\n" +
  "      try {\n" +
  "        const filePath = path.join(DATA, 'modules', 'orchestrator-expenses.json');\n" +
  "        if (!fs.existsSync(filePath)) return send(res, 200, { ok: true, items: [], total: 0 });\n" +
  "        const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));\n" +
  "        return send(res, 200, { ok: true, items: data.items || [], total: (data.items || []).length, updatedAt: data.updatedAt || null });\n" +
  "      } catch (e) {\n" +
  "        return send(res, 500, { ok: false, error: e.message });\n" +
  "      }\n" +
  "    }\n" +
  "    if (pathname === '/api/orchestrator/audit' && method === 'GET') {\n" +
  "      try {\n" +
  "        const auditDir = path.join(ROOT, 'logs', 'audit');\n" +
  "        if (!fs.existsSync(auditDir)) return send(res, 200, { ok: true, entries: [], total: 0 });\n" +
  "        const files = fs.readdirSync(auditDir).filter(function (f) { return f.endsWith('.jsonl'); }).sort().reverse();\n" +
  "        if (!files.length) return send(res, 200, { ok: true, entries: [], total: 0 });\n" +
  "        const latest = path.join(auditDir, files[0]);\n" +
  "        const lines = fs.readFileSync(latest, 'utf8').trim().split('\\n').filter(Boolean);\n" +
  "        const entries = lines.slice(-100).reverse().map(function (line) {\n" +
  "          try { return JSON.parse(line); } catch (e2) { return { raw: line }; }\n" +
  "        });\n" +
  "        return send(res, 200, { ok: true, file: files[0], total: entries.length, entries: entries });\n" +
  "      } catch (e) {\n" +
  "        return send(res, 500, { ok: false, error: e.message });\n" +
  "      }\n" +
  "    }\n" +
  "    if (pathname === '/api/orchestrator/dashboard' && method === 'GET') {\n" +
  "      try {\n" +
  "        const st = orch.getStatus();\n" +
  "        return send(res, 200, {\n" +
  "          ok: true,\n" +
  "          agents: st.agents || [],\n" +
  "          pendingConfirmations: st.pendingConfirmations || 0,\n" +
  "          endpoints: [\n" +
  "            'POST /api/orchestrator/request',\n" +
  "            'POST /api/orchestrator/confirm',\n" +
  "            'GET  /api/orchestrator/status',\n" +
  "            'GET  /api/orchestrator/expenses',\n" +
  "            'GET  /api/orchestrator/audit',\n" +
  "            'GET  /api/orchestrator/dashboard'\n" +
  "          ]\n" +
  "        });\n" +
  "      } catch (e) {\n" +
  "        return send(res, 500, { ok: false, error: e.message });\n" +
  "      }\n" +
  "    }\n" +
  "    return send(res, 404, { ok: false, error: 'orchestrator path not found' });\n" +
  "  }\n" +
  "\n";

// Prefer restore from git if file still has syntax issues — user may run checkout
const marker = "return send(res, 404, { ok: false, error: 'api not found' });";
if (!t.includes(marker)) {
  console.error('[orch] 404 marker not found — run: git checkout -- server/server.js');
  process.exit(1);
}

if (!t.includes('// ---------- Orchestrator API (injected) ----------')) {
  t = t.replace(marker, routesBlock + '  ' + marker);
}

fs.writeFileSync(serverPath, t, 'utf8');

// syntax check
try {
  require('child_process').execFileSync(process.execPath, ['--check', serverPath], {
    stdio: ['ignore', 'pipe', 'pipe']
  });
  console.log('[orch] server.js syntax OK');
} catch (e) {
  console.error('[orch] syntax still broken. Restore and re-run:');
  console.error('  git checkout -- server/server.js');
  console.error('  node server/scripts/apply-orchestrator-routes.js');
  if (e.stderr) console.error(String(e.stderr));
  process.exit(1);
}

console.log('[orch] done — restart START.bat');

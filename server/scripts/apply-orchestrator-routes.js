#!/usr/bin/env node
/** Safe inject orchestrator routes incl. pending confirmations */
'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const serverPath = path.join(__dirname, '..', 'server.js');
let t = fs.readFileSync(serverPath, 'utf8');

if (t.includes('// ---------- Orchestrator API (injected) ----------')) {
  t = t.replace(
    /\s*\/\/ ---------- Orchestrator API \(injected\) ----------[\s\S]*?return send\(res, 404, \{ ok: false, error: 'orchestrator path not found' \}\);\s*\}\s*/,
    '\n'
  );
  console.log('[orch] removed previous inject block');
}

t = t.replace(
  /fs\.readFileSync\(latest, 'utf8'\)\.trim\(\)\.split\([\s\S]*?\)\.filter\(Boolean\)/g,
  "fs.readFileSync(latest, 'utf8').trim().split(String.fromCharCode(10)).filter(Boolean)"
);

const requireBlock = [
  '',
  "const { createSmartPlatformOrchestrator } = require('../orchestrator-core');",
  'let orch;',
  'const _orchRate = new Map();',
  'function _orchRateOk(key, limit) {',
  '  const now = Date.now();',
  '  let item = _orchRate.get(key);',
  '  if (!item || now > item.until) item = { count: 0, until: now + 60000 };',
  '  item.count += 1;',
  '  _orchRate.set(key, item);',
  '  return item.count <= (limit || 60);',
  '}',
  'try {',
  '  orch = createSmartPlatformOrchestrator({',
  "    userId: 'admin',",
  "    logDir: path.join(ROOT, 'logs', 'audit')",
  '  });',
  "  console.log('[orch] orchestrator-core ready');",
  '} catch (e) {',
  "  console.warn('[orch] init failed:', e.message);",
  '  orch = null;',
  '}',
  ''
].join('\n');

if (!t.includes('createSmartPlatformOrchestrator')) {
  if (!t.includes('const ROOT = __dirname;')) {
    console.error('[orch] ROOT marker missing');
    process.exit(1);
  }
  t = t.replace('const ROOT = __dirname;', 'const ROOT = __dirname;' + requireBlock);
} else if (!t.includes('_orchRateOk')) {
  if (t.includes("console.log('[orch] orchestrator-core ready')")) {
    t = t.replace(
      "console.log('[orch] orchestrator-core ready');",
      "console.log('[orch] orchestrator-core ready');\n" +
        'const _orchRate = new Map();\n' +
        'function _orchRateOk(key, limit) { const now = Date.now(); let item = _orchRate.get(key); if (!item || now > item.until) item = { count: 0, until: now + 60000 }; item.count += 1; _orchRate.set(key, item); return item.count <= (limit || 60); }'
    );
  }
}

const routesBlock = [
  '',
  '  // ---------- Orchestrator API (injected) ----------',
  "  if (pathname.indexOf('/api/orchestrator') === 0) {",
  '    if (!orch) {',
  "      return send(res, 503, { ok: false, error: 'orchestrator not loaded' });",
  '    }',
  '    const sess = tokenGet(req);',
  '    const orchCfg = (cfg && cfg.orchestrator) || {};',
  '    const requireAuth = orchCfg.requireAuth !== false;',
  '    if (requireAuth && !sess) {',
  "      return send(res, 401, { ok: false, error: 'ورود لازم است (JWT)' });",
  '    }',
  "    const uid = (sess && sess.user) || 'admin';",
  "    const ip = (req.socket && req.socket.remoteAddress) || 'unknown';",
  '    const rateLimit = Number(orchCfg.rateLimitPerMin) || 60;',
  '    if (typeof _orchRateOk === "function" && !_orchRateOk(ip + ":orch", rateLimit)) {',
  "      return send(res, 429, { ok: false, error: 'تعداد درخواست زیاد — یک دقیقه صبر کنید' });",
  '    }',
  '',
  "    if (pathname === '/api/orchestrator/request' && method === 'POST') {",
  '      try {',
  '        const body = await readBody(req);',
  "        const text = String(body.text || '').trim();",
  '        if (text.length > 4000) {',
  "          return send(res, 400, { ok: false, error: 'متن درخواست بیش از حد طولانی است' });",
  '        }',
  '        const result = await orch.handleUserRequest(text, body.userId || uid);',
  '        return send(res, 200, result);',
  '      } catch (e) {',
  '        return send(res, 500, { ok: false, error: e.message });',
  '      }',
  '    }',
  "    if (pathname === '/api/orchestrator/confirm' && method === 'POST') {",
  '      try {',
  '        const body = await readBody(req);',
  '        if (!body.token) {',
  "          return send(res, 400, { ok: false, error: 'token لازم است', reason: 'invalid_token' });",
  '        }',
  '        const result = await orch.confirm(body.token, body.approved !== false, body.userId || uid);',
  '        return send(res, 200, result);',
  '      } catch (e) {',
  '        return send(res, 500, { ok: false, error: e.message });',
  '      }',
  '    }',
  "    if (pathname === '/api/orchestrator/pending' && method === 'GET') {",
  '      try {',
  '        if (typeof orch.listPendingConfirmations === "function") {',
  '          return send(res, 200, orch.listPendingConfirmations());',
  '        }',
  '        return send(res, 200, { ok: true, total: 0, items: [] });',
  '      } catch (e) {',
  '        return send(res, 500, { ok: false, error: e.message });',
  '      }',
  '    }',
  "    if (pathname === '/api/orchestrator/status' && method === 'GET') {",
  '      return send(res, 200, orch.getStatus());',
  '    }',
  "    if (pathname === '/api/orchestrator/expenses' && method === 'GET') {",
  '      try {',
  "        const filePath = path.join(DATA, 'modules', 'orchestrator-expenses.json');",
  '        if (!fs.existsSync(filePath)) return send(res, 200, { ok: true, items: [], total: 0 });',
  "        const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));",
  '        return send(res, 200, { ok: true, items: data.items || [], total: (data.items || []).length, updatedAt: data.updatedAt || null });',
  '      } catch (e) {',
  '        return send(res, 500, { ok: false, error: e.message });',
  '      }',
  '    }',
  "    if (pathname === '/api/orchestrator/audit' && method === 'GET') {",
  '      try {',
  "        const auditDir = path.join(ROOT, 'logs', 'audit');",
  '        if (!fs.existsSync(auditDir)) return send(res, 200, { ok: true, entries: [], total: 0 });',
  "        const files = fs.readdirSync(auditDir).filter(function (f) { return f.endsWith('.jsonl'); }).sort().reverse();",
  '        if (!files.length) return send(res, 200, { ok: true, entries: [], total: 0 });',
  '        const latest = path.join(auditDir, files[0]);',
  "        const lines = fs.readFileSync(latest, 'utf8').trim().split(String.fromCharCode(10)).filter(Boolean);",
  '        const entries = lines.slice(-100).reverse().map(function (line) {',
  '          try { return JSON.parse(line); } catch (e2) { return { raw: line }; }',
  '        });',
  '        return send(res, 200, { ok: true, file: files[0], total: entries.length, entries: entries });',
  '      } catch (e) {',
  '        return send(res, 500, { ok: false, error: e.message });',
  '      }',
  '    }',
  "    if (pathname === '/api/orchestrator/dashboard' && method === 'GET') {",
  '      try {',
  '        const st = orch.getStatus();',
  '        return send(res, 200, {',
  '          ok: true,',
  '          version: st.version,',
  '          agents: st.agents || [],',
  '          pendingConfirmations: st.pendingConfirmations || 0,',
  '          pending: st.pending || [],',
  "          endpoints: ['POST /api/orchestrator/request','POST /api/orchestrator/confirm','GET /api/orchestrator/pending','GET /api/orchestrator/status','GET /api/orchestrator/expenses','GET /api/orchestrator/audit','GET /api/orchestrator/dashboard']",
  '        });',
  '      } catch (e) {',
  '        return send(res, 500, { ok: false, error: e.message });',
  '      }',
  '    }',
  "    return send(res, 404, { ok: false, error: 'orchestrator path not found' });",
  '  }',
  ''
].join('\n');

const marker = "return send(res, 404, { ok: false, error: 'api not found' });";
if (!t.includes(marker)) {
  console.error('[orch] 404 marker not found');
  process.exit(1);
}

if (!t.includes('// ---------- Orchestrator API (injected) ----------')) {
  t = t.replace(marker, routesBlock + '\n  ' + marker);
}

fs.writeFileSync(serverPath, t, 'utf8');

try {
  execFileSync(process.execPath, ['--check', serverPath], { stdio: 'pipe' });
  console.log('[orch] server.js syntax OK');
} catch (e) {
  console.error('[orch] SYNTAX ERROR');
  if (e.stderr) process.stderr.write(e.stderr);
  process.exit(1);
}

console.log('[orch] done (confirm+pending)');

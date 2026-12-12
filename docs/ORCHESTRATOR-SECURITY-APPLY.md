# اعمال امنیت Orchestrator روی server.js

## ۱) فایل کمکی
`server/lib/orchestrator-guard.js` را از GitHub بگیرید.

## ۲) در بالای server.js (کنار requireهای دیگر)

```javascript
const { checkOrchestratorAccess } = require('./lib/orchestrator-guard');
```

و بعد از `const ROOT` / ایجاد orch:

```javascript
const { createSmartPlatformOrchestrator } = require('../orchestrator-core');
const orch = createSmartPlatformOrchestrator({
  userId: 'admin',
  logDir: path.join(ROOT, 'logs', 'audit')
});
```

## ۳) در ابتدای هر بلوک `/api/orchestrator/*` داخل `handleApi`

قبل از منطق اصلی:

```javascript
  // ---------- Orchestrator (secured) ----------
  if (pathname.indexOf('/api/orchestrator') === 0) {
    const session = tokenGet(req);
    const gate = checkOrchestratorAccess({
      session,
      pathname,
      method,
      cfg,
      ip: (req.socket && req.socket.remoteAddress) || 'unknown'
    });
    if (!gate.ok) {
      return send(res, gate.code || 401, { ok: false, error: gate.error });
    }
    // userId از سشن، نه از body جعلی
    req._orchUser = gate.userId;
  }
```

سپس در request/confirm:

```javascript
const uid = req._orchUser || (body && body.userId) || 'admin';
await orch.handleUserRequest(body.text || '', uid);
// و confirm:
await orch.confirm(body.token, body.approved !== false, uid);
```

## ۴) config.json (اختیاری)

```json
"orchestrator": {
  "requireAuth": true,
  "writeRoles": ["admin", "ceo", "manager"],
  "readRoles": ["admin", "ceo", "manager", "user"],
  "rateLimitPerMin": 60
}
```

برای تست محلی بدون لاگین موقت: `"requireAuth": false`

## ۵) تست

بدون توکن باید 401 بگیرید. با لاگین:

```powershell
$login = @{ user='admin'; pass='admin'; pin='1234' } | ConvertTo-Json
$tok = (Invoke-RestMethod http://localhost:8787/api/auth/login -Method POST -Body $login -ContentType 'application/json').token
$h = @{ Authorization = "Bearer $tok" }
Invoke-RestMethod http://localhost:8787/api/orchestrator/status -Headers $h
```

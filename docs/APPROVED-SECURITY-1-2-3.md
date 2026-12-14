# تأییدهای امنیتی کاربر (۱–۳)

تاریخ اعمال در مخزن: 2026-12-14

| # | تصمیم | پیاده‌سازی |
|---|--------|-------------|
| 1 | Grok API | ACC: `provider=xai`, `network_enabled=true` — کلید **فقط** `XAI_API_KEY` در محیط |
| 2 | JWT برای Orchestrator | `config.json` → `orchestrator.requireAuth: true` |
| 3 | فقط localhost | `host: 127.0.0.1` |

## کار شما یک‌بار

```powershell
cd D:\smart-platform-alm
git pull origin main

# اگر config محلی با ریموت تداخل داشت، بلوک orchestrator را دستی اضافه کنید

$env:XAI_API_KEY = "xai-کلید-شما"   # فقط session؛ در فایل ننویسید

powershell -ExecutionPolicy Bypass -File .\Apply-Safe-Upgrade.ps1
cd .\server
.\START.bat
```

### تست API با JWT

```powershell
$login = @{ user='admin'; pass='admin'; pin='1234' } | ConvertTo-Json
$tok = (Invoke-RestMethod http://127.0.0.1:8787/api/auth/login -Method POST -Body $login -ContentType 'application/json').token
$h = @{ Authorization = "Bearer $tok" }
Invoke-RestMethod http://127.0.0.1:8787/api/orchestrator/status -Headers $h
```

بدون توکن باید **401** بگیرید.

## توصیه فوری امنیت

- رمز و پین پیش‌فرض admin را عوض کنید (`node scripts/secure-setup.js`)
- `jwtSecret` را به مقدار تصادفی جدید تغییر دهید و دوباره لاگین کنید
- `XAI_API_KEY` را هرگز commit نکنید

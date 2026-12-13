# استقرار نهایی — سامانه + Orchestrator

## پیش‌نیاز
- Node.js 18+ (ترجیحاً 20/22/26)
- پوشه پروژه: `D:\smart-platform-alm`
- سرور: `server\server.js` روی پورت تنظیم‌شده در `config.json`

## چک‌لیست امنیتی (اجباری برای تولید)

1. **رمز ادمین** را از مقدار موقت عوض کنید (UI sysadmin یا ریست scrypt).
2. **پین دوم** (`pin2` در `data/users.json`) را عوض کنید.
3. در `server/config.json`:
   - `jwtSecret` حداقل ۳۲ کاراکتر تصادفی
   - `orchestrator.requireAuth`: **true**
   - `host`: در شبکه داخلی ترجیحاً `127.0.0.1` مگر نیاز به دسترسی LAN
4. پشتیبان روزانه فعال است (`dailyBackupHour`). مسیر `backupExtraDir` را بررسی کنید.
5. هیچ endpoint ارکستریتور بدون JWT در تولید باز نماند.

### نمونه بلوک orchestrator در config

```json
"orchestrator": {
  "requireAuth": true,
  "writeRoles": ["admin", "ceo", "manager"],
  "readRoles": ["admin", "ceo", "manager", "user"],
  "confirmRoles": ["admin", "ceo", "manager"],
  "rateLimitPerMin": 40,
  "confirmRateLimitPerMin": 20
}
```

## راه‌اندازی

```powershell
cd D:\smart-platform-alm\server
node .\server.js
```

یا `START.bat` در صورت وجود.

URLها:
- سامانه: `http://127.0.0.1:8787/suite.html`
- Orchestrator UI: `http://127.0.0.1:8787/orchestrator.html`
- حسابداری: `http://127.0.0.1:8787/accounting.html`
- سلامت: `http://127.0.0.1:8787/api/health`

## تست دود (Smoke)

```powershell
# 1) بدون توکن باید 401
try { Invoke-RestMethod http://127.0.0.1:8787/api/orchestrator/status } catch { $_.ErrorDetails.Message }

# 2) لاگین
$login = @{ user='admin'; pass='YOUR_PASS'; pin='YOUR_PIN' } | ConvertTo-Json
$r = Invoke-RestMethod http://127.0.0.1:8787/api/auth/login -Method POST -Body $login -ContentType 'application/json'
$h = @{ Authorization = "Bearer $($r.token)" }

# 3) وضعیت
(Invoke-RestMethod http://127.0.0.1:8787/api/orchestrator/status -Headers $h).agents.Count

# 4) درخواست گزارش (بدون confirm)
$body = @{ text = 'گزارش مالی ماه جاری را بده' } | ConvertTo-Json -Compress
Invoke-RestMethod http://127.0.0.1:8787/api/orchestrator/request -Method POST -Headers $h -Body $body -ContentType 'application/json; charset=utf-8'
```

## ساختار Orchestrator

- کد: `orchestrator-core/`
- API در `server/server.js` + `server/lib/orchestrator-guard.js`
- داده هزینه: `server/data/modules/orchestrator-expenses.json`
- ممیزی: `server/logs/audit/*.jsonl`

## محدودیت‌های آگاهانه نسخه جاری
- OCR تصویر کامل نیست (استخراج متنی سند)
- بدون ارسال خودکار ایمیل/تلگرام
- اجرای حقوق = ثبت/پیش‌نمایش محلی نه واریز بانکی واقعی

## بعد از استقرار
- بکاپ را یک‌بار دستی تست کنید: `POST /api/backup` با توکن ادمین
- لاگ audit را از UI Orchestrator یا API ببینید

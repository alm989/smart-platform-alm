# ساختار رسمی پروژه (Canonical Layout)

هدف: یک منبع حقیقت، بدون HTML تکراری در ریشه، بدون اسکریپت یک‌بارمصرف در ریشه.

## منبع حقیقت اجرا

| مسیر | نقش |
|------|-----|
| `server/server.js` | سرور HTTP + JWT + API |
| `server/config.json` | تنظیمات محلی (secret — در gitignore داده حساس) |
| `server/public/*` | UI سرو شده روی پورت 8787 |
| `server/data/*` | داده runtime — **هرگز حذف نشود** |
| `server/logs/*` | ممیزی |
| `orchestrator-core/*` | هسته ایجنت‌ها |
| `docs/*` | مستندات |
| `scripts/*` | اسکریپت‌های نگه‌داری |

## تکرار ممنوع

- `accounting.html` و `suite.html` در **ریشه** فقط در صورتی نگه‌داری شوند که با `server/public/` یکی نباشند و عمداً برای GitHub Pages باشند.
- برای اجرای محلی همیشه: `http://127.0.0.1:8787/...` از `server/public`.

## شلوغی مجاز به آرشیو

- `Apply-*.ps1` یک‌بارمصرف پس از اعمال
- `*.bak*`, `server.js.bak-*`
- HTML ریشهٔ **کاملاً یکسان** با `server/public`

## پاک‌سازی امن

```powershell
cd D:\smart-platform-alm
# اول فقط گزارش:
powershell -ExecutionPolicy Bypass -File .\scripts\CLEANUP-SAFE.ps1
# بعد از بررسی:
powershell -ExecutionPolicy Bypass -File .\scripts\CLEANUP-SAFE.ps1 -Apply
```

فایل‌ها حذف سخت نمی‌شوند؛ به `_archive_cleanup_<timestamp>/` منتقل می‌شوند.

## همگام‌سازی با GitHub

```powershell
cd D:\smart-platform-alm
git fetch origin
git status
# اگر تغییرات محلی مهم دارید commit کنید؛ وگرنه:
# git pull origin main
```

**هشدار:** `git reset --hard` داده داخل `server/data` را اگر untracked باشد نگه می‌دارد، ولی تغییرات tracked را نابود می‌کند. فقط با آگاهی استفاده کنید.

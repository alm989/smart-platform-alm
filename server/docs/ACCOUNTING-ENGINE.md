# موتور حسابداری v3 / Bridge v4

## نصب

```powershell
cd D:\smart-platform-alm
git pull origin main
powershell -ExecutionPolicy Bypass -File .\server\scripts\Apply-Accounting-Engine.ps1
powershell -ExecutionPolicy Bypass -File .\server\scripts\Apply-Accounting-UI-Bridge.ps1
cd .\server
.\START.bat
```

UI کلاسیک: http://127.0.0.1:8787/accounting.html  
UI موتور: http://127.0.0.1:8787/accounting-pro.html

## API (JWT)

| Method | Path | کار |
|--------|------|-----|
| GET | /api/accounting/summary | KPI |
| GET/POST | /api/accounting/accounts | حساب‌ها |
| GET/POST | /api/accounting/vouchers | اسناد |
| POST | /api/accounting/import-local | ارسال دسته‌ای اسناد محلی |
| POST | /api/accounting/import-effects | ورود اثرات ماژول‌ها |
| POST | /api/accounting/vouchers/:id/post\|unpost\|delete | وضعیت سند |
| GET | /api/accounting/trial-balance | تراز |
| GET | /api/accounting/ledger?code= | معین |
| GET | /api/accounting/journal | روزنامه |
| GET | /api/accounting/general-ledger | دفتر کل |

## Bridge نوار ابزار

- همگام از سرور
- ارسال اسناد محلی (فقط‌محلی با ردیف کامل)
- ورود اثرات ماژول (از `/api/effects` یا فایل سرور)
- قطعی‌سازی / برگشت موقت در فهرست اسناد

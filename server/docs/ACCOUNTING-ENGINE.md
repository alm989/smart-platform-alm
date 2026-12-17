# موتور حسابداری v1

## اجرا

```powershell
cd D:\smart-platform-alm
git pull origin main
powershell -ExecutionPolicy Bypass -File .\server\scripts\Apply-Accounting-Engine.ps1
cd .\server
.\START.bat
```

UI: http://127.0.0.1:8787/accounting-pro.html

## API (JWT)

| Method | Path | کار |
|--------|------|-----|
| GET | /api/accounting/summary | KPI |
| GET/POST | /api/accounting/accounts | فهرست / افزودن حساب |
| GET/POST | /api/accounting/vouchers | فهرست / ثبت سند |
| POST | /api/accounting/vouchers/:id/post | قطعی |
| POST | /api/accounting/vouchers/:id/unpost | برگشت موقت |
| POST | /api/accounting/vouchers/:id/delete | حذف منطقی |
| GET | /api/accounting/trial-balance | تراز آزمایشی |
| GET | /api/accounting/ledger?code= | دفتر معین |

داده: `server/data/modules/accounting.json` (stores.code + stores.voucher)

سازگار با اسناد ساخته‌شده توسط Orchestrator.

# ارتقای امن یک‌مرحله‌ای

```powershell
cd D:\smart-platform-alm
powershell -ExecutionPolicy Bypass -File .\Apply-Safe-Upgrade.ps1
cd .\server
.\START.bat
```

`START.bat` قبل از اجرا به‌صورت خودکار مسیرهای Orchestrator را تزریق و syntax را چک می‌کند.

## وضعیت ماژول / ایجنت (خلاصه بررسی)

| بخش | وضعیت |
|------|--------|
| UI ماژول‌های public | موجود (حسابداری، فروش، خرید، …) |
| RBAC | rbac-modules.js |
| ایجنت‌ها | accounting, invoice, tax, cashflow, report, document, approval, inventory, payroll, audit, notification, customer, purchase, legal?, bank? |
| تأیید حساس | expense, income, invoice, payroll_execute |
| ACC دانش | v3.6 catalog + playbooks |

## امنیت اعمال‌شده در این ارتقا

- Rate limit Orchestrator (پیش‌فرض ۶۰/دقیقه)
- سقف طول متن ۴۰۰۰ کاراکتر
- token اجباری برای confirm
- syntax check قبل از start
- requireAuth فقط اگر در config صریحاً true شود (آزمایش محلی آسان؛ برای تولید true کنید)

# ارتقای ایجنت‌ها — مراحل ۱ تا ۳

پس از `git pull origin main` سرور Suite را یک‌بار ری‌استارت کنید.

## ۱) حسابداری / فاکتور / مالیات
- AccountingAgent: هزینه → voucher در accounting.json + orchestrator-expenses
- InvoiceAgent v2: ثبت در `sales.json` stores.inv + راهنمای سند درآمد
- TaxComplianceAgent: VAT از جمع واقعی sales + purchase

## ۲) انبار + خرید
- InventoryAgent v2: warehouse.json واقعی + آمار سفارش خرید باز
- PurchaseAgent v2: po/prec/sup از purchase.json + تعداد SKU انبار

## ۳) حقوق
- PayrollAgent v2: پیش‌نمایش بدون اجرا
- `payroll_execute` فقط بعد از confirm اجباری DecisionEngine
- بدون واریز بانکی واقعی؛ فقط فایل orchestrator-payroll.json

## تست سریع PowerShell

```powershell
# سرور باید روی 8787 باشد و JWT در صورت نیاز
$body = @{ text = "وضعیت انبار را نشان بده" } | ConvertTo-Json -Compress
Invoke-RestMethod http://127.0.0.1:8787/api/orchestrator/request -Method POST -Body $body -ContentType "application/json; charset=utf-8"
```

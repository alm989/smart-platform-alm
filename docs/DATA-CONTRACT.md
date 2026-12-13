# قرارداد داده ماژول‌ها و Orchestrator

## مسیر canonical

`server/data/modules/` — هرگز `server/server/data`

## فایل‌های Orchestrator

| فایل | نقش |
|------|-----|
| `orchestrator-expenses.json` | هزینه‌ها/درآمدهای ثبت‌شده توسط ایجنت |
| `orchestrator-drafts.json` | پیش‌نویس اسناد برای گردش تأیید |
| `orchestrator-invoices.json` | فاکتورهای ایجنت (در صورت فعال) |

## سند حسابداری

`accounting.json` → `payload.stores.voucher[]`

فیلدهای کلیدی ردیف: `id`, `شرح`, `بدهکار`, `بستانکار`, `ردیف‌ها[]`, `وضعیت` (موقت/قطعی), `source`

## پیش‌نویس (draft)

```json
{
  "id": "draft_...",
  "module": "accounting",
  "kind": "expense_voucher",
  "amount": 1000000,
  "description": "خرید کاغذ",
  "status": "draft|posted_temp",
  "sourceId": "acc_...",
  "userId": "admin"
}
```

## قوانین امنیتی منشی

- بدون ارسال خودکار ایمیل/تلگرام
- عملیات مالی فقط با JWT + confirm
- NotificationAgent فقط «آماده‌سازی» متن اعلان

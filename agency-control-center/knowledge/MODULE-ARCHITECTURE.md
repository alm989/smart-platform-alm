# معماری ماژول‌های Smart Suite — مخزن کاری

منبع: `server/lib/rbac-modules.js`، `server/VERSIONS.json`، `orchestrator-core/src/agents/*`، `server/data/modules`.

## لایه‌ها

```
[کاربر / ACC GUI]
       │ JWT + تأیید انسانی
       ▼
[server/server.js]  ← RBAC، JWT، backup، API ماژول
       │
       ├── data/modules/*.json     داده زنده هر ماژول
       ├── public/*.html           UI ماژول
       └── orchestrator-core       ایجنت‌های تخصصی + confirmation
              │
              └── ACC (صف / handoff / پل localhost)
```

## اصل امنیتی

1. داده مالی فقط با **JWT نقش مجاز** و در صورت حساس بودن با **confirmation**.
2. ACC **هرگز** به‌صورت پیش‌فرض `network_enabled` ندارد.
3. مسیر داده canonical فقط `server/data/modules` است.
4. رمز/پین روی دیسک ACC ذخیره نمی‌شود.

## جریان‌های بین‌ماژولی اصلی

| جریان | از → به | منطق |
|--------|---------|--------|
| فروش → حسابداری | sales → accounting | فاکتور فروش → درآمد / بدهکار-بستانکار |
| خرید → انبار → حسابداری | purchase → warehouse → accounting | ورود کالا + هزینه خرید |
| صندوق/بانک → حسابداری | cashbox/bank → accounting | دریافت/پرداخت نقدی و بانکی |
| حقوق → حسابداری + بانک | payroll → accounting/bank | هزینه حقوق + پرداخت |
| مالیات ← فروش/خرید | tax ← sales/purchase | مبنا برای VAT |
| بودجه ← هزینه/درآمد | budget ← accounting | انحراف بودجه |
| مشتریان ← فروش | customers ← sales | بدهی و معوق |
| انبار ↔ خرید/فروش | warehouse | موجودی |
| ممیزی ← همه | audit | ردپای عملیات |
| ارکستراتور | orchestrator-* | لایه AI با تأیید |

## نقش RBAC (خلاصه)

| نقش | دسترسی |
|-----|--------|
| admin / ceo | همه ماژول‌های ALL |
| manager | مالی+عملیات بدون sysadmin |
| user | حدود ۱۵ ماژول روزمره |
| guest | suite, sales, customers, warehouse |

جزئیات ماژول‌به‌ماژول در `module-graph.json` و `modules-full-catalog.json`.

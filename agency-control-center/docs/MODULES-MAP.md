# نگاشت ماژول‌های Suite ↔ ایجنت‌ها

منبع داده واقعی: `server/data/modules/`
کاتالوگ ACC: `agency-control-center/modules/suite_modules.json`

| ماژول | فایل داده | ایجنت |
|--------|-----------|--------|
| حسابداری | accounting.json | accounting_agent |
| فروش | sales.json | invoice_agent |
| خرید | purchase.json | purchase_agent |
| بانک | bank.json | bank_agent |
| صندوق | cashbox.json | cashflow_agent |
| انبار | warehouse.json | inventory_agent |
| حقوق | payroll.json | payroll_agent |
| مالیات | tax.json | tax_compliance_agent |
| پرسنل | employees.json | payroll_agent |
| ممیزی | audit.json | audit_agent |
| هزینه‌های orch | orchestrator-expenses.json | accounting_agent |

ایجنت‌های بدون فایل ماژول اختصاصی: legal، approval، notification، customer (از sales).

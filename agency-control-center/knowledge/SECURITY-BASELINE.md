# خط پایه امنیتی ACC + Suite

## الزامات ACC (اجرا شده در کد)

| کنترل | وضعیت |
|--------|--------|
| network_enabled پیش‌فرض false | ✅ |
| suite_bridge.enabled پیش‌فرض false | ✅ |
| فقط allow_hosts 127.0.0.1/localhost | ✅ |
| بدون ذخیره رمز/پین | ✅ |
| JWT فقط RAM نشست | ✅ |
| سقف مجوز L1 در ACC | ✅ |
| بازیابی RUNNING → PENDING_APPROVAL | ✅ |
| بدون shell_execution | ✅ |
| timeout درخواست HTTP | ✅ (suite_bridge) |

## الزامات Suite (عملیاتی — توسط شما)

1. `config.json` → `host: 127.0.0.1`
2. تغییر admin/admin و پین پیش‌فرض با `node scripts/secure-setup.js`
3. JWT برای `/api/orchestrator/*`
4. عملیات register_expense فقط با confirm
5. data و backups در git نباشند

## ممنوع

- باز کردن پل ACC به IP عمومی
- commit کردن users.json یا jwtSecret واقعی
- اجرای Mock به‌عنوان جایگزین تأیید مالی واقعی Suite

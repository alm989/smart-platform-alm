# دسترسی شبکه داخلی (اختیاری)

پیش‌فرض امن: `host: 127.0.0.1` فقط همین PC.

## اگر واقعاً LAN لازم است

1. در `server/config.json`:
```json
"host": "0.0.0.0",
"orchestrator": { "requireAuth": true, "rateLimitPerMin": 40 }
```
2. **فایروال ویندوز**: فقط پورت 8787 را برای subnet دفتر باز کنید، نه کل اینترنت.
3. رمز admin قوی + پین غیرپیش‌فرض + `jwtSecret` تصادفی جدید.
4. هرگز بدون JWT به orchestrator اجازه ندهید (`requireAuth: true`).
5. روی روتر، Port Forward به اینترنت نکنید.

برای ACC، `allow_hosts` را فقط IP سرور داخلی اضافه کنید؛ نه `*`.

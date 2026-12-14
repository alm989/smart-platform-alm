# پل Control Center → Suite

## اصل
- CC = صف و تأیید
- Suite = اجرای مالی با JWT و confirm

## فعال‌سازی آزمایشی
در `data/settings.json`:
```json
"network_enabled": true,
"suite_bridge": {
  "enabled": true,
  "base_url": "http://127.0.0.1:8787",
  "allow_hosts": ["127.0.0.1", "localhost"],
  "require_jwt": true
}
```

سپس در CLI گزینه 7/8/9.

JWT را از لاگین Suite بگیرید؛ رمز در فایل ذخیره نشود.

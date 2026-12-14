# نسخه نامزد انتشار v2.2

بر اساس تصمیم کاربر: پایدارسازی (الف) + پل ACC (ب) + اولویت حسابداری + داده آزمایشی قابل پاک‌سازی.

## انجام‌شده در مخزن

- حسابداری: سند هزینه **و درآمد** در `accounting.json`
- ACC `suite_bridge.enabled=true` فقط `127.0.0.1` + JWT
- اسکریپت `scripts/Reset-Demo-Data.ps1` برای پاک‌سازی داده آزمایشی با بکاپ
- راهنمای LAN امن (اختیاری)

## کار شما برای «اتمام ساخت → داده واقعی»

```powershell
cd D:\smart-platform-alm
git pull origin main
# در صورت تداخل config: فقط بلوک‌های orchestrator را دستی ادغام کنید

powershell -ExecutionPolicy Bypass -File .\Apply-Safe-Upgrade.ps1
cd .\server
.\START.bat
```

تست حسابداری با JWT (بعد از لاگین):

```powershell
$body = @{ text = "یک هزینه ۱ میلیون تومانی برای خرید کاغذ ثبت کن" } | ConvertTo-Json -Compress
$res = Invoke-RestMethod http://127.0.0.1:8787/api/orchestrator/request -Method POST -Headers $h -Body $body -ContentType 'application/json; charset=utf-8'
# سپس confirm با $res.token
```

وقتی از تست راضی بودید:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\Reset-Demo-Data.ps1
```

سپس رمز admin را عوض کنید و داده واقعی وارد کنید.

## UI یکدست‌سازی

ماژول‌های HTML موجودند؛ یکدست‌سازی پیکسل‌به‌پیکسل همه صفحات فاز جدا و زمان‌بر است و عمداً در این commit شکسته نشده. اولویت عملیاتی: API + حسابداری + امنیت.

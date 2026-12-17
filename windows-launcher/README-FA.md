# لانچر نازک ویندوز — Smart Suite

## هدف

پوستهٔ ویندوز برای باز کردن همان UI وب (`http://127.0.0.1:8787`) بدون منطق کسب‌وکار داخل لانچر.

- داده و API فقط روی سرور Node (`server/`)
- تغییر ماژول‌های HTML نیازی به بیلد دوبارهٔ لانچر ندارد

## نقشه راه

| فاز | وضعیت | کار |
|-----|--------|-----|
| A | در حال استفاده | Chrome/Edge Install as app + START.bat |
| B1 (الان) | آماده | `Start-Suite-Shell.ps1` — سرور را چک/استارت می‌کند و پنجره app-mode باز می‌کند |
| B2 (بعداً) | اسکلت | پروژه WebView2 واقعی وقتی UI پایدار شد |
| جمع‌بندی اپ | بعد از طراحی ماژول‌ها | تصمیم نهایی پوسته |

## پیش‌نیاز

- Node روی PATH
- پوشه `D:\smart-platform-alm\server` (یا مسیر پروژه شما)
- Chrome یا Edge

## اجرا همین الان (B1)

```powershell
cd D:\smart-platform-alm
git pull origin main

powershell -ExecutionPolicy Bypass -File .\windows-launcher\Start-Suite-Shell.ps1
```

پارامترها (اختیاری):

```powershell
.\windows-launcher\Start-Suite-Shell.ps1 -Port 8787 -Path "/suite.html"
```

## WebView2 واقعی (B2) — هنوز لازم نیست بیلد کنید

اسکلت در `windows-launcher/webview2/` است.

نیاز:

1. [.NET 8 SDK](https://dotnet.microsoft.com/download)
2. WebView2 Runtime (معمولاً با ویندوز ۱۰/۱۱ جدید یا Edge نصب است)

```powershell
cd D:\smart-platform-alm\windows-launcher\webview2
dotnet restore
dotnet run
```

فقط وقتی چند ماژول کلیدی پایدار شدند روی این فاز وقت بگذارید.

## امنیت

- فقط `127.0.0.1` — نه IP شبکه مگر عمدی
- روشن شدن سرور هنوز با دسترسی ویندوز است؛ رمز Suite جداست
- رمز admin را با `server\scripts\secure-setup.js` عوض کنید

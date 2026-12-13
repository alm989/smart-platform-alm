# ارتقای نهایی v2.2 — ایجنت / سرور / ماژول / سامانه

تاریخ: 2026-12-13

## انجام‌شده در این بسته

### ایجنت‌ها
- تکمیل هسته گیت‌هاب: `BaseAgent`, `Orchestrator`, `ConfirmationManager`, `AuditLogger`
- `AccountingAgent`: مسیر داده امن + سند موقت حسابداری + `orchestrator-drafts`
- `ModuleData`: `assertDataRoot`, `writeModule`, `appendDraft`, snapshot مالی
- selftest آفلاین intents

### سرور
- `config.example.json` بدون secret
- `smoke-orchestrator.ps1` (login → status → report → expense)
- گارد JWT از قبل فعال (`orchestrator-guard.js`)

### سامانه / ماژول
- `suite-orch-tile.js` کاشی وضعیت در لانچر
- قرارداد داده `DATA-CONTRACT.md`
- اسکریپت اعمال `Apply-Final-Upgrade-v22.ps1`

## اعمال روی سیستم محلی

```powershell
cd D:\smart-platform-alm
git pull origin main
powershell -ExecutionPolicy Bypass -File .\scripts\Apply-Final-Upgrade-v22.ps1
node .\scripts\selftest-orchestrator-core.js
# سرور را ریستارت کنید سپس:
powershell -ExecutionPolicy Bypass -File .\scripts\smoke-orchestrator.ps1 -Pass 'YOUR_PASS' -Pin 'YOUR_PIN'
```

## خارج از محدوده آگاهانه (نسخه بعد)

- OCR تصویر واقعی
- واریز بانکی واقعی حقوق
- master-data یکپارچه مشتری/کالا در همه ماژول‌ها
- ارسال کانال پیام با تأیید چندمرحله‌ای

# Grok + خلبان خودکار محدود (امن)

## اصول غیرقابل نقض

1. **تأیید انسانی** برای ثبت مالی، اجرای حقوق، فاکتور، و هر نوشتن حساس Suite.
2. **بدون shell از راه دور** و بدون `automatic_project_writes`.
3. **کلید API فقط** در متغیر محیطی `XAI_API_KEY` — هرگز در git یا settings روی دیسک اشتراکی.
4. **شبکه پیش‌فرض خاموش** (`network_enabled: false`, `provider: mock`).
5. **Suite فقط localhost**؛ پل ACC فقط `127.0.0.1`.

این سامانه **عمداً** «بدون هیچ دخالت انسانی کل پروژه را نهایی کند» را برای عملیات مخرب/مالی انجام نمی‌دهد؛ چون آن حالت با امنیت در تضاد است.

## آنچه خودکار است

- آزمون‌های محلی (syntax سرور، بارگذاری orchestrator، گیت تأیید expense/payroll، فایل‌های دانش ACC)
- گزارش JSON در `agency-control-center/data/test-reports/`
- پیشنهاد مرحله بعدی (mock یا Grok در صورت فعال‌سازی)

## فعال‌سازی اختیاری Grok

```powershell
# فقط در session فعلی — در فایل پروژه ننویسید
$env:XAI_API_KEY = "xai-..."
```

در `agency-control-center/data/settings.json` (محلی):

```json
"provider": "xai",
"network_enabled": true
```

سپس:

```powershell
cd D:\smart-platform-alm\agency-control-center
$env:PYTHONPATH = (Get-Location).Path
python -c "from agency_core.autopilot import Autopilot; import json; from pathlib import Path; print(json.dumps(Autopilot(json.loads(Path('data/settings.json').read_text(encoding='utf-8'))).cycle(), ensure_ascii=False, indent=2))"
```

یا: `Run-Autopilot-Safe.ps1`

## اجرا بدون Grok (توصیه‌شده ابتدا)

```powershell
cd D:\smart-platform-alm
powershell -ExecutionPolicy Bypass -File .\Apply-Safe-Upgrade.ps1
cd .\agency-control-center
$env:PYTHONPATH = (Get-Location).Path
python -m agency_core.auto_test
```

## مشورت / تأیید از شما لازم است وقتی

| موضوع | چرا |
|--------|-----|
| روشن کردن `network_enabled` | ترافیک به api.x.ai |
| قرار دادن `XAI_API_KEY` | هزینه و حریم API |
| `orchestrator.requireAuth: true` در production | امنیت |
| هر ثبت هزینه/فاکتور/حقوق واقعی | ریسک مالی |

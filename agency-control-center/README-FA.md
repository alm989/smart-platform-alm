# مرکز کنترل ایجنت‌ها — نسخه نهایی FINAL 3.0

**منبع حقیقت واحد.** نسخه‌های v1.0–v2.0 قدیمی روی Drive را فقط آرشیو کنید.

## نقش این ابزار
- **مدیر کار:** صف وظیفه، تأیید انسانی، دستورکار handoff، ممیزی SQLite
- **موتور اجرا:** سامانه Suite روی `http://127.0.0.1:8787` (orchestrator)

این بسته **جایگزین** Suite نیست و به‌صورت پیش‌فرض شبکه/شل/نوشتن بیرون از پوشه خودش را خاموش نگه می‌دارد.

## نصب سریع
```powershell
cd D:\smart-platform-alm\agency-control-center
py -3 -m unittest discover -s tests -v
py -3 control_center.py
# یا:
.\Start-Control-Center.bat
```

## چرخه استاندارد
1. ثبت وظیفه
2. تأیید انسانی (برچسب بازبین)
3. ساخت دستورکار handoff (Markdown)
4. اجرای Mock آفلاین یا (اختیاری) ارسال متن به Suite با JWT
5. مشاهده نتیجه و audit

## امنیت
- `safe_mode=true` اجباری
- `provider=mock` پیش‌فرض
- پل Suite فقط با `suite_bridge.enabled=true` و فقط به localhost
- سطح پیش‌فرض سقف مجوز: L1

## اولویت‌های پوشش‌داده‌شده
- A: یک نسخه، تست، README-FA، CLI پایدار، handoff
- B: نقش‌های مالی محدود + پل اختیاری Suite
- C: رابط Provider، اسکلت آماده برای گسترش کنترل‌شده

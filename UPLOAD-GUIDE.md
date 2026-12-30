<div dir="rtl">

# 🚀 راهنمای آپلود NOVA روی GitHub و دیپلوی Railway

## روش ۱ — با خط فرمان (پیشنهادی)

```bash
# بعد از باز کردن زیپ و ورود به پوشه nova:
git init
git add -A
git commit -m "NOVA v1.0"
git branch -M main
git remote add origin https://github.com/mahyarjafary61270-beep/novavzai1.git
git push -u origin main
```

> اولین بار که push می‌کنی، GitHub ازت رمز می‌خواهد؛ از یک **Personal Access Token** استفاده کن
> (GitHub → Settings → Developer settings → Tokens → Generate new token با دسترسی repo).

## روش ۲ — آپلود دستی از مرورگر (بدون نصب git)

1. زیپ را باز کن؛ فایل‌ها را ببین: `src/`, `public/`, `engine/`, `Dockerfile`, `README.md`, …
2. در GitHub ریپوی `novavzai1` را باز کن → **Add file → Upload files**
3. محتوای پوشه‌ها را کشیدن و رها کن (پوشه‌ها را باز کن و فایل‌های داخلشان را بکش؛ ساختار پوشه حفظ شود)
4. پایین صفحه: **Commit changes**

> فایل‌های `node_modules/` و `data/` را آپلود **نکن** (در `.gitignore` هم هست).

## دیپلوی روی Railway

1. [railway.com](https://railway.com) → **New Project → Deploy from GitHub repo** → `novavzai1`
2. سرویس ساخته شد → تب **Variables** — این‌ها را (اختیاری) اضافه کن تا ویزارد از قبل پر شود:

```
NOVA_DEFAULT_HOST=5.57.37.100
NOVA_DEFAULT_PORT=11385
NOVA_DEFAULT_ADMIN_UID=<UID خودت>
NOVA_BOT_NAME=NOVA
```

3. تب **Settings → Volumes** → **Create Volume** → Mount path را `/data` بگذار
   (بدون این، تنظیمات با هر دیپلوی پاک می‌شود!)
4. تب **Settings → Networking → Generate Domain** → دامین پنل ساخته می‌شود
5. دامین را در مرورگر باز کن → ویزارد ۴ مرحله‌ای:
   - آدرس سرور TS3 + پورت + رمز سرور
   - UID ادمین + نام بات
   - ساخت رمز پنل
   - **کد فعال‌سازی**: تب Deployments → View Logs → عبارت `NOVA SETUP CODE`
6. تمام! بات به سرور جوین می‌شود 🎉

## پیدا کردن UID ادمین

ساده‌ترین راه: بعد از اینکه بات جوین شد، در TeamSpeak به بات پیام بده: `!uid`
— یا: Tools → Identities → Unique ID.

## بعد از راه‌اندازی

- همه تنظیمات از تب «تنظیمات» پنل قابل تغییر است و بات خودش دوباره وصل می‌شود.
- برای عوض کردن رمز پنل: تب «تنظیمات» → «رمز پنل» (رمز فعلی لازم است). با هر تغییر، دستگاه‌های دیگری که وارد شده بودند بیرون می‌روند.
- اگر خواستی کد فعال‌سازی را عوض کنی: در Railway متغیر `NOVA_SETUP_CODE` را بگذار.

</div>

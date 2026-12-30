<div dir="rtl">

<div align="center">

<img src="public/assets/banner.png" alt="NOVA — TeamSpeak Music Bot" width="100%">

# NOVA 🐼

**بات موزیک حرفه‌ای TeamSpeak ۳ — با پنل وب فارسی، جستجوی یوتیوب/ساندکلاد/اسپاتیفای، رادیو و پلی‌لیست**

«Your Music. Our Bot. The Perfect Match!»

[![License: MIT](https://img.shields.io/badge/License-MIT-2ee56b.svg)](LICENSE)
[![Engine](https://img.shields.io/badge/Engine-TS3AudioBot-blueviolet)](https://github.com/Splamy/TS3AudioBot)
[![Deploy on Railway](https://img.shields.io/badge/Deploy-Railway-8b5cf6)](https://railway.app)
[![Made by](https://img.shields.io/badge/Made%20by-Mahyar-2ee56b)](#سازنده)

</div>

---

## ✨ معرفی

NOVA یک بات موزیک متن‌باز برای TeamSpeak ۳ است که به سرور شما جوین می‌شود، در کانال می‌ماند و موزیک پخش می‌کند — همراه با یک **پنل وب کامل فارسی** (دارک و مینیمال) برای مدیریت همه‌چیز از مرورگر.

هستهٔ صوتی NOVA بر پایهٔ پروژهٔ متن‌باز [TS3AudioBot](https://github.com/Splamy/TS3AudioBot) ساخته شده و پنل NOVA با یک پلاگین اختصاصی (`NovaRelay`) کل هوش بات، دستورهای فارسی چت، صف پخش، رادیو و جستجو را کنترل می‌کند.

## 🎧 امکانات

- 🎵 پخش هر لینک: یوتیوب، ساندکلاد، رادیو و هر استریم صوتی
- 🛰 اسپاتیفای: مشخصات آهنگ/پلی‌لیست را می‌گیرد و معادل قابل‌پخش را پیدا و پخش می‌کند
- 🔎 تب‌های جستجو: ساندکلاد، یوتیوب و اسپاتیفای + مرتب‌سازی (مرتبط‌ترین، جدیدترین، محبوب‌ترین)
- 📡 ۸ رادیوی پیش‌فرض + رادیوی دلخواه با نام آهنگ در حال پخش و کاور زنده
- 📋 پلی‌لیست شخصی و لایک‌ها + ایمپورت پلی‌لیست اسپاتیفای
- 🗂 صف پخش با بُر زدن و تکرار (یکی/همه)
- 💬 دستورهای چت فارسی داخل TeamSpeak
- 🌐 پنل وب فارسی: وضعیت بات، پخش‌کننده با کاور و پیشرفت، شنوندگان، آمار، لاگ و کنسول
- 🧙 ویزارد راه‌اندازی: بدون ویرایش فایل، همه‌چیز از مرورگر
- 🔐 فقط یک رمز برای ورود ادمین (قابل تغییر از تب «تنظیمات»)؛ کد فعال‌سازی یک‌بارمصرف در لاگ Railway
- 💾 تنظیمات، پلی‌لیست‌ها و لایک‌ها روی Railway Volume دائمی می‌مانند

## 💬 دستورهای چت TeamSpeak

| دستور | کار |
|---|---|
| `!play <لینک>` | پخش لینک موزیک/پلی‌لیست (یوتیوب، ساندکلاد، اسپاتیفای، رادیو) |
| `!sc <متن>` | جستجو در ساندکلاد و پخش مرتبط‌ترین نتیجه |
| `!radio` | نمایش لیست رادیوها |
| `!radio rapfa` | پخش رادیو با نام |
| `!come` | بات به کانال شما می‌آید |
| `!uid` | نمایش UID شما |
| `!song` | آهنگ در حال پخش |
| `!queue` | نمایش صف پخش |
| `!pause` `!stop` `!next` `!previous` | کنترل پخش |
| `!seek <ثانیه یا m:ss>` | جابه‌جایی در آهنگ |
| `!volume <۰..۱۰۰>` | میزان صدا |
| `!random` | بُر زدن صف |
| `!repeat` | تکرار: خاموش → همین آهنگ → کل صف |
| `!help` | لیست دستورها |
| `!disconnect` | قطع بات (**فقط ادمین**) |

> نکته: اگر به‌جای لینک، متن بنویسید بات جستجو نمی‌کند و پیشنهاد می‌دهد از `!sc` استفاده کنید.

> ⚠️ نکته درباره یوتیوب: گاهی یوتیوب جستجو/پخش از IPهای بعضی دیتاسنترها را محدود می‌کند («Sign in to confirm you're not a bot»). در این حالت رادیوها، لینک‌های مستقیم و ساندکلاد همچنان کار می‌کنند. این محدودیت از سمت یوتیوب است و ربطی به NOVA ندارد.

## 🚀 راه‌اندازی روی Railway

### ۱) دیپلوی از GitHub
1. این ریپو را Fork یا از آن استفاده کنید و در [railway.com](https://railway.com) پروژه‌ای بسازید.
2. **New Service → GitHub Repo** را انتخاب کنید؛ Railway خودش `Dockerfile` را می‌سازد.
3. یک **Volume** بسازید و روی مسیر `/data` ماونت کنید (Settings → Volumes → Mount path = `/data`) تا تنظیمات با ری‌استارت پاک نشوند.

### ۲) متغیرهای محیطی (اختیاری)
در تب Variables می‌توانید مقادیر پیش‌فرض ویزارد را بدهید (این مقادیر را داخل ریپو ننویسید):

```
NOVA_DEFAULT_HOST=آدرس-سرور-شما
NOVA_DEFAULT_PORT=9987
NOVA_DEFAULT_ADMIN_UID=UID-ادمین-شما
NOVA_SETUP_CODE=کد-دلخواه-شما
```

> اگر `NOVA_SETUP_CODE` را تعریف نکنید، NOVA خودش یک کد ۶ رقمی می‌سازد و در لاگ چاپ می‌کند.

### ۳) دامین و ویزارد
1. در Railway یک دامین بسازید (Settings → Networking → Generate Domain).
2. پنل را باز کنید؛ ویزارد ۴ مرحله‌ای را کامل کنید:
   - آدرس و پورت سرور TS3 (+ رمز سرور در صورت وجود)
   - UID ادمین + نام بات
   - ساخت رمز پنل
   - کد فعال‌سازی از لاگ Railway (تب Deployments → View Logs، دنبال `NOVA SETUP CODE` بگردید)
3. تمام! بات به سرور جوین می‌شود. همه تنظیمات بعداً از تب «تنظیمات» پنل قابل تغییر است و بات خودکار دوباره وصل می‌شود.

## 🔑 پیدا کردن UID در TeamSpeak

روش‌ها:
1. **از خود بات!** داخل چت TeamSpeak به بات پیام بدهید: `!uid` — UID خودتان را پاسخ می‌دهد.
2. **TeamSpeak Client:** منوی `Tools → Identities` → در پایین پنجره `Unique ID` را کپی کنید.
3. **کلیک راست روی خودتان در لیست کاربران** → `Copy Unique ID` (در کلاینت‌های جدید).

فرمت UID چیزی شبیه `sDlOc5vODwFdj8N5wfkMPxr7ooI=` است.

## 🖼 اسکرین‌شات‌ها

<!-- 📸 اینجا اسکرین‌شات‌های واقعی پنل قرار می‌گیرد -->

| پنل — صفحه بات | پنل — رادیو |
| :---: | :---: |
| *جای اسکرین‌شات شما* | *جای اسکرین‌شات شما* |

| پنل — جستجو | پنل — پلی‌لیست |
| :---: | :---: |
| *جای اسکرین‌شات شما* | *جای اسکرین‌شات شما* |

## 🏗 معماری

```
┌──────────────────────── Railway ────────────────────────┐
│  ┌───────────── پنل NOVA (Node.js) ─────────────┐       │
│  │  ویزارد • ورود • API • SSE • جستجو • رادیو    │       │
│  │  صف • پلی‌لیست • آمار • ذخیره در /data        │       │
│  └──────────────┬───────────────────────────────┘       │
│                 │ HTTP محلی (localhost)                  │
│  ┌──────────────▼───────────────┐                        │
│  │  هسته صوتی TS3AudioBot       │──▶ سرور TeamSpeak ۳    │
│  │  + پلاگین NovaRelay.cs       │    (Opus voice)        │
│  └──────────────────────────────┘                        │
└─────────────────────────────────────────────────────────┘
```

- **پنل NOVA** مغز بات است: چت TeamSpeak با پلاگین `NovaRelay` به پنل رله می‌شود، پنل تصمیم می‌گیرد و از API محلی هسته صوتی برای پخش استفاده می‌کند. پاسخ‌ها همه فارسی و یکدست هستند.
- **هستهٔ صوتی** از [TS3AudioBot](https://github.com/Splamy/TS3AudioBot) (OSL-3.0) استفاده می‌کند که پخش Opus، یوتیوب/ساندکلاد (با yt-dlp) و اتصال پایدار را انجام می‌دهد.
- برای مصرف کمِ رم، فقط یک سرویس اجرا می‌شود و جستجوها با باینری `yt-dlp` انجام می‌شوند.

## ⚙️ توسعهٔ محلی

```bash
npm install
npm start            # پنل روی http://localhost:3000
```

هستهٔ صوتی فقط داخل داکر موجود است؛ برای تست کامل از `Dockerfile` استفاده کنید:

```bash
docker build -t nova .
docker run -p 3000:3000 -v nova-data:/data nova
```

## 📄 مجوز و سازنده

- این پروژه با **مجوز MIT** منتشر شده است — [LICENSE](LICENSE)
- سازنده: **مهیار** (Mahyar)
- هستهٔ صوتی: [TS3AudioBot](https://github.com/Splamy/TS3AudioBot) © contributors — OSL-3.0
- موتور جستجو: [yt-dlp](https://github.com/yt-dlp/yt-dlp) — Unlicense/Public Domain

</div>

---

<div dir="ltr" align="center">

## 🇬🇧 English

**NOVA** is an open-source TeamSpeak 3 music bot with a beautiful Persian web panel.
It joins your TS3 server, stays in a channel and plays music — YouTube, SoundCloud,
Spotify (metadata matched to playable sources), radio streams and more.

### Quick start (Railway)
1. Deploy this repo on [railway.com](https://railway.com) (Dockerfile is included).
2. Attach a **Volume** mounted at `/data` (persistent settings).
3. Generate a domain, open the panel and follow the 4-step wizard
   (server address, admin UID, panel password + the setup code from Railway logs).

### Chat commands
`!play <link>` • `!sc <text>` (SoundCloud search) • `!radio [name]` • `!come` • `!uid` •
`!song` • `!queue` • `!pause` • `!stop` • `!next` • `!previous` • `!seek` • `!volume` •
`!random` • `!repeat` • `!help` • `!disconnect` (admin only)

### Architecture
The NOVA panel (Node.js) is the bot's brain: TS3 chat is relayed to the panel by the
`NovaRelay` plugin running inside the battle-tested [TS3AudioBot](https://github.com/Splamy/TS3AudioBot)
engine, and the panel drives playback through the engine's localhost API.

**License:** MIT © Mahyar — see [LICENSE](LICENSE). Audio engine: TS3AudioBot (OSL-3.0).

</div>

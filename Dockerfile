FROM node:20-bullseye-slim

# موتور صوتی TS3AudioBot (.NET Core 3.1) به libssl1.1 و libicu67 (دبیان bullseye) و
# به ffmpeg و libopus برای کدک صدا نیاز دارد.
# نکته: مخازن bullseye به archive.debian.org منتقل شده‌اند؛ آدرس‌های deb.debian.org
# دیگر بسته‌های security را برنمی‌گردانند و نصب با خطای 404 شکست می‌خورد.
# (به bookworm هم سوییچ نمی‌کنیم چون OpenSSL 3 دارد و موتور .NET Core 3.1 به libssl1.1 نیاز دارد.)
# نکتهٔ libopus: موتور صوتی کتابخانه را با نام «libopus» (dlopen → libopus.so) صدا می‌زند،
# ولی بستهٔ libopus0 فقط libopus.so.0 را نصب می‌کند؛ بدون symlink خطای
# «Couldn't find libopus» می‌دهد. برای همین بعد از نصب، libopus.so را لینک می‌کنیم.
RUN rm -f /etc/apt/sources.list.d/*.list /etc/apt/sources.list.d/*.sources \
    && printf '%s\n' \
        'deb http://archive.debian.org/debian bullseye main' \
        'deb http://archive.debian.org/debian-security bullseye-security main' \
        > /etc/apt/sources.list \
    && apt-get -o Acquire::Check-Valid-Until=false -o Acquire::Retries=3 update \
    && apt-get install -y --no-install-recommends \
        ffmpeg libopus0 libicu67 libssl1.1 ca-certificates curl \
    && ln -sf libopus.so.0 /usr/lib/x86_64-linux-gnu/libopus.so \
    && ldconfig \
    && rm -rf /var/lib/apt/lists/*

# اگر libicu در دسترس نبود موتور بدون globalization بالا بیاید
ENV DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1

ENV TS3AB_VERSION=0.12.0 \
    YTDLP_VERSION=2025.06.30

# ── TS3AudioBot (هسته صوتی، از ریلیز رسمی Splamy) ──
RUN curl -fsSL -o /tmp/ts3ab.tar.gz \
      "https://github.com/Splamy/TS3AudioBot/releases/download/${TS3AB_VERSION}/TS3AudioBot_linux_x64.tar.gz" \
    && mkdir -p /opt/ts3audiobot \
    && tar -xzf /tmp/ts3ab.tar.gz -C /opt/ts3audiobot \
    && chmod +x /opt/ts3audiobot/TS3AudioBot \
    && rm -f /tmp/ts3ab.tar.gz

# ── yt-dlp (باینری مستقل؛ برای جستجوی یوتیوب/ساندکلاد) ──
RUN curl -fsSL -o /usr/local/bin/yt-dlp \
      "https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}/yt-dlp_linux" \
    && chmod +x /usr/local/bin/yt-dlp \
    && yt-dlp --version

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev && npm cache clean --force
COPY . .

# محل دائمی داده‌ها (Railway Volume باید روی /data ماونت شود)
RUN mkdir -p /data
ENV NOVA_DATA_DIR=/data

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "src/server.js"]

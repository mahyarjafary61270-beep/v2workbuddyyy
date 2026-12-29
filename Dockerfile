FROM node:20-bullseye-slim

# موتور صوتی TS3AudioBot (.NET) به libicu و libssl1.1 (دبیان bullseye) و
# به ffmpeg و libopus برای کدک صدا نیاز دارد
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg libopus0 libicu67 ca-certificates curl \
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

// NOVA — media resolution: yt-dlp search (YouTube / SoundCloud),
// Spotify metadata (no login), radio ICY metadata, cover art.
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const https = require('https');

const YTDLP_BIN = process.env.NOVA_YTDLP_BIN || '/usr/local/bin/yt-dlp';

// ────────────────────────────────────────────────────────────────
//  yt-dlp helpers
// ────────────────────────────────────────────────────────────────
function ytDlpJson(args, timeoutMs = 30000) {
	return new Promise((resolve, reject) => {
		let out = '', err = '', done = false;
		const child = spawn(YTDLP_BIN, args, { stdio: ['ignore', 'pipe', 'pipe'] });
		const timer = setTimeout(() => {
			if (!done) { done = true; try { child.kill('SIGKILL'); } catch {} reject(new Error('yt-dlp timeout')); }
		}, timeoutMs);
		child.stdout.on('data', (d) => { out += d; });
		child.stderr.on('data', (d) => { err += d; });
		child.on('error', (e) => { if (!done) { done = true; clearTimeout(timer); reject(e); } });
		child.on('close', (code) => {
			if (done) return;
			done = true; clearTimeout(timer);
			if (out.trim() === '') return reject(new Error('yt-dlp no result ' + (err ? '(' + err.slice(-160) + ')' : '')));
			try { resolve(JSON.parse(out)); } catch (e) { reject(new Error('yt-dlp bad json')); }
		});
	});
}

function entryCover(e) {
	const th = e.thumbnails || [];
	if (!th.length) return null;
	const best = th.reduce((a, b) => ((b.width || 0) > (a.width || 0) ? b : a), th[0]);
	return best.url || null;
}

function mapEntry(e, source) {
	if (!e || !e.title) return null;
	let url = e.url || e.webpage_url || (e.id && source === 'youtube' ? 'https://www.youtube.com/watch?v=' + e.id : e.id) || '';
	if (source === 'youtube' && e.id && !/youtube\.com|youtu\.be/.test(url)) url = 'https://www.youtube.com/watch?v=' + e.id;
	return {
		id: source + ':' + (e.id || e.url || e.title),
		title: String(e.title),
		artist: e.uploader || e.channel || e.uploader_id || (source === 'soundcloud' ? 'SoundCloud' : 'YouTube'),
		url,
		source,
		cover: entryCover(e),
		duration: e.duration || null,
		views: e.view_count || null,
		likes: e.like_count || null,
		uploaded: e.upload_date || null,
	};
}

// search: mode 'youtube' | 'soundcloud'
async function search(query, mode, n = 12) {
	const prefix = mode === 'soundcloud' ? 'scsearch' : 'ytsearch';
	const q = String(query || '').replace(/[\r\n\t]+/g, ' ').trim();
	if (!q) return [];
	const data = await ytDlpJson(['-J', '--flat-playlist', '--no-warnings', prefix + n + ':' + q]);
	const entries = Array.isArray(data) ? data : (data.entries || []);
	return entries.map((e) => mapEntry(e, mode === 'soundcloud' ? 'soundcloud' : 'youtube')).filter(Boolean);
}

// ────────────────────────────────────────────────────────────────
//  Spotify (public metadata, no user login)
// ────────────────────────────────────────────────────────────────
let spToken = null, spTokenExp = 0;

async function spotifyToken() {
	if (spToken && Date.now() < spTokenExp) return spToken;
	const res = await fetch('https://open.spotify.com/get_access_token?reason=transport&productType=embed', {
		headers: { 'User-Agent': 'Mozilla/5.0' },
		signal: AbortSignal.timeout(8000),
	});
	if (!res.ok) throw new Error('spotify token ' + res.status);
	const j = await res.json();
	if (!j.accessToken) throw new Error('spotify token missing');
	spToken = j.accessToken;
	const ttl = Number(j.accessTokenExpirationTimestampMs);
	spTokenExp = ttl && ttl > Date.now() ? Math.min(ttl, Date.now() + 50 * 60 * 1000) - 30000 : Date.now() + 45 * 60 * 1000;
	return spToken;
}

function parseSpotifyLink(link) {
	let m = /open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(track|album|playlist)\/([A-Za-z0-9]+)/.exec(link || '');
	if (!m) m = /spotify:(track|album|playlist):([A-Za-z0-9]+)/.exec(link || '');
	return m ? { type: m[1], id: m[2] } : null;
}

function spApi(path) {
	return spotifyToken().then((t) =>
		fetch('https://api.spotify.com/v1' + path, {
			headers: { Authorization: 'Bearer ' + t },
			signal: AbortSignal.timeout(10000),
		}).then((r) => { if (!r.ok) throw new Error('spotify api ' + r.status); return r.json(); })
	);
}

function spImg(images) { return images && images.length ? images[0].url : null; }

async function spotifyResource(link) {
	const parsed = parseSpotifyLink(link);
	if (!parsed) return null;
	const { type, id } = parsed;
	try {
		if (type === 'track') {
			const t = await spApi('/tracks/' + id);
			return { kind: 'track', title: t.name, artist: (t.artists || []).map((a) => a.name).join(', '), cover: spImg(t.album && t.album.images), duration: t.duration_ms, items: [spItemFromTrack(t)] };
		}
		if (type === 'album') {
			const a = await spApi('/albums/' + id);
			const tracks = (a.tracks && a.tracks.items || []).map((t) => spItemFromTrack({ ...t, artists: t.artists || (a.artists || []), album: { images: a.images, name: a.name } }));
			return { kind: 'album', title: a.name, artist: (a.artists || []).map((x) => x.name).join(', '), cover: spImg(a.images), items: tracks };
		}
		// playlist — paginate up to 400 items
		const meta = await spApi('/playlists/' + id + '?fields=name,images,tracks(total)');
		const items = [];
		let offset = 0;
		while (offset < Math.min(meta.tracks ? meta.tracks.total || 0 : 0, 400)) {
			const page = await spApi('/playlists/' + id + '/tracks?limit=100&offset=' + offset);
			for (const it of (page.items || [])) {
				if (it && it.track) items.push(spItemFromTrack(it.track));
			}
			offset += 100;
		}
		return { kind: 'playlist', title: meta.name, artist: 'Spotify', cover: spImg(meta.images), items: items.filter(Boolean) };
	} catch (e) {
		// fallback: embed page (works without token, limited items)
		return spotifyEmbedFallback(type, id);
	}
}

function spItemFromTrack(t) {
	if (!t || !t.name || t.is_podcast) return null;
	return {
		id: 'spotify:' + t.id,
		title: t.name,
		artist: (t.artists || []).map((a) => a.name).join(', '),
		url: null,
		source: 'spotify',
		cover: spImg(t.album && t.album.images),
		duration: t.duration_ms || null,
	};
}

async function spotifyEmbedFallback(type, id) {
	try {
		const res = await fetch('https://open.spotify.com/embed/' + type + '/' + id, {
			headers: { 'User-Agent': 'Mozilla/5.0' },
			signal: AbortSignal.timeout(10000),
		});
		if (!res.ok) return null;
		const html = await res.text();
		const m = /<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/.exec(html);
		if (!m) return null;
		const data = JSON.parse(m[1]);
		const entity = (((data.props || {}).pageProps || {}).state || {}).data;
		if (!entity) return null;
		const e = entity.entity || entity;
		const cover = (e.coverArt && e.coverArt.sources && e.coverArt.sources[0] || {}).url || null;
		const rawList = e.trackList || [];
		const items = rawList.map((t) => {
			const tid = (t.uri || '').split(':').pop();
			return {
				id: 'spotify:' + tid,
				title: t.title,
				artist: t.subtitle || '',
				url: null,
				source: 'spotify',
				cover: (t.coverArt && t.coverArt.sources && t.coverArt.sources[0] || {}).url || cover,
				duration: t.duration && t.duration > 10000 ? t.duration : (t.duration ? t.duration * 1000 : null),
			};
		}).filter((x) => x.id && x.id.length > 10);
		return { kind: type, title: e.title || e.name, artist: e.subtitle || '', cover, items };
	} catch {
		return null;
	}
}

// ────────────────────────────────────────────────────────────────
//  Resolve a queued/spotify item to a playable URL via yt-dlp
// ────────────────────────────────────────────────────────────────
const resolveCache = new Map();

async function resolveItem(item) {
	if (item.url) return item;
	const key = item.id || (item.artist + ' - ' + item.title);
	const hit = resolveCache.get(key);
	if (hit && hit.exp > Date.now()) return hit.value;
	const q = (item.artist ? item.artist + ' ' : '') + item.title;
	const data = await ytDlpJson(['-J', '--flat-playlist', '--no-warnings', 'ytsearch1:' + q]);
	const entries = (data.entries || []);
	if (!entries.length) throw new Error('no playable result for «' + q + '»');
	const mapped = mapEntry(entries[0], 'youtube');
	mapped.artist = item.artist;
	mapped.cover = mapped.cover || item.cover || null;
	resolveCache.set(key, { value: mapped, exp: Date.now() + 6 * 3600 * 1000 });
	if (resolveCache.size > 500) resolveCache.delete(resolveCache.keys().next().value);
	return mapped;
}

// ────────────────────────────────────────────────────────────────
//  ICY radio metadata + iTunes cover art
// ────────────────────────────────────────────────────────────────
function icyMeta(url, timeoutMs = 5000) {
	return new Promise((resolve) => {
		let done = false;
		const finish = (v) => { if (!done) { done = true; resolve(v); try { req.destroy(); } catch {} } };
		const timer = setTimeout(() => finish(null), timeoutMs);
		let mod = http;
		try { if (String(url).startsWith('https')) mod = https; } catch {}
		let req;
		try {
			req = mod.get(url, {
				headers: { 'Icy-MetaData': '1', 'User-Agent': 'NOVA/1.0', Connection: 'close' },
				timeout: timeoutMs,
			}, (res) => {
				const station = res.headers['icy-name'] || null;
				const metaint = parseInt(res.headers['icy-metaint'] || '0', 10);
				if (!metaint) {
					// some stations send title in header
					const t = res.headers['icy-streamtitle'] || res.headers['ice-streamtitle'] || null;
					clearTimeout(timer);
					return finish({ station, title: t });
				}
				let buf = Buffer.alloc(0);
				let blocks = 0;
				res.on('data', (chunk) => {
					if (done) return;
					buf = Buffer.concat([buf, chunk]);
					// ICY blocks repeat every metaint bytes; an empty block (len 0) just means
					// "no metadata this round" — keep reading a few blocks before giving up.
					while (buf.length >= metaint + 1) {
						const metaLen = buf[metaint] * 16;
						if (buf.length < metaint + 1 + metaLen) break;
						const meta = buf.slice(metaint + 1, metaint + 1 + metaLen).toString('utf8');
						buf = buf.slice(metaint + 1 + metaLen);
						const m = /StreamTitle='([^']*)'/.exec(meta);
						if (m && m[1] && m[1].trim()) {
							clearTimeout(timer);
							return finish({ station, title: m[1].trim() });
						}
						if (++blocks >= 5) {
							clearTimeout(timer);
							return finish({ station, title: null });
						}
					}
				});
				res.on('end', () => { clearTimeout(timer); finish({ station, title: null }); });
				res.on('error', () => { clearTimeout(timer); finish(null); });
			});
			req.on('error', () => { clearTimeout(timer); finish(null); });
		} catch {
			clearTimeout(timer);
			finish(null);
		}
	});
}

async function itunesCover(title) {
	if (!title) return null;
	try {
		const clean = title.replace(/\[.*?\]|\(.*?\)|feat\..*|ft\..*|- .*radio.*$/i, '').trim() || title;
		const res = await fetch('https://itunes.apple.com/search?media=music&entity=song&limit=1&term=' + encodeURIComponent(clean.slice(0, 90)), {
			signal: AbortSignal.timeout(6000),
		});
		if (!res.ok) return null;
		const j = await res.json();
		if (j.results && j.results[0] && j.results[0].artworkUrl100) {
			return j.results[0].artworkUrl100.replace('100x100', '400x400');
		}
	} catch {}
	return null;
}

const radioMetaCache = new Map(); // url → {exp, data}

async function radioNowPlaying(url) {
	const hit = radioMetaCache.get(url);
	if (hit && hit.exp > Date.now()) return hit.data;
	const data = await icyMeta(url);
	radioMetaCache.set(url, { exp: Date.now() + 8000, data });
	if (radioMetaCache.size > 100) radioMetaCache.delete(radioMetaCache.keys().next().value);
	return data;
}

module.exports = {
	search, spotifyResource, parseSpotifyLink, resolveItem,
	icyMeta, itunesCover, radioNowPlaying, ytDlpJson,
};

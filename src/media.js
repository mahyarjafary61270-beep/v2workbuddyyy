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
	// NOTE: flat-playlist entries for SoundCloud expose an `api.soundcloud.com` URL in
	// `url` — only `webpage_url` is a real, resolvable track page.
	let url = e.webpage_url || e.url || (e.id && source === 'youtube' ? 'https://www.youtube.com/watch?v=' + e.id : e.id) || '';
	if (source === 'youtube' && e.id && !/youtube\.com|youtu\.be/.test(url)) url = 'https://www.youtube.com/watch?v=' + e.id;
	if (source === 'soundcloud' && /api\.soundcloud\.com/.test(url)) {
		// last resort: rebuild from uploader + id if webpage_url was missing
		url = e.uploader_url ? (e.uploader_url.replace(/\/$/, '') + '/t' + e.id) : url;
	}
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
//  The old anonymous open.spotify.com/get_access_token endpoint now answers
//  403, so embed pages are the primary source (track / album / playlist links
//  resolve without any credentials). Setting SPOTIFY_CLIENT_ID and
//  SPOTIFY_CLIENT_SECRET enables the official Web API (search + full playlists).
// ────────────────────────────────────────────────────────────────
const SP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
let spToken = null, spTokenExp = 0;

function spotifyCreds() {
	const id = process.env.SPOTIFY_CLIENT_ID;
	const secret = process.env.SPOTIFY_CLIENT_SECRET;
	return id && secret ? { id, secret } : null;
}

async function spotifyToken() {
	if (spToken && Date.now() < spTokenExp) return spToken;
	const creds = spotifyCreds();
	if (!creds) throw new Error('spotify api credentials not configured');
	const res = await fetch('https://accounts.spotify.com/api/token', {
		method: 'POST',
		headers: {
			Authorization: 'Basic ' + Buffer.from(creds.id + ':' + creds.secret).toString('base64'),
			'Content-Type': 'application/x-www-form-urlencoded',
		},
		body: 'grant_type=client_credentials',
		signal: AbortSignal.timeout(8000),
	});
	if (!res.ok) throw new Error('spotify token ' + res.status);
	const j = await res.json();
	if (!j.access_token) throw new Error('spotify token missing');
	spToken = j.access_token;
	spTokenExp = Date.now() + Math.max(60, (Number(j.expires_in) || 3600) - 60) * 1000;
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
	if (spotifyCreds()) {
		try {
			const r = await spotifyApiResource(type, id);
			if (r) return r;
		} catch {
			// fall through to the embed source
		}
	}
	return spotifyEmbedResource(type, id);
}

// Lightweight metadata for a Spotify link: one embed/API call, no track list
// persisted. Used when a playlist is added so the panel stays small and fast.
async function spotifyMeta(link) {
	const parsed = parseSpotifyLink(link);
	if (!parsed) return null;
	const { type, id } = parsed;
	if (spotifyCreds()) {
		try {
			if (type === 'track') {
				const t = await spApi('/tracks/' + id);
				return { kind: 'track', id, title: t.name, artist: (t.artists || []).map((a) => a.name).join(', '), cover: spImg(t.album && t.album.images), total: 1 };
			}
			if (type === 'album') {
				const a = await spApi('/albums/' + id);
				return { kind: 'album', id, title: a.name, artist: (a.artists || []).map((x) => x.name).join(', '), cover: spImg(a.images), total: a.total_tracks || (a.tracks && a.tracks.total) || null };
			}
			const p = await spApi('/playlists/' + id + '?fields=name,images,tracks(total),owner(display_name)');
			return { kind: 'playlist', id, title: p.name, artist: (p.owner && p.owner.display_name) || '', cover: spImg(p.images), total: p.tracks ? p.tracks.total : null };
		} catch {
			// fall through to the embed source
		}
	}
	try {
		const r = await spotifyEmbedResource(type, id);
		if (r) {
			return {
				kind: r.kind, id, title: r.title, artist: r.artist || '', cover: r.cover || null,
				total: r.total != null ? r.total : (r.items || []).length,
				totalCapped: r.totalCapped || false,
			};
		}
	} catch {
		// fall through to oEmbed
	}
	const o = await spotifyOEmbed(type, id);
	if (o && o.title) return { kind: type, id, title: o.title, artist: '', cover: o.cover || null, total: null };
	return null;
}

async function spotifyApiResource(type, id) {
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

async function spotifyEmbedEntity(type, id) {
	const res = await fetch('https://open.spotify.com/embed/' + type + '/' + id, {
		headers: { 'User-Agent': SP_UA },
		signal: AbortSignal.timeout(10000),
	});
	if (!res.ok) throw new Error('spotify embed ' + res.status);
	const html = await res.text();
	const m = /<script id="__NEXT_DATA__" type="application\/json">([^<]+)<\/script>/.exec(html);
	if (!m) throw new Error('spotify embed parse failed');
	const data = JSON.parse(m[1]);
	const state = (((data.props || {}).pageProps || {}).state || {}).data;
	if (!state) throw new Error('spotify embed empty');
	return state.entity || state;
}

// oEmbed is the only anonymous source that carries a track's artwork
// (embed track pages have no coverArt).
async function spotifyOEmbed(type, id) {
	try {
		const res = await fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent('https://open.spotify.com/' + type + '/' + id), {
			headers: { 'User-Agent': SP_UA },
			signal: AbortSignal.timeout(8000),
		});
		if (!res.ok) return null;
		const j = await res.json();
		return { title: j.title || null, cover: j.thumbnail_url || null };
	} catch {
		return null;
	}
}

function embedCover(e) {
	return (e && e.coverArt && e.coverArt.sources && e.coverArt.sources[0] && e.coverArt.sources[0].url)
		|| (e && e.cover && e.cover.url)
		|| null;
}

async function spotifyEmbedResource(type, id) {
	const e = await spotifyEmbedEntity(type, id);
	if (!e) return null;
	let cover = embedCover(e);
	if (!cover) {
		const o = await spotifyOEmbed(type, id);
		if (o && o.cover) cover = o.cover;
	}
	const toItem = (t, fallbackArtist) => {
		const tid = String((t && t.uri) || '').split(':').pop();
		if (!tid || tid === 'track') return null;
		return {
			id: 'spotify:' + tid,
			title: t.title || t.name || '',
			artist: t.subtitle || fallbackArtist || '',
			url: null,
			source: 'spotify',
			cover: embedCover(t) || cover,
			duration: t.duration || null,
		};
	};
	if (type === 'track') {
		const o = await spotifyOEmbed(type, id);
		const artist = (e.artists || []).map((a) => a.name).filter(Boolean).join(', ');
		const title = e.name || e.title || (o && o.title) || 'Spotify';
		const item = {
			id: 'spotify:' + (e.id || id),
			title,
			artist,
			url: null,
			source: 'spotify',
			cover: (o && o.cover) || cover,
			duration: e.duration || null,
		};
		return { kind: 'track', title, artist, cover: item.cover, duration: item.duration, items: [item] };
	}
	const rawList = Array.isArray(e.trackList) ? e.trackList : [];
	const items = rawList.map((t) => toItem(t, e.subtitle)).filter(Boolean);
	return {
		kind: type,
		title: e.name || e.title || '',
		artist: e.subtitle || '',
		cover,
		total: items.length,
		// embed playlists are capped at 100 tracks — signal "100+" to the UI
		totalCapped: type === 'playlist' && rawList.length >= 100,
		items,
	};
}

// ────────────────────────────────────────────────────────────────
//  Resolve a queued/search/spotify item to a DIRECT playable stream URL
//  The panel's yt-dlp does the extraction (modern yt-dlp), so the old
//  engine never has to resolve YouTube/SoundCloud pages itself.
// ────────────────────────────────────────────────────────────────
function ytDlpText(args, timeoutMs = 30000) {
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
			if (code === 0 && out.trim()) return resolve(out.trim());
			const lastLine = String(err).trim().split(/\r?\n/).filter(Boolean).pop() || ('exit ' + code);
			reject(new Error('yt-dlp: ' + lastLine.slice(-180)));
		});
	});
}

function sourceOfUrl(u) {
	const s = String(u || '');
	if (/youtube\.com|youtu\.be/i.test(s)) return 'youtube';
	if (/soundcloud\.com/i.test(s)) return 'soundcloud';
	if (/spotify\.com|spotify:/i.test(s)) return 'spotify';
	return 'url';
}

// links that ffmpeg can play directly — nothing to extract
function isDirectStreamUrl(url) {
	const s = String(url || '');
	if (/\.(mp3|aac|m4a|ogg|opus|wav|flac|m3u8|mpd)(\?|#|$)/i.test(s)) return true;
	if (/\/(stream|listen|live|radio)(\/|\?|$)/i.test(s)) return true;
	return false;
}

const streamCache = new Map(); // page url / item key → { url, exp }
const STREAM_TTL = 25 * 60 * 1000;

async function resolveStream(pageUrl, cacheKey) {
	const key = cacheKey || pageUrl;
	const hit = streamCache.get(key);
	if (hit && hit.exp > Date.now()) return hit.url;

	const base = ['-f', 'bestaudio/best', '--no-playlist', '--no-warnings', '-g', '--', pageUrl];
	const attempts = [base];
	if (/youtube\.com|youtu\.be/i.test(pageUrl)) {
		// datacenter IPs often get "Sign in to confirm you're not a bot" on the default
		// web client — try the TV / iOS clients as fallbacks
		attempts.push(['-f', 'bestaudio/best', '--no-playlist', '--no-warnings', '--extractor-args', 'youtube:player_client=tv,web_safari', '-g', '--', pageUrl]);
		attempts.push(['-f', 'bestaudio/best', '--no-playlist', '--no-warnings', '--extractor-args', 'youtube:player_client=ios,android', '-g', '--', pageUrl]);
	}
	let lastErr = null;
	for (const args of attempts) {
		try {
			const out = await ytDlpText(args, 30000);
			const first = out.split(/\r?\n/).map((s) => s.trim()).find((s) => /^https?:\/\//i.test(s));
			if (!first) { lastErr = new Error('yt-dlp returned no stream url'); continue; }
			streamCache.set(key, { url: first, exp: Date.now() + STREAM_TTL });
			if (streamCache.size > 400) streamCache.delete(streamCache.keys().next().value);
			return first;
		} catch (e) {
			lastErr = e;
		}
	}
	throw lastErr || new Error('stream resolve failed');
}

const resolveCache = new Map();

function cleanQuery(item) {
	return ((item.artist ? item.artist + ' ' : '') + (item.title || '')).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
}

async function resolveViaSearch(query, mode, n = 1) {
	const prefix = mode === 'soundcloud' ? 'scsearch' : 'ytsearch';
	const data = await ytDlpJson(['-J', '--flat-playlist', '--no-warnings', '--', prefix + n + ':' + query]);
	const entries = Array.isArray(data) ? data : (data.entries || []);
	return entries.map((e) => mapEntry(e, mode === 'soundcloud' ? 'soundcloud' : 'youtube')).filter(Boolean);
}

async function resolveItem(item) {
	if (!item) throw new Error('no item');
	// radio / direct stream items are handed to the engine untouched
	if (item.source === 'radio') return item;
	const cacheKey = item.id || item.url || ((item.artist || '') + ' - ' + (item.title || ''));
	const hit = resolveCache.get(cacheKey);
	if (hit && hit.exp > Date.now()) return hit.value;

	const query = cleanQuery(item);
	let directUrl = null;
	let lastErr = null;

	const tryResolve = async (url) => {
		if (!url) return null;
		if (isDirectStreamUrl(url)) return url;
		try { return await resolveStream(url, cacheKey); }
		catch (e) { lastErr = e; return null; }
	};

	// 1) the item's own url (search result / pasted link)
	const pageUrl = item.url || null;
	if (pageUrl) {
		directUrl = await tryResolve(pageUrl);
		// generic pasted link we could not extract: let the engine try the raw url
		if (!directUrl && (!item.source || item.source === 'url')) directUrl = pageUrl;
	}

	// 2) url-less item (spotify): find the matching YouTube video first
	if (!directUrl && !pageUrl && query) {
		try {
			const yt = (await resolveViaSearch(query, 'youtube', 1))[0];
			if (yt && yt.url) directUrl = await tryResolve(yt.url);
		} catch (e) { lastErr = e; }
	}

	// 3) fallback: search SoundCloud for the same track — YouTube regularly blocks
	//    datacenter IPs ("Sign in to confirm you're not a bot") while SoundCloud works.
	//    Try a few results because some SoundCloud tracks are DRM protected.
	if (!directUrl && query) {
		const scQuery = item.source === 'spotify' ? query : (item.title || query);
		try {
			const candidates = await resolveViaSearch(scQuery, 'soundcloud', 5);
			for (const sc of candidates) {
				if (!sc || !sc.url) continue;
				try {
					const u = await resolveStream(sc.url, 'sc:' + sc.id);
					if (u) {
						directUrl = u;
						if (!item.cover && sc.cover) item = { ...item, cover: sc.cover };
						break;
					}
				} catch (e) { lastErr = e; }
			}
		} catch (e) { lastErr = e; }
	}

	if (!directUrl) throw lastErr || new Error('no playable stream found');

	const value = {
		...item,
		url: directUrl,
		title: item.title || query || pageUrl,
		artist: item.artist || '',
		cover: item.cover || null,
	};
	resolveCache.set(cacheKey, { value, exp: Date.now() + STREAM_TTL });
	if (resolveCache.size > 500) resolveCache.delete(resolveCache.keys().next().value);
	return value;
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

const coverCache = new Map(); // clean title → { exp, url }
async function itunesCover(title) {
	if (!title) return null;
	const key = String(title).toLowerCase().slice(0, 120);
	const hit = coverCache.get(key);
	if (hit && hit.exp > Date.now()) return hit.url;
	let url = null;
	try {
		const clean = title.replace(/\[.*?\]|\(.*?\)|feat\..*|ft\..*|- .*radio.*$/i, '').trim() || title;
		const res = await fetch('https://itunes.apple.com/search?media=music&entity=song&limit=1&term=' + encodeURIComponent(clean.slice(0, 90)), {
			signal: AbortSignal.timeout(6000),
		});
		if (res.ok) {
			const j = await res.json();
			if (j.results && j.results[0] && j.results[0].artworkUrl100) {
				url = j.results[0].artworkUrl100.replace('100x100', '400x400');
			}
		}
	} catch {}
	// hits stay for 30 min (the same track keeps the same artwork); misses only 2 min
	coverCache.set(key, { exp: Date.now() + (url ? 30 * 60 * 1000 : 2 * 60 * 1000), url });
	if (coverCache.size > 300) coverCache.delete(coverCache.keys().next().value);
	return url;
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
	search, spotifyResource, spotifyMeta, spotifyToken, parseSpotifyLink, resolveItem, resolveStream,
	icyMeta, itunesCover, radioNowPlaying, ytDlpJson, sourceOfUrl, isDirectStreamUrl,
};

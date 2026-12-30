// NOVA — panel HTTP API + SSE + engine relay endpoints
'use strict';
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { hashPassword, verifyPassword } = require('./auth');
const media = require('./media');
const { DEFAULT_RADIOS, allRadios } = require('./radio');

function parseCookies(req) {
	const out = {};
	for (const part of String(req.headers.cookie || '').split(';')) {
		const i = part.indexOf('=');
		if (i > 0) {
			try {
				out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
			} catch {
				// ignore malformed cookie values instead of throwing a 500
			}
		}
	}
	return out;
}

function niceUrlTitle(url) {
	try {
		const last = String(url).split('?')[0].split('#')[0].split('/').filter(Boolean).pop() || String(url);
		const clean = decodeURIComponent(last).replace(/\.(mp3|m4a|ogg|opus|wav|flac|aac|webm|mp4)$/i, '');
		return clean.slice(0, 120) || String(url).slice(0, 120);
	} catch {
		return String(url).slice(0, 120);
	}
}

function buildRoutes(ctx) {
	const { store, engine, bot, sessions, log, broadcast } = ctx;
	const r = express.Router();
	r.use(express.json({ limit: '1mb' }));

	// ── auth helpers ───────────────────────────────────────────────
	function authed(req) {
		const t = parseCookies(req)['nova_session'];
		return !!sessions.verify(t);
	}

	function needAuth(req, res, next) {
		if (authed(req)) return next();
		res.status(401).json({ error: 'unauthorized' });
	}

	function needSetup(req, res, next) {
		if (store.get('setupDone')) return next();
		res.status(409).json({ error: 'setup_required' });
	}

	// ── setup code (shown once in Railway logs until claimed) ─────
	let setupCode = null;
	function currentSetupCode() {
		if (store.get('setupDone')) return null;
		if (process.env.NOVA_SETUP_CODE) return process.env.NOVA_SETUP_CODE;
		if (!setupCode) {
			setupCode = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
			log('════════════════════════════════════════════════');
			log('  NOVA SETUP CODE: ' + setupCode);
			log('  این کد را در ویزارد راه‌اندازی وارد کنید');
			log('════════════════════════════════════════════════');
		}
		return setupCode;
	}
	// print the code to Railway logs right at boot (before the user opens the panel)
	currentSetupCode();

	// ── public: status + auth + setup ──────────────────────────────
	r.get('/status', (req, res) => {
		res.json({
			setupDone: store.get('setupDone'),
			authed: authed(req),
			engine: engine.status,
		});
	});

	r.post('/setup', async (req, res) => {
		if (store.get('setupDone')) return res.status(409).json({ error: 'already_setup' });
		const b = req.body || {};
		const code = String(b.code || '').trim();
		if (!code || code !== currentSetupCode()) return res.status(403).json({ error: 'bad_code' });
		if (!b.host || !b.panelPassword || String(b.panelPassword).length < 6) {
			return res.status(400).json({ error: 'invalid_fields' });
		}
		const { salt, hash } = hashPassword(b.panelPassword);
		store.set('panelPasswordHash', hash);
		store.set('panelPasswordSalt', salt);
		store.set('ts3.host', String(b.host).trim());
		store.set('ts3.port', String(b.port || '9987').trim());
		store.set('ts3.serverPassword', String(b.serverPassword || ''));
		store.set('ts3.adminUids', [String(b.adminUid || '').trim()].filter(Boolean));
		store.set('ts3.botName', String(b.botName || 'NOVA').trim() || 'NOVA');
		store.set('setupDone', true);
		log('setup completed — starting engine');
		engine.restartNow();
		// log the user in right away (they just created the password)
		res.setHeader('Set-Cookie', 'nova_session=' + encodeURIComponent(sessions.create()) + '; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000');
		res.json({ ok: true });
	});

	r.post('/login', (req, res) => {
		if (!store.get('setupDone')) return res.status(409).json({ error: 'setup_required' });
		const pass = String((req.body || {}).password || '');
		const ok = verifyPassword(pass, store.get('panelPasswordSalt'), store.get('panelPasswordHash'));
		if (!ok) return res.status(403).json({ error: 'bad_password' });
		const token = sessions.create();
		res.setHeader('Set-Cookie', 'nova_session=' + encodeURIComponent(token) + '; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000');
		res.json({ ok: true });
	});

	r.post('/logout', (req, res) => {
		res.setHeader('Set-Cookie', 'nova_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
		res.json({ ok: true });
	});

	// ── relay from NovaRelay plugin (shared secret) ────────────────
	function relayAuth(req, res, next) {
		const key = req.headers['x-nova-key'];
		if (key && key === engine.relayKey) return next();
		res.status(403).json({ error: 'bad_relay_key' });
	}
	r.post('/relay/msg', relayAuth, (req, res) => { log(`[relay] chat from ${req.body.name}`); bot.handleChat(req.body); res.json({ ok: true }); });
	r.post('/relay/song', relayAuth, (req, res) => { bot.onSongEvent(req.body); res.json({ ok: true }); });
	r.post('/relay/clients', relayAuth, (req, res) => { bot.onClients(req.body); res.json({ ok: true }); });
	r.post('/relay/botstate', relayAuth, (req, res) => { bot.onBotState(req.body); res.json({ ok: true }); });

	// ── everything below needs login + finished setup ──────────────
	r.use(needAuth);
	r.use(needSetup);

	// ── change the panel password ──────────────────────────────────
	r.post('/password', (req, res) => {
		const b = req.body || {};
		const current = String(b.current || '');
		const next = String(b.next || '');
		if (!verifyPassword(current, store.get('panelPasswordSalt'), store.get('panelPasswordHash'))) {
			return res.status(403).json({ error: 'bad_password' });
		}
		if (next.length < 6) return res.status(400).json({ error: 'short_password' });
		if (next === current) return res.status(400).json({ error: 'same_password' });
		const { salt, hash } = hashPassword(next);
		// one write: the new hash and the session bump must land together
		store.data.panelPasswordHash = hash;
		store.data.panelPasswordSalt = salt;
		store.data.sessionVersion = (store.data.sessionVersion || 0) + 1;
		store.save();
		log('panel password changed — other sessions logged out');
		// the browser that changed it stays logged in; everyone else is not
		res.setHeader('Set-Cookie', 'nova_session=' + encodeURIComponent(sessions.create()) + '; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000');
		res.json({ ok: true });
	});

	r.get('/state', (req, res) => {
		res.json({
			config: {
				host: store.get('ts3.host'),
				port: store.get('ts3.port'),
				hasPassword: !!store.get('ts3.serverPassword'),
				adminUids: store.get('ts3.adminUids'),
				botName: store.get('ts3.botName'),
				defaultChannel: store.get('ts3.defaultChannel'),
				comePolicy: store.get('ts3.comePolicy'),
			},
			engine: engine.status,
			connected: bot.state.connected || engine.status.bot === 'connected',
			song: bot.state.current,
			lastRadioId: bot.state.lastRadioId,
			listeners: bot.state.listeners,
			botChannel: bot.state.botChannel,
			queue: store.get('queue'),
			likes: store.get('likes'),
			playlists: store.get('playlists'),
			radios: allRadios(store),
			player: store.get('player'),
			stats: store.get('stats'),
		});
	});

	// playback controls
	r.post('/play', async (req, res) => {
		const b = req.body || {};
		const url = b.url;
		if (!url) return res.status(400).json({ error: 'no url' });
		try {
			const sp = media.parseSpotifyLink(url);
			if (sp) {
				const resource = await media.spotifyResource(url);
				if (!resource || !resource.items || !resource.items.length) return res.status(422).json({ error: 'spotify resolve failed' });
				store.set('queue', []);
				const ok = await bot.resolveAndPlay(resource.items[0], null);
				if (!ok) return res.status(502).json({ error: bot.lastError || 'play failed' });
				bot.enqueueMany(resource.items.slice(1));
				return res.json({ ok: true, playlist: resource.title, count: resource.items.length });
			}
			// search results / pasted links: keep the metadata the client already has,
			// resolve to a direct stream URL in the panel (yt-dlp) and report failures
			// instead of silently doing nothing
			const item = {
				id: b.id || ('url:' + url),
				title: b.title || niceUrlTitle(url),
				artist: b.artist || '',
				cover: b.cover || null,
				duration: b.duration || null,
				url,
				source: b.source || media.sourceOfUrl(url),
			};
			const ok = await bot.resolveAndPlay(item, null);
			if (!ok) return res.status(502).json({ error: bot.lastError || 'play failed' });
			res.json({ ok: true });
		} catch (e) {
			res.status(502).json({ error: e.message });
		}
	});

	r.post('/control', async (req, res) => {
		const { action, value } = req.body || {};
		try {
			switch (action) {
				case 'pause': await bot.togglePause(null); break;
				case 'stop': bot.stopRequested = true; await engine.use('stop'); break;
				case 'next': await bot.nextTrack(); break;
				case 'previous': await bot.previousTrack(); break;
				case 'seek': {
					const sec = parseInt(value, 10);
					if (isNaN(sec)) return res.status(400).json({ error: 'bad seek' });
					await engine.use('seek', String(sec));
					break;
				}
				case 'volume': {
					const n = parseInt(value, 10);
					if (isNaN(n)) return res.status(400).json({ error: 'bad volume' });
					const v = Math.max(0, Math.min(100, n));
					store.set('player.volume', v);
					await engine.use('volume', String(v));
					break;
				}
				case 'repeat': {
					const p = store.get('player');
					p.repeat = ['off', 'one', 'all'].includes(value) ? value : 'off';
					store.save();
					break;
				}
				case 'shuffle': {
					const p = store.get('player');
					p.shuffle = !!value;
					store.save();
					break;
				}
				default: return res.status(400).json({ error: 'unknown action' });
			}
			// push fresh player state right away instead of waiting for the 3s poll
			let song = null;
			try { song = await engine.currentSong(); } catch {}
			broadcast({ type: 'song', song });
			broadcast({ type: 'status' });
			res.json({ ok: true });
		} catch (e) {
			res.status(500).json({ error: e.message });
		}
	});

	// queue management
	r.post('/queue', (req, res) => {
		const it = req.body || {};
		if (!it.title && !it.url) return res.status(400).json({ error: 'empty item' });
		bot.enqueue(it);
		res.json({ ok: true });
	});
	r.delete('/queue/:idx', (req, res) => {
		const q = store.get('queue');
		const i = parseInt(req.params.idx, 10);
		if (Number.isInteger(i) && i >= 0 && i < q.length) { q.splice(i, 1); store.save(); }
		broadcast({ type: 'queue' });
		res.json({ ok: true });
	});
	r.delete('/queue', (req, res) => { store.set('queue', []); broadcast({ type: 'queue' }); res.json({ ok: true }); });
	r.post('/queue/move', (req, res) => {
		const { from, to } = req.body || {};
		const q = store.get('queue');
		if (Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from < q.length && to >= 0 && to < q.length) {
			const [it] = q.splice(from, 1);
			q.splice(to, 0, it);
			store.save();
		}
		broadcast({ type: 'queue' });
		res.json({ ok: true });
	});

	// search (YouTube / SoundCloud / Spotify)
	r.get('/search', async (req, res) => {
		const q = String(req.query.q || '').trim();
		const tab = String(req.query.tab || 'soundcloud');
		if (!q) return res.json({ results: [] });
		try {
			if (tab === 'youtube' || tab === 'soundcloud') {
				const results = await media.search(q, tab, 12);
				return res.json({ results });
			}
			if (tab === 'spotify') {
				let token;
				try {
					token = await media.spotifyToken();
				} catch {
					return res.status(503).json({
						error: 'جستجوی اسپاتیفای به کلید API نیاز دارد؛ SPOTIFY_CLIENT_ID و SPOTIFY_CLIENT_SECRET را تنظیم کن (لینک‌های اسپاتیفای بدون کلید هم پخش می‌شوند)',
						results: [],
					});
				}
				const spRes = await fetch('https://api.spotify.com/v1/search?type=track&limit=12&q=' + encodeURIComponent(q), {
					headers: { Authorization: 'Bearer ' + token },
					signal: AbortSignal.timeout(10000),
				});
				if (!spRes.ok) throw new Error('spotify search ' + spRes.status);
				const j = await spRes.json();
				const results = (j.tracks && j.tracks.items || []).map((t) => ({
					id: 'spotify:' + t.id,
					title: t.name,
					artist: (t.artists || []).map((a) => a.name).join(', '),
					url: t.external_urls && t.external_urls.spotify,
					source: 'spotify',
					cover: t.album && t.album.images && t.album.images[0] && t.album.images[0].url,
					duration: t.duration_ms,
					views: t.popularity,
				}));
				return res.json({ results });
			}
			res.status(400).json({ error: 'bad tab' });
		} catch (e) {
			res.status(502).json({ error: e.message, results: [] });
		}
	});

	// resolve a spotify playlist/album link to items (for playlist import)
	r.post('/spotify', async (req, res) => {
		try {
			const resource = await media.spotifyResource(String((req.body || {}).link || ''));
			if (!resource) return res.status(422).json({ error: 'not a spotify link' });
			res.json(resource);
		} catch (e) {
			res.status(502).json({ error: e.message });
		}
	});

	// likes
	r.post('/like', (req, res) => {
		const item = req.body || {};
		if (!item.id) return res.status(400).json({ error: 'no id' });
		const likes = store.get('likes');
		if (!likes.find((x) => x.id === item.id)) likes.push({ id: item.id, title: item.title, artist: item.artist || '', url: item.url || null, source: item.source || '', cover: item.cover || null, duration: item.duration || null });
		store.save();
		res.json({ ok: true });
	});
	r.delete('/like', (req, res) => {
		store.set('likes', store.get('likes').filter((x) => x.id !== req.query.id));
		res.json({ ok: true });
	});
	r.post('/like/play', async (req, res) => {
		const item = (store.get('likes') || []).find((x) => x.id === (req.body || {}).id);
		if (!item) return res.status(404).json({ error: 'not found' });
		await bot.resolveAndPlay(item, null);
		res.json({ ok: true });
	});

	// playlists
	r.post('/playlists', (req, res) => {
		const name = String((req.body || {}).name || '').trim().slice(0, 120);
		if (!name) return res.status(400).json({ error: 'نام پلی‌لیست را بنویس' });
		const pl = { id: 'pl_' + crypto.randomBytes(4).toString('hex'), name, items: [] };
		store.get('playlists').push(pl);
		store.save();
		broadcast({ type: 'playlists' });
		res.json({ ok: true, playlist: pl });
	});

	// A Spotify playlist/album/track added from a link is stored as ONE library
	// entry with metadata only (name, cover, count). Its tracks are fetched
	// lazily on play, so adding it stays fast and nova.json stays small.
	r.post('/playlists/spotify', async (req, res) => {
		const link = String((req.body || {}).link || '').trim();
		const parsed = media.parseSpotifyLink(link);
		if (!parsed) return res.status(422).json({ error: 'لینک اسپاتیفای معتبر نیست' });
		const pls = store.get('playlists');
		const dup = pls.find((p) => p.spotify && p.spotify.id === parsed.id && p.spotify.kind === parsed.type);
		if (dup) return res.json({ ok: true, existing: true, playlist: dup });
		let meta = null;
		try { meta = await media.spotifyMeta(link); } catch {}
		const pl = {
			id: 'pl_' + crypto.randomBytes(4).toString('hex'),
			name: String((meta && meta.title) || 'پلی‌لیست اسپاتیفای').slice(0, 120),
			items: [],
			spotify: {
				link,
				kind: parsed.type,
				id: parsed.id,
				artist: (meta && meta.artist) || '',
				cover: (meta && meta.cover) || null,
				total: meta && meta.total != null ? meta.total : null,
				totalCapped: !!(meta && meta.totalCapped),
			},
		};
		pls.push(pl);
		store.save();
		broadcast({ type: 'playlists' });
		res.json({ ok: true, playlist: pl });
	});
	r.delete('/playlists/:id', (req, res) => {
		store.set('playlists', store.get('playlists').filter((p) => p.id !== req.params.id));
		res.json({ ok: true });
	});
	r.post('/playlists/:id/items', (req, res) => {
		const pl = store.get('playlists').find((p) => p.id === req.params.id);
		if (!pl) return res.status(404).json({ error: 'no playlist' });
		const item = req.body || {};
		pl.items.push({ id: item.id || 'it_' + crypto.randomBytes(4).toString('hex'), title: item.title, artist: item.artist || '', url: item.url || null, source: item.source || '', cover: item.cover || null, duration: item.duration || null });
		store.save();
		res.json({ ok: true });
	});
	r.delete('/playlists/:id/items/:idx', (req, res) => {
		const pl = store.get('playlists').find((p) => p.id === req.params.id);
		const idx = parseInt(req.params.idx, 10);
		if (pl && Array.isArray(pl.items) && Number.isInteger(idx) && idx >= 0 && idx < pl.items.length) {
			pl.items.splice(idx, 1);
			store.save();
		}
		res.json({ ok: true });
	});
	r.post('/playlists/:id/play', async (req, res) => {
		const pl = store.get('playlists').find((p) => p.id === req.params.id);
		if (!pl) return res.status(404).json({ error: 'پلی‌لیست پیدا نشد' });
		const shuffle = !!(req.body || {}).shuffle;
		let items = Array.isArray(pl.items) ? pl.items.slice() : [];
		if (pl.spotify && pl.spotify.link) {
			try {
				const resource = await media.spotifyResource(pl.spotify.link);
				if (resource && resource.items && resource.items.length) {
					if (resource.cover && !pl.spotify.cover) pl.spotify.cover = resource.cover;
					if (resource.total != null && pl.spotify.total == null) pl.spotify.total = resource.total;
					// manual items stay first; Spotify tracks follow (no duplicates)
					const seen = new Set(items.map((x) => x.id));
					for (const it of resource.items) if (!seen.has(it.id)) items.push(it);
					store.save();
				}
			} catch (e) {
				if (!items.length) return res.status(502).json({ error: 'اسپاتیفای الان در دسترس نیست' });
			}
		}
		if (!items.length) return res.status(404).json({ error: 'پلی‌لیست خالی است' });
		if (shuffle) {
			for (let i = items.length - 1; i > 0; i--) {
				const j = crypto.randomInt(i + 1);
				[items[i], items[j]] = [items[j], items[i]];
			}
		}
		store.set('queue', []);
		const ok = await bot.resolveAndPlay(items[0], null);
		if (!ok) return res.status(502).json({ error: bot.lastError || 'پخش ناموفق بود' });
		bot.enqueueMany(items.slice(1));
		res.json({ ok: true, count: items.length });
	});

	// radios
	r.post('/radios', (req, res) => {
		const { name, url } = req.body || {};
		if (!name || !/^https?:\/\//.test(url || '')) return res.status(400).json({ error: 'bad radio' });
		const custom = store.get('radioCustom');
		custom.push({ id: 'r_' + crypto.randomBytes(4).toString('hex'), name: String(name).slice(0, 40), url });
		store.save();
		res.json({ ok: true });
	});
	r.delete('/radios/:id', (req, res) => {
		store.set('radioCustom', store.get('radioCustom').filter((x) => x.id !== req.params.id));
		res.json({ ok: true });
	});
	r.post('/radio/play', async (req, res) => {
		const radio = allRadios(store).find((x) => x.id === (req.body || {}).id);
		if (!radio) return res.status(404).json({ error: 'no radio' });
		bot.state.lastRadioId = radio.id;
		const ok = await bot.playNow({ id: 'radio:' + radio.id, title: radio.name, artist: 'رادیو', url: radio.url, source: 'radio' }, null);
		if (!ok) return res.status(502).json({ error: bot.lastError || 'radio failed' });
		res.json({ ok: true });
	});
	r.get('/radio/meta', async (req, res) => {
		// the full default line-up (39 stations) + custom ones; the client only asks
		// for what is currently visible, but allow the whole list in one snapshot
		const ids = String(req.query.ids || '').split(',').filter(Boolean).slice(0, 64);
		const radios = allRadios(store);
		const out = {};
		await Promise.all(ids.map(async (id) => {
			const radio = radios.find((x) => x.id === id);
			if (!radio) return;
			try {
				const meta = await media.radioNowPlaying(radio.url);
				let cover = null;
				if (meta && meta.title) cover = await media.itunesCover(meta.title);
				out[id] = { title: meta && meta.title, station: meta && meta.station, cover };
			} catch {
				// one flaky stream must not fail the whole snapshot
			}
		}));
		res.json({ meta: out });
	});

	// engine / bot control (admin only = the single panel admin)
	r.post('/bot', (req, res) => {
		const action = (req.body || {}).action;
		if (action === 'connect' || action === 'restart') engine.restartNow();
		else if (action === 'disconnect') engine.stop();
		else return res.status(400).json({ error: 'unknown action' });
		res.json({ ok: true });
	});

	// settings
	r.post('/settings', (req, res) => {
		const b = req.body || {};
		const t = store.get('ts3');
		const connBefore = JSON.stringify([t.host, t.port, t.serverPassword, t.botName, t.defaultChannel]);
		if (b.host !== undefined) t.host = String(b.host).trim();
		if (b.port !== undefined) t.port = String(b.port).trim() || '9987';
		if (b.serverPassword !== undefined && b.serverPassword !== '') t.serverPassword = String(b.serverPassword);
		if (b.adminUid !== undefined && b.adminUid !== '') {
			const uid = String(b.adminUid).trim();
			if (!t.adminUids.includes(uid)) t.adminUids.push(uid);
		}
		if (b.adminUidRemove) t.adminUids = t.adminUids.filter((u) => u !== b.adminUidRemove);
		if (b.botName) t.botName = String(b.botName).trim().slice(0, 30) || 'NOVA';
		if (b.defaultChannel !== undefined) t.defaultChannel = String(b.defaultChannel).trim();
		if (b.comePolicy) t.comePolicy = b.comePolicy === 'admin' ? 'admin' : 'all';
		store.save();
		// only reconnect the engine when connection settings actually changed —
		// saving admin UIDs / !come policy must not interrupt playback
		const connAfter = JSON.stringify([t.host, t.port, t.serverPassword, t.botName, t.defaultChannel]);
		if (connAfter !== connBefore) engine.restartNow();
		res.json({ ok: true });
	});

	// logs / console
	r.get('/logs', (req, res) => {
		res.json({ engine: engine.logRing, chat: ctx.chatLog.slice(-100) });
	});

	return r;
}

module.exports = { buildRoutes, parseCookies };

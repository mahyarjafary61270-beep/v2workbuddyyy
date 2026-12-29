// NOVA — panel HTTP API + SSE + engine relay endpoints
'use strict';
const express = require('express');
const crypto = require('crypto');
const path = require('path');
const { spawn } = require('child_process');
const { verifyPassword } = require('./auth');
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
		const { hashPassword } = require('./auth');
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
				for (const it of resource.items.slice(1)) bot.enqueue(it);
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
				const token = await media.spotifyToken();
				const j = await fetch('https://api.spotify.com/v1/search?type=track&limit=12&q=' + encodeURIComponent(q), {
					headers: { Authorization: 'Bearer ' + token },
					signal: AbortSignal.timeout(10000),
				}).then((x) => x.json());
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
		const name = String((req.body || {}).name || '').trim();
		if (!name) return res.status(400).json({ error: 'no name' });
		const pl = store.get('playlists');
		pl.push({ id: 'pl_' + crypto.randomBytes(4).toString('hex'), name, items: [] });
		store.save();
		res.json({ ok: true });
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
		if (!pl || !pl.items.length) return res.status(404).json({ error: 'empty' });
		store.set('queue', []);
		const ok = await bot.resolveAndPlay(pl.items[0], null);
		if (!ok) return res.status(502).json({ error: bot.lastError || 'play failed' });
		for (const it of pl.items.slice(1)) bot.enqueue(it);
		res.json({ ok: true, count: pl.items.length });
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
		const ids = String(req.query.ids || '').split(',').filter(Boolean).slice(0, 16);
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

	// ── live audio tap (feeds the 3D energy planet visualizer) ─────
	// The engine plays the music inside TeamSpeak; the browser only needs the
	// samples for a real-time FFT. This proxies the exact stream URL the bot is
	// playing right now: mp3/aac/opus/ogg go straight through, HLS playlists and
	// exotic containers fall back to an ffmpeg → mp3 transcode.
	const FFMPEG_BIN = process.env.NOVA_FFMPEG_BIN || 'ffmpeg';
	r.get('/tap', async (req, res) => {
		const cur = bot.state.current;
		const url = cur && cur.url;
		if (!url) { res.status(404).json({ error: 'nothing_playing' }); return; }

		let closed = false;
		let upstream = null;
		let ff = null;
		let isHls = /\.m3u8(\?|$)/i.test(String(url));
		const cleanup = () => {
			closed = true;
			try { if (upstream) upstream.abort(); } catch {}
			try { if (ff) ff.kill('SIGKILL'); } catch {}
		};
		req.on('close', cleanup);
		res.on('close', cleanup);

		const waitDrain = () => new Promise((resolve) => {
			const done = () => { res.off('drain', done); res.off('close', done); resolve(); };
			res.once('drain', done);
			res.once('close', done);
		});
		const baseHeaders = () => {
			res.setHeader('Cache-Control', 'no-store, no-transform');
			res.setHeader('Accept-Ranges', 'none');
			res.setHeader('X-Accel-Buffering', 'no');
		};

		// 1) plain proxy: works for mp3 / aac / opus / ogg streams
		try {
			upstream = new AbortController();
			const up = await fetch(url, {
				redirect: 'follow',
				signal: upstream.signal,
				headers: {
					'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
					'Accept': '*/*',
					'Icy-MetaData': '0',
				},
			});
			const ct = String(up.headers.get('content-type') || '').toLowerCase();
			if (/mpegurl|m3u8/.test(ct)) isHls = true;
			const playable = up.ok && up.body && !/mpegurl|m3u8|text\/|json|html/.test(ct);
			if (playable) {
				res.status(200);
				baseHeaders();
				res.setHeader('Content-Type', /^(audio|video|application\/ogg)/.test(ct) ? ct : 'audio/mpeg');
				const reader = up.body.getReader();
				try {
					for (;;) {
						const { done, value } = await reader.read();
						if (done || closed) break;
						if (!res.write(Buffer.from(value))) await waitDrain();
					}
				} catch {}
				if (!closed) { try { res.end(); } catch {} }
				return;
			}
			try { if (up.body) up.body.cancel(); } catch {}
		} catch {
			// fall through to ffmpeg
		}
		if (closed || res.headersSent) return;

		// 2) ffmpeg fallback: HLS playlists, exotic containers, blocked direct fetch
		res.status(200);
		baseHeaders();
		res.setHeader('Content-Type', 'audio/mpeg');
		try {
			// reconnect flags help flaky direct streams, but make ffmpeg hang on HLS playlists
			const netArgs = isHls ? [] : ['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5'];
			ff = spawn(FFMPEG_BIN, [
				'-hide_banner', '-loglevel', 'error', '-nostdin',
				...netArgs,
				'-i', url,
				'-vn', '-ac', '2', '-ar', '44100', '-f', 'mp3', '-b:a', '128k', 'pipe:1',
			], { stdio: ['ignore', 'pipe', 'ignore'] });
		} catch {
			try { res.end(); } catch {}
			return;
		}
		ff.stdout.on('data', (chunk) => { if (!closed && !res.write(chunk)) { try { ff.stdout.pause(); } catch {} } });
		res.on('drain', () => { try { if (ff && ff.stdout) ff.stdout.resume(); } catch {} });
		ff.on('error', () => { if (!closed) { try { res.end(); } catch {} } });
		ff.on('close', () => { if (!closed) { try { res.end(); } catch {} } });
	});

	return r;
}

module.exports = { buildRoutes, parseCookies };

// NOVA — the bot brain: chat command handling, queue, radio, stats.
// All TeamSpeak replies are composed here (Persian) and sent through
// the engine's local API.
'use strict';
const crypto = require('crypto');
const media = require('./media');
const { allRadios, findRadio } = require('./radio');

const FA = {
	playHint: 'برای پخش، لینک آهنگ را با !play بفرست. برای جستجو از !sc استفاده کن؛ مثال: !sc اسم آهنگ',
	notFound: (q) => 'چیزی برای «' + q + '» پیدا نشد 😕',
	scPlaying: (t) => '🎧 در حال پخش: ' + t,
	radioList: '📡 رادیوها:\n' ,
	comeOk: 'اومدم سمتت 👋',
	comeDenied: 'دسترسی !come فقط برای ادمین است.',
	radioPlaying: (n) => '📡 رادیو «' + n + '» در حال پخش است.',
	radioNotFound: (q) => 'رادیویی به اسم «' + q + '» نداریم. با !radio لیست را ببین.',
	yourUid: (u) => 'UID شما: ' + u,
	volumeSet: (v) => '🔊 صدا روی ' + v + ' شد.',
	volumeHint: 'مثل: !volume 60',
	help: [
		'🎵 NOVA — دستورها:',
		'!play <لینک> — پخش لینک موزیک/پلی‌لیست',
		'!sc <متن> — جستجو و پخش از ساندکلاد',
		'!radio [نام] — لیست رادیوها یا پخش رادیو',
		'!come — بیا کانال من',
		'!uid — UID من',
		'!song — آهنگ در حال پخش',
		'!queue — صف پخش',
		'!pause !stop !next !previous',
		'!seek <ثانیه یا mm:ss>',
		'!volume <۰ تا ۱۰۰>',
		'!random — بُر زدن صف',
		'!repeat — تکرار (خاموش/یکی/همه)',
		'!help — همین لیست',
	].join('\n'),
	unknown: (c) => 'دستور «' + c + '» را نمی‌شناسم. با !help لیست را ببین.',
	queueEmpty: 'صف خالی است.',
	queueList: (items) => '📋 صف پخش:\n' + items.join('\n'),
	songNow: (t, pos, len) => '🎵 ' + t + ' [' + pos + '/' + len + ']',
	songNone: 'چیزی در حال پخش نیست.',
	added: (t) => '➕ به صف اضافه شد: ' + t,
	addedToPlaylist: (n) => '💾 در پلی‌لیست «' + n + '» ذخیره شد.',
	repeatSet: (m) => '🔁 تکرار: ' + ({ off: 'خاموش', one: 'همین آهنگ', all: 'کل صف' }[m] || m),
	randomSet: (v) => '🔀 بُر زدن: ' + (v ? 'روشن' : 'خاموش'),
	needLink: 'لینک معتبر بفرست؛ مثال:\n!play https://…',
};

function fmtTime(sec) {
	sec = Math.max(0, Math.round(sec || 0));
	const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
	const mm = String(m).padStart(2, '0'), ss = String(s).padStart(2, '0');
	return h > 0 ? h + ':' + mm + ':' + ss : m + ':' + ss;
}

// engine TimeSpan arrives as "h:mm:ss" / "m:ss" strings
function parseDur(v) {
	if (v == null) return 0;
	if (typeof v === 'number') return v;
	const parts = String(v).split(':').map(Number);
	if (parts.some(isNaN)) return 0;
	return parts.reduce((acc, p) => acc * 60 + p, 0);
}

function parseTime(str) {
	if (!str) return null;
	if (/^\d+$/.test(str)) return parseInt(str, 10);
	const m = /^(?:(\d+):)?(\d+):(\d+)$/.exec(str);
	if (m) return (parseInt(m[1] || '0', 10) * 3600) + (parseInt(m[2], 10) * 60) + parseInt(m[3], 10);
	return null;
}

function isUrl(s) { return /^(https?:\/\/|www\.)\S+$/i.test(s); }

// normalize "www.x.com/a" → "https://www.x.com/a" and derive a readable title from a link
function normalizeUrl(s) {
	const u = String(s || '').trim();
	if (/^www\./i.test(u)) return 'https://' + u;
	return u;
}
function urlTitle(u) {
	try {
		const last = String(u).split('?')[0].split('#')[0].split('/').filter(Boolean).pop() || String(u);
		return decodeURIComponent(last).replace(/\.(mp3|m4a|ogg|opus|wav|flac|aac|webm|mp4)$/i, '').slice(0, 120) || String(u).slice(0, 120);
	} catch {
		return String(u).slice(0, 120);
	}
}

class NovaBot {
	constructor(store, engine, broadcast, log) {
		this.store = store;
		this.engine = engine;
		this.broadcast = broadcast || (() => {});
		this.log = log || (() => {});
		this.state = {
			current: null,        // { id, title, artist, url, cover, source }
			listeners: [],        // [{ clid, name, uid }]
			botChannel: null,
			selfClid: null,
			connected: false,
			lastRadioId: null,
		};
		this.lastPlayCmd = 0;
		this.stopRequested = false;
		this.lastError = null;
		this.resolving = new Set(); // debounce identical simultaneous resolutions
	}

	isAdmin(uid) {
		const admins = (this.store.get('ts3.adminUids') || []);
		return uid && admins.includes(uid);
	}

	// ── engine chat helpers ────────────────────────────────────────
	async pmUser(clid, text) {
		if (!clid) return;
		try { await this.engine.use('pm', 'user', String(clid), String(text)); } catch {}
	}

	async pmChannel(text) {
		try { await this.engine.use('pm', 'channel', String(text)); } catch {}
	}

	async reply(target, clid, text) {
		for (const chunk of String(text).match(/[\s\S]{1,440}/g) || []) {
			if (target === 'private') await this.pmUser(clid, chunk);
			else await this.pmChannel(chunk);
		}
	}

	// ── playback core ──────────────────────────────────────────────
	async playNow(item, replyTo) {
		try {
			// Mark the switch BEFORE calling the engine: switching tracks makes the engine
			// emit a "song_stop" for the old resource while the play request is still in
			// flight — without this the stop handler would think the song ended and advance
			// the queue on its own (double play / wrong track).
			this.lastPlayCmd = Date.now();
			this.stopRequested = false;
			await this.engine.use('play', item.url);
			this.lastError = null;
			this.state.current = item;
			// a fresh radio start should get its live title/cover on the very next poll
			if (item.source === 'radio') this.state.radioTitleAt = 0;
			this.trackStats(item);
			this.broadcast({ type: 'song' });
			if (replyTo) await this.reply(replyTo.target, replyTo.clid, FA.scPlaying(item.title + (item.artist ? ' — ' + item.artist : '')));
			return true;
		} catch (e) {
			this.lastError = e.message;
			this.log('play failed: ' + e.message);
			if (replyTo) await this.reply(replyTo.target, replyTo.clid, 'پخش ناموفق بود: ' + e.message);
			return false;
		}
	}

	async resolveAndPlay(item, replyTo) {
		const key = item.id || item.title;
		if (this.resolving.has(key)) return false;
		this.resolving.add(key);
		try {
			const playable = await media.resolveItem(item);
			return await this.playNow({ ...playable, title: item.title || playable.title, cover: item.cover || playable.cover }, replyTo);
		} catch (e) {
			this.lastError = e.message;
			this.log('resolve failed for «' + (item.title || item.id || '?') + '»: ' + e.message);
			if (replyTo) await this.reply(replyTo.target, replyTo.clid, FA.notFound(item.title || ''));
			return false;
		} finally {
			this.resolving.delete(key);
		}
	}

	trackStats(item) {
		const st = this.store.get('stats') || {};
		st.plays = (st.plays || 0) + 1;
		if (!st.bySource) st.bySource = {};
		if (!st.byTrack) st.byTrack = {};
		if (!st.byRadio) st.byRadio = {};
		const src = item.source || 'url';
		st.bySource[src] = (st.bySource[src] || 0) + 1;
		const tk = String(item.title || 'unknown').slice(0, 120);
		st.byTrack[tk] = (st.byTrack[tk] || 0) + 1;
		if (this.state.lastRadioId && item.source === 'radio') {
			st.byRadio[this.state.lastRadioId] = (st.byRadio[this.state.lastRadioId] || 0) + 1;
		}
		this.store.save();
	}

	// ── queue ──────────────────────────────────────────────────────
	normalizeQueueItem(item) {
		if (!item || (!item.title && !item.url)) return null;
		return {
			id: item.id || ('q:' + crypto.randomBytes(4).toString('hex')),
			title: String(item.title || urlTitle(item.url)).slice(0, 200),
			artist: item.artist || '',
			url: item.url || null,
			source: item.source || 'url',
			cover: item.cover || null,
			duration: item.duration || null,
		};
	}

	enqueue(item) {
		return this.enqueueMany([item]);
	}

	// one disk write + one SSE push for a whole batch (playlist / Spotify imports)
	enqueueMany(items) {
		const q = this.store.get('queue');
		let added = 0;
		for (const raw of items || []) {
			const it = this.normalizeQueueItem(raw);
			if (!it) continue;
			q.push(it);
			added++;
		}
		if (!added) return 0;
		this.store.save();
		this.broadcast({ type: 'queue' });
		return added;
	}

	async advance() {
		const q = this.store.get('queue');
		if (!q.length) {
			// nothing left to play — make sure the engine actually stops (pressing
			// "next" on an empty queue used to leave the old track running)
			this.state.current = null;
			this.stopRequested = true;
			try { await this.engine.use('stop'); } catch {}
			this.broadcast({ type: 'song' });
			return;
		}
		const player = this.store.get('player');
		let idx = 0;
		if (player.shuffle && q.length > 1) idx = crypto.randomInt(q.length);
		const [item] = q.splice(idx, 1);
		this.store.save();
		this.broadcast({ type: 'queue' });
		await this.resolveAndPlay(item, null);
	}

	async nextTrack() {
		this.stopRequested = true;
		await this.advance();
	}

	async previousTrack() {
		const hist = this.state.history || [];
		const prev = hist.pop();
		if (!prev) return;
		this.state.history = hist;
		this.stopRequested = true;
		await this.resolveAndPlay(prev, null);
	}

	rememberHistory(item) {
		if (!item) return;
		this.state.history = this.state.history || [];
		if (!this.state.history.length || this.state.history[this.state.history.length - 1].id !== item.id) {
			this.state.history.push(item);
			if (this.state.history.length > 30) this.state.history.shift();
		}
	}

	// ── engine events (from NovaRelay) ─────────────────────────────
	async onSongEvent(payload) {
		if (payload.type === 'song_start') {
			// The panel now hands the engine a direct stream URL, so the engine's own
			// "title" is often just that URL — never let it overwrite the nice title
			// the panel already resolved (artist/title/cover) for the current item.
			const cur = this.state.current || {};
			const incoming = payload.title ? String(payload.title).trim() : '';
			const meaningful = incoming && incoming !== 'unknown' && !/^https?:\/\//i.test(incoming);
			this.state.current = {
				...cur,
				title: meaningful ? incoming : (cur.title || incoming || 'در حال پخش'),
				url: payload.link || cur.url || null,
			};
			this.state.lastSongStart = Date.now();
			this.broadcast({ type: 'song' });
		} else if (payload.type === 'song_stop') {
			const justSwitched = (Date.now() - this.lastPlayCmd) < 8000;
			if (justSwitched || this.stopRequested) { this.stopRequested = false; return; }
			const player = this.store.get('player');
			if (player.repeat === 'one' && this.state.current) {
				await this.playNow(this.state.current, null);
				return;
			}
			this.rememberHistory(this.state.current);
			await this.advance();
		}
	}

	onClients(payload) {
		this.state.listeners = payload.clients || [];
		this.state.botChannel = payload.bot_channel ?? this.state.botChannel;
		this.state.selfClid = payload.self_clid ?? this.state.selfClid;
		this.broadcast({ type: 'listeners' });
	}

	onBotState(payload) {
		this.state.connected = payload.type === 'connected';
		this.broadcast({ type: 'status' });
	}

	// ── chat command dispatch ──────────────────────────────────────
	async handleChat(m) {
		const text = String((m && m.msg) || '').trim();
		if (!text.startsWith('!')) return;
		const sp = text.indexOf(' ');
		const cmd = (sp < 0 ? text.slice(1) : text.slice(1, sp)).toLowerCase();
		const arg = sp < 0 ? '' : text.slice(sp + 1).trim();
		const target = m.target === 'private' ? 'private' : 'channel';
		const who = { target, clid: m.clid, uid: m.uid, name: m.name };
		this.log(`[chat] ${m.name}: ${text}`);

		try {
			switch (cmd) {
				case 'play': return await this.cmdPlay(arg, who);
				case 'sc': return await this.cmdSoundCloud(arg, who);
				case 'radio': return await this.cmdRadio(arg, who);
				case 'come': return await this.cmdCome(who);
				case 'uid': return await this.pmUser(m.clid, FA.yourUid(m.uid || 'ناشناس'));
				case 'song': return await this.cmdSong(who);
				case 'queue': return await this.cmdQueue(who);
				case 'pause': return await this.togglePause(who);
				case 'stop': {
					this.stopRequested = true;
					await this.engine.use('stop');
					this.broadcast({ type: 'song' });
					return;
				}
				case 'next': return await this.nextTrack();
				case 'previous': return await this.previousTrack();
				case 'seek': return await this.cmdSeek(arg, who);
				case 'volume': return await this.cmdVolume(arg, who);
				case 'random': {
					const p = this.store.get('player');
					p.shuffle = !p.shuffle;
					this.store.save();
					await this.reply(target, m.clid, FA.randomSet(p.shuffle));
					return;
				}
				case 'repeat': {
					const p = this.store.get('player');
					p.repeat = p.repeat === 'off' ? 'one' : (p.repeat === 'one' ? 'all' : 'off');
					this.store.save();
					await this.reply(target, m.clid, FA.repeatSet(p.repeat));
					return;
				}
				case 'help': return await this.reply(target, m.clid, FA.help);
				case 'disconnect': {
					if (!this.isAdmin(m.uid)) return;
					await this.reply(target, m.clid, 'بات خاموش شد. برای روشن کردن از پنل استفاده کن.');
					this.engine.stop();
					return;
				}
				default: await this.reply(target, m.clid, FA.unknown(cmd));
			}
		} catch (e) {
			this.log('command error (' + cmd + '): ' + e.message);
		}
	}

	async cmdPlay(arg, who) {
		if (!arg) return await this.reply(who.target, who.clid, FA.needLink);
		if (!isUrl(arg)) return await this.reply(who.target, who.clid, FA.playHint);
		const url = normalizeUrl(arg);
		const sp = media.parseSpotifyLink(url);
		if (sp) {
			await this.reply(who.target, who.clid, '🛰 در حال آماده‌سازی اسپاتیفای…');
			const res = await media.spotifyResource(url);
			if (!res || !res.items || !res.items.length) return await this.reply(who.target, who.clid, FA.notFound(res && res.title ? res.title : arg));
			if (res.items.length === 1) return await this.resolveAndPlay(res.items[0], who);
			// playlist/album: play first, queue the rest
			this.store.set('queue', []);
			await this.resolveAndPlay(res.items[0], null);
			this.enqueueMany(res.items.slice(1));
			await this.reply(who.target, who.clid, '📻 «' + res.title + '» با ' + res.items.length + ' آهنگ شروع شد و بقیه در صف هستند.');
			return;
		}
		await this.resolveAndPlay({ id: 'url:' + url, title: urlTitle(url), artist: '', url, source: media.sourceOfUrl(url) }, who);
	}

	async cmdSoundCloud(arg, who) {
		if (!arg) return await this.reply(who.target, who.clid, 'مثل: !sc اسم آهنگ');
		await this.reply(who.target, who.clid, '🔎 دارم دنبال «' + arg + '» می‌گردم…');
		try {
			const results = await media.search(arg, 'soundcloud', 1);
			if (!results.length) return await this.reply(who.target, who.clid, FA.notFound(arg));
			const r = results[0];
			await this.resolveAndPlay({ id: r.id, title: r.title, artist: r.artist, url: r.url, cover: r.cover, source: 'soundcloud', duration: r.duration }, who);
		} catch (e) {
			await this.reply(who.target, who.clid, FA.notFound(arg));
		}
	}

	async cmdRadio(arg, who) {
		const radios = allRadios(this.store);
		if (!arg) {
			const lines = radios.map((r, i) => (i + 1) + '- ' + r.name).join(' | ');
			await this.reply(who.target, who.clid, FA.radioList + lines);
			return;
		}
		const radio = findRadio(arg, this.store);
		if (!radio) return await this.reply(who.target, who.clid, FA.radioNotFound(arg));
		this.state.lastRadioId = radio.id;
		const ok = await this.playNow({ id: 'radio:' + radio.id, title: radio.name, artist: 'رادیو', url: radio.url, source: 'radio', cover: null }, null);
		await this.reply(who.target, who.clid, ok ? FA.radioPlaying(radio.name) : ('پخش رادیو ناموفق بود: ' + (this.lastError || '')));
	}

	async cmdCome(who) {
		const policy = this.store.get('ts3.comePolicy') || 'all';
		if (policy === 'admin' && !this.isAdmin(who.uid)) {
			return await this.reply(who.target, who.clid, FA.comeDenied);
		}
		try {
			const ch = await this.engine.use('getuser', 'channel', 'byid', String(who.clid));
			const channelId = (ch && ch.value !== undefined) ? ch.value : ch;
			await this.engine.use('bot', 'move', String(channelId));
			await this.reply(who.target, who.clid, FA.comeOk);
		} catch (e) {
			await this.reply(who.target, who.clid, 'نتوانستم حرکت کنم: ' + e.message);
		}
	}

	async cmdSong(who) {
		try {
			const s = await this.engine.currentSong();
			if (!s) return await this.reply(who.target, who.clid, FA.songNone);
			const title = s.title || s.Title || 'unknown';
			const pos = fmtTime(parseDur(s.position != null ? s.position : s.Position));
			const len = fmtTime(parseDur(s.length != null ? s.length : s.Length));
			await this.reply(who.target, who.clid, FA.songNow(title, pos, len));
		} catch {
			await this.reply(who.target, who.clid, FA.songNone);
		}
	}

	async cmdQueue(who) {
		const q = this.store.get('queue') || [];
		if (!q.length) return await this.reply(who.target, who.clid, FA.queueEmpty);
		const lines = q.slice(0, 6).map((it, i) => (i + 1) + '- ' + it.title + (it.artist ? ' — ' + it.artist : ''));
		if (q.length > 6) lines.push('… و ' + (q.length - 6) + ' آهنگ دیگر');
		await this.reply(who.target, who.clid, FA.queueList(lines));
	}

	async cmdSeek(arg, who) {
		const sec = parseTime(arg);
		if (sec == null) return await this.reply(who.target, who.clid, 'مثل: !seek 90 یا !seek 1:30');
		await this.engine.use('seek', String(sec));
	}

	async cmdVolume(arg, who) {
		const v = parseInt(String(arg), 10);
		if (isNaN(v) || v < 0 || v > 100) return await this.reply(who.target, who.clid, FA.volumeHint);
		this.store.set('player.volume', v);
		await this.engine.use('volume', String(v));
		await this.reply(who.target, who.clid, FA.volumeSet(v));
		this.broadcast({ type: 'player', volume: v });
	}

	async togglePause(who) {
		try {
			await this.engine.use('pause');
		} catch {}
		this.broadcast({ type: 'song' });
	}
}

module.exports = { NovaBot, fmtTime };

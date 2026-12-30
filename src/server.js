// NOVA — TeamSpeak 3 Music Bot panel (entry point)
'use strict';
const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '3000', 10);
const DATA_DIR = process.env.NOVA_DATA_DIR || (fs.existsSync('/data') ? '/data' : path.join(__dirname, '..', 'data'));

const { Store } = require('./store');
const { Sessions } = require('./auth');
const { Engine } = require('./engine');
const { NovaBot } = require('./bot');
const { buildRoutes } = require('./routes');
const media = require('./media');

// ── bootstrap ──────────────────────────────────────────────────────
fs.mkdirSync(DATA_DIR, { recursive: true });
const store = new Store(DATA_DIR);
const sessions = new Sessions(store.getSecret(), () => store.get('sessionVersion') || 0);

const sseClients = new Set();
function broadcast(event) {
	const data = 'data: ' + JSON.stringify(event) + '\n\n';
	for (const res of sseClients) {
		try { res.write(data); } catch { sseClients.delete(res); }
	}
}

const chatLog = [];
function log(line) {
	const entry = { t: Date.now(), line: String(line).slice(0, 500) };
	chatLog.push(entry);
	if (chatLog.length > 300) chatLog.shift();
	console.log(line);
}

const engine = new Engine(store, log, broadcast);
const bot = new NovaBot(store, engine, broadcast, log);

// ── status polling loop (engine → panel state) ─────────────────────
let lastSongJson = null, lastVol = null, lastRadioTitle = null;
async function pollEngine() {
	if (!engine.proc) return;
	try {
		const b = await engine.botStatus();
		let changed = false;
		const song = await engine.currentSong();
		// live radio: enrich with the real ICY now-playing title + that track's cover art
		const cur = bot.state.current;
		if (cur && cur.source === 'radio' && cur.url && (bot.state.radioTitleAt || 0) < Date.now() - 10000) {
			bot.state.radioTitleAt = Date.now();
			try {
				const meta = await media.radioNowPlaying(cur.url);
				if (meta && meta.title) {
					if (meta.title !== lastRadioTitle) {
						lastRadioTitle = meta.title;
						cur.liveTitle = meta.title;
						changed = true;
					}
					// without this the hero/dock/3D sleeve had no artwork for radio
					const cover = await media.itunesCover(meta.title);
					if (cover && cover !== cur.cover) { cur.cover = cover; changed = true; }
					if (changed) broadcast({ type: 'song', song });
				}
			} catch {}
		}
		if (cur && cur.source !== 'radio') lastRadioTitle = null;
		const songKey = song ? JSON.stringify(song) : null;
		if (songKey !== lastSongJson) { lastSongJson = songKey; broadcast({ type: 'song', song }); changed = true; }
		const vol = await engine.volume();
		if (vol !== null && vol !== lastVol) { lastVol = vol; broadcast({ type: 'player', volume: vol }); }
		if (changed || b) broadcast({ type: 'status', status: engine.status });
	} catch {}
}
setInterval(pollEngine, 3000);
setTimeout(pollEngine, 1500);

// ── express app ────────────────────────────────────────────────────
const app = express();
app.disable('x-powered-by');

const { parseCookies } = require('./routes');
const api = express.Router();
api.use(buildRoutes({ store, engine, bot, sessions, log, broadcast, chatLog }));
// unknown API routes must answer JSON (not the SPA's index.html)
api.use((req, res) => res.status(404).json({ error: 'not_found' }));

app.use('/api', api);

// SSE stream
app.get('/events', (req, res) => {
	const token = parseCookies(req)['nova_session'];
	if (!sessions.verify(token)) { res.status(401).end(); return; }
	res.writeHead(200, {
		'Content-Type': 'text/event-stream',
		'Cache-Control': 'no-cache, no-transform',
		Connection: 'keep-alive',
		'X-Accel-Buffering': 'no',
	});
	res.write('data: ' + JSON.stringify({ type: 'hello' }) + '\n\n');
	sseClients.add(res);
	const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch {} }, 25000);
	req.on('close', () => { clearInterval(ping); sseClients.delete(res); });
});

// static panel — app code must always revalidate so a redeploy is picked up
// immediately (images / vendored three.js can stay cached)
const PUBLIC = path.join(__dirname, '..', 'public');
app.use(express.static(PUBLIC, {
	etag: true,
	lastModified: true,
	setHeaders(res, filePath) {
		const rel = path.relative(PUBLIC, filePath).replace(/\\/g, '/');
		if (rel.startsWith('vendor/') || /\.(png|jpe?g|webp|svg|ico|woff2?)$/i.test(rel)) {
			res.setHeader('Cache-Control', 'public, max-age=86400');
		} else {
			res.setHeader('Cache-Control', 'no-cache');
		}
	},
}));
app.get('*', (req, res) => res.sendFile(path.join(PUBLIC, 'index.html'), { headers: { 'Cache-Control': 'no-cache' } }));

// error guard
app.use((err, req, res, next) => {
	if (res.headersSent) return next(err);
	// malformed JSON body → 400 instead of a noisy 500
	if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
		return res.status(400).json({ error: 'bad_json' });
	}
	if (err && err.type === 'entity.too.large') {
		return res.status(413).json({ error: 'too_large' });
	}
	log('http error: ' + (err && err.message));
	res.status(500).json({ error: 'internal' });
});

app.listen(PORT, () => {
	log('NOVA panel listening on port ' + PORT);
	log('data dir: ' + DATA_DIR);
	if (!store.get('setupDone')) {
		log('');
		log('──────────────────────────────────────────────');
		log(' راه‌اندازی اولیه انجام نشده است.');
		log(' بعد از باز کردن پنل در مرورگر، کد زیر را وارد کنید:');
		log('──────────────────────────────────────────────');
	} else {
		// resume the engine after a panel/container restart
		engine.start();
	}
});

// graceful shutdown
for (const sig of ['SIGINT', 'SIGTERM']) {
	process.on(sig, () => {
		log('shutting down…');
		try { engine.stop(); } catch {}
		process.exit(0);
	});
}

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
const sessions = new Sessions(store.getSecret());

const sseClients = new Set();
function broadcast(event) {
	const data = 'data: ' + JSON.stringify(event) + '\n\n';
	for (const res of sseClients) {
		try { res.write(data); } catch {}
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
		// live radio: enrich with the real ICY now-playing title
		const cur = bot.state.current;
		if (cur && cur.source === 'radio' && cur.url && (bot.state.radioTitleAt || 0) < Date.now() - 10000) {
			bot.state.radioTitleAt = Date.now();
			try {
				const meta = await media.radioNowPlaying(cur.url);
				if (meta && meta.title && meta.title !== lastRadioTitle) {
					lastRadioTitle = meta.title;
					cur.liveTitle = meta.title;
					broadcast({ type: 'song', song });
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

// ── express app ────────────────────────────────────────────────────
const app = express();
app.disable('x-powered-by');

const { parseCookies } = require('./routes');
const api = express.Router();
api.use(buildRoutes({ store, engine, bot, sessions, log, broadcast, chatLog }));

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

// static panel
const PUBLIC = path.join(__dirname, '..', 'public');
app.use(express.static(PUBLIC, { maxAge: '1h' }));
app.get('*', (req, res) => res.sendFile(path.join(PUBLIC, 'index.html')));

// error guard
app.use((err, req, res, next) => {
	log('http error: ' + err.message);
	if (!res.headersSent) res.status(500).json({ error: 'internal' });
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

// keep the setup code visible in logs until claimed
(function announceSetup() {
	if (store.get('setupDone')) return;
	const code = process.env.NOVA_SETUP_CODE || ('(random — generated on first request, see below)');
	log('SETUP: کد فعال‌سازی: ' + code);
})();

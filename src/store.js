// NOVA — persistence layer (JSON files on the Railway volume)
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULTS = {
	setupDone: false,
	panelPasswordHash: null,
	panelPasswordSalt: null,
	sessionVersion: 0, // bumped on password change → old cookies stop working
	ts3: {
		host: '',
		port: '9987',
		serverPassword: '',
		adminUids: [],
		botName: 'NOVA',
		defaultChannel: '',
		comePolicy: 'all', // 'all' | 'admin'
	},
	queue: [], // [{ id, title, artist, url, source, cover, duration }]
	likes: [],
	playlists: [], // [{ id, name, items: [...] }]
	radioCustom: [], // [{ id, name, url }]
	stats: { plays: 0, bySource: {}, byTrack: {}, byRadio: {} },
	player: { volume: 50, repeat: 'off', shuffle: false },
};

class Store {
	constructor(dataDir) {
		this.dir = dataDir;
		this.file = path.join(dataDir, 'nova.json');
		this.secretFile = path.join(dataDir, 'secret.key');
		fs.mkdirSync(dataDir, { recursive: true });
		this.data = this._load();
	}

	_load() {
		try {
			const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
			return this._merge(structuredCloneSafe(DEFAULTS), raw);
		} catch (e) {
			// keep a copy of a corrupt data file instead of silently overwriting it
			if (e && e.code !== 'ENOENT' && fs.existsSync(this.file)) {
				try { fs.copyFileSync(this.file, this.file + '.corrupt-' + Date.now()); } catch {}
			}
			return structuredCloneSafe(DEFAULTS);
		}
	}

	_merge(base, over) {
		for (const k of Object.keys(over || {})) {
			if (over[k] && typeof over[k] === 'object' && !Array.isArray(over[k]) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
				this._merge(base[k], over[k]);
			} else {
				base[k] = over[k];
			}
		}
		return base;
	}

	save() {
		const tmp = this.file + '.tmp';
		fs.writeFileSync(tmp, JSON.stringify(this.data, null, 1));
		fs.renameSync(tmp, this.file);
	}

	// Random secret for session cookie signing — persisted so logins survive restarts.
	getSecret() {
		try {
			return fs.readFileSync(this.secretFile, 'utf8').trim();
		} catch {
			const s = crypto.randomBytes(32).toString('hex');
			fs.writeFileSync(this.secretFile, s, { mode: 0o600 });
			return s;
		}
	}

	get(p) {
		return p.split('.').reduce((o, k) => (o == null ? o : o[k]), this.data);
	}

	set(p, v) {
		const parts = p.split('.');
		let o = this.data;
		for (let i = 0; i < parts.length - 1; i++) {
			if (typeof o[parts[i]] !== 'object' || o[parts[i]] === null) o[parts[i]] = {};
			o = o[parts[i]];
		}
		o[parts[parts.length - 1]] = v;
		this.save();
	}
}

function structuredCloneSafe(o) { return JSON.parse(JSON.stringify(o)); }

module.exports = { Store, DEFAULTS };

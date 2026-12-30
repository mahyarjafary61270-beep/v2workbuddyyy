// NOVA — panel authentication (scrypt password + signed cookie)
'use strict';
const crypto = require('crypto');

function hashPassword(password, salt) {
	salt = salt || crypto.randomBytes(16).toString('hex');
	const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
	return { salt, hash };
}

function verifyPassword(password, salt, expectedHash) {
	if (!salt || !expectedHash) return false;
	const { hash } = hashPassword(password, salt);
	const a = Buffer.from(hash, 'hex');
	const b = Buffer.from(expectedHash, 'hex');
	return a.length === b.length && crypto.timingSafeEqual(a, b);
}

class Sessions {
	// versionFn returns the current session version (bumped when the panel
	// password changes). Tokens minted under an older version are rejected,
	// which logs out every other browser that still holds the old password.
	constructor(secret, versionFn) {
		this.secret = secret;
		this.versionFn = versionFn || (() => 0);
	}

	sign(payload) {
		const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
		const mac = crypto.createHmac('sha256', this.secret).update(body).digest('base64url');
		return body + '.' + mac;
	}

	verify(token) {
		if (!token || typeof token !== 'string') return null;
		const dot = token.lastIndexOf('.');
		if (dot < 0) return null;
		const body = token.slice(0, dot);
		const mac = token.slice(dot + 1);
		const expect = crypto.createHmac('sha256', this.secret).update(body).digest('base64url');
		const a = Buffer.from(mac);
		const b = Buffer.from(expect);
		if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
		try {
			const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
			if (!payload.exp || Date.now() > payload.exp) return null;
			if ((payload.v || 0) !== this.versionFn()) return null;
			return payload;
		} catch {
			return null;
		}
	}

	create() {
		return this.sign({ t: 'admin', v: this.versionFn(), exp: Date.now() + 1000 * 60 * 60 * 24 * 30 });
	}
}

module.exports = { hashPassword, verifyPassword, Sessions };

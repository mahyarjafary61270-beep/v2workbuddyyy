'use strict';
// Run: node --test tests/password.test.cjs
// Integration test for changing the panel password: the current password is
// required, the new one must be long enough and different, and every session
// minted before the change stops working (the changing browser stays logged in).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const express = require('express');
const { Store } = require('../src/store');
const { Sessions, hashPassword } = require('../src/auth');
const { buildRoutes } = require('../src/routes');

let dir, server, base, firstCookie, secondCookie;

before(async () => {
	dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nova-password-'));
	const store = new Store(dir);
	// a finished setup with a known password — no engine involved
	const { salt, hash } = hashPassword('old-pass-123');
	store.set('panelPasswordSalt', salt);
	store.set('panelPasswordHash', hash);
	store.set('ts3.host', 'ts3.example.test');
	store.set('setupDone', true);

	const sessions = new Sessions(store.getSecret(), () => store.get('sessionVersion') || 0);
	const app = express();
	app.use('/api', buildRoutes({
		store,
		sessions,
		engine: { status: {}, relayKey: 'test-relay-key' },
		bot: { state: {} }, // /state reads bot.state.connected
		log: () => {},
		broadcast: () => {},
		chatLog: [],
	}));
	// surface route exceptions instead of letting Express answer a bare 500
	app.use((err, req, res, next) => { console.error('route error:', err); res.status(500).json({ error: String(err && err.message) }); });
	server = app.listen(0, '127.0.0.1');
	await new Promise((res) => server.once('listening', res));
	base = 'http://127.0.0.1:' + server.address().port + '/api';

	// two independent browsers, both logged in with the old password
	firstCookie = (await login('old-pass-123')).cookie;
	secondCookie = (await login('old-pass-123')).cookie;
});

after(async () => {
	await new Promise((res) => server.close(res));
	fs.rmSync(dir, { recursive: true, force: true });
});

// POST /api/login and return { status, cookie } where cookie is a
// "nova_session=..." header value (or null when the login was refused).
async function login(password) {
	const res = await fetch(base + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
	const raw = res.headers.get('set-cookie') || '';
	const m = /nova_session=([^;]*)/.exec(raw);
	return { status: res.status, cookie: m ? 'nova_session=' + m[1] : null };
}

async function changePassword(current, next, cookie) {
	return fetch(base + '/password', {
		method: 'POST',
		redirect: 'manual',
		headers: { 'Content-Type': 'application/json', Cookie: cookie || '' },
		body: JSON.stringify({ current, next }),
	});
}

async function stateStatus(cookie) {
	const res = await fetch(base + '/state', { headers: { Cookie: cookie || '' } });
	return res.status;
}

test('unauthenticated callers cannot reach the password route', async () => {
	const res = await changePassword('old-pass-123', 'new-pass-456', null);
	assert.equal(res.status, 401);
});

test('wrong current password is rejected and changes nothing', async () => {
	const res = await changePassword('wrong-pass', 'new-pass-456', firstCookie);
	assert.equal(res.status, 403);
	assert.equal((await login('old-pass-123')).status, 200);
});

test('short or identical new passwords are rejected', async () => {
	assert.equal((await changePassword('old-pass-123', '123', firstCookie)).status, 400);
	assert.equal((await changePassword('old-pass-123', 'old-pass-123', firstCookie)).status, 400);
	assert.equal((await login('old-pass-123')).status, 200);
});

test('a real change logs out other sessions and keeps the changing one', async () => {
	const res = await changePassword('old-pass-123', 'new-pass-456', firstCookie);
	assert.equal(res.status, 200);

	// the response hands the changing browser a fresh cookie
	const m = /nova_session=([^;]*)/.exec(res.headers.get('set-cookie') || '');
	assert.ok(m, 'expected a fresh session cookie');
	firstCookie = 'nova_session=' + m[1];

	// old password no longer works, new one does
	assert.equal((await login('old-pass-123')).status, 403);
	assert.equal((await login('new-pass-456')).status, 200);

	// the other browser's cookie was minted before the change → dead
	assert.equal(await stateStatus(secondCookie), 401);
	// the changing browser is still logged in
	assert.equal(await stateStatus(firstCookie), 200);
});

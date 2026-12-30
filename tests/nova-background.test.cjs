'use strict';
// Run: node --test tests/nova-background.test.cjs
// Visual smoke tests (isolated fixture APIs, no TS3 engine/data touched):
// node tests/nova-background.test.cjs --preview
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'public/nova-background.js'), 'utf8');

function environment(options = {}) {
  class Target {
    constructor() { this.events = new Map(); this.dataset = {}; this.children = []; }
    addEventListener(type, fn) { if (!this.events.has(type)) this.events.set(type, new Set()); this.events.get(type).add(fn); }
    removeEventListener(type, fn) { this.events.get(type)?.delete(fn); }
    fire(type, detail = {}) { for (const fn of [...(this.events.get(type) || [])]) fn(detail); }
    appendChild(child) { this.children.push(child); child.parent = this; }
    setAttribute() {}
    remove() { this.parent.children = this.parent.children.filter(c => c !== this); }
  }
  class Vector3 { constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); } set(x, y, z) { this.x = x; this.y = y; this.z = z; } }
  class Color {
    constructor(hex = '#000000') { const n = parseInt(hex.slice(1), 16); this.r = (n >> 16) / 255; this.g = ((n >> 8) & 255) / 255; this.b = (n & 255) / 255; }
    copy(c) { Object.assign(this, c); return this; }
    lerp(c, v) { for (const k of ['r', 'g', 'b']) this[k] += (c[k] - this[k]) * v; return this; }
  }
  const geometries = [], materials = [], renderers = [];
  class BufferGeometry {
    constructor() { this.attributes = {}; geometries.push(this); }
    setAttribute(k, v) { this.attributes[k] = v; }
    dispose() { this.disposed = true; }
  }
  class BufferAttribute { constructor(array, size) { this.array = array; this.itemSize = size; } setUsage(v) { this.usage = v; return this; } }
  class ShaderMaterial { constructor(config) { Object.assign(this, config); materials.push(this); } dispose() { this.disposed = true; } }
  class Scene { add(p) { this.particles = p; } }
  class PerspectiveCamera { constructor() { this.position = new Vector3(); } updateProjectionMatrix() {} lookAt(p) { this.target = p; } }
  class Points { constructor(geometry, material) { this.geometry = geometry; this.material = material; } }
  class WebGLRenderer {
    constructor(config) { if (options.noWebGL) throw new Error('Unavailable'); this.config = config; this.domElement = new Target(); this.info = { render: { calls: 0 } }; renderers.push(this); }
    setClearColor(color) { this.clearColor = color; }
    setPixelRatio(v) { this.ratio = v; }
    getPixelRatio() { return this.ratio; }
    setSize(w, h) { this.size = [w, h]; }
    render() { if (options.renderError) throw new Error('GPU failure'); this.info.render.calls = 1; }
    dispose() { this.disposed = true; }
  }
  const window = new Target(), document = new Target(), host = new Target();
  const reduced = new Target(), coarse = new Target(), connection = new Target();
  reduced.matches = !!options.reduced; coarse.matches = !!options.coarse; connection.saveData = !!options.saveData;
  window.innerWidth = options.width || 1440; window.innerHeight = options.height || 900; window.devicePixelRatio = options.dpr || 2;
  window.matchMedia = q => q.includes('reduced-motion') ? reduced : coarse;
  document.hidden = false; document.getElementById = () => options.noHost ? null : host;
  const navigator = { connection, deviceMemory: options.memory || 8, hardwareConcurrency: options.cores || 8 };
  const queue = new Map(); let now = 0, id = 0;
  const requestAnimationFrame = fn => { queue.set(++id, fn); return id; };
  const cancelAnimationFrame = key => queue.delete(key);
  const THREE = { Vector3, Color, BufferGeometry, BufferAttribute, ShaderMaterial, Scene, PerspectiveCamera, Points, WebGLRenderer, DynamicDrawUsage: 35048 };
  const context = vm.createContext({ window, document, navigator, THREE, Float32Array, Uint8Array, requestAnimationFrame, cancelAnimationFrame });
  const code = source.replace("import * as THREE from 'three';", '');
  vm.runInContext(code, context);
  function step(delta = 34) { now += delta; const jobs = [...queue.values()]; queue.clear(); jobs.forEach(fn => fn(now)); }
  function advance(n = 30, delta = 34) { for (let i = 0; i < n; i++) step(delta); }
  return { window, document, host, reduced, coarse, connection, queue, geometries, materials, renderers, step, advance, context, code, get api() { return window.NovaBG; } };
}

if (!process.argv.includes('--preview')) {
  const test = require('node:test');
  test('official source attribution and core wave identity remain intact', () => {
    assert.match(source, /https:\/\/threejs.org\/examples\/webgl_points_waves.html/);
    assert.match(source, /Math.sin\(\(ix \+ phase\) \* 0.3\)/);
    assert.match(source, /Math.sin\(\(iy \+ phase\) \* 0.5\)/);
    assert.match(source, /300.0 \/ max/);
    assert.doesNotMatch(source, /new THREE\.(EffectComposer|Mesh|Audio)|new (AudioContext|Audio)|getUserMedia|\.connect\(|\.disconnect\(/);
  });
  test('desktop: one point grid, one draw, deep black, capped resolution', () => {
    const e = environment(); e.advance();
    const s = e.api.getStats();
    assert.equal(s.points, 2500); assert.equal(s.drawCalls, 1); assert.equal(s.fps, 30); assert.equal(s.pixelRatio, 1.25);
    assert.equal(e.renderers[0].clearColor, 0x020403);
    assert.equal(e.renderers[0].config.powerPreference, 'low-power');
    const g = e.geometries[0];
    for (let j = 0; j < 2500; j++) {
      const ix = Math.floor(j / 50), iy = j % 50;
      assert.ok(Math.abs(g.attributes.position.array[j * 3 + 1] - (Math.sin((ix + s.phase) * 0.3) * 50 + Math.sin((iy + s.phase) * 0.5) * 50)) < 0.001);
      assert.ok(g.attributes.scale.array[j] >= 2 && g.attributes.scale.array[j] <= 14.8);
      assert.ok(g.attributes.pointColor.array[j * 3 + 1] > g.attributes.pointColor.array[j * 3]);
    }
  });
  test('cinematic phase is elapsed-time based, not display-refresh based', () => {
    const a = environment(), b = environment(); a.advance(60, 17); b.advance(30, 34);
    assert.ok(Math.abs(a.api.getStats().phase - b.api.getStats().phase) < 0.03);
    assert.ok(a.api.getStats().phase < 1);
  });
  test('mobile/coarse pointer has lower density and no touch-camera movement', () => {
    const e = environment({ width: 390, height: 844, coarse: true }); e.advance();
    const s = e.api.getStats(); assert.equal(s.points, 1152); assert.equal(s.pixelRatio, 1); assert.equal(s.camera.z, 1550);
    e.document.fire('pointermove', { clientX: 390, clientY: 0, pointerType: 'touch' }); e.advance();
    assert.equal(e.api.getStats().camera.x, 0);
  });
  test('economical hardware/data saver selects 672 points, 20 fps, DPR .75', () => {
    for (const settings of [{ memory: 2 }, { cores: 2 }, { saveData: true }]) {
      const e = environment(settings); e.step(); const s = e.api.getStats();
      assert.equal(s.points, 672); assert.equal(s.fps, 20); assert.equal(s.pixelRatio, 0.75);
    }
  });
  test('large screens respect the 2.2M-pixel framebuffer budget', () => {
    const e = environment({ width: 3840, height: 2160, dpr: 3 });
    assert.ok(3840 * 2160 * e.api.getStats().pixelRatio ** 2 <= 2200001);
  });
  test('resize disposes the old grid without duplicating canvas/renderer', () => {
    const e = environment(); e.window.innerWidth = 390; e.window.fire('resize');
    assert.equal(e.api.getStats().points, 1152); assert.ok(e.geometries[0].disposed);
    assert.equal(e.host.children.length, 1); assert.equal(e.renderers.length, 1); assert.equal(e.queue.size, 1);
  });
  test('mouse parallax is damped, bounded and resets on leave', () => {
    const e = environment(); e.advance();
    e.document.fire('pointermove', { clientX: 1440, clientY: 0, pointerType: 'mouse', isPrimary: true }); e.advance(60);
    const s = e.api.getStats(); assert.ok(s.camera.x > 0 && s.camera.x <= 55); assert.ok(s.camera.y > 420 && s.camera.y <= 448);
    e.document.fire('pointerleave'); e.advance(60); assert.ok(e.api.getStats().camera.x < 2);
  });
  test('hidden pages stop and resume a single loop without a phase jump', () => {
    const e = environment(); e.advance(); const before = e.api.getStats();
    e.document.hidden = true; e.document.fire('visibilitychange'); e.advance(20, 1000);
    assert.equal(e.queue.size, 0); assert.equal(e.api.getStats().frames, before.frames);
    e.document.hidden = false; e.document.fire('visibilitychange'); e.step();
    assert.equal(e.queue.size, 1); assert.ok(e.api.getStats().phase - before.phase < 0.03);
  });
  test('reduced motion keeps a slow wave at 24 fps; no parallax or audio response', () => {
    const e = environment({ reduced: true }); e.step(1000 / 24);
    assert.equal(e.api.getStats().state, 'running'); assert.equal(e.queue.size, 1);
    e.advance(29, 1000 / 24); assert.equal(e.api.getStats().frames, 30);
    const soft = e.api.getStats(); assert.equal(soft.fps, 24); assert.equal(soft.motionScale, 0.24);
    assert.ok(soft.phase > 0.2 && soft.phase < 0.4);
    e.document.fire('pointermove', { clientX: 1440, clientY: 0, pointerType: 'mouse', isPrimary: true });
    const node = { frequencyBinCount: 32, getByteFrequencyData(b) { b.fill(255); } };
    e.api.setAnalyser(node); e.api.setPlaying(true); e.advance(30, 1000 / 24);
    const s = e.api.getStats(); assert.equal(s.camera.x, 0); assert.equal(s.energy, 0);
    e.reduced.matches = false; e.reduced.fire('change'); e.advance();
    assert.equal(e.queue.size, 1); assert.equal(e.api.getStats().fps, 30); assert.equal(e.api.getStats().motionScale, 0.75);
    e.reduced.matches = true; e.reduced.fire('change'); assert.equal(e.queue.size, 1); assert.equal(e.api.getStats().fps, 24);
  });
  test('analyzer is opt-in, read-only, smoothed, gated on playback and detaches safely', () => {
    const e = environment(); let reads = 0;
    const node = { frequencyBinCount: 128, context: { state: 'running' }, getByteFrequencyData(b) { reads++; b.fill(255); } };
    assert.equal(e.api.setAnalyser({}), false); assert.equal(e.api.setAnalyser(node), true);
    e.advance(); assert.equal(reads, 0); assert.equal(e.api.getStats().energy, 0);
    e.window.fire('nova:playing', { detail: true }); e.advance(); assert.ok(reads > 0); assert.ok(e.api.getStats().energy > 0.8);
    e.window.fire('nova:playing', { detail: false }); e.advance(90); assert.ok(e.api.getStats().energy < 0.001);
    assert.equal(e.api.setAnalyser(null), true); assert.equal(e.api.getStats().analyserAttached, false);
  });
  test('analyzer FFT changes and errors never interrupt the background/player', () => {
    const e = environment(); const node = { frequencyBinCount: 32, getByteFrequencyData(b) { b.fill(60); } };
    e.api.setPlaying(true); e.window.fire('nova:analyser', { detail: node }); e.advance();
    node.frequencyBinCount = 64; e.advance(); assert.equal(e.api.getStats().state, 'running');
    node.getByteFrequencyData = () => { throw new Error('Detached'); }; e.advance();
    assert.equal(e.api.getStats().analyserAttached, false); assert.equal(e.api.getStats().state, 'running');
  });
  test('WebGL context loss stops rendering and restoration resumes', () => {
    const e = environment(); e.advance(); let prevented = false;
    const c = e.renderers[0].domElement;
    c.fire('webglcontextlost', { preventDefault() { prevented = true; } });
    assert.ok(prevented); assert.equal(e.queue.size, 0); assert.equal(e.api.getStats().state, 'context-lost');
    c.fire('webglcontextrestored'); e.advance(); assert.equal(e.api.getStats().state, 'running'); assert.equal(e.queue.size, 1);
  });
  test('bfcache suspends/resumes; normal page exit releases all owned resources', () => {
    const e = environment(); e.advance();
    e.window.fire('pagehide', { persisted: true }); assert.equal(e.queue.size, 0); assert.ok(e.api);
    e.window.fire('pageshow'); e.step(); assert.equal(e.queue.size, 1);
    const api = e.api; e.window.fire('pagehide', { persisted: false });
    assert.equal(e.api, undefined); assert.equal(e.queue.size, 0); assert.equal(e.host.children.length, 0);
    assert.ok(e.geometries.at(-1).disposed && e.materials[0].disposed && e.renderers[0].disposed);
    assert.ok([...e.window.events.values()].every(s => s.size === 0)); api.dispose(); assert.equal(api.setAnalyser(null), false);
  });
  test('repeated module execution does not duplicate the shared background', () => {
    const e = environment(); vm.runInContext('{' + e.code + '}', e.context);
    assert.equal(e.renderers.length, 1); assert.equal(e.host.children.length, 1); assert.equal(e.queue.size, 1);
  });
  test('WebGL unavailable or rendering failure preserves usable dark UI', () => {
    const e = environment({ noWebGL: true }); assert.equal(e.host.dataset.state, 'unavailable'); assert.equal(e.api, undefined);
    const f = environment({ renderError: true }); f.step(); assert.equal(f.host.dataset.state, 'unavailable'); assert.equal(f.queue.size, 0);
    assert.equal(environment({ noHost: true }).renderers.length, 0);
  });
  test('sustained slow frames downgrade once, without a duplicate loop', () => {
    const e = environment(); e.advance(60, 90); const s = e.api.getStats();
    assert.ok(s.downgraded); assert.equal(s.fps, 20); assert.equal(s.pixelRatio, 0.75); assert.equal(e.queue.size, 1);
  });
  test('HTML integration is shared and pointer-transparent; UI layout selectors untouched', () => {
    const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
    const css = fs.readFileSync(path.join(root, 'public/style.css'), 'utf8');
    assert.equal((html.match(/id="nova-background"/g) || []).length, 1);
    assert.ok(html.indexOf('id="nova-background"') < html.indexOf('id="view-login"'));
    assert.match(html, /type="module" src="\/nova-background.js\?v=2"/);
    assert.match(css, /#nova-background \{[^}]*z-index: -1; pointer-events: none;/s);
  });
} else {
  preview();
}

async function browserChecks() {
  const results = [], errors = window.__novaTestErrors || [];
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (name, ok, detail = '') => results.push({ name, passed: !!ok, detail });
  window.addEventListener('error', e => errors.push(e.message));
  // Wait for an actually visible browser frame, rather than mistaking an
  // inactive preview tab or initial font loading for a rendering failure.
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await wait(120);
  const bg = window.NovaBG, canvas = document.querySelector('#nova-background canvas');
  check('Shared background initialized with WebGL', bg && canvas && bg.getStats().drawCalls === 1);
  if (bg) {
    const s = bg.getStats();     check('Viewport-appropriate density, frame cap and DPR', s.points === (s.mobile ? 1152 : 2500) && s.fps === (s.reducedMotion ? 24 : 30) && s.pixelRatio <= 1.25, JSON.stringify(s));
    const frames = s.frames; await wait(1000); const advanced = bg.getStats().frames - frames;
    check('Wave animates within frame budget (including reduced motion)', advanced > 0 && advanced <= (s.reducedMotion ? 26 : 32), 'frames over 1s=' + advanced);
    const wrapper = document.getElementById('nova-background');
    check('UI background cannot intercept clicks', getComputedStyle(wrapper).pointerEvents === 'none');
    const tabs = [...document.querySelectorAll('#tabs .tab')];
    for (const tab of tabs) {
      tab.click(); await wait(60);
      check('Persistent wave on tab ' + tab.dataset.tab, document.querySelector('#nova-background canvas') === canvas && !document.querySelector('[data-page="' + tab.dataset.tab + '"]').hidden);
    }
    tabs[0].click();
    const rect = document.getElementById('ctl-pause').getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    check('Player remains hit-testable above canvas', hit && hit.closest('#ctl-pause'));
    const originalBG = wrapper.style.display;
    wrapper.style.display = 'none';
    const baseline = [...document.querySelectorAll('.player-card,.queue-card,.topbar,.dock')].map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    wrapper.style.display = originalBG;
    const after = [...document.querySelectorAll('.player-card,.queue-card,.topbar,.dock')].map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    check('Background does not change layout geometry', JSON.stringify(baseline) === JSON.stringify(after));
    document.dispatchEvent(new PointerEvent('pointermove', { clientX: innerWidth, clientY: 0, pointerType: 'mouse', isPrimary: true }));
    await wait(400); check(s.reducedMotion || s.mobile ? 'Reduced motion/mobile disables parallax' : 'Subtle camera parallax', s.reducedMotion || s.mobile ? bg.getStats().camera.x === 0 : bg.getStats().camera.x > 0 && bg.getStats().camera.x <= 55);
    for (const view of ['login', 'wizard', 'app']) {
      window.showView(view); check('Persistent shared canvas on ' + view, document.querySelector('#nova-background canvas') === canvas && !document.getElementById('view-' + view).hidden);
    }
    // Local fixture control endpoint records commands; it cannot reach a TS3 engine.
    document.getElementById('dock-pause').click(); await wait(200);
    const commands = await fetch('/__commands').then(r => r.json());
    check('Dock still proxies the existing pause API', commands.some(c => c.action === 'pause'));
    const gl = canvas.getContext('webgl2');
    if (gl) {
      // Observe the actual point draw synchronously, before the browser clears
      // a preserveDrawingBuffer:false frame. Never change production rendering.
      const pixels = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      const draw = gl.drawArrays;
      let green = 0;
      gl.drawArrays = function (...args) {
        const result = draw.apply(this, args);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let count = 0;
        for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 1] > pixels[i] + 10 && pixels[i + 1] > 30) count++;
        green = Math.max(green, count);
        return result;
      };
      await wait(300);
      gl.drawArrays = draw;
      check('Actual framebuffer contains green wave points', green > 50, 'green pixels=' + green);
    }
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'width:390px;height:844px;position:absolute;left:0;top:0;visibility:hidden;border:0';
    iframe.src = '/?fixture=mobile&motion=full';
    const mobileLoaded = new Promise(resolve => iframe.addEventListener('load', resolve, { once: true }));
    document.body.appendChild(iframe); await mobileLoaded; await wait(600);
    const mobile = iframe.contentWindow.NovaBG;
    check('Real 390px mobile viewport uses lower density', mobile && mobile.getStats().points === 1152 && mobile.getStats().pixelRatio <= 1, mobile ? JSON.stringify(mobile.getStats()) : 'not initialized');
    check('Mobile viewport has no horizontal overflow', iframe.contentDocument.documentElement.scrollWidth <= 390);
    iframe.remove();
    const desktopFrame = document.createElement('iframe');
    desktopFrame.style.cssText = 'width:1440px;height:900px;position:absolute;left:0;top:0;visibility:hidden;border:0';
    desktopFrame.src = '/?fixture=desktop&motion=full';
    const desktopLoaded = new Promise(resolve => desktopFrame.addEventListener('load', resolve, { once: true }));
    document.body.appendChild(desktopFrame); await desktopLoaded; await wait(600);
    const dw = desktopFrame.contentWindow, desktop = dw.NovaBG;
    check('Real 1440px desktop viewport uses 2500 points', desktop && desktop.getStats().points === 2500 && desktop.getStats().drawCalls === 1, desktop ? JSON.stringify(desktop.getStats()) : 'not initialized');
    dw.document.dispatchEvent(new dw.PointerEvent('pointermove', { clientX: 1440, clientY: 0, pointerType: 'mouse', isPrimary: true }));
    await wait(400);
    check('Real desktop mouse parallax stays subtle', desktop && desktop.getStats().camera.x > 0 && desktop.getStats().camera.x <= 55);
    desktopFrame.remove();
  }
  check('No uncaught errors during smoke checks', errors.length === 0, errors.join('; '));
  const report = { run: new URLSearchParams(location.search).get('run'), passed: results.filter(r => r.passed).length, total: results.length, results, errors };
  await fetch('/__results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(report) });
  const output = document.createElement('pre'); output.id = 'nova-test-results';
  output.style.cssText = 'position:fixed;bottom:0;left:0;z-index:100000;background:#020403;color:#aaffcc;margin:0;padding:6px;font:11px monospace;max-height:140px;overflow:auto';
  output.textContent = 'NOVA browser checks: ' + report.passed + '/' + report.total + '\n' + results.map(r => (r.passed ? 'PASS ' : 'FAIL ') + r.name).join('\n');
  document.body.appendChild(output);
}

function preview() {
  const express = require('express'), app = express();
  let report = null;
  const commands = [], waiting = new Set();
  app.use(express.json());
  app.get('/__results', (req, res) => {
    if (!req.query.wait || report) return res.json(report || { state: 'waiting' });
    waiting.add(res);
    const timeout = setTimeout(() => { waiting.delete(res); res.status(408).json({ state: 'timed-out' }); }, 60000);
    req.on('close', () => { clearTimeout(timeout); waiting.delete(res); });
  });
  app.post('/__results', (req, res) => {
    report = req.body;
    for (const client of waiting) client.json(report);
    waiting.clear();
    console.log('BROWSER_RESULT ' + JSON.stringify(report)); res.json({ ok: true });
  });
  app.get('/__commands', (req, res) => res.json(commands));
  app.get('/api/status', (req, res) => res.json({ setupDone: true, authed: true }));
  app.get('/api/state', (req, res) => res.json({ config: { host: 'preview.local', port: 9987, botName: 'NOVA' }, engine: { engine: 'stopped', bot: 'disconnected' }, connected: false, song: { title: 'NOVA — Points Waves Preview', artist: 'Local validation fixture', cover: '/assets/logo.png' }, player: { shuffle: false, repeat: 'off' }, queue: [], listeners: [], stats: {}, radios: [], playlists: [], likes: [] }));
  app.get('/api/radio/meta', (req, res) => res.json({ meta: {} }));
  app.post('/api/control', (req, res) => { commands.push(req.body); res.json({ ok: true }); });
  app.use('/api', (req, res) => res.json({ ok: true, items: [] }));
  app.get('/events', (req, res) => { res.setHeader('Content-Type', 'text/event-stream'); res.write('data: {"type":"hello"}\n\n'); req.on('close', () => res.end()); });
  app.get('/__viewport', (req, res) => {
    const mobile = req.query.mode === 'mobile';
    const width = mobile ? 390 : 1440, height = mobile ? 844 : 900;
    res.type('html').send('<!doctype html><title>NOVA viewport validation</title><body style="margin:0;background:#020403"><iframe title="NOVA ' + width + 'px viewport" src="/?motion=full" style="border:0;width:' + width + 'px;height:' + height + 'px;transform-origin:top left;' + (mobile ? '' : 'transform:scale(.55)') + '"></iframe>');
  });
  app.get('/', (req, res) => {
    let html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
    if (req.query.motion === 'full') {
      // This IAB has reduced motion enabled; emulate a normal-motion preference
      // in the fixture only, before the real modules initialize.
      html = html.replace('<head>', '<head><script>const nativeMatchMedia=window.matchMedia.bind(window);window.matchMedia=function(q){const m=nativeMatchMedia(q);if(q.includes("prefers-reduced-motion"))Object.defineProperty(m,"matches",{value:false,configurable:true});return m;};</script>');
    }
    if (req.query.check) {
      // Read the smoke function afresh so fixture fixes do not restart servers.
      const testSource = fs.readFileSync(__filename, 'utf8');
      const checks = testSource.slice(testSource.indexOf('async function browserChecks()'), testSource.indexOf('\nfunction preview()'));
      html = html.replace('<head>', '<head><script>window.__novaTestErrors=[];window.addEventListener("error",e=>window.__novaTestErrors.push(e.message));const nativeConsoleError=console.error.bind(console);console.error=function(...a){window.__novaTestErrors.push(a.map(String).join(" "));nativeConsoleError(...a);};</script>');
      html = html.replace('</body>', '<script>window.addEventListener("load", ' + checks + ');</script></body>');
    }
    res.type('html').send(html);
  });
  app.use(express.static(path.join(root, 'public')));
  const server = app.listen(0, '127.0.0.1', () => console.log('NOVA_VALIDATION_URL http://127.0.0.1:' + server.address().port));
}

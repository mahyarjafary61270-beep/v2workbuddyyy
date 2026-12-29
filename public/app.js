/* NOVA — panel SPA */
'use strict';

const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const fa = (x) => String(x).replace(/\d/g, (d) => FA_DIGITS[d]);
const faTime = (sec) => {
  sec = Math.max(0, Math.round(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
};
// engine TimeSpan comes as "h:mm:ss" / "m:ss" strings
const parseDur = (v) => {
  if (v == null) return 0;
  if (typeof v === 'number') return v;
  const parts = String(v).split(':').map(Number);
  if (parts.some(isNaN)) return 0;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const ICON = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.6v12.8a1 1 0 0 0 1.53.85l10.1-6.4a1 1 0 0 0 0-1.7L9.53 4.75A1 1 0 0 0 8 5.6Z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="3.6" height="14" rx="1.2" fill="currentColor"/><rect x="13.9" y="5" width="3.6" height="14" rx="1.2" fill="currentColor"/></svg>',
  repeatAll: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2.5 20.5 6 17 9.5"/><path d="M3.5 12V9a3 3 0 0 1 3-3h14"/><path d="M7 21.5 3.5 18 7 14.5"/><path d="M20.5 12v3a3 3 0 0 1-3 3h-14"/></svg>',
  repeatOne: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2.5 20.5 6 17 9.5"/><path d="M3.5 12V9a3 3 0 0 1 3-3h14"/><path d="M7 21.5 3.5 18 7 14.5"/><path d="M20.5 12v3a3 3 0 0 1-3 3h-14"/><path d="M11.2 10.6 12.6 9.6V14" stroke-width="2"/></svg>',
};

// Only touch the DOM when the generated markup actually changed. Without this the
// 3s state refresh would rebuild lists/cards constantly (killing hover states,
// 3D tilt and entrance animations, and wasting layout work).
function setHTML(el, html) {
  if (!el || el._novaHtml === html) return false;
  el._novaHtml = html;
  el.innerHTML = html;
  return true;
}

async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || ('خطای ' + res.status));
  return j;
}

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(t._tm);
  t._tm = setTimeout(() => { t.hidden = true; }, 3200);
}

/* ─────────────────────────── state ─────────────────────────── */
const S = {
  view: null,
  state: null,          // /api/state payload
  song: null,           // engine song {title, position, length, paused}
  songAt: 0,
  engineLog: [],
  chatLog: [],
  searchTab: 'soundcloud',
  searchResults: [],
  radioMeta: {},
  radioCover: {},       // artwork frozen per station when the radio tab is revealed
  radioMetaAskAt: 0,
  radioRevealed: false, // entrance animation already played (never plays again)
  radioRevealing: false,
  radioTimer: null,
  radioSigDef: null,
  radioSigCus: null,
  activePlaylist: null,
};

/* ─────────────────────────── boot ─────────────────────────── */
async function boot() {
  try {
    const st = await api('/status');
    if (!st.setupDone) return showView('wizard');
    if (!st.authed) return showView('login');
    return enterApp();
  } catch {
    showView('login');
  }
}

function showView(name) {
  for (const id of ['view-login', 'view-wizard', 'view-app']) $('#' + id).hidden = true;
  $('#view-' + name).hidden = false;
  document.body.dataset.view = name;
  if (name === 'app') startSSE();
}

/* ─────────────────────────── login ─────────────────────────── */
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#login-error').hidden = true;
  try {
    await api('/login', { method: 'POST', body: { password: $('#login-pass').value } });
    enterApp();
  } catch (err) {
    $('#login-error').textContent = err.message === 'bad_password' ? 'رمز اشتباه است.' : err.message;
    $('#login-error').hidden = false;
  }
});
$('#logout-btn').addEventListener('click', async () => {
  await api('/logout', { method: 'POST' });
  location.reload();
});

/* ─────────────────────────── wizard ─────────────────────────── */
let wizStep = 1;
function wizGo(n) {
  wizStep = n;
  $$('.wizard-page').forEach((p) => { p.hidden = p.dataset.p !== String(n); });
  $$('.ws').forEach((s) => s.classList.toggle('active', +s.dataset.s === n));
  $('#wiz-back').style.visibility = n === 1 ? 'hidden' : 'visible';
  $('#wiz-next').hidden = n === 4;
  $('#wiz-finish').hidden = n !== 4;
}
wizGo(1);
$('#wiz-back').addEventListener('click', () => wizGo(Math.max(1, wizStep - 1)));
$('#wiz-next').addEventListener('click', () => {
  if (wizStep === 1 && !$('#wiz-host').value.trim()) return wizErr('آدرس سرور را وارد کن.');
  if (wizStep === 3) {
    if ($('#wiz-pass').value.length < 6) return wizErr('رمز حداقل ۶ کاراکتر باشد.');
    if ($('#wiz-pass').value !== $('#wiz-pass2').value) return wizErr('دو رمز یکسان نیستند.');
  }
  wizErr('');
  wizGo(wizStep + 1);
});
function wizErr(msg) {
  const el = $('#wiz-error');
  el.textContent = msg;
  el.hidden = !msg;
}
$('#wiz-finish').addEventListener('click', async () => {
  wizErr('');
  try {
    await api('/setup', {
      method: 'POST',
      body: {
        host: $('#wiz-host').value.trim(),
        port: $('#wiz-port').value.trim() || '9987',
        serverPassword: $('#wiz-spw').value,
        adminUid: $('#wiz-admin-uid').value.trim(),
        botName: $('#wiz-botname').value.trim() || 'NOVA',
        panelPassword: $('#wiz-pass').value,
        code: $('#wiz-code').value.trim(),
      },
    });
    toast('NOVA راه‌اندازی شد! 🎉');
    enterApp();
  } catch (err) {
    wizErr(err.message === 'bad_code' ? 'کد فعال‌سازی اشتباه است.' : err.message);
  }
});

/* ─────────────────────────── app + SSE ─────────────────────────── */
let sse = null;
function enterApp() {
  showView('app');
  refreshState();
  prefetchRadioMeta();
}
function startSSE() {
  if (sse) sse.close();
  sse = new EventSource('/events');
  sse.onmessage = (ev) => {
    let d;
    try { d = JSON.parse(ev.data); } catch { return; }
    switch (d.type) {
      case 'song': if (d.song !== undefined) { S.song = d.song; S.songAt = Date.now(); renderPlayer(); } break;
      case 'status': refreshState(true); break;
      case 'listeners': refreshState(true); break;
      case 'queue': refreshState(true); break;
      case 'player': if (d.volume !== undefined && !volumeDrag) { $('#ctl-volume').value = d.volume; $('#ctl-volume-val').textContent = fa(d.volume); } break;
      case 'log': pushConsole(d.line); break;
    }
  };
}

let stateReadyResolve = null;
const stateReady = new Promise((res) => { stateReadyResolve = res; });

async function refreshState(soft) {
  try {
    const st = await api('/state');
    S.state = st;
    if (stateReadyResolve) { stateReadyResolve(); stateReadyResolve = null; }
    renderAll();
  } catch (e) {
    if (!soft && e.message === 'setup_required') showView('wizard');
    if (!soft) showView('login');
  }
}

/* ─────────────────────────── render ─────────────────────────── */
function renderAll() {
  renderStatus();
  renderPlayer();
  renderQueue();
  renderListeners();
  renderStats();
  renderRadios();
  renderPlaylists();
  renderLikes();
}

function renderStatus() {
  const st = S.state;
  if (!st) return;
  const eng = st.engine || {};
  const connected = st.connected && (eng.bot === 'connected');
  const dot = $('#st-dot');
  dot.className = 'dot ' + (connected ? 'on' : (eng.engine === 'running' ? 'mid' : ''));
  $('#st-text').textContent = connected ? 'متصل به سرور' : (eng.engine === 'running' ? 'در حال اتصال…' : 'قطع');
  $('#st-server').textContent = (st.config.host || '—') + ':' + (st.config.port || '9987');
  $('#st-channel').textContent = st.botChannel != null ? 'شناسه ' + fa(st.botChannel) : '—';
  $('#st-name').textContent = st.config.botName || 'NOVA';
  $('#st-listeners').textContent = fa((st.listeners || []).length) + ' نفر';
}

function coverOf(item, fallback) {
  return (item && item.cover) || fallback || '/assets/logo.png';
}

function renderPlayer() {
  const st = S.state;
  if (!st) return;
  const s = S.song || {};
  const cur = st.song || S.song || {};
  const title = (cur.source === 'radio' && cur.liveTitle) ? cur.liveTitle : (s.title || s.Title || cur.title || '');
  $('#np-title').textContent = title ? title : 'چیزی در حال پخش نیست';
  $('#np-artist').textContent = cur.artist || '';
  const coverEl = $('#np-cover');
  let coverUrl = coverOf(cur);
  if (cur.source === 'radio') {
    // a stream has no artwork of its own: use the live track's cover (server sends it
    // in state.song.cover; fall back to the station metadata we already fetched)
    const rid = String(cur.id || '').replace(/^radio:/, '');
    const rm = S.radioMeta[rid];
    const rcover = (rm && rm.cover) || S.radioCover[rid] || null;
    if (rcover && /assets\/logo\.png$/.test(coverUrl)) coverUrl = rcover;
    if (!rcover && Date.now() - (S.radioMetaAskAt || 0) > 12000) {
      S.radioMetaAskAt = Date.now();
      fetchRadioMeta(); // throttled, deduped — grabs the cover for the station in play
    }
  }
  if (coverEl.getAttribute('src') !== coverUrl) coverEl.src = coverUrl;
  const paused = s.paused !== undefined ? s.paused : (s.Paused !== undefined ? s.Paused : true);
  const pauseBtn = $('#ctl-pause');
  const pauseIcon = paused ? 'play' : 'pause';
  if (pauseBtn.dataset.icon !== pauseIcon) {
    pauseBtn.dataset.icon = pauseIcon;
    pauseBtn.innerHTML = paused ? ICON.play : ICON.pause;
  }
  const pos0 = parseDur(s.position != null ? s.position : s.Position);
  const len = parseDur(s.length != null ? s.length : s.Length);
  // only advance the clock when the engine reports a playing song (otherwise an
  // empty S.song would show a huge elapsed time before the first song event)
  const since = (!paused && S.songAt) ? Math.max(0, (Date.now() - S.songAt) / 1000) : 0;
  let elapsed = pos0 + since;
  if (len > 0) elapsed = Math.min(elapsed, len);
  const posText = faTime(elapsed);
  const lenText = faTime(len);
  $('#np-pos').textContent = posText;
  $('#np-len').textContent = lenText;
  $('#np-bar').style.width = len > 0 ? Math.min(100, (elapsed / len) * 100) + '%' : '0%';
  const p = st.player || {};
  $('#ctl-shuffle').classList.toggle('active', !!p.shuffle);
  const rep = $('#ctl-repeat');
  rep.classList.toggle('active', p.repeat && p.repeat !== 'off');
  const repIcon = p.repeat === 'one' ? 'one' : 'all';
  if (rep.dataset.icon !== repIcon) {
    rep.dataset.icon = repIcon;
    rep.innerHTML = p.repeat === 'one' ? ICON.repeatOne : ICON.repeatAll;
  }
  if (!volumeDrag) {
    const vv = $('#ctl-volume').value;
    $('#ctl-volume-val').textContent = fa(vv);
  }
  if (window.NovaFX) {
    window.NovaFX.onPlayer({
      title: title,
      artist: cur.artist || '',
      cover: coverUrl,
      paused: paused !== false,
      pos: posText,
      len: lenText,
      frac: len > 0 ? elapsed / len : 0,
      shuffle: !!p.shuffle,
      repeat: p.repeat || 'off',
    });
  }
}

setInterval(() => { if (!$('#view-app').hidden) renderPlayer(); }, 1000);

/* controls */
$('#ctl-pause').addEventListener('click', () => api('/control', { method: 'POST', body: { action: 'pause' } }).then(refreshState).catch(toastErr));
$('#ctl-stop').addEventListener('click', () => api('/control', { method: 'POST', body: { action: 'stop' } }).then(refreshState).catch(toastErr));
$('#ctl-next').addEventListener('click', () => api('/control', { method: 'POST', body: { action: 'next' } }).then(refreshState).catch(toastErr));
$('#ctl-prev').addEventListener('click', () => api('/control', { method: 'POST', body: { action: 'previous' } }).then(refreshState).catch(toastErr));
$('#ctl-shuffle').addEventListener('click', () => api('/control', { method: 'POST', body: { action: 'shuffle', value: !(S.state.player && S.state.player.shuffle) } }).then(refreshState).catch(toastErr));
$('#ctl-repeat').addEventListener('click', () => {
  const order = { off: 'one', one: 'all', all: 'off' };
  const cur = (S.state.player && S.state.player.repeat) || 'off';
  api('/control', { method: 'POST', body: { action: 'repeat', value: order[cur] } }).then(refreshState).catch(toastErr);
});
function seekFromClick(e) {
  const s = S.song || {};
  const len = parseDur(s.length != null ? s.length : s.Length);
  if (!len) return;
  const rect = e.currentTarget.getBoundingClientRect();
  const frac = Math.max(0, Math.min(1, (rect.right - e.clientX) / rect.width)); // RTL: bar fills right→left
  api('/control', { method: 'POST', body: { action: 'seek', value: Math.round(len * frac) } }).catch(toastErr);
}
$('#np-bar-wrap').addEventListener('click', seekFromClick);
$('#dock-bar').addEventListener('click', seekFromClick);
let volumeDrag = false;
$('#ctl-volume').addEventListener('input', (e) => { volumeDrag = true; $('#ctl-volume-val').textContent = fa(e.target.value); });
$('#ctl-volume').addEventListener('change', (e) => {
  volumeDrag = false;
  api('/control', { method: 'POST', body: { action: 'volume', value: e.target.value } }).catch(toastErr);
});
$('#btn-connect').addEventListener('click', () => api('/bot', { method: 'POST', body: { action: 'connect' } }).then(() => toast('در حال اتصال…')).catch(toastErr));
$('#btn-disconnect').addEventListener('click', () => api('/bot', { method: 'POST', body: { action: 'disconnect' } }).then(() => toast('بات قطع شد')).catch(toastErr));

function toastErr(e) { toast('خطا: ' + e.message); }

/* ── queue ── */
function renderQueue() {
  const st = S.state;
  if (!st) return;
  const q = st.queue || [];
  $('#queue-count').textContent = fa(q.length);
  const ul = $('#queue-list');
  if (!q.length) { setHTML(ul, '<li class="empty">صف خالی است — از تب جستجو یا چت بات پرش کن</li>'); return; }
  setHTML(ul, q.map((it, i) => `
    <li>
      <span class="idx">${fa(i + 1)}</span>
      <img src="${esc(coverOf(it))}" onerror="this.src='/assets/logo.png'">
      <div class="grow"><div class="t">${esc(it.title)}</div>${it.artist ? `<div class="sub">${esc(it.artist)}</div>` : ''}</div>
      <div class="acts">
        <button class="btn btn-ghost btn-xs" data-qplay="${i}" title="پخش الان">▶</button>
        <button class="btn btn-ghost btn-xs" data-qup="${i}" title="بالا">↑</button>
        <button class="btn btn-ghost btn-xs" data-qdown="${i}" title="پایین">↓</button>
        <button class="btn btn-ghost btn-xs" data-qdel="${i}" title="حذف">✕</button>
      </div>
    </li>`).join(''));
}
$('#queue-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const i = +(b.dataset.qplay ?? b.dataset.qdel ?? b.dataset.qup ?? b.dataset.qdown);
  const q = S.state.queue || [];
  try {
    if (b.dataset.qplay !== undefined) {
      await api('/queue/move', { method: 'POST', body: { from: i, to: 0 } });
      await api('/control', { method: 'POST', body: { action: 'next' } });
    } else if (b.dataset.qdel !== undefined) {
      await api('/queue/' + i, { method: 'DELETE' });
    } else if (b.dataset.qup !== undefined && i > 0) {
      await api('/queue/move', { method: 'POST', body: { from: i, to: i - 1 } });
    } else if (b.dataset.qdown !== undefined && i < q.length - 1) {
      await api('/queue/move', { method: 'POST', body: { from: i, to: i + 1 } });
    }
    refreshState(true);
  } catch (err) { toastErr(err); }
});
$('#queue-clear').addEventListener('click', () => api('/queue', { method: 'DELETE' }).then(refreshState).catch(toastErr));

/* ── listeners + stats ── */
function renderListeners() {
  const st = S.state;
  if (!st) return;
  const ul = $('#listener-list');
  const list = st.listeners || [];
  setHTML(ul, list.length
    ? list.map((c) => `<li>${esc(c.name || '؟')}</li>`).join('')
    : '<li class="empty">کسی در کانال بات نیست</li>');
}
function renderStats() {
  const stats = (S.state && S.state.stats) || {};
  const bySrc = stats.bySource || {};
  const top = Object.entries(stats.byTrack || {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
  setHTML($('#stats-box'), `
    <dt>کل پخش‌ها</dt><dd>${fa(stats.plays || 0)}</dd>
    <dt>یوتیوب</dt><dd>${fa(bySrc.youtube || 0)}</dd>
    <dt>ساندکلاد</dt><dd>${fa(bySrc.soundcloud || 0)}</dd>
    <dt>اسپاتیفای</dt><dd>${fa(bySrc.spotify || 0)}</dd>
    <dt>رادیو</dt><dd>${fa(bySrc.radio || 0)}</dd>
    ${top.length ? '<dt>محبوب‌ها</dt><dd>' + esc(top.map(([t, n]) => t + ' ×' + fa(n)).join('، ')) + '</dd>' : ''}
  `);
}

/* ── console ── */
function pushConsole(line) {
  const c = $('#console');
  const div = document.createElement('div');
  if (/error|fail|exception/i.test(line)) div.className = 'err';
  else if (/warn/i.test(line)) div.className = 'warn';
  div.textContent = line;
  c.appendChild(div);
  while (c.children.length > 400) c.removeChild(c.firstChild);
  c.scrollTop = c.scrollHeight;
}
async function loadLogs() {
  try {
    const j = await api('/logs');
    const c = $('#console');
    c.innerHTML = '';
    c._novaHtml = null;
    for (const l of (j.engine || []).slice(-200)) {
      const div = document.createElement('div');
      const line = l && l.line != null ? String(l.line) : String(l);
      if (/error|fail|exception/i.test(line)) div.className = 'err';
      else if (/warn/i.test(line)) div.className = 'warn';
      div.textContent = line;
      c.appendChild(div);
    }
    c.scrollTop = c.scrollHeight;
  } catch {}
}

/* ─────────────────────────── tabs ─────────────────────────── */
$('#tabs').addEventListener('click', (e) => {
  const b = e.target.closest('.tab');
  if (!b) return;
  $$('.tab').forEach((t) => t.classList.toggle('active', t === b));
  $$('.tab-page').forEach((p) => { p.hidden = p.dataset.page !== b.dataset.tab; });
  if (b.dataset.tab === 'bot') loadLogs();
  if (b.dataset.tab === 'radio') {
    renderRadios();
    startRadioMeta();
    // covers are loaded first, then every card is revealed once with the stagger
    // animation (see revealRadiosOnce) — never again afterwards
    revealRadiosOnce();
  } else stopRadioMeta();
});

/* ─────────────────────────── search ─────────────────────────── */
$('#search-tabs').addEventListener('click', (e) => {
  const b = e.target.closest('.stab');
  if (!b) return;
  $$('.stab').forEach((t) => t.classList.toggle('active', t === b));
  S.searchTab = b.dataset.stab;
  $('#sort-row').hidden = S.searchTab === 'spotify';
  const q = $('#search-input').value.trim();
  if (q) doSearch(q);
});
$('#search-btn').addEventListener('click', () => {
  const q = $('#search-input').value.trim();
  if (q) doSearch(q);
});
$('#search-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#search-btn').click(); });
$('#search-sort').addEventListener('change', () => renderSearchResults());

async function doSearch(q) {
  const statusEl = $('#search-status');
  statusEl.hidden = false;
  statusEl.textContent = 'در حال جستجو…';
  setHTML($('#search-results'), '');
  try {
    const j = await api('/search?tab=' + encodeURIComponent(S.searchTab) + '&q=' + encodeURIComponent(q));
    S.searchResults = j.results || [];
    statusEl.hidden = true;
    $('#sort-row').hidden = S.searchTab === 'spotify';
    renderSearchResults();
  } catch (err) {
    statusEl.textContent = 'جستجو ناموفق: ' + err.message;
  }
}

function sortedResults() {
  const mode = $('#search-sort').value;
  const arr = [...S.searchResults];
  if (mode === 'popular') arr.sort((a, b) => (b.views || b.likes || 0) - (a.views || a.likes || 0));
  if (mode === 'newest') arr.sort((a, b) => (b.uploaded || 0) - (a.uploaded || 0));
  return arr;
}

function renderSearchResults() {
  const box = $('#search-results');
  const arr = sortedResults();
  if (!arr.length) {
    setHTML(box, '<p class="empty" style="grid-column:1/-1">نتیجه‌ای نیست — عبارت دیگری را امتحان کن.</p>');
    return;
  }
  setHTML(box, arr.map((r, i) => {
    const dur = r.duration ? (r.duration > 10000 ? faTime(r.duration / 1000) : faTime(r.duration)) : '';
    const views = r.views ? fa(Number(r.views).toLocaleString('en-US').replace(/,/g, '،')) : '';
    return `
    <div class="result">
      <img src="${esc(coverOf(r))}" onerror="this.src='/assets/logo.png'">
      <div class="meta">
        <div class="t">${esc(r.title)}</div>
        <div class="a">${esc(r.artist || '')}</div>
        <div class="n">
          <span class="src-badge badge-${r.source}">${r.source}</span>
          ${dur ? '<span>⏱ ' + dur + '</span>' : ''}
          ${views ? '<span>▶ ' + views + '</span>' : ''}
          ${r.likes ? '<span>♥ ' + fa(r.likes) + '</span>' : ''}
        </div>
      </div>
      <div class="acts">
        <button class="btn btn-primary btn-xs" data-play="${i}">▶ پخش</button>
        <button class="btn btn-ghost btn-xs" data-addq="${i}">➕ صف</button>
        <button class="btn btn-ghost btn-xs" data-addpl="${i}">📋 پلی‌لیست</button>
        <button class="btn btn-ghost btn-xs" data-like="${i}">❤️</button>
      </div>
    </div>`;
  }).join(''));
}

$('#search-results').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const i = +(b.dataset.play ?? b.dataset.addq ?? b.dataset.addpl ?? b.dataset.like);
  const item = sortedResults()[i];
  if (!item) return;
  if (b.dataset.play !== undefined) playItem(item);
  else if (b.dataset.addq !== undefined) enqueueItem(item);
  else if (b.dataset.addpl !== undefined) openPlaylistMenu(e.clientX, e.clientY, item);
  else if (b.dataset.like !== undefined) likeItem(item);
});

async function playItem(item) {
  toast('در حال پخش…');
  try {
    if (item.source === 'spotify' && item.url) {
      await api('/play', { method: 'POST', body: { url: item.url } });
    } else if (item.url) {
      await botPlay(item);
    } else {
      // spotify item without direct url → resolve via queue route
      await api('/play', { method: 'POST', body: { url: item.id } });
    }
    refreshState(true);
  } catch (err) { toastErr(err); }
}

// engine play through panel: use /play with url; send the full item metadata so the
// panel keeps the real title/artist/cover (the engine only sees a direct stream URL)
function botPlay(item) {
  return api('/play', {
    method: 'POST',
    body: {
      url: item.url,
      id: item.id,
      title: item.title,
      artist: item.artist,
      cover: item.cover,
      source: item.source,
      duration: item.duration,
    },
  });
}

async function enqueueItem(item) {
  try {
    if (item.source === 'spotify') {
      // resolve to playable then queue
      const j = await api('/spotify', { method: 'POST', body: { link: item.id } });
      if (j && j.items && j.items.length) { await api('/queue', { method: 'POST', body: j.items[0] }); }
    } else {
      await api('/queue', { method: 'POST', body: { ...item } });
    }
    toast('به صف اضافه شد ➕');
    refreshState(true);
  } catch (err) { toastErr(err); }
}

async function likeItem(item) {
  try {
    await api('/like', { method: 'POST', body: item });
    toast('لایک شد ❤️');
    refreshState(true);
  } catch (err) { toastErr(err); }
}

/* playlist chooser popover */
function openPlaylistMenu(x, y, item) {
  closePlaylistMenu();
  const pls = (S.state && S.state.playlists) || [];
  const menu = document.createElement('div');
  menu.id = 'pl-menu';
  menu.style.cssText = 'position:fixed;z-index:60;background:var(--card2);border:1px solid var(--green);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:6px;min-width:190px;box-shadow:0 10px 40px rgba(0,0,0,.5)';
  menu.innerHTML = pls.map((p) => `<button class="btn btn-ghost btn-sm" data-plid="${p.id}">📋 ${esc(p.name)}</button>`).join('')
    + '<button class="btn btn-primary btn-sm" id="pl-new">➕ پلی‌لیست جدید</button>';
  document.body.appendChild(menu);
  const r = menu.getBoundingClientRect();
  menu.style.top = Math.min(y, window.innerHeight - r.height - 10) + 'px';
  menu.style.left = Math.max(10, Math.min(x - 190, window.innerWidth - r.width - 10)) + 'px';
  menu.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    closePlaylistMenu();
    try {
      let plid = b.dataset.plid;
      if (b.id === 'pl-new') {
        const name = prompt('نام پلی‌لیست جدید:');
        if (!name) return;
        const j = await api('/playlists', { method: 'POST', body: { name } });
        plid = ((S.state && S.state.playlists) || []).slice(-1)[0] && null;
        await refreshState(true);
        plid = (S.state.playlists.slice(-1)[0] || {}).id;
      }
      if (plid) {
        await api('/playlists/' + plid + '/items', { method: 'POST', body: item });
        toast('به پلی‌لیست اضافه شد 📋');
        refreshState(true);
      }
    } catch (err) { toastErr(err); }
  });
  setTimeout(() => document.addEventListener('click', closePlaylistMenuOnce, { once: true }), 50);
}
function closePlaylistMenuOnce(ev) {
  if (ev.target.closest('#pl-menu')) {
    document.addEventListener('click', closePlaylistMenuOnce, { once: true });
    return;
  }
  closePlaylistMenu();
}
function closePlaylistMenu() {
  const m = $('#pl-menu');
  if (m) m.remove();
}

/* ─────────────────────────── radio ─────────────────────────── */
// Radio cards are built ONCE per station list and then patched in place (cover, live
// title, playing state). Rebuilding innerHTML on every state/meta refresh made the
// cards flash and reload their images; the entrance animation runs once, only after
// every cover in the grid has finished loading.
function radiosSignature(list) {
  return list.map((r) => [r.id, r.name, r.desc || '', r.custom ? 'c' : 'd'].join('\u0001')).join('\u0002');
}
function isRadioVisible() {
  const page = document.querySelector('.tab-page[data-page="radio"]');
  return !!page && !page.hidden;
}
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const pendingImgLoads = new Set();

function whenImagesReady(root, timeout = 4000) {
  if (!root) return Promise.resolve();
  const imgs = Array.from(root.querySelectorAll('img'));
  const waits = imgs.map((img) => new Promise((res) => {
    if (img.complete && img.naturalWidth) return res();
    img.addEventListener('load', res, { once: true });
    img.addEventListener('error', res, { once: true });
  }));
  // also wait for covers that are still being preloaded (setImg) for these cards
  const pending = Array.from(pendingImgLoads);
  return Promise.race([Promise.all(waits.concat(pending)), sleep(timeout)]);
}
function setImg(img, url) {
  if (!img) return Promise.resolve();
  const want = url || '/assets/logo.png';
  if (img.dataset.want === want) return Promise.resolve();
  img.dataset.want = want;
  // keep the current image on screen until the new one is fully decoded (no blank flash)
  const p = new Promise((resolve) => {
    const pre = new Image();
    pre.onload = () => { if (img.dataset.want === want) img.src = want; resolve(); };
    pre.onerror = () => { if (img.dataset.want === want) { img.onerror = null; img.src = '/assets/logo.png'; } resolve(); };
    pre.src = want;
  });
  pendingImgLoads.add(p);
  p.then(() => pendingImgLoads.delete(p));
  return p;
}
// reveal the cards of one grid with the staggered entrance animation
function revealCardsNow(grid) {
  if (!grid) return;
  const cards = Array.from(grid.querySelectorAll('.radio-card'));
  if (!cards.length) return;
  requestAnimationFrame(() => {
    cards.forEach((c, i) => {
      c.style.setProperty('--i', i);
      c.classList.add('rc-in');
    });
  });
}
// One-time reveal for the radio tab: wait until the station list and the first
// metadata snapshot (covers) are in, preload every cover, then show all cards at
// once with the stagger animation. After this the cards are never rebuilt and
// their artwork is frozen — only live text (now-playing title) is patched.
async function revealRadiosOnce() {
  if (S.radioRevealed || S.radioRevealing) return;
  S.radioRevealing = true;
  const loader = $('#radio-loader');
  if (loader) loader.hidden = false;
  try {
    if (!S.state) await Promise.race([stateReady, sleep(4000)]);
    // state arrives late → renderRadios() kicks the reveal again, so just bail here
    if (S.state) {
      // first metadata snapshot: up to ~8s (ICY + iTunes lookups run in parallel)
      await Promise.race([loadRadioMetaOnce(), sleep(8000)]);
      // freeze the artwork of every station at whatever cover we have right now
      const radios = (S.state && S.state.radios) || [];
      for (const r of radios) {
        if (!(r.id in S.radioCover)) S.radioCover[r.id] = (S.radioMeta[r.id] && S.radioMeta[r.id].cover) || null;
      }
      renderRadios(); // applies frozen covers (preloads them, never swaps later)
      await whenImagesReady(document.querySelector('.tab-page[data-page="radio"]'), 4500);
      // let the browser paint the loaded images before the entrance starts
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      S.radioRevealed = true;
      revealCardsNow($('#radio-grid'));
      revealCardsNow($('#radio-custom-grid'));
    }
  } catch {}
  if (loader) loader.hidden = true;
  S.radioRevealing = false;
}
function radioCard(r) {
  return `
  <div class="radio-card" data-radio="${esc(r.id)}">
    <div class="rc-glow"></div>
    <div class="rc-spot"></div>
    ${r.custom ? `<button class="btn btn-ghost btn-xs rc-del" data-rdel="${esc(r.id)}">✕</button>` : ''}
    <div class="rc-head">
      <div class="rc-art"><img class="rc-cover" src="/assets/logo.png" alt="" onerror="this.onerror=null;this.src='/assets/logo.png'"></div>
      <div class="rc-titles">
        <div class="rc-name">${esc(r.name)}</div>
        <div class="rc-desc">${esc(r.desc || 'رادیو')}</div>
      </div>
      <div class="rc-eq" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div>
    </div>
    <div class="rc-now">
      <img class="rc-now-cover" src="/assets/logo.png" alt="" hidden onerror="this.onerror=null;this.src='/assets/logo.png'">
      <div class="grow rc-now-title" hidden></div>
      <span class="hint rc-now-hint">برای پخش کلیک کن</span>
    </div>
    <div class="rc-foot">
      <span class="rc-live"></span>
      <span class="hint rc-listeners"></span>
    </div>
  </div>`;
}
function patchRadioCard(r) {
  const card = document.querySelector('.radio-card[data-radio="' + String(r.id).replace(/"/g, '\\"') + '"]');
  if (!card) return;
  const meta = S.radioMeta[r.id] || {};
  const cur = S.state && S.state.song;
  const playing = !!cur && cur.source === 'radio' && cur.id === 'radio:' + r.id;
  card.classList.toggle('playing', playing);

  // artwork is frozen at reveal time (see revealRadiosOnce): before the reveal we
  // keep adopting the best cover we have, after it the image never changes again.
  // A station added after the reveal has no entry yet, so it still gets its cover.
  if (meta.cover && !(r.id in S.radioCover)) S.radioCover[r.id] = meta.cover;
  const art = S.radioCover[r.id] || '/assets/logo.png';
  setImg(card.querySelector('.rc-cover'), art);

  const nowImg = card.querySelector('.rc-now-cover');
  const nowTitle = card.querySelector('.rc-now-title');
  const nowHint = card.querySelector('.rc-now-hint');
  const hasTitle = !!meta.title;
  if (hasTitle) {
    if (nowTitle && nowTitle.textContent !== meta.title) nowTitle.textContent = meta.title;
    setImg(nowImg, art);
  } else if (nowTitle && nowTitle.textContent) {
    nowTitle.textContent = '';
  }
  if (nowTitle) nowTitle.hidden = !hasTitle;
  if (nowImg) nowImg.hidden = !hasTitle;
  if (nowHint) nowHint.hidden = hasTitle;

  const live = card.querySelector('.rc-live');
  const liveText = hasTitle ? 'زنده' : '';
  if (live && live.textContent !== liveText) live.textContent = liveText;

  const listeners = playing && S.state.listeners ? S.state.listeners.length : null;
  const hint = listeners != null ? '🎧 ' + fa(listeners) + ' شنونده' : (r.custom ? '' : 'رسمی');
  const lis = card.querySelector('.rc-listeners');
  if (lis && lis.textContent !== hint) lis.textContent = hint;
}
function buildRadioGrid(grid, list, emptyText) {
  if (!grid) return;
  if (!list.length) {
    setHTML(grid, `<p class="empty" style="grid-column:1/-1">${emptyText}</p>`);
    return;
  }
  setHTML(grid, list.map((r) => radioCard(r)).join(''));
  for (const r of list) patchRadioCard(r);
  // a station added after the one-time reveal (or a re-render on the open tab)
  // should be visible immediately instead of waiting for another reveal
  if (S.radioRevealed) revealCardsNow(grid);
}
function renderRadios() {
  const st = S.state;
  if (!st) return;
  const radios = st.radios || [];
  const def = radios.filter((r) => !r.custom);
  const cus = radios.filter((r) => r.custom);
  const defSig = radiosSignature(def);
  const cusSig = radiosSignature(cus);
  if (defSig !== S.radioSigDef) {
    S.radioSigDef = defSig;
    buildRadioGrid($('#radio-grid'), def, '');
  }
  if (cusSig !== S.radioSigCus) {
    S.radioSigCus = cusSig;
    buildRadioGrid($('#radio-custom-grid'), cus, 'هنوز رادیوی شخصی اضافه نکردی.');
  }
  for (const r of radios) patchRadioCard(r);
  // radio tab open but the one-time reveal has not run yet (e.g. the state
  // snapshot arrived late) → start it now
  if (!S.radioRevealed && !S.radioRevealing && radios.length && isRadioVisible()) revealRadiosOnce();
}
$('#radio-grid').addEventListener('click', radioClick);
$('#radio-custom-grid').addEventListener('click', radioClick);
async function radioClick(e) {
  const del = e.target.closest('[data-rdel]');
  if (del) {
    e.stopPropagation();
    try { await api('/radios/' + del.dataset.rdel, { method: 'DELETE' }); refreshState(true); } catch (err) { toastErr(err); }
    return;
  }
  const card = e.target.closest('[data-radio]');
  if (!card) return;
  try {
    await api('/radio/play', { method: 'POST', body: { id: card.dataset.radio } });
    toast('رادیو در حال پخش 📡');
    refreshState(true);
  } catch (err) { toastErr(err); }
}
let radioMetaKey = '';
let radioMetaReady = null;
let radioMetaInflight = null;
function fetchRadioMeta() {
  if (radioMetaInflight) return radioMetaInflight; // share one request between prefetch + tab open + poll
  radioMetaInflight = (async () => {
    const st = S.state;
    if (!st) return false;
    const ids = (st.radios || []).map((r) => r.id).join(',');
    try {
      const j = await api('/radio/meta?ids=' + ids);
      const meta = j.meta || {};
      const key = JSON.stringify(meta);
      if (key === radioMetaKey) return true; // nothing changed → no DOM work at all
      radioMetaKey = key;
      S.radioMeta = meta;
      renderRadios(); // patches existing cards in place, never rebuilds them
      return true;
    } catch {
      return false;
    }
  })();
  radioMetaInflight.then(() => { radioMetaInflight = null; });
  return radioMetaInflight;
}
// Resolves once the first metadata snapshot has been applied. The radio tab waits
// on this so the entrance animation plays with real artwork already in place.
function loadRadioMetaOnce() {
  if (!radioMetaReady) {
    radioMetaReady = (async () => {
      for (let i = 0; i < 3; i++) {
        if (await fetchRadioMeta()) return true;
        await sleep(600);
      }
      radioMetaReady = null; // allow a fresh attempt on the next reveal
      return false;
    })();
  }
  return radioMetaReady;
}
function prefetchRadioMeta() {
  // warm the covers while the user is still on another tab so the first radio-tab
  // animation already shows real artwork
  setTimeout(loadRadioMetaOnce, 400);
}
function startRadioMeta() {
  stopRadioMeta();
  fetchRadioMeta();
  S.radioTimer = setInterval(fetchRadioMeta, 12000);
}
function stopRadioMeta() { if (S.radioTimer) { clearInterval(S.radioTimer); S.radioTimer = null; } }
$('#radio-add').addEventListener('click', async () => {
  const name = $('#radio-name').value.trim();
  const url = $('#radio-url').value.trim();
  if (!name || !/^https?:\/\//.test(url)) return toast('نام و لینک استریم معتبر بده');
  try {
    await api('/radios', { method: 'POST', body: { name, url } });
    $('#radio-name').value = ''; $('#radio-url').value = '';
    toast('رادیو اضافه شد 📡');
    refreshState(true);
  } catch (err) { toastErr(err); }
});

/* ─────────────────────────── playlists ─────────────────────────── */
function renderPlaylists() {
  const st = S.state;
  if (!st) return;
  const pls = st.playlists || [];
  setHTML($('#pl-list'), pls.length
    ? pls.map((p) => `<li data-pl="${p.id}" class="${S.activePlaylist === p.id ? 'active' : ''}">
        <span class="grow pl-list-name">${esc(p.name)}</span>
        <span class="sub">${fa((p.items || []).length)} آهنگ</span>
        <button class="btn btn-ghost btn-xs" data-plplay="${p.id}">▶</button>
        <button class="btn btn-ghost btn-xs" data-pldel="${p.id}">✕</button>
      </li>`).join('')
    : '<li class="empty">پلی‌لیستی نداری — یکی بساز</li>');
  renderPlaylistDetail();
}
function renderPlaylistDetail() {
  const pl = ((S.state && S.state.playlists) || []).find((p) => p.id === S.activePlaylist);
  $('#pl-detail-title').textContent = pl ? '📋 ' + pl.name : 'یک پلی‌لیست را انتخاب کن';
  $('#pl-add-row').hidden = !pl;
  const ul = $('#pl-items');
  if (!pl) { setHTML(ul, ''); return; }
  const items = Array.isArray(pl.items) ? pl.items : [];
  setHTML(ul, items.length
    ? items.map((it, i) => `
      <li>
        <span class="idx">${fa(i + 1)}</span>
        <img src="${esc(coverOf(it))}" onerror="this.src='/assets/logo.png'">
        <div class="grow"><div class="t">${esc(it.title)}</div>${it.artist ? `<div class="sub">${esc(it.artist)}</div>` : ''}</div>
        <div class="acts">
          <button class="btn btn-ghost btn-xs" data-itplay="${i}">▶</button>
          <button class="btn btn-ghost btn-xs" data-itq="${i}">➕</button>
          <button class="btn btn-ghost btn-xs" data-itdel="${i}">✕</button>
        </div>
      </li>`).join('')
    : '<li class="empty">خالی است — از تب جستجو یا ایمپورت اسپاتیفای پرش کن</li>');
}
$('#pl-list').addEventListener('click', async (e) => {
  const play = e.target.closest('[data-plplay]');
  const del = e.target.closest('[data-pldel]');
  const li = e.target.closest('[data-pl]');
  try {
    if (play) {
      await api('/playlists/' + play.dataset.plplay + '/play', { method: 'POST' });
      toast('پلی‌لیست در حال پخش ▶');
      refreshState(true);
    } else if (del) {
      await api('/playlists/' + del.dataset.pldel, { method: 'DELETE' });
      if (S.activePlaylist === del.dataset.pldel) S.activePlaylist = null;
      refreshState(true);
    } else if (li) {
      S.activePlaylist = li.dataset.pl;
      renderPlaylists();
    }
  } catch (err) { toastErr(err); }
});
$('#pl-items').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || !S.activePlaylist) return;
  const i = +(b.dataset.itplay ?? b.dataset.itq ?? b.dataset.itdel);
  const pl = S.state.playlists.find((p) => p.id === S.activePlaylist);
  const item = pl && pl.items[i];
  if (!item) return;
  try {
    if (b.dataset.itplay !== undefined) {
      await botPlayOrResolve(item);
    } else if (b.dataset.itq !== undefined) {
      await api('/queue', { method: 'POST', body: item });
      toast('به صف اضافه شد');
    } else {
      await api('/playlists/' + S.activePlaylist + '/items/' + i, { method: 'DELETE' });
    }
    refreshState(true);
  } catch (err) { toastErr(err); }
});
async function botPlayOrResolve(item) {
  if (item.url) return botPlay(item);
  const j = await api('/spotify', { method: 'POST', body: { link: item.id } });
  if (j && j.items && j.items[0]) return botPlay(j.items[0]);
  throw new Error('قابل پخش نیست');
}
$('#pl-add').addEventListener('click', async () => {
  const name = $('#pl-name').value.trim();
  if (!name) return toast('نام پلی‌لیست را بنویس');
  try {
    await api('/playlists', { method: 'POST', body: { name } });
    $('#pl-name').value = '';
    refreshState(true);
  } catch (err) { toastErr(err); }
});
$('#pl-import').addEventListener('click', async () => {
  const link = $('#pl-import-link').value.trim();
  if (!link) return toast('لینک اسپاتیفای را بده');
  toast('دارم از اسپاتیفای می‌خوانم…');
  try {
    const j = await api('/spotify', { method: 'POST', body: { link } });
    if (!j || !j.items || !j.items.length) throw new Error('موردی پیدا نشد');
    for (const it of j.items) await api('/playlists/' + S.activePlaylist + '/items', { method: 'POST', body: it });
    toast(fa(j.items.length) + ' آهنگ به «' + (j.title || 'پلی‌لیست') + '» اضافه شد 💾');
    $('#pl-import-link').value = '';
    refreshState(true);
  } catch (err) { toastErr(err); }
});

/* ── likes ── */
function renderLikes() {
  const likes = (S.state && S.state.likes) || [];
  const ul = $('#like-list');
  setHTML(ul, likes.length
    ? likes.map((it) => `
      <li>
        <img src="${esc(coverOf(it))}" onerror="this.src='/assets/logo.png'">
        <div class="grow"><div class="t">${esc(it.title)}</div>${it.artist ? `<div class="sub">${esc(it.artist)}</div>` : ''}</div>
        <div class="acts">
          <button class="btn btn-ghost btn-xs" data-lkplay="${esc(it.id)}">▶</button>
          <button class="btn btn-ghost btn-xs" data-lkdel="${esc(it.id)}">✕</button>
        </div>
      </li>`).join('')
    : '<li class="empty">هنوز چیزی لایک نکردی ❤️</li>');
}
$('#like-list').addEventListener('click', async (e) => {
  const play = e.target.closest('[data-lkplay]');
  const del = e.target.closest('[data-lkdel]');
  try {
    if (play) {
      const item = ((S.state && S.state.likes) || []).find((x) => x.id === play.dataset.lkplay);
      if (item) await botPlayOrResolve(item);
    } else if (del) {
      await api('/like?id=' + encodeURIComponent(del.dataset.lkdel), { method: 'DELETE' });
    }
    refreshState(true);
  } catch (err) { toastErr(err); }
});

/* ─────────────────────────── settings ─────────────────────────── */
function fillSettings() {
  const st = S.state;
  if (!st) return;
  $('#set-host').value = st.config.host || '';
  $('#set-port').value = st.config.port || '9987';
  $('#set-channel').value = st.config.defaultChannel || '';
  $('#set-admins').value = (st.config.adminUids || []).join('\n');
  $('#set-come').value = st.config.comePolicy || 'all';
}
$('#set-save-conn').addEventListener('click', async () => {
  try {
    await api('/settings', {
      method: 'POST',
      body: {
        host: $('#set-host').value.trim(),
        port: $('#set-port').value.trim(),
        defaultChannel: $('#set-channel').value.trim(),
        serverPassword: $('#set-spw').value,
      },
    });
    toast('ذخیره شد — بات دوباره وصل می‌شود');
    refreshState(true);
  } catch (err) { toastErr(err); }
});
$('#set-save-perm').addEventListener('click', async () => {
  try {
    await api('/settings', {
      method: 'POST',
      body: { comePolicy: $('#set-come').value },
    });
    const uids = $('#set-admins').value.split(/\n+/).map((s) => s.trim()).filter(Boolean);
    const cur = (S.state.config.adminUids || []);
    for (const uid of cur) {
      if (!uids.includes(uid)) await api('/settings', { method: 'POST', body: { adminUidRemove: uid } });
    }
    for (const uid of uids) {
      if (!cur.includes(uid)) await api('/settings', { method: 'POST', body: { adminUid: uid } });
    }
    toast('دسترسی‌ها ذخیره شد');
    refreshState(true);
  } catch (err) { toastErr(err); }
});

/* refresh settings tab when opened */
$('#tabs').addEventListener('click', (e) => {
  if (e.target.closest('[data-tab="settings"]')) fillSettings();
});

boot();

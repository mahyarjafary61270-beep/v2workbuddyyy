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

/* ── inline SVG icon set (replaces the emoji that were used in buttons/badges) ── */
const icoSvg = (body, cls = '') => `<svg class="ico${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
const STROKE = (d, w = 2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const ICO = {
  play: icoSvg('<path d="M8 5.6v12.8a1 1 0 0 0 1.53.85l10.1-6.4a1 1 0 0 0 0-1.7L9.53 4.75A1 1 0 0 0 8 5.6Z" fill="currentColor"/>'),
  shuffle: icoSvg(STROKE('M16 4h4v4', 1.9) + STROKE('M4 20 20 4', 1.9) + STROKE('M16 20h4v-4', 1.9) + STROKE('M4 4l4.5 4.5', 1.9) + STROKE('M14.5 14.5 20 20', 1.9)),
  plus: icoSvg(STROKE('M12 5.5v13M5.5 12h13', 2.2)),
  queue: icoSvg(STROKE('M4 7h11M4 12h11M4 17h6') + STROKE('M17.6 13.4v6.6M14.3 16.7h6.6', 2)),
  list: icoSvg(STROKE('M4 6h11M4 11h8M4 16h5') + STROKE('M19.4 4.6v9.1a2.6 2.6 0 1 1-2-2.52', 2)),
  heart: icoSvg('<path d="M12 20.1c-1.4-.9-7.6-4.7-9.3-8.4A5.1 5.1 0 0 1 12 6.6a5.1 5.1 0 0 1 9.3 5.1c-1.7 3.7-7.9 7.5-9.3 8.4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'),
  x: icoSvg(STROKE('M6.5 6.5l11 11M17.5 6.5l-11 11', 2.2)),
  up: icoSvg(STROKE('M12 19V5.5M6.5 11 12 5.5 17.5 11', 2)),
  down: icoSvg(STROKE('M12 5v13.5M6.5 13 12 18.5 17.5 13', 2)),
  search: icoSvg('<circle cx="11" cy="11" r="6.3" fill="none" stroke="currentColor" stroke-width="2"/>' + STROKE('M15.8 15.8 20.5 20.5', 2)),
  clock: icoSvg('<circle cx="12" cy="12" r="8.4" fill="none" stroke="currentColor" stroke-width="1.8"/>' + STROKE('M12 7.6V12l3 1.9', 1.8)),
  eye: icoSvg('<path d="M2.6 12S6.2 5.6 12 5.6 21.4 12 21.4 12 17.8 18.4 12 18.4 2.6 12 2.6 12Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.7" fill="currentColor"/>'),
  headphones: icoSvg('<path d="M4.2 14.5v-2.2a7.8 7.8 0 0 1 15.6 0v2.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="3" y="13.6" width="4.2" height="6.6" rx="1.8" fill="currentColor"/><rect x="16.8" y="13.6" width="4.2" height="6.6" rx="1.8" fill="currentColor"/>'),
  info: icoSvg('<circle cx="12" cy="12" r="8.8" fill="none" stroke="currentColor" stroke-width="1.8"/>' + STROKE('M12 11.2v5.4', 2.2) + '<circle cx="12" cy="7.9" r="1.25" fill="currentColor"/>'),
  github: icoSvg('<path d="M12 .8C5.9.8 1 5.7 1 11.8c0 4.9 3.2 9 7.6 10.5.55.1.75-.24.75-.53v-1.9c-3.1.67-3.75-1.3-3.75-1.3-.5-1.28-1.23-1.62-1.23-1.62-1-.68.08-.67.08-.67 1.1.08 1.7 1.14 1.7 1.14.98 1.7 2.58 1.2 3.2.92.1-.72.38-1.2.7-1.48-2.45-.28-5.02-1.22-5.02-5.45 0-1.2.43-2.18 1.13-2.95-.11-.28-.49-1.4.11-2.9 0 0 .93-.3 3.04 1.13a10.5 10.5 0 0 1 5.54 0c2.1-1.43 3.03-1.13 3.03-1.13.6 1.5.22 2.62.11 2.9.7.77 1.13 1.75 1.13 2.95 0 4.24-2.58 5.17-5.03 5.44.4.34.75 1 .75 2.03v3.02c0 .3.2.64.76.53A11 11 0 0 0 23 11.8C23 5.7 18.1.8 12 .8Z" fill="currentColor"/>'),
  link: icoSvg(STROKE('M10 14a4 4 0 0 0 5.66 0l3.2-3.2a4 4 0 0 0-5.66-5.66l-1.2 1.2', 1.9) + STROKE('M14 10a4 4 0 0 0-5.66 0l-3.2 3.2a4 4 0 0 0 5.66 5.66l1.2-1.2', 1.9)),
  power: icoSvg(STROKE('M12 3.2v8.2', 2.1) + STROKE('M7.3 6.6a7.2 7.2 0 1 0 9.4 0', 2.1)),
  logout: icoSvg(STROKE('M14.5 4.5h3.2a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-3.2M10 8l-4 4 4 4M6 12h9.5', 1.9)),
  trash: icoSvg(STROKE('M4.5 7h15M9.5 7V4.8h5V7M6.8 7l.9 12.2h8.6L17.2 7M10.2 10.5v5.5M13.8 10.5v5.5', 1.8)),
  bolt: icoSvg('<path d="M13.2 2.5 5.4 13.4h5.4L9.9 21.5l7.9-11h-5.5l.9-8Z" fill="currentColor"/>'),
  radio: icoSvg(STROKE('M4.5 9.5 16.5 5v4.5', 1.8) + '<rect x="3.2" y="9.5" width="17.6" height="10.2" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="8.4" cy="14.6" r="2.1" fill="currentColor"/>' + STROKE('M13 13.2h5M13 16.2h3.4', 1.7)),
  external: icoSvg(STROKE('M14 4.8h5.2V10M19.2 4.8 11 13M10.5 6.2H7.2a2 2 0 0 0-2 2v8.6a2 2 0 0 0 2 2h8.6a2 2 0 0 0 2-2V13.5', 1.9)),
};
/* brand marks (SoundCloud / YouTube / Spotify) — used in badges, tabs and stats */
const BRAND = {
  soundcloud: icoSvg('<path d="M1.6 15.4v-2.2M3.3 16.2V10.8M5 16.8V8.9M6.7 17.1V7.7M8.4 17.2V7.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M9.9 17.2h8.6a3.1 3.1 0 0 0 .5-6.16 5.2 5.2 0 0 0-9.1-1.2v7.36Z" fill="currentColor"/>', 'brand brand-sc'),
  youtube: icoSvg('<path d="M21.6 7.2a2.7 2.7 0 0 0-1.9-1.9C18 4.8 12 4.8 12 4.8s-6 0-7.7.5A2.7 2.7 0 0 0 2.4 7.2 28 28 0 0 0 2 12a28 28 0 0 0 .4 4.8 2.7 2.7 0 0 0 1.9 1.9c1.7.5 7.7.5 7.7.5s6 0 7.7-.5a2.7 2.7 0 0 0 1.9-1.9A28 28 0 0 0 22 12a28 28 0 0 0-.4-4.8Z" fill="currentColor"/><path class="cut" d="M10 15.1V8.9l5.2 3.1Z"/>', 'brand brand-yt'),
  spotify: icoSvg('<circle cx="12" cy="12" r="9.6" fill="currentColor"/><path class="cut-stroke" d="M7.2 9.5c3.3-1 6.9-.7 9.6 1.1M7.9 12.4c2.7-.8 5.5-.5 7.7 1M8.6 15c2.1-.6 4.3-.4 6.1.8" fill="none" stroke-width="1.65" stroke-linecap="round"/>', 'brand brand-sp'),
};
const SRC_LABEL = { soundcloud: 'SoundCloud', youtube: 'YouTube', spotify: 'Spotify', radio: 'رادیو', url: 'لینک' };
function brandIcon(src) {
  return BRAND[src] || icoSvg(STROKE('M10 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7l-1 1', 1.9) + STROKE('M14 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1-1', 1.9), 'brand');
}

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
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  t.classList.remove('out');
  clearTimeout(t._tm);
  clearTimeout(t._t2);
  t._tm = setTimeout(() => {
    t.classList.add('out');
    t._t2 = setTimeout(() => { t.hidden = true; t.classList.remove('out'); }, 230);
  }, 3000);
}

/* async button feedback: spinner + disabled until the request settles */
function withPending(btn, fn) {
  if (!btn || btn.classList.contains('pending')) return;
  btn.classList.add('pending');
  btn.setAttribute('aria-busy', 'true');
  Promise.resolve().then(fn).catch(() => {}).finally(() => {
    btn.classList.remove('pending');
    btn.removeAttribute('aria-busy');
  });
}
function switchTab(name) {
  const b = document.querySelector('.tab[data-tab="' + name + '"]');
  if (b) b.click();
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
  radioGroup: 'all',    // filter chip: all | fa | intl | pick
  radioQuery: '',       // search box in the radio tab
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
  const btn = e.target.querySelector('button[type="submit"]');
  if (btn && btn.classList.contains('pending')) return;
  $('#login-error').hidden = true;
  if (btn) btn.classList.add('pending');
  try {
    await api('/login', { method: 'POST', body: { password: $('#login-pass').value } });
    enterApp();
  } catch (err) {
    $('#login-error').textContent = err.message === 'bad_password' ? 'رمز اشتباه است.' : err.message;
    $('#login-error').hidden = false;
  } finally {
    if (btn) btn.classList.remove('pending');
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
$('#wiz-finish').addEventListener('click', () => withPending($('#wiz-finish'), async () => {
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
    toast('NOVA راه‌اندازی شد!');
    enterApp();
  } catch (err) {
    wizErr(err.message === 'bad_code' ? 'کد فعال‌سازی اشتباه است.' : err.message);
  }
}));

/* ─────────────────────────── app + SSE ─────────────────────────── */
let sse = null;
function enterApp() {
  showView('app');
  if (!S.state) { const d = $('.dash'); if (d) d.classList.add('is-loading'); }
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
    const dash = $('.dash');
    if (dash) dash.classList.remove('is-loading');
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

// Does this string look like a URL / signed stream link instead of a track name?
function looksLikeUrl(v) {
  const t = String(v == null ? '' : v).trim();
  if (!t) return false;
  if (/^(https?:\/\/|www\.)/i.test(t)) return true;
  // signed CDN links (CloudFront / S3 / SoundCloud …) without the scheme
  if (/[?&](?:Key-Pair-Id|Signature|Policy|Expires|X-Amz-[A-Za-z-]+|token|sig)=/i.test(t)) return true;
  if (/\.(?:mp3|m4a|aac|ogg|opus|wav|flac|m3u8|mp4)(?:[?#]|$)/i.test(t)) return true;
  return false;
}
// Last-resort readable name for a URL-ish title (file name without extension/query)
function cleanTitle(v) {
  let t = String(v == null ? '' : v).trim();
  if (!t) return '';
  try {
    if (/^https?:\/\//i.test(t)) {
      const u = new URL(t);
      const last = u.pathname.split('/').filter(Boolean).pop() || '';
      t = decodeURIComponent(last).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_+]+/g, ' ');
    }
  } catch {}
  return t.replace(/\s+/g, ' ').trim();
}

function renderPlayer() {
  const st = S.state;
  if (!st) return;
  const s = S.song || {};
  const cur = st.song || S.song || {};
  // The engine reports the direct stream URL as the track title (the panel hands it a
  // resolved CDN link), so never trust a URL-looking title: prefer the panel's own
  // metadata (state.song.title) and only fall back to the engine title when it is a
  // real track name.
  const liveTitle = (cur.source === 'radio' && cur.liveTitle && !looksLikeUrl(cur.liveTitle)) ? cur.liveTitle : '';
  let title = liveTitle;
  if (!title) {
    const cands = [cur.title, s.title, s.Title];
    title = cands.find((v) => v && !looksLikeUrl(v)) || cleanTitle(cands.find((v) => v) || '');
  }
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
$('#btn-connect').addEventListener('click', () => withPending($('#btn-connect'), () =>
  api('/bot', { method: 'POST', body: { action: 'connect' } }).then(() => toast('در حال اتصال…')).catch(toastErr)));
$('#btn-disconnect').addEventListener('click', () => withPending($('#btn-disconnect'), () =>
  api('/bot', { method: 'POST', body: { action: 'disconnect' } }).then(() => toast('بات قطع شد')).catch(toastErr)));

function toastErr(e) { toast('خطا: ' + e.message); }

/* ── queue ── */
let queueDrag = null;    // active pointer-drag state while reordering the queue by hand
let queueDragAt = 0;     // timestamp of the last drag end (suppresses stray clicks)
const Q_ROW_GAP = 7;     // must match .list gap in style.css

function queueRowHtml(it, i) {
  return `
    <li class="queue-item" data-qidx="${i}">
      <span class="idx" aria-hidden="true">${fa(i + 1)}</span>
      <img src="${esc(coverOf(it))}" onerror="this.src='/assets/logo.png'" alt="" draggable="false">
      <div class="grow"><div class="t">${esc(it.title)}</div>${it.artist ? `<div class="sub">${esc(it.artist)}</div>` : ''}</div>
      <div class="acts">
        <button class="btn btn-ghost btn-xs ico-btn" data-qplay="${i}" title="پخش الان" aria-label="پخش الان">${ICO.play}</button>
        <button class="btn btn-ghost btn-xs ico-btn" data-qup="${i}" title="یک قدم بالا" aria-label="بالا">${ICO.up}</button>
        <button class="btn btn-ghost btn-xs ico-btn" data-qdown="${i}" title="یک قدم پایین" aria-label="پایین">${ICO.down}</button>
        <button class="btn btn-ghost btn-xs ico-btn danger" data-qdel="${i}" title="حذف از صف" aria-label="حذف">${ICO.x}</button>
      </div>
    </li>`;
}
function renderQueue() {
  const st = S.state;
  if (!st) return;
  const q = st.queue || [];
  $('#queue-count').textContent = fa(q.length);
  if (queueDrag && queueDrag.active) return; // keep the list stable under the user's finger
  const ul = $('#queue-list');
  if (!q.length) {
    setHTML(ul, `<li class="empty empty-lg queue-empty"><span class="empty-ico">${ICO.queue}</span><b>صف خالی است</b><span class="empty-sub">از تب جستجو یا چت بات آهنگ اضافه کن تا اینجا صف بچیند.</span><button class="btn btn-ghost btn-xs empty-act" type="button" data-goto="search">${ICO.search}<span>رفتن به جستجو</span></button></li>`);
    return;
  }
  setHTML(ul, q.map(queueRowHtml).join(''));
}
$('#queue-list').addEventListener('click', async (e) => {
  if (queueDragAt && Date.now() - queueDragAt < 350) return; // the tap was the end of a drag
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.goto) {
    switchTab(b.dataset.goto);
    if (b.dataset.goto === 'search') setTimeout(() => { const inp = $('#search-input'); if (inp) inp.focus({ preventScroll: true }); }, 90);
    return;
  }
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
$('#queue-clear').addEventListener('click', () => withPending($('#queue-clear'), () =>
  api('/queue', { method: 'DELETE' }).then(() => { toast('صف پخش پاک شد'); refreshState(true); }).catch(toastErr)));

/* ── queue: reorder rows by hand (mouse + touch) ── */
function qItems(ul) { return [...ul.children].filter((el) => el.classList.contains('queue-item')); }

function syncQueueIdx(ul) {
  qItems(ul).forEach((el, i) => {
    el.dataset.qidx = i;
    const n = el.querySelector('.idx');
    if (n) n.textContent = fa(i + 1);
    el.querySelectorAll('button').forEach((b) => {
      if (b.dataset.qplay !== undefined) b.dataset.qplay = i;
      if (b.dataset.qup !== undefined) b.dataset.qup = i;
      if (b.dataset.qdown !== undefined) b.dataset.qdown = i;
      if (b.dataset.qdel !== undefined) b.dataset.qdel = i;
    });
  });
}

function queueDragStart(d) {
  if (!d || d.active) return;
  d.active = true;
  d.to = d.from;
  d.startTop = d.li.offsetTop;
  d.h = d.li.offsetHeight;
  d.ul.classList.add('is-sorting');
  d.li.classList.add('dragging');
  document.body.classList.add('q-dragging');
  try { d.ul.setPointerCapture(d.pointerId); } catch {}
  if (d.touch && navigator.vibrate) { try { navigator.vibrate(12); } catch {} }
}

function queueDragMove(e) {
  const d = queueDrag;
  if (!d || !d.active) return;
  const ul = d.ul;
  const rect = ul.getBoundingClientRect();
  // auto-scroll the list when the pointer nears its top / bottom edge
  const edge = 36;
  if (e.clientY < rect.top + edge) ul.scrollTop -= Math.max(2, Math.ceil((rect.top + edge - e.clientY) / 2.5));
  else if (e.clientY > rect.bottom - edge) ul.scrollTop += Math.max(2, Math.ceil((e.clientY - (rect.bottom - edge)) / 2.5));

  const dy = e.clientY - d.startY;
  d.li.style.transform = `translateY(${dy}px)`;

  // layout positions ignore CSS transforms, so offsetTop stays stable while rows slide
  const rows = qItems(ul).map((el) => ({ el, top: el.offsetTop, h: el.offsetHeight }));
  const center = d.startTop + d.h / 2 + dy;
  let to = d.from;
  for (let idx = 0; idx < rows.length; idx++) {
    if (idx === d.from) continue;
    const r = rows[idx];
    const mid = r.top + r.h / 2;
    if (idx > d.from) { if (center > mid) to = idx; }
    else if (center < mid) { to = idx; break; }
  }
  d.to = to;

  // slide the rows between the old and new slot out of the way
  const shift = d.h + Q_ROW_GAP;
  for (let idx = 0; idx < rows.length; idx++) {
    if (idx === d.from) continue;
    const el = rows[idx].el;
    let ty = 0;
    if (to > d.from && idx > d.from && idx <= to) ty = -shift;
    else if (to < d.from && idx >= to && idx < d.from) ty = shift;
    if (ty) { el.classList.add('q-shift'); el.style.transform = `translateY(${ty}px)`; }
    else { el.classList.remove('q-shift'); el.style.transform = ''; }
  }
}

function queueDragEnd(commit) {
  const d = queueDrag;
  if (!d) return;
  queueDrag = null;
  clearTimeout(d.timer);
  const { ul, li, from, to } = d;
  if (d.active) queueDragAt = Date.now();
  ul.classList.remove('is-sorting');
  document.body.classList.remove('q-dragging');
  try { ul.releasePointerCapture(d.pointerId); } catch {}

  if (!commit || !d.active || to === from) {
    // cancelled or dropped in place — let the rows glide back to their slots
    li.classList.remove('dragging');
    li.style.transform = '';
    for (const el of ul.children) { el.classList.remove('q-shift'); el.style.transform = ''; }
    return;
  }

  // snap every row to its layout slot first, so the reorder paints without a double jump
  for (const el of ul.children) {
    el.style.transition = 'none';
    el.classList.remove('q-shift');
    el.style.transform = '';
  }
  li.classList.remove('dragging');

  const q = d.queue || [];
  if (from < 0 || to < 0 || from >= q.length || to >= q.length) { refreshState(true); return; }
  const nodes = qItems(ul);
  const moved = q.splice(from, 1)[0];
  q.splice(to, 0, moved);
  const order = nodes.slice();
  order.splice(from, 1);
  order.splice(to, 0, nodes[from]);
  for (const el of order) ul.appendChild(el);
  syncQueueIdx(ul);
  // the list already shows the new order; if the server agrees the next render is a no-op
  ul._novaHtml = q.map(queueRowHtml).join('');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    for (const el of ul.children) el.style.transition = '';
  }));
  api('/queue/move', { method: 'POST', body: { from, to } })
    .then(() => refreshState(true))
    .catch((err) => { toastErr(err); ul._novaHtml = null; refreshState(true); });
}

const qList = $('#queue-list');
qList.addEventListener('dragstart', (e) => e.preventDefault());
qList.addEventListener('touchmove', (e) => { if (queueDrag && queueDrag.active) e.preventDefault(); }, { passive: false });
qList.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  const li = e.target.closest('.queue-item');
  if (!li || e.target.closest('button')) return;
  if (queueDrag) queueDragEnd(false);
  const from = qItems(qList).indexOf(li);
  if (from < 0) return;
  const d = {
    ul: qList, li, pointerId: e.pointerId, touch: e.pointerType !== 'mouse',
    startX: e.clientX, startY: e.clientY, from, to: from,
    startTop: li.offsetTop, h: li.offsetHeight,
    queue: (S.state && S.state.queue ? S.state.queue.slice() : []),
    active: false, timer: 0,
  };
  queueDrag = d;
  if (d.touch) d.timer = setTimeout(() => { if (queueDrag === d) queueDragStart(d); }, 220); // long-press to grab on touch
});
qList.addEventListener('pointermove', (e) => {
  const d = queueDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  if (!d.active) {
    const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY);
    if (d.touch) {
      if (dist > 9) { clearTimeout(d.timer); queueDrag = null; } // finger is scrolling, not grabbing
      return;
    }
    if (dist < 4) return;
    queueDragStart(d);
  }
  queueDragMove(e);
});
qList.addEventListener('pointerup', (e) => {
  const d = queueDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  queueDragEnd(d.active);
});
qList.addEventListener('pointercancel', (e) => {
  const d = queueDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  queueDragEnd(false);
});

/* ── listeners + stats ── */
function renderListeners() {
  const st = S.state;
  if (!st) return;
  const ul = $('#listener-list');
  const list = st.listeners || [];
  setHTML(ul, list.length
    ? list.map((c) => `<li>${esc(c.name || '؟')}</li>`).join('')
    : `<li class="empty">${ICO.headphones}<span>کسی در کانال بات نیست</span></li>`);
}
function renderStats() {
  const stats = (S.state && S.state.stats) || {};
  const bySrc = stats.bySource || {};
  const top = Object.entries(stats.byTrack || {}).sort((a, b) => b[1] - a[1]).slice(0, 5);
  setHTML($('#stats-box'), `
    <div class="stat">${ICO.bolt}<span>کل پخش‌ها</span><b>${fa(stats.plays || 0)}</b></div>
    <div class="stat">${BRAND.youtube}<span>یوتیوب</span><b>${fa(bySrc.youtube || 0)}</b></div>
    <div class="stat">${BRAND.soundcloud}<span>ساندکلاد</span><b>${fa(bySrc.soundcloud || 0)}</b></div>
    <div class="stat">${BRAND.spotify}<span>اسپاتیفای</span><b>${fa(bySrc.spotify || 0)}</b></div>
    <div class="stat">${ICO.radio}<span>رادیو</span><b>${fa(bySrc.radio || 0)}</b></div>
    ${top.length ? '<div class="stat wide">' + ICO.heart + '<span>محبوب‌ها</span><b class="stat-top">' + esc(top.map(([t, n]) => t + ' ×' + fa(n)).join('، ')) + '</b></div>' : ''}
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
  // keep the selected tab visible when the strip scrolls on narrow screens
  if (b.scrollIntoView) b.scrollIntoView({ inline: 'center', block: 'nearest' });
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
  if (b.dataset.tab === 'likes') renderLikes();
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

function skeletonResults(n = 6) {
  return Array.from({ length: n }, () => `
    <div class="result sk-result" aria-hidden="true">
      <span class="sk-art"></span>
      <div class="meta"><span class="sk-line w60"></span><span class="sk-line w40"></span><span class="sk-line w25"></span></div>
    </div>`).join('');
}

async function doSearch(q) {
  const statusEl = $('#search-status');
  const btn = $('#search-btn');
  statusEl.hidden = false;
  statusEl.textContent = 'در حال جستجو…';
  setHTML($('#search-results'), skeletonResults());
  if (btn) { btn.classList.add('pending'); btn.setAttribute('aria-busy', 'true'); }
  try {
    const j = await api('/search?tab=' + encodeURIComponent(S.searchTab) + '&q=' + encodeURIComponent(q));
    S.searchResults = j.results || [];
    statusEl.hidden = true;
    $('#sort-row').hidden = S.searchTab === 'spotify';
    renderSearchResults();
  } catch (err) {
    setHTML($('#search-results'), '');
    statusEl.textContent = 'جستجو ناموفق: ' + err.message;
  } finally {
    if (btn) { btn.classList.remove('pending'); btn.removeAttribute('aria-busy'); }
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
    setHTML(box, `<div class="empty empty-lg" style="grid-column:1/-1"><span class="empty-ico">${ICO.search}</span><b>نتیجه‌ای پیدا نشد</b><span class="empty-sub">عبارت دیگری را امتحان کن یا منبع جستجو را عوض کن.</span></div>`);
    return;
  }
  setHTML(box, arr.map((r, i) => {
    const dur = r.duration ? (r.duration > 10000 ? faTime(r.duration / 1000) : faTime(r.duration)) : '';
    const views = r.views ? fa(Number(r.views).toLocaleString('en-US').replace(/,/g, '،')) : '';
    const liked = ((S.state && S.state.likes) || []).some((x) => x.id === r.id);
    return `
    <div class="result">
      <img src="${esc(coverOf(r))}" onerror="this.src='/assets/logo.png'">
      <div class="meta">
        <div class="t">${esc(r.title)}</div>
        <div class="a">${esc(r.artist || '')}</div>
        <div class="n">
          <span class="src-badge badge-${esc(r.source)}">${brandIcon(r.source)}<span>${esc(SRC_LABEL[r.source] || r.source || '')}</span></span>
          ${dur ? `<span class="n-stat">${ICO.clock}${dur}</span>` : ''}
          ${views ? `<span class="n-stat">${ICO.eye}${views}</span>` : ''}
          ${r.likes ? `<span class="n-stat">${ICO.heart}${fa(r.likes)}</span>` : ''}
        </div>
      </div>
      <div class="acts">
        <button class="btn btn-primary btn-xs" data-play="${i}" title="پخش">${ICO.play}<span>پخش</span></button>
        <button class="btn btn-ghost btn-xs" data-addq="${i}" title="افزودن به صف">${ICO.queue}<span>صف</span></button>
        <button class="btn btn-ghost btn-xs" data-addpl="${i}" title="افزودن به پلی‌لیست">${ICO.list}<span>پلی‌لیست</span></button>
        <button class="btn btn-ghost btn-xs like-btn${liked ? ' liked' : ''}" data-like="${i}" title="لایک" aria-label="لایک" aria-pressed="${liked}">${ICO.heart}</button>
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
  else if (b.dataset.like !== undefined) likeItem(item, b);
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
    toast('به صف اضافه شد');
    refreshState(true);
  } catch (err) { toastErr(err); }
}

// heart pop + ring + sparks; the button stays "liked" while the track is in likes
function likePop(btn, wasLiked) {
  btn.classList.add('liked');
  btn.setAttribute('aria-pressed', 'true');
  btn.classList.remove('pop');
  void btn.offsetWidth; // restart the animation
  btn.classList.add('pop');
  const n = wasLiked ? 4 : 8;
  for (let k = 0; k < n; k++) {
    const s = document.createElement('i');
    s.className = 'like-spark';
    const ang = (Math.PI * 2 * k) / n + Math.random() * 0.5;
    const dist = 15 + Math.random() * 12;
    s.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(1) + 'px');
    s.style.setProperty('--dy', (Math.sin(ang) * dist).toFixed(1) + 'px');
    s.style.animationDelay = Math.round(Math.random() * 70) + 'ms';
    btn.appendChild(s);
    setTimeout(() => s.remove(), 850);
  }
  clearTimeout(btn._popT);
  btn._popT = setTimeout(() => btn.classList.remove('pop'), 760);
}

async function likeItem(item, btn) {
  const already = ((S.state && S.state.likes) || []).some((x) => x.id === item.id);
  if (btn) likePop(btn, already);
  if (already) { toast('این آهنگ از قبل لایک شده'); return; }
  try {
    await api('/like', { method: 'POST', body: item });
    toast('به لایک‌ها اضافه شد');
    refreshState(true);
  } catch (err) {
    if (btn) { btn.classList.remove('liked', 'pop'); btn.setAttribute('aria-pressed', 'false'); }
    toastErr(err);
  }
}

/* playlist chooser popover */
function openPlaylistMenu(x, y, item) {
  closePlaylistMenu();
  const pls = (S.state && S.state.playlists) || [];
  const menu = document.createElement('div');
  menu.id = 'pl-menu';
  menu.style.cssText = 'position:fixed;z-index:60;background:var(--card2);border:1px solid var(--green);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:6px;min-width:190px;box-shadow:0 10px 40px rgba(0,0,0,.5)';
  menu.innerHTML = pls.map((p) => `<button class="btn btn-ghost btn-sm" data-plid="${p.id}">${ICO.list}<span>${esc(p.name)}</span></button>`).join('')
    + `<button class="btn btn-primary btn-sm" id="pl-new">${ICO.plus}<span>پلی‌لیست جدید</span></button>`;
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
        toast('به پلی‌لیست اضافه شد');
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
  // only real, visible artwork counts — stations without a cover keep their tile
  const imgs = Array.from(root.querySelectorAll('img')).filter((img) => !img.hidden && img.getAttribute('src'));
  const waits = imgs.map((img) => new Promise((res) => {
    if (img.complete && img.naturalWidth) return res();
    img.addEventListener('load', res, { once: true });
    img.addEventListener('error', res, { once: true });
  }));
  // also wait for covers that are still being preloaded (setCoverImg) for these cards
  const pending = Array.from(pendingImgLoads);
  return Promise.race([Promise.all(waits.concat(pending)), sleep(timeout)]);
}
// Station covers never fall back to the NOVA logo: a station without artwork
// shows its coloured initial tile, and the image only appears once it is fully
// decoded (so there is never a blank or broken frame).
function setCoverImg(img, url) {
  if (!img) return Promise.resolve();
  if (!url) { img.hidden = true; return Promise.resolve(); }
  if (img.dataset.want === url) {
    if (img.getAttribute('src') === url) img.hidden = false;
    return Promise.resolve();
  }
  img.dataset.want = url;
  const p = new Promise((resolve) => {
    const pre = new Image();
    pre.onload = () => { if (img.dataset.want === url) { img.src = url; img.hidden = false; } resolve(); };
    pre.onerror = () => { if (img.dataset.want === url) img.hidden = true; resolve(); };
    pre.src = url;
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
      c.style.setProperty('--i', Math.min(i, 14));
      c.classList.add('rc-in');
    });
  });
}
// One-time reveal for the radio tab: give the first metadata snapshot a short
// head start (so as many covers as possible are already there), preload them,
// then show the cards with the stagger animation. The loader never holds the
// user for long: stations without a cover yet just show their coloured tile and
// pick up artwork later. After the reveal the cards are only patched in place.
async function revealRadiosOnce() {
  if (S.radioRevealed || S.radioRevealing) return;
  S.radioRevealing = true;
  const loader = $('#radio-loader');
  if (loader) loader.hidden = false;
  try {
    if (!S.state) await Promise.race([stateReady, sleep(4000)]);
    // state arrives late → renderRadios() kicks the reveal again, so just bail here
    if (S.state) {
      // short head start only: the full snapshot for 39 stations takes a few seconds
      // (ICY + iTunes), so cards appear with their coloured tiles and covers fill in
      await Promise.race([loadRadioMetaOnce(), sleep(900)]);
      // freeze the artwork of every station that has a cover right now
      const radios = (S.state && S.state.radios) || [];
      for (const r of radios) {
        const cover = S.radioMeta[r.id] && S.radioMeta[r.id].cover;
        if (cover && !(r.id in S.radioCover)) S.radioCover[r.id] = cover;
      }
      renderRadios(); // applies frozen covers (preloads them, never swaps later)
      await whenImagesReady(document.querySelector('.tab-page[data-page="radio"]'), 900);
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
function radioGroupLabel(r) {
  if (r.custom) return 'شخصی';
  return ({ fa: 'فارسی', intl: 'خارجی', pick: 'منتخب' })[r.group] || 'رادیو';
}
function radioMatches(r) {
  if (!r.custom && S.radioGroup !== 'all' && r.group !== S.radioGroup) return false;
  const q = S.radioQuery.trim().toLowerCase();
  if (!q) return true;
  return (r.name + ' ' + (r.desc || '') + ' ' + r.id + ' ' + radioGroupLabel(r)).toLowerCase().includes(q);
}
function visibleRadioIds() {
  const radios = (S.state && S.state.radios) || [];
  return radios.filter(radioMatches).map((r) => r.id);
}
function radioInitial(r) {
  const s = String(r.name || '?').trim();
  return s ? s[0].toUpperCase() : '?';
}
function radioCard(r) {
  const hue = Number.isFinite(+r.hue) ? +r.hue : 152;
  return `
  <article class="radio-card" data-radio="${esc(r.id)}" style="--h:${hue}" tabindex="0" role="button" aria-label="پخش رادیو ${esc(r.name)}">
    <span class="rc-aura" aria-hidden="true"></span>
    ${r.custom ? `<button class="btn btn-ghost btn-xs ico-btn danger rc-del" data-rdel="${esc(r.id)}" title="حذف رادیو" aria-label="حذف رادیو">${ICO.x}</button>` : ''}
    <div class="rc-main">
      <div class="rc-art">
        <span class="rc-art-fb" aria-hidden="true">${esc(radioInitial(r))}</span>
        <img class="rc-cover" alt="" hidden onerror="this.onerror=null;this.hidden=true">
        <span class="rc-art-play" aria-hidden="true">${ICO.play}</span>
      </div>
      <div class="rc-titles">
        <div class="rc-name">${esc(r.name)}</div>
        <div class="rc-desc">${esc(r.desc || 'استریم زنده')}</div>
        <div class="rc-tags"><span class="rc-group">${esc(radioGroupLabel(r))}</span><span class="rc-listeners"></span></div>
      </div>
      <div class="rc-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    </div>
    <div class="rc-now">
      <span class="rc-live"></span>
      <div class="rc-now-body">
        <img class="rc-now-cover" alt="" hidden onerror="this.onerror=null;this.hidden=true">
        <span class="rc-now-title" hidden></span>
        <span class="hint rc-now-hint">استریم زنده</span>
      </div>
    </div>
  </article>`;
}
function patchRadioCard(r) {
  const card = document.querySelector('.radio-card[data-radio="' + String(r.id).replace(/"/g, '\\"') + '"]');
  if (!card) return;
  const meta = S.radioMeta[r.id] || {};
  const cur = S.state && S.state.song;
  const playing = !!cur && cur.source === 'radio' && cur.id === 'radio:' + r.id;
  card.classList.toggle('playing', playing);

  // artwork is frozen once a station has shown a real cover (see revealRadiosOnce);
  // stations that still have none keep their coloured tile and adopt the first
  // cover that arrives later — the image is only revealed after it has decoded.
  if (meta.cover && !(r.id in S.radioCover)) S.radioCover[r.id] = meta.cover;
  const art = S.radioCover[r.id] || '';
  setCoverImg(card.querySelector('.rc-cover'), art);

  const nowImg = card.querySelector('.rc-now-cover');
  const nowTitle = card.querySelector('.rc-now-title');
  const nowHint = card.querySelector('.rc-now-hint');
  const hasTitle = !!meta.title;
  if (hasTitle) {
    if (nowTitle && nowTitle.textContent !== meta.title) nowTitle.textContent = meta.title;
    setCoverImg(nowImg, art);
  } else {
    if (nowTitle && nowTitle.textContent) nowTitle.textContent = '';
    if (nowImg) nowImg.hidden = true;
  }
  if (nowTitle) nowTitle.hidden = !hasTitle;
  if (nowHint) nowHint.hidden = hasTitle;
  card.classList.toggle('has-title', hasTitle);

  const live = card.querySelector('.rc-live');
  const liveText = hasTitle ? 'زنده' : '';
  if (live && live.textContent !== liveText) live.textContent = liveText;

  const listeners = playing && S.state.listeners ? S.state.listeners.length : null;
  const hintHtml = listeners != null
    ? ICO.headphones + '<span>' + fa(listeners) + ' شنونده</span>'
    : '';
  const lis = card.querySelector('.rc-listeners');
  if (lis) setHTML(lis, hintHtml);
}
function buildRadioGrid(grid, list, kind) {
  if (!grid) return;
  if (!list.length) {
    let title, sub;
    if (kind === 'custom') {
      title = S.radioQuery.trim() ? 'رادیوی شخصی با این نام نداری' : 'هنوز رادیوی شخصی نداری';
      sub = 'نام و لینک استریم را پایین وارد کن و «افزودن» را بزن.';
    } else {
      title = 'ایستگاهی پیدا نشد';
      sub = 'عبارت دیگری را جستجو کن یا دسته‌بندی را روی «همه» بگذار.';
    }
    setHTML(grid, `<div class="empty empty-lg radio-empty" style="grid-column:1/-1"><span class="empty-ico">${ICO.radio}</span><b>${title}</b><span class="empty-sub">${sub}</span></div>`);
    return;
  }
  setHTML(grid, list.map((r) => radioCard(r)).join(''));
  for (const r of list) patchRadioCard(r);
  // a station added after the one-time reveal, or a filter/search change,
  // should animate in immediately instead of waiting for another reveal
  if (S.radioRevealed) revealCardsNow(grid);
}
function renderRadios() {
  const st = S.state;
  if (!st) return;
  const radios = st.radios || [];
  const allDef = radios.filter((r) => !r.custom);
  const def = allDef.filter(radioMatches);
  const cus = radios.filter((r) => r.custom && radioMatches(r));
  const cnt = $('#radio-count');
  if (cnt) cnt.textContent = fa(allDef.length);
  const ccnt = $('#radio-custom-count');
  if (ccnt) ccnt.textContent = fa(radios.length - allDef.length);
  const filterKey = S.radioGroup + '\u0001' + S.radioQuery;
  const defSig = filterKey + '\u0001' + radiosSignature(def);
  const cusSig = filterKey + '\u0001' + radiosSignature(cus);
  if (defSig !== S.radioSigDef) {
    S.radioSigDef = defSig;
    buildRadioGrid($('#radio-grid'), def, 'default');
  }
  if (cusSig !== S.radioSigCus) {
    S.radioSigCus = cusSig;
    buildRadioGrid($('#radio-custom-grid'), cus, 'custom');
  }
  for (const r of radios) patchRadioCard(r);
  // radio tab open but the one-time reveal has not run yet (e.g. the state
  // snapshot arrived late) → start it now
  if (!S.radioRevealed && !S.radioRevealing && radios.length && isRadioVisible()) revealRadiosOnce();
}
$('#radio-grid').addEventListener('click', radioClick);
$('#radio-custom-grid').addEventListener('click', radioClick);
$('#radio-grid').addEventListener('keydown', radioKey);
$('#radio-custom-grid').addEventListener('keydown', radioKey);
function radioKey(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const card = e.target.closest('.radio-card');
  if (!card || e.target.closest('[data-rdel]')) return;
  e.preventDefault();
  card.click();
}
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
    toast('رادیو در حال پخش');
    refreshState(true);
  } catch (err) { toastErr(err); }
}
let radioMetaKey = '';
let radioMetaReady = null;
let radioMetaInflight = null;
let radioMetaDebounce = null;
function fetchRadioMeta() {
  if (radioMetaInflight) return radioMetaInflight; // share one request between prefetch + tab open + poll
  radioMetaInflight = (async () => {
    const st = S.state;
    if (!st) return false;
    // only ask for the stations currently on screen (39 on «همه», fewer when
    // filtered) — keeps the poll light while still filling every visible card
    const ids = visibleRadioIds().join(',');
    if (!ids) return true;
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
// filter/search changed → the visible station set changed, so pull a fresh snapshot
function refreshRadioMetaSoon() {
  radioMetaKey = '';
  clearTimeout(radioMetaDebounce);
  radioMetaDebounce = setTimeout(() => { if (isRadioVisible()) fetchRadioMeta(); }, 220);
}
$('#radio-search').addEventListener('input', (e) => {
  S.radioQuery = e.target.value || '';
  renderRadios();
  refreshRadioMetaSoon();
});
$('#radio-chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-rgroup]');
  if (!b) return;
  S.radioGroup = b.dataset.rgroup;
  $$('#radio-chips .rchip').forEach((c) => c.classList.toggle('active', c === b));
  renderRadios();
  refreshRadioMetaSoon();
});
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
  S.radioTimer = setInterval(fetchRadioMeta, 20000);
}
function stopRadioMeta() { if (S.radioTimer) { clearInterval(S.radioTimer); S.radioTimer = null; } }
$('#radio-add').addEventListener('click', () => withPending($('#radio-add'), async () => {
  const name = $('#radio-name').value.trim();
  const url = $('#radio-url').value.trim();
  if (!name || !/^https?:\/\//.test(url)) return toast('نام و لینک استریم معتبر بده');
  try {
    await api('/radios', { method: 'POST', body: { name, url } });
    $('#radio-name').value = ''; $('#radio-url').value = '';
    toast('رادیو اضافه شد');
    refreshState(true);
    refreshRadioMetaSoon();
  } catch (err) { toastErr(err); }
}));

/* ─────────────────────────── playlists ─────────────────────────── */
// A Spotify playlist is ONE library card: its tracks are never stored, only
// fetched from Spotify when the card is played (see POST /playlists/:id/play).
function plIsSpotify(p) { return !!(p && p.spotify && p.spotify.link); }
function plCount(p) {
  if (plIsSpotify(p)) return p.spotify.total != null ? p.spotify.total : (p.items || []).length;
  return (p.items || []).length;
}
function plKindLabel(p) {
  if (!plIsSpotify(p)) return 'پلی‌لیست شخصی';
  return p.spotify.kind === 'album' ? 'آلبوم اسپاتیفای' : (p.spotify.kind === 'track' ? 'آهنگ اسپاتیفای' : 'پلی‌لیست اسپاتیفای');
}
function plCountText(p) {
  const n = plCount(p);
  if (!plIsSpotify(p)) return fa(n) + ' آهنگ';
  const more = p.spotify.totalCapped || n >= 100 ? '+' : '';
  const kind = p.spotify.kind === 'album' ? 'آلبوم' : (p.spotify.kind === 'track' ? 'آهنگ' : 'پلی‌لیست');
  return fa(n) + more + ' آهنگ · ' + kind + ' اسپاتیفای';
}
function plCoverHtml(p, cls) {
  const sp = plIsSpotify(p);
  const img = (sp && p.spotify.cover) || ((p.items || []).find((x) => x && x.cover) || {}).cover;
  if (img) return `<span class="${cls}"><img src="${esc(img)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='/assets/logo.png'"></span>`;
  return `<span class="${cls} ${sp ? 'is-sp' : 'is-pl'}">${sp ? BRAND.spotify : ICO.list}</span>`;
}
function renderPlaylists() {
  const st = S.state;
  if (!st) return;
  const pls = st.playlists || [];
  const cnt = $('#pl-count');
  if (cnt) cnt.textContent = fa(pls.length);
  setHTML($('#pl-list'), pls.length
    ? pls.map((p) => {
        const sp = plIsSpotify(p);
        return `<li data-pl="${esc(p.id)}" class="pl-row${S.activePlaylist === p.id ? ' active' : ''}">
          ${plCoverHtml(p, 'pl-row-cover')}
          <span class="grow pl-row-text">
            <span class="pl-row-name">${esc(p.name)}</span>
            <span class="pl-row-sub">${sp ? `<i class="pl-sp-dot" aria-hidden="true">${BRAND.spotify}</i>` : ''}${esc(plCountText(p))}</span>
          </span>
          <span class="pl-row-acts">
            <button class="btn btn-ghost btn-xs ico-btn" data-plplay="${esc(p.id)}" title="پخش پلی‌لیست" aria-label="پخش پلی‌لیست">${ICO.play}</button>
            <button class="btn btn-ghost btn-xs ico-btn danger" data-pldel="${esc(p.id)}" title="حذف پلی‌لیست" aria-label="حذف پلی‌لیست">${ICO.x}</button>
          </span>
        </li>`;
      }).join('')
    : `<li class="empty empty-lg"><span class="empty-ico">${ICO.list}</span><b>پلی‌لیستی نداری</b><span class="empty-sub">از بالا یکی بساز یا لینک اسپاتیفای را اضافه کن.</span></li>`);
  renderPlaylistDetail();
}
function renderPlaylistDetail() {
  const pl = ((S.state && S.state.playlists) || []).find((p) => p.id === S.activePlaylist);
  const hero = $('#pl-hero');
  const ul = $('#pl-items');
  if (!hero || !ul) return;
  if (!pl) {
    setHTML(hero, `<div class="pl-empty">
      <span class="pl-empty-ico">${ICO.list}</span>
      <b>پلی‌لیست‌هایت اینجا جمع می‌شوند</b>
      <span class="empty-sub">از ستون کنار یکی را انتخاب کن، پلی‌لیست بساز یا لینک اسپاتیفای را اضافه کن — آهنگ‌های پلی‌لیست اسپاتیفای موقع پخش خودکار خوانده می‌شوند.</span>
    </div>`);
    ul.hidden = true;
    setHTML(ul, '');
    return;
  }
  const sp = plIsSpotify(pl);
  const items = Array.isArray(pl.items) ? pl.items : [];
  const artist = sp && pl.spotify.artist ? `<span class="pl-hero-artist">${esc(pl.spotify.artist)}</span>` : '';
  setHTML(hero, `
    <div class="pl-hero-inner">
      ${plCoverHtml(pl, 'pl-hero-cover')}
      <div class="pl-hero-meta">
        <div class="pl-hero-kicker">${sp ? BRAND.spotify : ICO.list}<span>${plKindLabel(pl)}</span></div>
        <h2 class="pl-hero-title">${esc(pl.name)}</h2>
        <div class="pl-hero-sub">${artist}<span class="pl-hero-count">${ICO.headphones}${esc(plCountText(pl))}</span></div>
        <div class="pl-hero-actions">
          <button class="btn btn-primary" type="button" data-plhero-play="${esc(pl.id)}">${ICO.play}<span>پخش همه</span></button>
          <button class="btn btn-ghost" type="button" data-plhero-shuffle="${esc(pl.id)}">${ICO.shuffle}<span>پخش تصادفی</span></button>
          ${sp ? `<a class="btn btn-ghost" href="${esc(pl.spotify.link)}" target="_blank" rel="noopener">${ICO.external}<span>باز کردن در اسپاتیفای</span></a>` : ''}
        </div>
      </div>
    </div>
    ${sp ? `<p class="pl-sp-note"><span class="pl-sp-mark" aria-hidden="true">${BRAND.spotify}</span><span>آهنگ‌های این پلی‌لیست ذخیره نمی‌شوند؛ وقتی «پخش همه» را بزنی NOVA فهرست را همان لحظه از اسپاتیفای می‌خواند و یکی‌یکی پخش می‌کند.</span></p>` : ''}
    ${sp && !items.length ? `<div class="pl-sp-steps">
      <div class="pl-sp-step"><span class="pl-sp-step-ico">${ICO.link}</span><b>فقط یک کارت تمیز</b><span>از لینک فقط نام، کاور و تعداد آهنگ‌ها نگه داشته می‌شود، نه صدها ردیف.</span></div>
      <div class="pl-sp-step"><span class="pl-sp-step-ico">${ICO.play}</span><b>پخش زنده</b><span>با زدن «پخش همه» فهرست همان لحظه از اسپاتیفای خوانده و پخش می‌شود.</span></div>
      <div class="pl-sp-step"><span class="pl-sp-step-ico">${ICO.queue}</span><b>صف خودکار</b><span>آهنگ‌های بعدی خودکار به صف اضافه می‌شوند و بدون وقفه پخش می‌شوند.</span></div>
    </div>` : ''}`);
  if (sp && !items.length) {
    // lazy Spotify playlist: nothing to list until it is played
    ul.hidden = true;
    setHTML(ul, '');
    return;
  }
  ul.hidden = false;
  setHTML(ul, items.length
    ? items.map((it, i) => `
      <li>
        <span class="idx">${fa(i + 1)}</span>
        <img src="${esc(coverOf(it))}" onerror="this.src='/assets/logo.png'" alt="">
        <div class="grow"><div class="t">${esc(it.title)}</div>${it.artist ? `<div class="sub">${esc(it.artist)}</div>` : ''}</div>
        <div class="acts">
          <button class="btn btn-ghost btn-xs ico-btn" data-itplay="${i}" title="پخش" aria-label="پخش">${ICO.play}</button>
          <button class="btn btn-ghost btn-xs ico-btn" data-itq="${i}" title="افزودن به صف" aria-label="افزودن به صف">${ICO.plus}</button>
          <button class="btn btn-ghost btn-xs ico-btn danger" data-itdel="${i}" title="حذف از پلی‌لیست" aria-label="حذف">${ICO.x}</button>
        </div>
      </li>`).join('')
    : `<li class="empty empty-lg"><span class="empty-ico">${ICO.list}</span><b>این پلی‌لیست خالی است</b><span class="empty-sub">از تب جستجو آهنگ اضافه کن تا اینجا بیاید.</span></li>`);
}
async function playPlaylist(id, shuffle) {
  await api('/playlists/' + encodeURIComponent(id) + '/play', { method: 'POST', body: shuffle ? { shuffle: true } : {} });
  toast(shuffle ? 'پخش تصادفی شروع شد' : 'پلی‌لیست در حال پخش است');
  refreshState(true);
}
$('#pl-list').addEventListener('click', async (e) => {
  const play = e.target.closest('[data-plplay]');
  const del = e.target.closest('[data-pldel]');
  const li = e.target.closest('[data-pl]');
  try {
    if (play) {
      toast('در حال آماده‌سازی پلی‌لیست…');
      await playPlaylist(play.dataset.plplay, false);
    } else if (del) {
      await api('/playlists/' + encodeURIComponent(del.dataset.pldel), { method: 'DELETE' });
      if (S.activePlaylist === del.dataset.pldel) S.activePlaylist = null;
      toast('پلی‌لیست حذف شد');
      refreshState(true);
    } else if (li) {
      S.activePlaylist = li.dataset.pl;
      renderPlaylists();
    }
  } catch (err) { toastErr(err); }
});
$('#pl-hero').addEventListener('click', async (e) => {
  const play = e.target.closest('[data-plhero-play]');
  const shuf = e.target.closest('[data-plhero-shuffle]');
  if (!play && !shuf) return;
  try {
    toast('در حال آماده‌سازی پلی‌لیست…');
    await playPlaylist((play || shuf).dataset.plheroPlay || (play || shuf).dataset.plheroShuffle, !!shuf);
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
$('#pl-add').addEventListener('click', () => withPending($('#pl-add'), async () => {
  const name = $('#pl-name').value.trim();
  if (!name) return toast('نام پلی‌لیست را بنویس');
  try {
    const j = await api('/playlists', { method: 'POST', body: { name } });
    $('#pl-name').value = '';
    if (j && j.playlist && j.playlist.id) S.activePlaylist = j.playlist.id;
    toast('پلی‌لیست ساخته شد');
    refreshState(true);
  } catch (err) { toastErr(err); }
}));
async function addSpotifyPlaylist() {
  const input = $('#pl-sp-link');
  const link = input.value.trim();
  if (!link) return toast('لینک اسپاتیفای را بده');
  if (!/open\.spotify\.com|spotify:/.test(link)) return toast('این لینک اسپاتیفای نیست');
  toast('در حال خواندن اطلاعات از اسپاتیفای…');
  const j = await api('/playlists/spotify', { method: 'POST', body: { link } });
  input.value = '';
  if (j && j.playlist && j.playlist.id) S.activePlaylist = j.playlist.id;
  toast(j && j.existing ? 'این پلی‌لیست از قبل در کتابخانه‌ات هست' : 'پلی‌لیست اسپاتیفای اضافه شد');
  refreshState(true);
}
$('#pl-sp-add').addEventListener('click', () => withPending($('#pl-sp-add'), async () => {
  try { await addSpotifyPlaylist(); } catch (err) { toastErr(err); }
}));
$('#pl-sp-link').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  withPending($('#pl-sp-add'), async () => {
    try { await addSpotifyPlaylist(); } catch (err) { toastErr(err); }
  });
});

/* ── likes (their own tab, no longer mixed into the playlist library) ── */
function renderLikes() {
  const likes = (S.state && S.state.likes) || [];
  const cnt = $('#likes-count');
  if (cnt) cnt.textContent = fa(likes.length);
  const all = $('#likes-play-all');
  if (all) all.disabled = !likes.length;
  const ul = $('#like-list');
  if (!ul) return;
  setHTML(ul, likes.length
    ? likes.map((it, i) => `
      <li>
        <span class="idx">${fa(i + 1)}</span>
        <img src="${esc(coverOf(it))}" onerror="this.src='/assets/logo.png'" alt="">
        <div class="grow"><div class="t">${esc(it.title)}</div>${it.artist ? `<div class="sub">${esc(it.artist)}</div>` : ''}</div>
        <div class="acts">
          <button class="btn btn-ghost btn-xs ico-btn" data-lkplay="${esc(it.id)}" title="پخش" aria-label="پخش">${ICO.play}</button>
          <button class="btn btn-ghost btn-xs ico-btn danger" data-lkdel="${esc(it.id)}" title="حذف از لایک‌ها" aria-label="حذف">${ICO.x}</button>
        </div>
      </li>`).join('')
    : `<li class="empty empty-lg"><span class="empty-ico">${ICO.heart}</span><b>هنوز چیزی لایک نکردی</b><span class="empty-sub">قلب آهنگ‌های محبوبت را در نتایج جستجو بزن تا اینجا جمع شوند.</span></li>`);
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
$('#likes-play-all').addEventListener('click', () => withPending($('#likes-play-all'), async () => {
  const likes = (S.state && S.state.likes) || [];
  if (!likes.length) return toast('هنوز چیزی لایک نکردی');
  try {
    toast('در حال آماده‌سازی لایک‌ها…');
    await botPlayOrResolve(likes[0]);
    for (const it of likes.slice(1)) {
      if (it.url) { await api('/queue', { method: 'POST', body: it }); continue; }
      try {
        const j = await api('/spotify', { method: 'POST', body: { link: it.id } });
        if (j && j.items && j.items[0]) await api('/queue', { method: 'POST', body: j.items[0] });
      } catch {}
    }
    toast(likes.length > 1 ? 'لایک‌ها در حال پخش و در صف هستند' : 'در حال پخش…');
    refreshState(true);
  } catch (err) { toastErr(err); }
}));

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
$('#set-save-conn').addEventListener('click', () => withPending($('#set-save-conn'), async () => {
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
}));
$('#set-save-perm').addEventListener('click', () => withPending($('#set-save-perm'), async () => {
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
}));
$('#set-save-pass').addEventListener('click', () => withPending($('#set-save-pass'), async () => {
  const cur = $('#set-pass-cur').value;
  const next = $('#set-pass-new').value;
  if (next.length < 6) { toast('رمز جدید باید حداقل ۶ کاراکتر باشد'); return; }
  if (next !== $('#set-pass-new2').value) { toast('تکرار رمز با رمز جدید یکی نیست'); return; }
  try {
    await api('/password', { method: 'POST', body: { current: cur, next } });
    $('#set-pass-cur').value = $('#set-pass-new').value = $('#set-pass-new2').value = '';
    toast('رمز پنل عوض شد — دستگاه‌های دیگری بیرون رفتند');
  } catch (err) {
    const msg = { bad_password: 'رمز فعلی اشتباه است', same_password: 'رمز جدید باید با رمز فعلی فرق کند', short_password: 'رمز جدید باید حداقل ۶ کاراکتر باشد' }[err.message];
    toast(msg || ('خطا: ' + err.message));
  }
}));

/* refresh settings tab when opened */
$('#tabs').addEventListener('click', (e) => {
  if (e.target.closest('[data-tab="settings"]')) fillSettings();
});

/* ─────────────────────────── console section (collapsible) ─────────────────────────── */
(function initConsole() {
  const card = $('#console-card');
  const btn = $('#console-toggle');
  const body = $('#console-body');
  if (!card || !btn || !body) return;
  const KEY = 'nova.consoleOpen';
  const apply = (open) => {
    card.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    body.inert = !open;
    body.setAttribute('aria-hidden', open ? 'false' : 'true');
  };
  let open = false;
  try { open = localStorage.getItem(KEY) === '1'; } catch {}
  apply(open);
  btn.addEventListener('click', () => {
    open = !open;
    apply(open);
    try { localStorage.setItem(KEY, open ? '1' : '0'); } catch {}
    if (open) {
      const c = $('#console'); if (c) c.scrollTop = c.scrollHeight;
      // make sure the opened terminal is not hidden under the sticky dock
      setTimeout(() => {
        const r = card.getBoundingClientRect();
        const dockH = (($('#dock') && $('#dock').offsetHeight) || 0) + 24;
        const over = r.bottom - (window.innerHeight - dockH);
        if (over > 0) window.scrollBy({ top: Math.max(0, Math.min(over, r.top - 90)), behavior: 'smooth' });
      }, 470);
    }
  });
})();

boot();

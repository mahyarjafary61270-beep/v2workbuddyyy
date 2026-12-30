/* NOVA FX — dock player, 3D card tilt, dynamic accent, cursor glow */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const FA = '۰۱۲۳۴۵۶۷۸۹';
  const fa = (x) => String(x).replace(/\d/g, (d) => FA[d]);
  const DEFAULT_ACCENT = '#2ee56b';
  const NO_TRACK = 'چیزی در حال پخش نیست';

  const state = {
    url: null,
    title: null,
    artist: null,
    playing: false,
    accent: DEFAULT_ACCENT,
    coverGlow: null,
    paused: true,
  };

  function setText(el, txt) {
    if (el && el.textContent !== txt) el.textContent = txt;
  }
  function setRangeFill(el, v) {
    if (el) el.style.setProperty('--val', Math.max(0, Math.min(100, +v || 0)) + '%');
  }
  function emit(name, detail) {
    try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch {}
  }

  /* ── dynamic accent from album artwork ── */
  const accentCache = {};
  // RGB (0..1) → hex, with a gentle saturation/lightness lift so the colour reads
  // as a glow instead of a muddy dark average.
  function hslHex(h, s, l) {
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    const to = (x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, '0');
    return '#' + to(f(0)) + to(f(8)) + to(f(4));
  }
  // The glow behind the sleeve belongs to the artwork: no brand-green blending.
  // Colourful covers keep their own hue (boosted a little); monochrome covers
  // (black & white photos) get a soft silver-white glow instead of green.
  function coverGlowColor(r, g, b) {
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    const l = (mx + mn) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1) || 1);
    let h = 0;
    if (d) {
      if (mx === r) h = ((g - b) / d) % 6;
      else if (mx === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    if (s < 0.12) return hslHex(h, 0.05, 0.82);
    return hslHex(h, Math.min(0.9, Math.max(0.52, s * 1.2 + 0.16)), 0.6);
  }
  function analyzeCover(url) {
    return new Promise((resolve) => {
      if (!url) return resolve(null);
      if (accentCache[url]) return resolve(accentCache[url]);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = c.height = 40;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, 40, 40);
          const d = ctx.getImageData(0, 0, 40, 40).data;
          let r = 0, g = 0, b = 0, w = 0;
          for (let i = 0; i < d.length; i += 4) {
            const R = d[i], G = d[i + 1], B = d[i + 2];
            const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
            const sat = mx === 0 ? 0 : (mx - mn) / mx;
            const wt = sat * sat * (mx / 255) + 0.04;
            r += R * wt; g += G * wt; b += B * wt; w += wt;
          }
          if (!w) return resolve(null);
          let R = r / w, G = g / w, B = b / w;
          const m = Math.max(R, G, B) || 1;
          R /= m; G /= m; B /= m;
          // glow behind the cover = the cover's own colour (no green blending)
          const glow = coverGlowColor(R, G, B);
          // keep the neon-green brand identity for the rest of the UI: artwork only
          // nudges the hue (≈28% cover / 72% brand green)
          R = R * 0.28 + 0.18 * 0.72;
          G = G * 0.28 + 0.9 * 0.72;
          B = B * 0.28 + 0.42 * 0.72;
          const m2 = Math.max(R, G, B) || 1;
          R /= m2; G /= m2; B /= m2;
          const to = (x) => Math.round(Math.min(1, Math.pow(Math.max(0, x), 0.8)) * 255);
          const hex = '#' + [to(R), to(G), to(B)].map((v) => v.toString(16).padStart(2, '0')).join('');
          const res = { accent: hex, glow };
          accentCache[url] = res;
          resolve(res);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }

  // cover-derived colour for the glow behind the sleeve (null → brand accent, e.g. the logo)
  function applyCoverColor(hex) {
    if (hex === state.coverGlow) return;
    state.coverGlow = hex;
    if (hex) document.documentElement.style.setProperty('--cover-accent', hex);
    else document.documentElement.style.removeProperty('--cover-accent');
    if (window.NovaAlbum && window.NovaAlbum.setCoverColor) window.NovaAlbum.setCoverColor(hex || null);
    emit('nova:covercolor', hex || null);
  }

  function applyAccent(hex) {
    if (!hex) hex = DEFAULT_ACCENT;
    if (hex === state.accent) return;
    state.accent = hex;
    document.documentElement.style.setProperty('--accent', hex);
    if (window.NovaBG && window.NovaBG.setAccent) window.NovaBG.setAccent(hex);
    if (window.NovaAlbum && window.NovaAlbum.setAccent) window.NovaAlbum.setAccent(hex);
    emit('nova:accent', hex);
  }

  /* ── dock sync (called from app.js renderPlayer) ── */
  function onPlayer(d) {
    if (!d) return;
    const dock = $('#dock');
    if (!dock) return;

    const title = d.title || NO_TRACK;
    setText($('#dock-title'), title);
    // cinematic title swap in the hero card whenever the track changes
    if (state.title !== title) {
      state.title = title;
      const heroTitle = $('#np-title');
      if (heroTitle) {
        if (heroTitle.textContent !== title) heroTitle.textContent = title;
        heroTitle.classList.remove('title-swap');
        void heroTitle.offsetWidth;
        heroTitle.classList.add('title-swap');
      }
    }
    setText($('#dock-artist'), d.artist || '');
    setText($('#dock-pos'), d.pos || '0:00');
    setText($('#dock-len'), d.len || '0:00');
    const pct = Math.max(0, Math.min(100, (d.frac || 0) * 100));
    const fill = $('#dock-bar-fill');
    if (fill) fill.style.width = pct + '%';

    const cover = d.cover || '/assets/logo.png';
    if (state.url !== cover) {
      state.url = cover;
      const dc = $('#dock-cover');
      if (dc) dc.src = cover;
      if (window.NovaAlbum && window.NovaAlbum.setCover) {
        window.NovaAlbum.setCover(cover, { title, artist: d.artist || '' });
      }
      emit('nova:cover', { url: cover, title, artist: d.artist || '' });
      if (/assets\/logo\.png$/.test(cover)) {
        applyAccent(DEFAULT_ACCENT);
        applyCoverColor(null);
      } else {
        const want = cover;
        analyzeCover(cover).then((res) => {
          if (res && state.url === want) {
            applyAccent(res.accent);
            applyCoverColor(res.glow);
          }
        });
      }
    }

    const hasSong = !!d.title && d.title !== NO_TRACK;
    const playing = hasSong && d.paused === false;
    if (state.playing !== playing) {
      state.playing = playing;
      document.body.classList.toggle('is-playing', playing);
      if (window.NovaBG && window.NovaBG.setPlaying) window.NovaBG.setPlaying(playing);
      emit('nova:playing', playing);
    }

    const dp = $('#dock-pause');
    if (dp) dp.classList.toggle('paused', d.paused !== false);
    const sh = $('#dock-shuffle');
    if (sh) sh.classList.toggle('active', !!d.shuffle);
    const rp = $('#dock-repeat');
    if (rp) {
      rp.classList.toggle('active', !!(d.repeat && d.repeat !== 'off'));
      rp.style.opacity = d.repeat === 'one' ? '1' : '';
    }

    // mirror hero volume → dock
    const hv = $('#ctl-volume');
    const dv = $('#dock-volume');
    if (hv && dv && document.activeElement !== dv && +dv.value !== +hv.value) {
      dv.value = hv.value;
      setRangeFill(dv, hv.value);
    }
  }

  /* ── dock control bindings (proxy to the real controls) ── */
  function bindDock() {
    const proxy = (id, target) => {
      const el = $(id);
      if (el) el.addEventListener('click', () => { const t = $(target); if (t) t.click(); });
    };
    proxy('#dock-prev', '#ctl-prev');
    proxy('#dock-pause', '#ctl-pause');
    proxy('#dock-next', '#ctl-next');
    proxy('#dock-shuffle', '#ctl-shuffle');
    proxy('#dock-repeat', '#ctl-repeat');

    const hv = $('#ctl-volume');
    const dv = $('#dock-volume');
    if (hv && dv) {
      setRangeFill(hv, hv.value);
      setRangeFill(dv, dv.value);
      hv.addEventListener('input', () => {
        setRangeFill(hv, hv.value);
        if (document.activeElement !== dv) { dv.value = hv.value; setRangeFill(dv, hv.value); }
      });
      dv.addEventListener('input', () => {
        setRangeFill(dv, dv.value);
        hv.value = dv.value;
        setRangeFill(hv, dv.value);
        const lbl = $('#ctl-volume-val');
        if (lbl) lbl.textContent = fa(dv.value);
      });
      dv.addEventListener('change', () => {
        hv.dispatchEvent(new Event('change'));
      });
    }
  }

  /* ── pointer driven effects: 3D radio card tilt ── */
  function bindPointer() {
    let lastEv = null;

    document.addEventListener('pointermove', (e) => {
      lastEv = e;
    }, { passive: true });

    // rAF-throttled tilt handling
    let tiltRaf = null;
    document.addEventListener('pointermove', (e) => {
      if (tiltRaf) return;
      tiltRaf = requestAnimationFrame(() => {
        tiltRaf = null;
        const t = lastEv && lastEv.target;
        if (!t || !(t instanceof Element)) return;
        const card = t.closest('.radio-card');
        if (card) {
          const r = card.getBoundingClientRect();
          const x = Math.max(0, Math.min(1, (lastEv.clientX - r.left) / r.width));
          const y = Math.max(0, Math.min(1, (lastEv.clientY - r.top) / r.height));
          card.style.setProperty('--ry', ((x - 0.5) * 13).toFixed(2) + 'deg');
          card.style.setProperty('--rx', ((0.5 - y) * 11).toFixed(2) + 'deg');
          card.style.transitionDuration = '.14s, .35s, .45s';
        }
      });
    }, { passive: true });

    document.addEventListener('pointerout', (e) => {
      const t = e.target;
      if (!(t instanceof Element)) return;
      const card = t.closest('.radio-card');
      if (card && !card.contains(e.relatedTarget)) {
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
        card.style.transitionDuration = '';
      }
    }, { passive: true });
  }

  /* ── misc: tab scroll reset ── */
  function bindTabs() {
    const tabs = $('#tabs');
    if (!tabs) return;
    tabs.addEventListener('click', (e) => {
      if (!e.target.closest('.tab')) return;
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  function init() {
    bindDock();
    bindPointer();
    bindTabs();
    document.body.classList.toggle('is-playing', state.playing);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.NovaFX = { onPlayer, current: state, applyAccent };
})();

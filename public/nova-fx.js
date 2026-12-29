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

  /* ── palette from album artwork: accent colour + hero-card halo ── */
  const palCache = {};
  const DEFAULT_HALO = { a: '#2ee56b', b: '#14a94b' };
  const hex2 = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  const toHex = (c) => '#' + hex2(c[0]) + hex2(c[1]) + hex2(c[2]);
  const norm = (c) => { const m = Math.max(c[0], c[1], c[2]) || 1; return [c[0] / m, c[1] / m, c[2] / m]; };
  // k = share of the cover colour, the rest is the NOVA neon green (46, 229, 107)
  const mixBrand = (c, k) => [c[0] * k + 0.18 * (1 - k), c[1] * k + 0.9 * (1 - k), c[2] * k + 0.42 * (1 - k)];
  const hueOf = (c) => {
    const r = c[0], g = c[1], b = c[2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    if (mx === mn) return 0;
    let h;
    if (mx === r) h = ((g - b) / (mx - mn)) % 6;
    else if (mx === g) h = (b - r) / (mx - mn) + 2;
    else h = (r - g) / (mx - mn) + 4;
    return (h * 60 + 360) % 360;
  };
  // lift a dark colour so it still glows (max channel at least `floor`)
  const liftGlow = (c, floor) => {
    const m = Math.max(c[0], c[1], c[2]) || 1;
    const k = m < floor ? floor / m : 1;
    return [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
  };
  // secondary tone when the cover has a single hue: a touch lighter and cooler
  const tintShift = (c) => [Math.min(1, c[0] * 0.82 + 0.1), Math.min(1, c[1] * 0.94 + 0.14), Math.min(1, c[2] * 1.05 + 0.2)];

  function analyzePalette(url) {
    return new Promise((resolve) => {
      if (!url) return resolve(null);
      if (palCache[url]) return resolve(palCache[url]);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = c.height = 40;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, 40, 40);
          const d = ctx.getImageData(0, 0, 40, 40).data;
          let r = 0, g = 0, b = 0, w = 0, vib = 0;
          const bins = new Array(12).fill(0);
          const bsum = Array.from({ length: 12 }, () => [0, 0, 0]);
          for (let i = 0; i < d.length; i += 4) {
            const R = d[i], G = d[i + 1], B = d[i + 2];
            const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
            const v = mx / 255;
            const sat = mx === 0 ? 0 : (mx - mn) / mx;
            const wt = sat * sat * v + 0.04;
            r += R * wt; g += G * wt; b += B * wt; w += wt;
            if (sat > 0.22 && v > 0.14) {
              const bi = Math.floor(hueOf([R / 255, G / 255, B / 255]) / 30) % 12;
              const bw = sat * sat * v;
              bins[bi] += bw; bsum[bi][0] += R * bw; bsum[bi][1] += G * bw; bsum[bi][2] += B * bw;
              vib += bw;
            }
          }
          if (!w) return resolve(null);
          const mean = norm([r / w, g / w, b / w]);
          // accent: artwork only nudges the hue (≈28% cover / 72% brand green) — as before
          const acc = norm(mixBrand(mean, 0.28));
          const accent = toHex(acc.map((x) => Math.min(1, Math.pow(Math.max(0, x), 0.8)) * 255));

          // halo palette: 85% cover / 15% brand green; greyscale or near-black covers keep green
          let haloA = DEFAULT_HALO.a, haloB = DEFAULT_HALO.b;
          if (vib >= w * 0.1) {
            const a = mixBrand(mean, 0.85);
            const hA = hueOf(mean);
            let bi = -1, best = 0;
            for (let k = 0; k < 12; k++) {
              const dh = Math.abs((((k * 30 + 15) - hA + 540) % 360) - 180);
              if (dh < 80) continue;
              if (bins[k] > best) { best = bins[k]; bi = k; }
            }
            const sec = (bi >= 0 && best > vib * 0.12)
              ? norm([bsum[bi][0] / best, bsum[bi][1] / best, bsum[bi][2] / best])
              : tintShift(mean);
            haloA = toHex(liftGlow(a, 0.78));
            haloB = toHex(liftGlow(mixBrand(sec, 0.85), 0.62));
          }
          const pal = { accent, haloA, haloB };
          palCache[url] = pal;
          resolve(pal);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }
  function analyzeCover(url) {
    return analyzePalette(url).then((p) => (p ? p.accent : null));
  }

  /* ── hero card halo: palette colours + blurred artwork light ── */
  let haloFlip = false;
  function applyHalo(p) {
    const card = $('.player-card');
    if (!card) return;
    const a = (p && p.haloA) || DEFAULT_HALO.a;
    const b = (p && p.haloB) || DEFAULT_HALO.b;
    if (card.style.getPropertyValue('--halo-1') !== a) card.style.setProperty('--halo-1', a);
    if (card.style.getPropertyValue('--halo-2') !== b) card.style.setProperty('--halo-2', b);
  }
  function applyHaloImage(url) {
    const halo = $('.player-halo');
    if (!halo) return;
    const a = halo.querySelector('.ph-img-a'), b = halo.querySelector('.ph-img-b');
    if (!a || !b) return;
    const next = haloFlip ? a : b, cur = haloFlip ? b : a;
    haloFlip = !haloFlip;
    next.style.backgroundImage = url ? 'url("' + String(url).replace(/["\\]/g, '\\$&') + '")' : 'none';
    // swap on the next frame so the new layer fades in from opacity 0 over the old one
    requestAnimationFrame(() => {
      next.classList.toggle('on', !!url);
      cur.classList.remove('on');
    });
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
        applyHalo(null);
        applyHaloImage(null);
      } else {
        // blurred cover light first (plain CSS, works even when the canvas is CORS-tainted)
        applyHaloImage(cover);
        const want = cover;
        analyzePalette(cover).then((p) => {
          if (state.url !== want) return;
          if (p) { applyAccent(p.accent); applyHalo(p); }
          else { applyAccent(DEFAULT_ACCENT); applyHalo(null); }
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

  /* ── pointer driven effects: 3D radio card tilt + card spotlight + cursor glow ── */
  function bindPointer() {
    const glow = $('#cursor-glow');
    const fine = window.matchMedia('(pointer: fine)').matches;
    let gx = innerWidth / 2, gy = innerHeight / 2, tx = gx, ty = gy, glowOn = false;
    let raf = null, lastEv = null;

    function loop() {
      gx += (tx - gx) * 0.12;
      gy += (ty - gy) * 0.12;
      if (glow) glow.style.transform = 'translate3d(' + gx.toFixed(1) + 'px,' + gy.toFixed(1) + 'px,0)';
      if (Math.abs(tx - gx) > 0.4 || Math.abs(ty - gy) > 0.4) raf = requestAnimationFrame(loop);
      else raf = null;
    }

    document.addEventListener('pointermove', (e) => {
      lastEv = e;
      if (glow && fine) {
        tx = e.clientX; ty = e.clientY;
        if (!glowOn) { glowOn = true; glow.style.opacity = '1'; }
        if (!raf) raf = requestAnimationFrame(loop);
      }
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
          card.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
          card.style.setProperty('--my', (y * 100).toFixed(1) + '%');
          card.style.transitionDuration = '.14s, .35s, .45s';
        }
        const box = t.closest('.card');
        if (box) {
          const r = box.getBoundingClientRect();
          box.style.setProperty('--mx', (((lastEv.clientX - r.left) / r.width) * 100).toFixed(1) + '%');
          box.style.setProperty('--my', (((lastEv.clientY - r.top) / r.height) * 100).toFixed(1) + '%');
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

  window.NovaFX = { onPlayer, current: state, applyAccent, applyHalo };
})();

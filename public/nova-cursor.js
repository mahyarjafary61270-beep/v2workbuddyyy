/* NOVA CURSOR — minimal "Dot + Ring" custom cursor for mouse devices.
   Inspired by the Dot + Ring cursor from github.com/devkunal2812/Custom-Cursors:
   a sharp dot that tracks the pointer instantly and a thin ring that follows it with
   eased interpolation. Hovering buttons / links grows the ring, a click emits a short
   light ripple. Colours come from --accent, so it always matches the Dark Neon theme.
   Only enabled on desktop devices with a real mouse (never on phones / tablets / touch). */
(function () {
  'use strict';
  if (window.__novaCursor) return;
  window.__novaCursor = true;

  var docEl = document.documentElement;
  var mqFine = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  // phones / tablets (incl. iPadOS pretending to be a Mac) never get the custom cursor
  function isTouchDevice() {
    var ua = navigator.userAgent || '';
    if (/Android.*Mobile|iPhone|iPod|Windows Phone|BlackBerry|BB10|IEMobile|Opera Mini/i.test(ua)) return true;
    if (/iPad|Android(?!.*Mobile)|Tablet|Kindle|Silk/i.test(ua)) return true;
    if (/Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1) return true;
    return false;
  }
  function supported() {
    if (isTouchDevice()) return false;
    if (!mqFine || !mqFine.matches) return false;
    return true;
  }

  var HOVER_SEL = 'a, button, [role="button"], [role="tab"], select, label, summary, input[type="range"], ' +
    '.tab, .stab, .queue-item, .radio-card, .result, [data-pl], [data-radio], [data-cursor]';
  var TEXT_SEL = 'textarea, [contenteditable="true"], [contenteditable=""], ' +
    'input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="color"])';

  var root = null, dot = null, ring = null;
  var x = -100, y = -100, rx = -100, ry = -100;
  var visible = false, hoverEl = null, raf = 0, ripples = [], lastT = 0;
  var reduce = !!(mqReduce && mqReduce.matches);
  var FOLLOW_RATE = 13; // ring follow speed (per second, frame-rate independent → same feel at 60/120/144 Hz)

  function setXf(el, px, py) {
    // `translate` is independent from `scale` (which animates on hover/press), so the
    // hover enlargement never shifts the cursor position
    el.style.translate = px.toFixed(2) + 'px ' + py.toFixed(2) + 'px';
  }

  function render(now) {
    raf = 0;
    var dt = lastT ? Math.min(Math.max((now - lastT) / 1000, 0), 0.05) : 0.016;
    lastT = now;
    var k = 1 - Math.exp(-dt * FOLLOW_RATE);
    rx += (x - rx) * k;
    ry += (y - ry) * k;
    if (Math.abs(x - rx) < 0.08 && Math.abs(y - ry) < 0.08) {
      rx = x; ry = y;
      setXf(ring, rx, ry);
      lastT = 0;
      return;
    }
    setXf(ring, rx, ry);
    raf = requestAnimationFrame(render);
  }

  function onMove(e) {
    if (!root || e.pointerType === 'touch') return;
    x = e.clientX; y = e.clientY;
    if (!visible) {
      visible = true;
      rx = x; ry = y;
      setXf(ring, x, y);
      root.classList.add('nc-visible');
    }
    setXf(dot, x, y);
    if (reduce) { rx = x; ry = y; setXf(ring, x, y); }
    else if (!raf) { lastT = 0; raf = requestAnimationFrame(render); }
    // the hovered element may have been re-rendered / removed by the app
    if (hoverEl && !hoverEl.isConnected) updateHover(e.target);
  }

  function updateHover(t) {
    if (!root) return;
    var text = !!(t && t.closest && t.closest(TEXT_SEL));
    var hit = text ? null : (t && t.closest ? t.closest(HOVER_SEL) : null);
    root.classList.toggle('nc-text', text);
    if (hit !== hoverEl) {
      hoverEl = hit;
      root.classList.toggle('nc-hover', !!hit);
    }
  }

  function ripple(px, py) {
    var el = document.createElement('span');
    el.className = 'nc-ripple';
    el.style.left = px + 'px';
    el.style.top = py + 'px';
    root.appendChild(el);
    ripples.push(el);
    if (ripples.length > 4) {
      var old = ripples.shift();
      if (old && old.parentNode) old.parentNode.removeChild(old);
    }
    var done = function () {
      el.removeEventListener('animationend', done);
      if (el.parentNode) el.parentNode.removeChild(el);
      var i = ripples.indexOf(el);
      if (i >= 0) ripples.splice(i, 1);
    };
    el.addEventListener('animationend', done);
    setTimeout(done, 900); // safety net if the animation never fires
  }

  function hide() {
    if (!root) return;
    visible = false;
    hoverEl = null;
    root.classList.remove('nc-visible', 'nc-hover', 'nc-down', 'nc-text');
  }

  function bind() {
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerover', function (e) {
      if (!root || e.pointerType === 'touch') return;
      updateHover(e.target);
    }, { passive: true, capture: true });
    document.addEventListener('pointerdown', function (e) {
      if (!root || e.pointerType === 'touch' || !visible) return;
      root.classList.add('nc-down');
      if (!reduce) ripple(e.clientX, e.clientY);
      updateHover(e.target);
    }, { passive: true, capture: true });
    var release = function () { if (root) root.classList.remove('nc-down'); };
    window.addEventListener('pointerup', release, { passive: true, capture: true });
    window.addEventListener('pointercancel', release, { passive: true, capture: true });
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', function () { if (document.hidden) hide(); });
    docEl.addEventListener('mouseleave', hide);
    docEl.addEventListener('mouseenter', function () {
      if (!root || x < -50) return;
      visible = true;
      root.classList.add('nc-visible');
    });
  }

  function enable() {
    if (root) return;
    root = document.createElement('div');
    root.className = 'nova-cursor';
    root.id = 'nova-cursor';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '<div class="nc-ring"></div><div class="nc-dot"></div>';
    document.body.appendChild(root);
    ring = root.querySelector('.nc-ring');
    dot = root.querySelector('.nc-dot');
    setXf(dot, -100, -100);
    setXf(ring, -100, -100);
    docEl.classList.add('nc-on');
    bind();
  }

  function disable() {
    if (!root) return;
    docEl.classList.remove('nc-on');
    if (root.parentNode) root.parentNode.removeChild(root);
    root = dot = ring = null;
    hoverEl = null;
    visible = false;
    lastT = 0;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  }

  function init() {
    if (supported()) enable();
    if (mqFine && mqFine.addEventListener) {
      mqFine.addEventListener('change', function () { if (supported()) enable(); else disable(); });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.NovaCursor = {
    enabled: function () { return !!root; },
    hide: function () { if (root) hide(); },
    state: function () { return { reduce: reduce, hover: !!hoverEl, visible: visible, ripples: ripples.length }; },
  };
})();

/* NOVA CURSOR — "Dot + Ring" cursor, taken verbatim from
   https://github.com/devkunal2812/Custom-Cursors  (data/cursors.ts → cursor id "dot-ring").
   The CSS (style.css → "#cursor-dot / #cursor-ring"), the HTML (#cursor-dot + #cursor-ring inside
   #c-wrap) and the JS below (10px dot, 36px ring, lerp 0.12, hover 6px / 52px + solid border)
   are the reference code itself. Only additions for NOVA:
   - the reference project's own device guard (lib/deviceDetect.ts) so phones / tablets never
     mount the cursor and keep their native pointer,
   - hover handlers are delegated on document so the effect also works on elements NOVA re-renders,
   - colours use the reference's own --cur-dot / --cur-ring variables, bound to NOVA's --accent. */
(function () {
  'use strict';
  if (window.__novaCursor) return;
  window.__novaCursor = true;

  /* ── lib/deviceDetect.ts (reference) ─────────────────────────────────────────────── */
  var MOBILE_UA_REGEX = /Android.*Mobile|iPhone|iPod|Windows Phone|BlackBerry|BB10|IEMobile|Opera Mini/i;
  var TABLET_UA_REGEX = /iPad|Android(?!.*Mobile)|Tablet|Kindle|Silk/i;
  function detectDeviceType() {
    if (typeof navigator === 'undefined') return 'desktop';
    var ua = navigator.userAgent || '';
    var isIPadOS = /Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1;
    if (isIPadOS || TABLET_UA_REGEX.test(ua)) return 'tablet';
    if (MOBILE_UA_REGEX.test(ua)) return 'mobile';
    return 'desktop';
  }
  function isMobileOrTablet() {
    var type = detectDeviceType();
    return type === 'mobile' || type === 'tablet';
  }

  var mqFine = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
  function supported() {
    if (isMobileOrTablet()) return false;
    return !!mqFine && mqFine.matches;
  }

  /* ── cursor id "dot-ring" (reference) ────────────────────────────────────────────── */
  // interactive elements that trigger the hover state (reference: 'a, button, [data-cursor]'
  // + NOVA's clickable cards/tabs which are not <button>s)
  var HOVER_SEL = 'a, button, [data-cursor], .tab, .stab, .queue-item, .radio-card, .result, [data-pl], [data-radio]';
  var TEXT_SEL = 'textarea, [contenteditable="true"], [contenteditable=""], ' +
    'input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="color"])';

  var wrap = null, dot = null, ring = null;
  var rx = 0, ry = 0, mx = 0, my = 0, raf = 0, hovered = null;

  function enter() {
    dot.style.width  = '6px';
    dot.style.height = '6px';
    ring.style.width  = '52px';
    ring.style.height = '52px';
    ring.style.borderColor = 'var(--cur-dot)';
  }
  function leave() {
    dot.style.width  = '10px';
    dot.style.height = '10px';
    ring.style.width  = '36px';
    ring.style.height = '36px';
    ring.style.borderColor = 'var(--cur-ring)';
  }

  function onMove(e) {
    mx = e.clientX; my = e.clientY;
    dot.style.left = mx + 'px';
    dot.style.top  = my + 'px';
  }

  function lerp() {
    rx += (mx - rx) * 0.12;
    ry += (my - ry) * 0.12;
    ring.style.left = rx + 'px';
    ring.style.top  = ry + 'px';
    raf = requestAnimationFrame(lerp);
  }

  function onOver(e) {
    if (!wrap) return;
    var t = e.target;
    var text = !!(t && t.closest && t.closest(TEXT_SEL));
    wrap.classList.toggle('nc-text', text);
    var el = text ? null : (t && t.closest ? t.closest(HOVER_SEL) : null);
    if (el === hovered) return;
    hovered = el;
    if (el) enter(); else leave();
  }

  function enable() {
    if (wrap) return;
    wrap = document.createElement('div');
    wrap.id = 'c-wrap';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = '<div id="cursor-dot"></div><div id="cursor-ring"></div>';
    document.body.appendChild(wrap);

    dot = document.getElementById('cursor-dot');
    ring = document.getElementById('cursor-ring');
    rx = 0; ry = 0; mx = 0; my = 0; hovered = null;

    document.documentElement.classList.add('nc-on');
    document.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseover', onOver, { passive: true, capture: true });
    raf = requestAnimationFrame(lerp);
  }

  function disable() {
    if (!wrap) return;
    document.documentElement.classList.remove('nc-on');
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseover', onOver, { capture: true });
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
    wrap = dot = ring = null;
    hovered = null;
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
    enabled: function () { return !!wrap; },
    state: function () { return { hover: !!hovered, x: mx, y: my, rx: rx, ry: ry }; },
  };
})();

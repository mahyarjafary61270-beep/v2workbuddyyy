/* NOVA POLISH — pointer feedback (ripple) for interactive controls.
   Delegated on document so it also covers buttons rendered later (queue, results, radio, playlists). */
(function () {
  'use strict';
  const SEL = '.btn, .icobtn, .dock-btn, .sbtn, .stab, .tb-btn, .tab, .console-head, .about-close';
  const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || reduce) return;
    const t = e.target instanceof Element ? e.target.closest(SEL) : null;
    if (!t || t.disabled || t.classList.contains('pending') || t.classList.contains('like-btn')) return;
    const r = t.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const size = Math.max(r.width, r.height) * 2.2;
    const s = document.createElement('span');
    s.className = 'ripple';
    s.style.width = s.style.height = size + 'px';
    s.style.left = (e.clientX - r.left - size / 2) + 'px';
    s.style.top = (e.clientY - r.top - size / 2) + 'px';
    t.appendChild(s);
    const kill = () => { if (s.parentNode) s.parentNode.removeChild(s); };
    s.addEventListener('animationend', kill, { once: true });
    setTimeout(kill, 750);
  }, { passive: true });
})();

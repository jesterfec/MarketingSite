/* Tirion Analytics — one feature at a time.
   Each [data-scene] holds a sticky "pin" sized to its feature. As the feature arrives
   it scrolls at normal speed and fades in quickly; once it reaches the middle of the
   screen it holds there briefly, drifting slowly, then scrolls on. A feature that has
   faded in stays visible. Scenes too tall to fit the screen (most phones) scroll
   normally and just fade in at the bottom edge; visitors who prefer reduced motion
   get the plain page. */
(() => {
  const scenes = [...document.querySelectorAll('[data-scene]')].map(el => ({
    el, pin: el.querySelector('.scene-pin'), body: el.querySelector('.scene-body'),
    top: 0, pinH: 0, stick: 0, on: false, edge: false, seen: false,
  }));
  if (!scenes.length) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;

  const HOLD = 0.3;    // extra scroll, in screen heights, that a feature holds in the middle
  const TOP_SAFE = 84; // keep clear of the fixed "Get a quote" button
  let vh = 0, gap = 0, drift = 0, ticking = false;

  function layout() {
    vh = window.innerHeight;
    gap = Math.round(Math.min(56, Math.max(28, vh * 0.05)));
    drift = Math.min(20, vh * 0.025);
    const enabled = !reduce.matches;
    root.classList.toggle('has-scenes', enabled);
    scenes.forEach(s => {
      // The body keeps its natural height inside the pin, so it can be measured in place.
      const h = s.body.offsetHeight;
      const fits = enabled && h <= vh - TOP_SAFE * 2 + 40;
      s.on = fits;
      s.edge = enabled && !fits;
      s.el.classList.toggle('is-pinned', fits);
      if (fits) {
        s.pinH = h + gap * 2;
        s.stick = Math.round((vh - s.pinH) / 2);           // pin is centered while it holds
        s.el.style.height = `${Math.round(s.pinH + vh * HOLD)}px`;
        s.pin.style.height = `${s.pinH}px`;
        s.pin.style.top = `${s.stick}px`;
      } else {
        s.el.style.height = '';
        s.pin.style.height = '';
        s.pin.style.top = '';
        s.body.style.transform = '';
      }
      if (!enabled) { s.body.style.opacity = ''; s.body.style.visibility = ''; }
    });
    scenes.forEach(s => { s.top = s.el.getBoundingClientRect().top + window.scrollY; });
    update();
  }

  // Fade in over the bottom part of the screen; once fully in, stay in.
  function fadeIn(s, bodyTop) {
    if (s.seen) return 1;
    const op = Math.max(0, Math.min(1, (vh * 0.95 - bodyTop) / (vh * 0.3)));
    if (op >= 1) s.seen = true;
    return op;
  }

  function paint(s, op) {
    s.body.style.opacity = op >= 1 ? '' : op.toFixed(3);
    s.body.style.visibility = op < 0.01 ? 'hidden' : '';
  }

  function update() {
    ticking = false;
    const y = window.scrollY;
    const hold = vh * HOLD;
    scenes.forEach(s => {
      if (s.edge) {
        if (s.seen) return paint(s, 1);
        const r = s.body.getBoundingClientRect();
        if (r.top > vh * 1.2) return paint(s, 0);
        return paint(s, fadeIn(s, r.top));
      }
      if (!s.on) return;
      const top = s.top - y;                                  // scene top relative to the screen
      if (top > vh * 1.5 || top < -(s.pinH + hold + vh)) return;
      const t = Math.min(Math.max((s.stick - top) / hold, 0), 1);   // progress through the hold
      const pinTop = top > s.stick ? top : (top < s.stick - hold ? top + hold : s.stick);
      const shift = (0.5 - t) * 2 * drift;                    // slow drift while holding
      s.body.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
      paint(s, fadeIn(s, pinTop + gap + shift));
    });
  }

  const request = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  window.addEventListener('scroll', request, { passive: true });
  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 120); });
  reduce.addEventListener?.('change', layout);
  // Charts and fonts change heights after load, so measure again once they settle.
  window.addEventListener('load', () => setTimeout(layout, 300));
  if ('ResizeObserver' in window) {
    let roTimer;
    const ro = new ResizeObserver(() => { clearTimeout(roTimer); roTimer = setTimeout(layout, 150); });
    scenes.forEach(s => ro.observe(s.body));
  }
  layout();
})();

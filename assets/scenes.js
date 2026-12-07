/* Tirion Analytics — one feature at a time.
   Each [data-scene] holds a sticky "pin" the height of the screen, with the feature
   centered in it. As a feature arrives it scrolls at normal speed and fades in
   quickly; in the middle of the screen it holds briefly, drifting slowly, then
   scrolls on. Once a feature has faded in it stays visible. Scenes too tall to fit
   the screen (most phones) scroll normally and just fade in; visitors who prefer
   reduced motion get the plain page. */
(() => {
  const scenes = [...document.querySelectorAll('[data-scene]')].map(el => ({
    el, pin: el.querySelector('.scene-pin'), body: el.querySelector('.scene-body'),
    top: 0, on: false, edge: false, seen: false,
  }));
  if (!scenes.length) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;

  const HOLD = 0.2;          // extra scroll, in screen heights, that a feature holds in the middle
  const FADE_FROM = 0.42;    // fade starts when the feature is this many screens from center...
  const FADE_LEN = 0.12;     // ...and is fully in after this many more
  const TOP_SAFE = 84;       // keep clear of the fixed "Get a quote" button
  let vh = 0, drift = 0, ticking = false;

  function layout() {
    vh = window.innerHeight;
    drift = Math.min(24, vh * 0.03);
    const enabled = !reduce.matches;
    root.classList.toggle('has-scenes', enabled);
    scenes.forEach(s => {
      // The body keeps its natural height inside the pin, so it can be measured in place.
      const fits = enabled && s.body.offsetHeight <= vh - TOP_SAFE * 2 + 40;
      s.on = fits;
      s.edge = enabled && !fits;
      s.el.classList.toggle('is-pinned', fits);
      s.pin.style.top = '';
      if (fits) {
        s.el.style.height = `${Math.round(vh * (1 + HOLD))}px`;
        s.pin.style.height = `${vh}px`;
      } else {
        s.el.style.height = '';
        s.pin.style.height = '';
        s.body.style.transform = '';
      }
      if (!enabled) { s.body.style.opacity = ''; s.body.style.visibility = ''; }
    });
    scenes.forEach(s => { s.top = s.el.getBoundingClientRect().top + window.scrollY; });
    update();
  }

  // Quick fade in as the feature nears the middle; once fully in, it stays in.
  function fadeIn(s, distance) {
    if (s.seen) return 1;
    const op = Math.max(0, Math.min(1, (vh * FADE_FROM - distance) / (vh * FADE_LEN)));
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
        // Tall features: measure from the top of the feature to the lower part of the screen.
        return paint(s, fadeIn(s, r.top - vh * (1 - FADE_FROM - FADE_LEN)));
      }
      if (!s.on) return;
      const top = s.top - y;                                   // scene top relative to the screen
      if (top > vh * 1.5 || top < -(hold + vh * 1.5)) return;
      const t = Math.min(Math.max(-top / hold, 0), 1);         // progress through the hold
      const pinTop = top > 0 ? top : (top < -hold ? top + hold : 0);
      const shift = (0.5 - t) * 2 * drift;                     // slow drift while holding
      s.body.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
      // Only arriving features (still below center) fade; leaving ones stay visible.
      paint(s, fadeIn(s, Math.max(0, pinTop + shift)));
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

/* Tirion Analytics — one feature at a time.
   Each [data-scene] holds a sticky "pin" sized to its feature. A feature scrolls in at
   normal speed and fades in from the bottom of the screen, holds briefly in the middle
   while drifting slowly, then scrolls on and fades out toward the top. The hold is kept
   short (about a tenth of a screen of scrolling) so the page needs far less mouse-wheel
   travel than a full-screen scroll story. Scenes too tall to fit the screen (most
   phones) scroll normally and just fade at the edges; visitors who prefer reduced
   motion get the plain page. */
(() => {
  const scenes = [...document.querySelectorAll('[data-scene]')].map(el => ({
    el, pin: el.querySelector('.scene-pin'), body: el.querySelector('.scene-body'),
    top: 0, pinH: 0, stick: 0, on: false, edge: false,
  }));
  if (!scenes.length) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;

  const HOLD = 0.11;     // scroll, in screen heights, that a feature holds in the middle (was 0.55)
  const FADE = 0.16;     // screen heights over which a feature fades in or out
  const ENTER = 0.96;    // fade-in starts when the feature top rises past this fraction of the screen
  const TOP_SAFE = 84;   // keep clear of the fixed "Get a quote" button
  let vh = 0, gap = 0, drift = 0, ticking = false;

  function layout() {
    vh = window.innerHeight;
    gap = Math.round(Math.min(30, Math.max(18, vh * 0.03)));
    drift = Math.min(18, vh * 0.02);
    const enabled = !reduce.matches;
    root.classList.toggle('has-scenes', enabled);
    scenes.forEach(s => {
      // The body keeps its natural height inside the pin, so it can be measured in place.
      const pinH = s.body.offsetHeight + gap * 2;
      const fits = enabled && pinH <= vh - TOP_SAFE;
      s.on = fits;
      s.edge = enabled && !fits;
      s.el.classList.toggle('is-pinned', fits);
      if (fits) {
        s.pinH = pinH;
        s.stick = Math.max(TOP_SAFE, Math.round((vh - pinH) / 2)); // centered while it holds
        s.el.style.height = `${Math.round(pinH + vh * HOLD)}px`;
        s.pin.style.height = `${pinH}px`;
        s.pin.style.top = `${s.stick}px`;
      } else {
        s.pinH = 0;
        s.stick = 0;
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

  // Fade in as the feature's top comes up from the bottom edge; fade out as its
  // bottom goes up under the top edge. Fully visible whenever it's comfortably on screen.
  function opacity(top, bottom) {
    const band = vh * FADE;
    const fadeIn = (vh * ENTER - top) / band;
    const fadeOut = (bottom - TOP_SAFE) / band;
    return Math.max(0, Math.min(1, fadeIn, fadeOut));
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
        const r = s.body.getBoundingClientRect();
        if (r.top > vh * 1.2 || r.bottom < -vh * 0.2) return;
        return paint(s, opacity(r.top, r.bottom));
      }
      if (!s.on) return;
      const top = s.top - y;                                        // scene top relative to the screen
      if (top > vh * 1.5 || top < -(s.pinH + hold + vh)) return;
      const t = Math.min(Math.max((s.stick - top) / hold, 0), 1);   // progress through the hold
      const pinTop = top > s.stick ? top : (top < s.stick - hold ? top + hold : s.stick);
      const shift = (0.5 - t) * 2 * drift;                          // slow drift while holding
      s.body.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
      const bodyTop = pinTop + gap + shift;
      paint(s, opacity(bodyTop, bodyTop + s.pinH - gap * 2));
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

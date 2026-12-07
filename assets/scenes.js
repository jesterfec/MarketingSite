/* Tirion Analytics — one feature at a time.
   Each [data-scene] is taller than the screen and holds a sticky "pin" the height of
   the screen, with the feature centered in it. While the scene passes, the feature
   holds in the middle and drifts slowly; as it arrives and leaves it moves at normal
   scroll speed and fades quickly. Scenes too tall to fit the screen (most phones)
   scroll normally and only fade at the screen edges; visitors who prefer reduced
   motion get the plain page. */
(() => {
  const scenes = [...document.querySelectorAll('[data-scene]')].map(el => ({
    el, pin: el.querySelector('.scene-pin'), body: el.querySelector('.scene-body'), top: 0, on: false,
  }));
  if (!scenes.length) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;

  const HOLD = 0.55;   // extra scroll, in screen heights, that a scene stays pinned
  const TOP_SAFE = 84; // keep clear of the fixed "Get a quote" button
  let vh = 0, drift = 0, fade = 0, ticking = false;

  function layout() {
    vh = window.innerHeight;
    drift = Math.min(36, vh * 0.045);
    fade = vh * 0.44 - drift; // fully faded 0.44 screens from center, leaving a short gap between scenes
    const enabled = !reduce.matches;
    root.classList.toggle('has-scenes', enabled);
    scenes.forEach(s => {
      // The body keeps its natural height inside the pin, so it can be measured in place.
      const fits = enabled && s.body.offsetHeight <= vh - TOP_SAFE * 2 + 40;
      s.on = fits;
      s.edge = enabled && !fits; // too tall to pin: scrolls normally, still fades at the screen edges
      s.el.classList.toggle('is-pinned', fits);
      if (fits) {
        s.el.style.height = `${Math.round(vh * (1 + HOLD))}px`;
        s.pin.style.height = `${vh}px`;
      } else {
        s.el.style.height = '';
        s.pin.style.height = '';
        s.body.style.visibility = '';
        s.body.style.opacity = '';
        s.body.style.transform = '';
      }
    });
    scenes.forEach(s => { s.top = s.el.getBoundingClientRect().top + window.scrollY; });
    update();
  }

  function update() {
    ticking = false;
    const y = window.scrollY;
    const hold = vh * HOLD;
    scenes.forEach(s => {
      if (s.edge) {
        const r = s.body.getBoundingClientRect();
        if (r.top > vh * 1.2 || r.bottom < -vh * 0.2) return;
        const edge = vh * 0.22;
        const op = Math.max(0, Math.min(1, (vh - r.top) / edge, r.bottom / edge));
        s.body.style.opacity = op.toFixed(3);
        return;
      }
      if (!s.on) return;
      const top = s.top - y;                          // scene top relative to the screen
      if (top > vh * 1.2 || top < -(hold + vh * 1.2)) return;
      const t = Math.min(Math.max(-top / hold, 0), 1); // progress through the pinned stretch
      const pinTop = top > 0 ? top : (top < -hold ? top + hold : 0); // where the sticky pin sits
      const shift = (0.5 - t) * 2 * drift;             // slow drift while pinned
      const d = Math.abs(pinTop + shift);              // distance of the feature from screen center
      const opacity = Math.max(0, Math.min(1, 1 - (d - drift) / fade));
      s.body.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
      s.body.style.opacity = opacity.toFixed(3);
      s.body.style.visibility = opacity < 0.01 ? 'hidden' : '';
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

/* Tirion Analytics — one feature at a time.
   The feature sections are gathered into a "track" with a full-screen sticky "stage".
   While the stage is on screen, scrolling only picks which feature is showing: each
   feature owns a fixed stretch of scroll (STEP), during which it sits in the center
   and drifts very slowly. Crossing into the next stretch triggers a timed animation —
   the old feature fades out quickly, the new one rises and fades in — and that
   animation always plays to the end, even if the visitor stops scrolling halfway.
   If any feature is too tall for the screen (most phones), the features stay as
   ordinary blocks that animate in once as they scroll into view. Visitors who prefer
   reduced motion get the plain page. */
(() => {
  const sections = [...document.querySelectorAll('[data-scene]')];
  if (!sections.length) return;
  const scenes = sections.map(el => ({ el, body: el.querySelector('.scene-body'), anim: null, seen: false }));
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;

  const STEP = 0.75;        // scroll, in screen heights, each feature stays in the center
  const DRIFT = 0.07;       // how far, in screen heights, a feature drifts over its whole stretch
  const ENTER_AT = 0.35;    // first feature appears once the stage top rises above this fraction
  const EXIT_AT = 0.65;     // last feature leaves once the stage bottom rises above this fraction
  const IN_MS = 520, IN_DELAY = 110, IN_RISE = 56;   // arriving feature
  const OUT_MS = 240, OUT_RISE = 36;                 // leaving feature
  const EASE_IN = 'cubic-bezier(.2,.7,.2,1)', EASE_OUT = 'cubic-bezier(.4,0,1,1)';
  const TOP_SAFE = 84;      // keep clear of the fixed "Get a quote" button

  let mode = 'off';         // 'stage' | 'flow' | 'off'
  let track = null, stage = null;
  let vh = 0, trackTop = 0, cur = -1, lastY = window.scrollY, ticking = false;

  // ---------- building and tearing down the stage ----------
  const consecutive = sections.every((el, i) => i === 0 || el.previousElementSibling === sections[i - 1]);

  function buildStage() {
    track = document.createElement('div');
    track.className = 'scene-track';
    stage = document.createElement('div');
    stage.className = 'scene-stage';
    track.appendChild(stage);
    sections[0].before(track);
    sections.forEach(el => { el.classList.add('in-stage'); stage.appendChild(el); });
  }

  function teardownStage() {
    if (!track) return;
    sections.forEach(el => { el.classList.remove('in-stage'); track.before(el); });
    track.remove();
    track = stage = null;
  }

  function reset(s) {
    if (s.anim) { s.anim.cancel(); s.anim = null; }
    s.el.style.opacity = s.el.style.visibility = s.el.style.transform = '';
    s.body.style.transform = '';
  }

  function layout() {
    vh = window.innerHeight;
    const wanted = reduce.matches ? 'off'
      : (consecutive && scenes.every(s => s.body.offsetHeight <= vh - TOP_SAFE * 2 + 40)) ? 'stage' : 'flow';
    root.classList.toggle('has-scenes', wanted !== 'off');

    if (wanted !== mode) {
      scenes.forEach(reset);
      if (mode === 'stage') teardownStage();
      if (wanted === 'stage') buildStage();
      mode = wanted;
      cur = -1;
      if (mode === 'stage') scenes.forEach(s => hide(s));
      if (mode === 'flow') scenes.forEach(s => { if (!s.seen) hide(s); });
    }

    if (mode === 'stage') {
      stage.style.height = `${vh}px`;
      // Every feature gets exactly one STEP. The first one's STEP includes the stage
      // sliding up into place and the last one's includes it starting to slide away,
      // so the stuck stretch is shortened by those two amounts.
      const stuck = scenes.length * vh * STEP - (ENTER_AT + (1 - EXIT_AT)) * vh;
      track.style.height = `${Math.round(vh + Math.max(0, stuck))}px`;
      trackTop = track.getBoundingClientRect().top + window.scrollY;
    }
    update();
  }

  // ---------- timed animations (Web Animations API) ----------
  function hide(s) {
    if (s.anim) { s.anim.cancel(); s.anim = null; }
    s.el.style.opacity = '0';
    s.el.style.visibility = 'hidden';
    s.el.style.transform = '';
  }

  function animateIn(s, dir, delay) {
    const from = s.anim ? getComputedStyle(s.el) : null;
    const startOp = from ? from.opacity : '0';
    const startTf = from && from.transform !== 'none' ? from.transform : `translateY(${dir * IN_RISE}px)`;
    if (s.anim) s.anim.cancel();
    s.el.style.visibility = '';
    s.el.style.opacity = '1';
    s.el.style.transform = '';
    s.anim = s.el.animate(
      [{ opacity: startOp, transform: startTf }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: IN_MS, delay, easing: EASE_IN, fill: 'backwards' });
    s.anim.onfinish = () => { s.anim = null; };
  }

  function animateOut(s, dir) {
    const cs = getComputedStyle(s.el);
    const startOp = cs.opacity, startTf = cs.transform !== 'none' ? cs.transform : 'translateY(0)';
    if (s.anim) s.anim.cancel();
    s.el.style.opacity = '0';
    s.anim = s.el.animate(
      [{ opacity: startOp, transform: startTf }, { opacity: 0, transform: `translateY(${-dir * OUT_RISE}px)` }],
      { duration: OUT_MS, easing: EASE_OUT });
    s.anim.onfinish = () => { s.anim = null; s.el.style.visibility = 'hidden'; };
  }

  function show(next, dir) {
    if (next === cur) return;
    const prev = cur;
    cur = next;
    const n = scenes.length;
    const prevOn = prev >= 0 && prev < n, nextOn = next >= 0 && next < n;
    scenes.forEach((s, i) => { if (i !== prev && i !== next && s.el.style.visibility !== 'hidden') hide(s); });
    if (prevOn) animateOut(scenes[prev], dir);
    if (nextOn) animateIn(scenes[next], dir, prevOn ? IN_DELAY : 0);
  }

  // ---------- scroll ----------
  function update() {
    ticking = false;
    const y = window.scrollY;
    const dir = y >= lastY ? 1 : -1;
    lastY = y;
    if (mode !== 'stage') return;

    const n = scenes.length, stepPx = vh * STEP;
    // One timeline: it starts when the stage top reaches ENTER_AT and every feature
    // owns exactly one STEP of it, so all of them stay on screen equally long.
    const p = (y - (trackTop - vh * ENTER_AT)) / stepPx;
    const idx = p < 0 ? -1 : (p < n ? Math.floor(p) : n);
    show(idx, dir);

    // Very slow drift for the feature in the center.
    if (idx >= 0 && idx < n) {
      const f = Math.min(Math.max(p - idx, 0), 1);
      scenes[idx].body.style.transform = `translate3d(0, ${((0.5 - f) * vh * DRIFT).toFixed(1)}px, 0)`;
    }
  }

  const request = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  window.addEventListener('scroll', request, { passive: true });

  // ---------- phones / tall features: animate in once when scrolled into view ----------
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => entries.forEach(e => {
      const s = scenes.find(x => x.el === e.target);
      if (!s || mode !== 'flow' || s.seen || !e.isIntersecting) return;
      s.seen = true;
      animateIn(s, 1, 0);
    }), { rootMargin: '0px 0px -12% 0px' });
    sections.forEach(el => io.observe(el));
  } else {
    scenes.forEach(s => { s.seen = true; });
  }

  // ---------- links to a feature (e.g. fec.html#labor) jump to its stretch ----------
  function goToHash() {
    if (mode !== 'stage' || !location.hash) return;
    const i = sections.findIndex(el => '#' + el.id === location.hash);
    if (i >= 0) window.scrollTo(0, Math.round(trackTop - vh * ENTER_AT + (i + 0.5) * vh * STEP));
  }
  window.addEventListener('hashchange', goToHash);

  let resizeTimer;
  window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(layout, 120); });
  reduce.addEventListener?.('change', layout);
  // Charts and fonts change heights after load, so measure again once they settle.
  window.addEventListener('load', () => setTimeout(() => { layout(); goToHash(); }, 300));
  if ('ResizeObserver' in window) {
    let roTimer;
    const ro = new ResizeObserver(() => { clearTimeout(roTimer); roTimer = setTimeout(layout, 150); });
    scenes.forEach(s => ro.observe(s.body));
  }
  layout();
})();

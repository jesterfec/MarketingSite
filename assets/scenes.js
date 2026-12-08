/* Tirion Analytics — one feature at a time.
   The feature sections are gathered into a "track" with a full-screen sticky "stage".
   While the stage is on screen, scrolling only picks which feature is showing: each
   feature owns a fixed stretch of scroll (STEP), during which it sits in the center
   and drifts very slowly. Crossing into the next stretch triggers a timed animation —
   the old feature fades out quickly, the new one rises and fades in — and that
   animation always plays to the end, even if the visitor stops scrolling halfway.
   All motion of a feature (its rise/fade and its slow drift) is computed in one
   requestAnimationFrame loop and written as a single transform, so the hand-off from
   the entrance animation to the scroll drift is seamless, and the drift is smoothed
   so fast or notchy wheel scrolling doesn't make it jump.
   If any feature is too tall for the screen (most phones), the features stay as
   ordinary blocks that animate in once as they scroll into view. Visitors who prefer
   reduced motion get the plain page. */
(() => {
  const sections = [...document.querySelectorAll('[data-scene]')];
  if (!sections.length) return;
  // A scene without a .scene-body (the hero) fills the whole stage with its own layout and doesn't drift.
  // data-step overrides how much scroll a scene owns (the hero uses a short one so it leaves right away).
  const scenes = sections.map(el => {
    const body = el.querySelector('.scene-body');
    return {
      el, body: body || el, fill: !body, step: parseFloat(el.dataset.step) || 0, seen: false,
      op: 0, rise: 0, drift: 0, driftTarget: 0, shown: false, tween: null,
    };
  });
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;

  const STEP = 0.375;       // scroll, in screen heights, each feature stays in the center
  const DRIFT = 0.035;      // how far, in screen heights, a feature drifts over its whole stretch
  const ENTER_AT = 0.35;    // first feature appears once the stage top rises above this fraction
  const IN_MS = 520, IN_DELAY = 110, IN_RISE = 56;   // arriving feature
  const OUT_MS = 240, OUT_RISE = 36;                 // leaving feature
  const easeIn = x => 1 - Math.pow(1 - x, 3);       // arriving: quick start, soft landing
  const easeOut = x => x * x;                        // leaving: gentle start, quick finish
  const DRIFT_LAG = 110;    // ms; how softly the drift follows the scroll position
  const TOP_SAFE = 84;      // keep clear of the fixed "Get a quote" button

  let mode = 'off';         // 'stage' | 'flow' | 'off'
  let track = null, stage = null;
  let vh = 0, trackTop = 0, lead = 0, cur = -1, lastY = window.scrollY, ticking = false;
  let starts = [], total = 0;   // where each scene's stretch starts on the timeline, in px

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
    s.tween = null; s.op = 0; s.rise = 0; s.drift = s.driftTarget = 0; s.shown = false;
    s.el.style.opacity = s.el.style.visibility = s.el.style.transform = '';
    s.body.style.transform = '';
  }

  function layout() {
    vh = window.innerHeight;
    const wanted = reduce.matches ? 'off'
      : (consecutive && scenes.every(s => s.fill || s.body.offsetHeight <= vh - TOP_SAFE * 2 + 40)) ? 'stage' : 'flow';
    root.classList.toggle('has-scenes', wanted !== 'off');
    root.classList.toggle('has-stage', wanted === 'stage');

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
      // Each scene owns its stretch of one timeline (STEP, or its own data-step). The first
      // stretch includes the stage sliding up into place (none when the stage starts at the
      // top of the page), so the stuck part of the track is shortened by that amount. The last
      // feature (Get started) gets its full stretch pinned and drifting like the others; then,
      // instead of fading out, the stage lets go and it scrolls away normally as the footer arrives.
      trackTop = track.getBoundingClientRect().top + window.scrollY;
      lead = Math.min(vh * ENTER_AT, trackTop);
      starts = []; total = 0;
      scenes.forEach(s => { starts.push(total); total += vh * (s.step || STEP); });
      const stuck = total - lead;
      track.style.height = `${Math.round(vh + Math.max(0, stuck))}px`;
    }
    update();
  }

  // ---------- timed animations: one rAF loop drives every feature ----------
  let raf = 0, lastT = 0;

  function paint(s) {
    s.el.style.opacity = s.op >= 1 ? '1' : s.op.toFixed(3);
    s.el.style.transform = `translate3d(0, ${(s.rise + s.drift).toFixed(2)}px, 0)`;
  }

  function frame(now) {
    raf = 0;
    const dt = lastT ? Math.min(64, now - lastT) : 16;
    lastT = now;
    const k = 1 - Math.exp(-dt / DRIFT_LAG);
    let busy = false;
    scenes.forEach(s => {
      if (!s.shown) return;
      let moved = false;
      if (s.tween) {
        const tw = s.tween;
        const x = Math.min(1, Math.max(0, (now - tw.t0 - tw.delay) / tw.dur));
        const e = tw.ease(x);
        s.op = tw.op0 + (tw.op1 - tw.op0) * e;
        s.rise = tw.rise0 + (tw.rise1 - tw.rise0) * e;
        moved = true;
        if (x >= 1) { s.tween = null; tw.done?.(); } else busy = true;
      }
      const gap = s.driftTarget - s.drift;
      if (Math.abs(gap) > 0.05) { s.drift += gap * k; moved = true; busy = true; }
      else if (gap) { s.drift = s.driftTarget; moved = true; }
      if (moved && s.shown) paint(s);
    });
    if (busy) kick(); else lastT = 0;
  }

  function kick() { if (!raf) raf = requestAnimationFrame(frame); }

  function tween(s, op1, rise1, dur, delay, ease, done) {
    s.tween = { t0: performance.now(), delay, dur, ease, op0: s.op, op1, rise0: s.rise, rise1, done };
    kick();
  }

  function hide(s) {
    s.tween = null; s.shown = false; s.op = 0; s.rise = 0;
    s.el.style.opacity = '0';
    s.el.style.visibility = 'hidden';
    s.el.style.transform = '';
  }

  function animateIn(s, dir, delay) {
    if (!s.shown || s.op <= 0.01) {
      // Fresh entrance: start below (or above when scrolling back), already at its drift position.
      s.op = 0; s.rise = dir * IN_RISE; s.drift = s.driftTarget;
    }
    s.shown = true;
    s.el.style.visibility = '';
    paint(s);
    tween(s, 1, 0, IN_MS, delay, easeIn);
  }

  function animateOut(s, dir) {
    if (!s.shown) return hide(s);
    tween(s, 0, s.rise - dir * OUT_RISE, OUT_MS, 0, easeOut, () => hide(s));
  }

  function show(next, dir) {
    if (next === cur) return;
    const prev = cur;
    cur = next;
    const n = scenes.length;
    const prevOn = prev >= 0 && prev < n, nextOn = next >= 0 && next < n;
    scenes.forEach((s, i) => { if (i !== prev && i !== next && s.shown) hide(s); });
    if (prevOn) animateOut(scenes[prev], dir);
    if (nextOn) animateIn(scenes[next], dir, prevOn ? IN_DELAY : 0);
    // Let the page react (site.js changes the background once the hero has gone).
    window.dispatchEvent(new CustomEvent('tirion:scene', { detail: { index: next, scene: nextOn ? scenes[next].el : null } }));
  }

  // ---------- scroll ----------
  function update() {
    ticking = false;
    const y = window.scrollY;
    const dir = y >= lastY ? 1 : -1;
    lastY = y;
    if (mode !== 'stage') return;

    const n = scenes.length;
    // One timeline: it starts when the stage top reaches ENTER_AT (or at the top of the page)
    // and every feature owns exactly one STEP of it, so all of them stay on screen equally long.
    const t = y - (trackTop - lead);
    let idx = t < 0 ? -1 : n - 1;   // past the end: the last feature stays and scrolls off with the page
    if (t >= 0) for (let i = 0; i < n; i++) if (t < starts[i] + vh * (scenes[i].step || STEP)) { idx = i; break; }

    // Very slow drift for the feature in the center (set before show(), so a feature that is
    // just arriving starts exactly where its drift says it should be).
    if (idx >= 0 && idx < n && !scenes[idx].fill) {
      const f = Math.min(Math.max((t - starts[idx]) / (vh * (scenes[idx].step || STEP)), 0), 1);
      scenes[idx].driftTarget = (0.5 - f) * vh * DRIFT;
    }
    show(idx, dir);
    kick();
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
    if (i >= 0) window.scrollTo(0, Math.round(trackTop - lead + starts[i] + vh * (scenes[i].step || STEP) / 2));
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

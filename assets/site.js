/* Tirion Analytics — page interactions (nav, scroll veil, reveals, motion toggle, TOC). */
(() => {
  'use strict';

  const nav = document.querySelector('.nav');
  const veil = document.querySelector('.scene .veil');
  const dimOnScroll = !document.body.classList.contains('page-legal');
  const maxVeil = parseFloat(document.body.dataset.veil || '0.55');

  const photo = document.querySelector('.scene-photo');
  const PHOTO_TRAVEL = 0.22;   // how far, in screen heights, the FEC photo rises over the whole page
  const banner = document.body.hasAttribute('data-hero-banner');
  const root = document.documentElement;
  // Pages with a hero background (home banner, FEC photo) switch it the moment the hero gives way:
  // scenes.js reports it, and site.css animates the change. Without the scene stage (phones,
  // reduced motion) a little scrolling does the same.
  const setPastHero = on => root.classList.toggle('past-hero', on);
  window.addEventListener('tirion:scene', e => {
    const s = e.detail.scene;
    setPastHero(!(s && s.classList.contains('hero')) && e.detail.index !== -1);
  });

  function onScroll() {
    const y = window.scrollY, vh = window.innerHeight;
    if (nav) nav.classList.toggle('is-solid', y > 12);
    if (veil && dimOnScroll && !banner && !photo) veil.style.opacity = String(Math.min(1, y / (vh * 0.9)) * maxVeil);
    if ((banner || photo) && !root.classList.contains('has-stage')) setPastHero(y > vh * 0.25);
    if (photo) requestParallax();
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', () => { measurePage(); onScroll(); }, { passive: true });

  // FEC: parallax. The photo rises slowly behind the page, from top to bottom of the scroll.
  // Runs once per frame, and the page height is cached (reading it on every scroll event
  // forces a layout and makes scrolling stutter).
  let pageMax = 1, parallaxQueued = false;
  function measurePage() { pageMax = Math.max(1, document.documentElement.scrollHeight - window.innerHeight); }
  function requestParallax() {
    if (parallaxQueued) return;
    parallaxQueued = true;
    requestAnimationFrame(() => {
      parallaxQueued = false;
      const p = Math.min(1, window.scrollY / pageMax);
      photo.style.transform = `translate3d(0, ${(-p * window.innerHeight * PHOTO_TRAVEL).toFixed(1)}px, 0)`;
    });
  }
  if (photo) {
    measurePage();
    if ('ResizeObserver' in window) new ResizeObserver(() => { measurePage(); requestParallax(); }).observe(document.body);
    window.addEventListener('load', () => { measurePage(); requestParallax(); });
  }
  onScroll();

  // Fade sections in as they enter the viewport.
  const reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) { entry.target.classList.add('is-in'); io.unobserve(entry.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    reveals.forEach(el => io.observe(el));
  } else {
    reveals.forEach(el => el.classList.add('is-in'));
  }

  // Pause / play the animated background.
  const toggle = document.querySelector('[data-motion-toggle]');
  const motion = window.TirionMotion;
  if (toggle && motion) {
    const pauseIcon = '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="1.5" width="2.6" height="9" rx="1" fill="currentColor"/><rect x="7.4" y="1.5" width="2.6" height="9" rx="1" fill="currentColor"/></svg>';
    const playIcon = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 1.8v8.4c0 .5.5.8.9.5l6.3-4.2c.4-.2.4-.8 0-1L3.9 1.3c-.4-.3-.9 0-.9.5Z" fill="currentColor"/></svg>';
    const render = paused => {
      toggle.innerHTML = (paused ? playIcon : pauseIcon) + `<span>${paused ? 'Play background motion' : 'Pause background motion'}</span>`;
      toggle.setAttribute('aria-pressed', String(paused));
    };
    render(motion.paused);
    toggle.addEventListener('click', () => motion.set(!motion.paused));
    motion.listeners.push(render);
  } else if (toggle) {
    toggle.hidden = true;
  }

  // "Back" links return to the page the visitor came from on this site; otherwise they go home.
  const back = document.querySelector('[data-back]');
  if (back) {
    let from = null;
    try { from = document.referrer ? new URL(document.referrer) : null; } catch { from = null; }
    if (from && from.origin === location.origin && from.pathname !== location.pathname) {
      back.href = from.pathname + from.search + from.hash;
      back.addEventListener('click', event => {
        if (history.length > 1) { event.preventDefault(); history.back(); }
      });
    }
  }

  // Highlight the current document in the compliance table of contents.
  const tocLinks = [...document.querySelectorAll('.toc a[href^="#"]')];
  if (tocLinks.length && 'IntersectionObserver' in window) {
    const byId = new Map(tocLinks.map(a => [a.getAttribute('href').slice(1), a]));
    const visible = new Set();
    const spy = new IntersectionObserver(entries => {
      entries.forEach(e => (e.isIntersecting ? visible.add(e.target.id) : visible.delete(e.target.id)));
      const current = tocLinks.map(a => a.getAttribute('href').slice(1)).find(id => visible.has(id));
      if (current) tocLinks.forEach(a => a.classList.toggle('is-active', a === byId.get(current)));
    }, { rootMargin: '-20% 0px -60% 0px' });
    byId.forEach((_, id) => { const el = document.getElementById(id); if (el) spy.observe(el); });
  }

  // Contact form: check the fields, send them to /api/contact, and show the result in place.
  // Without JavaScript the form posts normally and the server redirects back with ?sent or ?error.
  const form = document.querySelector('[data-contact-form]');
  if (form) {
    const status = form.querySelector('[data-contact-status]');
    const button = form.querySelector('button[type="submit"]');
    const show = (text, kind) => { status.textContent = text; status.className = 'contact-status' + (kind ? ` is-${kind}` : ''); };
    const isQuote = form.dataset.contactForm === 'quote';
    // Every required field is checked; email fields must look like an address.
    const fields = [...form.querySelectorAll('[required]')].map(input => [
      input, input.type === 'email' ? v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) : v => v.length > 0,
    ]);
    // A quote request travels as one readable message, so /api/contact needs no changes.
    const quoteMessage = () => {
      const val = name => (form.elements[name]?.value || '').trim();
      const lines = [
        'QUOTE REQUEST',
        `Name: ${val('name')}`,
        `Company: ${val('company')}`,
        `Email: ${val('email')}`,
        `Phone: ${val('phone') || 'Not provided'}`,
        `Business type: ${val('venue')}`,
        `Locations: ${val('locations')}`,
        `Interested in: ${[...form.querySelectorAll('input[name="interest"]:checked')].map(i => i.value).join(', ') || 'Not specified'}`,
        '',
        val('notes') ? `Notes:\n${val('notes')}` : 'Notes: none',
      ];
      return lines.join('\n').slice(0, 5000);
    };
    const params = new URLSearchParams(location.search);
    if (params.has('sent')) show('Thanks, your message was sent.', 'ok');
    if (params.has('error')) show('Sorry, your message could not be sent. Please try again.', 'error');

    form.addEventListener('submit', async event => {
      event.preventDefault();
      let firstBad = null;
      fields.forEach(([input, valid]) => {
        const ok = valid(input.value.trim());
        input.setAttribute('aria-invalid', String(!ok));
        document.getElementById(input.getAttribute('aria-describedby')).hidden = ok;
        if (!ok && !firstBad) firstBad = input;
      });
      if (firstBad) { firstBad.focus(); show(''); return; }

      button.disabled = true;
      show('Sending…');
      let code = 0;
      try {
        const res = await fetch(form.action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            email: form.elements.email.value.trim(),
            message: isQuote ? quoteMessage() : form.elements.message.value.trim(),
            website: form.elements.website.value,
            'cf-turnstile-response': form.elements['cf-turnstile-response']?.value || '',
          }),
        });
        code = res.status;
        if (!res.ok) throw new Error('send failed');
        form.reset();
        show(isQuote ? 'Thanks, your quote request was sent. Our team will reach out at the email address you provided.'
          : 'Thanks, your message was sent. We will reply to the email address you provided.', 'ok');
      } catch {
        show(code === 429 ? 'Too many messages in a short time. Please wait a minute and try again.'
          : code === 403 ? 'Please complete the verification check above, then send again.'
          : 'Sorry, your message could not be sent. Please try again in a moment.', 'error');
      } finally {
        button.disabled = false;
        // Each Turnstile token works once, so get a fresh one for the next send.
        window.turnstile?.reset();
      }
    });
  }
})();

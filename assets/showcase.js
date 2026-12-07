/* Tirion Analytics — interactive product showcase.
   Recreates the Tirion Forecast app's Chart.js visuals (revenue chart with
   overlays and side legend, revenue breakdown doughnut, top attractions pie,
   weekly forecast, labor overview, labor budgets) plus a marketing pipeline
   board, all with made-up sample data. Charts sit directly on the page: no
   card backgrounds, only the app's shadows. Each chart mounts when it
   scrolls into view so its load animation shows. */
(() => {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function whenVisible(el, fn) {
    if (!('IntersectionObserver' in window) || reduceMotion) { fn(); return; }
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { io.disconnect(); fn(); }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.15 });
    io.observe(el);
  }
  const setPressed = (group, button) => group.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === button)));

  if (!window.Chart) return;
  const Chart = window.Chart;

  /* ---------- Theme (Forecast app's default dark palette) ---------- */
  const HSL = {
    p1: [210, 90, 55], p2: [35, 90, 50], p3: [350, 80, 50], p4: [245, 60, 55], p5: [140, 55, 30],
    p6: [190, 85, 50], p7: [25, 95, 55], p8: [290, 60, 60], p9: [10, 85, 60], p10: [340, 75, 55],
    action: [219, 65, 50], secondary: [195, 71, 49], revenue: [141, 71, 38],
  };
  const col = (key, a = 1) => { const [h, s, l] = HSL[key]; return a >= 1 ? `hsl(${h} ${s}% ${l}%)` : `hsl(${h} ${s}% ${l}% / ${a})`; };
  const bevel = (key, amount = 0.82, a = 1) => { const [h, s, l] = HSL[key]; return `hsl(${h} ${s}% ${Math.round(l * amount)}% / ${a})`; };
  const INK = '#f5f7ff';
  const INK2 = 'rgba(222, 231, 255, .76)';
  const INK3 = 'rgba(196, 210, 245, .56)';
  const GRID = 'rgba(196, 212, 255, .10)';
  const SUNKEN = 'hsl(220 80% 15%)';
  const LOAD = reduceMotion ? false : { duration: 800, easing: 'easeOutQuart' };
  const DPR = Math.max(window.devicePixelRatio || 1, 2);

  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.font.size = 12;
  Chart.defaults.color = INK2;
  Chart.defaults.borderColor = GRID;

  const money = v => '$' + Math.round(v).toLocaleString('en-US');
  const moneyK = v => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1)}k` : `$${Math.round(v)}`);
  const pct = v => `${(v * 100).toFixed(1)}%`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  /* ---------- Cursor-following tooltip (the app's black tooltip panel) ----------
     One HTML panel on <body>, so it always sits above chart center labels. It
     anchors 12px from the cursor and flips left/up near the window edges. */
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.setAttribute('role', 'presentation');
  document.body.appendChild(tip);
  const pointer = { x: 0, y: 0 };
  const OFFSET = 12;
  function placeTip() {
    const w = tip.offsetWidth, h = tip.offsetHeight;
    const x = pointer.x + OFFSET + w <= window.innerWidth - 4 ? pointer.x + OFFSET : pointer.x - OFFSET - w;
    const y = pointer.y + OFFSET + h <= window.innerHeight - 4 ? pointer.y + OFFSET : pointer.y - OFFSET - h;
    tip.style.left = `${Math.max(4, x)}px`;
    tip.style.top = `${Math.max(4, y)}px`;
  }
  const hideTip = () => tip.classList.remove('is-on');
  window.addEventListener('pointermove', e => { pointer.x = e.clientX; pointer.y = e.clientY; if (tip.classList.contains('is-on')) placeTip(); }, { passive: true });
  window.addEventListener('scroll', hideTip, { passive: true });
  function externalTooltip(render) {
    return ({ chart, tooltip }) => {
      if (tooltip.opacity === 0 || !tooltip.dataPoints?.length) { hideTip(); return; }
      const html = render(tooltip.dataPoints, chart);
      if (!html) { hideTip(); return; }
      tip.innerHTML = html;
      tip.classList.add('is-on');
      placeTip();
    };
  }
  const tipTitle = (title, note) => `<div class="chart-tip__head"><strong>${esc(title)}</strong>${note ? `<em>${esc(note)}</em>` : ''}</div>`;
  const tipRows = rows => `<div class="chart-tip__rows">${rows.map(r => `<span><i style="background:${r.color}"></i><span>${esc(r.label)}</span><b>${esc(r.value)}</b></span>`).join('')}</div>`;
  const tipTotal = text => `<span class="chart-tip__total">${esc(text)}</span>`;
  const watchLeave = chart => chart.canvas.addEventListener('pointerleave', hideTip);

  /* ---------- Sample data (deterministic, nothing real) ---------- */
  function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rand = rng(42);
  const jitter = amount => 1 + (rand() * 2 - 1) * amount;

  const WEEKDAY = [1.38, 0.62, 0.56, 0.66, 0.78, 1.18, 1.62]; // Sun..Sat
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const shortDate = d => `${d.getMonth() + 1}/${d.getDate()}`;
  const label = d => `${DAYS[d.date.getDay()]} ${shortDate(d.date)}`;
  const longLabel = d => `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.date.getDay()]}, ${MONTHS[d.date.getMonth()]} ${d.date.getDate()}`;
  const dayTicks = list => ({
    maxRotation: 0, autoSkip: true, autoSkipPadding: 14,
    color: ctx => (list[ctx.index]?.weekend ? INK : INK3),
    callback: (v, i) => { const d = list[i]; return [DAYS[d.date.getDay()], shortDate(d.date)]; },
  });

  const DEPTS = [
    { name: 'Attractions', color: 'p1', share: 0.41, subs: [['Go-Karts', 0.27], ['Laser Tag', 0.2], ['Bowling', 0.19], ['Mini Golf', 0.13], ['Trampoline Park', 0.12], ['Climbing Wall', 0.09]] },
    { name: 'Food & Beverage', color: 'p2', share: 0.24, subs: [['Pizza & Entrées', 0.38], ['Fountain Drinks', 0.24], ['Snacks', 0.2], ['Bar', 0.18]] },
    { name: 'Arcade', color: 'p3', share: 0.19, subs: [['Game Cards', 0.62], ['Redemption Prizes', 0.24], ['VR Experiences', 0.14]] },
    { name: 'Parties & Events', color: 'p4', share: 0.1, subs: [['Birthday Packages', 0.58], ['Group Events', 0.3], ['Party Add-Ons', 0.12]] },
    { name: 'Retail', color: 'p5', share: 0.06, subs: [['Merchandise', 0.55], ['Grip Socks', 0.45]] },
  ];

  // 28-day revenue window: two weeks of history, today, and two weeks ahead.
  const BASE = 15800;
  const dayRevenue = (date, i) => BASE * WEEKDAY[date.getDay()] * (1 + i * 0.0035);
  const days = [];
  for (let i = -13; i <= 14; i += 1) {
    const date = addDays(today, i);
    const projected = dayRevenue(date, i) * jitter(0.04);
    const actual = i < 0 ? projected * jitter(0.11) : null;
    const lastYear = projected * 0.91 * jitter(0.1);
    const mix = DEPTS.map(d => d.share * jitter(0.12));
    const mixTotal = mix.reduce((a, b) => a + b, 0);
    const subMix = DEPTS.map(d => d.subs.map(([, s]) => s * jitter(0.18)));
    days.push({ date, i, projected, actual, lastYear, mix: mix.map(m => m / mixTotal), subMix, weekend: date.getDay() === 0 || date.getDay() === 6 });
  }
  const todayIndex = days.findIndex(d => d.i === 0);
  const dayValue = d => (d.actual ?? d.projected);

  // Shared "anchor day": clicking the revenue chart re-points the breakdown charts.
  const anchor = { index: todayIndex - 1, listeners: [] };
  const setAnchor = index => { anchor.index = index; anchor.listeners.forEach(fn => fn(index)); };

  /* ---------- Day bands, as the app draws them ----------
     Line views mark the day with a thin gridline-style stroke only; bar views
     wash the whole column instead. Both are clipped to the plot area. */
  function bandPlugin(id, getIndex, getStyle) {
    return {
      id,
      beforeDatasetsDraw(chart) {
        const index = getIndex(chart);
        const x = chart.scales.x;
        const area = chart.chartArea;
        if (index == null || index < 0 || !x || !area) return;
        const style = getStyle(chart);
        const c = chart.ctx;
        c.save();
        c.beginPath(); c.rect(area.left, area.top, area.right - area.left, area.bottom - area.top); c.clip();
        if (style.fill) {
          const x0 = x.getPixelForValue(index - style.halfWidth), x1 = x.getPixelForValue(index + style.halfWidth);
          c.fillStyle = style.fill; c.fillRect(Math.min(x0, x1), area.top, Math.abs(x1 - x0), area.bottom - area.top);
        }
        if (style.line) {
          const px = x.getPixelForValue(index);
          c.strokeStyle = style.line; c.lineWidth = style.lineWidth || 1.5;
          c.beginPath(); c.moveTo(px, area.top); c.lineTo(px, area.bottom); c.stroke();
        }
        c.restore();
      },
    };
  }
  const TODAY_LINE = { line: col('secondary', 0.6), lineWidth: 1 };
  const ANCHOR_LINE = { line: col('p2', 0.75), lineWidth: 1.5 };
  const TODAY_FILL = { fill: col('secondary', 0.3), halfWidth: 0.5 };
  const ANCHOR_FILL = { fill: col('p2', 0.18), halfWidth: 0.5 };

  /* ---------- 1. Revenue chart (actual, projected, history, overlays) ---------- */
  function revenueChart(root) {
    const canvas = root.querySelector('canvas');
    const mini = root.hasAttribute('data-mini');
    const legendEl = root.querySelector('[data-rev-legend]');
    const histYear = today.getFullYear() - 1;
    const state = { bars: false, hidden: new Set(), overlays: [] };
    const lineBase = { type: 'line', tension: 0.3, pointRadius: 0, pointHoverRadius: mini ? 0 : 4, pointHitRadius: 8, spanGaps: false };

    const historySet = () => ({
      ...lineBase, key: 'history', label: `${histYear} Revenue`, data: days.map(d => d.lastYear),
      borderColor: col('revenue', 0.32), backgroundColor: col('revenue', 0.32), borderWidth: 3, order: 5, hidden: state.hidden.has('history'),
    });
    const projectedSet = () => ({
      ...lineBase, key: 'projected', label: 'Projected', data: days.map(d => d.projected),
      borderColor: col('action'), backgroundColor: col('action'), borderWidth: mini ? 3 : 4, order: 2, hidden: state.hidden.has('projected'),
    });
    // Bars: past days are actual sales; upcoming days use a see-through actual color (the projected line already carries the forecast).
    const actualSet = () => (state.bars ? {
      type: 'bar', key: 'actual', label: 'Actual', data: days.map(d => d.actual ?? d.projected),
      backgroundColor: days.map(d => (d.actual == null ? col('revenue', 0.28) : col('revenue', 0.9))),
      hoverBackgroundColor: days.map(d => (d.actual == null ? col('revenue', 0.42) : col('revenue'))),
      borderRadius: 4, borderWidth: 0, order: 3, hidden: state.hidden.has('actual'),
    } : {
      ...lineBase, key: 'actual', label: 'Actual', data: days.map(d => d.actual),
      borderColor: col('revenue'), backgroundColor: col('revenue'), borderWidth: mini ? 3 : 4, order: 1, hidden: state.hidden.has('actual'),
    });
    const overlaySet = index => ({
      ...lineBase, key: `overlay:${index}`, overlay: index, label: DEPTS[index].name,
      data: days.map(d => dayValue(d) * d.mix[index]),
      borderColor: col(DEPTS[index].color), backgroundColor: col(DEPTS[index].color), borderWidth: 2.5, order: 0,
      hidden: state.hidden.has(`overlay:${index}`),
    });
    const allSets = () => [historySet(), projectedSet(), actualSet(), ...state.overlays.map(overlaySet)];

    const RANK = { actual: 0, projected: 1, history: 2 };
    const renderTip = items => {
      const d = days[items[0].dataIndex];
      const rows = items
        .filter(it => it.raw != null && !(it.dataset.key === 'actual' && d.actual == null))
        .sort((a, b) => (RANK[a.dataset.key] ?? 3) - (RANK[b.dataset.key] ?? 3))
        .map(it => ({ label: it.dataset.label, color: it.dataset.borderColor || col('revenue'), value: money(it.raw) }));
      if (!rows.length) return '';
      return tipTitle(longLabel(d), d.i === 0 ? 'Today' : d.actual == null ? 'Projected' : '') + tipRows(rows);
    };

    const chart = new Chart(canvas, {
      type: 'line',
      data: { labels: days.map(label), datasets: allSets() },
      options: {
        responsive: true, maintainAspectRatio: false, animation: LOAD, devicePixelRatio: DPR,
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 6 } },
        // Only a newly added overlay rises from the bottom; everything else stays still.
        transitions: {
          overlay: {
            animation: { duration: reduceMotion ? 0 : 800, easing: 'easeOutQuart' },
            animations: { y: { from: ctx => ctx.chart.chartArea?.bottom ?? 0 } },
          },
        },
        scales: {
          x: { grid: { display: false }, border: { color: GRID }, ticks: { ...dayTicks(days), display: !mini } },
          y: {
            beginAtZero: !mini, display: !mini, grid: { color: GRID }, border: { display: false },
            ticks: { color: INK3, callback: v => moneyK(v), maxTicksLimit: 6 },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: mini ? { enabled: false } : { enabled: false, external: externalTooltip(renderTip) },
        },
        onClick: (evt, els, ch) => {
          if (mini) return;
          const pts = ch.getElementsAtEventForMode(evt, 'index', { intersect: false }, false);
          if (pts.length) setAnchor(pts[0].index);
        },
        onHover: (evt, els) => { if (!mini) evt.native.target.style.cursor = els.length ? 'pointer' : 'default'; },
      },
      plugins: [
        bandPlugin('todayBand', () => todayIndex, () => (state.bars ? TODAY_FILL : TODAY_LINE)),
        bandPlugin('anchorBand', () => (mini ? null : anchor.index), () => (state.bars ? ANCHOR_FILL : ANCHOR_LINE)),
      ],
    });
    watchLeave(chart);

    // Side legend: a color tile, the name, and an on/off switch per line, like the app's Legend card.
    function renderLegend() {
      if (!legendEl) return;
      const items = [
        ['actual', 'Actual', col('revenue')],
        ['projected', 'Projected', col('action')],
        ['history', `${histYear} Revenue`, col('revenue', 0.4)],
        ...state.overlays.map(i => [`overlay:${i}`, DEPTS[i].name, col(DEPTS[i].color)]),
      ];
      legendEl.innerHTML = items.map(([key, name, color]) => {
        const on = !state.hidden.has(key);
        return `<div class="rev-legend__item"><i style="background:${color}"></i><span>${esc(name)}</span>`
          + `<button type="button" class="switch" role="switch" aria-checked="${on}" aria-label="Show ${esc(name)}" data-key="${key}"><b></b></button></div>`;
      }).join('');
    }
    if (legendEl) legendEl.addEventListener('click', e => {
      const btn = e.target.closest('[data-key]');
      if (!btn) return;
      const key = btn.dataset.key;
      state.hidden.has(key) ? state.hidden.delete(key) : state.hidden.add(key);
      const index = chart.data.datasets.findIndex(ds => ds.key === key);
      if (index >= 0) { chart.data.datasets[index].hidden = state.hidden.has(key); chart.update(); }
      renderLegend();
    });

    root.querySelectorAll('[data-rev-mode]').forEach(btn => btn.addEventListener('click', () => {
      const bars = btn.dataset.revMode === 'bars';
      if (bars === state.bars) return;
      state.bars = bars; setPressed(btn.parentElement, btn);
      chart.data.datasets = allSets(); chart.update();
    }));
    root.querySelectorAll('[data-overlay]').forEach(btn => btn.addEventListener('click', () => {
      const index = Number(btn.dataset.overlay);
      const at = state.overlays.indexOf(index);
      if (at >= 0) {
        state.overlays.splice(at, 1);
        state.hidden.delete(`overlay:${index}`);
        chart.data.datasets = chart.data.datasets.filter(ds => ds.overlay !== index);
        chart.update('none');
      } else {
        state.overlays.push(index);
        chart.data.datasets.push(overlaySet(index));
        const added = chart.data.datasets.length - 1;
        chart.update(ctx => (ctx.datasetIndex === added ? 'overlay' : 'none'));
      }
      btn.setAttribute('aria-pressed', String(at < 0));
      renderLegend();
    }));

    // Metric cards for the anchor day.
    const cards = root.querySelector('[data-rev-cards]');
    const renderCards = () => {
      if (!cards) return;
      const d = days[anchor.index];
      const value = dayValue(d);
      const change = value / d.lastYear - 1;
      cards.querySelector('[data-k="day"]').textContent = label(d) + (d.actual == null ? (d.i === 0 ? ' · today' : ' · projected') : ' · actual');
      cards.querySelector('[data-k="projected"]').textContent = money(d.projected);
      cards.querySelector('[data-k="actual"]').textContent = d.actual == null ? '—' : money(d.actual);
      const ch = cards.querySelector('[data-k="change"]');
      ch.textContent = `${change >= 0 ? '+' : ''}${(change * 100).toFixed(1)}%`;
      ch.classList.toggle('is-down', change < 0);
    };
    anchor.listeners.push(() => { chart.update('none'); renderCards(); });
    renderLegend();
    renderCards();
  }

  /* ---------- 2. Revenue breakdown doughnut (drill-down) ---------- */
  function breakdownEntries(drill) {
    const d = days[anchor.index];
    const total = dayValue(d);
    if (drill == null) return DEPTS.map((dept, i) => ({ name: dept.name, value: total * d.mix[i], color: dept.color, index: i }));
    const dept = DEPTS[drill];
    const deptTotal = total * d.mix[drill];
    const mix = d.subMix[drill];
    const sum = mix.reduce((a, b) => a + b, 0);
    const tones = [1, 1.25, 0.78, 1.45, 0.62, 1.12];
    return dept.subs.map(([name], j) => ({ name, value: deptTotal * mix[j] / sum, color: dept.color, tone: tones[j % tones.length] }))
      .sort((a, b) => b.value - a.value);
  }
  const entryPaint = (e, a) => (e.tone ? bevel(e.color, e.tone, a) : col(e.color, a));
  // Pie/doughnut tooltip: name, amount and share, then the total (the app's pie tooltip).
  const pieTip = (getEntries, fmt = money, totalText = t => `Total: ${money(t)}`) => items => {
    const it = items[0];
    const entries = getEntries();
    const total = entries.reduce((a, e) => a + e.value, 0);
    const color = Array.isArray(it.dataset.hoverBackgroundColor) ? it.dataset.hoverBackgroundColor[it.dataIndex] : it.dataset.backgroundColor;
    return tipTitle(it.label) + tipRows([{ label: fmt(it.raw), color, value: pct(it.raw / total) }]) + tipTotal(totalText(total));
  };

  // Percent labels inside wide slices (with the app's dark text shadow) and
  // callouts with leader lines for narrow ones. A chart can supply its own text.
  const sliceLabels = {
    id: 'sliceLabels',
    afterDatasetDraw(chart, args, opts) {
      const meta = chart.getDatasetMeta(0);
      const data = chart.data.datasets[0].data;
      const total = data.reduce((a, b) => a + b, 0);
      if (!total) return;
      const textFor = opts?.text || ((v, t) => `${Math.round(v / t * 100)}%`);
      const c = chart.ctx;
      c.save();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      meta.data.forEach((arc, i) => {
        const { x, y, startAngle, endAngle, innerRadius, outerRadius } = arc.getProps(['x', 'y', 'startAngle', 'endAngle', 'innerRadius', 'outerRadius'], true);
        const span = endAngle - startAngle;
        const mid = startAngle + span / 2;
        const text = textFor(data[i], total);
        if (span >= 0.35) {
          const r = (innerRadius + outerRadius) / 2;
          const size = Math.max(9, Math.min(14, (outerRadius - innerRadius) * 0.32));
          c.font = `700 ${size}px ${Chart.defaults.font.family}`;
          c.fillStyle = '#fff'; c.shadowColor = SUNKEN; c.shadowBlur = 4;
          c.fillText(text, x + Math.cos(mid) * r, y + Math.sin(mid) * r);
        } else {
          const a = { x: x + Math.cos(mid) * outerRadius, y: y + Math.sin(mid) * outerRadius };
          const b = { x: x + Math.cos(mid) * (outerRadius + 12), y: y + Math.sin(mid) * (outerRadius + 12) };
          const right = Math.cos(mid) >= 0;
          c.shadowBlur = 0; c.strokeStyle = INK2; c.lineWidth = 0.5;
          c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.lineTo(b.x + (right ? 8 : -8), b.y); c.stroke();
          c.font = `700 9px ${Chart.defaults.font.family}`; c.fillStyle = INK;
          c.textAlign = right ? 'left' : 'right';
          c.fillText(text, b.x + (right ? 11 : -11), b.y);
          c.textAlign = 'center';
        }
      });
      c.restore();
    },
  };

  // Revenue Breakdown: departments, drilling into their categories, for the anchor day.
  const revenueDonut = {
    anchored: true,
    entries: breakdownEntries,
    fmt: money,
    totalText: t => `Total: ${money(t)}`,
    center: (total, drill) => `<strong>${money(total)}</strong><span>${drill == null ? 'Total Revenue' : esc(DEPTS[drill].name)}</span>`,
    legendValue: (e, total) => pct(e.value / total),
    drillLabel: name => `Show ${name} categories`,
  };

  /* Promotion pipeline (sample): promotions by stage, drilling into each stage's promotions. */
  const STAGES = [
    { name: 'Brainstorm', color: 'p8', promos: [['Arcade Ticket Frenzy', 3, 1], ['Summer Camp Packages', 4, 0], ['Glow Golf Nights', 2, 1], ['Teacher Appreciation Week', 3, 0]] },
    { name: 'Build', color: 'p2', promos: [['Birthday Party Refresh', 6, 2], ['Family Four-Pack', 6, 2], ['Loyalty Double Points', 7, 4], ['Field Trip Fridays', 5, 1]] },
    { name: 'Active', color: 'revenue', promos: [['Holiday Glow Bowl', 8, 7], ['Gift Card Bonus', 5, 5], ['Weeknight Wristbands', 6, 6]] },
    { name: 'Review', color: 'p1', promos: [['Two-for-Tuesday Laser Tag', 8, 8], ['Black Friday Bundle', 7, 7]] },
  ];
  const TONES = [1, 1.25, 0.78, 1.45, 0.62, 1.12];
  const pipelineDonut = {
    anchored: false,
    entries: drill => (drill == null
      ? STAGES.map((s, i) => ({ name: s.name, value: s.promos.length, color: s.color, index: i }))
      : STAGES[drill].promos.map(([name, tasks, done], j) => ({ name, value: tasks, done, color: STAGES[drill].color, tone: TONES[j % TONES.length] }))),
    fmt: v => `${v}`,
    sliceText: v => `${v}`,
    totalText: (t, drill) => (drill == null ? `Total: ${t} promotions` : `Total: ${t} tasks`),
    center: (total, drill, entries) => (drill == null
      ? `<strong>${total}</strong><span>Promotions</span>`
      : `<strong>${entries.reduce((a, e) => a + e.done, 0)}/${total}</strong><span>${esc(STAGES[drill].name)} tasks done</span>`),
    legendValue: (e, total, drill) => (drill == null ? `${e.value}` : `${e.done}/${e.value}`),
    drillLabel: name => `Show ${name} promotions`,
    tipFmt: drill => (drill == null ? v => `${v} promotion${v === 1 ? '' : 's'}` : v => `${v} tasks`),
  };

  function donutChart(root, source = revenueDonut) {
    const canvas = root.querySelector('canvas');
    const center = root.querySelector('[data-donut-center]');
    const legend = root.querySelector('[data-donut-legend]');
    const back = root.querySelector('[data-donut-back]');
    const when = root.querySelector('[data-donut-day]');
    let drill = null;
    let entries = source.entries(drill);
    const tipFor = () => pieTip(() => entries, source.tipFmt ? source.tipFmt(drill) : source.fmt, t => source.totalText(t, drill));

    const dataset = () => ({
      data: entries.map(e => e.value),
      backgroundColor: entries.map(e => entryPaint(e, 0.9)),
      hoverBackgroundColor: entries.map(e => entryPaint(e, 1)),
      borderWidth: 0, borderRadius: 10, spacing: 2, hoverOffset: 12,
    });
    const chart = new Chart(canvas, {
      type: 'doughnut',
      data: { labels: entries.map(e => e.name), datasets: [dataset()] },
      options: {
        responsive: true, maintainAspectRatio: false, cutout: '62%', radius: '90%', devicePixelRatio: DPR,
        animation: reduceMotion ? false : { animateRotate: true, duration: 800, easing: 'easeOutQuart' },
        layout: { padding: 18 },
        plugins: {
          legend: { display: false },
          tooltip: { enabled: false, external: externalTooltip(tipFor()) },
          sliceLabels: source.sliceText ? { text: source.sliceText } : {},
        },
        onClick: (evt, els) => { if (drill == null && els.length) open(entries[els[0].index].index); },
        onHover: (evt, els) => { evt.native.target.style.cursor = drill == null && els.length ? 'pointer' : 'default'; },
      },
      plugins: [sliceLabels],
    });
    watchLeave(chart);
    hoverLegend(legend, chart);

    function render() {
      entries = source.entries(drill);
      chart.data.labels = entries.map(e => e.name);
      chart.data.datasets[0] = dataset();
      chart.options.plugins.tooltip.external = externalTooltip(tipFor());
      chart.update();
      const total = entries.reduce((a, e) => a + e.value, 0);
      center.innerHTML = source.center(total, drill, entries);
      back.hidden = drill == null;
      if (when && source.anchored) when.textContent = label(days[anchor.index]);
      legend.innerHTML = '';
      entries.forEach(e => {
        const li = document.createElement('li');
        const btn = document.createElement(drill == null ? 'button' : 'span');
        if (drill == null) { btn.type = 'button'; btn.addEventListener('click', () => open(e.index)); btn.setAttribute('aria-label', source.drillLabel(e.name)); }
        btn.dataset.i = entries.indexOf(e);
        btn.innerHTML = `<i style="background:${entryPaint(e, 1)}"></i><span>${esc(e.name)}</span><b>${source.legendValue(e, total, drill)}</b>`;
        li.appendChild(btn);
        legend.appendChild(li);
      });
    }
    function open(index) { drill = index; hideTip(); render(); }
    back.addEventListener('click', () => { drill = null; render(); });
    if (source.anchored) anchor.listeners.push(render);
    render();
  }

  /* ---------- Promotion lift (sample): actual vs. projected through a promotion ---------- */
  const PROMOS = [
    { name: 'Holiday Glow Bowl', category: 'Bowling', share: 0.41 * 0.19, from: 8, to: 19, lift: d => 1.2 + rand() * 0.14 },
    { name: 'Two-for-Tuesday Laser Tag', category: 'Laser Tag', share: 0.41 * 0.2, from: 3, to: 24, lift: d => (d.date.getDay() === 2 ? 1.62 + rand() * 0.18 : 1 + (rand() * 2 - 1) * 0.06) },
  ].map(p => {
    const list = [];
    for (let i = -28; i <= -1; i += 1) {
      const date = addDays(today, i);
      const projected = dayRevenue(date, i) * p.share * jitter(0.04);
      const d = { date, i, projected, weekend: date.getDay() === 0 || date.getDay() === 6 };
      const k = list.length;
      d.inPromo = k >= p.from && k <= p.to;
      d.actual = projected * (d.inPromo ? p.lift(d) : k > p.to && k <= p.to + 3 ? 1.04 * jitter(0.04) : jitter(0.07));
      list.push(d);
    }
    return { ...p, days: list };
  });

  function promoChart(root) {
    const canvas = root.querySelector('canvas');
    const cards = root.querySelector('[data-promo-cards]');
    let promo = PROMOS[0];
    // The promotion window: an even wash between the first and last day, edged by thin lines.
    const promoBand = {
      id: 'promoBand',
      beforeDatasetsDraw(chart) {
        const x = chart.scales.x, area = chart.chartArea;
        if (!x || !area) return;
        const x0 = x.getPixelForValue(promo.from), x1 = x.getPixelForValue(promo.to);
        const c = chart.ctx;
        c.save();
        c.beginPath(); c.rect(area.left, area.top, area.right - area.left, area.bottom - area.top); c.clip();
        c.fillStyle = col('p2', 0.12); c.fillRect(x0, area.top, x1 - x0, area.bottom - area.top);
        c.strokeStyle = col('p2', 0.6); c.lineWidth = 1;
        [x0, x1].forEach(px => { c.beginPath(); c.moveTo(px, area.top); c.lineTo(px, area.bottom); c.stroke(); });
        c.restore();
      },
      afterDatasetsDraw(chart) {
        const x = chart.scales.x, area = chart.chartArea;
        if (!x || !area) return;
        const mid = (x.getPixelForValue(promo.from) + x.getPixelForValue(promo.to)) / 2;
        const c = chart.ctx;
        c.save();
        c.font = `600 11px ${Chart.defaults.font.family}`; c.textAlign = 'center'; c.textBaseline = 'middle';
        const text = promo.name;
        const w = c.measureText(text).width + 16;
        c.fillStyle = 'rgba(20, 20, 20, .94)'; c.strokeStyle = col('p2', 0.9); c.lineWidth = 1;
        c.beginPath(); c.roundRect(mid - w / 2, area.top + 4, w, 20, 6); c.fill(); c.stroke();
        c.fillStyle = INK; c.fillText(text, mid, area.top + 14);
        c.restore();
      },
    };
    const datasets = () => [
      { label: 'Projected without promotion', data: promo.days.map(d => d.projected), borderColor: col('action'), backgroundColor: col('action'), borderWidth: 4, tension: 0.3, pointRadius: 0, pointHoverRadius: 4, pointHitRadius: 8, order: 2 },
      {
        label: `${promo.category} revenue`, data: promo.days.map(d => d.actual), borderColor: col('revenue'), backgroundColor: col('revenue'),
        borderWidth: 4, tension: 0.3, pointRadius: 0, pointHoverRadius: 4, pointHitRadius: 8, order: 1,
        // Shades the lift: where actual revenue runs above the projection.
        fill: { target: 0, above: col('revenue', 0.34), below: 'transparent' },
      },
    ];
    const chart = new Chart(canvas, {
      type: 'line',
      data: { labels: promo.days.map(label), datasets: datasets() },
      options: {
        responsive: true, maintainAspectRatio: false, animation: LOAD, devicePixelRatio: DPR,
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 6 } },
        scales: {
          x: { grid: { display: false }, border: { color: GRID }, ticks: dayTicks(promo.days) },
          y: { beginAtZero: true, grid: { color: GRID }, border: { display: false }, ticks: { color: INK3, callback: v => moneyK(v), maxTicksLimit: 6 } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: false,
            external: externalTooltip(items => {
              const d = promo.days[items[0].dataIndex];
              const rows = [...items].reverse().map(it => ({ label: it.dataset.label, color: it.dataset.borderColor, value: money(it.raw) }));
              const diff = d.actual - d.projected;
              return tipTitle(longLabel(d), d.inPromo ? promo.name : '') + tipRows(rows)
                + (d.inPromo ? tipTotal(`Lift: ${diff >= 0 ? '+' : '−'}${money(Math.abs(diff))}`) : '');
            }),
          },
        },
      },
      plugins: [promoBand],
    });
    watchLeave(chart);

    const renderCards = () => {
      if (!cards) return;
      const inside = promo.days.filter(d => d.inPromo);
      const actual = inside.reduce((a, d) => a + d.actual, 0);
      const projected = inside.reduce((a, d) => a + d.projected, 0);
      const lift = actual - projected;
      cards.querySelector('[data-k="actual"]').textContent = money(actual);
      cards.querySelector('[data-k="projected"]').textContent = money(projected);
      cards.querySelector('[data-k="lift"]').textContent = `+${money(lift)}`;
      cards.querySelector('[data-k="pct"]').textContent = `+${(lift / projected * 100).toFixed(1)}%`;
    };
    root.querySelectorAll('[data-promo]').forEach(btn => btn.addEventListener('click', () => {
      promo = PROMOS[Number(btn.dataset.promo)]; setPressed(btn.parentElement, btn);
      chart.data.labels = promo.days.map(label);
      chart.data.datasets.forEach((ds, k) => { const next = datasets()[k]; ds.data = next.data; ds.label = next.label; });
      chart.options.scales.x.ticks = dayTicks(promo.days);
      chart.update();
      renderCards();
    }));
    renderCards();
  }


  /* ---------- 3. Top attractions pie ---------- */
  function pieChart(root) {
    const canvas = root.querySelector('canvas');
    const when = root.querySelector('[data-pie-day]');
    const legend = root.querySelector('[data-pie-legend]');
    const ATTR = ['p1', 'p2', 'p3', 'p4', 'p5'];
    const top = () => breakdownEntries(0).slice(0, 5);
    let entries = top();
    const dataset = () => ({
      data: entries.map(e => e.value),
      backgroundColor: ATTR.map(k => col(k, 0.9)), hoverBackgroundColor: ATTR.map(k => col(k, 1)),
      borderWidth: 0, hoverOffset: 0,
    });
    const chart = new Chart(canvas, {
      type: 'pie',
      data: { labels: entries.map(e => e.name), datasets: [dataset()] },
      options: {
        responsive: true, maintainAspectRatio: false, devicePixelRatio: DPR,
        animation: reduceMotion ? false : { animateRotate: true, duration: 800, easing: 'easeOutQuart' },
        layout: { padding: 8 },
        plugins: {
          legend: { display: false },
          tooltip: { enabled: false, external: externalTooltip(pieTip(() => entries)) },
        },
      },
    });
    watchLeave(chart);
    const renderLegend = () => {
      if (!legend) return;
      const total = entries.reduce((a, e) => a + e.value, 0);
      legend.innerHTML = entries.map((e, i) => `<li><span data-i="${i}"><i style="background:${col(ATTR[i])}"></i><span>${esc(e.name)}</span><b>${pct(e.value / total)}</b></span></li>`).join('');
    };
    hoverLegend(legend, chart);
    const update = () => {
      entries = top();
      chart.data.labels = entries.map(e => e.name);
      chart.data.datasets[0] = dataset();
      chart.update();
      renderLegend();
      if (when) when.textContent = label(days[anchor.index]);
    };
    anchor.listeners.push(update);
    renderLegend();
    if (when) when.textContent = label(days[anchor.index]);
  }

  // Hovering a legend row lights up its slice, the way hovering the slice does.
  function hoverLegend(legend, chart) {
    if (!legend) return;
    legend.addEventListener('pointerover', e => {
      const row = e.target.closest('[data-i]');
      if (!row) return;
      chart.setActiveElements([{ datasetIndex: 0, index: Number(row.dataset.i) }]);
      chart.update();
    });
    legend.addEventListener('pointerleave', () => { chart.setActiveElements([]); chart.update(); });
  }

  /* ---------- Budget gauges (sample): declining budgets by category ----------
     Outer ring: the category's budget for the month. Inner ring: what the park
     has spent. The white tick marks how far through the month we are. */
  const BUDGET_CATS = [
    { name: 'Maintenance & Repairs', color: 'p1' },
    { name: 'Food & Beverage Cost', color: 'p2' },
    { name: 'Prizes & Redemption', color: 'p3' },
    { name: 'Marketing', color: 'p8' },
    { name: 'Supplies', color: 'p6' },
    { name: 'Uniforms & Equipment', color: 'p4' },
  ];
  const PARKS = [
    { name: 'Lakeview', budgets: [18000, 22000, 12000, 9000, 6500, 3000], pace: [1.1, 0.92, 1.35, 0.6, 1.02, 0.4] },
    { name: 'Riverside', budgets: [14000, 17500, 9500, 7000, 5200, 2500], pace: [0.85, 1.08, 0.95, 1.25, 0.7, 1.6] },
  ];
  const monthDays = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const elapsed = Math.max(0.12, today.getDate() / monthDays);
  const spentFor = (park, k) => Math.round(park.budgets[k] * Math.min(1.12, elapsed * park.pace[k]));
  const WARN = 'hsl(48 100% 50%)';
  const DANGER = 'hsl(350 72% 52%)';

  function gaugeCharts(root) {
    const grid = root.querySelector('[data-gauges]');
    const summary = root.querySelector('[data-budget-summary]');
    const period = root.querySelector('[data-budget-period]');
    if (period) period.textContent = `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][today.getMonth()]} · Day ${today.getDate()} of ${monthDays}`;
    let park = PARKS[0];
    const status = (spent, budget) => (spent > budget ? ['Over budget', DANGER] : spent / budget > elapsed * 1.15 ? ['Ahead of pace', WARN] : ['On pace', col('revenue')]);
    const paceTick = {
      id: 'paceTick',
      afterDatasetsDraw(chart) {
        const outer = chart.getDatasetMeta(0).data[0];
        const inner = chart.getDatasetMeta(2).data[0];
        if (!outer || !inner) return;
        const { x, y, outerRadius } = outer.getProps(['x', 'y', 'outerRadius'], true);
        const { innerRadius } = inner.getProps(['innerRadius'], true);
        const a = -Math.PI + Math.PI * elapsed;
        const c = chart.ctx;
        c.save();
        c.strokeStyle = '#fff'; c.lineWidth = 2; c.lineCap = 'round';
        c.shadowColor = SUNKEN; c.shadowBlur = 4;
        c.beginPath();
        c.moveTo(x + Math.cos(a) * (innerRadius + 1), y + Math.sin(a) * (innerRadius + 1));
        c.lineTo(x + Math.cos(a) * (outerRadius + 3), y + Math.sin(a) * (outerRadius + 3));
        c.stroke();
        c.restore();
      },
    };
    const sets = k => {
      const budget = park.budgets[k], spent = spentFor(park, k), key = BUDGET_CATS[k].color;
      const over = spent > budget;
      return [
        { label: 'Budget', data: [budget], backgroundColor: [col(key, 0.5)], hoverBackgroundColor: [col(key, 0.65)], borderWidth: 0, borderRadius: 4, weight: 0.3 },
        { label: 'Gap', data: [1], backgroundColor: ['transparent'], hoverBackgroundColor: ['transparent'], borderWidth: 0, weight: 0.14 },
        {
          label: 'Spent', data: [Math.min(spent, budget), Math.max(budget - spent, 0)],
          backgroundColor: [over ? DANGER : col(key, 0.95), 'rgba(255, 255, 255, .07)'],
          hoverBackgroundColor: [over ? DANGER : col(key), 'rgba(255, 255, 255, .1)'],
          borderWidth: 0, borderRadius: 6, weight: 1,
        },
      ];
    };
    const gauges = BUDGET_CATS.map((cat, k) => {
      const fig = document.createElement('figure');
      fig.className = 'gauge';
      fig.innerHTML = `<div class="gauge__box chart-shadow"><canvas role="img" aria-label="${esc(cat.name)} budget gauge"></canvas><div class="gauge__center"><strong></strong><span></span></div></div>`
        + `<figcaption><i style="background:${col(cat.color)}"></i>${esc(cat.name)}</figcaption>`;
      grid.appendChild(fig);
      const chart = new Chart(fig.querySelector('canvas'), {
        type: 'doughnut',
        data: { labels: ['Spent', 'Remaining'], datasets: sets(k) },
        options: {
          responsive: true, maintainAspectRatio: false, devicePixelRatio: DPR,
          rotation: -90, circumference: 180, cutout: '55%', radius: '96%', spacing: 0,
          animation: reduceMotion ? false : { animateRotate: true, duration: 900, easing: 'easeOutQuart' },
          layout: { padding: { top: 6, left: 4, right: 4, bottom: 0 } },
          plugins: {
            legend: { display: false },
            tooltip: {
              enabled: false,
              external: externalTooltip(() => {
                const budget = park.budgets[k], spent = spentFor(park, k);
                const [state, color] = status(spent, budget);
                return tipTitle(cat.name, `${park.name} · ${state}`)
                  + tipRows([
                    { label: 'Budget', color: col(cat.color, 0.45), value: money(budget) },
                    { label: 'Spent', color: spent > budget ? DANGER : col(cat.color), value: money(spent) },
                    { label: spent > budget ? 'Over by' : 'Remaining', color, value: money(Math.abs(budget - spent)) },
                  ])
                  + tipTotal(`${Math.round(spent / budget * 100)}% used · ${Math.round(elapsed * 100)}% of month gone`);
              }),
            },
          },
        },
        plugins: [paceTick],
      });
      watchLeave(chart);
      return { chart, fig, k };
    });
    function renderText() {
      let totalBudget = 0, totalSpent = 0;
      gauges.forEach(({ fig, k }) => {
        const budget = park.budgets[k], spent = spentFor(park, k);
        totalBudget += budget; totalSpent += spent;
        const [state, color] = status(spent, budget);
        fig.querySelector('strong').textContent = spent > budget ? `−${money(spent - budget)}` : money(budget - spent);
        const line = fig.querySelector('.gauge__center span');
        line.innerHTML = `${spent > budget ? 'over' : 'left'} of ${moneyK(budget)}<em style="color:${color}">${state}</em>`;
      });
      if (summary) summary.innerHTML = `<strong>${money(totalBudget - totalSpent)}</strong> left to spend at ${esc(park.name)} this month, of ${money(totalBudget)}`;
    }
    root.querySelectorAll('[data-park]').forEach(btn => btn.addEventListener('click', () => {
      park = PARKS[Number(btn.dataset.park)]; setPressed(btn.parentElement, btn);
      gauges.forEach(({ chart, k }) => {
        const next = sets(k);
        chart.data.datasets.forEach((ds, j) => Object.assign(ds, next[j]));
        chart.update();
      });
      renderText();
    }));
    renderText();
  }

  /* ---------- 4. Weekly revenue forecast (a quarter in weekly totals) ---------- */
  function weeklyChart(root) {
    const canvas = root.querySelector('canvas');
    const weekStart = addDays(today, -today.getDay());
    const weeks = [];
    for (let w = -6; w <= 6; w += 1) {
      const start = addDays(weekStart, w * 7);
      let projected = 0;
      for (let k = 0; k < 7; k += 1) projected += dayRevenue(addDays(start, k), w * 7 + k);
      projected *= jitter(0.03);
      const event = w === 3 ? 9500 : 0; // A booked private event, entered in the event console.
      projected += event;
      weeks.push({
        w, start, projected, event, current: w === 0,
        actual: w < 0 ? projected * jitter(0.07) : null,
        lastYear: (projected - event) * 0.9 * jitter(0.06),
      });
    }
    const current = weeks.findIndex(x => x.current);
    const histYear = today.getFullYear() - 1;
    const wkLabel = x => `Week of ${MONTHS[x.start.getMonth()]} ${x.start.getDate()}`;
    // Marks the week with a booked event, like an event pinned in the app.
    const eventMarker = {
      id: 'eventMarker',
      afterDatasetsDraw(chart) {
        const i = weeks.findIndex(x => x.event);
        const meta = chart.getDatasetMeta(chart.data.datasets.findIndex(ds => ds.key === 'actual'));
        const bar = meta?.data?.[i];
        if (!bar || chart.width < 360) return;
        const c = chart.ctx;
        c.save();
        c.font = `600 11px ${Chart.defaults.font.family}`; c.textAlign = 'center'; c.textBaseline = 'bottom';
        const text = 'Private event';
        const w = c.measureText(text).width + 14;
        const y = Math.max(chart.chartArea.top + 2, bar.y - 30);
        c.fillStyle = 'rgba(20, 20, 20, .94)'; c.strokeStyle = col('p2', 0.9); c.lineWidth = 1;
        c.beginPath(); c.roundRect(bar.x - w / 2, y - 18, w, 20, 6); c.fill(); c.stroke();
        c.fillStyle = INK; c.fillText(text, bar.x, y - 3);
        c.strokeStyle = col('p2', 0.75); c.setLineDash([3, 3]);
        c.beginPath(); c.moveTo(bar.x, y + 2); c.lineTo(bar.x, bar.y - 4); c.stroke();
        c.restore();
      },
    };
    const chart = new Chart(canvas, {
      data: {
        labels: weeks.map(x => `${MONTHS[x.start.getMonth()]} ${x.start.getDate()}`),
        datasets: [
          { type: 'line', key: 'history', label: `${histYear} Revenue`, data: weeks.map(x => x.lastYear), borderColor: col('revenue', 0.32), backgroundColor: col('revenue', 0.32), borderWidth: 3, tension: 0.3, pointRadius: 0, pointHoverRadius: 4, pointHitRadius: 8, order: 3 },
          { type: 'line', key: 'projected', label: 'Projected', data: weeks.map(x => x.projected), borderColor: col('action'), backgroundColor: col('action'), borderWidth: 4, tension: 0.3, pointRadius: 0, pointHoverRadius: 4, pointHitRadius: 8, order: 1 },
          {
            type: 'bar', key: 'actual', label: 'Actual', data: weeks.map(x => x.actual ?? x.projected),
            backgroundColor: weeks.map(x => (x.actual == null ? col('revenue', 0.28) : col('revenue', 0.9))),
            hoverBackgroundColor: weeks.map(x => (x.actual == null ? col('revenue', 0.42) : col('revenue'))),
            borderRadius: 4, borderWidth: 0, order: 2, categoryPercentage: 0.8,
          },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: LOAD, devicePixelRatio: DPR,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { grid: { display: false }, border: { color: GRID }, ticks: { color: ctx => (ctx.index === current ? INK : INK3), maxRotation: 0, autoSkip: true, autoSkipPadding: 12 } },
          y: { beginAtZero: true, grid: { color: GRID }, border: { display: false }, ticks: { color: INK3, callback: v => moneyK(v), maxTicksLimit: 6 } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: false,
            external: externalTooltip(items => {
              const x = weeks[items[0].dataIndex];
              const rows = items.filter(it => !(it.dataset.key === 'actual' && x.actual == null))
                .sort((a, b) => ({ actual: 0, projected: 1, history: 2 })[a.dataset.key] - ({ actual: 0, projected: 1, history: 2 })[b.dataset.key])
                .map(it => ({ label: it.dataset.label, color: it.dataset.borderColor || col('revenue'), value: money(it.raw) }));
              const note = x.current ? 'This week' : x.actual == null ? 'Projected' : '';
              return tipTitle(wkLabel(x), note) + tipRows(rows) + (x.event ? tipTotal(`Includes ${money(x.event)} private event`) : '');
            }),
          },
        },
      },
      plugins: [bandPlugin('todayBand', () => current, () => TODAY_FILL), eventMarker],
    });
    watchLeave(chart);
  }

  /* ---------- Labor sample data (one 14-day pay period) ---------- */
  const LABOR_TYPES = [
    { name: 'Attractions', color: 'p1', share: 0.38 },
    { name: 'Guest Services', color: 'p2', share: 0.22 },
    { name: 'Food & Beverage', color: 'p3', share: 0.26 },
    { name: 'Party Hosts', color: 'p4', share: 0.14 },
  ];
  const labor = [];
  for (let i = -6; i < 8; i += 1) {
    const date = addDays(today, i);
    const rev = dayRevenue(date, i);
    const projected = Math.round(rev / 92 + 28);
    const byType = LABOR_TYPES.map(t => Math.round(projected * t.share * jitter(0.08)));
    const scheduled = Math.round(projected * jitter(0.07));
    const worked = i < 0 ? Math.round(scheduled * jitter(0.05)) : null;
    const wage = 16.4;
    const budgetPct = 0.21;
    labor.push({
      date, i, projected, byType, scheduled, worked, weekend: date.getDay() === 0 || date.getDay() === 6,
      budget: rev * budgetPct, budgetPct,
      projectedCost: projected * wage, scheduledCost: scheduled * wage, workedCost: worked == null ? null : worked * wage,
    });
  }
  const laborToday = labor.findIndex(d => d.i === 0);
  const laborLabels = labor.map(label);

  /* ---------- 5. Labor overview (stacked hours by labor type) ---------- */
  function laborOverview(root) {
    const canvas = root.querySelector('canvas');
    const mini = root.hasAttribute('data-mini');
    let split = true;
    const fade = (d, key, a) => (d.i > 0 ? col(key, 0.42) : col(key, a));
    const datasets = () => (split
      ? LABOR_TYPES.map((t, k) => ({
        label: t.name, color: col(t.color), data: labor.map(d => d.byType[k]), stack: 'h',
        backgroundColor: labor.map(d => fade(d, t.color, 0.92)), hoverBackgroundColor: labor.map(() => bevel(t.color, 0.85)),
        // Like the app: default skipped bottom edge, so only the top of each stack is rounded.
        borderColor: labor.map(d => (d.i > 0 ? bevel(t.color, 0.8, 0.42) : bevel(t.color, 0.8))), borderWidth: 1,
        borderRadius: 4, barPercentage: 0.82, categoryPercentage: 0.86,
      }))
      : [{
        label: 'Projected hours', color: col('action'), data: labor.map(d => d.projected), stack: 'h',
        backgroundColor: labor.map(d => fade(d, 'action', 0.92)), hoverBackgroundColor: col('action'),
        borderRadius: 4, borderWidth: 0, barPercentage: 0.82, categoryPercentage: 0.86,
      }]);
    const chart = new Chart(canvas, {
      type: 'bar',
      data: { labels: laborLabels, datasets: datasets() },
      options: {
        responsive: true, maintainAspectRatio: false, animation: LOAD, devicePixelRatio: DPR,
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { stacked: true, grid: { display: false }, border: { color: GRID }, ticks: { ...dayTicks(labor), display: !mini } },
          y: { stacked: true, beginAtZero: true, display: !mini, grid: { color: GRID }, border: { display: false }, ticks: { color: INK3, callback: v => `${v} h`, maxTicksLimit: 6 } },
        },
        plugins: {
          legend: { display: false },
          tooltip: mini ? { enabled: false } : {
            enabled: false,
            external: externalTooltip(items => {
              const d = labor[items[0].dataIndex];
              const rows = items.map(it => ({ label: it.dataset.label, color: it.dataset.color, value: `${it.raw} h` }));
              const total = items.reduce((a, it) => a + it.raw, 0);
              return tipTitle(longLabel(d), d.i > 0 ? 'Projected' : d.i === 0 ? 'Today' : '') + tipRows(rows) + (items.length > 1 ? tipTotal(`Total: ${total} h`) : '');
            }),
          },
        },
      },
      plugins: [bandPlugin('todayBand', () => laborToday, () => TODAY_FILL)],
    });
    watchLeave(chart);
    const legend = root.querySelector('[data-labor-legend]');
    const renderLegend = () => {
      if (!legend) return;
      legend.innerHTML = (split ? LABOR_TYPES.map(t => [t.name, col(t.color)]) : [['Projected hours', col('action')]])
        .map(([n, c]) => `<li><i style="--c:${c}"></i>${n}</li>`).join('');
    };
    root.querySelectorAll('[data-labor-split]').forEach(btn => btn.addEventListener('click', () => {
      split = btn.dataset.laborSplit === 'type'; setPressed(btn.parentElement, btn);
      chart.data.datasets = datasets(); chart.update(); renderLegend();
    }));
    renderLegend();
  }

  /* ---------- 6. Labor budgets (hours mirrored over cost) ---------- */
  function laborBudget(root) {
    const canvas = root.querySelector('canvas');
    let mode = 'both';
    const maxHours = Math.ceil(Math.max(...labor.map(d => Math.max(d.projected, d.scheduled, d.worked || 0))) / 100) * 100;
    const maxCost = Math.ceil(Math.max(...labor.map(d => Math.max(d.budget, d.projectedCost, d.scheduledCost, d.workedCost || 0))) / 2000) * 2000;
    const KINDS = [
      { key: 'projected', name: 'Projected', color: 'p1', hours: d => d.projected, cost: d => d.projectedCost },
      { key: 'scheduled', name: 'Scheduled', color: 'p2', hours: d => d.scheduled, cost: d => d.scheduledCost },
      { key: 'worked', name: 'Worked', color: 'p3', hours: d => d.worked, cost: d => d.workedCost },
    ];
    const bar = (key, a) => ({ color: col(key), backgroundColor: col(key, a), hoverBackgroundColor: col(key), borderColor: bevel(key, 0.8, a), borderWidth: 1, borderRadius: 2, barPercentage: 1, categoryPercentage: 0.78 });
    const datasets = () => {
      const out = [];
      if (mode !== 'costs') KINDS.forEach(k => out.push({ label: `${k.name} Hours`, unit: 'h', data: labor.map(k.hours), stack: k.key, yAxisID: 'yHours', ...bar(k.color, 0.88) }));
      if (mode !== 'hours') {
        const sign = mode === 'both' ? -1 : 1;
        out.push({ label: 'Labor Budget', unit: '$', budget: true, data: labor.map(d => sign * d.budget), stack: 'budget', yAxisID: 'yCosts', ...bar('p4', 0.88) });
        KINDS.forEach(k => out.push({ label: `${k.name} Cost`, unit: '$', data: labor.map(d => (k.cost(d) == null ? null : sign * k.cost(d))), stack: k.key, yAxisID: 'yCosts', ...bar(k.color, 0.6) }));
      }
      return out;
    };
    const scales = () => {
      const x = { stacked: true, grid: { display: false }, border: { display: false }, ticks: dayTicks(labor) };
      const hours = { position: 'left', stacked: true, min: mode === 'both' ? -maxHours : 0, max: maxHours, display: mode !== 'costs',
        grid: { color: ctx => (ctx.tick.value === 0 ? 'rgba(245,247,255,.55)' : GRID) }, border: { display: false },
        ticks: { color: INK3, maxTicksLimit: 9, callback: v => (v > 0 ? `${v} h` : v === 0 ? '0' : '') } };
      const costs = { position: mode === 'both' ? 'right' : 'left', stacked: true, min: mode === 'both' ? -maxCost : 0, max: maxCost, display: mode !== 'hours',
        grid: mode === 'costs' ? { color: GRID } : { drawOnChartArea: false }, border: { display: false },
        ticks: { color: INK3, maxTicksLimit: 9, callback: v => (mode === 'both' ? (v < 0 ? moneyK(-v) : '') : moneyK(v)) } };
      return { x, yHours: hours, yCosts: costs };
    };
    // Budget percent under each budget bar's tip, as the app prints while editing.
    const budgetLabels = {
      id: 'budgetLabels',
      afterDatasetsDraw(chart) {
        const index = chart.data.datasets.findIndex(ds => ds.budget);
        if (index < 0 || chart.width < 520) return;
        const c = chart.ctx;
        c.save();
        c.font = `600 10px ${Chart.defaults.font.family}`; c.fillStyle = INK; c.textAlign = 'center';
        c.shadowColor = SUNKEN; c.shadowBlur = 4;
        chart.getDatasetMeta(index).data.forEach((el, i) => {
          const down = mode === 'both';
          c.textBaseline = down ? 'top' : 'bottom';
          c.fillText(`${Math.round(labor[i].budgetPct * 100)}%`, el.x, el.y + (down ? 4 : -4));
        });
        c.restore();
      },
    };
    const chart = new Chart(canvas, {
      type: 'bar',
      data: { labels: laborLabels, datasets: datasets() },
      options: {
        responsive: true, maintainAspectRatio: false, animation: LOAD, devicePixelRatio: DPR,
        interaction: { mode: 'index', intersect: false },
        scales: scales(),
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: false,
            external: externalTooltip(items => {
              const d = labor[items[0].dataIndex];
              const rows = items.filter(it => it.raw != null).map(it => ({
                label: it.dataset.label, color: it.dataset.color,
                value: it.dataset.unit === 'h' ? `${it.raw} h` : money(Math.abs(it.raw)),
              }));
              const budget = mode !== 'hours' ? tipTotal(`Budget: ${Math.round(d.budgetPct * 100)}% of projected revenue`) : '';
              return tipTitle(longLabel(d), d.i > 0 ? 'Projected' : d.i === 0 ? 'Today' : '') + tipRows(rows) + budget;
            }),
          },
        },
      },
      plugins: [bandPlugin('todayBand', () => laborToday, () => TODAY_FILL), budgetLabels],
    });
    watchLeave(chart);
    root.querySelectorAll('[data-budget-mode]').forEach(btn => btn.addEventListener('click', () => {
      mode = btn.dataset.budgetMode; setPressed(btn.parentElement, btn);
      chart.data.datasets = datasets(); chart.options.scales = scales(); chart.update();
    }));
  }

  /* ---------- Boot ---------- */
  const builders = {
    revenue: revenueChart, donut: root => donutChart(root, revenueDonut), pie: pieChart, weekly: weeklyChart,
    labor: laborOverview, budget: laborBudget, promo: promoChart, pipeline: root => donutChart(root, pipelineDonut),
    gauges: gaugeCharts,
  };
  document.querySelectorAll('[data-chart]').forEach(root => {
    const build = builders[root.dataset.chart];
    if (build) whenVisible(root, () => build(root));
  });
})();

/* Tirion Analytics — interactive product showcase.
   Recreates the Tirion Forecast app's Chart.js visuals (revenue projections
   with overlays, revenue breakdown doughnut, top attractions pie, labor
   overview and labor budget bars) using made-up sample data. Charts sit
   directly on the page: no card backgrounds, only the app's shadows.
   Each chart is mounted when it scrolls into view so its load animation shows. */
(() => {
  'use strict';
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
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const LOAD = reduceMotion ? false : { duration: 800, easing: 'easeOutQuart' };

  Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  Chart.defaults.font.size = 12;
  Chart.defaults.color = INK2;
  Chart.defaults.borderColor = GRID;
  Object.assign(Chart.defaults.plugins.tooltip, {
    backgroundColor: 'rgba(20, 20, 20, .94)', cornerRadius: 6, padding: 10, boxPadding: 4,
    titleColor: '#fff', bodyColor: '#e8ecf8', titleFont: { weight: '600' }, usePointStyle: true,
  });

  const money = v => '$' + Math.round(v).toLocaleString('en-US');
  const moneyK = v => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1)}k` : `$${Math.round(v)}`);
  const pct = v => `${(v * 100).toFixed(1)}%`;

  // Soft shadow behind the canvas tooltip, like the app's tooltip box-shadow.
  const tooltipShadow = {
    id: 'tooltipShadow',
    beforeTooltipDraw(chart) { const c = chart.ctx; c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = 12; c.shadowOffsetY = 3; },
    afterTooltipDraw(chart) { chart.ctx.restore(); },
  };
  Chart.register(tooltipShadow);

  /* ---------- Sample data (deterministic, nothing real) ---------- */
  function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const rand = rng(42);
  const jitter = amount => 1 + (rand() * 2 - 1) * amount;

  const WEEKDAY = [1.38, 0.62, 0.56, 0.66, 0.78, 1.18, 1.62]; // Sun..Sat
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

  const DEPTS = [
    { name: 'Attractions', color: 'p1', share: 0.41, subs: [['Go-Karts', 0.27], ['Laser Tag', 0.2], ['Bowling', 0.19], ['Mini Golf', 0.13], ['Trampoline Park', 0.12], ['Climbing Wall', 0.09]] },
    { name: 'Food & Beverage', color: 'p2', share: 0.24, subs: [['Pizza & Entrées', 0.38], ['Fountain Drinks', 0.24], ['Snacks', 0.2], ['Bar', 0.18]] },
    { name: 'Arcade', color: 'p3', share: 0.19, subs: [['Game Cards', 0.62], ['Redemption Prizes', 0.24], ['VR Experiences', 0.14]] },
    { name: 'Parties & Events', color: 'p4', share: 0.1, subs: [['Birthday Packages', 0.58], ['Group Events', 0.3], ['Party Add-Ons', 0.12]] },
    { name: 'Retail', color: 'p5', share: 0.06, subs: [['Merchandise', 0.55], ['Grip Socks', 0.45]] },
  ];

  // 28-day revenue window: two weeks of history, today, and two weeks ahead.
  const BASE = 15800;
  const days = [];
  for (let i = -13; i <= 14; i += 1) {
    const date = addDays(today, i);
    const projected = BASE * WEEKDAY[date.getDay()] * (1 + i * 0.0035) * jitter(0.04);
    const past = i < 0;
    const actual = past ? projected * jitter(0.11) : null;
    const lastYear = projected * 0.91 * jitter(0.1);
    // Department mix drifts a little day to day.
    const mix = DEPTS.map(d => d.share * jitter(0.12));
    const mixTotal = mix.reduce((a, b) => a + b, 0);
    const subMix = DEPTS.map(d => d.subs.map(([, s]) => s * jitter(0.18)));
    days.push({ date, i, projected, actual, lastYear, mix: mix.map(m => m / mixTotal), subMix, weekend: date.getDay() === 0 || date.getDay() === 6 });
  }
  const todayIndex = days.findIndex(d => d.i === 0);
  const dayValue = d => (d.actual ?? d.projected);
  const label = d => `${DAYS[d.date.getDay()]} ${d.date.getMonth() + 1}/${d.date.getDate()}`;

  // Shared "anchor day": clicking the revenue chart re-points the breakdown charts.
  const anchor = { index: todayIndex - 1, listeners: [] };
  const setAnchor = index => { anchor.index = index; anchor.listeners.forEach(fn => fn(index)); };

  /* ---------- Plugins ported from the app ---------- */
  // Shaded column bands (today, the anchor day) drawn behind the data.
  function bandPlugin(id, getIndex, fill, line, halfWidth) {
    return {
      id,
      beforeDatasetsDraw(chart) {
        const index = getIndex(chart);
        const x = chart.scales.x;
        if (index == null || index < 0 || !x) return;
        const { top, bottom } = chart.chartArea;
        const step = x.width / Math.max(1, chart.data.labels.length);
        const cx = x.getPixelForValue(index);
        const c = chart.ctx;
        c.save();
        c.fillStyle = fill;
        c.fillRect(cx - step * halfWidth, top, step * halfWidth * 2, bottom - top);
        if (line) { c.strokeStyle = line; c.lineWidth = 1.5; c.beginPath(); c.moveTo(cx, top); c.lineTo(cx, bottom); c.stroke(); }
        c.restore();
      },
    };
  }

  // Draws faded history lines on their own layer so overlapping lines don't stack opacity.
  const layerOpacity = {
    id: 'layerOpacity',
    beforeDatasetDraw(chart, args) { if (chart.data.datasets[args.index].layer) { chart.ctx.save(); chart.ctx.globalAlpha = 0.32; } },
    afterDatasetDraw(chart, args) { if (chart.data.datasets[args.index].layer) chart.ctx.restore(); },
  };

  /* ---------- Mounting helpers ---------- */
  function whenVisible(el, fn) {
    if (!('IntersectionObserver' in window) || reduceMotion) { fn(); return; }
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { io.disconnect(); fn(); }
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.15 });
    io.observe(el);
  }
  const setPressed = (group, button) => group.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === button)));

  /* ---------- 1. Revenue projections ---------- */
  function revenueChart(root) {
    const canvas = root.querySelector('canvas');
    const mini = root.hasAttribute('data-mini');
    const state = { bars: false, history: true, overlays: new Set() };

    const historySet = () => ({
      label: `${today.getFullYear() - 1} Revenue`, kind: 'history', layer: true, type: 'line',
      data: days.map(d => d.lastYear), borderColor: col('action'), backgroundColor: col('action'),
      borderWidth: 3, tension: 0.3, pointRadius: 0, pointHoverRadius: 3, order: 5, hidden: !state.history,
    });
    const projectedSet = () => (state.bars ? {
      label: 'Projected', kind: 'projected', type: 'bar', stack: 'rev',
      data: days.map(d => (d.actual == null ? d.projected : null)),
      backgroundColor: col('action', 0.45), hoverBackgroundColor: col('action', 0.75), borderRadius: 4, borderWidth: 0, order: 3,
    } : {
      label: 'Projected', kind: 'projected', type: 'line', data: days.map(d => d.projected),
      borderColor: col('action'), backgroundColor: col('action'), borderWidth: mini ? 3 : 4, tension: 0.3,
      pointRadius: mini ? 0 : 2, pointHoverRadius: 4, order: 2,
    });
    const actualSet = () => (state.bars ? {
      label: 'Actual', kind: 'actual', type: 'bar', stack: 'rev', data: days.map(d => d.actual),
      backgroundColor: col('revenue', 0.9), hoverBackgroundColor: col('revenue'), borderRadius: 4, borderWidth: 0, order: 3,
    } : {
      label: 'Actual', kind: 'actual', type: 'line', data: days.map(d => d.actual),
      borderColor: col('revenue'), backgroundColor: col('revenue'), borderWidth: mini ? 3 : 4, tension: 0.3,
      pointRadius: mini ? 0 : 2, pointHoverRadius: 4, order: 1,
    });
    const overlaySet = index => ({
      label: DEPTS[index].name, kind: 'overlay', type: 'line',
      data: days.map(d => dayValue(d) * d.mix[index]),
      borderColor: col(DEPTS[index].color), backgroundColor: col(DEPTS[index].color),
      borderWidth: 2.5, tension: 0.3, pointRadius: 0, pointHoverRadius: 3, order: 0,
    });
    const datasets = () => [historySet(), projectedSet(), actualSet(), ...[...state.overlays].sort().map(overlaySet)];

    const chart = new Chart(canvas, {
      type: 'line',
      data: { labels: days.map(label), datasets: datasets() },
      options: {
        responsive: true, maintainAspectRatio: false, animation: LOAD,
        devicePixelRatio: Math.max(window.devicePixelRatio || 1, 2),
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 6 } },
        scales: {
          x: {
            grid: { display: false }, border: { color: GRID },
            ticks: {
              display: !mini, maxRotation: 0, autoSkip: true, autoSkipPadding: 14,
              color: ctx => (days[ctx.index]?.weekend ? INK : INK3),
              callback: (v, i) => { const d = days[i]; return [DAYS[d.date.getDay()], `${d.date.getMonth() + 1}/${d.date.getDate()}`]; },
            },
          },
          y: {
            beginAtZero: !mini, display: !mini, grid: { color: GRID }, border: { display: false },
            ticks: { color: INK3, callback: v => moneyK(v), maxTicksLimit: 6 },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: !mini, filter: item => item.raw != null,
            callbacks: {
              title: items => label(days[items[0].dataIndex]) + (items[0].dataIndex === todayIndex ? ' (today)' : ''),
              label: item => ` ${item.dataset.label}: ${money(item.raw)}`,
            },
          },
        },
        onClick: (evt, els, ch) => {
          if (mini) return;
          const pts = ch.getElementsAtEventForMode(evt, 'index', { intersect: false }, false);
          if (pts.length) setAnchor(pts[0].index);
        },
        onHover: (evt, els) => { if (!mini) evt.native.target.style.cursor = els.length ? 'pointer' : 'default'; },
      },
      plugins: [
        bandPlugin('todayBand', () => todayIndex, col('secondary', 0.22), col('secondary', 0.7), 0.5),
        bandPlugin('anchorBand', () => (mini ? null : anchor.index), col('p2', 0.18), col('p2', 0.75), 0.25),
        layerOpacity,
      ],
    });

    const rebuild = () => { chart.data.datasets = datasets(); chart.update(); };
    root.querySelectorAll('[data-rev-mode]').forEach(btn => btn.addEventListener('click', () => {
      state.bars = btn.dataset.revMode === 'bars'; setPressed(btn.parentElement, btn); rebuild();
    }));
    root.querySelectorAll('[data-overlay]').forEach(btn => btn.addEventListener('click', () => {
      const index = Number(btn.dataset.overlay);
      state.overlays.has(index) ? state.overlays.delete(index) : state.overlays.add(index);
      btn.setAttribute('aria-pressed', String(state.overlays.has(index)));
      rebuild();
    }));
    const hist = root.querySelector('[data-history]');
    if (hist) hist.addEventListener('click', () => {
      state.history = !state.history; hist.setAttribute('aria-pressed', String(state.history)); rebuild();
    });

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

  // Percent labels inside wide slices (with the app's dark text shadow) and
  // callouts with leader lines for narrow ones.
  const sliceLabels = {
    id: 'sliceLabels',
    afterDatasetDraw(chart) {
      const meta = chart.getDatasetMeta(0);
      const data = chart.data.datasets[0].data;
      const total = data.reduce((a, b) => a + b, 0);
      if (!total) return;
      const c = chart.ctx;
      c.save();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      meta.data.forEach((arc, i) => {
        if (arc.hidden) return;
        const { x, y, startAngle, endAngle, innerRadius, outerRadius } = arc.getProps(['x', 'y', 'startAngle', 'endAngle', 'innerRadius', 'outerRadius'], true);
        const span = endAngle - startAngle;
        const mid = startAngle + span / 2;
        const text = `${Math.round(data[i] / total * 100)}%`;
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

  function donutChart(root) {
    const canvas = root.querySelector('canvas');
    const center = root.querySelector('[data-donut-center]');
    const legend = root.querySelector('[data-donut-legend]');
    const back = root.querySelector('[data-donut-back]');
    const when = root.querySelector('[data-donut-day]');
    let drill = null;
    let entries = breakdownEntries(drill);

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
        responsive: true, maintainAspectRatio: false, cutout: '62%', radius: '90%',
        animation: reduceMotion ? false : { animateRotate: true, duration: 800, easing: 'easeOutQuart' },
        devicePixelRatio: Math.max(window.devicePixelRatio || 1, 2),
        layout: { padding: 18 },
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: item => ` ${money(item.raw)} · ${pct(item.raw / entries.reduce((a, e) => a + e.value, 0))}` } },
        },
        onClick: (evt, els) => { if (drill == null && els.length) open(entries[els[0].index].index); },
        onHover: (evt, els) => { evt.native.target.style.cursor = drill == null && els.length ? 'pointer' : 'default'; },
      },
      plugins: [sliceLabels],
    });

    function render() {
      entries = breakdownEntries(drill);
      chart.data.labels = entries.map(e => e.name);
      chart.data.datasets[0] = dataset();
      chart.update();
      const total = entries.reduce((a, e) => a + e.value, 0);
      center.innerHTML = `<strong>${money(total)}</strong><span>${drill == null ? 'Total Revenue' : DEPTS[drill].name}</span>`;
      back.hidden = drill == null;
      if (when) when.textContent = label(days[anchor.index]);
      legend.innerHTML = '';
      entries.forEach(e => {
        const li = document.createElement('li');
        const btn = document.createElement(drill == null ? 'button' : 'span');
        if (drill == null) { btn.type = 'button'; btn.addEventListener('click', () => open(e.index)); btn.setAttribute('aria-label', `Show ${e.name} categories`); }
        btn.innerHTML = `<i style="background:${entryPaint(e, 1)}"></i><span>${e.name}</span><b>${pct(e.value / total)}</b>`;
        li.appendChild(btn);
        legend.appendChild(li);
      });
    }
    function open(index) { drill = index; render(); }
    back.addEventListener('click', () => { drill = null; render(); });
    anchor.listeners.push(render);
    render();
  }

  /* ---------- 3. Top attractions pie ---------- */
  function pieChart(root) {
    const canvas = root.querySelector('canvas');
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
        responsive: true, maintainAspectRatio: false,
        animation: reduceMotion ? false : { animateRotate: true, duration: 800, easing: 'easeOutQuart' },
        devicePixelRatio: Math.max(window.devicePixelRatio || 1, 2),
        layout: { padding: 8 },
        plugins: {
          legend: { position: 'bottom', labels: { color: INK2, boxWidth: 10, boxHeight: 10, useBorderRadius: true, borderRadius: 3, padding: 12, font: { size: 12 } } },
          tooltip: { callbacks: { label: item => ` ${money(item.raw)} · ${pct(item.raw / entries.reduce((a, e) => a + e.value, 0))}` } },
        },
      },
    });
    anchor.listeners.push(() => {
      entries = top();
      chart.data.labels = entries.map(e => e.name);
      chart.data.datasets[0] = dataset();
      chart.update();
    });
  }

  /* ---------- Labor sample data (one 14-day pay period) ---------- */
  const LABOR_TYPES = [
    { name: 'Attractions', color: 'p1', share: 0.38 },
    { name: 'Guest Services', color: 'p2', share: 0.22 },
    { name: 'Food & Beverage', color: 'p3', share: 0.26 },
    { name: 'Party Hosts', color: 'p4', share: 0.14 },
  ];
  const periodStart = -6;
  const labor = [];
  for (let i = periodStart; i < periodStart + 14; i += 1) {
    const date = addDays(today, i);
    const rev = BASE * WEEKDAY[date.getDay()] * (1 + i * 0.0035);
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
  const laborTicks = {
    maxRotation: 0, autoSkip: true, autoSkipPadding: 12,
    color: ctx => (labor[ctx.index]?.weekend ? INK : INK3),
    callback: (v, i) => { const d = labor[i]; return [DAYS[d.date.getDay()], `${d.date.getMonth() + 1}/${d.date.getDate()}`]; },
  };

  /* ---------- 4. Labor overview (stacked hours by labor type) ---------- */
  function laborOverview(root) {
    const canvas = root.querySelector('canvas');
    const mini = root.hasAttribute('data-mini');
    let split = true;
    const fade = (d, key, a) => (d.i > 0 ? col(key, 0.42) : col(key, a));
    const datasets = () => (split
      ? LABOR_TYPES.map((t, k) => ({
        label: t.name, data: labor.map(d => d.byType[k]), stack: 'h',
        backgroundColor: labor.map(d => fade(d, t.color, 0.92)), hoverBackgroundColor: labor.map(() => bevel(t.color, 0.85)),
        borderRadius: 4, borderSkipped: false, borderWidth: 0, barPercentage: 0.82, categoryPercentage: 0.86,
      }))
      : [{
        label: 'Projected hours', data: labor.map(d => d.projected), stack: 'h',
        backgroundColor: labor.map(d => fade(d, 'action', 0.92)), hoverBackgroundColor: col('action'),
        borderRadius: 4, borderWidth: 0, barPercentage: 0.82, categoryPercentage: 0.86,
      }]);
    const chart = new Chart(canvas, {
      type: 'bar',
      data: { labels: laborLabels, datasets: datasets() },
      options: {
        responsive: true, maintainAspectRatio: false, animation: LOAD,
        devicePixelRatio: Math.max(window.devicePixelRatio || 1, 2),
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { stacked: true, grid: { display: false }, border: { color: GRID }, ticks: { ...laborTicks, display: !mini } },
          y: { stacked: true, beginAtZero: true, display: !mini, grid: { color: GRID }, border: { display: false }, ticks: { color: INK3, callback: v => `${v} h`, maxTicksLimit: 6 } },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: !mini,
            callbacks: {
              title: items => label(labor[items[0].dataIndex]) + (labor[items[0].dataIndex].i > 0 ? ' · projected' : ''),
              label: item => ` ${item.dataset.label}: ${item.raw} h`,
              footer: items => (items.length > 1 ? `Total: ${items.reduce((a, it) => a + it.raw, 0)} h` : ''),
            },
          },
        },
      },
      plugins: [bandPlugin('todayBand', () => laborToday, col('secondary', 0.22), col('secondary', 0.7), 0.5)],
    });
    const legend = root.querySelector('[data-labor-legend]');
    const renderLegend = () => {
      if (!legend) return;
      legend.innerHTML = (split ? LABOR_TYPES.map(t => [t.name, col(t.color)]) : [['Projected hours', col('action')]])
        .map(([n, c]) => `<li><i style="background:${c}"></i>${n}</li>`).join('');
    };
    root.querySelectorAll('[data-labor-split]').forEach(btn => btn.addEventListener('click', () => {
      split = btn.dataset.laborSplit === 'type'; setPressed(btn.parentElement, btn);
      chart.data.datasets = datasets(); chart.update(); renderLegend();
    }));
    renderLegend();
  }

  /* ---------- 5. Labor budgets (hours mirrored over cost) ---------- */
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
    const bar = (key, a) => ({ backgroundColor: col(key, a), hoverBackgroundColor: col(key), borderColor: bevel(key, 0.8, a), borderWidth: 1, borderRadius: 2, barPercentage: 1, categoryPercentage: 0.78 });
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
      const x = { stacked: true, grid: { display: false }, border: { display: false }, ticks: laborTicks };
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
        responsive: true, maintainAspectRatio: false, animation: LOAD,
        devicePixelRatio: Math.max(window.devicePixelRatio || 1, 2),
        interaction: { mode: 'index', intersect: false },
        scales: scales(),
        plugins: {
          legend: { display: false },
          tooltip: {
            filter: item => item.raw != null,
            callbacks: {
              title: items => label(labor[items[0].dataIndex]),
              label: item => ` ${item.dataset.label}: ${item.dataset.unit === 'h' ? `${item.raw} h` : money(Math.abs(item.raw))}`,
            },
          },
        },
      },
      plugins: [bandPlugin('todayBand', () => laborToday, col('secondary', 0.22), col('secondary', 0.7), 0.5), budgetLabels],
    });
    root.querySelectorAll('[data-budget-mode]').forEach(btn => btn.addEventListener('click', () => {
      mode = btn.dataset.budgetMode; setPressed(btn.parentElement, btn);
      chart.data.datasets = datasets(); chart.options.scales = scales(); chart.update();
    }));
  }

  /* ---------- Boot ---------- */
  const builders = { revenue: revenueChart, donut: donutChart, pie: pieChart, labor: laborOverview, budget: laborBudget };
  document.querySelectorAll('[data-chart]').forEach(root => {
    const build = builders[root.dataset.chart];
    if (build) whenVisible(root, () => build(root));
  });
})();

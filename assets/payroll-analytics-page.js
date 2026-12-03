// «Sueldos y asistencia, mes a mes» para el intendente y los funcionarios: sólo totales, nunca datos de una persona.
// Se muestra a quien tiene sesión y permiso de lectura de liquidaciones o novedades; para el resto no aparece.
import { loadCharts } from './mc-chart-loader.js';
import { monthlySeries, headline, byAgreement, clockStatus, money, monthLabel, agreementName, KINDS, monthsInProgress, extras } from './payroll-analytics-model.js';

const API = '/api/internal-payroll-analytics';
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
// ECharts de la plataforma (assets/mc-charts.js): se descarga sólo cuando hay algo para dibujar.
const loadECharts = () => loadCharts().then(m => m.echarts);
const css = getComputedStyle(document.documentElement);

export async function mountPayrollAnalytics(host) {
  host.className = 'pa'; host.hidden = true;
  let data;
  try {
    const r = await fetch(API, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!r.ok) return null; // sin sesión o sin permiso: la sección no se muestra
    data = (await r.json()).data;
  } catch { return null; }
  // Una respuesta sin las tres series (lectura incompleta o API anterior) no muestra la sección, igual que sin permiso.
  if (!Array.isArray(data?.payroll) || !Array.isArray(data?.clocks) || !Array.isArray(data?.attendance)) return null;
  const series = monthlySeries(data.payroll, 'M').slice(-18), h = headline(series);
  if (!h) return null;
  host.hidden = false;
  host.innerHTML = `<header class="pa-head"><div><h2>Sueldos y asistencia, mes a mes</h2><p>Totales del municipio. Ningún dato de una persona. Los meses cerrados en MuniControl reemplazan a los de GRH.</p></div></header>
   <div class="pa-kpis" data-pa-kpis></div>
   <div class="pa-grid"><article class="pa-card pa-wide"><header class="pa-card-head"><div><h3>Neto pagado por mes</h3><p class="pa-sub">Liquidación mensual de todo el municipio. Pasá el mouse por un mes para ver cada convenio.</p></div><p class="pa-trend-note" data-pa-trend-note></p></header><div class="pa-chart pa-chart-tall" data-pa-chart="trend"></div></article>
   <article class="pa-card"><h3 data-pa-agr-title></h3><p class="pa-sub">Neto de cada convenio y su parte del total</p><div class="pa-chart" data-pa-chart="agr"></div></article>
   <article class="pa-card"><h3>Aguinaldo, vacaciones y otras</h3><p class="pa-sub">Lo que se pagó aparte de la mensual, último año</p><ul class="pa-extras" data-pa-extras></ul></article>
   <article class="pa-card pa-wide"><h3>Relojes: marcas por mes</h3><p class="pa-sub">Cada fila es un reloj. Más oscuro, más marcas; vacío, el reloj no envió nada ese mes.</p><div class="pa-chart" data-pa-chart="marks"></div></article>
   <article class="pa-card pa-wide"><h3>Estado de los relojes hoy</h3><p class="pa-sub">Según la última marca recibida</p><ul class="pa-clocks" data-pa-clocks></ul></article></div>`;
  const $ = k => host.querySelector('[data-pa-' + k + ']');
  const pct = v => v === null ? '' : (v > 0 ? '+' : '') + (v * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' % contra el mes anterior';
  $('kpis').replaceChildren(...[
    ['Neto de ' + monthLabel(h.period, true), money(h.net, true), pct(h.netChange)],
    ['Costo total del mes', money(h.cost, true), 'Bruto más contribuciones patronales'],
    ['Personas liquidadas', h.people.toLocaleString('es-AR'), h.peopleChange === null ? '' : (h.peopleChange >= 0 ? '+' : '') + h.peopleChange + ' contra el mes anterior'],
    ['Neto promedio por persona', money(h.netPerPerson ?? 0), 'Origen: ' + h.origin],
  ].map(([k, v, s]) => { const c = el('div', 'pa-kpi'); c.append(el('span', 'pa-kpi-k', k), el('strong', '', v), el('small', '', s)); return c; }));
  $('agr-title').textContent = 'Convenios en ' + monthLabel(h.period, true);
  const inProgress = monthsInProgress(data.payroll);
  for (const m of inProgress) {
    const note = el('p', 'pa-progress');
    note.append(el('b', '', (t => t[0].toUpperCase() + t.slice(1))(monthLabel(m.period, true)) + ' en curso'), el('span', '', m.people.toLocaleString('es-AR') + ' personas cerradas en ' + m.done.length + ' de ' + (m.done.length + m.missing.length) + ' convenios'));
    if (m.missing.length) note.title = 'Faltan: ' + m.missing.join(', ');
    const bar = el('span', 'pa-progress-bar'); bar.style.setProperty('--pa-done', String(m.done.length / Math.max(1, m.done.length + m.missing.length)));
    note.append(bar, el('small', '', m.missing.length ? 'Faltan ' + m.missing.join(', ') : 'Todos los convenios cerrados'));
    host.querySelector('.pa-head').after(note);
  }
  const clocks = clockStatus(data.clocks);
  $('clocks').replaceChildren(...clocks.map(c => { const li = el('li', 'pa-clock pa-' + c.state); li.append(el('b', '', c.site), el('span', '', c.state === 'sin-datos' ? 'Sin marcas' : c.state === 'al-dia' ? 'Al día' : 'Última marca hace ' + Math.round(c.days) + ' días')); return li; }));

  const echarts = await loadECharts().catch(() => null);
  if (!echarts) { for (const c of host.querySelectorAll('.pa-chart')) c.textContent = 'No se pudieron cargar los gráficos.'; return null; }
  const ink = css.getPropertyValue('--ink').trim() || '#18252d', muted = '#5d6f78', line = '#e3e9e7', accent = '#0f766e', soft = '#9fd3c7';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const base = { textStyle: { fontFamily: 'Inter, system-ui, sans-serif', color: ink }, animation: !reduced, animationDuration: 600, animationEasing: 'cubicOut',
    tooltip: { backgroundColor: '#fff', borderColor: line, padding: [10, 12], textStyle: { color: ink, fontSize: 12 }, extraCssText: 'border-radius:12px;box-shadow:0 12px 32px rgba(18,50,71,.16);' } };
  const charts = [];
  const chart = (k, option) => { const c = echarts.init(host.querySelector('[data-pa-chart="' + k + '"]')); c.setOption({ ...base, ...option, tooltip: { ...base.tooltip, ...option.tooltip } }); charts.push(c); return c; };
  const axisMoney = { type: 'value', splitNumber: 4, axisLabel: { color: muted, hideOverlap: true, formatter: v => money(v, true) }, splitLine: { lineStyle: { color: line, type: [4, 4] } } };

  // 1 · Un total por mes, una sola tinta. El último mes completo resalta; el mes en curso va punteado y no cuenta como caída.
  const shown = series.slice(-13), lastIx = shown.findIndex(x => x.period === h.period);
  const yearAgo = series.find(x => x.period === String(+h.period.slice(0, 4) - 1) + h.period.slice(4));
  $('trend-note').textContent = yearAgo ? money(h.net, true) + ' en ' + monthLabel(h.period, true) + ', ' + ((h.net / yearAgo.net - 1) * 100 > 0 ? '+' : '') + ((h.net / yearAgo.net - 1) * 100).toLocaleString('es-AR', { maximumFractionDigits: 0 }) + ' % contra un año antes' : '';
  const isProgress = p => inProgress.some(m => m.period === p);
  chart('trend', { grid: { left: 8, right: 8, top: 28, bottom: 4, containLabel: true },
    xAxis: { type: 'category', data: shown.map(x => monthLabel(x.period)), axisTick: { show: false }, axisLine: { lineStyle: { color: line } }, axisLabel: { color: muted } },
    yAxis: axisMoney,
    tooltip: { trigger: 'item', formatter: p => { const m = shown[p.dataIndex], prev = shown[p.dataIndex - 1];
      const parts = Object.entries(m.agreements).sort((a, b) => b[1] - a[1]).map(([a, v]) => '<tr><td>' + agreementName(a) + '</td><td style="text-align:right;padding-left:16px">' + money(v, true) + '</td></tr>').join('');
      const delta = prev && !isProgress(m.period) ? '<div style="color:' + muted + '">' + ((m.net / prev.net - 1) * 100 > 0 ? '+' : '') + ((m.net / prev.net - 1) * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' % contra ' + monthLabel(prev.period, true) + '</div>' : '';
      return '<b style="font-size:13px">' + monthLabel(m.period, true) + (isProgress(m.period) ? ' (en curso)' : '') + '</b><div style="font-size:18px;font-weight:700;margin:2px 0">' + money(m.net, true) + '</div>' + delta
        + '<div style="color:' + muted + ';margin-top:4px">' + m.people.toLocaleString('es-AR') + ' personas</div><table style="margin-top:6px;font-size:12px">' + parts + '</table>'; } },
    series: [{ type: 'bar', barMaxWidth: 44, barCategoryGap: '28%',
      data: shown.map((x, i) => ({ value: x.net, itemStyle: isProgress(x.period)
        ? { color: '#fff', borderColor: accent, borderWidth: 2, borderType: [5, 4], borderRadius: [6, 6, 0, 0], decal: { symbol: 'rect', dashArrayX: [1, 0], dashArrayY: [2, 5], rotation: -Math.PI / 4, color: 'rgba(15,118,110,.25)' } }
        : { color: i === lastIx ? accent : soft, borderRadius: [6, 6, 0, 0] },
        label: { show: i === lastIx || isProgress(x.period) || i === 0, position: 'top', color: ink, fontWeight: i === lastIx ? 700 : 500, fontSize: 12,
          formatter: () => isProgress(x.period) ? 'en curso' : money(x.net, true) } })),
      emphasis: { itemStyle: { color: accent } } }] });

  // 2 · Convenios: barras ordenadas, una sola tinta, con monto y parte del total.
  const agr = byAgreement(data.payroll, h.period), totalAgr = agr.reduce((t, a) => t + a.net, 0), agrRev = [...agr].reverse();
  chart('agr', { grid: { left: 8, right: 118, top: 4, bottom: 4, containLabel: true },
    xAxis: { type: 'value', show: false }, yAxis: { type: 'category', data: agrRev.map(a => a.name), axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: ink, fontSize: 12 } },
    tooltip: { trigger: 'item', formatter: p => { const a = agrRev[p.dataIndex]; return '<b>' + a.name + '</b><br>' + money(a.net) + '<br><span style="color:' + muted + '">' + a.people.toLocaleString('es-AR') + ' personas · promedio ' + money(a.net / Math.max(1, a.people)) + '</span>'; } },
    series: [{ type: 'bar', barMaxWidth: 18, data: agrRev.map(a => a.net), itemStyle: { color: accent, borderRadius: [0, 6, 6, 0] }, showBackground: true, backgroundStyle: { color: '#f1f5f4', borderRadius: [0, 6, 6, 0] },
      label: { show: true, position: 'right', color: ink, fontSize: 12, formatter: p => money(p.value, true) + '  ' + Math.round(p.value / totalAgr * 100) + ' %' } }] });
  host.querySelector('[data-pa-chart="agr"]').style.height = Math.max(220, agr.length * 34 + 16) + 'px'; charts.at(-1).resize();

  // 3 · Lo que se pagó aparte de la mensual: una lista, no un gráfico apilado.
  const ex = extras(data.payroll), exMax = Math.max(1, ...ex.map(x => x.net));
  $('extras').replaceChildren(...(ex.length ? ex.slice(0, 8).map(x => { const li = el('li', 'pa-extra');
    const bar = el('span', 'pa-extra-bar'); bar.style.setProperty('--w', String(x.net / exMax));
    li.append(el('span', 'pa-extra-when', (t => t[0].toUpperCase() + t.slice(1))(monthLabel(x.period, true))), el('b', '', x.name), el('strong', '', money(x.net, true)), bar, el('small', '', x.people.toLocaleString('es-AR') + ' personas'));
    return li; }) : [el('li', 'pa-empty', 'No hubo liquidaciones aparte de la mensual en el último año.')]));

  // 4 · Relojes × mes: mapa de calor de una sola tinta; un hueco es un mes sin envíos.
  const aMonths = [...new Set(data.attendance.map(a => a.period))].sort(), sites = [...new Set(data.attendance.map(a => a.site))].sort((a, b) => a.localeCompare(b, 'es'));
  const cells = [], maxMarks = Math.max(1, ...data.attendance.map(a => a.marks));
  for (const a of data.attendance) if (a.marks > 0) cells.push([aMonths.indexOf(a.period), sites.indexOf(a.site), a.marks, a.people]);
  host.querySelector('[data-pa-chart="marks"]').style.height = Math.max(180, sites.length * 34 + 70) + 'px';
  chart('marks', { grid: { left: 8, right: 8, top: 4, bottom: 44, containLabel: true },
    xAxis: { type: 'category', data: aMonths.map(m => monthLabel(m)), axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: muted }, splitArea: { show: false } },
    yAxis: { type: 'category', data: sites, axisTick: { show: false }, axisLine: { show: false }, axisLabel: { color: ink, fontSize: 12 } },
    visualMap: { dimension: 2, min: 0, max: maxMarks, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 140, itemWidth: 10, text: ['más marcas', 'menos'], textStyle: { color: muted, fontSize: 11 }, inRange: { color: ['#e3f2ee', '#8fd0bf', '#0f766e', '#123247'] } },
    tooltip: { trigger: 'item', formatter: p => '<b>' + sites[p.value[1]] + '</b><br>' + monthLabel(aMonths[p.value[0]], true) + '<br>' + Number(p.value[2]).toLocaleString('es-AR') + ' marcas · ' + Number(p.value[3]).toLocaleString('es-AR') + ' personas' },
    series: [{ type: 'heatmap', data: cells, itemStyle: { borderColor: '#fff', borderWidth: 3, borderRadius: 4 }, emphasis: { itemStyle: { borderColor: ink, borderWidth: 1 } } }] });
  const ro = new ResizeObserver(() => charts.forEach(c => c.resize())); ro.observe(host);
  return { charts };
}

if (typeof document !== 'undefined' && !globalThis.__paNoAutoMount) {
  // Con sesión, los números en vivo van primero: arriba del tablero público con corte fijo (#loading/#dashboard).
  const start = () => { const before = document.getElementById('loading'), anchor = before ? null : (document.querySelector('.executive-focus') ?? document.querySelector('.page-heading') ?? document.querySelector('main'));
    if ((!before && !anchor) || document.getElementById('payrollAnalytics')) return; const host = document.createElement('section'); host.id = 'payrollAnalytics'; host.hidden = true;
    if (before) before.before(host); else if (anchor.tagName === 'MAIN') anchor.prepend(host); else anchor.after(host); mountPayrollAnalytics(host); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}

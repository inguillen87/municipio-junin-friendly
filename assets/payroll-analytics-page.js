// «Sueldos y asistencia, mes a mes» para el intendente y los funcionarios: sólo totales, nunca datos de una persona.
// Se muestra a quien tiene sesión y permiso de lectura de liquidaciones o novedades; para el resto no aparece.
import { loadCharts } from './mc-chart-loader.js';
import { monthlySeries, headline, byAgreement, clockStatus, money, monthLabel, agreementName, KINDS, monthsInProgress } from './payroll-analytics-model.js';

const API = '/api/internal-payroll-analytics';
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
// ECharts de la plataforma (assets/mc-charts.js): se descarga sólo cuando hay algo para dibujar.
const loadECharts = () => loadCharts().then(m => m.echarts);
const PALETTE = ['#0f6b5b', '#2f8f83', '#5aa9c9', '#e4a23a', '#c7533b', '#7a6fb3', '#8aa05a', '#b07aa1', '#5f7480', '#d0b06a'];
const css = getComputedStyle(document.documentElement);

export async function mountPayrollAnalytics(host) {
  host.className = 'pa'; host.hidden = true;
  let data;
  try {
    const r = await fetch(API, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!r.ok) return null; // sin sesión o sin permiso: la sección no se muestra
    data = (await r.json()).data;
  } catch { return null; }
  const series = monthlySeries(data.payroll, 'M').slice(-18), h = headline(series);
  if (!h) return null;
  host.hidden = false;
  host.innerHTML = `<header class="pa-head"><div><h2>Sueldos y asistencia, mes a mes</h2><p>Totales del municipio. Ningún dato de una persona. Los meses cerrados en MuniControl reemplazan a los de GRH.</p></div></header>
   <div class="pa-kpis" data-pa-kpis></div>
   <div class="pa-grid"><article class="pa-card pa-wide"><h3>Neto pagado por mes</h3><p class="pa-sub">Liquidación mensual, por convenio</p><div class="pa-chart" data-pa-chart="trend"></div></article>
   <article class="pa-card"><h3 data-pa-agr-title></h3><p class="pa-sub">Neto del mes por convenio</p><div class="pa-chart" data-pa-chart="agr"></div></article>
   <article class="pa-card"><h3>Aguinaldo, vacaciones y otras</h3><p class="pa-sub">Neto por tipo de liquidación</p><div class="pa-chart" data-pa-chart="kinds"></div></article>
   <article class="pa-card"><h3>Marcas de los relojes</h3><p class="pa-sub">Por mes y por lugar</p><div class="pa-chart" data-pa-chart="marks"></div></article>
   <article class="pa-card"><h3>Estado de los relojes</h3><p class="pa-sub">Según la última marca recibida</p><ul class="pa-clocks" data-pa-clocks></ul></article></div>`;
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
  const ink = css.getPropertyValue('--ink').trim() || '#14211e', grid = { left: 8, right: 16, top: 28, bottom: 8, containLabel: true };
  const base = { color: PALETTE, textStyle: { fontFamily: 'Inter, system-ui, sans-serif', color: ink }, animationDuration: 700, tooltip: { trigger: 'axis', valueFormatter: v => money(v) } };
  const charts = [];
  const chart = (k, option) => { const c = echarts.init($('chart="' + k + '"') ?? host.querySelector('[data-pa-chart="' + k + '"]')); c.setOption({ ...base, ...option }); charts.push(c); return c; };
  const trend = series.filter(x => !inProgress.some(m => m.period === x.period));
  const top = byAgreement(data.payroll, h.period).slice(0, 6).map(a => a.agreement);
  chart('trend', { grid, legend: { top: 0, type: 'scroll' }, xAxis: { type: 'category', data: trend.map(s => monthLabel(s.period)) }, yAxis: { type: 'value', splitNumber: 4, axisLabel: { hideOverlap: true, formatter: v => money(v, true) } },
    series: [...top.map(a => ({ name: agreementName(a), type: 'line', stack: 'neto', areaStyle: { opacity: .85 }, symbol: 'none', smooth: true, data: trend.map(s => s.agreements[a] ?? 0) })),
      { name: 'Otros', type: 'line', stack: 'neto', areaStyle: { opacity: .85 }, symbol: 'none', smooth: true, data: trend.map(s => Object.entries(s.agreements).filter(([a]) => !top.includes(a)).reduce((t, [, v]) => t + v, 0)) }] });
  const agr = byAgreement(data.payroll, h.period).reverse();
  chart('agr', { grid: { ...grid, right: 76 }, tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => money(v) }, xAxis: { type: 'value', splitNumber: 3, axisLabel: { hideOverlap: true, formatter: v => money(v, true) } }, yAxis: { type: 'category', data: agr.map(a => a.name) },
    series: [{ type: 'bar', data: agr.map(a => a.net), itemStyle: { color: '#0f6b5b', borderRadius: [0, 6, 6, 0] }, label: { show: true, position: 'right', formatter: p => money(p.value, true) } }] });
  const months = [...new Set(data.payroll.map(r => r.period))].sort().slice(-12), kinds = ['M', 'S', 'V', 'O'];
  chart('kinds', { grid, legend: { top: 0 }, xAxis: { type: 'category', data: months.map(m => monthLabel(m)) }, yAxis: { type: 'value', splitNumber: 4, axisLabel: { hideOverlap: true, formatter: v => money(v, true) } },
    series: kinds.map(k => ({ name: KINDS[k], type: 'bar', stack: 'tipo', data: months.map(m => data.payroll.filter(r => r.period === m && (k === 'O' ? !['M', 'S', 'V'].includes(r.kind) : r.kind === k)).reduce((t, r) => t + Number(r.net), 0)) })) });
  const aMonths = [...new Set(data.attendance.map(a => a.period))].sort(), sites = [...new Set(data.attendance.map(a => a.site))];
  chart('marks', { grid, legend: { top: 0, type: 'scroll' }, tooltip: { trigger: 'axis', valueFormatter: v => Number(v).toLocaleString('es-AR') + ' marcas' }, xAxis: { type: 'category', data: aMonths.map(m => monthLabel(m)) }, yAxis: { type: 'value', axisLabel: { formatter: v => Number(v).toLocaleString('es-AR') } },
    series: sites.map(s => ({ name: s, type: 'bar', stack: 'marcas', data: aMonths.map(m => data.attendance.find(a => a.period === m && a.site === s)?.marks ?? 0) })) });
  const ro = new ResizeObserver(() => charts.forEach(c => c.resize())); ro.observe(host);
  return { charts };
}

if (typeof document !== 'undefined' && !globalThis.__paNoAutoMount) {
  const start = () => { const anchor = document.querySelector('.executive-focus') ?? document.querySelector('.page-heading') ?? document.querySelector('main');
    if (!anchor || document.getElementById('payrollAnalytics')) return; const host = document.createElement('section'); host.id = 'payrollAnalytics'; host.hidden = true;
    if (anchor.tagName === 'MAIN') anchor.prepend(host); else anchor.after(host); mountPayrollAnalytics(host); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}

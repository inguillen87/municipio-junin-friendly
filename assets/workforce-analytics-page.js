// «Personal y asistencia hoy»: plantel, altas y bajas, y relojes, calculados en vivo en cada visita (275).
// Sólo totales; los grupos chicos ya vienen juntos en «Otros». Aparece para quien tiene sesión y permiso de consulta.
import { loadCharts } from './mc-chart-loader.js';
import { agreementName, monthLabel } from './payroll-analytics-model.js';

const API = '/api/internal-workforce-analytics';
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const nf = v => Number(v).toLocaleString('es-AR');
const DAYS = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const dayLabel = d => new Date(d + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'short' });

/** Lo que cuenta la tarjeta de relojes: el último día hábil con marcas y su promedio contra las 4 semanas anteriores. */
export function lastWorkday(daily) {
  const workdays = daily.filter(d => { const w = new Date(d.day + 'T12:00:00').getDay(); return w >= 1 && w <= 5; });
  const last = workdays.at(-1); if (!last) return null;
  const prev = workdays.slice(-21, -1), avg = prev.length ? prev.reduce((t, d) => t + d.people, 0) / prev.length : null;
  return { ...last, average: avg };
}
/** Altas y bajas de los últimos 12 meses. */
export function yearMovements(movements) {
  const last = movements.slice(-12), hires = last.reduce((t, m) => t + m.hires, 0), exits = last.reduce((t, m) => t + m.exits, 0);
  return { hires, exits, balance: hires - exits };
}

export async function mountWorkforceAnalytics(host) {
  host.className = 'pa wa'; host.hidden = true;
  let data;
  try {
    const r = await fetch(API, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!r.ok) return null;
    data = (await r.json()).data;
  } catch { return null; }
  if (!data?.active) return null;
  host.hidden = false;
  const at = new Date(data.generatedAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
  host.innerHTML = `<header class="pa-head"><div><h2>Personal y asistencia hoy</h2><p>Calculado en vivo a las ${at}, con los contratos vigentes y las marcas de los relojes. Sólo totales.</p></div></header>
   <div class="pa-kpis" data-wa-kpis></div>
   <div class="pa-grid">
    <article class="pa-card pa-wide"><header class="pa-card-head"><div><h3>Personas que ficharon cada día</h3><p class="pa-sub">Últimos 4 meses. Los fines de semana van más claros. Pasá el mouse para ver el día.</p></div><p class="pa-trend-note" data-wa-daily-note></p></header><div class="pa-chart" data-wa-chart="daily"></div></article>
    <article class="pa-card"><h3>Plantel por convenio</h3><p class="pa-sub">Activos y, en oscuro, cuántos ficharon en los últimos 30 días</p><div class="pa-chart" data-wa-chart="agr"></div></article>
    <article class="pa-card"><h3>¿A qué hora empieza la jornada?</h3><p class="pa-sub">Hora de la primera marca de cada persona, últimos 60 días</p><div class="pa-chart" data-wa-chart="entry"></div></article>
    <article class="pa-card pa-wide"><h3>Altas y bajas por mes</h3><p class="pa-sub">Últimos 24 meses: arriba las altas, abajo las bajas</p><div class="pa-chart" data-wa-chart="moves"></div></article>
    <article class="pa-card"><h3>Edad</h3><p class="pa-sub">Personal activo por tramo de edad</p><div class="pa-chart pa-chart-short" data-wa-chart="age"></div></article>
    <article class="pa-card"><h3>Antigüedad</h3><p class="pa-sub">Años desde el alta del contrato vigente</p><div class="pa-chart pa-chart-short" data-wa-chart="sen"></div></article>
    <article class="pa-card pa-wide"><h3>Cuándo se ficha en la semana</h3><p class="pa-sub">Marcas por día y hora, últimos 90 días. Más oscuro, más marcas.</p><div class="pa-chart" data-wa-chart="week"></div></article>
    <article class="pa-card"><h3>Sectores</h3><p class="pa-sub">Personal activo por sector</p><ul class="wa-list" data-wa-sectors></ul></article>
    <article class="pa-card"><h3>Dependencias con más personal</h3><p class="pa-sub">Las 10 primeras</p><ul class="wa-list" data-wa-orgs></ul></article>
   </div>`;
  const $ = k => host.querySelector('[data-wa-' + k + ']');

  // Indicadores
  const women = data.bySex.find(s => s.label === 'Mujeres')?.value, mv = yearMovements(data.movements), lw = lastWorkday(data.daily);
  const kpi = (label, value, foot) => { const a = el('div', 'pa-kpi'); a.append(el('span', 'pa-kpi-k', label), el('strong', '', value), el('small', '', foot)); return a; };
  $('kpis').append(
    kpi('Personal activo', nf(data.active), women ? Math.round(women / data.active * 100) + ' % mujeres' : 'contratos vigentes hoy'),
    kpi('Altas en 12 meses', nf(mv.hires), nf(mv.exits) + ' bajas · saldo ' + (mv.balance > 0 ? '+' : '') + nf(mv.balance)),
    kpi('Ficharon el último día hábil', lw ? nf(lw.people) : '—', lw ? dayLabel(lw.day) + (lw.average ? ' · promedio ' + nf(Math.round(lw.average)) : '') : 'sin marcas recientes'),
    kpi('Usan reloj', nf(data.clockCoverage.reduce((t, g) => t + (g.value ?? 0), 0)), 'personas con marcas en 30 días'));

  // Listas de sectores y dependencias
  const list = (host, groups, n) => { const max = Math.max(1, ...groups.map(g => g.value ?? 0));
    host.replaceChildren(...groups.slice(0, n).map(g => { const li = el('li', 'pa-extra'), bar = el('span', 'pa-extra-bar'); bar.style.setProperty('--w', String((g.value ?? 0) / max));
      li.append(el('b', '', g.label), el('strong', '', g.value === null ? 'menos de 10' : nf(g.value)), bar); return li; })); };
  list($('sectors'), data.bySector, 12); list($('orgs'), data.byOrganization.filter(g => g.label !== 'Otros'), 10);

  const { echarts } = await loadCharts();
  const ink = '#18252d', muted = '#5d6f78', line = '#e3e9e7', accent = '#0f766e', soft = '#9fd3c7';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const base = { textStyle: { fontFamily: 'Inter, system-ui, sans-serif', color: ink }, animation: !reduced, animationDuration: 600,
    tooltip: { backgroundColor: '#fff', borderColor: line, padding: [10, 12], textStyle: { color: ink, fontSize: 12 }, extraCssText: 'border-radius:12px;box-shadow:0 12px 32px rgba(18,50,71,.16);' } };
  const charts = [];
  const chart = (k, option) => { const c = echarts.init(host.querySelector('[data-wa-chart="' + k + '"]')); c.setOption({ ...base, ...option, tooltip: { ...base.tooltip, ...option.tooltip } }); charts.push(c); return c; };
  const axisCount = { type: 'value', splitNumber: 4, axisLabel: { color: muted, hideOverlap: true }, splitLine: { lineStyle: { color: line, type: [4, 4] } } };
  const catAxis = (data, extra = {}) => ({ type: 'category', data, axisTick: { show: false }, axisLine: { lineStyle: { color: line } }, axisLabel: { color: muted, hideOverlap: true }, ...extra });

  // Personas por día
  const days = data.daily, weekend = d => [0, 6].includes(new Date(d + 'T12:00:00').getDay());
  if (lw) $('daily-note').textContent = nf(lw.people) + ' personas el ' + dayLabel(lw.day);
  chart('daily', { grid: { left: 8, right: 8, top: 16, bottom: 4, containLabel: true }, xAxis: catAxis(days.map(d => dayLabel(d.day))), yAxis: axisCount,
    tooltip: { trigger: 'item', formatter: p => { const d = days[p.dataIndex]; return '<b>' + new Date(d.day + 'T12:00:00').toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }) + '</b><br>' + nf(d.people) + ' personas · ' + nf(d.marks) + ' marcas · ' + d.sites + (d.sites === 1 ? ' reloj' : ' relojes'); } },
    series: [{ type: 'bar', barCategoryGap: '20%', data: days.map((d, i) => ({ value: d.people, itemStyle: { color: weekend(d.day) ? '#d6ebe5' : i === days.length - 1 ? accent : soft, borderRadius: [3, 3, 0, 0] } })) }] });

  // Convenios: activos y cobertura de relojes
  const cov = new Map(data.clockCoverage.map(g => [g.label, g.value])), agr = data.byAgreement.filter(g => g.value !== null).reverse();
  const name = code => code === 'Otros' ? 'Otros' : agreementName(code);
  host.querySelector('[data-wa-chart="agr"]').style.height = Math.max(220, agr.length * 32 + 20) + 'px';
  chart('agr', { grid: { left: 8, right: 64, top: 4, bottom: 4, containLabel: true }, xAxis: { type: 'value', show: false },
    yAxis: catAxis(agr.map(g => name(g.label)), { axisLine: { show: false }, axisLabel: { color: ink, fontSize: 12 } }),
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: ps => { const g = agr[ps[0].dataIndex], c = cov.get(g.label); return '<b>' + name(g.label) + '</b><br>' + nf(g.value) + ' activos<br>' + (c == null ? 'menos de 10 ficharon' : nf(c) + ' ficharon en 30 días (' + Math.round(c / g.value * 100) + ' %)'); } },
    series: [
      { type: 'bar', barMaxWidth: 16, barGap: '-100%', data: agr.map(g => g.value), itemStyle: { color: '#dcefea', borderRadius: [0, 6, 6, 0] }, label: { show: true, position: 'right', color: ink, fontSize: 12, formatter: p => nf(p.value) }, z: 1 },
      { type: 'bar', barMaxWidth: 16, data: agr.map(g => cov.get(g.label) ?? 0), itemStyle: { color: accent, borderRadius: [0, 6, 6, 0] }, z: 2 }] });

  // Hora de entrada
  const hours = Array.from({ length: 24 }, (_, h) => data.entryHours.find(x => x.hour === h)?.people ?? 0);
  const firstH = Math.max(0, hours.findIndex(v => v > 0) - 1), lastH = Math.min(23, 23 - [...hours].reverse().findIndex(v => v > 0) + 1), hs = hours.slice(firstH, lastH + 1);
  const peak = hs.indexOf(Math.max(...hs));
  chart('entry', { grid: { left: 8, right: 8, top: 24, bottom: 4, containLabel: true }, xAxis: catAxis(hs.map((_, i) => String(firstH + i).padStart(2, '0') + ' h')), yAxis: { ...axisCount, show: false },
    tooltip: { trigger: 'item', formatter: p => '<b>Entre las ' + (firstH + p.dataIndex) + ' y las ' + (firstH + p.dataIndex + 1) + '</b><br>' + nf(p.value) + ' jornadas empezaron en esa hora' },
    series: [{ type: 'bar', barCategoryGap: '18%', data: hs.map((v, i) => ({ value: v, itemStyle: { color: i === peak ? accent : soft, borderRadius: [5, 5, 0, 0] } })),
      label: { show: true, position: 'top', color: muted, fontSize: 11, formatter: p => p.dataIndex === peak ? 'más frecuente' : '' } }] });

  // Altas y bajas
  const mvs = data.movements;
  chart('moves', { grid: { left: 8, right: 8, top: 16, bottom: 4, containLabel: true }, xAxis: catAxis(mvs.map(m => monthLabel(m.period))), yAxis: { ...axisCount, axisLabel: { color: muted, formatter: v => nf(Math.abs(v)) } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: ps => { const m = mvs[ps[0].dataIndex]; return '<b>' + monthLabel(m.period, true) + '</b><br>' + nf(m.hires) + ' altas · ' + nf(m.exits) + ' bajas'; } },
    series: [{ name: 'Altas', type: 'bar', stack: 'm', data: mvs.map(m => m.hires), itemStyle: { color: accent, borderRadius: [4, 4, 0, 0] } },
      { name: 'Bajas', type: 'bar', stack: 'm', data: mvs.map(m => -m.exits), itemStyle: { color: '#c98a5a', borderRadius: [0, 0, 4, 4] } }] });

  // Edad y antigüedad
  const bands = (k, groups) => chart(k, { grid: { left: 8, right: 8, top: 24, bottom: 4, containLabel: true }, xAxis: catAxis(groups.map(g => g.label)), yAxis: { ...axisCount, show: false },
    tooltip: { trigger: 'item', formatter: p => '<b>' + groups[p.dataIndex].label + '</b><br>' + (groups[p.dataIndex].value === null ? 'menos de 10 personas' : nf(groups[p.dataIndex].value) + ' personas') },
    series: [{ type: 'bar', barCategoryGap: '25%', data: groups.map(g => g.value ?? 0), itemStyle: { color: accent, borderRadius: [5, 5, 0, 0] }, label: { show: true, position: 'top', color: ink, fontSize: 12, formatter: p => groups[p.dataIndex].value === null ? '<10' : nf(p.value) } }] });
  bands('age', data.byAge); bands('sen', data.bySeniority);

  // Semana × hora
  const wh = data.weekHour, used = wh.map(x => x.hour), h0 = Math.min(...used, 6), h1 = Math.max(...used, 20), hoursRange = Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i);
  const maxMarks = Math.max(1, ...wh.map(x => x.marks));
  host.querySelector('[data-wa-chart="week"]').style.height = '300px';
  chart('week', { grid: { left: 8, right: 8, top: 4, bottom: 44, containLabel: true }, xAxis: catAxis(hoursRange.map(h => String(h).padStart(2, '0') + ' h'), { splitArea: { show: false } }),
    yAxis: catAxis(DAYS.slice(1).reverse(), { axisLine: { show: false }, axisLabel: { color: ink } }),
    visualMap: { dimension: 2, min: 0, max: maxMarks, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 140, itemWidth: 10, text: ['más marcas', 'menos'], textStyle: { color: muted, fontSize: 11 }, inRange: { color: ['#eef7f4', '#8fd0bf', '#0f766e', '#123247'] } },
    tooltip: { trigger: 'item', formatter: p => '<b>' + DAYS[7 - p.value[1]] + ' de ' + hoursRange[p.value[0]] + ' a ' + (hoursRange[p.value[0]] + 1) + ' h</b><br>' + nf(p.value[2]) + ' marcas' },
    series: [{ type: 'heatmap', data: wh.filter(x => x.hour >= h0 && x.hour <= h1).map(x => [x.hour - h0, 7 - x.weekday, x.marks]), itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 3 } }] });

  const ro = new ResizeObserver(() => charts.forEach(c => c.resize())); ro.observe(host);
  return { data };
}

if (typeof document !== 'undefined' && !globalThis.__waNoAutoMount) {
  const start = () => { const after = document.getElementById('payrollAnalytics'), before = after ? null : (document.getElementById('loading') ?? document.querySelector('.executive-focus'));
    if ((!after && !before) || document.getElementById('workforceAnalytics')) return; const host = document.createElement('section'); host.id = 'workforceAnalytics'; host.hidden = true;
    if (after) after.after(host); else if (before.id === 'loading') before.before(host); else before.after(host); mountWorkforceAnalytics(host); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
}

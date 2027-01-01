// «Tablero del Intendente» (/tablero) y «Alertas» (/tablero#alertas). Sólo lectura y sólo agregados.
// Cada bloque usa una lectura que ya existe y que el servidor autoriza por su cuenta; lo que la cuenta no puede leer
// se muestra como «sin acceso», nunca como cero. No guarda nada en el servidor: los umbrales de las alertas quedan en
// este navegador.
import {ownRunWorkspaceAccess} from './own-payroll-run-workspace-model.js';
import {spendBlock, staffBlock, absenceBlock, clocksBlock, budgetBlock, topAlerts, monthText, pesos, signedPercent, BLOCK_MISSING} from './mayor-dashboard-model.js';
import {loadThresholds, saveThresholds, ALERT_DEFAULTS, ALERT_LIMITS, sortAlerts} from './smart-alerts-model.js';
import {readLightAlerts, readMonthAlerts, readOvertimeAlerts, MONTH_STATUS_CAPS, OVERTIME_CAPS} from './smart-alerts-reader.js';
import {chartSlot, drawChart} from './mc-chart-loader.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; return n; };
const nf = v => Number(v).toLocaleString('es-AR');
const plural = (n, one, many) => nf(n) + ' ' + (n === 1 ? one : many);
const shortMonth = p => new Date(Date.UTC(+p.slice(0, 4), +p.slice(5, 7) - 1, 15)).toLocaleDateString('es-AR', {month: 'short', year: '2-digit', timeZone: 'UTC'});
const thisMonth = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const previousMonth = () => { const d = new Date(); const m = d.getMonth(); return m ? d.getFullYear() + '-' + String(m).padStart(2, '0') : (d.getFullYear() - 1) + '-12'; };

export const MAYOR_READS = Object.freeze({
  payroll: '/api/internal-payroll-analytics',
  workforce: '/api/internal-workforce-analytics',
  absence: '/api/internal-data?resource=absenceanalytics&bucket=month',
  budget: '/api/internal-data?resource=budgetapproved',
});

async function getJson(url) {
  const r = await fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(60000)});
  const body = await r.json().catch(() => null);
  if (!r.ok) throw Object.assign(Error(typeof body?.error === 'string' ? body.error : 'No se pudo consultar.'), {status: r.status, code: body?.code});
  return body;
}
const optional = url => getJson(url).then(b => b?.ok === false ? null : b, () => null);

function missing(host, key) { host.replaceChildren(el('p', 'mt-missing', BLOCK_MISSING[key])); host.closest('[data-mt-block]')?.setAttribute('data-empty', 'true'); }
function figure(label, value, note, tone = '') { const f = el('div', 'mt-figure' + (tone ? ' is-' + tone : '')); f.append(el('span', 'mt-figure-label', label), el('strong', 'mt-figure-value', value), el('span', 'mt-figure-note', note)); return f; }

export async function startMayorDashboard(doc = document) {
  const $ = id => doc.getElementById(id);
  let auth;
  try { auth = await getJson('/api/internal-auth'); }
  catch (e) { if (e.status === 401) { location.href = '/acceso?next=' + encodeURIComponent('/tablero' + location.hash); return null; } $('mtStatus').textContent = 'No se pudo verificar la sesión. Recargá la página.'; return null; }
  const access = ownRunWorkspaceAccess(auth), caps = access.caps;
  const who = auth?.user?.name || auth?.user?.email; if (who) $('mtUser').textContent = who;
  $('mtStatus').textContent = 'Consultando los totales…';
  $('mtToday').textContent = new Date().toLocaleDateString('es-AR', {day: 'numeric', month: 'long', year: 'numeric'});
  const [payroll, workforce, absence, budget] = await Promise.all([optional(MAYOR_READS.payroll), optional(MAYOR_READS.workforce), optional(MAYOR_READS.absence), optional(MAYOR_READS.budget)]);
  const spend = spendBlock(payroll?.data), staff = staffBlock(workforce?.data), abs = absenceBlock(absence?.data, absence?.facets, staff?.active ?? null), clocks = clocksBlock(payroll?.data), money = budgetBlock(budget?.data, spend);
  renderSpend($('mtSpend'), spend); renderFigures($('mtFigures'), {staff, abs, clocks});
  renderBudget($('mtBudget'), money, spend); renderMovements($('mtMovements'), staff);
  const shown = [spend, staff, abs, clocks, money].filter(Boolean).length;
  $('mtStatus').textContent = shown ? 'Datos al ' + new Date().toLocaleString('es-AR', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}).replace(/\.$/, '') + '. Sólo totales: ningún dato de una persona.' : 'Tu cuenta no tiene acceso a ningún total del tablero. Pedí el perfil de conducción a quien administra las cuentas.';
  const alerts = mountAlerts(doc, caps);
  await alerts.refresh();
  return {spend, staff, abs, clocks, money};
}

function renderSpend(host, s) {
  if (!s) return missing(host, 'spend');
  host.replaceChildren();
  const lead = el('div', 'mt-lead');
  lead.append(el('p', 'mt-lead-label', 'Gasto en personal de ' + monthText(s.period)), el('p', 'mt-lead-value', pesos(s.cost)),
    el('p', 'mt-lead-note', 'Bruto más contribuciones patronales de ' + plural(s.people, 'persona liquidada', 'personas liquidadas') + '. Neto pagado ' + pesos(s.net, true) + '.'));
  const chips = el('ul', 'mt-chips');
  for (const [label, v] of [['contra el mes anterior', s.costChange], ['contra un año antes', s.yearChange]]) if (v !== null) { const li = el('li', 'mt-chip ' + (v > 0 ? 'is-up' : 'is-down')); li.append(el('b', null, signedPercent(v)), document.createTextNode(' ' + label)); chips.append(li); }
  chips.append(el('li', 'mt-chip', 'Acumulado ' + s.ytd.year + ': ' + pesos(s.ytd.cost, true) + ' en ' + plural(s.ytd.months, 'mes', 'meses')));
  lead.append(chips);
  if (s.partial.length) lead.append(el('p', 'mt-lead-note', monthText(s.partial[0]).replace(/^./, c => c.toUpperCase()) + ' todavía se está cerrando: no se cuenta.'));
  const trend = chartSlot('Evolución del gasto en personal', {subtitle: 'Últimos meses cerrados, bruto más contribuciones', key: 'mayor-trend'});
  trend.figure.__mcRows = () => ({head: ['Mes', 'Gasto', 'Personas'], body: s.trend.map(t => [monthText(t.period), pesos(t.cost), nf(t.people)])});
  const agr = chartSlot('Gasto por convenio en ' + monthText(s.period), {subtitle: 'Neto pagado de cada convenio', key: 'mayor-agreements', size: 'sm'});
  agr.figure.__mcRows = () => ({head: ['Convenio', 'Neto', 'Personas'], body: s.agreements.map(a => [a.name, pesos(a.net), nf(a.people)])});
  const side = el('div', 'mt-lead-charts'); side.append(trend.figure, agr.figure);
  host.append(lead, side);
  drawChart(trend.host, m => ({tooltip: {trigger: 'axis', valueFormatter: v => m.formatMoney(v)}, grid: {left: 8, right: 8, top: 12, bottom: 8, containLabel: true},
    xAxis: {type: 'category', data: s.trend.map(t => shortMonth(t.period))}, yAxis: {type: 'value', splitNumber: 3, axisLabel: {formatter: v => m.formatCompactMoney(v), hideOverlap: true}},
    series: [{type: 'bar', name: 'Gasto', barMaxWidth: 30, data: s.trend.map((t, i) => ({value: Math.round(t.cost), itemStyle: {color: i === s.trend.length - 1 ? '#0f766e' : '#9fd3c7', borderRadius: [5, 5, 0, 0]}}))}]}),
  {ariaLabel: 'Gasto en personal por mes: ' + s.trend.map(t => monthText(t.period) + ' ' + pesos(t.cost, true)).join(', ')});
  drawChart(agr.host, m => m.barOption({categories: s.agreements.slice(0, 8).map(a => a.name), values: s.agreements.slice(0, 8).map(a => Math.round(a.net)), format: m.formatCompactMoney, horizontal: true, color: '#315f82'}),
    {ariaLabel: 'Neto por convenio: ' + s.agreements.map(a => a.name + ' ' + pesos(a.net, true)).join(', ')});
}

function renderFigures(host, {staff, abs, clocks}) {
  host.replaceChildren(
    staff ? figure('Personal activo', nf(staff.active), 'contratos vigentes hoy') : figure('Personal activo', '—', BLOCK_MISSING.staff, 'missing'),
    staff ? figure('Altas y bajas en 12 meses', nf(staff.year.hires) + ' / ' + nf(staff.year.exits), 'saldo ' + (staff.year.balance > 0 ? '+' : '') + nf(staff.year.balance) + (staff.last ? ' · en ' + monthText(staff.last.period) + ': ' + staff.last.hires + ' altas y ' + staff.last.exits + ' bajas' : '')) : figure('Altas y bajas', '—', BLOCK_MISSING.staff, 'missing'),
    abs ? figure('Ausentismo de ' + monthText(abs.period), plural(abs.people, 'persona', 'personas'), plural(abs.events, 'ausencia', 'ausencias') + (abs.share !== null ? ' · ' + (abs.share * 100).toLocaleString('es-AR', {maximumFractionDigits: 1}) + ' % del personal' : '') + (abs.change !== null ? ' · ' + signedPercent(abs.change) + ' contra el mes anterior' : '') + (abs.cutoff ? '. Fuente GRH al ' + abs.cutoff.split('-').reverse().join('/') : ''))
      : figure('Ausentismo', '—', BLOCK_MISSING.absence, 'missing'),
    clocks ? figure('Relojes', nf(clocks.ok) + ' de ' + nf(clocks.total) + ' al día', clocks.down + clocks.late ? [clocks.late ? plural(clocks.late, 'atrasado', 'atrasados') : '', clocks.down ? plural(clocks.down, 'sin marcas hace más de 7 días', 'sin marcas hace más de 7 días') : ''].filter(Boolean).join(' · ') : 'todos mandaron marcas en los últimos 2 días', clocks.down ? 'warn' : '')
      : figure('Relojes', '—', BLOCK_MISSING.clocks, 'missing'));
}

function renderBudget(host, b, spend) {
  if (!b) return missing(host, 'budget');
  host.replaceChildren();
  host.append(el('h2', null, 'Presupuesto ' + b.fiscalYear + ' y personal liquidado'));
  if (b.share === null) { host.append(el('p', null, 'Gasto total aprobado: ' + pesos(b.total, true) + (b.instrument ? ' (Ordenanza ' + b.instrument + ')' : '') + '. ' + (spend ? 'Todavía no hay meses cerrados de ' + b.fiscalYear + ' para comparar.' : BLOCK_MISSING.spend))); return; }
  const pct = v => (v * 100).toLocaleString('es-AR', {maximumFractionDigits: 1}) + ' %';
  host.append(el('p', 'mt-budget-line', 'El personal liquidado en ' + plural(b.months, 'mes cerrado', 'meses cerrados') + ' de ' + b.fiscalYear + ' suma ' + pesos(b.spent, true) + ': el ' + pct(b.share) + ' del gasto total aprobado (' + pesos(b.total, true) + (b.instrument ? ', Ordenanza ' + b.instrument : '') + ').'));
  const bar = el('div', 'mt-budget-bar'); bar.setAttribute('role', 'img'); bar.setAttribute('aria-label', pct(b.share) + ' del presupuesto total aprobado ya liquidado en personal');
  const fill = el('span', 'mt-budget-fill'); fill.style.width = Math.min(100, b.share * 100) + '%';
  bar.append(fill); host.append(bar);
  host.append(el('p', 'mt-hint', 'La ordenanza no abre el gasto en personal (sus anexos no están en el documento publicado), por eso se compara contra el total. Van liquidados ' + b.months + ' de los 13 pagos del año (12 meses y aguinaldo). Planta presupuestada: ' + nf(b.positions) + ' cargos. ' + (b.executionLoaded ? '' : 'La ejecución presupuestaria todavía no está cargada.')));
}

function renderMovements(host, staff) {
  if (!staff || !staff.movements.length) return missing(host, 'staff');
  host.replaceChildren();
  const slot = chartSlot('Altas y bajas por mes', {subtitle: 'Últimos 12 meses', key: 'mayor-moves', size: 'sm'});
  slot.figure.__mcRows = () => ({head: ['Mes', 'Altas', 'Bajas'], body: staff.movements.map(m => [monthText(m.period), nf(m.hires), nf(m.exits)])});
  host.append(slot.figure);
  drawChart(slot.host, m => ({tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}}, legend: {bottom: 0}, grid: {left: 8, right: 8, top: 12, bottom: 30, containLabel: true},
    xAxis: {type: 'category', data: staff.movements.map(x => shortMonth(x.period))}, yAxis: {type: 'value', minInterval: 1},
    series: [{type: 'bar', name: 'Altas', data: staff.movements.map(x => x.hires), itemStyle: {color: '#0f766e', borderRadius: [4, 4, 0, 0]}, barMaxWidth: 16},
      {type: 'bar', name: 'Bajas', data: staff.movements.map(x => x.exits), itemStyle: {color: '#c2604f', borderRadius: [4, 4, 0, 0]}, barMaxWidth: 16}]}),
  {ariaLabel: 'Altas y bajas por mes: ' + staff.movements.map(x => monthText(x.period) + ' ' + x.hires + ' altas y ' + x.exits + ' bajas').join(', ')});
}

// Alertas: el resumen en el tablero (las principales) y la lista completa con umbrales en #alertas.
function mountAlerts(doc, caps) {
  const $ = id => doc.getElementById(id);
  let thresholds = loadThresholds(), light = [], month = [], overtime = [];
  const form = $('mtThresholds');
  for (const [key, def] of Object.entries(ALERT_DEFAULTS)) { const input = form.elements[key]; input.value = thresholds[key]; input.min = ALERT_LIMITS[key][0]; input.max = ALERT_LIMITS[key][1]; input.placeholder = String(def); }
  const item = a => { const li = el('li', 'mt-alert is-' + a.severity); const text = el('div'); text.append(el('span', 'mt-alert-area', a.area + (a.severity === 'alta' ? ' · urgente' : '')), el('strong', null, a.title), el('p', null, a.detail));
    const go = el('a', 'mt-alert-go', 'Resolver'); go.href = a.href; go.setAttribute('aria-label', 'Resolver: ' + a.title); li.append(text, go); return li; };
  function paint() {
    const all = sortAlerts([...light, ...month, ...overtime]);
    $('mtAlertsTop').replaceChildren(...(all.length ? topAlerts(all).map(item) : [el('li', 'mt-alert-none', 'Sin alertas en lo que tu cuenta puede consultar.')]));
    $('mtAlertsAll').replaceChildren(...(all.length ? all.map(item) : [el('li', 'mt-alert-none', 'Sin alertas con los umbrales actuales.')]));
    $('mtAlertCount').textContent = all.length ? plural(all.length, 'alerta', 'alertas') : 'Sin alertas';
  }
  async function refresh() {
    $('mtAlertsStatus').textContent = 'Revisando circuitos de aprobación, relojes, vencimientos y padrón…';
    try {
      const r = await readLightAlerts(getJson, caps, {thresholds});
      light = r.alerts;
      const failed = r.status.filter(s => s.state === 'error').map(s => s.name), none = r.status.filter(s => s.state === 'none').map(s => s.name);
      $('mtAlertsStatus').textContent = (r.circuits ? 'Revisados ' + plural(r.circuits, 'circuito', 'circuitos') + ' de aprobación' : 'Tu cuenta no ve circuitos de aprobación') + (none.length ? '. Sin acceso: ' + none.join(', ') : '') + (failed.length ? '. Sin respuesta (no cuentan como cero): ' + failed.join(', ') : '') + '.';
    } catch { $('mtAlertsStatus').textContent = 'No se pudieron revisar las alertas. Probá de nuevo.'; }
    paint();
  }
  form.addEventListener('submit', e => { e.preventDefault(); thresholds = saveThresholds(Object.fromEntries(Object.keys(ALERT_DEFAULTS).map(k => [k, Number(form.elements[k].value)]))); for (const k of Object.keys(ALERT_DEFAULTS)) form.elements[k].value = thresholds[k]; $('mtThresholdsSaved').textContent = 'Umbrales guardados en este navegador.'; overtime = []; refresh(); });
  $('mtMonthPeriod').value = thisMonth(); $('mtOvertimePeriod').value = previousMonth();
  const can = (list, button, note) => { if (!list.every(c => caps.has(c))) { button.disabled = true; note.textContent = 'Tu cuenta no tiene el permiso para esta revisión.'; } };
  can(MONTH_STATUS_CAPS, $('mtMonthRun'), $('mtMonthNote')); can(OVERTIME_CAPS, $('mtOvertimeRun'), $('mtOvertimeNote'));
  $('mtMonthRun').addEventListener('click', async () => {
    const b = $('mtMonthRun'); b.disabled = true; $('mtMonthNote').textContent = 'Revisando lo que el cálculo necesita aprobado…';
    try { const r = await readMonthAlerts($('mtMonthPeriod').value, caps); month = r.alerts; $('mtMonthNote').textContent = r.alerts.length ? 'Hay pasos pendientes: ver la lista.' : 'Todo listo para calcular ' + monthText($('mtMonthPeriod').value) + '.'; }
    catch (e) { $('mtMonthNote').textContent = e.message; } finally { b.disabled = false; paint(); }
  });
  $('mtOvertimeRun').addEventListener('click', async () => {
    const b = $('mtOvertimeRun'); b.disabled = true;
    try { const r = await readOvertimeAlerts(getJson, $('mtOvertimePeriod').value, caps, {thresholds, progress: t => { $('mtOvertimeNote').textContent = t; }}); overtime = r.alerts;
      $('mtOvertimeNote').textContent = 'Revisión hecha: ' + plural(r.people, 'persona', 'personas') + ' con marcas' + (r.failed.length ? ' (sin datos de ' + plural(r.failed.length, 'punto', 'puntos') + ')' : '') + '. ' + (r.alerts.length ? 'Ver la lista.' : 'Nadie supera ' + thresholds.overtimeHours + ' h.'); }
    catch (e) { $('mtOvertimeNote').textContent = e.message; } finally { b.disabled = false; paint(); }
  });
  return {refresh};
}

if (typeof document !== 'undefined' && document.getElementById('mtSpend')) {
  const go = () => startMayorDashboard().catch(() => { const s = document.getElementById('mtStatus'); if (s) s.textContent = 'No se pudo armar el tablero. Recargá la página.'; });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, {once: true}); else go();
}

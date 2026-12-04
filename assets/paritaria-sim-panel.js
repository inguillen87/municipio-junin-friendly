// «Simulador de paritaria» (Liquidaciones › Reportes, ancla #simulador-paritaria).
// Lee UNA vez los cierres propios del último mes cerrado (los mismos caminos y verificaciones que «Entregas de la
// oficina»), el padrón (para la clase de cada contrato) y, si la cuenta puede, el maestro salarial (escala vigente).
// Con esa lectura arma sólo totales por convenio y clase: la ficha de cada persona se descarta enseguida.
// No guarda, no propone y no cambia nada: es una simulación que se puede descargar en PDF y Excel.
import {fetchOwnClose} from './own-payroll-close-read.js';
import {ownRunWorkspaceAccess, hasOwnRunAccess} from './own-payroll-run-workspace-model.js';
import {OWN_MANUAL_READ} from './own-manual-source-model.js';
import {loadOwnManualSource} from './own-manual-source-client.js';
import {readSalaryBootstrap} from './native-salary-stream-model.js';
import {lastClosedMonth} from './approvals-inbox-model.js';
import {AGREEMENTS} from './payroll-analytics-model.js';
import {paritariaBase, paritariaScale, simulateParitaria, paritariaChoices, paritariaAssumptions, centsText, classLabel} from './paritaria-sim-model.js';
import {paritariaWorkbook, paritariaPdf, paritariaFileName} from './paritaria-sim-export.js';
import {MANUAL_XLSX_MIME} from './own-manual-xlsx.js';
import {chartSlot, drawChart} from './mc-chart-loader.js';

export const PARITARIA_ANCHOR = 'simulador-paritaria';
export const PARITARIA_ROSTER_URL = '/api/internal-data?resource=nativeroster&schema=2&status=all';
const SALARY_READ = ['workforce.employee.read', 'payroll.parameter.read'];
const READ_WAIT_MS = 120000;
const node = (tag, text, className) => { const n = document.createElement(tag); if (text !== undefined && text !== null) n.textContent = text; if (className) n.className = className; return n; };
const monthName = p => { const d = new Date(Date.UTC(Number(p.slice(0, 4)), Number(p.slice(5, 7)) - 1, 15)); return d.toLocaleDateString('es-AR', {month: 'long', year: 'numeric', timeZone: 'UTC'}); };
const nextMonth = p => { const [y, m] = p.split('-').map(Number); return m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0'); };
const plural = (n, one, many) => n.toLocaleString('es-AR') + ' ' + (n === 1 ? one : many);
const toPesos = cents => Number(cents) / 100;

const HTML = `<header class="ps-head"><div><p class="ps-kicker">Liquidaciones · simulación sobre el último mes cerrado</p><h2 id="paritariaTitle">Simulador de paritaria</h2>
<p>¿Cuánto cuesta un aumento? Elegí convenios y clases, el porcentaje o el monto, y si querés un bono no remunerativo o una garantía nueva. Se calcula sobre lo liquidado y cerrado en MuniControl y la escala vigente del maestro. No cambia nada.</p></div><span class="ps-badge">Simulación</span></header>
<p class="ps-status" data-ps-status role="status" aria-live="polite"></p>
<fieldset class="ps-step" data-ps-load-step><legend>1. Mes de base</legend><div class="ps-row"><label>Último mes cerrado<input type="month" data-ps-period></label>
<button type="button" class="ps-primary" data-ps-load>Leer el mes cerrado</button></div>
<p class="ps-hint">Se leen los cierres propios del mes (de a uno, como los informes) y el padrón para saber la clase de cada contrato. Con muchos cierres tarda un par de minutos. Sólo quedan totales por convenio y clase.</p></fieldset>
<div data-ps-work hidden>
<p class="ps-summary" data-ps-summary></p>
<fieldset class="ps-step"><legend>2. A quién alcanza</legend><div class="ps-scope-actions"><button type="button" data-ps-all>Todos</button><button type="button" data-ps-none>Ninguno</button></div><div class="ps-scope" data-ps-scope></div></fieldset>
<fieldset class="ps-step"><legend>3. El aumento</legend>
<div class="ps-row"><div class="ps-radio" role="radiogroup" aria-label="Tipo de aumento"><label><input type="radio" name="ps-mode" value="percent" checked data-ps-mode> Porcentaje</label><label><input type="radio" name="ps-mode" value="amount" data-ps-mode> Monto fijo por persona</label></div></div>
<div class="ps-row"><label><span data-ps-value-label>Aumento al básico (%)</span><input type="text" inputmode="decimal" data-ps-value value="10" autocomplete="off"></label>
<label>Se aplica sobre<select data-ps-base><option value="basic">El básico (concepto 1)</option><option value="remunerative">Todo lo remunerativo (máximo posible)</option></select></label>
<label>Meses de vigencia en el año<input type="number" min="1" max="12" step="1" value="12" data-ps-months></label></div>
<div class="ps-row"><label>Bono fijo no remunerativo por persona ($, opcional)<input type="text" inputmode="decimal" data-ps-bonus placeholder="0" autocomplete="off"></label>
<label>Nueva garantía remunerativa ($, opcional)<input type="text" inputmode="decimal" data-ps-guarantee placeholder="Sin garantía" autocomplete="off"></label></div>
<label class="ps-check"><input type="checkbox" data-ps-osep checked> El bono paga contribución OSEP (7 %)</label>
</fieldset>
<p class="ps-error" data-ps-error role="alert" hidden></p>
<section class="ps-result" data-ps-result aria-labelledby="paritariaResultTitle" hidden>
<h3 id="paritariaResultTitle">Resultado de la simulación</h3>
<div class="ps-kpis" data-ps-kpis></div>
<p class="ps-compare" data-ps-compare></p>
<div class="ps-chart" data-ps-chart></div>
<div class="ps-table-wrap" tabindex="0" role="region" aria-label="Costo por convenio y clase"><table class="ps-table" data-ps-table></table></div>
<details class="ps-assumptions"><summary>Cómo se calcula (supuestos)</summary><ul data-ps-assumptions></ul></details>
<div class="ps-downloads"><button type="button" data-ps-pdf>Descargar PDF</button><button type="button" data-ps-xlsx>Descargar Excel</button><span data-ps-files></span></div>
</section></div>`;

export function mountParitariaSimulator(container, {fetchImpl = (...a) => globalThis.fetch(...a)} = {}) {
  if (!container || container.dataset.paritariaMounted) return null; container.dataset.paritariaMounted = 'true';
  if (!document.querySelector('link[data-paritaria-css]')) { const link = node('link'); link.rel = 'stylesheet'; link.href = new URL('./paritaria-sim.css', import.meta.url).href; link.dataset.paritariaCss = ''; document.head.append(link); }
  const host = node('section', null, 'ps'); host.setAttribute('aria-labelledby', 'paritariaTitle');
  if (!document.getElementById(PARITARIA_ANCHOR)) host.id = PARITARIA_ANCHOR;
  host.innerHTML = HTML; container.append(host);
  const $ = k => host.querySelector('[data-ps-' + k + ']');
  let base = null, scale = null, result = null, access = null, busy = false, epoch = 0, controller = null, chart = null, urls = [];
  const large = new Set();
  $('period').value = lastClosedMonth();
  const say = (text, warning = false) => { $('status').textContent = text; $('status').dataset.warning = String(warning); };
  say('Elegí el mes cerrado y leelo una vez. Después podés probar todos los aumentos que quieras sin volver a leer.');
  const release = () => { for (const u of urls.splice(0)) URL.revokeObjectURL(u); $('files').replaceChildren(); };

  async function json(url, signal) {
    const response = await fetchImpl(url, {credentials: 'same-origin', cache: 'no-store', headers: {Accept: 'application/json'}, signal});
    const value = await response.json().catch(() => null);
    if (!response.ok || value?.ok !== true) throw Object.assign(Error(response.status === 401 ? 'La sesión venció. Volvé a ingresar.' : response.status === 403 ? 'Tu cuenta no tiene permiso para leer esto.' : typeof value?.error === 'string' && value.error.length <= 500 ? value.error : 'No se pudo completar la lectura.'), {status: response.status, code: value?.code});
    return value;
  }
  async function session() {
    const next = ownRunWorkspaceAccess(await json('/api/internal-auth', controller?.signal));
    if (!hasOwnRunAccess(next.caps, OWN_MANUAL_READ)) throw Object.assign(Error('Tu cuenta no puede leer los cierres propios con el detalle por persona, que es la base de la simulación. Pedí el acceso de Liquidaciones a quien administra las cuentas.'), {status: 403});
    if (access && access.key !== next.key) throw Object.assign(Error('Cambió la cuenta. Leé el mes de nuevo.'), {status: 403});
    access = next;
  }
  const read = async params => {
    const answer = await fetchOwnClose(params, {signal: controller?.signal, known: large, preferFull: params.resource === 'group', fetch: fetchImpl});
    if (!answer.ok || answer.payload?.ok !== true) throw Object.assign(Error(typeof answer.payload?.error === 'string' && answer.payload.error.length <= 500 ? answer.payload.error : 'No se pudieron leer los cierres propios.'), {status: answer.status, code: answer.payload?.code});
    return answer.payload.data;
  };
  // El padrón se lee una vez: la misma lectura da la clase de cada contrato (no se guarda nada más del padrón).
  let rosterCategories = null;
  const readRoster = async () => { const data = (await json(PARITARIA_ROSTER_URL, controller?.signal)).data; rosterCategories = new Map((data?.rows ?? []).map(r => [String(r.contractId).toLowerCase(), r.category ?? null])); return data; };

  function controls() { host.setAttribute('aria-busy', String(busy)); $('load').disabled = busy; $('period').disabled = busy; }
  $('load').addEventListener('click', async () => {
    if (busy) return; const mine = ++epoch; busy = true; controller = new AbortController(); controls();
    base = null; scale = null; result = null; release(); $('work').hidden = true; rosterCategories = null;
    const timer = setTimeout(() => controller?.abort(), READ_WAIT_MS * 4);
    try {
      const period = $('period').value; if (!/^\d{4}-\d{2}$/.test(period)) throw Error('Elegí el mes.');
      const source = await loadOwnManualSource({period}, {read, readRoster, session, valid: () => mine === epoch && host.isConnected, progress: t => { if (mine === epoch) say(t); }});
      base = paritariaBase(source, rosterCategories ?? new Map()); rosterCategories = null; // la fuente nominal no se conserva
      if (!base.people.length) throw Error('No hay liquidación mensual cerrada en ' + monthName(period) + '. Elegí otro mes.');
      // Escala vigente del maestro para el mes siguiente al cerrado (el que cobraría el aumento). Si no se puede leer, se simula igual.
      let scaleNote = '';
      if (SALARY_READ.every(c => access.caps.has(c))) {
        try {
          say('Leyendo la escala vigente del maestro salarial…');
          const salary = await readSalaryBootstrap(async (index, snapshot) => { const q = new URLSearchParams({resource: 'stream', page: String(index)}); if (snapshot) q.set('snapshot', snapshot); return (await json('/api/internal-native-salary?' + q, controller?.signal)).data; }, {isCurrent: () => mine === epoch});
          scale = paritariaScale(salary.catalog.items, nextMonth(period));
          scaleNote = scale.size ? ' Escala del maestro vigente en ' + monthName(nextMonth(period)) + ': ' + plural(scale.size, 'clase', 'clases') + '.' : ' El maestro no tiene escala vigente en ' + monthName(nextMonth(period)) + '.';
        } catch (e) { if (e?.name === 'AbortError') throw e; scale = null; scaleNote = ' No se pudo leer el maestro salarial: la columna de escala queda vacía.'; }
      } else scaleNote = ' Tu cuenta no lee el maestro salarial: la columna de escala queda vacía.';
      if (mine !== epoch) return;
      $('summary').textContent = 'Base: liquidación mensual de ' + monthName(period) + ', ' + plural(base.people.length, 'persona', 'personas') + (base.withoutMonthly ? ' (' + plural(base.withoutMonthly, 'legajo cerrado sólo en otras liquidaciones no cuenta', 'legajos cerrados sólo en otras liquidaciones no cuentan') + ')' : '') + '.' + scaleNote + (base.issues ? ' Los cierres tienen ' + plural(base.issues, 'observación', 'observaciones') + ' (ver Entregas de la oficina); no cambian los totales.' : '');
      renderScope(); $('work').hidden = false; simulate();
      say('Listo. Cambiá el aumento y el resultado se actualiza solo.');
    } catch (error) {
      if (mine !== epoch) return;
      base = null; $('work').hidden = true;
      say(error?.name === 'AbortError' ? 'La lectura tardó demasiado y se canceló. Probá de nuevo en un par de minutos.' : error.message, true);
    } finally { clearTimeout(timer); if (mine === epoch) { busy = false; controller = null; controls(); } }
  });
  $('period').addEventListener('change', () => { if (base && base.period !== $('period').value) { base = null; result = null; release(); $('work').hidden = true; say('Cambiaste el mes: leelo de nuevo.'); } });

  function renderScope() {
    const box = $('scope'); box.replaceChildren();
    for (const a of paritariaChoices(base)) {
      const group = node('fieldset', null, 'ps-agreement'), legend = node('legend'), all = node('input');
      all.type = 'checkbox'; all.checked = true; all.dataset.psAgreement = a.agreement;
      const label = node('label'); label.append(all, document.createTextNode(' Convenio ' + a.agreement + (AGREEMENTS[a.agreement] ? ' · ' + AGREEMENTS[a.agreement] : '') + ' (' + plural(a.people, 'persona', 'personas') + ')'));
      legend.append(label); group.append(legend);
      const list = node('div', null, 'ps-classes');
      for (const c of a.classes) { const l = node('label'), box2 = node('input'); box2.type = 'checkbox'; box2.checked = true; box2.value = c.key; box2.dataset.psClass = a.agreement; l.append(box2, document.createTextNode(' ' + classLabel(c.category) + ' · ' + c.people)); list.append(l); }
      group.append(list); box.append(group);
      all.addEventListener('change', () => { for (const x of list.querySelectorAll('input')) x.checked = all.checked; simulate(); });
      list.addEventListener('change', () => { const xs = [...list.querySelectorAll('input')]; all.checked = xs.every(x => x.checked); all.indeterminate = !all.checked && xs.some(x => x.checked); simulate(); });
    }
  }
  const scopeKeys = () => { const boxes = [...$('scope').querySelectorAll('input[data-ps-class]')]; return boxes.every(b => b.checked) ? null : boxes.filter(b => b.checked).map(b => b.value); };
  for (const [key, value] of [['all', true], ['none', false]]) $(key).addEventListener('click', () => { for (const b of $('scope').querySelectorAll('input')) { b.checked = value; b.indeterminate = false; } simulate(); });
  const params = () => ({mode: host.querySelector('[data-ps-mode]:checked').value, value: $('value').value, base: $('base').value, months: Number($('months').value),
    bonus: $('bonus').value, guarantee: $('guarantee').value, osepOnBonus: $('osep').checked, scope: scopeKeys()});
  for (const input of host.querySelectorAll('[data-ps-mode]')) input.addEventListener('change', () => { $('value-label').textContent = input.value === 'percent' ? 'Aumento al básico (%)' : 'Aumento fijo por persona ($)'; $('value').value = input.value === 'percent' ? '10' : '50.000'; simulate(); });
  for (const k of ['value', 'base', 'months', 'bonus', 'guarantee', 'osep']) $(k).addEventListener(k === 'base' || k === 'osep' ? 'change' : 'input', () => simulate());

  function simulate() {
    if (!base) return;
    release();
    try { result = simulateParitaria(base, params(), {scale}); $('error').hidden = true; }
    catch (e) { result = null; $('error').hidden = false; $('error').textContent = e.message; $('result').hidden = true; return; }
    render();
  }
  function kpi(label, value, foot) { const k = node('div', null, 'ps-kpi'); k.append(node('span', label, 'ps-kpi-label'), node('strong', value), node('small', foot)); return k; }
  function render() {
    const r = result, t = r.total, period = monthName(r.period); $('result').hidden = false;
    $('kpis').replaceChildren(
      kpi('Costo mensual adicional', centsText(t.monthly), 'remunerativo, contribuciones y bono'),
      kpi('Costo anual con aguinaldo', centsText(t.annual), r.params.months + (r.params.months === 1 ? ' mes' : ' meses') + ' más aguinaldo proporcional'),
      kpi('Contribuciones patronales', centsText(t.employerIncrease + t.bonusOsep), 'adicionales por mes (10,753 % y 7 %)'),
      kpi('Personas alcanzadas', plural(t.reached, 'persona', 'personas'), t.guaranteed ? plural(t.guaranteed, 'llega', 'llegan') + ' a la garantía' : 'de ' + plural(t.people, 'persona', 'personas') + ' del alcance'));
    $('compare').textContent = 'El costo del personal en ' + period + ' fue ' + centsText(r.month.current) + ' (remunerativo, no remunerativo y contribuciones de ' + plural(r.month.people, 'persona', 'personas') + '). '
      + 'Con esta simulación sería ' + centsText(r.month.current + t.monthly) + ' por mes: ' + (r.change === null ? 'sin comparación posible' : '+' + r.change.toLocaleString('es-AR', {maximumFractionDigits: 2}) + ' %') + '.'
      + (r.params.scope ? ' Sobre el alcance elegido (' + centsText(t.current) + '), el aumento es de ' + (r.scopeChange === null ? '—' : '+' + r.scopeChange.toLocaleString('es-AR', {maximumFractionDigits: 2}) + ' %') + '.' : '');
    // Tabla: un renglón por clase y un subtotal por convenio.
    const table = $('table'); table.replaceChildren();
    const head = ['Convenio y clase', 'Personas', 'Básico de escala actual → simulado', 'Costo del mes cerrado', 'Aumento remunerativo', 'Contribuciones', 'Bono y OSEP', 'Costo mensual adicional', 'Costo anual con aguinaldo'];
    const thead = node('thead'), hr = node('tr'); for (const h of head) { const th = node('th', h); th.scope = 'col'; hr.append(th); } thead.append(hr);
    const tbody = node('tbody');
    const row = (label, x, cls) => { const tr = node('tr', null, cls); const th = node('th', label); th.scope = 'row'; tr.append(th);
      for (const v of [plural(x.people, 'persona', 'personas') + (x.guaranteed ? ' · ' + x.guaranteed + ' con garantía' : ''), x.scale === 'skip' ? '' : x.scale === undefined ? '—' : x.scale ? x.scale.map(s => centsText(s.current) + ' → ' + centsText(s.simulated)).join(' / ') : 'Sin escala en el maestro',
        centsText(x.current), centsText(x.remIncrease), centsText(x.employerIncrease), centsText(x.bonus + x.bonusOsep), centsText(x.monthly), centsText(x.annual)]) tr.append(node('td', v));
      tbody.append(tr); };
    for (const a of r.agreements) {
      row('Convenio ' + a.agreement + (AGREEMENTS[a.agreement] ? ' · ' + AGREEMENTS[a.agreement] : ''), {...a, scale: 'skip'}, 'ps-subtotal');
      for (const x of r.rows.filter(x => x.agreement === a.agreement)) row(classLabel(x.category), x);
    }
    row('Total del alcance', {...t, scale: 'skip'}, 'ps-total');
    table.append(node('caption', 'Costo por convenio y clase sobre ' + period), thead, tbody);
    $('assumptions').replaceChildren(...paritariaAssumptions(r).map(text => node('li', text)));
    drawResultChart(r);
  }
  function drawResultChart(r) {
    if (!chart) { chart = chartSlot('Costo mensual adicional por convenio', {subtitle: 'Remunerativo, contribuciones patronales y bono', key: 'paritaria-sim'}); $('chart').append(chart.figure); }
    const cats = r.agreements.map(a => 'Conv. ' + a.agreement), series = [['Remunerativo', 'remIncrease'], ['Contribuciones', 'employerIncrease'], ['Bono y OSEP', null]];
    chart.figure.__mcRows = () => ({head: ['Convenio', ...series.map(s => s[0])], body: r.agreements.map(a => ['Convenio ' + a.agreement, centsText(a.remIncrease), centsText(a.employerIncrease), centsText(a.bonus + a.bonusOsep)])});
    drawChart(chart.host, m => ({
      tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}, confine: true, valueFormatter: v => m.formatMoney(v)},
      legend: {bottom: 0}, grid: {left: 8, right: 12, top: 16, bottom: 36, containLabel: true},
      xAxis: {type: 'category', data: cats}, yAxis: {type: 'value', splitNumber: 4, axisLabel: {formatter: v => m.formatCompactMoney(v), hideOverlap: true}},
      series: series.map(([name, key], i) => ({type: 'bar', name, stack: 'costo', barMaxWidth: 46, emphasis: {focus: 'series'},
        itemStyle: {borderRadius: i === series.length - 1 ? [6, 6, 0, 0] : 0},
        data: r.agreements.map(a => toPesos(key ? a[key] : a.bonus + a.bonusOsep))})),
    }), {ariaLabel: 'Costo mensual adicional por convenio: ' + r.agreements.map(a => 'convenio ' + a.agreement + ' ' + centsText(a.monthly)).join(', ')});
  }
  const publish = (bytes, name, mime) => { release(); const url = URL.createObjectURL(new Blob([bytes], {type: mime})); urls.push(url); const a = node('a', 'Descargar «' + name + '»'); a.href = url; a.download = name; $('files').append(a); a.click(); };
  $('pdf').addEventListener('click', () => { if (result) publish(paritariaPdf(result), paritariaFileName(result, 'pdf'), 'application/pdf'); });
  $('xlsx').addEventListener('click', () => { if (result) publish(paritariaWorkbook(result), paritariaFileName(result, 'xlsx'), MANUAL_XLSX_MIME); });
  // Al cerrar sesión u ocultar la página por mucho tiempo no queda nada nominal: la base ya es sólo de totales.
  return {simulate: () => simulate(), get result() { return result; }};
}

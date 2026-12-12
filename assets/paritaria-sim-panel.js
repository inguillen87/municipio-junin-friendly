// «Simulador de paritaria» (Liquidaciones › tarea propia «Simulador de paritaria», ancla #simulador-paritaria).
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

const HTML = `<header class="ps-head"><div><p class="ps-kicker">Simulador de paritaria · no cambia nada</p><h2 id="paritariaTitle">¿Cuánto cuesta un aumento?</h2>
<p>Elegí el aumento y a quién alcanza: el costo se calcula al instante sobre lo que se pagó el último mes cerrado.</p></div><span class="ps-badge">Simulación</span></header>
<p class="ps-status" data-ps-status role="status" aria-live="polite"></p>
<div class="ps-load" data-ps-load-step><label>Sobre lo liquidado en<input type="month" data-ps-period></label>
<button type="button" class="ps-primary ps-big" data-ps-load>Leer ese mes</button><p class="ps-hint">Tarda uno o dos minutos y se lee una sola vez.</p></div>
<div data-ps-work hidden>
<p class="ps-summary" data-ps-summary></p>
<div class="ps-split"><div class="ps-controls">
<fieldset class="ps-step"><legend>1. ¿Cuánto aumento?</legend>
<div class="ps-radio" role="radiogroup" aria-label="Tipo de aumento"><label><input type="radio" name="ps-mode" value="percent" checked data-ps-mode> Porcentaje</label><label><input type="radio" name="ps-mode" value="amount" data-ps-mode> Monto fijo por persona</label></div>
<div class="ps-amount"><label class="ps-value"><span data-ps-value-label>Aumento al básico (%)</span><input type="text" inputmode="decimal" data-ps-value value="10" autocomplete="off"></label>
<div class="ps-quick" data-ps-quick aria-label="Atajos"></div></div>
<input type="range" class="ps-range" data-ps-range min="0" max="50" step="0.5" value="10" aria-label="Deslizá para cambiar el aumento">
<details class="ps-more"><summary>Más opciones: bono, garantía y meses</summary><div class="ps-row">
<label>Se aplica sobre<select data-ps-base><option value="basic">El básico (concepto 1)</option><option value="remunerative">Todo lo remunerativo (máximo posible)</option></select></label>
<label>Meses de vigencia en el año<input type="number" min="1" max="12" step="1" value="12" data-ps-months></label></div>
<div class="ps-row"><label>Bono fijo no remunerativo por persona ($)<input type="text" inputmode="decimal" data-ps-bonus placeholder="Sin bono" autocomplete="off"></label>
<label>Nueva garantía remunerativa ($)<input type="text" inputmode="decimal" data-ps-guarantee placeholder="Sin garantía" autocomplete="off"></label></div>
<label class="ps-check"><input type="checkbox" data-ps-osep checked> El bono paga contribución OSEP (7 %)</label></details>
</fieldset>
<fieldset class="ps-step"><legend>2. ¿A quién alcanza?</legend><div class="ps-scope-actions"><button type="button" data-ps-all>Todos</button><button type="button" data-ps-none>Ninguno</button></div>
<div class="ps-chips" data-ps-chips></div>
<details class="ps-more"><summary>Elegir por clase</summary><div class="ps-scope" data-ps-scope></div></details></fieldset>
<p class="ps-error" data-ps-error role="alert" hidden></p></div>
<section class="ps-result" data-ps-result aria-labelledby="paritariaResultTitle" hidden>
<h3 id="paritariaResultTitle">Cuánto cuesta</h3>
<div class="ps-kpis" data-ps-kpis></div>
<p class="ps-compare" data-ps-compare></p>
<div class="ps-chart" data-ps-chart></div>
</section></div>
<div class="ps-after" data-ps-after hidden>
<div class="ps-table-wrap" tabindex="0" role="region" aria-label="Costo por convenio"><table class="ps-table" data-ps-table></table></div>
<details class="ps-more"><summary>Ver el detalle por clase</summary><div class="ps-table-wrap" tabindex="0" role="region" aria-label="Costo por convenio y clase"><table class="ps-table" data-ps-detail></table></div></details>
<details class="ps-more ps-assumptions"><summary>Cómo se calcula</summary><ul data-ps-assumptions></ul></details>
<div class="ps-downloads"><button type="button" data-ps-pdf>Descargar PDF</button><button type="button" data-ps-xlsx>Descargar Excel</button><span data-ps-files></span></div>
</div></div>`;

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
  say('Tocá «Leer ese mes». Después probás todos los aumentos que quieras sin esperar.');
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
      say('Listo. Cambiá el aumento o a quién alcanza: el costo se actualiza solo.');
    } catch (error) {
      if (mine !== epoch) return;
      base = null; $('work').hidden = true;
      say(error?.name === 'AbortError' ? 'La lectura tardó demasiado y se canceló. Probá de nuevo en un par de minutos.' : error.message, true);
    } finally { clearTimeout(timer); if (mine === epoch) { busy = false; controller = null; controls(); } }
  });
  $('period').addEventListener('change', () => { if (base && base.period !== $('period').value) { base = null; result = null; release(); $('work').hidden = true; say('Cambiaste el mes: leelo de nuevo.'); } });

  const agreementName = a => AGREEMENTS[a] ?? 'Convenio ' + a;
  function renderScope() {
    const box = $('scope'), chips = $('chips'); box.replaceChildren(); chips.replaceChildren();
    for (const a of paritariaChoices(base)) {
      // Un botón grande por convenio (lo que se usa) y, plegado, el detalle por clase.
      const chip = node('label', null, 'ps-chip'), all = node('input');
      all.type = 'checkbox'; all.checked = true; all.dataset.psAgreement = a.agreement;
      chip.append(all, node('span', agreementName(a.agreement), 'ps-chip-name'), node('small', plural(a.people, 'persona', 'personas')));
      chips.append(chip);
      const group = node('fieldset', null, 'ps-agreement'), legend = node('legend', agreementName(a.agreement)); group.append(legend);
      const list = node('div', null, 'ps-classes');
      for (const c of a.classes) { const l = node('label'), box2 = node('input'); box2.type = 'checkbox'; box2.checked = true; box2.value = c.key; box2.dataset.psClass = a.agreement; l.append(box2, document.createTextNode(' ' + classLabel(c.category) + ' · ' + c.people)); list.append(l); }
      group.append(list); box.append(group);
      const sync = () => { const xs = [...list.querySelectorAll('input')]; all.checked = xs.every(x => x.checked); all.indeterminate = !all.checked && xs.some(x => x.checked); chip.dataset.on = String(all.checked || all.indeterminate); };
      all.addEventListener('change', () => { for (const x of list.querySelectorAll('input')) x.checked = all.checked; sync(); simulate(); });
      list.addEventListener('change', () => { sync(); simulate(); });
      sync();
    }
  }
  const scopeKeys = () => { const boxes = [...$('scope').querySelectorAll('input[data-ps-class]')]; return boxes.every(b => b.checked) ? null : boxes.filter(b => b.checked).map(b => b.value); };
  for (const [key, value] of [['all', true], ['none', false]]) $(key).addEventListener('click', () => { for (const b of host.querySelectorAll('[data-ps-scope] input, [data-ps-chips] input')) { b.checked = value; b.indeterminate = false; } for (const c of $('chips').children) c.dataset.on = String(value); simulate(); });
  const params = () => ({mode: host.querySelector('[data-ps-mode]:checked').value, value: $('value').value, base: $('base').value, months: Number($('months').value),
    bonus: $('bonus').value, guarantee: $('guarantee').value, osepOnBonus: $('osep').checked, scope: scopeKeys()});
  // Atajos: un toque y se ve el costo.
  const quick = () => { const pct = host.querySelector('[data-ps-mode]:checked').value === 'percent';
    $('quick').replaceChildren(...(pct ? ['5', '10', '15', '20'] : ['20.000', '50.000', '100.000']).map(v => { const b = node('button', pct ? v + ' %' : '$ ' + v); b.type = 'button'; b.addEventListener('click', () => { $('value').value = v; simulate(); }); return b; })); };
  quick();
  queueMicrotask(() => syncRange());
  // Deslizador: arrastrar cambia el número y el costo al mismo tiempo.
  const isPct = () => host.querySelector('[data-ps-mode]:checked').value === 'percent';
  const rangeFor = () => { const g = $('range'); if (isPct()) { g.max = '50'; g.step = '0.5'; } else { g.max = '300000'; g.step = '5000'; } };
  const parse = v => Number(String(v).replace(/\./g, '').replace(',', '.'));
  const syncRange = () => { const n = parse($('value').value); if (Number.isFinite(n)) $('range').value = String(n); for (const b of $('quick').children) b.setAttribute('aria-pressed', String(parse(b.textContent.replace(/[$%\s]/g, '')) === n)); };
  $('range').addEventListener('input', () => { const n = Number($('range').value); $('value').value = isPct() ? n.toLocaleString('es-AR', {maximumFractionDigits: 1}) : n.toLocaleString('es-AR'); simulate(); });
  $('value').addEventListener('input', syncRange);
  $('quick').addEventListener('click', syncRange);
  for (const input of host.querySelectorAll('[data-ps-mode]')) input.addEventListener('change', () => { quick(); rangeFor(); $('value-label').textContent = input.value === 'percent' ? 'Aumento al básico (%)' : 'Aumento fijo por persona ($)'; $('value').value = input.value === 'percent' ? '10' : '50.000'; syncRange(); simulate(); });
  for (const k of ['value', 'base', 'months', 'bonus', 'guarantee', 'osep']) $(k).addEventListener(k === 'base' || k === 'osep' ? 'change' : 'input', () => simulate());

  function simulate() {
    if (!base) return;
    release();
    try { result = simulateParitaria(base, params(), {scale}); $('error').hidden = true; }
    catch (e) { result = null; $('error').hidden = false; $('error').textContent = e.message; $('result').hidden = true; $('after').hidden = true; return; }
    render();
  }
  function kpi(label, value, foot) { const k = node('div', null, 'ps-kpi'); k.append(node('span', label, 'ps-kpi-label'), node('strong', value), node('small', foot)); return k; }
  const pct = v => (v >= 0 ? '+' : '') + v.toLocaleString('es-AR', {maximumFractionDigits: 2}) + ' %';
  function render() {
    const r = result, t = r.total, period = monthName(r.period); $('result').hidden = false; $('after').hidden = false;
    $('kpis').replaceChildren(
      kpi('Cuesta por mes', centsText(t.monthly), 'incluye ' + centsText(t.employerIncrease + t.bonusOsep) + ' de contribuciones patronales'),
      kpi('Cuesta en el año', centsText(t.annual), r.params.months + (r.params.months === 1 ? ' mes' : ' meses') + ' más el aguinaldo'),
      kpi('Personas que lo cobran', plural(t.reached, 'persona', 'personas'), t.guaranteed ? plural(t.guaranteed, 'llega', 'llegan') + ' a la garantía' : 'de ' + plural(t.people, 'persona', 'personas') + ' elegidas'));
    $('compare').textContent = 'En ' + period + ' el personal costó ' + centsText(r.month.current) + '. Con este aumento costaría ' + centsText(r.month.current + t.monthly) + ' por mes'
      + (r.change === null ? '.' : ': ' + pct(r.change) + '.');
    // Tabla principal: un renglón por convenio, lo que se lee de un vistazo.
    const table = $('table'); table.replaceChildren();
    const thead = node('thead'), hr = node('tr'); for (const h of ['Convenio', 'Personas', 'Cuesta por mes', 'Cuesta en el año']) { const th = node('th', h); th.scope = 'col'; hr.append(th); } thead.append(hr);
    const tbody = node('tbody');
    const line = (body, label, x, cls) => { const tr = node('tr', null, cls); const th = node('th', label); th.scope = 'row'; tr.append(th); for (const v of [plural(x.people, 'persona', 'personas'), centsText(x.monthly), centsText(x.annual)]) tr.append(node('td', v)); body.append(tr); };
    for (const a of [...r.agreements].sort((x, y) => Number(y.monthly - x.monthly))) line(tbody, agreementName(a.agreement), a);
    line(tbody, 'Total del alcance', t, 'ps-total');
    table.append(thead, tbody);
    // Detalle por clase, plegado. La columna de escala sólo si alguna clase la tiene.
    const showScale = r.rows.some(x => Array.isArray(x.scale) && x.scale.length);
    const detail = $('detail'); detail.replaceChildren();
    const head = ['Convenio y clase', 'Personas', ...(showScale ? ['Básico de escala actual → simulado'] : []), 'Costo del mes cerrado', 'Aumento remunerativo', 'Contribuciones', 'Bono y OSEP', 'Cuesta por mes', 'Cuesta en el año'];
    const dthead = node('thead'), dhr = node('tr'); for (const h of head) { const th = node('th', h); th.scope = 'col'; dhr.append(th); } dthead.append(dhr);
    const dbody = node('tbody');
    const row = (label, x, cls) => { const tr = node('tr', null, cls); const th = node('th', label); th.scope = 'row'; tr.append(th);
      const scaleText = Array.isArray(x.scale) && x.scale.length ? x.scale.map(s => centsText(s.current) + ' → ' + centsText(s.simulated)).join(' / ') : '—';
      for (const v of [plural(x.people, 'persona', 'personas') + (x.guaranteed ? ' · ' + x.guaranteed + ' con garantía' : ''), ...(showScale ? [x.scale === 'skip' ? '' : scaleText] : []),
        centsText(x.current), centsText(x.remIncrease), centsText(x.employerIncrease), centsText(x.bonus + x.bonusOsep), centsText(x.monthly), centsText(x.annual)]) tr.append(node('td', v));
      dbody.append(tr); };
    for (const a of r.agreements) {
      row(agreementName(a.agreement), {...a, scale: 'skip'}, 'ps-subtotal');
      for (const x of r.rows.filter(x => x.agreement === a.agreement)) row(classLabel(x.category), x);
    }
    row('Total del alcance', {...t, scale: 'skip'}, 'ps-total');
    detail.append(node('caption', 'Costo por convenio y clase sobre ' + period), dthead, dbody);
    $('assumptions').replaceChildren(...paritariaAssumptions(r).map(text => node('li', text)));
    drawResultChart(r);
  }
  function drawResultChart(r) {
    if (!chart) { chart = chartSlot('Cuánto cuesta por mes, por convenio', {subtitle: 'Aumento, contribuciones patronales y bono', key: 'paritaria-sim'}); $('chart').append(chart.figure); }
    const list = [...r.agreements].sort((x, y) => Number(x.monthly - y.monthly)); // de menor a mayor: el más caro queda arriba
    const cats = list.map(a => agreementName(a.agreement)), series = [['Aumento', 'remIncrease'], ['Contribuciones', 'employerIncrease'], ['Bono y OSEP', null]];
    chart.figure.__mcRows = () => ({head: ['Convenio', ...series.map(s => s[0])], body: list.map(a => [agreementName(a.agreement), centsText(a.remIncrease), centsText(a.employerIncrease), centsText(a.bonus + a.bonusOsep)])});
    drawChart(chart.host, m => ({
      tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}, confine: true, valueFormatter: v => m.formatMoney(v)},
      legend: {bottom: 0}, grid: {left: 8, right: 16, top: 8, bottom: 36, containLabel: true},
      yAxis: {type: 'category', data: cats, axisLabel: {width: 190, overflow: 'truncate'}}, xAxis: {type: 'value', splitNumber: 4, axisLabel: {formatter: v => m.formatCompactMoney(v), hideOverlap: true}},
      series: series.map(([name, key], i) => ({type: 'bar', name, stack: 'costo', barMaxWidth: 26, emphasis: {focus: 'series'},
        itemStyle: {borderRadius: i === series.length - 1 ? [0, 6, 6, 0] : 0},
        data: list.map(a => toPesos(key ? a[key] : a.bonus + a.bonusOsep))})),
    }), {ariaLabel: 'Costo mensual por convenio: ' + list.map(a => agreementName(a.agreement) + ' ' + centsText(a.monthly)).join(', ')});
  }
  const publish = (bytes, name, mime) => { release(); const url = URL.createObjectURL(new Blob([bytes], {type: mime})); urls.push(url); const a = node('a', 'Descargar «' + name + '»'); a.href = url; a.download = name; $('files').append(a); a.click(); };
  $('pdf').addEventListener('click', () => { if (result) publish(paritariaPdf(result), paritariaFileName(result, 'pdf'), 'application/pdf'); });
  $('xlsx').addEventListener('click', () => { if (result) publish(paritariaWorkbook(result), paritariaFileName(result, 'xlsx'), MANUAL_XLSX_MIME); });
  // Al cerrar sesión u ocultar la página por mucho tiempo no queda nada nominal: la base ya es sólo de totales.
  return {simulate: () => simulate(), get result() { return result; }};
}

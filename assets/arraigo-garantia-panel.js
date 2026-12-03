// «Arraigo y garantía docentes»: lo que la oficina calculaba en Excel e importaba como TXT de 18 posiciones.
// 1) Garantía provincial (195/199): propone en el maestro los mínimos garantizados del mes y el coeficiente neto, y con
//    el maestro aprobado propone el programa con la garantía calculada (convenios 5, 12, 13 y 14).
// 2) Arraigo municipal (97): con el cierre propio de la J55 del mes arma el lote de novedades del segundo legajo (J42).
// Nada se aplica solo: cada propuesta y cada lote los aprueba otra persona en «Aprobar todo». No liquida ni paga.
import {readSalaryBootstrap} from './native-salary-stream-model.js';
import {salaryCommand} from './native-salary-catalog-model.js';
import {ownProgramBootstrap, ownProgramCommand} from './own-payroll-program-model.js';
import {ownNoveltyBootstrap, prepareOwnNoveltyReview} from './own-payroll-novelties-model.js';
import {garantiaSalaryItems, garantiaProgram, garantiaParameters, arraigoPeople, arraigoNoveltyRows, previousMonth,
  GARANTIA_TRAMOS, GARANTIA_AGOSTO_2026, GARANTIA_AUX} from './arraigo-garantia-compose.js';

async function getJson(url) {
  const r = await fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {Accept: 'application/json'}});
  const j = await r.json().catch(() => null);
  if (!r.ok || j?.ok === false) throw Object.assign(new Error(j?.error || 'No se pudo leer.'), {status: r.status, code: j?.code});
  return j?.data ?? j;
}
async function post(url, payload) {
  const key = crypto.randomUUID();
  for (let a = 0; a < 5; a++) {
    const r = await fetch(url, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', Accept: 'application/json', 'Idempotency-Key': key}, body: JSON.stringify({operation: 'command', payload})});
    const j = await r.json().catch(() => null);
    if (/BUSY/.test(j?.code || '')) { await new Promise(z => setTimeout(z, 2000)); continue; }
    if (!r.ok || !j?.ok) throw Object.assign(new Error(j?.error || 'No se pudo registrar la propuesta.'), {code: j?.code});
    return j.data;
  }
  throw new Error('Hay otra operación en curso. Probá de nuevo en un momento.');
}
const readSalary = () => readSalaryBootstrap(async (index, snapshot) => { const q = new URLSearchParams({resource: 'stream', page: String(index)}); if (snapshot) q.set('snapshot', snapshot); return getJson('/api/internal-native-salary?' + q); });

/** Paso que falta de la garantía para `period`, con los valores que escribió la oficina. */
export async function garantiaStep(period, values) {
  const salary = await readSalary();
  const next = garantiaSalaryItems(salary.catalog.items, {period, ...values});
  const programme = ownProgramBootstrap(await getJson('/api/internal-own-payroll-program?resource=bootstrap'));
  const def = programme.program.definition; if (!def) throw new Error('No hay programa vigente.');
  if (next.report.parametersAdded || next.report.parametersClosed || next.report.definitionsAdded) {
    if (salary.proposals.some(p => p.status === 'pending')) return {step: 'wait', text: 'Hay una propuesta del maestro pendiente. Que otra persona la apruebe en «Aprobar todo» y volvé a tocar el botón.'};
    await post('/api/internal-native-salary', salaryCommand({command: 'propose', scopeVersion: salary.scopeVersion, baseVersion: salary.catalog.version, classificationVersion: salary.classification.version, proposalId: null, proposalSha256: null,
      items: next.items, reviewConfirmed: false, reason: 'Garantía provincial docente desde ' + period + ': mínimos garantizados por tramo y coeficiente neto ' + values.coefficient + ' como parámetros (antes en la planilla 195 de la oficina).'}));
    return {step: 'salary', text: 'Paso 1 de 2 listo: se propusieron ' + next.report.parametersAdded + ' parámetros y ' + next.report.definitionsAdded + ' definiciones en el maestro. Que otra persona lo apruebe; después volvé a tocar el botón.'};
  }
  if (def.rules.some(r => r.code === GARANTIA_AUX.difference && r.validUntil == null)) return {step: 'done', text: 'Listo: el maestro tiene los mínimos de ' + period + ' y el programa ya calcula la garantía. Cuando la DGE cambie el mínimo, cargá el mes nuevo acá.'};
  if (programme.proposals.some(p => p.status === 'pending' && p.baseVersion === programme.program.version)) return {step: 'wait', text: 'Hay una propuesta de programa pendiente. Que otra persona la apruebe o la descarte en «Aprobar todo».'};
  const prog = garantiaProgram(def, {period});
  await post('/api/internal-own-payroll-program', ownProgramCommand({command: 'propose', scopeVersion: programme.scopeVersion, baseVersion: programme.program.version, salaryVersion: programme.salaryCatalog.version, proposalId: null, proposalSha256: null,
    program: prog.definition, reviewConfirmed: false, reason: 'Garantía provincial docente calculada desde ' + period + ' en ' + prog.report.agreements.join('; ') + '. La novedad 195/199 del mes, si se carga, sigue mandando.'}, programme.salaryCatalog.items));
  return {step: 'program', text: 'Paso 2 de 2 listo: garantía calculada en ' + prog.report.agreements.join('; ') + '.' + (prog.report.excludedFromBase.length ? ' Fuera de la base (dependen de la garantía): ' + prog.report.excludedFromBase.join('; ') + '.' : '') + ' Que otra persona lo apruebe en «Aprobar todo».'};
}

// Recibos mensuales del mes: cierres propios (sólo la mensual) o, si el mes se liquidó en GRH, su recibo mensual.
async function monthlyStatements(period) {
  const {readOwnMonth} = await import('./sac-prepare-panel.js');
  const own = await readOwnMonth(period);
  if (own) return own.statements.filter(s => String(s.source ?? '').startsWith('cierre propio monthly'));
  const {sourceReportCatalog, payrollSourceReport} = await import('./payroll-source-report-model.js'), {grhStatementLinesExpand} = await import('./own-grh-comparison-model.js');
  const catalog = sourceReportCatalog(payrollSourceReport(await getJson('/api/internal-data?resource=payrollsourcereport')));
  const item = catalog.items.find(i => i.type === 'M' && String(i.date).slice(0, 7) === period);
  if (!item) return null;
  return grhStatementLinesExpand(await getJson('/api/internal-data?resource=owngrhstatementlines&datasetId=' + encodeURIComponent(item.datasetId ?? item.id))).statements.map(s => ({legajo: s.legajo, lines: s.lines}));
}
const merge = list => { const m = new Map(); for (const s of list) { const x = m.get(String(s.legajo)) ?? {legajo: String(s.legajo), lines: []}; x.lines.push(...s.lines); m.set(x.legajo, x); } return [...m.values()]; };

/** Arma (sin cargar) el lote del arraigo de `period`: renglones y lista para revisar. */
export async function arraigoPrepare(period, referenceDate) {
  const current = await monthlyStatements(period);
  if (!current) throw new Error('No hay cierre mensual propio de ' + period + ' (ni recibo de GRH): cerrá primero la liquidación de la J55.');
  const previous = (await monthlyStatements(previousMonth(period)).catch(() => null)) ?? [];
  const {OWN_PAYROLL_READINESS_ROSTER_URL} = await import('./own-payroll-readiness-model.js'), {AGREEMENT_BY_NAME} = await import('./docentes-enable-panel.js');
  const roster = (await getJson(OWN_PAYROLL_READINESS_ROSTER_URL)).rows ?? [];
  const boot = await getJson('/api/internal-own-payroll-novelties?resource=bootstrap'); ownNoveltyBootstrap(boot);
  const people = arraigoPeople(merge(current), roster, boot.subjects, {referenceDate, previous: merge(previous), agreementOf: r => AGREEMENT_BY_NAME[String(r.agreement ?? '').trim().toUpperCase()] ?? null});
  return {boot, people, ...arraigoNoveltyRows(people, {period})};
}

export async function arraigoLoad(period, prepared, overrides) {
  const people = prepared.people.map(p => Object.hasOwn(overrides, p.sourceLegajo) ? {...p, percentOverride: overrides[p.sourceLegajo]} : p);
  const {rows} = arraigoNoveltyRows(people, {period});
  if (!rows.length) return 0;
  const body = {command: 'prepare', periodMonth: period + '-01', payrollType: 'monthly', rows, reviewConfirmed: true};
  prepareOwnNoveltyReview(prepared.boot, body);
  const saved = await post('/api/internal-own-payroll-novelties', body), snap = saved.snapshot;
  await post('/api/internal-own-payroll-novelties', {command: 'submit', batchId: snap.id, expectedRevision: snap.revision, reasonReference: null, reviewConfirmed: true});
  return rows.length;
}

const nextMonth = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const esc = t => String(t).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);
export function mountArraigoGarantia(host) {
  if (!host || host.dataset.agMounted) return null; host.dataset.agMounted = '';
  host.className = 'mc-quick-approvals';
  const g = GARANTIA_AGOSTO_2026;
  host.innerHTML = '<header><h3>Arraigo y garantía docentes</h3><p>Antes se calculaban en Excel y se importaban como TXT. La garantía provincial (195, y 199 con 20 años o más en Jardines) la calcula el programa con los mínimos del mes; el arraigo municipal (97) sale del cierre de la J55 como lote de novedades del segundo legajo. Cada paso lo aprueba otra persona en «Aprobar todo».</p></header>'
    + '<fieldset><legend>Garantía provincial: mínimos garantizados del mes (DGE)</legend><label>Desde el mes <input type="month" data-ag-period value="' + nextMonth() + '"></label>'
    + GARANTIA_TRAMOS.map(t => ' <label>' + esc(t.label) + ' <input inputmode="decimal" data-ag-min="' + t.tramo + '" value="' + g.minimums[t.tramo] + '"></label>').join('')
    + ' <label>Coeficiente neto <input inputmode="decimal" data-ag-coef value="' + g.coefficient + '"></label><p data-ag-current></p>'
    + '<div class="mc-quick-row"><button type="button" class="button" data-ag-go>Revisar y preparar el paso que falta</button></div></fieldset>'
    + '<fieldset><legend>Arraigo municipal (97)</legend><label>Mes <input type="month" data-ag-aperiod value="' + nextMonth() + '"></label> <label>Antigüedad municipal al <input type="date" data-ag-ref value="' + new Date().getFullYear() + '-06-30"></label>'
    + '<div class="mc-quick-row"><button type="button" class="button secondary" data-ag-prep>Calcular el arraigo</button> <button type="button" class="button" data-ag-load hidden>Cargar el lote</button></div><div data-ag-review></div></fieldset>'
    + '<p role="status" aria-live="polite" data-ag-status></p>';
  const $ = s => host.querySelector('[data-ag-' + s + ']'), status = t => { $('status').textContent = t; };
  let busy = false, prepared = null;
  const guard = (btn, fn) => btn.addEventListener('click', async () => { if (busy) return; busy = true; btn.disabled = true; try { await fn(); } catch (e) { status(e.message || 'No se pudo completar el paso.'); } finally { busy = false; btn.disabled = false; } });
  guard($('go'), async () => {
    const period = $('period').value; if (!/^\d{4}-\d{2}$/.test(period)) throw new Error('Elegí el mes.');
    const values = {minimums: Object.fromEntries(GARANTIA_TRAMOS.map(t => [t.tramo, host.querySelector('[data-ag-min="' + t.tramo + '"]').value.trim().replace(',', '.')])), coefficient: $('coef').value.trim().replace(',', '.')};
    status('Leyendo el maestro y el programa…');
    const r = await garantiaStep(period, values); status(r.text);
  });
  guard($('prep'), async () => {
    const period = $('aperiod').value; if (!/^\d{4}-\d{2}$/.test(period)) throw new Error('Elegí el mes.');
    status('Leyendo el cierre de la J55, el mes anterior y el padrón…');
    prepared = await arraigoPrepare(period, $('ref').value);
    const choose = prepared.review.filter(x => x.generated && x.scalePercent != null);
    const other = prepared.review.filter(x => !(x.generated && x.scalePercent != null));
    $('review').innerHTML = (choose.length ? '<p>El porcentaje del mes anterior no coincide con la escala por los años del padrón. Elegí cuál usar:</p><table><thead><tr><th>Legajo J55</th><th>Mes anterior</th><th>Escala (padrón)</th></tr></thead><tbody>'
      + choose.map(x => '<tr><td>' + esc(x.legajo) + '</td><td><label><input type="radio" name="ag-' + esc(x.legajo) + '" value="' + x.previousPercent + '" checked> ' + x.previousPercent + ' %</label></td><td><label><input type="radio" name="ag-' + esc(x.legajo) + '" value="' + x.scalePercent + '"> ' + x.scalePercent + ' %</label></td></tr>').join('') + '</tbody></table>' : '')
      + (other.length ? '<p>Sin renglón (revisar):</p><ul>' + other.map(x => '<li>Legajo ' + esc(x.legajo) + ': ' + esc(x.reason) + '</li>').join('') + '</ul>' : '');
    $('load').hidden = !prepared.rows.length;
    status(prepared.rows.length + ' renglones de arraigo calculados para ' + period + '. Revisá la lista y tocá «Cargar el lote».');
  });
  guard($('load'), async () => {
    if (!prepared) return;
    const overrides = {}; for (const i of host.querySelectorAll('[data-ag-review] input[type=radio]:checked')) overrides[i.name.slice(3)] = Number(i.value);
    const n = await arraigoLoad($('aperiod').value, prepared, overrides);
    $('load').hidden = true; prepared = null;
    status(n ? 'Lote de arraigo con ' + n + ' renglones enviado; otra persona lo aprueba en «Aprobar todo».' : 'Nadie tiene arraigo positivo: no hace falta lote.');
  });
  // Valores vigentes del maestro para el mes elegido (si los hay), para no tipearlos de nuevo.
  const show = async () => { try { const s = await readSalary(); const p = garantiaParameters(s.catalog.items, $('period').value); const known = GARANTIA_TRAMOS.filter(t => p.minimums[t.tramo]);
    for (const t of known) host.querySelector('[data-ag-min="' + t.tramo + '"]').value = p.minimums[t.tramo].value; if (p.coefficient) $('coef').value = p.coefficient.value;
    $('current').textContent = known.length ? 'En el maestro: mínimos vigentes desde ' + p.minimums['1'].validFrom + '. Si la DGE los cambió, corregilos y tocá el botón.' : 'El maestro todavía no tiene mínimos de garantía: se muestran los de agosto de 2026 (planilla de la oficina); corregilos con los del mes.'; } catch { /* sin permiso de lectura: se tipean */ } };
  $('period').addEventListener('change', show); show();
  return host;
}

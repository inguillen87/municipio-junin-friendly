// «Arraigo y garantía docentes»: lo que la oficina calculaba en Excel e importaba como TXT de 18 posiciones.
// 1) Garantía provincial (195/199): propone en el maestro los mínimos garantizados del mes y el coeficiente neto, y con
//    el maestro aprobado propone el programa con la garantía calculada (convenios 5, 12, 13 y 14).
// 2) Arraigo municipal (97): con el cierre propio de la J55 del mes arma el lote de novedades del segundo legajo (J42).
// Nada se aplica solo: cada propuesta y cada lote los aprueba otra persona en «Aprobar todo». No liquida ni paga.
import {readSalaryBootstrap} from './native-salary-stream-model.js';
import {salaryCommand} from './native-salary-catalog-model.js';
import {ownProgramBootstrap, ownProgramCommand} from './own-payroll-program-model.js';
import {ownNoveltyBootstrap, prepareOwnNoveltyReview} from './own-payroll-novelties-model.js';
import {postOwnProgramCommand, ownProgramSender} from './own-program-proposal-parts.js';
import {cardWhat, plainError, loadedNoveltyLot, NEXT_APPROVE, cardOutcome} from './card-plain.js';
import {garantiaSalaryItems, garantiaProgram, garantiaUpgrade, garantiaParameters, arraigoPeople, arraigoNoveltyRows, previousMonth,
  GARANTIA_TRAMOS, GARANTIA_NOVIEMBRE_2026, GARANTIA_AUX} from './arraigo-garantia-compose.js';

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
    if (!r.ok || !j?.ok) throw Object.assign(new Error(typeof j?.error === 'string' ? j.error : r.status === 413 ? 'El envío es demasiado grande para registrarlo de una vez.' : 'No se pudo registrar la propuesta.'), {code: j?.code});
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
    if (salary.proposals.some(p => p.status === 'pending')) return {step: 'wait', again: true, text: 'los mínimos del maestro salarial ya están preparados y esperan aprobación.'};
    await post('/api/internal-native-salary', salaryCommand({command: 'propose', scopeVersion: salary.scopeVersion, baseVersion: salary.catalog.version, classificationVersion: salary.classification.version, proposalId: null, proposalSha256: null,
      items: next.items, reviewConfirmed: false, reason: 'Garantía provincial docente desde ' + period + ': mínimos garantizados por tramo y coeficiente neto ' + values.coefficient + ' como parámetros (antes en la planilla 195 de la oficina).'}));
    return {step: 'salary', text: 'paso 1 de 2: se prepararon ' + next.report.parametersAdded + ' mínimos y coeficientes y ' + next.report.definitionsAdded + ' conceptos en el maestro salarial.'};
  }
  const guard = garantiaUpgrade(def);
  if (guard.changed.length) {
    if (programme.proposals.some(p => p.status === 'pending' && p.baseVersion === programme.program.version)) return {step: 'wait', text: 'la corrección de la garantía ya está preparada y espera aprobación.'};
    await postOwnProgramCommand(ownProgramCommand({command: 'propose', scopeVersion: programme.scopeVersion, baseVersion: programme.program.version, salaryVersion: programme.salaryCatalog.version, proposalId: null, proposalSha256: null,
      program: guard.definition, reviewConfirmed: false, reason: ('Garantía provincial docente al día: la novedad fija 195/199 de la persona manda (cero = no le corresponde) y la J42 deja de sumar el ítem aula, como paga la oficina desde noviembre de 2026. Cambios: ' + guard.changed.join('; ')).slice(0, 900) + '.'}, programme.salaryCatalog.items), {send: ownProgramSender()});
    return {step: 'program', text: 'se preparó la puesta al día de la garantía (novedad fija por persona y bruto sin ítem aula). Falta que otra persona la apruebe.'};
  }
  if (def.rules.some(r => r.code === GARANTIA_AUX.difference && r.validUntil == null)) return {step: 'done', text: 'al día: el maestro tiene los mínimos de ' + period + ' y las reglas ya calculan la garantía. Cuando la DGE cambie el mínimo, cargá el mes nuevo acá.'};
  if (programme.proposals.some(p => p.status === 'pending' && p.baseVersion === programme.program.version)) return {step: 'wait', text: 'la regla de la garantía ya está preparada y espera aprobación.'};
  const prog = garantiaProgram(def, {period});
  // El programa completo supera lo que admite un solo envío: va por partes cuando hace falta (igual que «Preparar diciembre»).
  await postOwnProgramCommand(ownProgramCommand({command: 'propose', scopeVersion: programme.scopeVersion, baseVersion: programme.program.version, salaryVersion: programme.salaryCatalog.version, proposalId: null, proposalSha256: null,
    program: prog.definition, reviewConfirmed: false, reason: 'Garantía provincial docente calculada desde ' + period + ' en ' + prog.report.agreements.join('; ') + '. La novedad 195/199 del mes, si se carga, sigue mandando.'}, programme.salaryCatalog.items), {send: ownProgramSender()});
  return {step: 'program', text: 'paso 2 de 2: se preparó la regla que calcula la garantía en ' + prog.report.agreements.join('; ') + '.' + (prog.report.excludedFromBase.length ? ' Fuera de la base (dependen de la garantía): ' + prog.report.excludedFromBase.join('; ') + '.' : '')};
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
  host.className = 'mc-quick-approvals'; host.dataset.cardRole = 'preparar';
  const g = GARANTIA_NOVIEMBRE_2026;
  host.innerHTML = '<header><span class="mc-card-role">Para quien prepara · lo aprueba otra persona</span><h3>Arraigo y garantía docentes</h3>' + cardWhat({
      sirve: 'Para pagar a los docentes la garantía provincial (195, y 199 con 20 años o más en Jardines) y el arraigo municipal (97) sin la planilla de Excel ni el archivo TXT de antes.',
      hace: 'En orden, lo que falte: 1) guarda los mínimos garantizados del mes (DGE) en el maestro salarial; 2) prepara la regla que calcula la garantía; 3) con el cierre de la J55 del mes, calcula el arraigo y carga las novedades del segundo legajo (J42). Si el porcentaje de arraigo de alguien no coincide con su antigüedad, te pide elegir antes de cargar. No liquida ni paga nada.',
      impacta: 'En el recibo de los docentes de los convenios 5, 12, 13 y 14 (garantía) y en el segundo legajo J42 de Jardines (arraigo 97).',
      sigue: 'Otra persona revisa y aprueba cada paso en «Para aprobar». Si falta otro paso, volvé a tocar este botón después de la aprobación.'})
    + '</header><fieldset><legend>Datos de la garantía provincial: mínimos garantizados del mes (DGE)</legend><label>Desde el mes <input type="month" data-ag-period value="' + nextMonth() + '"></label>'
    + GARANTIA_TRAMOS.map(t => ' <label>' + esc(t.label) + ' <input inputmode="decimal" data-ag-min="' + t.tramo + '" value="' + g.minimums[t.tramo] + '"></label>').join('')
    + ' <label>Coeficiente neto <input inputmode="decimal" data-ag-coef value="' + g.coefficient + '"></label><p data-ag-current></p></fieldset>'
    + '<fieldset><legend>Datos del arraigo municipal (97)</legend><label>Mes <input type="month" data-ag-aperiod value="' + nextMonth() + '"></label> <label>Antigüedad municipal al <input type="date" data-ag-ref value="' + new Date().getFullYear() + '-06-30"></label><div data-ag-review></div></fieldset>'
    + '<div class="mc-quick-row"><button type="button" class="button mc-big-action" data-ag-go>Preparar arraigo y garantía docentes</button></div>'
    + '<p class="mc-big-status" role="status" aria-live="polite" data-ag-status>Revisá los datos de arriba y tocá el botón: prepara lo que falte y te dice qué sigue.</p>';
  const $ = s => host.querySelector('[data-ag-' + s + ']'), status = t => { $('status').textContent = t; };
  // Lista de porcentajes ya mostrada para elegir: con el mismo mes y fecha, el segundo toque carga lo elegido.
  let busy = false, shown = null;
  async function garantia() {
    const period = $('period').value; if (!/^\d{4}-\d{2}$/.test(period)) return {text: 'Garantía: falta elegir «Desde el mes».'};
    const values = {minimums: Object.fromEntries(GARANTIA_TRAMOS.map(t => [t.tramo, host.querySelector('[data-ag-min="' + t.tramo + '"]').value.trim().replace(',', '.')])), coefficient: $('coef').value.trim().replace(',', '.')};
    status('Garantía: leyendo el maestro salarial y las reglas…');
    try {
      const r = await garantiaStep(period, values);
      return {proposed: r.step === 'salary' || r.step === 'program', waiting: r.step === 'wait', again: r.step === 'salary' || r.again === true, text: 'Garantía: ' + r.text};
    } catch (e) { return {text: 'Garantía: ' + plainError(e, 'preparar la garantía')}; }
  }
  async function arraigo() {
    const period = $('aperiod').value, ref = $('ref').value; if (!/^\d{4}-\d{2}$/.test(period)) return {text: 'Arraigo: falta elegir el mes.'};
    try {
      status('Arraigo: revisando si el lote de ' + period + ' ya está cargado…');
      const boot = await getJson('/api/internal-own-payroll-novelties?resource=bootstrap'); ownNoveltyBootstrap(boot);
      const already = await loadedNoveltyLot(getJson, boot, {periodMonth: period + '-01', payrollType: 'monthly', match: v => String(v.conceptSourceId) === '97' && String(v.observation ?? '').startsWith('Arraigo municipal ' + period)});
      if (already) { $('review').replaceChildren(); shown = null; return {waiting: already === 'submitted', text: 'Arraigo: el lote de ' + period + ' ya estaba cargado' + (already === 'approved' ? ' y aprobado.' : ' y espera aprobación.')}; }
      status('Arraigo: leyendo el cierre de la J55, el mes anterior y el padrón…');
      let prepared;
      try { prepared = await arraigoPrepare(period, ref); }
      catch (e) { if (/No hay cierre mensual propio/.test(e.message || '')) return {text: 'Arraigo: todavía no se puede calcular ' + period + ': falta cerrar la liquidación de la J55 de ese mes. Volvé a tocar el botón cuando esté cerrada.'}; throw e; }
      const choose = prepared.review.filter(x => x.generated && x.scalePercent != null);
      const other = prepared.review.filter(x => !(x.generated && x.scalePercent != null));
      const key = period + '|' + ref + '|' + choose.map(x => x.legajo).join(',');
      if (choose.length && shown !== key) {
        $('review').innerHTML = '<p><strong>Elegí el porcentaje de arraigo de estas personas:</strong> el del mes anterior no coincide con el que corresponde por los años del padrón.</p><table><thead><tr><th>Legajo J55</th><th>Mes anterior</th><th>Por antigüedad (padrón)</th></tr></thead><tbody>'
          + choose.map(x => '<tr><td>' + esc(x.legajo) + '</td><td><label><input type="radio" name="ag-' + esc(x.legajo) + '" value="' + x.previousPercent + '" checked> ' + x.previousPercent + ' %</label></td><td><label><input type="radio" name="ag-' + esc(x.legajo) + '" value="' + x.scalePercent + '"> ' + x.scalePercent + ' %</label></td></tr>').join('') + '</tbody></table>'
          + (other.length ? '<p>Sin arraigo (revisar):</p><ul>' + other.map(x => '<li>Legajo ' + esc(x.legajo) + ': ' + esc(x.reason) + '</li>').join('') + '</ul>' : '');
        shown = key;
        return {choose: true, text: 'Arraigo: falta tu decisión. ' + choose.length + ' persona(s) tienen dos porcentajes posibles: elegí en la lista de arriba y volvé a tocar el botón para cargar el lote.'};
      }
      const overrides = {}; for (const i of host.querySelectorAll('[data-ag-review] input[type=radio]:checked')) overrides[i.name.slice(3)] = Number(i.value);
      status('Arraigo: cargando el lote de ' + period + '…');
      const n = await arraigoLoad(period, prepared, overrides);
      shown = null;
      $('review').innerHTML = other.length ? '<p>Sin arraigo (revisar):</p><ul>' + other.map(x => '<li>Legajo ' + esc(x.legajo) + ': ' + esc(x.reason) + '</li>').join('') + '</ul>' : '';
      return {proposed: n > 0, text: n ? 'Arraigo: se cargó el lote de ' + period + ' con ' + n + ' renglones.' : 'Arraigo: nadie tiene arraigo positivo en ' + period + ': no hace falta lote.'};
    } catch (e) { return {text: 'Arraigo: ' + plainError(e, 'preparar el arraigo')}; }
  }
  $('go').addEventListener('click', async () => {
    if (busy) return; busy = true; $('go').disabled = true;
    try {
      const a = await garantia(), b = await arraigo();
      const anything = a.proposed || b.proposed, waiting = a.waiting || b.waiting;
      const next = b.choose ? '' : anything || waiting ? ' ' + NEXT_APPROVE + (a.again ? ' Después volvé a tocar este botón para el paso siguiente.' : '')
        : /No se pudo|todavía no|falta/.test(a.text + b.text) ? '' : ' No falta nada: ya se puede calcular.';
      cardOutcome(status, (b.choose ? 'Falta tu decisión. ' : anything ? 'Listo. ' : waiting ? 'Esperando aprobación. ' : '') + a.text + ' ' + b.text + next);
    } finally { busy = false; $('go').disabled = false; }
  });
  // Valores vigentes del maestro para el mes elegido (si los hay), para no tipearlos de nuevo.
  const show = async () => { try { const s = await readSalary(); const p = garantiaParameters(s.catalog.items, $('period').value); const known = GARANTIA_TRAMOS.filter(t => p.minimums[t.tramo]);
    for (const t of known) host.querySelector('[data-ag-min="' + t.tramo + '"]').value = p.minimums[t.tramo].value; if (p.coefficient) $('coef').value = p.coefficient.value;
    $('current').textContent = known.length ? 'En el maestro: mínimos vigentes desde ' + p.minimums['1'].validFrom + '. Si la DGE los cambió, corregilos y tocá el botón.' : 'El maestro todavía no tiene mínimos de garantía: se muestran los de agosto de 2026 (planilla de la oficina); corregilos con los del mes.'; } catch { /* sin permiso de lectura: se tipean */ } };
  $('period').addEventListener('change', show); show();
  return host;
}

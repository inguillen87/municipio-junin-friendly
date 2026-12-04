// «Habilitar convenios docentes» (5, 12, 13 y 14): un botón que hace el paso que falta, en orden.
// 1) Propone en el maestro los importes docentes y las definiciones de conceptos que faltan.
// 2) Cuando el maestro está aprobado, propone el programa con las reglas docentes verificadas contra GRH.
// Nada se aplica solo: cada propuesta la aprueba otra persona en «Aprobar todo». No liquida ni paga.
import {postOwnProgramCommand, ownProgramSender} from './own-program-proposal-parts.js';
import {readSalaryBootstrap} from './native-salary-stream-model.js';
import {salaryCommand, salaryRowKey} from './native-salary-catalog-model.js';
import {ownProgramBootstrap, ownProgramCommand} from './own-payroll-program-model.js';
import {sourceReportCatalog, payrollSourceReport} from './payroll-source-report-model.js';
import {grhStatementLinesExpand} from './own-grh-comparison-model.js';
import {ownNoveltyBootstrap} from './own-payroll-novelties-model.js';
import {salaryNativeBootstrap, salaryNativeDraft, prepareSalaryNative} from './own-contract-salary-conditions-native-model.js';
import {seniorityBootstrap, prepareSeniority} from './own-salary-seniority-model.js';
import {workingTimeBootstrap, prepareWorkingTime} from './own-contract-working-time-model.js';
import {buildSac} from './sac-program-compose.js';
import {fixedEmployeesBatch, fixedList} from './payroll-fixed-novelties-model.js';
import {pendingRuleFixes, pendingBindingFixes, applyRuleFixes} from './program-rule-fixes.js';
import {docentesRowEmissionMissing, withDocentesRowEmission} from './docentes-row-emission.js';
import {sourceCoverageProgramHistory} from './own-payroll-source-coverage.js';

const AGREEMENTS = ['5', '12', '13', '14'];
const SAC_AGREEMENTS = ['1', '2', '4', '6', '7', '11', '5', '12', '13', '14'];
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
async function sha256(text) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), b => b.toString(16).padStart(2, '0')).join(''); }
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

/** Estado: qué falta (maestro, programa o nada) y si hay propuestas pendientes. */
export async function docentesState(delta) {
  const salary = await readSalary();
  const have = new Set(salary.catalog.items.map(salaryRowKey));
  const missing = delta.catalog.filter(x => !have.has(salaryRowKey(x)));
  // Aguinaldo: concepto 3 en el maestro para cada convenio con reglas mensuales propias que todavía no lo tenga.
  const act = x => x.validFrom <= '2026-11' && (x.validUntil === null || x.validUntil >= '2026-11');
  for (const a of SAC_AGREEMENTS) {
    if (salary.catalog.items.some(x => x.agreementCode === a && x.kind === 'concept' && x.code === '3' && (x.validUntil === null || x.validUntil >= '2026-12')) || missing.some(x => x.agreementCode === a && x.kind === 'concept' && x.code === '3')) continue;
    const t = salary.catalog.items.find(x => x.agreementCode === a && x.kind === 'concept' && x.code === '1' && act(x)) ?? missing.find(x => x.agreementCode === a && x.kind === 'concept' && x.code === '1');
    if (t) missing.push({...structuredClone(t), code: '3', unit: 'days', label: 'S.A.C. (AGUINALDO)', nature: 'remuneration', value: null, validFrom: '2026-12', validUntil: null, ruleReference: 'Aguinaldo: mejor remuneración del semestre / 360 × días (GRH concepto 3).'});
  }
  const salaryPending = salary.proposals.some(p => p.status === 'pending');
  const programme = ownProgramBootstrap(await getJson('/api/internal-own-payroll-program?resource=bootstrap'));
  const def = programme.program.definition;
  const present = AGREEMENTS.filter(a => def?.rules.some(r => r.agreementCode === a));
  // Una propuesta pendiente armada sobre otra versión del programa ya no se puede aprobar: no bloquea.
  const programPending = programme.proposals.some(p => p.status === 'pending' && p.baseVersion === programme.program.version);
  const sacMissing = SAC_AGREEMENTS.filter(a => !def?.rules.some(r => r.agreementCode === a && r.liquidationTypes.includes('sac')));
  const fixesPending = present.length === AGREEMENTS.length ? [...pendingRuleFixes(def, delta.fixes), ...pendingBindingFixes(def, delta.fixBindings)] : [];
  // Sin política de emisión de renglones vigente para su convenio, la base rechaza la corrida entera (12, 13 y 14).
  const rowEmissionPending = present.length === AGREEMENTS.length ? docentesRowEmissionMissing(def).map(p => p.agreementCode + '/' + p.conceptCode) : [];
  return {salary, programme, missing, salaryPending, programPending, present, sacMissing, fixesPending, rowEmissionPending};
}

export async function proposeSalary(state) {
  const {salary, missing} = state;
  if (!missing.length) return null;
  const payload = salaryCommand({command: 'propose', scopeVersion: salary.scopeVersion, baseVersion: salary.catalog.version, classificationVersion: salary.classification.version, proposalId: null, proposalSha256: null,
    items: [...salary.catalog.items, ...missing], reviewConfirmed: false,
    reason: 'Convenios docentes 5, 12, 13 y 14 desde noviembre 2026 y aguinaldo (concepto 3) desde diciembre: importes de catego de GRH (adicional docente SUEL_10, jornada completa GARA_10, adicional directivo ADIC_10) y definiciones de sus conceptos. Verificado contra GRH noviembre.'});
  return post('/api/internal-native-salary', payload);
}

export async function proposeProgram(state, delta) {
  const {programme} = state;
  const live = programme.program.definition;
  if (!live) throw new Error('No hay programa vigente.');
  let def = structuredClone(live);
  const withTeachers = AGREEMENTS.every(a => live.rules.some(r => r.agreementCode === a));
  if (!withTeachers) {
    if (AGREEMENTS.some(a => live.rules.some(r => r.agreementCode === a))) throw new Error('El programa tiene sólo algunos convenios docentes; revisalo antes de agregar el resto.');
    const template = await sha256(live.rules.filter(r => r.agreementCode === '6').map(canon).sort().join('\n'));
    if (template !== delta.templateSha256) throw new Error('Cambiaron las reglas del convenio 1/6 desde que se armó el paquete docente. Hay que regenerarlo antes de proponer.');
    for (const [k, rows] of Object.entries(delta.collections)) { if (!rows.length) continue; def[k] = [...(def[k] ?? []), ...structuredClone(rows)]; }
    def.periodParticipation = {...def.periodParticipation, treatments: [...def.periodParticipation.treatments, ...structuredClone(delta.treatments)]};
  }
  const sac = SAC_AGREEMENTS.filter(a => def.rules.some(r => r.agreementCode === a && r.liquidationTypes.includes('monthly')) && !def.rules.some(r => r.agreementCode === a && r.liquidationTypes.includes('sac')));
  if (sac.length) def = buildSac(def, sac).d;
  // Correcciones desde diciembre (C13 presentismo por inasistencias, C14 antigüedad «hasta N años» como GRH).
  let fixed = withTeachers ? applyRuleFixes(def, delta.fixes ?? [], {bindings: delta.fixBindings ?? [], coverage: delta.fixCoverage ?? []}) : {def, applied: []};
  // Una corrección que necesita sumar una fuente a la cobertura de un mes ya aprobado no puede ir en este programa
  // (la cobertura aprobada no se reescribe): se posterga y el resto sigue, para no frenar el cálculo de noviembre.
  const deferred = [];
  if (withTeachers && (delta.fixCoverage ?? []).length) {
    try { sourceCoverageProgramHistory(live, fixed.def); } catch {
      const keys = new Set((delta.fixCoverage ?? []).flatMap(c => c.nativeInput.bindingKeys));
      const uses = f => [...keys].some(k => JSON.stringify(f.expression ?? f).includes('"' + k + '"'));
      for (const f of (delta.fixes ?? []).filter(uses)) deferred.push(f.agreementCode + '/' + f.code);
      fixed = applyRuleFixes(def, (delta.fixes ?? []).filter(f => !uses(f)), {bindings: (delta.fixBindings ?? []).filter(b => !keys.has(b.key)), coverage: []});
    }
  }
  def = fixed.def;
  // Emisión de renglones 302/306 de los convenios docentes (falta en el paquete original): sin ella no se pueden calcular.
  const emission = withDocentesRowEmission(def);
  def = emission.def;
  if (withTeachers && !sac.length && !fixed.applied.length && !emission.added.length) throw new Error(deferred.length ? 'El programa ya tiene los convenios docentes y el aguinaldo. Queda postergada la corrección ' + deferred.join(', ') + ' (seguro mutual una vez por persona): cambia la cobertura de un mes ya aprobado y se incorpora con la próxima versión.' : 'El programa ya tiene los convenios docentes, el aguinaldo y las correcciones.');
  const payload = ownProgramCommand({command: 'propose', scopeVersion: programme.scopeVersion, baseVersion: programme.program.version, salaryVersion: programme.salaryCatalog.version, proposalId: null, proposalSha256: null, program: def, reviewConfirmed: false,
    reason: withTeachers && !sac.length && !fixed.applied.length
      ? 'Convenios docentes: emisión en el recibo de las asignaciones 302 y 306 desde noviembre 2026 (' + emission.added.join(', ') + '), igual que 1, 4 y 6: se omite el renglón con 14 días o menos o sin cantidad. Sin esta política la base rechaza el cálculo de los convenios 12, 13 y 14.'
      : withTeachers && !sac.length
      ? 'Correcciones docentes desde diciembre 2026: C13 presentismo según inasistencias (como 12 y 14); C14 antigüedad con la tabla leída «hasta N años» como GRH (6 años = 45 %). Noviembre no cambia.'
        + (emission.added.length ? ' Además, emisión en el recibo de las asignaciones 302 y 306 desde noviembre 2026 (' + emission.added.join(', ') + '), igual que 1, 4 y 6.' : '')
      : 'Convenios docentes 5, 12, 13 y 14 desde noviembre 2026 con las fórmulas de GRH (codliq 29/11) y aguinaldo desde diciembre (GRH tipo S). Laboratorio: C5 163/164 idénticos, C12 idéntico; aguinaldo docente verificado contra junio.'}, programme.salaryCatalog.items);
  // Con todos los convenios el programa supera los 4 MiB de un único envío: va por partes (308) cuando hace falta.
  const receipt = await postOwnProgramCommand(payload, {send: ownProgramSender()});
  return {receipt, applied: fixed.applied, emission: emission.added, deferred, sac};
}

const PERIOD = '2026-11', PREV = '2026-10', AS_OF = '2026-11-30';
async function postTo(url, body) {
  const key = crypto.randomUUID();
  for (let a = 0; a < 5; a++) {
    const headers = {'Content-Type': 'application/json', Accept: 'application/json'}; if (body.operation === 'command') headers['Idempotency-Key'] = key;
    const r = await fetch(url, {method: 'POST', credentials: 'same-origin', headers, body: JSON.stringify(body)});
    const j = await r.json().catch(() => null);
    if (/BUSY/.test(j?.code || '')) { await new Promise(z => setTimeout(z, 2000)); continue; }
    if (!r.ok || !j?.ok) throw Object.assign(new Error(j?.error || 'No se pudo registrar.'), {code: j?.code});
    return j.data;
  }
  throw new Error('Hay otra operación en curso. Probá de nuevo en un momento.');
}
/** Personas de los convenios docentes según el recibo de GRH de noviembre, con su contrato de MuniControl. */
// Nombre del convenio en el padrón propio -> código de convenio (tabla convenio de GRH).
export const AGREEMENT_BY_NAME = Object.freeze({'PERSONAL DE JARDINES MATERNALES': '5', 'HORAS CATEDRAS DEP': '12', 'HS CATEDRAS CULT': '13', 'ORQUESTAS INFANTILES': '14'});
export async function docentesPeople() {
  const {OWN_PAYROLL_READINESS_ROSTER_URL} = await import('./own-payroll-readiness-model.js');
  const roster = await getJson(OWN_PAYROLL_READINESS_ROSTER_URL);
  const catalog = sourceReportCatalog(payrollSourceReport(await getJson('/api/internal-data?resource=payrollsourcereport')));
  const item = catalog.items.find(i => i.type === 'M' && String(i.date).slice(0, 7) === PERIOD);
  if (!item) throw new Error('No está incorporado el recibo mensual de GRH de noviembre.');
  const grh = grhStatementLinesExpand(await getJson('/api/internal-data?resource=owngrhstatementlines&datasetId=' + encodeURIComponent(item.datasetId ?? item.id)));
  const teacher = new Set(grh.statements.filter(st => st.lines.some(l => String(l.code) === '19')).map(st => String(st.legajo)));
  const people = [];
  for (const r of roster.rows ?? []) {
    const a = AGREEMENT_BY_NAME[String(r.agreement ?? '').trim().toUpperCase()];
    if (!a || r.status !== 'active') continue;
    people.push({contractId: r.contractId, legajo: String(r.legajo), agreementCode: a, teacher: teacher.has(String(r.legajo))});
  }
  return {people, missing: []};
}
/** Antigüedad, jornada y condiciones docentes de noviembre (copia de octubre + marca docente según GRH). */
export async function proposeFacts(onProgress = () => {}) {
  const {people, missing} = await docentesPeople();
  const out = {conditions: 0, seniority: 0, workingTime: 0, skipped: [], missing};
  // Condiciones nativas: una propuesta por convenio.
  for (const a of AGREEMENTS) {
    const group = people.filter(p => p.agreementCode === a); if (!group.length) continue;
    const contractIds = group.map(p => p.contractId.toLowerCase()).sort();
    const b = salaryNativeBootstrap(await postTo('/api/internal-own-contract-salary-conditions-native', {operation: 'bootstrap', payload: {period: PERIOD, contractIds}}));
    if (b.proposals.some(p => p.status === 'pending' && [...(p.contractIds ?? [])].some(id => contractIds.includes(String(id).toLowerCase())))) { out.skipped.push('condiciones C' + a + ' (pendiente)'); continue; }
    const teacher = new Map(group.map(p => [p.contractId.toLowerCase(), p.teacher]));
    const items = salaryNativeDraft(b).map(x => ({...x, definition: {teacherPayEnabled: teacher.get(x.contractId.toLowerCase()) === true, teacherReferenceAmount: null, housingHigherDedicationPayEnabled: false, payrollMonthBaseDays: '30', asOfDate: AS_OF,
      documentReference: 'Convenio ' + a + ' según GRH noviembre 2026: pago docente ' + (teacher.get(x.contractId.toLowerCase()) ? 'sí' : 'no') + ' (concepto 19); base 30 días.'}}));
    try { await postTo('/api/internal-own-contract-salary-conditions-native', {operation: 'command', payload: prepareSalaryNative(b, items, 'Condiciones docentes de noviembre 2026 del convenio ' + a + ' según el recibo de GRH.')}); out.conditions += items.length; }
    catch (e) { if (!/sin cambios|no contiene cambios/i.test(e.message)) throw e; }
  }
  // Antigüedad y jornada: una propuesta por contrato, copiando octubre.
  let n = 0;
  for (const p of people) {
    onProgress(++n, people.length);
    for (const [kind, url, boot, prepare] of [['seniority', '/api/internal-own-salary-seniority', seniorityBootstrap, prepareSeniority], ['workingTime', '/api/internal-own-contract-working-time', workingTimeBootstrap, prepareWorkingTime]]) {
      const q = per => url + '?' + new URLSearchParams({resource: 'bootstrap', contractId: p.contractId, period: per});
      const now = boot(await getJson(q(PERIOD)));
      if (now.configuration.definition || now.proposals.some(x => x.status === 'pending')) continue;
      const prev = boot(await getJson(q(PREV))).configuration.definition;
      if (!prev) { out.skipped.push(p.legajo + ' sin ' + (kind === 'seniority' ? 'antigüedad' : 'jornada') + ' de octubre'); continue; }
      let def;
      if (kind === 'seniority') {
        let years = Number(prev.years), months = prev.months === null ? null : Number(prev.months) + 1;
        if (months === 12) { years += 1; months = 0; }
        def = {years: String(years), months: months === null ? null : String(months), asOfDate: AS_OF, documentReference: 'Noviembre 2026: antigüedad de octubre más un mes (GRH).'};
      } else def = {dailyHours: prev.dailyHours, monthlyHours: prev.monthlyHours, asOfDate: AS_OF, documentReference: 'Noviembre 2026: misma jornada aprobada en octubre.'};
      await postTo(url, {operation: 'command', payload: prepare(now, def, 'Convenio ' + p.agreementCode + ': hechos de noviembre 2026 copiados de octubre para liquidar en MuniControl.')});
      out[kind]++;
    }
  }
  return out;
}


// Seguro mutual (606): GRH lo cobra una vez por persona. Quien tiene un contrato en Orquestas Infantiles (14) y otro activo
// en un convenio docente que ya lo cobra (5, 12 o 13) lleva en el contrato del 14 la novedad fija 901000606 (indicador,
// sin importe). Se detecta por CUIL en el padrón propio; cada novedad queda pendiente para que otra persona la apruebe.
const MUTUAL_CODE = '901000606', FIXED_URL = '/api/internal-payroll-fixed-novelties';
export function mutualCandidates(rows) {
  const active = (rows ?? []).filter(r => r.status === 'active' && (r.cuil || r.dni));
  const byPerson = new Map();
  for (const r of active) { const k = String(r.cuil || r.dni); byPerson.set(k, [...(byPerson.get(k) ?? []), r]); }
  const out = [];
  for (const list of byPerson.values()) {
    const code = r => AGREEMENT_BY_NAME[String(r.agreement ?? '').trim().toUpperCase()];
    const pays = list.some(r => ['5', '12', '13'].includes(code(r)));
    if (pays) for (const r of list) if (code(r) === '14') out.push({contractId: String(r.contractId).toLowerCase(), legajo: String(r.legajo)});
  }
  return out.sort((a, b) => a.legajo < b.legajo ? -1 : 1);
}
export async function proposeMutualMarks(period = '2026-12') {
  const {OWN_PAYROLL_READINESS_ROSTER_URL} = await import('./own-payroll-readiness-model.js');
  const cands = mutualCandidates((await getJson(OWN_PAYROLL_READINESS_ROSTER_URL)).rows);
  const out = {proposed: [], already: [], failed: []};
  if (!cands.length) return out;
  const raw = async url => { const r = await fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {Accept: 'application/json'}}); const j = await r.json().catch(() => null); if (!r.ok || j?.ok !== true) throw new Error(j?.error || 'No se pudieron leer las novedades fijas.'); return j; };
  const existing = fixedList(await raw(FIXED_URL + '?' + new URLSearchParams({resource: 'list', periodMonth: period + '-01'})), period + '-01');
  // Marcado, aprobado o pendiente: no se vuelve a proponer.
  const has = new Set(existing.rows.filter(x => [x.approved, x.latest].some(p => p?.values?.conceptSourceId === MUTUAL_CODE)).map(x => x.subject.contractId.toLowerCase()));
  const todo = cands.filter(c => { if (has.has(c.contractId)) { out.already.push(c.legajo); return false; } return true; });
  if (!todo.length) return out;
  const batch = fixedEmployeesBatch(await raw(FIXED_URL + '?' + new URLSearchParams({resource: 'employees', contracts: todo.map(c => c.contractId).join(',')})), todo.map(c => c.contractId));
  for (const row of batch.rows) {
    const c = todo.find(x => x.contractId === row.contractId);
    if (!row.ok) { out.failed.push(c.legajo + ': ' + row.error); continue; }
    const sub = row.subject;
    const payload = {recordId: null, expectedVersion: 0, contractId: sub.contractId, legajo: sub.legajo, identityToken: sub.identityToken, operation: 'set',
      values: {conceptSourceId: MUTUAL_CODE, costCenterSourceId: null, payrollType: 'monthly', quantityDecimal: '1', amountCents: null, forced: false, forcedReason: null,
        legalInstrument: 'Seguro mutual (606) una vez por persona: ya lo paga en su otro contrato docente, como en GRH.', validFrom: period + '-01', validTo: null},
      reason: 'Indicador 901000606 en el contrato de Orquestas Infantiles: la persona ya paga el seguro mutual en otro contrato.'};
    const key = crypto.randomUUID();
    try {
      const r = await fetch(FIXED_URL, {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', Accept: 'application/json', 'Idempotency-Key': key}, body: JSON.stringify({command: 'propose', payload})});
      const j = await r.json().catch(() => null);
      if (!r.ok || j?.ok === false) out.failed.push(c.legajo + ': ' + (j?.error || 'no se registró')); else out.proposed.push(c.legajo);
    } catch (e) { out.failed.push(c.legajo + ': ' + e.message); }
  }
  return out;
}

export function mountDocentesEnable(host) {
  if (!host || host.dataset.docMounted) return null; host.dataset.docMounted = '';
  host.className = 'mc-quick-approvals'; host.dataset.cardRole = 'preparar';
  host.innerHTML = '<header><span class="mc-card-role">Para quien prepara · lo aprueba otra persona</span><h3>Habilitar docentes y aguinaldo</h3><p>Prepara lo que falta para liquidar los convenios 5, 12, 13 y 14 y el aguinaldo de todos los convenios en MuniControl. Cada paso queda pendiente hasta que otra persona lo apruebe en «Aprobar todo».</p></header>'
    + '<div class="mc-quick-row"><button type="button" class="button" data-doc-go>Preparar docentes y aguinaldo</button> <button type="button" class="button secondary" data-doc-facts>Preparar antigüedad, jornada y marca docente de noviembre</button></div><p role="status" aria-live="polite" data-doc-status></p>';
  const $ = s => host.querySelector('[data-doc-' + s + ']');
  const status = t => { $('status').textContent = t; };
  let busy = false;
  $('go').addEventListener('click', async () => {
    if (busy) return; busy = true; $('go').disabled = true;
    try {
      status('Leyendo el paquete docente, el maestro y el programa…');
      const delta = (await import('./docentes-2026-11-data.js')).default;
      const st = await docentesState(delta);
      if (st.present.length === AGREEMENTS.length && !st.sacMissing.length && !st.fixesPending.length && !st.rowEmissionPending.length && !st.missing.length) {
        // Con el programa completo, falta sólo marcar a quien ya paga el seguro mutual en otro contrato.
        status('Programa completo. Revisando el seguro mutual de quienes tienen dos contratos…');
        const m = await proposeMutualMarks();
        status('Listo: el programa tiene los convenios 5, 12, 13 y 14, el aguinaldo y las correcciones de diciembre.'
          + (m.proposed.length ? ' Seguro mutual una vez por persona: se propuso la novedad fija para los legajos ' + m.proposed.join(', ') + '; que otra persona la apruebe en Novedades fijas.' : '')
          + (m.already.length ? ' Ya marcados: ' + m.already.join(', ') + '.' : '')
          + (m.failed.length ? ' No se pudo marcar: ' + m.failed.join('; ') + '.' : ''));
        return;
      }
      if (st.missing.length) {
        if (st.salaryPending) { status('Hay una propuesta del maestro pendiente. Que otra persona la apruebe en «Aprobar todo» y volvé a tocar el botón.'); return; }
        await proposeSalary(st);
        status('Paso 1 de 2 listo: se propusieron ' + st.missing.length + ' definiciones e importes docentes en el maestro. Que otra persona los apruebe en «Aprobar todo»; después volvé a tocar este botón.');
        return;
      }
      if (st.programPending) { status('Hay una propuesta de programa pendiente. Que otra persona la apruebe o la descarte en «Aprobar todo» y volvé a tocar el botón.'); return; }
      status('Proponiendo el programa (tarda unos minutos; no cierres esta pestaña)…');
      const done = await proposeProgram(st, delta);
      const later = done.deferred.length ? ' Queda para después la corrección ' + done.deferred.join(', ') + ' (seguro mutual una vez por persona), porque cambia la cobertura de un mes ya aprobado; no afecta noviembre.' : '';
      if (st.present.length === AGREEMENTS.length && !st.sacMissing.length && !done.applied.length) { status('Listo: se propuso la emisión en el recibo de las asignaciones 302 y 306 de los convenios docentes (' + done.emission.join(', ') + '). Sin ella no se podían calcular 12, 13 y 14. Que otra persona la apruebe en «Aprobar todo» y después calculá.' + later); return; }
      status(st.present.length === AGREEMENTS.length && !st.sacMissing.length && !st.fixesPending.length
        ? 'Listo: se propuso la emisión en el recibo de las asignaciones 302 y 306 de los convenios docentes (' + st.rowEmissionPending.join(', ') + '). Sin ella no se podían calcular 12, 13 y 14. Que otra persona la apruebe en «Aprobar todo» y después calculá.'
        : st.present.length === AGREEMENTS.length && !st.sacMissing.length
        ? 'Listo: se propusieron las correcciones docentes desde diciembre (presentismo del convenio 13 y antigüedad del 14)' + (st.rowEmissionPending.length ? ' y la emisión de las asignaciones 302 y 306 de los convenios docentes' : '') + '. Que otra persona las apruebe en «Aprobar todo».'
        : 'Paso 2 de 2 listo: se propuso el programa con los convenios docentes y el aguinaldo. Cuando otra persona lo apruebe en «Aprobar todo», ya se pueden calcular.');
    } catch (e) { status(e.message || 'No se pudo completar el paso.'); } finally { busy = false; $('go').disabled = false; }
  });
  $('facts').addEventListener('click', async () => {
    if (busy) return; busy = true; $('facts').disabled = true;
    try {
      status('Leyendo el recibo de GRH de noviembre y los contratos…');
      const r = await proposeFacts((i, t) => status('Preparando antigüedad y jornada: ' + i + ' de ' + t + '…'));
      status('Listo: ' + r.conditions + ' condiciones docentes, ' + r.seniority + ' antigüedades y ' + r.workingTime + ' jornadas propuestas para que otra persona las apruebe en «Aprobar todo».'
        + (r.skipped.length ? ' Sin cambios o pendientes: ' + r.skipped.slice(0, 20).join(', ') + (r.skipped.length > 20 ? '…' : '') + '.' : '')
        + (r.missing.length ? ' Legajos de GRH sin registro en MuniControl: ' + r.missing.join(', ') + '.' : ''));
    } catch (e) { status(e.message || 'No se pudo completar.'); } finally { busy = false; $('facts').disabled = false; }
  });
  return host;
}

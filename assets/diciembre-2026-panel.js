// «Preparar diciembre 2026»: un botón que hace el paso que falta, en orden, como «Habilitar docentes y aguinaldo».
// 1) Propone en el maestro la escala de diciembre (Acta 007/2026), los parámetros de garantía (535.000) y bono (240.000)
//    y las definiciones de concepto que piden las reglas nuevas.
// 2) Con el maestro aprobado, propone el programa: garantía 196 desde diciembre con esos parámetros, bono 550 en la
//    2.ª liquidación («vacation») con OSEP y 701 sin jubilación, premios 245/250 cerrados y aguinaldo donde falte.
// 3) Carga el lote de novedades de la 2.ª liquidación con el porcentaje de OSEP indirectos (682) y el 601 distinto del
//    5 % de cada persona, tomados del último cierre mensual propio.
// Nada se aplica solo: cada propuesta la aprueba otra persona en «Aprobar todo». No liquida ni paga.
import {readSalaryBootstrap} from './native-salary-stream-model.js';
import {salaryCommand} from './native-salary-catalog-model.js';
import {ownProgramBootstrap, ownProgramCommand} from './own-payroll-program-model.js';
import {ownNoveltyBootstrap, prepareOwnNoveltyReview} from './own-payroll-novelties-model.js';
import {postOwnProgramCommand, ownProgramSender} from './own-program-proposal-parts.js';
import {decemberSalaryItems, decemberProgram, decemberNeeds, bonusNoveltyRows, DEC_PERIOD, NOV_PERIOD} from './diciembre-2026-compose.js';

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

/** Estado: qué falta del paquete de diciembre en el maestro y en el programa. */
export async function decemberState() {
  const salary = await readSalary();
  const programme = ownProgramBootstrap(await getJson('/api/internal-own-payroll-program?resource=bootstrap'));
  const def = programme.program.definition;
  if (!def) throw new Error('No hay programa vigente.');
  const needs = decemberNeeds(def);
  const salaryNext = decemberSalaryItems(salary.catalog.items, needs);
  const salaryMissing = salaryNext.report.contribution703.length + salaryNext.report.citationsFixed + salaryNext.report.scalesAdded + salaryNext.report.parametersAdded + salaryNext.report.conceptsAdded.length;
  const programNext = decemberProgram(def);
  const programMissing = programNext.report.policies.length + programNext.report.citationsFixed + programNext.report.guarantee.length + programNext.report.bonus.length + programNext.report.blocked.length + programNext.report.sac.length;
  return {salary, programme, needs, salaryNext, salaryMissing, programNext, programMissing,
    salaryPending: salary.proposals.some(p => p.status === 'pending'),
    programPending: programme.proposals.some(p => p.status === 'pending' && p.baseVersion === programme.program.version)};
}

export async function proposeDecemberSalary(st) {
  const r = st.salaryNext.report;
  return post('/api/internal-native-salary', salaryCommand({command: 'propose', scopeVersion: st.salary.scopeVersion, baseVersion: st.salary.catalog.version, classificationVersion: st.salary.classification.version, proposalId: null, proposalSha256: null,
    items: st.salaryNext.items, reviewConfirmed: false,
    reason: 'Diciembre 2026, Acta Paritaria 007/2026: escala desde dic (3-A 402.642,71 y coeficientes del Acta Provincial 20; ' + r.scalesAdded + ' escalas), garantía mínima 535.000 y bono 240.000 como parámetros, y definiciones ' + (r.conceptsAdded.join(', ') || 'existentes') + '.'}));
}

// El programa con todos los convenios más diciembre supera los 4 MiB de un único envío: va por partes (308) cuando hace falta.
export async function proposeDecemberProgram(st, {send = ownProgramSender(), onProgress} = {}) {
  const {programme, programNext} = st;
  return postOwnProgramCommand(ownProgramCommand({command: 'propose', scopeVersion: programme.scopeVersion, baseVersion: programme.program.version, salaryVersion: programme.salaryCatalog.version, proposalId: null, proposalSha256: null,
    program: programNext.definition, reviewConfirmed: false,
    reason: 'Diciembre 2026 (Acta 007/2026): garantía 196 con parámetros (535.000 − 240.000 sólo a quien cobra el bono), bono 550 en la 2.ª liquidación con OSEP y 701 sin jubilación, premios 245/250 sin norma cerrados, aguinaldo en ' + (programNext.report.sac.length ? programNext.report.sac.map(x => x.split(':')[0]).join(', ') : 'los convenios que ya lo tenían') + '.'}, programme.salaryCatalog.items), {send, onProgress});
}

/** Lote de novedades de la 2.ª liquidación de diciembre (682 y 601 especiales), desde el último mes cerrado propio. */
export async function loadBonusNovelties() {
  const {readOwnMonth} = await import('./sac-prepare-panel.js');
  const month = (await readOwnMonth(DEC_PERIOD)) ?? (await readOwnMonth(NOV_PERIOD));
  if (!month) throw new Error('No hay cierres mensuales propios de noviembre ni de diciembre para tomar los porcentajes de OSEP.');
  // Una persona puede estar en varios cierres: se suman sus renglones antes de calcular el porcentaje.
  const merged = new Map();
  for (const s of month.statements) { const m = merged.get(s.legajo) ?? {legajo: s.legajo, lines: []}; m.lines.push(...s.lines); merged.set(s.legajo, m); }
  const sumLines = s => { const t = new Map(); for (const l of s.lines) t.set(l.code, (t.get(l.code) ?? 0) + Math.round(Number(l.amount) * 100)); return {legajo: s.legajo, lines: [...t].map(([code, c]) => ({code, amount: (c / 100).toFixed(2)}))}; };
  const boot = await getJson('/api/internal-own-payroll-novelties?resource=bootstrap'); ownNoveltyBootstrap(boot);
  const {rows, missing} = bonusNoveltyRows([...merged.values()].map(sumLines), boot.subjects);
  if (!rows.length) return {rows: 0, missing, period: month.period};
  const body = {command: 'prepare', periodMonth: DEC_PERIOD + '-01', payrollType: 'vacation', rows, reviewConfirmed: true};
  prepareOwnNoveltyReview(boot, body);
  const send = async payload => post('/api/internal-own-payroll-novelties', payload);
  const saved = await send(body), snap = saved.snapshot;
  await send({command: 'submit', batchId: snap.id, expectedRevision: snap.revision, reasonReference: null, reviewConfirmed: true});
  return {rows: rows.length, missing, period: month.period};
}

export function mountDecemberPrepare(host) {
  if (!host || host.dataset.decMounted) return null; host.dataset.decMounted = '';
  host.className = 'mc-quick-approvals'; host.dataset.cardRole = 'preparar';
  host.innerHTML = '<header><span class="mc-card-role">Para quien prepara · lo aprueba otra persona</span><h3>Preparar diciembre 2026</h3><p>Acta Paritaria 007/2026: escala de diciembre, garantía (535.000; a quien cobra el bono se le resta el bono), bono de 240.000 en la segunda liquidación con OSEP y sin jubilación, y aguinaldo en todos los convenios. Los premios 245 y 250 no se liquidan sin acta o decreto de 2026. Cada paso lo aprueba otra persona en «Aprobar todo».</p></header>'
    + '<div class="mc-quick-row"><button type="button" class="button" data-dec-go>Preparar diciembre 2026</button> <button type="button" class="button secondary" data-dec-bonus>Cargar novedades de OSEP para la segunda liquidación</button></div><p role="status" aria-live="polite" data-dec-status></p>';
  const $ = s => host.querySelector('[data-dec-' + s + ']');
  const status = t => { $('status').textContent = t; };
  let busy = false;
  $('go').addEventListener('click', async () => {
    if (busy) return; busy = true; $('go').disabled = true;
    try {
      status('Leyendo el maestro y el programa…');
      const st = await decemberState();
      if (st.salaryMissing) {
        if (st.salaryPending) { status('Hay una propuesta del maestro pendiente. Que otra persona la apruebe en «Aprobar todo» y volvé a tocar el botón.'); return; }
        await proposeDecemberSalary(st);
        const r = st.salaryNext.report;
        status('Paso 1 de 2 listo: se propusieron ' + r.scalesAdded + ' escalas de diciembre, ' + r.parametersAdded + ' parámetros (garantía y bono) y ' + r.conceptsAdded.length + ' definiciones.' + (r.skipped.length ? ' No se tocaron (no tienen el valor de noviembre del acta): ' + r.skipped.join(', ') + '.' : '') + ' Que otra persona lo apruebe; después volvé a tocar este botón.');
        return;
      }
      if (!st.programMissing) { status('Listo: el maestro y el programa ya tienen diciembre (escala, garantía, bono y aguinaldo).'); return; }
      if (st.programPending) { status('Hay una propuesta de programa pendiente. Que otra persona la apruebe o la descarte en «Aprobar todo» y volvé a tocar el botón.'); return; }
      status('Proponiendo el programa (tarda unos minutos; no cierres esta pestaña)…');
      await proposeDecemberProgram(st, {onProgress: ({index, count}) => status(index < count ? 'Enviando el programa por partes: ' + (index + 1) + ' de ' + count + '…' : 'Partes enviadas. Validando y registrando el programa completo (tarda unos minutos; no cierres esta pestaña)…')});
      const r = st.programNext.report;
      status('Paso 2 de 2 listo: garantía en ' + r.guarantee.length + ' convenios, bono en ' + r.bonus.length + ', aguinaldo agregado en ' + r.sac.length + (r.blocked.length ? ', premios sin norma cerrados: ' + r.blocked.join(', ') : '') + '. Que otra persona lo apruebe en «Aprobar todo».' + (r.notes.length ? ' Para revisar: ' + r.notes.join('; ') + '.' : '') + ' Al calcular el bono, elegí sólo a quienes lo cobran (clases 3-A a 13-I): un neto en cero detiene la corrida.');
    } catch (e) { status(e.message || 'No se pudo completar el paso.'); } finally { busy = false; $('go').disabled = false; }
  });
  $('bonus').addEventListener('click', async () => {
    if (busy) return; busy = true; $('bonus').disabled = true;
    try {
      status('Leyendo el último mes cerrado…');
      const r = await loadBonusNovelties();
      status(r.rows ? 'Listo: lote de la segunda liquidación con ' + r.rows + ' filas de OSEP (tomadas de ' + r.period + ') enviado; otra persona lo aprueba.' + (r.missing.length ? ' Sin registro en MuniControl: legajos ' + r.missing.join(', ') + '.' : '') : 'Nadie tiene OSEP indirectos ni un porcentaje de OSEP distinto: no hace falta lote.');
    } catch (e) { status(e.message || 'No se pudo cargar el lote.'); } finally { busy = false; $('bonus').disabled = false; }
  });
  return host;
}

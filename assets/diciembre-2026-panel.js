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
import {cardWhat, plainError, loadedNoveltyLot, NEXT_APPROVE, cardOutcome} from './card-plain.js';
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

/** Lote de novedades de la 2.ª liquidación de diciembre (682 y 601 especiales), desde el último mes cerrado propio.
 *  Si ya hay un lote de OSEP de diciembre enviado o aprobado, no carga otro (devuelve `already`). Sin mes cerrado, `noMonth`. */
export async function loadBonusNovelties() {
  const boot = await getJson('/api/internal-own-payroll-novelties?resource=bootstrap'); ownNoveltyBootstrap(boot);
  const already = await loadedNoveltyLot(getJson, boot, {periodMonth: DEC_PERIOD + '-01', payrollType: 'vacation', match: v => ['682', '601'].includes(String(v.conceptSourceId)) && String(v.observation ?? '').startsWith('Bono ' + DEC_PERIOD)});
  if (already) return {rows: 0, missing: [], already};
  const {readOwnMonth} = await import('./sac-prepare-panel.js');
  const month = (await readOwnMonth(DEC_PERIOD)) ?? (await readOwnMonth(NOV_PERIOD));
  if (!month) return {rows: 0, missing: [], noMonth: true};
  // Una persona puede estar en varios cierres: se suman sus renglones antes de calcular el porcentaje.
  const merged = new Map();
  for (const s of month.statements) { const m = merged.get(s.legajo) ?? {legajo: s.legajo, lines: []}; m.lines.push(...s.lines); merged.set(s.legajo, m); }
  const sumLines = s => { const t = new Map(); for (const l of s.lines) t.set(l.code, (t.get(l.code) ?? 0) + Math.round(Number(l.amount) * 100)); return {legajo: s.legajo, lines: [...t].map(([code, c]) => ({code, amount: (c / 100).toFixed(2)}))}; };
  const {rows, missing} = bonusNoveltyRows([...merged.values()].map(sumLines), boot.subjects);
  if (!rows.length) return {rows: 0, missing, period: month.period};
  const body = {command: 'prepare', periodMonth: DEC_PERIOD + '-01', payrollType: 'vacation', rows, reviewConfirmed: true};
  prepareOwnNoveltyReview(boot, body);
  const send = async payload => post('/api/internal-own-payroll-novelties', payload);
  const saved = await send(body), snap = saved.snapshot;
  await send({command: 'submit', batchId: snap.id, expectedRevision: snap.revision, reasonReference: null, reviewConfirmed: true});
  return {rows: rows.length, missing, period: month.period};
}

/** Paso del maestro y de las reglas: hace el que falta, en orden, y dice qué pasó. */
async function decemberRulesStep(status) {
  status('Leyendo el maestro salarial y las reglas de cálculo…');
  const st = await decemberState();
  if (st.salaryMissing) {
    if (st.salaryPending) return {waiting: true, again: true, text: 'Los importes de diciembre del maestro salarial ya están preparados y esperan aprobación.'};
    status('Preparando los importes de diciembre en el maestro salarial…');
    await proposeDecemberSalary(st);
    const r = st.salaryNext.report;
    return {proposed: true, again: true, text: 'Paso 1 de 2: se prepararon ' + r.scalesAdded + ' escalas de diciembre, ' + r.parametersAdded + ' importes de garantía y bono y ' + r.conceptsAdded.length + ' conceptos nuevos en el maestro salarial.'
      + (r.skipped.length ? ' No se tocaron (les falta el valor de noviembre del acta): ' + r.skipped.join(', ') + '.' : '')};
  }
  if (!st.programMissing) return {text: 'El maestro salarial y las reglas ya tienen diciembre (escala, garantía, bono y aguinaldo).'};
  if (st.programPending) return {waiting: true, text: 'Las reglas de cálculo de diciembre ya están preparadas y esperan aprobación.'};
  status('Preparando las reglas de cálculo de diciembre (tarda unos minutos; no cierres esta pestaña)…');
  await proposeDecemberProgram(st, {onProgress: ({index, count}) => status(index < count ? 'Enviando las reglas por partes: ' + (index + 1) + ' de ' + count + '…' : 'Partes enviadas. Validando y registrando las reglas completas (tarda unos minutos; no cierres esta pestaña)…')});
  const r = st.programNext.report;
  return {proposed: true, text: 'Paso 2 de 2: se prepararon las reglas de diciembre: garantía en ' + r.guarantee.length + ' convenios, bono en ' + r.bonus.length + ', aguinaldo agregado en ' + r.sac.length + (r.blocked.length ? ', premios sin norma cerrados: ' + r.blocked.join(', ') : '') + '.'
    + (r.notes.length ? ' Para revisar: ' + r.notes.join('; ') + '.' : '')};
}

export function mountDecemberPrepare(host) {
  if (!host || host.dataset.decMounted) return null; host.dataset.decMounted = '';
  host.className = 'mc-quick-approvals'; host.dataset.cardRole = 'preparar';
  host.innerHTML = '<header><span class="mc-card-role">Para quien prepara · lo aprueba otra persona</span><h3>Preparar diciembre 2026</h3>' + cardWhat({
      sirve: 'Para liquidar diciembre 2026 según el Acta Paritaria 007/2026: escala nueva, garantía mínima de 535.000, bono de 240.000 y aguinaldo en todos los convenios.',
      hace: 'En orden, lo que falte: 1) los importes de diciembre en el maestro salarial; 2) las reglas de cálculo (garantía, bono en la segunda liquidación con OSEP y sin jubilación, aguinaldo); 3) las novedades de OSEP de cada persona para la segunda liquidación. Los premios 245 y 250 no se liquidan sin acta o decreto de 2026. No liquida ni paga nada.',
      impacta: 'En el recibo de diciembre de todos: básico con la escala nueva, garantía, bono (segunda liquidación) con su descuento de OSEP, y aguinaldo.',
      sigue: 'Otra persona revisa y aprueba cada paso en «Para aprobar». Si falta otro paso, volvé a tocar este botón después de la aprobación.'})
    + '</header><div class="mc-quick-row"><button type="button" class="button mc-big-action" data-dec-go>Preparar diciembre 2026</button></div><p class="mc-big-status" role="status" aria-live="polite" data-dec-status>Un solo botón: prepara lo que falte de diciembre y te dice qué sigue.</p>';
  const $ = s => host.querySelector('[data-dec-' + s + ']');
  const status = t => { $('status').textContent = t; };
  let busy = false;
  $('go').addEventListener('click', async () => {
    if (busy) return; busy = true; $('go').disabled = true;
    try {
      const rules = await decemberRulesStep(status);
      // Novedades de OSEP de la 2.ª liquidación: no dependen de las reglas; se cargan una sola vez.
      status('Revisando las novedades de OSEP para la segunda liquidación…');
      let bonusText = '', bonusLoaded = false;
      try {
        const b = await loadBonusNovelties();
        bonusLoaded = b.rows > 0;
        bonusText = b.already ? 'Las novedades de OSEP de la segunda liquidación ya estaban cargadas' + (b.already === 'approved' ? ' y aprobadas.' : ' y esperan aprobación.')
          : b.noMonth ? 'Las novedades de OSEP de la segunda liquidación todavía no se pueden cargar: falta cerrar noviembre en MuniControl. Volvé a tocar el botón cuando esté cerrado.'
          : b.rows ? 'Se cargaron ' + b.rows + ' novedades de OSEP para la segunda liquidación (tomadas de ' + b.period + ').' + (b.missing.length ? ' Legajos sin registro en MuniControl: ' + b.missing.join(', ') + '.' : '')
          : 'Nadie tiene OSEP indirectos ni un porcentaje de OSEP distinto: no hacen falta novedades para la segunda liquidación.';
      } catch (e) { bonusText = plainError(e, 'cargar las novedades de OSEP de la segunda liquidación'); }
      const anything = rules.proposed || bonusLoaded;
      const next = rules.waiting || anything
        ? ' ' + NEXT_APPROVE + (rules.again ? ' Después volvé a tocar este botón para el paso siguiente.' : '')
        : ' No falta nada: ya se puede calcular diciembre. Al calcular el bono, elegí sólo a quienes lo cobran (clases 3-A a 13-I).';
      cardOutcome(status, (anything ? 'Listo. ' : rules.waiting ? 'Esperando aprobación. ' : 'Todo al día. ') + rules.text + ' ' + bonusText + next);
    } catch (e) { cardOutcome(status, plainError(e, 'preparar diciembre 2026')); }
    finally { busy = false; $('go').disabled = false; }
  });
  return host;
}

// «Preparar aguinaldo»: lee los recibos mensuales del semestre, calcula la base de cada persona como GRH y carga
// un lote de novedades de tipo aguinaldo para que otra persona lo apruebe en «Aprobar todo».
// No liquida ni paga nada: el aguinaldo se calcula después en «Calcular», tipo aguinaldo, con las reglas del programa.
import {sourceReportCatalog, payrollSourceReport} from './payroll-source-report-model.js';
import {grhStatementLinesExpand} from './own-grh-comparison-model.js';
import {sacPrepare, sacNoveltyRows, sacSemesterMonths, sacStatementsFromOwnClose, SAC_GRH_TYPES, SAC_OWN_TYPES} from './sac-prepare-model.js';
import {ownNoveltyBootstrap, prepareOwnNoveltyReview} from './own-payroll-novelties-model.js';
import {cardWhat, plainError, loadedNoveltyLot, NEXT_APPROVE, cardOutcome} from './card-plain.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const money = c => (Number(c) / 100).toLocaleString('es-AR', {minimumFractionDigits: 2, maximumFractionDigits: 2});
async function getJson(url) {
  const r = await fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {Accept: 'application/json'}});
  const j = await r.json().catch(() => null);
  if (!r.ok || j?.ok === false) throw Object.assign(new Error(j?.error || 'No se pudo leer.'), {status: r.status, code: j?.code});
  return j?.data ?? j;
}
async function post(payload) {
  const key = crypto.randomUUID();
  for (let a = 0; a < 4; a++) {
    const r = await fetch('/api/internal-own-payroll-novelties', {method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json', Accept: 'application/json', 'Idempotency-Key': key}, body: JSON.stringify({operation: 'command', payload})});
    const j = await r.json().catch(() => null);
    if (/BUSY/.test(j?.code || '')) { await new Promise(z => setTimeout(z, 1500)); continue; }
    if (!r.ok || !j?.ok) throw Object.assign(new Error(j?.error || 'No se pudo cargar el lote.'), {code: j?.code});
    return j.data;
  }
  throw new Error('Hay otra operación en curso. Probá de nuevo en un momento.');
}

// Mes sin recibos de GRH: los cierres propios del mes (censo de cierres y recibo verificado de cada grupo) de todos los
// tipos que entran en el aguinaldo (mensual, suplementaria, 1.ª quincena, final, otras; no el bono ni el aguinaldo).
// Sin cierres propios, el mes queda como faltante y el aguinaldo no se carga.
export async function readOwnMonth(period) {
  const {fetchOwnClose} = await import('./own-payroll-close-read.js'), {verifiedOwnCloseReceipt} = await import('./own-payroll-close-model.js');
  const {verifiedOwnReportCensus} = await import('./own-payroll-report-census-model.js');
  const read = async params => { const r = await fetchOwnClose(params); if (!r.ok || r.payload?.ok !== true) throw Object.assign(new Error(r.payload?.error || 'No se pudieron leer los cierres propios de ' + period + '.'), {status: r.status, code: r.payload?.code}); return r.payload.data; };
  const receipts = [];
  for (const liquidationType of SAC_OWN_TYPES) {
    let census;
    try { census = await verifiedOwnReportCensus(await read({resource: 'report-census', period, liquidationType})); }
    catch (e) { if (e.status === 404 || (liquidationType !== 'monthly' && e.status === 400)) continue; throw e; }
    for (const g of census.groups.filter(x => x.state === 'closed')) {
      const r = await verifiedOwnCloseReceipt(await read({resource: 'group', id: g.id}));
      if (r.snapshotSha256 !== g.snapshotSha256) throw new Error('Cambió un cierre de ' + period + ' durante la lectura. Volvé a consultar.');
      receipts.push({...r, liquidationType});
    }
  }
  if (!receipts.length) return null;
  return {period, statements: sacStatementsFromOwnClose(receipts)};
}

export async function readSemester(period) {
  const wanted = sacSemesterMonths(period);
  const catalog = sourceReportCatalog(payrollSourceReport(await getJson('/api/internal-data?resource=payrollsourcereport')));
  // Los recibos de GRH no traen el convenio: se toma del padrón propio para los docentes (su aguinaldo se calcula distinto).
  const {AGREEMENT_BY_NAME} = await import('./docentes-enable-panel.js'), {OWN_PAYROLL_READINESS_ROSTER_URL} = await import('./own-payroll-readiness-model.js');
  const agreementOf = new Map(((await getJson(OWN_PAYROLL_READINESS_ROSTER_URL)).rows ?? []).map(r => [String(r.legajo), AGREEMENT_BY_NAME[String(r.agreement ?? '').trim().toUpperCase()] ?? null]));
  const months = [];
  for (const m of wanted) {
    // Todas las liquidaciones de GRH del mes que entran en el acumulador del aguinaldo (no la V del bono ni la S).
    const items = catalog.items.filter(i => SAC_GRH_TYPES.includes(i.type) && String(i.date).slice(0, 7) === m);
    if (!items.some(i => i.type === 'M')) { const own = await readOwnMonth(m); if (own) months.push(own); continue; }
    const statements = [];
    for (const item of items) {
      const grh = grhStatementLinesExpand(await getJson('/api/internal-data?resource=owngrhstatementlines&datasetId=' + encodeURIComponent(item.datasetId ?? item.id)));
      for (const s of grh.statements) statements.push({legajo: s.legajo, agreementCode: s.agreementCode ?? agreementOf.get(String(s.legajo)) ?? null, source: 'GRH ' + item.type + ' ' + (item.datasetId ?? item.id), lines: s.lines.map(l => ({code: l.code, amount: l.amount, quantity: l.quantity}))});
    }
    months.push({period: m, statements});
  }
  return months;
}

export function mountSacPrepare(host) {
  if (!host || host.dataset.sacMounted) return null; host.dataset.sacMounted = '';
  host.className = 'mc-quick-approvals'; host.dataset.cardRole = 'preparar';
  host.innerHTML = '<header><span class="mc-card-role">Para quien prepara · lo aprueba otra persona</span><h3>Preparar aguinaldo</h3>' + cardWhat({
      sirve: 'Para pagar el aguinaldo (medio aguinaldo de junio o de diciembre) a cada persona, calculado igual que GRH.',
      hace: 'Lee los recibos del semestre, toma la mejor remuneración de cada persona (conceptos 993 + 169 + 195, sin retroactivos ni bono) y los días trabajados (menos suspensión, inasistencias y licencia sin goce), y carga las novedades del aguinaldo. Muestra abajo la lista de lo que cargó. No liquida ni paga nada.',
      impacta: 'En el recibo de aguinaldo de cada persona (concepto 3) y en su obra social adicional (682). Los docentes se calculan aparte, con sus reglas.',
      sigue: 'Otra persona revisa y aprueba el lote en «Para aprobar». Después se calcula en «Calcular», tipo aguinaldo.'})
    + '</header><div class="mc-quick-row"><label>Aguinaldo de <select data-sac-period></select></label> <button type="button" class="button mc-big-action" data-sac-go>Preparar el aguinaldo del semestre</button></div>'
    + '<p class="mc-big-status" role="status" aria-live="polite" data-sac-status>Elegí el semestre y tocá el botón: calcula, carga las novedades y te dice qué sigue.</p><div data-sac-table></div>';
  const $ = s => host.querySelector('[data-sac-' + s + ']');
  const y = new Date().getFullYear();
  for (const p of [y + '-12', y + '-06', (y - 1) + '-12']) $('period').append(new Option(p.endsWith('12') ? 'diciembre ' + p.slice(0, 4) : 'junio ' + p.slice(0, 4), p));
  let busy = false;
  const status = t => { $('status').textContent = t; };
  const label = p => (p.endsWith('12') ? 'diciembre ' : 'junio ') + p.slice(0, 4);
  $('go').addEventListener('click', async () => {
    if (busy) return; busy = true; $('go').disabled = true; $('table').replaceChildren();
    const period = $('period').value;
    try {
      status('Revisando si el aguinaldo de ' + label(period) + ' ya está cargado…');
      const boot = await getJson('/api/internal-own-payroll-novelties?resource=bootstrap'); ownNoveltyBootstrap(boot);
      const already = await loadedNoveltyLot(getJson, boot, {periodMonth: period + '-01', payrollType: 'sac', match: v => String(v.conceptSourceId) === '3' && String(v.observation ?? '').startsWith('Aguinaldo ' + period)});
      if (already) { cardOutcome(status, 'Todo al día. El aguinaldo de ' + label(period) + ' ya estaba cargado' + (already === 'approved' ? ' y aprobado. No falta nada: ya se puede calcular en «Calcular», tipo aguinaldo.' : ' y espera aprobación. ' + NEXT_APPROVE)); return; }
      status('Leyendo los recibos del semestre…');
      const months = await readSemester(period);
      if (!months.length) { cardOutcome(status, 'Todavía no se puede: no hay recibos mensuales incorporados para el semestre de ' + label(period) + '. QUÉ HACER: incorporá los recibos (o cerrá los meses en MuniControl) y volvé a tocar el botón.'); return; }
      const prepared = sacPrepare({period, months});
      if (prepared.missingMonths.length) { cardOutcome(status, 'Todavía no se puede: faltan los recibos de ' + prepared.missingMonths.join(', ') + '. No se cargó nada. QUÉ HACER: incorporá esos meses (o cerralos en MuniControl) y volvé a tocar el botón.'); return; }
      if (!prepared.rows.length) { cardOutcome(status, 'No hay a quién pagarle aguinaldo en ese semestre: nadie tiene remuneración. No se cargó nada.'); return; }
      const {rows, missing} = sacNoveltyRows(prepared, boot.subjects);
      if (!rows.length) { cardOutcome(status, 'No se cargó nada: ninguna persona del semestre está registrada en MuniControl. QUÉ HACER: avisá a soporte.'); return; }
      status('Cargando ' + rows.length + ' novedades del aguinaldo…');
      const body = {command: 'prepare', periodMonth: prepared.period + '-01', payrollType: 'sac', rows, reviewConfirmed: true};
      prepareOwnNoveltyReview(boot, body);
      const saved = await post(body), snap = saved.snapshot;
      await post({command: 'submit', batchId: snap.id, expectedRevision: snap.revision, reasonReference: null, reviewConfirmed: true});
      const table = el('table', 'mc-table'), head = el('tr');
      for (const h of ['Legajo', 'Mejor mes', 'Mejor remuneración', 'Días', 'Aguinaldo estimado']) head.append(el('th', null, h));
      table.append(head);
      for (const r of prepared.rows) { const tr = el('tr'); for (const v of [r.legajo, r.bestMonth, money(r.bestCents), r.days, money(r.sacCents)]) tr.append(el('td', null, v)); table.append(tr); }
      $('table').replaceChildren(table);
      const total = prepared.rows.reduce((a, r) => a + BigInt(r.sacCents), 0n);
      cardOutcome(status, 'Listo. Se cargó el aguinaldo de ' + label(period) + ' para ' + prepared.rows.length + ' personas, total estimado $ ' + money(total.toString()) + ' (lista abajo).'
        + (prepared.excluded.length ? ' ' + prepared.excluded.length + ' quedan fuera (docentes, que se calculan con sus reglas, o sin remuneración).' : '')
        + (missing.length ? ' Legajos sin registro en MuniControl: ' + missing.join(', ') + '.' : '') + ' ' + NEXT_APPROVE);
    } catch (e) { cardOutcome(status, plainError(e, 'preparar el aguinaldo')); } finally { busy = false; $('go').disabled = false; }
  });
  return host;
}

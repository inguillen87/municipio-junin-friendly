// «Preparar aguinaldo»: lee los recibos mensuales del semestre, calcula la base de cada persona como GRH y carga
// un lote de novedades de tipo aguinaldo para que otra persona lo apruebe en «Aprobar todo».
// No liquida ni paga nada: el aguinaldo se calcula después en «Calcular», tipo aguinaldo, con las reglas del programa.
import {sourceReportCatalog, payrollSourceReport} from './payroll-source-report-model.js';
import {grhStatementLinesExpand} from './own-grh-comparison-model.js';
import {sacPrepare, sacNoveltyRows, sacSemesterMonths, sacStatementsFromOwnClose, SAC_GRH_TYPES, SAC_OWN_TYPES} from './sac-prepare-model.js';
import {ownNoveltyBootstrap, prepareOwnNoveltyReview} from './own-payroll-novelties-model.js';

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
  host.innerHTML = '<header><span class="mc-card-role">Para quien prepara · lo aprueba otra persona</span><h3>Preparar aguinaldo</h3><p>Toma la mejor remuneración del semestre (993 + 169 + 195 sin retroactivos, sumando todas las liquidaciones del mes salvo el bono) y los días liquidados menos suspensión, inasistencias y licencia sin goce, como GRH, y carga las novedades del aguinaldo para que otra persona las apruebe.</p></header>'
    + '<div class="mc-quick-row"><label>Aguinaldo de <select data-sac-period></select></label><button type="button" class="button secondary" data-sac-read>Ver bases</button> <button type="button" class="button" data-sac-load hidden>Cargar novedades del aguinaldo</button></div>'
    + '<p role="status" aria-live="polite" data-sac-status></p><div data-sac-table></div>';
  const $ = s => host.querySelector('[data-sac-' + s + ']');
  const y = new Date().getFullYear();
  for (const p of [y + '-12', y + '-06', (y - 1) + '-12']) $('period').append(new Option(p.endsWith('12') ? 'diciembre ' + p.slice(0, 4) : 'junio ' + p.slice(0, 4), p));
  let prepared = null, busy = false;
  const status = t => { $('status').textContent = t; };
  $('read').addEventListener('click', async () => {
    if (busy) return; busy = true; $('load').hidden = true; prepared = null; $('table').replaceChildren(); status('Leyendo los recibos del semestre…');
    try {
      const period = $('period').value, months = await readSemester(period);
      if (!months.length) throw new Error('No hay recibos mensuales incorporados para ese semestre.');
      prepared = sacPrepare({period, months});
      const table = el('table', 'mc-table'), head = el('tr');
      for (const h of ['Legajo', 'Mejor mes', 'Mejor remuneración', 'Días', 'Aguinaldo estimado']) head.append(el('th', null, h));
      table.append(head);
      for (const r of prepared.rows) { const tr = el('tr'); for (const v of [r.legajo, r.bestMonth, money(r.bestCents), r.days, money(r.sacCents)]) tr.append(el('td', null, v)); table.append(tr); }
      $('table').replaceChildren(table);
      const total = prepared.rows.reduce((a, r) => a + BigInt(r.sacCents), 0n);
      status(prepared.rows.length + ' personas, total estimado $ ' + money(total.toString()) + '. ' + (prepared.missingMonths.length ? 'Faltan los recibos de ' + prepared.missingMonths.join(', ') + ': volvé a preparar cuando estén incorporados. ' : '') + (prepared.excluded.length ? prepared.excluded.length + ' quedan fuera (docentes o sin remuneración en el semestre).' : ''));
      $('load').hidden = prepared.missingMonths.length > 0 || !prepared.rows.length;
    } catch (e) { status(e.message); } finally { busy = false; }
  });
  $('load').addEventListener('click', async () => {
    if (busy || !prepared) return; busy = true; status('Cargando el lote del aguinaldo…');
    try {
      const boot = await getJson('/api/internal-own-payroll-novelties?resource=bootstrap'); ownNoveltyBootstrap(boot);
      const {rows, missing} = sacNoveltyRows(prepared, boot.subjects);
      if (!rows.length) throw new Error('Ninguna persona del semestre está registrada en MuniControl.');
      const body = {command: 'prepare', periodMonth: prepared.period + '-01', payrollType: 'sac', rows, reviewConfirmed: true};
      prepareOwnNoveltyReview(boot, body);
      const saved = await post(body), snap = saved.snapshot;
      await post({command: 'submit', batchId: snap.id, expectedRevision: snap.revision, reasonReference: null, reviewConfirmed: true});
      $('load').hidden = true;
      status('Listo: lote de aguinaldo con ' + rows.length + ' filas enviado. Otra persona lo aprueba en «Aprobar todo»' + (missing.length ? '. Sin registro en MuniControl: legajos ' + missing.join(', ') + '.' : '.'));
    } catch (e) { status(e.message); } finally { busy = false; }
  });
  return host;
}

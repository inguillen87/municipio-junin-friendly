// «Pendientes de aprobación»: one read per module that lists second-person reviews for the whole municipality.
// Pure: URLs, capability gates and parsers. Nothing here approves; every decision stays in the module's own screen.
const list = v => Array.isArray(v) ? v : [];
const text = (v, max = 90) => { const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''; return s.length > max ? s.slice(0, max - 1) + '…' : s; };
const months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const periodLabel = p => { const m = /^(\d{4})-(\d{2})/.exec(String(p ?? '')); return m && months[Number(m[2]) - 1] ? months[Number(m[2]) - 1] + ' ' + m[1] : ''; };
export const shortDate = iso => { const t = Date.parse(iso ?? ''); if (!Number.isFinite(t)) return ''; const d = new Date(t); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0'); };
const typeLabel = t => ({ monthly: 'mensual', sac: 'SAC', final: 'final', vacation: 'vacaciones', M: 'mensual', S: 'SAC' })[t] ?? (t ? String(t) : '');
/** La base atiende de a una lectura por circuito: si llegan dos iguales a la vez (la campanita, esta bandeja y el panel
 *  piden lo mismo al abrir), rechaza una con 409 «…_BUSY» o 503 «…_UNAVAILABLE». Una lectura no cambia nada: se repite. */
export const busyRead = (status, code) => status === 409 && /_BUSY$/.test(String(code ?? '')) || status === 503 && /_(BUSY|UNAVAILABLE)$/.test(String(code ?? ''));
const pause = attempt => new Promise(resolve => setTimeout(resolve, 350 * attempt + Math.random() * 350));
/** Repite `read()` mientras la base esté ocupada, hasta `tries` intentos, esperando un poco más cada vez. Cualquier otro
 *  error (sesión vencida, sin permiso, lectura retirada) sale tal cual, sin reintento. */
export async function patientRead(read, { tries = 3, wait = pause } = {}) {
  for (let attempt = 1; ; attempt++) {
    try { return await read(); }
    catch (e) { if (attempt >= tries || e?.name === 'AbortError' || !busyRead(e?.status, e?.code)) throw e; await wait(attempt); }
  }
}
export const lastClosedMonth = (now = new Date()) => { const m = now.getMonth(); return m ? now.getFullYear() + '-' + String(m).padStart(2, '0') : (now.getFullYear() - 1) + '-12'; };

// Common proposal summary (author, date, reason, canReview) used by most governed modules.
function proposals(items, describe) {
  const pending = list(items).filter(p => p && p.status === 'pending');
  return { count: pending.length, reviewable: pending.filter(p => p.canReview === true).length, items: pending.slice(0, 3).map(p => ({ who: text(p.authorLabel, 60), when: shortDate(p.createdAt), what: describe ? describe(p) : text(p.reason) })) };
}

// Program proposals prepared on an older program or catalog can no longer be approved: they are not counted as
// waiting, only mentioned, so «Aprobar todo» and this card agree.
export function programProposals(payload) {
  const data = payload?.data ?? {}, version = data.program?.version, salary = data.salaryCatalog?.version;
  const current = p => (!version || p.baseVersion === version) && (!salary || !p.salaryVersion || p.salaryVersion === salary);
  const pending = list(data.proposals).filter(p => p && p.status === 'pending'), live = pending.filter(current), stale = pending.length - live.length;
  const base = proposals(live);
  return stale ? { ...base, note: plural(stale, 'propuesta vieja quedó', 'propuestas viejas quedaron') + ' sobre una versión anterior del programa: ya no se puede aprobar y no cuenta como pendiente.' } : base;
}

// Monthly novelty batches: who prepared each one (from the commands the server allows) and why the account cannot decide.
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
function batchWhat(b) {
  const rows = list(b.rows), first = rows[0];
  const detail = rows.length === 1 && first ? ['legajo ' + (first.legajo ?? '?'), first.conceptSourceId ? 'concepto ' + first.conceptSourceId : '', first.quantityDecimal != null ? 'cant. ' + first.quantityDecimal : ''].filter(Boolean).join(' · ')
    : Number.isInteger(b.rowCount) ? plural(b.rowCount, 'fila', 'filas') : '';
  return text([periodLabel(b.periodMonth), typeLabel(b.payrollType), detail].filter(Boolean).join(' · '));
}
export function monthlyBatches(p) {
  const rows = list(p?.batches).filter(b => b?.status === 'submitted');
  const commands = b => list(b.allowedCommands);
  const reviewable = rows.filter(b => commands(b).includes('approve')).length, mine = rows.filter(b => commands(b).includes('cancel')).length;
  const caps = new Set(list(p?.principal?.capabilities)), unlinked = p?.principal?.employmentLinked === false && caps.has('payroll.novelty.approve');
  const others = rows.length - reviewable - mine;
  const notes = [];
  if (reviewable) notes.push(reviewable === rows.length ? (reviewable === 1 ? 'Podés aprobarlo o rechazarlo.' : 'Podés aprobarlos o rechazarlos.') : plural(reviewable, 'lo podés aprobar o rechazar vos.', 'los podés aprobar o rechazar vos.'));
  if (mine) notes.push((mine === 1 ? '1 lo preparaste vos: podés cancelarlo; lo aprueba otra persona.' : mine + ' los preparaste vos: podés cancelarlos; los aprueba otra persona.'));
  if (others) notes.push(unlinked ? (others === 1 ? '1 lo preparó otra cuenta. ' : others + ' los preparó otra cuenta. ') + 'Tu cuenta no está vinculada a un legajo, así que no aprueba: lo decide una cuenta vinculada con permiso, o quien lo preparó lo cancela.'
    : (others === 1 ? '1 lo decide otra persona con permiso de aprobación.' : others + ' los decide otra persona con permiso de aprobación.'));
  return { count: rows.length, reviewable, note: notes.join(' ') || undefined,
    items: rows.slice(0, 3).map(b => ({ who: commands(b).includes('cancel') ? 'preparado por vos' : '', when: shortDate(b.submittedAt ?? b.createdAt), what: batchWhat(b),
      href: typeof b.id === 'string' && /^[0-9a-f-]{36}$/i.test(b.id) ? '/novedades?batchId=' + b.id + '#lotes' : undefined })) };
}

// Salary master: only pending versions prepared on the catalog in force can be approved; older ones are named apart.
export function salaryMaster(p) {
  const d = p?.data ?? {}, current = d?.catalog?.version;
  const pending = list(d.proposals).filter(x => x && x.status === 'pending');
  // La lectura liviana (resource=pending) no trae el catálogo: ahí todas las pendientes cuentan como vigentes, igual que en «Aprobar todo».
  const live = typeof current === 'string' ? pending.filter(x => x.baseVersion === current) : pending, stale = pending.length - live.length;
  const base = proposals(live, x => text((Array.isArray(x.items) ? x.items.length + ' definiciones · ' : '') + text(x.reason, 80)));
  if (!stale) return base;
  const who = !live.length ? '' : base.reviewable === live.length ? 'Podés revisarla vos.' : base.reviewable ? base.reviewable + ' podés revisarlas vos.' : 'La revisa otra persona: no podés aprobar lo propio ni sin el permiso.';
  return { ...base, note: [who, plural(stale, 'propuesta vieja quedó', 'propuestas viejas quedaron') + ' sobre una versión anterior: no se pueden aprobar; se rechazan desde Parámetros.'].filter(Boolean).join(' ') };
}

// Bajas y reingresos: cada uno se decide desde el legajo de la persona, así que el enlace abre ese legajo.
// Lote «Bajas y altas desde GRH» (311): una fila por lote con su resumen; se aprueba todo junto.
export function grhSyncBatches(p) {
  const rows = list(p?.data?.batches).filter(b => b && b.status === 'pending');
  const day = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';
  const n = (k, b) => list(b.items).filter(x => x?.kind === k && x.status === 'pending').length;
  return { count: rows.length, reviewable: rows.filter(b => b.canReview === true).length, items: rows.slice(0, 3).map(b => ({
    who: text(b.authorLabel, 60), when: shortDate(b.createdAt),
    what: 'Respaldo de GRH del ' + day(b.backupDate) + ' · ' + n('terminate', b) + (n('terminate', b) === 1 ? ' baja' : ' bajas') + ' · ' + n('void', b) + (n('void', b) === 1 ? ' corrección de alta' : ' correcciones de alta'),
    href: '/personal?sincronizar=grh#legajos' })) };
}

export function lifecycleMovements(p) {
  const rows = list(p?.data?.proposals).filter(x => x && x.status === 'pending');
  const day = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';
  return { count: rows.length, reviewable: rows.filter(x => x.canReview === true).length, items: rows.slice(0, 3).map(x => ({
    who: text([x.employeeName, x.legajo != null ? 'Legajo ' + x.legajo : ''].filter(Boolean).join(' · '), 70), when: shortDate(x.createdAt),
    what: (x.movement === 'reenter' ? 'Reingreso desde ' : 'Baja desde ') + day(x.date),
    href: /^[0-9a-f-]{36}$/i.test(x.contractId || '') ? '/personal?contractId=' + x.contractId : undefined })) };
}

// Relojes en servicio que pasaron más de un día sin mandar marcas. No es una aprobación sino un aviso: en noviembre
// cinco relojes dejaron de mandar datos durante semanas sin que nadie lo viera. Revisarlo es tarea de quien opera asistencia.
export const CLOCK_SILENCE_MS = 24 * 3600 * 1000;
export function silentClocks(p) {
  const asOf = Date.parse(p?.checkedAt ?? ''), at = iso => { const t = Date.parse(iso ?? ''); if (!Number.isFinite(t)) return ''; const d = new Date(t);
    return shortDate(iso) + ' ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  if (!Number.isFinite(asOf)) return { count: 0, reviewable: 0, items: [] };
  const rows = list(p?.devices).filter(d => d && d.enrolled === true && d.connectorState === 'active' && !['retired', 'suspended', 'draft'].includes(d.deviceState)
    && Number.isSafeInteger(d.receipts) && d.receipts > 0 && asOf - Date.parse(d.lastReceivedAt ?? '') > CLOCK_SILENCE_MS)
    .sort((a, b) => Date.parse(a.lastReceivedAt) - Date.parse(b.lastReceivedAt));
  return { count: rows.length, reviewable: rows.length, items: rows.slice(0, 3).map(d => ({
    who: text(d.label, 60), when: shortDate(d.lastReceivedAt), what: 'Sin datos desde el ' + at(d.lastReceivedAt) + '. Revisar que esté prendido y conectado; las marcas guardadas entran solas al reconectarse.', href: '/relojes' })) };
}

export const APPROVAL_SOURCES = Object.freeze([
  { key: 'program', area: 'Liquidaciones', title: 'Programa de cálculo', href: '/nomina#reglas', caps: ['workforce.employee.read', 'payroll.parameter.read'],
    url: () => '/api/internal-own-payroll-program?resource=pending', pick: programProposals },
  { key: 'salary-master', area: 'Liquidaciones', title: 'Maestro salarial', href: '/nomina#parametros', caps: ['workforce.employee.read', 'payroll.parameter.read'],
    url: () => '/api/internal-native-salary?resource=pending', pick: salaryMaster },
  { key: 'parameters', area: 'Liquidaciones', title: 'Parámetros salariales', href: '/nomina#parametros', caps: ['payroll.parameter.read'],
    url: () => '/api/internal-payroll-parameters?resource=list&status=submitted&page=1&limit=50',
    pick: p => { const rows = list(p?.proposals).filter(r => r?.status === 'submitted'); const total = Number.isSafeInteger(p?.total) ? p.total : rows.length;
      return { count: total, reviewable: null, items: rows.slice(0, 3).map(r => ({ who: '', when: shortDate(r.submittedAt ?? r.createdAt), what: text([r.draft?.ruleId, r.draft?.validFrom ? 'desde ' + periodLabel(r.draft.validFrom) : ''].filter(Boolean).join(' · ') || 'Propuesta enviada') })) }; } },
  // Datos familiares del período (lote de contratos) y cambios de encuadre de un legajo: «Ir a aprobar» abre su pantalla.
  { key: 'family', area: 'Liquidaciones', title: 'Datos familiares del período', href: '/nomina#familia', caps: ['workforce.employee.read', 'payroll.parameter.read', 'payroll.calculation.nominal.read'],
    url: ctx => '/api/internal-own-contract-family-payroll-facts-selection?resource=history&period=' + ctx.period, period: true,
    pick: p => proposals(p?.data?.proposals, x => Number.isInteger(x.itemCount) ? x.itemCount + (x.itemCount === 1 ? ' contrato' : ' contratos') : 'Propuesta de datos familiares') },
  { key: 'classification', area: 'Liquidaciones', title: 'Encuadre del período', href: '/nomina#encuadre', caps: ['workforce.employee.read', 'payroll.parameter.read'],
    url: () => '/api/internal-own-period-classification?resource=pending',
    pick: p => { const rows = list(p?.data?.proposals).filter(Boolean); return { count: rows.length, reviewable: rows.filter(r => r.canReview === true).length,
      items: rows.slice(0, 3).map(r => ({ who: text(r.authorLabel, 60), when: shortDate(r.createdAt), what: text([r.legajo ? 'Legajo ' + r.legajo : '', r.agreementCode ? 'convenio ' + r.agreementCode : '', r.categoryCode ? 'categoría ' + r.categoryCode : '', /^\d{4}-\d{2}/.test(r.period ?? '') ? periodLabel(r.period.slice(0, 7)) : ''].filter(Boolean).join(' · ')), href: '/nomina#encuadre' })) }; } },
  { key: 'agreement-time', area: 'Liquidaciones', title: 'Horas por convenio', href: '/nomina#horas-convenio', caps: ['workforce.employee.read', 'payroll.parameter.read'],
    url: ctx => '/api/internal-own-agreement-working-time?resource=bootstrap&period=' + ctx.period, pick: p => proposals(p?.data?.proposals), period: true },
  { key: 'bank-accounts', area: 'Liquidaciones', title: 'Cuentas bancarias', href: '/nomina#cuentas', caps: ['workforce.employee.read', 'payroll.parameter.read'],
    url: () => '/api/internal-own-bank-accounts?resource=bootstrap', pick: p => proposals(p?.data?.proposals, x => text(x.reason) + (Number.isInteger(x.accountCount) ? ' · ' + x.accountCount + ' cuentas' : '')) },
  { key: 'accounting', area: 'Liquidaciones', title: 'Asociaciones contables', href: '/nomina#contabilidad', caps: ['workforce.employee.read', 'payroll.parameter.read'],
    // Lectura liviana: sólo propuestas. Sin catálogos propios aprobados contesta «sin preparar» (ready=false) y nada espera.
    url: () => '/api/internal-own-payroll-accounting?resource=pending', pick: p => proposals(p?.data?.proposals) },
  { key: 'own-novelties', area: 'Novedades', title: 'Lotes de novedades', href: '/novedades#ownNativeBulkNovelties', caps: ['workforce.employee.read', 'payroll.novelty.read', 'payroll.novelty.nominal.read'],
    url: () => '/api/internal-own-payroll-novelties?resource=bootstrap',
    pick: p => { const rows = list(p?.data?.batches).filter(b => b?.status === 'submitted'); const can = p?.data?.permissions?.canApprove === true;
      return { count: rows.length, reviewable: can ? null : 0, items: rows.slice(0, 3).map(b => ({ who: '', when: '', what: [periodLabel(b.periodMonth), typeLabel(b.payrollType), Number.isInteger(b.rowCount) ? b.rowCount + (b.rowCount === 1 ? ' fila' : ' filas') : ''].filter(Boolean).join(' · ') })) }; } },
  { key: 'fixed-novelties', area: 'Novedades', title: 'Novedades fijas', href: '/novedades#fixedNovelties', caps: ['payroll.novelty.read', 'payroll.novelty.nominal.read'],
    url: () => '/api/internal-payroll-fixed-novelties?resource=list',
    pick: p => { const rows = list(p?.data?.rows).filter(r => r?.pending); return { count: rows.length, reviewable: rows.filter(r => r.pending.canReview === true).length,
      items: rows.slice(0, 3).map(r => ({ who: '', when: shortDate(r.pending.proposedAt), what: text(['Legajo ' + (r.subject?.legajo ?? '?'), r.pending.operation === 'annul' ? 'anular' : 'alta o cambio', r.pending.values?.conceptSourceId ? 'concepto ' + r.pending.values.conceptSourceId : ''].filter(Boolean).join(' · ')) })) }; } },
  { key: 'monthly-batches', area: 'Novedades', title: 'Lotes mensuales', href: '/novedades#lotes', caps: ['payroll.novelty.read'],
    url: () => '/api/internal-payroll-novelties?resource=bootstrap&version=2', pick: monthlyBatches },
  { key: 'monthly-annul', area: 'Novedades', title: 'Anulaciones de lotes', href: '/novedades#monthlyAnnul', caps: ['payroll.novelty.read', 'payroll.novelty.nominal.read'],
    url: () => '/api/internal-payroll-monthly-annul?resource=bootstrap', pick: p => proposals(p?.data?.proposals) },
  { key: 'monthly-correction', area: 'Novedades', title: 'Correcciones de lotes', href: '/novedades#monthlyCorrection', caps: ['payroll.novelty.read', 'payroll.novelty.nominal.read'],
    url: () => '/api/internal-payroll-monthly-correction?resource=bootstrap', pick: p => proposals(p?.data?.proposals) },
  { key: 'adoption', area: 'Personas', title: 'Altas al padrón propio', href: '/personal?adopcion=pendientes#legajos', caps: ['workforce.employee.read', 'employee.record.approve'],
    url: () => '/api/internal-municipal-adoption?resource=queue',
    pick: p => { const rows = list(p?.data?.rows).filter(r => r?.proposal?.status === 'pending'); return { count: rows.length, reviewable: rows.filter(r => r.independent === true).length,
      items: rows.slice(0, 3).map(r => ({ who: '', when: '', what: Number.isInteger(r.proposal.total) ? r.proposal.total + (r.proposal.total === 1 ? ' legajo' : ' legajos') : 'Propuesta de adopción' })) }; } },
  { key: 'clock-silence', area: 'Asistencia', title: 'Relojes sin datos', href: '/relojes', caps: ['attendance.read', 'attendance.review'],
    url: () => '/api/internal-clock-fleet', pick: silentClocks },
  { key: 'grh-sync', area: 'Personas', title: 'Bajas y altas desde GRH (lote)', href: '/personal?sincronizar=grh#legajos', caps: ['workforce.employee.read', 'employee.record.approve'],
    url: () => '/api/internal-employment-sync?resource=pending', pick: grhSyncBatches },
  { key: 'employment-lifecycle', area: 'Personas', title: 'Bajas y reingresos', href: '/personal#legajos', caps: ['workforce.employee.read', 'employee.record.approve'],
    url: () => '/api/internal-employment-lifecycle?resource=pending', pick: lifecycleMovements },
  { key: 'leave', area: 'Personas', title: 'Licencias solicitadas', href: '/acciones', caps: ['actions.read'],
    url: () => '/api/internal-actions?resource=list&caseType=leave_request&type=leave_request&view=authorized&status=submitted&page=1&limit=3',
    pick: p => { const rows = list(p?.data); const total = Number.isSafeInteger(p?.pagination?.total) ? p.pagination.total : rows.length;
      return { count: total, reviewable: null, items: rows.slice(0, 3).map(r => ({ who: text(r.subject?.displayName, 50), when: shortDate(r.updatedAt), what: text([r.subject?.legajo ? 'Legajo ' + r.subject.legajo : '', r.payload?.startsOn ? 'desde ' + r.payload.startsOn.split('-').reverse().join('/') : ''].filter(Boolean).join(' · ')) })) }; } },
]);

// Reviewed inside each person's record or per period+contract: no municipality-wide list exists to count them.
export const APPROVAL_ELSEWHERE = Object.freeze([
  { title: 'Bajas, reingresos y cambios de encuadre', where: 'en la ficha de cada persona', href: '/personal#legajos' },
  { title: 'Jornada de todo el padrón (aprobación por lote)', where: 'en Reglas y parámetros › Jornada contractual, sección «Jornada para varios legajos»', href: '/nomina#jornada' },
  { title: 'Antigüedad de todo el padrón (aprobación por lote)', where: 'en Reglas y parámetros › Antigüedad salarial, sección «Antigüedad para varios legajos»', href: '/nomina#antiguedad' },
  { title: 'Encuadre por período, jornada, antigüedad y datos fiscales de un legajo', where: 'en su pantalla, eligiendo legajo y mes', href: '/nomina#encuadre' },
  { title: 'Confirmar liquidaciones calculadas', where: 'arriba, en «Liquidaciones calculadas para confirmar», o en Liquidaciones › Calcular › Confirmar', href: '/nomina#calculo' },
]);

export function visibleApprovalSources(capabilities) {
  const caps = capabilities instanceof Set ? capabilities : new Set(list(capabilities));
  return APPROVAL_SOURCES.filter(s => s.caps.every(c => caps.has(c)));
}

/** Totals for the header: how many items wait and how many the account can decide. Unknown reviewable counts are excluded. */
export function approvalTotals(results) {
  let waiting = 0, reviewable = 0, unknown = 0;
  for (const r of list(results)) { if (!r || r.error || !Number.isInteger(r.count)) continue; waiting += r.count; if (Number.isInteger(r.reviewable)) reviewable += r.reviewable; else unknown += r.count; }
  return { waiting, reviewable, unknown };
}

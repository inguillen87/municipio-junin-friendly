// «Bajas y altas desde GRH»: lectura LOCAL del respaldo de GRH y comparación con el padrón propio.
// El archivo se lee en el navegador; al servidor van sólo legajo, fecha y motivo de cada movimiento.
// Fechas siempre dd/mm/aaaa y meses mm/aaaa, sin depender del idioma del navegador.

export const SYNC_VERSION = 'native-employment-sync.v1';
export const SYNC_MAX_ITEMS = 1200;
export const STALE_MONTHS = 12;
export class SyncInputError extends Error { constructor(message) { super(message); this.name = 'SyncInputError'; this.code = 'NATIVE_EMPLOYMENT_SYNC_INPUT_INVALID'; } }
const fail = message => { throw new SyncInputError(message || 'Datos de sincronización inválidos.'); };
const DAY = /^\d{4}-\d{2}-\d{2}$/, MONTH = /^\d{4}-\d{2}$/, UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i, LEGAJO = /^[0-9]{1,12}$/;
const exact = (v, keys) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join('|') === [...keys].sort().join('|');

/** Día de calendario válido (aaaa-mm-dd). */
export function isDay(v) {
 if (typeof v !== 'string' || !DAY.test(v)) return false;
 const [y, m, d] = v.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
 return y >= 1900 && y <= 2099 && t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
export const isMonth = v => typeof v === 'string' && MONTH.test(v) && +v.slice(5) >= 1 && +v.slice(5) <= 12 && +v.slice(0, 4) >= 1900;
/** dd/mm/aaaa (sin Intl: el formato no cambia con el idioma del navegador). */
export const dayLabel = v => isDay(v) ? v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4) : '';
export const monthLabel = v => isMonth(v) ? v.slice(5, 7) + '/' + v.slice(0, 4) : '';
/** Fecha y hora es-AR (dd/mm/aaaa hh:mm) en la hora de Mendoza, aunque el navegador esté en inglés. */
export function instantLabel(value) {
 const ms = Date.parse(value); if (!Number.isFinite(ms)) return '';
 const parts = Object.fromEntries(new Intl.DateTimeFormat('es-AR', {timeZone: 'America/Argentina/Mendoza', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(ms)).map(p => [p.type, p.value]));
 return parts.day + '/' + parts.month + '/' + parts.year + ' ' + parts.hour + ':' + parts.minute;
}
export function addDays(day, n) { const [y, m, d] = day.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d + n)); return t.toISOString().slice(0, 10); }
const monthIndex = v => +v.slice(0, 4) * 12 + (+v.slice(5, 7) - 1);
const monthFromIndex = i => String(Math.floor(i / 12)).padStart(4, '0') + '-' + String(i % 12 + 1).padStart(2, '0');
export const nextMonth = v => monthFromIndex(monthIndex(v) + 1);
export const monthEnd = v => addDays(nextMonth(v) + '-01', -1);
export const normalizeLegajo = v => { const s = String(v ?? '').trim(); return LEGAJO.test(s) ? String(Number(s)) : ''; };

// ---------------------------------------------------------------- lectura del respaldo (volcado de MySQL/MariaDB)
const INTERESTING = ['INSERT INTO `legajo` VALUES', 'INSERT INTO `calculo` VALUES', 'CREATE TABLE `legajo`', 'CREATE TABLE `calculo`', '-- Dump completed on', '  `', ') ENGINE'];

/** Lector incremental del respaldo: se le pasan pedazos de texto y guarda sólo lo necesario (legajo, egreso y meses liquidados). */
export class GrhDumpReader {
 constructor() {
  this.columns = {legajo: [], calculo: []}; this.table = null; this.rest = ''; this.keep = null;
  this.legajos = new Map(); this.lastPaid = new Map(); this.months = new Set(); this.firstMonth = null; this.lastMonth = null; this.completedOn = null;
  this.rows = {legajo: 0, calculo: 0}; this.bytes = 0;
 }
 push(text) {
  this.bytes += text.length; let start = 0;
  for (;;) {
   const nl = text.indexOf('\n', start);
   const piece = nl < 0 ? text.slice(start) : text.slice(start, nl);
   if (this.keep === null) { this.rest += piece; if (this.rest.length >= 40 || nl >= 0) { this.keep = INTERESTING.some(p => this.rest.startsWith(p)); if (!this.keep) this.rest = ''; } }
   else if (this.keep) this.rest += piece;
   if (nl < 0) break;
   if (this.keep !== false || this.rest) this.line(this.rest);
   this.rest = ''; this.keep = null; start = nl + 1;
  }
 }
 finish() { if (this.rest) this.line(this.rest); this.rest = ''; this.keep = null; return this.result(); }
 line(line) {
  if (line.startsWith('-- Dump completed on ')) { const m = /(\d{4}-\d{2}-\d{2})/.exec(line); if (m && isDay(m[1])) this.completedOn = m[1]; return; }
  let m = /^CREATE TABLE `(legajo|calculo)`/.exec(line); if (m) { this.table = m[1]; this.columns[this.table] = []; return; }
  if (this.table && line.startsWith('  `')) { this.columns[this.table].push(line.slice(3, line.indexOf('`', 3))); return; }
  if (this.table && line.startsWith(') ENGINE')) { this.table = null; return; }
  if (line.startsWith('INSERT INTO `legajo` VALUES')) this.tuples(line, 'legajo');
  else if (line.startsWith('INSERT INTO `calculo` VALUES')) this.tuples(line, 'calculo');
 }
 tuples(line, table) {
  const cols = this.columns[table], at = name => cols.indexOf(name);
  const want = table === 'legajo' ? [at('CODI_01'), at('LEGA_12'), at('FING_12'), at('FEGR_12')] : [at('CODI_01'), at('FECA_31'), at('TIPO_31'), at('LEGA_12')];
  if (want.some(i => i < 0)) fail('El archivo no tiene la tabla «' + table + '» de GRH con sus columnas.');
  const max = Math.max(...want), values = new Array(max + 1); let i = line.indexOf('VALUES ') + 7;
  const n = line.length;
  while (i < n) {
   if (line[i] !== '(') break; i++;
   let f = 0;
   for (;;) {
    let v;
    if (line[i] === "'") { let j = i + 1, s = ''; for (;;) { const c = line[j]; if (c === '\\') { s += line[j + 1]; j += 2; } else if (c === "'") { if (line[j + 1] === "'") { s += "'"; j += 2; } else break; } else { s += c; j++; } if (j >= n) fail('El archivo de GRH está cortado.'); } v = s; i = j + 1; }
    else { let j = i; while (j < n && line[j] !== ',' && line[j] !== ')') j++; v = line.slice(i, j); if (v === 'NULL') v = null; i = j; }
    if (f <= max) values[f] = v; f++;
    if (line[i] === ',') { i++; continue; }
    if (line[i] === ')') { i++; break; }
    fail('El archivo de GRH tiene un formato desconocido.');
   }
   this.row(table, want.map(k => values[k]));
   if (line[i] === ',') i++; else break;
  }
 }
 row(table, v) {
  this.rows[table]++;
  if (table === 'legajo') {
   const legajo = normalizeLegajo(v[1]); if (!legajo) return;
   const key = String(v[0]) + ':' + legajo, egress = isDay(v[3]) && v[3] !== '0000-00-00' ? v[3] : null, start = isDay(v[2]) ? v[2] : null;
   const prior = this.legajos.get(key);
   // Un legajo repetido (subrogancias) conserva el egreso si alguna fila lo tiene vacío: vigente gana.
   this.legajos.set(key, prior ? {egress: prior.egress === null || egress === null ? null : (prior.egress > egress ? prior.egress : egress), start: prior.start ?? start} : {egress, start});
   return;
  }
  // Mes liquidado = mes de la fecha de cálculo (FECA_31) de las liquidaciones mensuales (TIPO_31 = M).
  if (v[2] !== 'M' || !isDay(v[1])) return;
  const year = Number(v[1].slice(0, 4)), month = Number(v[1].slice(5, 7));
  const legajo = normalizeLegajo(v[3]); if (!legajo) return;
  const idx = year * 12 + month - 1, key = String(v[0]) + ':' + legajo;
  if ((this.lastPaid.get(key) ?? -1) < idx) this.lastPaid.set(key, idx);
  this.months.add(idx);
  if (this.firstMonth === null || idx < this.firstMonth) this.firstMonth = idx;
  if (this.lastMonth === null || idx > this.lastMonth) this.lastMonth = idx;
 }
 result() {
  if (!this.rows.legajo) fail('El archivo no tiene legajos de GRH. Elegí el respaldo completo de GRH (.sql o .sql.gz).');
  return {legajos: this.legajos, lastPaid: this.lastPaid, months: this.months, firstMonth: this.firstMonth === null ? null : monthFromIndex(this.firstMonth),
   lastMonth: this.lastMonth === null ? null : monthFromIndex(this.lastMonth), completedOn: this.completedOn, rows: {...this.rows}};
 }
}

/** Planilla de legajos (CSV con LEGA_12 y FEGR_12; CODI_01 opcional). Sin liquidaciones: sólo egresos. */
export function readLegajoCsv(text, companyId) {
 const lines = String(text).split(/\r?\n/).filter(l => l.trim()); if (!lines.length) fail('La planilla está vacía.');
 const sep = lines[0].includes(';') ? ';' : ',', head = lines[0].split(sep).map(h => h.trim().replace(/^"|"$/g, '').toUpperCase());
 const iL = head.indexOf('LEGA_12'), iE = head.indexOf('FEGR_12'), iC = head.indexOf('CODI_01'), iS = head.indexOf('FING_12');
 if (iL < 0 || iE < 0) fail('La planilla tiene que tener las columnas LEGA_12 y FEGR_12.');
 const legajos = new Map();
 const day = raw => { const s = String(raw ?? '').trim().replace(/^"|"$/g, ''); if (isDay(s)) return s; const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s); return m && isDay(m[3] + '-' + m[2] + '-' + m[1]) ? m[3] + '-' + m[2] + '-' + m[1] : null; };
 for (const l of lines.slice(1)) { const c = l.split(sep), legajo = normalizeLegajo(String(c[iL] ?? '').replace(/"/g, '')); if (!legajo) continue;
  const company = iC >= 0 ? String(c[iC]).replace(/"/g, '').trim() : String(companyId);
  legajos.set(company + ':' + legajo, {egress: day(c[iE]), start: iS >= 0 ? day(c[iS]) : null}); }
 if (!legajos.size) fail('La planilla no tiene legajos.');
 return {legajos, lastPaid: new Map(), months: new Set(), firstMonth: null, lastMonth: null, completedOn: null, rows: {legajo: legajos.size, calculo: 0}};
}

/** Lee un File del navegador: .sql.gz (descomprime en el navegador), .sql o .csv. Nada sale del equipo. */
export async function readGrhFile(file, {companyId, onProgress} = {}) {
 const name = String(file?.name ?? '').toLowerCase();
 if (name.endsWith('.csv')) return readLegajoCsv(await file.text(), companyId);
 let stream = file.stream(); if (name.endsWith('.gz')) stream = stream.pipeThrough(new DecompressionStream('gzip'));
 const reader = stream.pipeThrough(new TextDecoderStream('latin1')).getReader(), dump = new GrhDumpReader();
 let read = 0;
 for (;;) { const {value, done} = await reader.read(); if (done) break; dump.push(value); read += value.length; onProgress?.(read); }
 const out = dump.finish();
 if (!out.completedOn) { const m = /(\d{4})(\d{2})(\d{2})\d{0,2}/.exec(name); if (m && isDay(m[1] + '-' + m[2] + '-' + m[3])) out.completedOn = m[1] + '-' + m[2] + '-' + m[3]; }
 return out;
}

// ---------------------------------------------------------------- comparación
/**
 * Compara el padrón propio con GRH. Devuelve:
 *  terminate  (a) activos con egreso en GRH → baja con último día = egreso − 1;
 *  stale      activos sin egreso y sin liquidación en los últimos 12 meses (pero con alguna antes) → baja al fin del último mes liquidado;
 *  none       activos sin egreso y sin NINGUNA liquidación en el respaldo → «Corregir alta histórica»;
 *  recent     (c) cobraron hace poco pero no el último mes del respaldo → sólo aviso;
 *  missing    en GRH (sin egreso y liquidados el último mes) y no en el padrón propio → aviso de alta faltante;
 *  blocked    no se pueden preparar (egreso anterior al ingreso, movimiento pendiente, legajo ausente en GRH).
 */
export function compareRoster(roster, grh, {backupDate} = {}) {
 const company = String(roster.sourceCompanyId), out = {terminate: [], stale: [], none: [], recent: [], missing: [], blocked: [], counts: {}};
 const backup = backupDate || grh.completedOn, first = grh.firstMonth, hasPaid = grh.rows.calculo > 0;
 // Último mes = el último liquidado hasta el mes del respaldo (GRH puede tener meses posteriores preliquidados).
 const cap = backup ? monthIndex(backup.slice(0, 7)) : Infinity, upTo = [...(grh.months ?? [])].filter(i => i <= cap);
 const last = upTo.length ? monthFromIndex(Math.max(...upTo)) : null, lastIdxAll = last ? monthIndex(last) : null;
 const paidOf = key => { const p = grh.lastPaid.get(key); return p === undefined ? undefined : Math.min(p, lastIdxAll ?? p); };
 const own = new Map();
 for (const r of roster.rows) { const k = normalizeLegajo(r.legajo); if (k) own.set(k, (own.get(k) ?? []).concat(r)); }
 for (const [legajo, rows] of own) {
  const open = rows.filter(r => r.open);
  if (open.length !== 1) continue;
  const r = open[0], g = grh.legajos.get(company + ':' + legajo), base = {legajo: r.legajo, contractId: r.contractId, employeeName: r.employeeName ?? '', startDate: r.startDate};
  if (!g) { out.blocked.push({...base, why: 'absent'}); continue; }
  if (r.pending) { out.blocked.push({...base, why: 'pending'}); continue; }
  if (g.egress) {
   const date = addDays(g.egress, -1);
   if (r.startDate && date < r.startDate) out.blocked.push({...base, why: 'before-start', egress: g.egress});
   else out.terminate.push({...base, basis: 'egress', date, since: null, egress: g.egress});
   continue;
  }
  if (!hasPaid || !last) continue;
  const paid = paidOf(company + ':' + legajo);
  if (paid === undefined) { out.none.push({...base, basis: 'none', date: null, since: first}); continue; }
  const lastPaid = monthFromIndex(paid);
  if (monthIndex(last) - paid >= STALE_MONTHS) {
   const date = monthEnd(lastPaid);
   if (r.startDate && date < r.startDate) out.blocked.push({...base, why: 'before-start', lastPaid}); else out.stale.push({...base, basis: 'stale', date, since: nextMonth(lastPaid), lastPaid});
  } else if (paid < monthIndex(last)) out.recent.push({...base, lastPaid});
 }
 if (hasPaid && last) {
  const lastIdx = monthIndex(last);
  for (const [key, g] of grh.legajos) {
   const [c, legajo] = key.split(':'); if (c !== company || g.egress || own.has(legajo)) continue;
   if (paidOf(key) === lastIdx) out.missing.push({legajo, start: g.start});
  }
 }
 const byLegajo = (a, b) => Number(a.legajo) - Number(b.legajo);
 for (const k of ['terminate', 'stale', 'none', 'recent', 'missing', 'blocked']) { out[k].sort(byLegajo); out.counts[k] = out[k].length; }
 out.backupDate = backup; out.firstMonth = first; out.lastMonth = last;
 return out;
}

/** Cuerpo de «Preparar todo»: sólo legajo, fecha y motivo. */
export function buildPrepareBody(comparison, selected) {
 const pick = list => list.filter(x => !selected || selected.has(x.legajo));
 const items = [...pick(comparison.terminate), ...pick(comparison.stale), ...pick(comparison.none)].map(x => ({legajo: String(x.legajo), basis: x.basis, date: x.date, since: x.since}));
 return syncPrepareInput({version: SYNC_VERSION, backupDate: comparison.backupDate, firstMonth: comparison.firstMonth ?? (comparison.backupDate ? comparison.backupDate.slice(0, 7) : null), items});
}

// ---------------------------------------------------------------- contratos con el servidor
export function syncPrepareInput(v) {
 if (!exact(v, ['version', 'backupDate', 'firstMonth', 'items']) || v.version !== SYNC_VERSION || !isDay(v.backupDate) || !isMonth(v.firstMonth) || v.firstMonth + '-01' > v.backupDate) fail('Falta la fecha del respaldo de GRH o su primer mes.');
 if (!Array.isArray(v.items) || !v.items.length || v.items.length > SYNC_MAX_ITEMS) fail('El lote tiene que tener entre 1 y ' + SYNC_MAX_ITEMS + ' movimientos.');
 const seen = new Set();
 const items = v.items.map(x => {
  if (!exact(x, ['legajo', 'basis', 'date', 'since']) || typeof x.legajo !== 'string' || !LEGAJO.test(x.legajo) || seen.has(x.legajo)) fail('Hay un legajo inválido o repetido.');
  seen.add(x.legajo);
  if (x.basis === 'egress' && !(isDay(x.date) && x.since === null)) fail('Falta la fecha de egreso de un legajo.');
  if (x.basis === 'stale' && !(isDay(x.date) && isMonth(x.since) && x.since === nextMonth(x.date.slice(0, 7)) && x.since >= v.firstMonth)) fail('Fechas inválidas en un legajo sin liquidaciones.');
  if (x.basis === 'none' && !(x.date === null && x.since === v.firstMonth)) fail('Fechas inválidas en una corrección de alta.');
  if (!['egress', 'stale', 'none'].includes(x.basis)) fail('Tipo de movimiento inválido.');
  return {legajo: x.legajo, basis: x.basis, date: x.date, since: x.since};
 });
 return {version: SYNC_VERSION, backupDate: v.backupDate, firstMonth: v.firstMonth, items};
}
export function syncReviewInput(v) {
 if (!exact(v, ['version', 'batchId', 'decision']) || v.version !== SYNC_VERSION || typeof v.batchId !== 'string' || !UUID.test(v.batchId) || !['approve', 'reject'].includes(v.decision)) fail('Decisión inválida.');
 return {version: SYNC_VERSION, batchId: v.batchId.toLowerCase(), decision: v.decision};
}
const contract = ok => { if (!ok) { const e = new Error('La respuesta no coincide con lo esperado.'); e.code = 'NATIVE_EMPLOYMENT_SYNC_CONTRACT_INVALID'; e.status = 503; throw e; } };
const str = v => v === null || typeof v === 'string';
export function validateSyncRoster(v) {
 contract(exact(v, ['version', 'today', 'sourceCompanyId', 'rows', 'permissions']) && v.version === 'native-employment-sync-roster.v1' && isDay(v.today) && Number.isSafeInteger(v.sourceCompanyId)
  && Array.isArray(v.rows) && v.rows.length <= 20000 && exact(v.permissions, ['canPrepare', 'prepareBlocked', 'canReview']) && typeof v.permissions.canPrepare === 'boolean' && typeof v.permissions.canReview === 'boolean'
  && v.rows.every(r => exact(r, ['contractId', 'legajo', 'employeeName', 'startDate', 'endDate', 'active', 'open', 'voided', 'pending']) && UUID.test(r.contractId) && str(r.legajo) && str(r.employeeName)
   && (r.startDate === null || isDay(r.startDate)) && (r.endDate === null || isDay(r.endDate)) && ['active', 'open', 'voided', 'pending'].every(k => typeof r[k] === 'boolean')));
 return v;
}
const ITEM = ['legajo', 'contractId', 'basis', 'kind', 'date', 'since', 'fallback', 'proposalId', 'employeeName', 'status'];
export function validateSyncPending(v) {
 contract(exact(v, ['version', 'batches']) && v.version === 'native-employment-sync-pending.v1' && Array.isArray(v.batches) && v.batches.length <= 10
  && v.batches.every(b => exact(b, ['id', 'backupDate', 'firstMonth', 'createdAt', 'authorLabel', 'status', 'decision', 'items', 'skipped', 'canReview']) && UUID.test(b.id) && isDay(b.backupDate) && isMonth(b.firstMonth)
   && ['pending', 'approved', 'rejected'].includes(b.status) && typeof b.canReview === 'boolean' && Array.isArray(b.items) && Array.isArray(b.skipped)
   && b.items.every(x => exact(x, ITEM) && ['terminate', 'void'].includes(x.kind) && ['egress', 'stale', 'none'].includes(x.basis) && ['pending', 'approved', 'rejected'].includes(x.status) && (x.date === null || isDay(x.date)))));
 return v;
}
export function validateSyncPrepareReceipt(v) {
 contract(exact(v, ['version', 'operation', 'batchId', 'status', 'terminate', 'void', 'fallback', 'skipped', 'replayed']) && v.version === SYNC_VERSION && v.operation === 'prepare' && UUID.test(v.batchId)
  && v.status === 'pending' && [v.terminate, v.void, v.fallback].every(Number.isSafeInteger) && Array.isArray(v.skipped) && typeof v.replayed === 'boolean');
 return v;
}
export function validateSyncReviewReceipt(v) {
 contract(exact(v, ['version', 'operation', 'batchId', 'status', 'applied', 'notApplied', 'alreadyDecided', 'results', 'replayed']) && v.version === SYNC_VERSION && v.operation === 'review' && UUID.test(v.batchId)
  && ['approved', 'rejected'].includes(v.status) && [v.applied, v.notApplied, v.alreadyDecided].every(Number.isSafeInteger) && Array.isArray(v.results) && typeof v.replayed === 'boolean');
 return v;
}

// ---------------------------------------------------------------- textos
export const BLOCKED_TEXT = Object.freeze({absent: 'no figura en GRH', pending: 'ya tiene un movimiento pendiente', 'before-start': 'la fecha de GRH es anterior al ingreso'});
export const SKIPPED_TEXT = code => ({NOT_FOUND: 'no está en el padrón propio', AMBIGUOUS: 'el legajo está repetido en el padrón', DATES_INVALID: 'la fecha no cierra con su período laboral', DATES_REQUIRED: 'faltan fechas laborales comprobadas',
 PENDING_EXISTS: 'ya tenía un movimiento pendiente', VOID_WITHDRAWN: 'el alta ya estaba corregida', NO_CHANGE: 'no cambia nada', LIMIT: 'se alcanzó el límite de propuestas', BUSY: 'había otra operación en curso'})[code] ?? 'no se pudo preparar';
export const RESULT_TEXT = s => ({approved: 'aprobada', rejected: 'rechazada', not_applied: 'no aplicada', already_approved: 'ya estaba aprobada', already_rejected: 'ya estaba rechazada'})[s] ?? s;
export function itemLabel(x) {
 if (x.kind === 'void') return 'Corregir alta histórica · sin liquidaciones en GRH desde ' + monthLabel(x.since);
 if (x.basis === 'egress') return 'Baja · último día ' + dayLabel(x.date) + (x.egress ? ' (egreso en GRH ' + dayLabel(x.egress) + ')' : '');
 if (x.basis === 'stale') return 'Baja · último día ' + dayLabel(x.date) + ' · sin liquidaciones en GRH desde ' + monthLabel(x.since);
 return 'Baja · último día ' + dayLabel(x.date) + ' · sin liquidaciones en GRH desde ' + monthLabel(x.since) + ' (tiene cálculo propio)';
}
export const reasonText = (basis, {backupDate, since}) => basis === 'egress' ? 'Egreso registrado en GRH (respaldo ' + dayLabel(backupDate) + ')' : 'Sin liquidaciones en GRH desde ' + monthLabel(since) + ' (respaldo ' + dayLabel(backupDate) + ')';

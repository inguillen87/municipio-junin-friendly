// «Archivo histórico de GRH» (migración 314): lectura del respaldo de GRH y armado de la importación por partes.
// Sin DOM: lo usan la pantalla (navegador) y scripts/grh-archive-import.mjs (Node). El respaldo se lee en la computadora;
// al servidor van el manifiesto (huella del respaldo, cantidades, suma de importes y huella de cada parte) y las partes.
// El armado es determinístico: dos lecturas del mismo respaldo dan exactamente las mismas partes y huellas, así la
// primera lectura arma el manifiesto y la segunda sube las partes sin guardar todo en memoria.
// Fechas siempre dd/mm/aaaa y meses mm/aaaa (sin depender del idioma del navegador); importes con formato es-AR.
import {OWN_RECEIPT_READ} from './own-payroll-receipt-model.js';

export const GRH_ARCHIVE_ENDPOINT = '/api/internal-grh-archive';
export const GRH_ARCHIVE_VERSION = 'grh-archive.v1';
export const GRH_ARCHIVE_MANIFEST_VERSION = 'grh-archive-manifest.v1';
export const GRH_ARCHIVE_READ = OWN_RECEIPT_READ;
export const GRH_ARCHIVE_IMPORT = Object.freeze([...OWN_RECEIPT_READ, 'payroll.receipt.prepare']);
export const GRH_ARCHIVE_REVIEW = Object.freeze([...OWN_RECEIPT_READ, 'payroll.receipt.approve']);
export const GRH_ARCHIVE_SOURCE_LABEL = 'Fuente: GRH (histórico)';
export const GRH_ARCHIVE_PART_MAX_BYTES = 1000000;
export const GRH_ARCHIVE_PART_MAX_RECEIPTS = 2000;
export const GRH_ARCHIVE_REQUEST_MAX_BYTES = 3145728;
const EMPLOYEES_PER_PART = 1000, HISTORY_PER_PART = 2000;
/** Sólo el tipo M tiene nombre verificado en GRH («M - Mensuales»); el resto se muestra con su letra, sin adivinar. */
export const GRH_ARCHIVE_RUN_TYPES = Object.freeze({M: 'Mensuales'});
export const runTypeLabel = t => GRH_ARCHIVE_RUN_TYPES[t] ? t + ' · ' + GRH_ARCHIVE_RUN_TYPES[t] : 'Tipo ' + t;

export class GrhArchiveInputError extends Error { constructor(message) { super(message); this.name = 'GrhArchiveInputError'; this.code = 'GRH_ARCHIVE_INPUT_INVALID'; } }
const fail = message => { throw new GrhArchiveInputError(message); };

// ------------------------------------------------------------------ formatos es-AR
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export function isDay(v) {
 if (typeof v !== 'string' || !DAY.test(v)) return false;
 const [y, m, d] = v.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d)); t.setUTCFullYear(y);
 return y >= 1000 && y <= 2999 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
export const isPeriod = v => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
export const dayLabel = v => isDay(v) ? v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4) : '';
export const periodLabel = v => isPeriod(v) ? v.slice(5, 7) + '/' + v.slice(0, 4) : '';
/** «aaaa-mm» o «mm/aaaa» (también m/aaaa) → aaaa-mm; vacío si no es un mes válido. */
export function parsePeriod(text) {
 const s = String(text ?? '').trim(); if (isPeriod(s)) return s;
 const m = /^(\d{1,2})[/-](\d{4})$/.exec(s); if (!m) return '';
 const out = m[2] + '-' + m[1].padStart(2, '0'); return isPeriod(out) ? out : '';
}
/** Importe exacto (texto con punto decimal) → «1.234,56» (sin Intl, no cambia con el idioma). */
export function moneyLabel(v) {
 const s = String(v ?? ''); const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s); if (!m) return '';
 const dec = ((m[3] ?? '') + '00').slice(0, Math.max(2, (m[3] ?? '').length));
 return m[1] + m[2].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + dec;
}
/** Centavos (texto entero) → «1.234,56». */
export const centsLabel = c => { let b = BigInt(c); const neg = b < 0n; if (neg) b = -b; return (neg ? '-' : '') + moneyLabel(String(b / 100n) + '.' + String(b % 100n).padStart(2, '0')); };
export const quantityLabel = v => { const s = String(v ?? ''); if (!/^-?\d+(\.\d+)?$/.test(s)) return ''; const t = s.includes('.') ? s.replace(/0+$/, '').replace(/\.$/, '') : s; return t.replace('.', ','); };
/** Fecha y hora es-AR en la hora de Mendoza, aunque el navegador esté en inglés. */
export function instantLabel(value) {
 const ms = Date.parse(value); if (!Number.isFinite(ms)) return '';
 const p = Object.fromEntries(new Intl.DateTimeFormat('es-AR', {timeZone: 'America/Argentina/Mendoza', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'}).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
 return p.day + '/' + p.month + '/' + p.year + ' ' + p.hour + ':' + p.minute;
}
export const countLabel = n => String(Math.trunc(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

// ------------------------------------------------------------------ lectura del volcado (MySQL/MariaDB)
export const GRH_ARCHIVE_TABLES = Object.freeze(['calculo', 'concepto', 'histocal', 'totpago', 'legajo', 'persona', 'histolegajo']);
/** Lector incremental: recibe pedazos de texto y entrega cada fila de las tablas pedidas como objeto columna → texto. */
export class GrhSqlDumpReader {
 constructor(onRow, tables = GRH_ARCHIVE_TABLES) {
  this.onRow = onRow; this.tables = new Set(tables); this.columns = new Map(); this.table = null; this.rest = ''; this.keep = null;
  this.completedOn = null; this.database = null; this.rows = Object.fromEntries(tables.map(t => [t, 0]));
 }
 push(text) {
  let start = 0;
  for (;;) {
   const nl = text.indexOf('\n', start), piece = nl < 0 ? text.slice(start) : text.slice(start, nl);
   if (this.keep === null) { this.rest += piece; if (this.rest.length >= 40 || nl >= 0) { this.keep = this.interesting(this.rest); if (!this.keep) this.rest = ''; } }
   else if (this.keep) this.rest += piece;
   if (nl < 0) break;
   if (this.keep) this.line(this.rest);
   this.rest = ''; this.keep = null; start = nl + 1;
  }
 }
 finish() { if (this.keep && this.rest) this.line(this.rest); this.rest = ''; this.keep = null; return {completedOn: this.completedOn, database: this.database, rows: {...this.rows}}; }
 interesting(s) { return s.startsWith('INSERT INTO `') || s.startsWith('CREATE TABLE `') || s.startsWith('-- ') || (this.table !== null && (s.startsWith('  `') || s.startsWith(')'))); }
 line(line) {
  if (line.startsWith('-- ')) {
   if (line.startsWith('-- Dump completed on ')) { const m = /(\d{4}-\d{2}-\d{2})/.exec(line); if (m && isDay(m[1])) this.completedOn = m[1]; }
   const d = /Database: ([A-Za-z0-9_]{1,64})\s*$/.exec(line); if (d) this.database = d[1];
   return;
  }
  let m = /^CREATE TABLE `([A-Za-z0-9_]+)`/.exec(line);
  if (m) { this.table = this.tables.has(m[1]) ? m[1] : ''; if (this.table) this.columns.set(this.table, []); return; }
  if (this.table !== null && line.startsWith('  `')) { if (this.table) this.columns.get(this.table).push(line.slice(3, line.indexOf('`', 3))); return; }
  if (this.table !== null && line.startsWith(')')) { this.table = null; return; }
  m = /^INSERT INTO `([A-Za-z0-9_]+)` VALUES /.exec(line);
  if (m && this.tables.has(m[1])) this.tuples(line, m[1], m[0].length);
 }
 tuples(line, table, at) {
  const cols = this.columns.get(table); if (!cols?.length) fail('El respaldo no trae la estructura de la tabla «' + table + '» antes de sus datos.');
  const n = line.length, width = cols.length; let i = at;
  while (i < n) {
   if (line.charCodeAt(i) !== 40) fail('El respaldo de GRH tiene un formato desconocido (' + table + ').'); i++;
   const row = {}; let f = 0;
   for (;;) {
    let v;
    if (line.charCodeAt(i) === 39) {
     let j = i + 1, s = '';
     for (;;) {
      const q = line.indexOf("'", j), b = line.indexOf('\\', j);
      if (q < 0) fail('El respaldo de GRH está cortado (' + table + ').');
      if (b >= 0 && b < q) { s += line.slice(j, b); const x = line[b + 1]; s += x === 'n' ? '\n' : x === 'r' ? '\r' : x === 't' ? '\t' : x === '0' ? '\0' : x === 'Z' ? '\x1a' : x; j = b + 2; continue; }
      s += line.slice(j, q);
      if (line.charCodeAt(q + 1) === 39) { s += "'"; j = q + 2; continue; }
      i = q + 1; break;
     }
     v = s;
    } else {
     let j = i; while (j < n) { const c = line.charCodeAt(j); if (c === 44 || c === 41) break; j++; }
     v = line.slice(i, j).trim(); if (v === 'NULL') v = null; i = j;
    }
    if (f < width) row[cols[f]] = v; f++;
    const c = line.charCodeAt(i);
    if (c === 44) { i++; continue; }
    if (c === 41) { i++; break; }
    fail('El respaldo de GRH tiene un formato desconocido (' + table + ').');
   }
   if (f !== width) fail('La tabla «' + table + '» del respaldo cambió de forma (' + f + ' columnas en vez de ' + width + ').');
   this.rows[table]++; this.onRow(table, row);
   const c = line.charCodeAt(i); if (c === 44) i++; else break;
  }
 }
}

// ------------------------------------------------------------------ armado de la importación
const clean = v => v === null || v === undefined ? null : String(v).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim() || null;
const code = v => { const s = clean(v); return s === null ? null : s.slice(0, 20); };
const legajoOf = v => { const s = String(v ?? '').trim(); return /^\d{1,9}$/.test(s) ? String(Number(s)) : ''; };
const yearOf = v => { const s = String(v ?? '').trim(); return /^\d{1,4}$/.test(s) ? String(Number(s)) : ''; };
const monthOf = v => { const s = String(v ?? '').trim(); return /^\d{1,2}$/.test(s) && +s >= 1 && +s <= 12 ? String(Number(s)) : ''; };
const dayOrNull = v => { const s = String(v ?? '').trim().slice(0, 10); return isDay(s) ? s : null; };
const qtyOf = v => { const s = String(v ?? '0').trim(); if (/^-?\d{1,12}(\.\d{1,4})?$/.test(s)) return s; fail('Una cantidad del respaldo no tiene un formato válido.'); };
function amountOf(v) {
 const s = String(v ?? '').trim(), m = /^(-?)(\d{1,13})(?:\.(\d{1,2}))?$/.exec(s);
 if (!m) fail('Un importe del respaldo no tiene un formato válido (se admiten hasta 2 decimales).');
 return m[1] + m[2] + '.' + ((m[3] ?? '') + '00').slice(0, 2);
}
const cents = a => { const neg = a.startsWith('-'), [i, d] = a.replace('-', '').split('.'); const c = BigInt(i) * 100n + BigInt(d); return neg ? -c : c; };
export const periodOf = (year, month) => year.padStart(4, '0') + '-' + month.padStart(2, '0');

/**
 * Arma manifiesto y partes. emit(seq, kind, rows, data, sha256) se llama por cada parte (puede ser async); sha256(text)
 * devuelve la huella hex (async en el navegador). Las filas llegan con row(table, objeto). Las líneas de «calculo»
 * tienen que venir agrupadas por recibo (el respaldo está ordenado por su clave primaria).
 */
export class GrhArchiveBuilder {
 constructor({sha256, emit = null, partMaxBytes = GRH_ARCHIVE_PART_MAX_BYTES, partMaxReceipts = GRH_ARCHIVE_PART_MAX_RECEIPTS} = {}) {
  if (typeof sha256 !== 'function') throw TypeError('sha256 requerido');
  Object.assign(this, {sha256, emit, partMaxBytes, partMaxReceipts});
  this.company = null; this.concepts = {}; this.runs = new Map(); this.legajos = new Map(); this.personas = new Map(); this.history = [];
  this.current = null; this.seen = new Set(); this.buffer = []; this.bufferBytes = 2; this.parts = []; this.queue = Promise.resolve();
  this.counts = {receipts: 0, lines: 0, mixedEncuadre: 0}; this.amountCents = 0n; this.legajoSet = new Set(); this.months = new Set();
  this.firstPeriod = null; this.lastPeriod = null; this.periodChecks = new Map();
 }
 companyOk(v) {
  const c = String(v ?? '').trim(); if (!/^[0-9A-Za-z]{1,10}$/.test(c)) fail('El respaldo tiene una empresa (CODI_01) inválida.');
  if (this.company === null) this.company = c; return this.company === c;
 }
 row(table, r) {
  if (table === 'calculo') return this.line(r);
  if (table === 'concepto') { const k = clean(r.CODI_27); if (!k || !/^[0-9A-Za-z]{1,10}$/.test(k)) fail('Un concepto del respaldo tiene un código inválido.'); this.concepts[k] = [clean(r.DETA_15)?.slice(0, 120) ?? null, clean(r.TIPO_15)?.slice(0, 4) ?? null, clean(r.TOTA_15)?.slice(0, 10) ?? null]; return; }
  if (table === 'histocal' || table === 'totpago') {
   if (this.company !== null && String(r.CODI_01).trim() !== this.company) return;
   const y = yearOf(r.PERI_31), m = monthOf(r.MES_31), t = String(r.TIPO_31 ?? '').trim(); if (!y || !m || !/^[A-Z]$/.test(t)) return;
   const paid = dayOrNull(r.FECA_31), key = [r.CODI_01, y, m, t, paid].join('|'), run = this.runs.get(key) ?? {company: String(r.CODI_01).trim(), y, m, t, paid, closed: null, totals: {}};
   if (table === 'histocal') run.closed = clean(r.CIER_31)?.slice(0, 4) ?? null;
   else run.totals = {taxable: clean(r.THCA_65), exempt: clean(r.THSA_65), deductions: clean(r.TRET_65), net: clean(r.NETO_65), employer: clean(r.TAPO_65), legajos: clean(r.LEGA_65), records: clean(r.TLEG_65)};
   this.runs.set(key, run); return;
  }
  if (table === 'legajo') { const l = legajoOf(r.LEGA_12); if (l) this.legajos.set(String(r.CODI_01).trim() + '|' + l, r); return; }
  if (table === 'persona') { if (r.IDPERSONA !== null) this.personas.set(String(r.CODI_01).trim() + '|' + String(r.IDPERSONA).trim(), r); return; }
  if (table === 'histolegajo') { this.history.push(r); }
 }
 line(r) {
  if (!this.companyOk(r.CODI_01)) fail('El respaldo tiene liquidaciones de más de una empresa (CODI_01). Se importa una sola.');
  const legajo = legajoOf(r.LEGA_12), year = yearOf(r.PERI_31), month = monthOf(r.MES_31), type = String(r.TIPO_31 ?? '').trim(), paid = dayOrNull(r.FECA_31);
  if (!legajo || !year || !month || !/^[A-Z]$/.test(type) || !paid) fail('Una línea de liquidación del respaldo no tiene legajo, período, tipo o fecha válidos.');
  const key = legajo + '|' + year + '|' + month + '|' + type + '|' + paid, cc = clean(r.CODI_27);
  if (!cc || !/^[0-9A-Za-z]{1,10}$/.test(cc)) fail('Una línea de liquidación tiene un concepto inválido.');
  const encuadre = [code(r.CODI_02), code(r.CODI_06), code(r.CODI_07), code(r.CODI_17)];
  if (!this.current || this.current.key !== key) {
   this.closeReceipt();
   if (this.seen.has(key)) fail('Las líneas de un recibo no vienen juntas en el respaldo; no se puede importar por partes.');
   this.seen.add(key); this.current = {key, row: [legajo, year, month, type, paid, ...encuadre, []], encuadre: encuadre.join('|'), mixed: false};
  } else if (encuadre.join('|') !== this.current.encuadre) this.current.mixed = true;
  const amount = amountOf(r.IMPO_31); this.current.row[9].push([cc, qtyOf(r.CANT_31), amount]);
  this.counts.lines++; this.amountCents += cents(amount);
 }
 closeReceipt() {
  const c = this.current; if (!c) return; this.current = null;
  const [legajo, year, month] = c.row, period = periodOf(year, month);
  this.counts.receipts++; if (c.mixed) this.counts.mixedEncuadre++;
  // Año mal cargado en GRH (se conserva tal cual): no tiene 4 cifras o está a más de un año de la fecha de pago. El tope
  // superior (mes siguiente al respaldo) se aplica al final, cuando se conoce la fecha del respaldo.
  const check = this.periodChecks.get(period) ?? [0, 0]; check[year.length === 4 && Math.abs(+year - +c.row[4].slice(0, 4)) <= 1 ? 0 : 1]++; this.periodChecks.set(period, check);
  this.legajoSet.add(legajo); this.months.add(period);
  if (this.firstPeriod === null || period < this.firstPeriod) this.firstPeriod = period;
  if (this.lastPeriod === null || period > this.lastPeriod) this.lastPeriod = period;
  const text = JSON.stringify(c.row);
  if (this.buffer.length && (this.buffer.length >= this.partMaxReceipts || this.bufferBytes + text.length + 1 > this.partMaxBytes)) this.flush('receipts');
  this.buffer.push(text); this.bufferBytes += text.length + 1;
 }
 flush(kind) {
  if (!this.buffer.length) return;
  const data = '[' + this.buffer.join(',') + ']', rows = this.buffer.length, seq = this.parts.length; this.buffer = []; this.bufferBytes = 2;
  const entry = [kind, rows, null]; this.parts.push(entry);
  this.queue = this.queue.then(async () => { entry[2] = await this.sha256(data); if (this.emit) await this.emit(seq, kind, rows, data, entry[2]); });
 }
 /** Espera la parte en curso (para no leer más rápido de lo que se sube). */
 drain() { return this.queue; }
 async finish({source}) {
  this.closeReceipt(); this.flush('receipts');
  if (!this.counts.receipts) fail('El respaldo no tiene liquidaciones (tabla «calculo»).');
  const company = this.company, employees = [];
  for (const [key, r] of this.legajos) {
   if (!key.startsWith(company + '|')) continue;
   const p = this.personas.get(company + '|' + String(r.IDPERSONA ?? '').trim()) ?? {};
   employees.push([key.slice(company.length + 1), {name: clean(p.NOMB_12)?.slice(0, 160) ?? null, cuil: clean(p.CUIL_12)?.slice(0, 20) ?? null, documentNumber: clean(p.NUDO_12)?.slice(0, 20) ?? null,
    entryDate: dayOrNull(r.FING_12), exitDate: dayOrNull(r.FEGR_12), agreement: code(r.CODI_02), category: code(r.CODI_10), sector: code(r.CODI_07), costCenter: code(r.CODI_06)}]);
  }
  employees.sort((a, b) => +a[0] - +b[0]);
  for (let i = 0; i < employees.length; i += EMPLOYEES_PER_PART) { this.buffer = employees.slice(i, i + EMPLOYEES_PER_PART).map(x => JSON.stringify(x)); this.flush('employees'); }
  const history = [];
  for (const r of this.history) {
   if (String(r.CODI_01 ?? '').trim() !== company) continue;
   const id = String(r.ID ?? '').trim(), legajo = legajoOf(r.LEGA_12), y = yearOf(r.PERI_31), m = monthOf(r.MES_31), t = String(r.TIPO_31 ?? '').trim();
   if (!/^[0-9A-Za-z-]{1,20}$/.test(id) || !legajo || !y || !m || !/^[A-Z]$/.test(t)) continue;
   const txt = v => clean(v)?.slice(0, 160) ?? null;
   history.push([id, legajo, y, m, t, dayOrNull(r.FECA_31), {agreementId: txt(r.IDCONVENIO), agreement: txt(r.CONVENIO), category: txt(r.CATEGORIA), position: txt(r.CARGO), budgetStructure: txt(r.ESTRUCTURAPRESU),
    budgetDetail: txt(r.PRESUDETALLE), distributionId: txt(r.IDREPARTICION), distribution: txt(r.REPARTICION), area: txt(r.AREA), name: txt(r.NOMBEMP)}]);
  }
  history.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
  for (let i = 0; i < history.length; i += HISTORY_PER_PART) { this.buffer = history.slice(i, i + HISTORY_PER_PART).map(x => JSON.stringify(x)); this.flush('history'); }
  await this.queue;
  const runs = [...this.runs.values()].filter(r => r.company === company).sort((a, b) => periodOf(a.y, a.m) < periodOf(b.y, b.m) ? -1 : periodOf(a.y, a.m) > periodOf(b.y, b.m) ? 1 : (a.t + (a.paid ?? '')).localeCompare(b.t + (b.paid ?? '')))
   .map(r => [r.y, r.m, r.t, r.paid, r.closed, r.totals]);
  // Tope: el mes siguiente al del respaldo (sin fecha de respaldo, 12/2099). Igual que el recuento del servidor.
  const c0 = source.completedOn, top = c0 ? (+c0.slice(5, 7) === 12 ? String(+c0.slice(0, 4) + 1) + '-01' : c0.slice(0, 5) + String(+c0.slice(5, 7) + 1).padStart(2, '0')) : '2099-12';
  let regularFirst = null, regularLast = null, anomalous = 0;
  for (const [period, [ok, bad]] of this.periodChecks) { if (period < '2000-01' || period > top) { anomalous += ok + bad; continue; } anomalous += bad; if (ok) { if (regularFirst === null || period < regularFirst) regularFirst = period; if (regularLast === null || period > regularLast) regularLast = period; } }
  const manifest = {version: GRH_ARCHIVE_MANIFEST_VERSION, receipts: this.counts.receipts, lines: this.counts.lines, amountCents: this.amountCents.toString(), legajos: this.legajoSet.size, months: this.months.size,
   firstPeriod: this.firstPeriod, lastPeriod: this.lastPeriod, regularFirstPeriod: regularFirst, regularLastPeriod: regularLast, employees: employees.length, history: history.length, runs: runs.length, concepts: Object.keys(this.concepts).length,
   anomalousPeriods: anomalous, mixedEncuadre: this.counts.mixedEncuadre, parts: this.parts.map(p => [...p])};
  return {version: GRH_ARCHIVE_VERSION, source: {...source, company}, manifest, concepts: this.concepts, runs};
 }
}
/** Valida el cuerpo de inicio antes de mandarlo (mismas reglas que el servidor, en lo esencial). */
export function grhArchiveStartBody(v) {
 const keys = o => o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).sort().join('|') : '';
 if (keys(v) !== 'concepts|manifest|runs|source|version' || v.version !== GRH_ARCHIVE_VERSION) fail('Importación inválida.');
 if (keys(v.source) !== 'company|completedOn|database|kind|name|sha256' || !/^[a-f0-9]{64}$/.test(v.source.sha256) || !['sql_gz', 'sqlite_cache'].includes(v.source.kind)) fail('Procedencia del respaldo inválida.');
 const m = v.manifest; if (m?.version !== GRH_ARCHIVE_MANIFEST_VERSION || !Array.isArray(m.parts) || !m.parts.length || m.parts.length > 5000 || m.parts.some(p => !/^[a-f0-9]{64}$/.test(p[2] ?? ''))) fail('Manifiesto inválido.');
 if (JSON.stringify(v).length > GRH_ARCHIVE_REQUEST_MAX_BYTES - 4096) fail('El manifiesto supera el tamaño permitido.');
 return v;
}
/** Resumen legible de un manifiesto (sólo cantidades). */
export function manifestLines(m) {
 return [['Recibos', countLabel(m.receipts)], ['Líneas (conceptos)', countLabel(m.lines)], ['Legajos con recibos', countLabel(m.legajos)], ['Meses', countLabel(m.months)],
  ['Desde', periodLabel(m.regularFirstPeriod ?? m.firstPeriod)], ['Hasta', periodLabel(m.regularLastPeriod ?? m.lastPeriod)], ['Suma de importes', '$ ' + centsLabel(m.amountCents)],
  ['Legajos (datos personales)', countLabel(m.employees)], ['Historia del legajo', countLabel(m.history)], ['Liquidaciones', countLabel(m.runs)], ['Conceptos', countLabel(m.concepts)]]
  .concat(m.anomalousPeriods ? [['Recibos con año fuera de rango en GRH (se conservan tal cual)', countLabel(m.anomalousPeriods)], ['Rango tal cual GRH (con esos años)', periodLabel(m.firstPeriod) + ' a ' + periodLabel(m.lastPeriod)]] : [])
  .concat(m.mixedEncuadre ? [['Recibos con encuadre distinto entre líneas (se toma la primera)', countLabel(m.mixedEncuadre)]] : []);
}
/** Agrupa las líneas de un recibo para mostrarlo: haberes, descuentos, contribuciones, totales y otros (por tipo de GRH). */
export function receiptSections(lines) {
 const group = t => ['1', '2', '3'].includes(t) ? 'haberes' : ['4', '5', '6'].includes(t) ? 'descuentos' : t === '7' ? 'contribuciones' : t === '9' ? 'totales' : 'otros';
 const out = {haberes: [], descuentos: [], contribuciones: [], totales: [], otros: []};
 for (const l of lines ?? []) out[group(l.type)].push(l);
 return out;
}
export const GRH_ARCHIVE_SECTION_LABELS = Object.freeze({haberes: 'Haberes', descuentos: 'Descuentos', contribuciones: 'Contribuciones patronales', totales: 'Totales del recibo', otros: 'Otros conceptos'});

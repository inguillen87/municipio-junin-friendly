// Fuentes propias con corte explícito (migración 315): Estructura, Ausentismo, Licencias y estados del padrón leídos de
// MuniControl; los meses ANTERIORES al corte, del archivo histórico de GRH aprobado (314). Este módulo es puro (sin DOM):
// validación de consultas, rangos por defecto, etiquetas es-AR y armado de bloques con su procedencia.
// Reglas: cada bloque lleva su fuente («Fuente: MuniControl» / «Fuente: GRH (histórico)») y nunca se suman entre sí;
// un dato que no existe se muestra como «Sin datos…», nunca como 0.
export const OWN_SOURCES_ENDPOINT = '/api/internal-own-sources';
export const OWN_SOURCE_LABEL = 'Fuente: MuniControl';
export const ARCHIVE_SOURCE_LABEL = 'Fuente: GRH (histórico)';
export const OWN_SOURCE_SCREENS = Object.freeze({
 structure: Object.freeze(['workforce.structure.read']),
 absence: Object.freeze(['absence.analytics.read']),
 leave: Object.freeze(['leave.policy.read']),
 roster: Object.freeze(['workforce.employee.read']),
});
export const OWN_SOURCE_DECLARE = Object.freeze(['payroll.calculation.close']);
export const OWN_SOURCE_MAX_MONTHS = 36;
export const isPeriod = v => typeof v === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(v);
export const isYear = v => typeof v === 'string' && /^20\d{2}$/.test(v);
export const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
export const monthsBetween = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
/** Mes calendario actual en Mendoza (la fecha municipal), como aaaa-mm. */
export function currentPeriod(now = new Date()) {
 const parts = new Intl.DateTimeFormat('en-CA', {timeZone: 'America/Argentina/Mendoza', year: 'numeric', month: '2-digit'}).formatToParts(now);
 return parts.find(p => p.type === 'year').value + '-' + parts.find(p => p.type === 'month').value;
}
export function addMonths(period, n) {
 const total = Number(period.slice(0, 4)) * 12 + Number(period.slice(5, 7)) - 1 + n;
 return String(Math.floor(total / 12)).padStart(4, '0') + '-' + String(total % 12 + 1).padStart(2, '0');
}
/** Últimos 12 meses hasta el mes actual. */
export function defaultRange(now = new Date()) { const to = currentPeriod(now); return {from: addMonths(to, -11), to}; }
/** Consulta GET validada: [resource, input] o lanza Error con code OWN_SOURCE_QUERY_INVALID. */
export function ownSourceQuery(q) {
 const bad = () => { throw Object.assign(new Error('Consulta inválida.'), {code: 'OWN_SOURCE_QUERY_INVALID', status: 400}); };
 if (!q || typeof q !== 'object' || Array.isArray(q) || Object.values(q).some(v => typeof v !== 'string')) bad();
 const keys = Object.keys(q).sort().join('|');
 const range = () => { if (!isPeriod(q.from) || !isPeriod(q.to)) bad(); const n = monthsBetween(q.from, q.to); if (n < 0 || n >= OWN_SOURCE_MAX_MONTHS) bad(); };
 if (q.resource === 'structure' && keys === 'from|resource|to|year') { range(); if (!isYear(q.year)) bad(); return ['structure', {from: q.from, to: q.to, year: Number(q.year)}]; }
 if (q.resource === 'absence' && keys === 'from|resource|to') { range(); return ['absence', {from: q.from, to: q.to}]; }
 if (q.resource === 'leave' && keys === 'resource|year') { if (!isYear(q.year)) bad(); return ['leave', {year: Number(q.year)}]; }
 if (q.resource === 'roster' && keys === 'resource') return ['roster', {}];
 if (q.resource === 'cutover' && keys === 'resource|screen' && Object.hasOwn(OWN_SOURCE_SCREENS, q.screen)) return ['cutover', {screen: q.screen}];
 bad();
}
const UUID4 = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
/** Declaración del corte: {cutoverOn:'aaaa-mm-01', reason, requestKey}. */
export function ownSourceDeclare(body) {
 const bad = m => { throw Object.assign(new Error(m || 'Revisá la fecha de corte y el motivo.'), {code: 'OWN_SOURCE_INPUT_INVALID', status: 422}); };
 if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).sort().join('|') !== 'cutoverOn|reason|requestKey') bad();
 if (!isDay(body.cutoverOn) || body.cutoverOn.slice(8) !== '01' || !isPeriod(body.cutoverOn.slice(0, 7))) bad('El corte es el primer día de un mes (01/mm/aaaa).');
 if (typeof body.reason !== 'string' || body.reason !== body.reason.trim() || body.reason.length < 10 || body.reason.length > 500 || /[<>\u0000-\u001f\u007f]/.test(body.reason)) bad('El motivo tiene entre 10 y 500 caracteres, sin < ni >.');
 if (typeof body.requestKey !== 'string' || !UUID4.test(body.requestKey)) bad();
 return {cutoverOn: body.cutoverOn, reason: body.reason, requestKey: body.requestKey};
}
/** Mes escrito en es-AR (mm/aaaa, también m/aaaa) o aaaa-mm → aaaa-mm; si no es válido, ''. */
export function parsePeriod(text) {
 const v = String(text ?? '').trim(); if (isPeriod(v)) return v;
 const m = /^(\d{1,2})\/(\d{4})$/.exec(v); if (!m) return '';
 const out = m[2] + '-' + m[1].padStart(2, '0'); return isPeriod(out) ? out : '';
}
// ---- Etiquetas es-AR ----
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const periodLabel = v => isPeriod(v) || /^\d{4}-(0[1-9]|1[0-2])$/.test(String(v)) ? v.slice(5, 7) + '/' + v.slice(0, 4) : '';
export const periodLongLabel = v => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(v)) ? MONTHS[Number(v.slice(5, 7)) - 1] + ' de ' + v.slice(0, 4) : '';
export const dayLabel = v => isDay(v) ? v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4) : '';
export function instantLabel(v) {
 const d = new Date(v); if (!v || !Number.isFinite(d.getTime())) return '';
 return new Intl.DateTimeFormat('es-AR', {timeZone: 'America/Argentina/Mendoza', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false}).format(d);
}
const NUMBER = new Intl.NumberFormat('es-AR', {maximumFractionDigits: 2});
/** Cantidad es-AR; null/undefined → null (la pantalla escribe «Sin datos…», nunca 0). */
export function countLabel(v) {
 if (v === null || v === undefined || v === '') return null;
 const n = Number(v); return Number.isFinite(n) ? NUMBER.format(n) : null;
}
export const NO_DATA = 'Sin datos propios todavía';
export const NO_ARCHIVE_DATA = 'Sin registros en el archivo para ese mes';
/** Texto de una cifra con su ausencia explícita. */
export const valueText = (v, empty = NO_DATA) => countLabel(v) ?? empty;
export const reasonLabel = r => r === 'reservada' ? 'Reservada (motivo confidencial)' : 'Motivo ' + r;
/** Frase del corte. */
export function cutoverText(frame) {
 const c = frame?.cutover;
 if (!c || !c.period) return 'Sin corte declarado: todo lo que ves es MuniControl. Los meses anteriores no se completan con GRH hasta declarar el corte.';
 return 'Corte: ' + dayLabel(c.cutoverOn) + '. Antes de ' + periodLongLabel(c.period) + ' → ' + ARCHIVE_SOURCE_LABEL + '; desde ' + periodLongLabel(c.period) + ' → ' + OWN_SOURCE_LABEL + '.';
}
/** Bloques a mostrar en orden cronológico: primero el archivo (si hay meses antes del corte) y después lo propio. */
export function blocksOf(payload) {
 const out = [];
 if (payload?.archive) out.push({source: 'grh_archive', label: ARCHIVE_SOURCE_LABEL, data: payload.archive, periods: payload.frame?.archivePeriods ?? []});
 if (payload?.own) out.push({source: 'municontrol', label: OWN_SOURCE_LABEL, data: payload.own, periods: payload.frame?.ownPeriods ?? []});
 for (const b of out) if (b.data.source && b.data.source !== b.source) throw new Error('OWN_SOURCE_PROVENANCE_MISMATCH');
 return out;
}
/** Filas por mes para una tabla con su procedencia en cada fila; un mes sin dato queda con texto, no con 0. */
export function monthlyRows(payload, screen) {
 const rows = [];
 for (const m of payload?.archive?.monthly ?? []) {
  if (screen === 'structure') rows.push({period: m.period, source: ARCHIVE_SOURCE_LABEL, values: [valueText(m.legajos, NO_ARCHIVE_DATA), (m.byArea ?? []).slice(0, 3).map(a => a.label + ' (' + countLabel(a.count) + ')').join(' · ') || '—']});
  else rows.push({period: m.period, source: ARCHIVE_SOURCE_LABEL, values: ['No está en el archivo de GRH', valueText(m.legajos, NO_ARCHIVE_DATA)]});
 }
 for (const m of payload?.own?.monthly ?? []) {
  if (screen === 'structure') rows.push({period: m.period, source: OWN_SOURCE_LABEL, values: [valueText(m.active), m.assigned === null || m.assigned === undefined ? NO_DATA + ' (cargos)' : countLabel(m.assigned) + ' con cargo asignado']});
  else rows.push({period: m.period, source: OWN_SOURCE_LABEL, values: [m.leaves ? countLabel(m.leaves.requests) + ' licencias · ' + countLabel(m.leaves.days) + ' días · ' + countLabel(m.leaves.people) + ' personas' : NO_DATA + ' (licencias)', m.timeExceptions === null || m.timeExceptions === undefined ? NO_DATA + ' (excepciones)' : countLabel(m.timeExceptions) + ' excepciones horarias vigentes']});
 }
 return rows;
}
export const SCREEN_TITLES = Object.freeze({
 structure: 'Estructura con fuente propia',
 absence: 'Ausentismo con fuente propia',
 leave: 'Licencias con fuente propia',
 roster: 'Estados del padrón con cierres propios',
});

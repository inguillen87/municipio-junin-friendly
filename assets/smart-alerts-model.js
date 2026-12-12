// Alertas que avisan solas (puro: sin red ni DOM). Convierte lecturas que MuniControl ya hace en avisos con un enlace a
// la pantalla donde se resuelven. Cada alerta dice CUÁNTOS casos hay, nunca quiénes: nombres y legajos se ven en la
// pantalla de destino, que pide sus propios permisos.
//  · datos obligatorios faltantes en legajos activos (padrón propio) y lo que falta aprobar para calcular el mes;
//  · relojes sin marcas en las últimas N horas (la misma lectura de la flota que usa la bandeja);
//  · novedades fijas aprobadas que vencen en los próximos N días;
//  · propuestas y lotes esperando aprobación hace más de N días (los mismos circuitos de la campanita);
//  · personas con más de N horas extra en el mes según los relojes (cálculo del mes, simulación).
export const ALERT_DEFAULTS = Object.freeze({pendingDays: 3, clockHours: 24, expiryDays: 30, overtimeHours: 40});
export const ALERT_LIMITS = Object.freeze({pendingDays: [1, 60], clockHours: [1, 720], expiryDays: [1, 180], overtimeHours: [1, 200]});
export const ALERT_STORE = 'mc.alertas.umbrales.v1';
export const ALERTS_HREF = '/tablero#alertas';
// Padrón propio completo (la misma lectura que Personas y el cálculo): sólo para quien lee legajos.
export const ALERT_ROSTER = Object.freeze({capabilities: Object.freeze(['workforce.employee.read']), url: '/api/internal-data?resource=nativeroster&schema=2&status=all', everyMs: 900000});
const DAY = 86400000, HOUR = 3600000;
const list = v => Array.isArray(v) ? v : [];
const instant = v => typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : null;
const civil = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
const plural = (n, one, many) => n.toLocaleString('es-AR') + ' ' + (n === 1 ? one : many);

/** Umbrales válidos: un valor fuera de rango o ilegible vuelve al de fábrica. */
export function alertThresholds(raw = {}) {
  const out = {};
  for (const [key, fallback] of Object.entries(ALERT_DEFAULTS)) {
    const n = Number(raw?.[key]), [min, max] = ALERT_LIMITS[key];
    out[key] = Number.isInteger(n) && n >= min && n <= max ? n : fallback;
  }
  return Object.freeze(out);
}
export function loadThresholds(storage = globalThis.localStorage) { try { return alertThresholds(JSON.parse(storage?.getItem(ALERT_STORE) ?? '{}')); } catch { return alertThresholds(); } }
export function saveThresholds(value, storage = globalThis.localStorage) { const t = alertThresholds(value); try { storage?.setItem(ALERT_STORE, JSON.stringify(t)); } catch { /* sin almacenamiento: vale para esta visita */ } return t; }

/**
 * Hechos mínimos de la respuesta de un circuito de la bandeja (la misma que ya leyó la campanita): fechas de lo que
 * espera aprobación, relojes con su última recepción y vencimientos de novedades fijas aprobadas. Sin nombres.
 */
export function circuitFacts(key, body) {
  const roots = [body, body?.data].filter(v => v && typeof v === 'object' && !Array.isArray(v));
  const waiting = [];
  for (const r of roots) {
    for (const p of list(r.proposals)) if (p?.status === 'pending' || p?.status === 'submitted') waiting.push(instant(p.submittedAt) ?? instant(p.createdAt));
    for (const b of list(r.batches)) if (b?.status === 'submitted') waiting.push(instant(b.submittedAt) ?? instant(b.createdAt));
    for (const x of list(r.rows)) { if (x?.pending) waiting.push(instant(x.pending.proposedAt)); else if (x?.proposal?.status === 'pending') waiting.push(instant(x.proposal.createdAt)); }
  }
  if (key === 'leave') for (const x of list(body?.data)) if (x?.status === 'submitted') waiting.push(instant(x.submittedAt) ?? instant(x.updatedAt));
  const facts = {waiting: waiting.filter(Boolean)};
  if (key === 'clock-silence') {
    const root = roots.find(r => Array.isArray(r.devices));
    facts.checkedAt = instant(root?.checkedAt);
    facts.devices = list(root?.devices).filter(d => d && d.enrolled === true && d.connectorState === 'active' && !['retired', 'suspended', 'draft'].includes(d.deviceState) && Number.isSafeInteger(d.receipts) && d.receipts > 0)
      .map(d => ({lastReceivedAt: instant(d.lastReceivedAt)}));
  }
  if (key === 'fixed-novelties') facts.expiries = list(body?.data?.rows).map(x => x?.approved?.operation === 'set' ? civil(x.approved.values?.validTo) : null).filter(Boolean);
  return Object.freeze(facts);
}

const alert = (key, severity, title, detail, href, count, area) => Object.freeze({key, severity, title, detail, href, count, area});

/** Propuestas y lotes que esperan hace más de `pendingDays` días, un aviso por circuito. */
export function pendingAgeAlerts(circuits, {pendingDays}, now = Date.now()) {
  const out = [];
  for (const c of list(circuits)) {
    if (!c || c.error || !c.facts || c.key === 'clock-silence') continue;
    const old = c.facts.waiting.filter(at => now - Date.parse(at) > pendingDays * DAY);
    if (!old.length) continue;
    const oldest = Math.floor((now - Math.min(...old.map(Date.parse))) / DAY);
    out.push(alert('pending-age:' + c.key, oldest >= pendingDays * 3 ? 'alta' : 'media', c.title + ': ' + plural(old.length, 'pendiente espera', 'pendientes esperan') + ' hace más de ' + plural(pendingDays, 'día', 'días'),
      'La más antigua espera hace ' + plural(oldest, 'día', 'días') + '. La aprueba o rechaza otra persona con permiso.', c.href, old.length, 'Aprobaciones'));
  }
  return out;
}

/** Relojes en servicio sin marcas recibidas en las últimas `clockHours` horas. */
export function clockAlerts(facts, {clockHours}, now = Date.now()) {
  if (!facts?.devices) return [];
  const asOf = facts.checkedAt ? Date.parse(facts.checkedAt) : now;
  const silent = facts.devices.filter(d => !d.lastReceivedAt || asOf - Date.parse(d.lastReceivedAt) > clockHours * HOUR);
  if (!silent.length) return [];
  const worst = Math.max(...silent.map(d => d.lastReceivedAt ? asOf - Date.parse(d.lastReceivedAt) : Infinity));
  return [alert('clocks', worst > 72 * HOUR ? 'alta' : 'media', plural(silent.length, 'reloj sin marcas', 'relojes sin marcas') + ' en las últimas ' + plural(clockHours, 'hora', 'horas'),
    'De ' + plural(facts.devices.length, 'reloj en servicio', 'relojes en servicio') + '. Revisar que estén prendidos y conectados: las marcas guardadas entran solas al reconectarse.', '/relojes', silent.length, 'Asistencia')];
}

/** Novedades fijas aprobadas que vencen dentro de `expiryDays` días (incluye hoy). */
export function expiryAlerts(facts, {expiryDays}, today = new Date().toISOString().slice(0, 10)) {
  if (!facts?.expiries) return [];
  const limit = new Date(Date.parse(today + 'T00:00:00Z') + expiryDays * DAY).toISOString().slice(0, 10);
  const soon = facts.expiries.filter(d => d >= today && d <= limit).sort();
  if (!soon.length) return [];
  const first = soon[0].split('-').reverse().join('/');
  return [alert('fixed-expiry', soon[0] <= new Date(Date.parse(today + 'T00:00:00Z') + 7 * DAY).toISOString().slice(0, 10) ? 'alta' : 'media',
    plural(soon.length, 'novedad fija vence', 'novedades fijas vencen') + ' en los próximos ' + plural(expiryDays, 'día', 'días'),
    'La primera vence el ' + first + '. Si debe seguir, hay que proponer la renovación antes del cierre del mes.', '/novedades#fixedNovelties', soon.length, 'Novedades')];
}

// Datos que el cálculo y los archivos del mes necesitan de cada contrato activo del padrón propio.
export const ROSTER_REQUIRED = Object.freeze([
  ['agreement', 'convenio'], ['category', 'clase'], ['sector', 'repartición'], ['jurisdictionCode', 'jurisdicción'], ['startDate', 'fecha de ingreso'],
]);
/** Legajos activos con datos obligatorios faltantes, y contratos con estado a revisar. Sólo cuentas. */
export function rosterAlerts(rows) {
  const active = list(rows).filter(r => r?.status === 'active');
  const missing = ROSTER_REQUIRED.map(([field, label]) => ({label, count: active.filter(r => r[field] === null || r[field] === undefined || String(r[field]).trim() === '').length})).filter(m => m.count);
  const people = active.filter(r => ROSTER_REQUIRED.some(([field]) => r[field] === null || r[field] === undefined || String(r[field]).trim() === '')).length;
  const out = [];
  if (people) out.push(alert('roster-missing', missing.some(m => ['convenio', 'repartición'].includes(m.label)) ? 'alta' : 'media',
    plural(people, 'legajo activo tiene', 'legajos activos tienen') + ' datos obligatorios faltantes',
    'Falta ' + missing.map(m => m.label + ' (' + m.count + ')').join(', ') + '. Sin esos datos el cálculo los rechaza o los archivos del mes salen incompletos.', '/personal#legajos', people, 'Personas'));
  const broken = list(rows).filter(r => r?.status === 'state_error').length;
  if (broken) out.push(alert('roster-state', 'media', plural(broken, 'contrato tiene', 'contratos tienen') + ' el estado a revisar', 'El padrón no puede decir si están activos. Revisalos en la ficha de cada persona.', '/personal#legajos', broken, 'Personas'));
  return out;
}

/** Lo que falta preparar o aprobar para calcular el mes (la misma revisión de «¿Está listo el mes para calcular?»). */
export function monthStatusAlerts(rows, period) {
  const pending = list(rows).filter(r => r && r.state !== 'ok');
  if (!pending.length) return [];
  const prepare = pending.filter(r => r.state === 'prepare'), approve = pending.filter(r => r.state === 'toApprove'), unknown = pending.filter(r => r.state === 'unknown');
  const month = periodText(period);
  return [alert('month-ready', prepare.length ? 'alta' : 'media', 'Falta completar ' + plural(pending.length, 'dato', 'datos') + ' para calcular ' + month,
    [prepare.length ? 'Falta preparar: ' + prepare.map(r => r.label).join(', ') + '.' : '', approve.length ? 'Falta aprobar: ' + approve.map(r => r.label).join(', ') + '.' : '', unknown.length ? 'Sin respuesta: ' + unknown.map(r => r.label).join(', ') + '.' : ''].filter(Boolean).join(' '),
    '/nomina#resumen', pending.length, 'Liquidaciones')];
}

/** Personas con más horas extra en el mes que el umbral, según el cálculo desde los relojes (`monthCalc`). */
export function overtimeAlerts(calc, {overtimeHours}) {
  const over = list(calc?.rows).filter(r => Number.isFinite(r?.projectedExcessHours) && r.projectedExcessHours > overtimeHours);
  if (!over.length) return [];
  const max = Math.max(...over.map(r => r.projectedExcessHours));
  return [alert('overtime', over.length >= 10 ? 'alta' : 'media', plural(over.length, 'persona supera', 'personas superan') + ' las ' + overtimeHours + ' horas extra en ' + periodText(calc.period),
    'Según las marcas de los relojes (simulación: no es lo que se paga). La mayor llega a ' + Math.round(max).toLocaleString('es-AR') + ' h.', '/relojes#attendanceMonthCalc', over.length, 'Asistencia')];
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const periodText = p => /^\d{4}-(0[1-9]|1[0-2])$/.test(p ?? '') ? MONTHS[Number(p.slice(5)) - 1] + ' de ' + p.slice(0, 4) : 'el mes';

/** Las alertas de la campanita (lecturas livianas): circuitos ya leídos y, si la cuenta lo puede leer, el padrón. */
export function bellAlerts(circuits, {thresholds = alertThresholds(), rosterRows = null, now = Date.now(), today} = {}) {
  const t = alertThresholds(thresholds), clocks = list(circuits).find(c => c?.key === 'clock-silence' && !c.error), fixed = list(circuits).find(c => c?.key === 'fixed-novelties' && !c.error);
  return sortAlerts([...pendingAgeAlerts(circuits, t, now), ...clockAlerts(clocks?.facts, t, now), ...expiryAlerts(fixed?.facts, t, today ?? new Date(now).toISOString().slice(0, 10)), ...(rosterRows ? rosterAlerts(rosterRows) : [])]);
}
export const sortAlerts = alerts => [...alerts].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'alta' ? -1 : 1) || b.count - a.count || a.key.localeCompare(b.key));

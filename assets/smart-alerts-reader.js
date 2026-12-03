// Lecturas de las alertas para la pantalla completa (/tablero#alertas). Sólo GET y las mismas consultas que ya hacen
// la bandeja de aprobaciones, Personas, «¿Está listo el mes?» y el «Cálculo del mes» de Relojes. Devuelve alertas con
// cuántos casos hay; nunca nombres ni legajos. Lo que la cuenta no puede leer queda como «sin permiso», no como cero.
import {visibleApprovalSources, patientRead} from './approvals-inbox-model.js';
import {pendingBellCircuits} from './pending-bell-mount.js';
import {bellAlerts, rosterAlerts, monthStatusAlerts, overtimeAlerts, sortAlerts, ALERT_ROSTER} from './smart-alerts-model.js';
import {monthStatus} from './month-prepare.js';
import {verifyPreparte} from './attendance-preparte-model.js';
import {monthCalc} from './attendance-month-calc-model.js';

export const MONTH_STATUS_CAPS = Object.freeze(['workforce.employee.read', 'payroll.parameter.read']);
export const OVERTIME_CAPS = Object.freeze(['attendance.read', 'workforce.employee.read', 'payroll.novelty.prepare']);
// Los mismos puntos de marcación que lee el «Cálculo del mes» de Relojes (attendance-month-calc.js).
export const OVERTIME_SITES = Object.freeze(['pm-14', 'pm-10', 'pm-03', 'pm-02', 'pm-05', 'pm-06']);
const all = (caps, list) => list.every(c => caps.has(c));

/** Alertas livianas: circuitos de aprobación (antigüedad, relojes, vencimientos) y padrón. */
export async function readLightAlerts(getJson, caps, {thresholds, now = Date.now()} = {}) {
  const sources = visibleApprovalSources(caps), facts = new Map(), status = [];
  const circuits = sources.length ? await pendingBellCircuits(getJson, sources, undefined, facts) : [];
  for (const c of circuits) status.push({name: c.title, state: c.error ? 'error' : 'ok'});
  let roster = null;
  if (all(caps, ALERT_ROSTER.capabilities)) {
    try { const body = await patientRead(() => getJson(ALERT_ROSTER.url)); roster = Array.isArray(body?.data?.rows) ? body.data.rows : null; status.push({name: 'Padrón propio', state: roster ? 'ok' : 'error'}); }
    catch { status.push({name: 'Padrón propio', state: 'error'}); }
  } else status.push({name: 'Padrón propio', state: 'none'});
  const alerts = bellAlerts(circuits.map(c => ({...c, facts: facts.get(c.key)})), {thresholds, now});
  return {alerts: sortAlerts([...alerts, ...(roster ? rosterAlerts(roster) : [])]), status, circuits: circuits.length};
}

/** Lo que falta para calcular el mes (lee seis configuraciones del mes, como «¿Está listo el mes para calcular?»). */
export async function readMonthAlerts(period, caps) {
  if (!all(caps, MONTH_STATUS_CAPS)) return {alerts: [], denied: true};
  const rows = await monthStatus(period);
  return {alerts: monthStatusAlerts(rows, period), rows};
}

/** Horas extra del mes según los relojes: lee el preparte de cada punto de a uno y aplica el cálculo del mes. */
export async function readOvertimeAlerts(getJson, period, caps, {thresholds, progress = () => {}} = {}) {
  if (!all(caps, OVERTIME_CAPS)) return {alerts: [], denied: true};
  const sites = [], failed = [];
  for (const [i, key] of OVERTIME_SITES.entries()) {
    progress('Leyendo las marcas del punto ' + (i + 1) + ' de ' + OVERTIME_SITES.length + '…');
    try { sites.push({site: {key, label: key}, rows: verifyPreparte(await patientRead(() => getJson('/api/internal-attendance?' + new URLSearchParams({resource: 'clock-preparte', site: key, period}))), period, key).rows}); }
    catch { failed.push(key); }
  }
  if (!sites.length) throw Error('No se pudo leer ningún punto de marcación. Probá de nuevo más tarde.');
  const calc = monthCalc(sites, {period});
  return {alerts: overtimeAlerts(calc, thresholds), people: calc.rows.length, failed};
}

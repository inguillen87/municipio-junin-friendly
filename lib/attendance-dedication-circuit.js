// Mayor dedicación: circuito Hugo → Noelia (migración 273). Hugo decide con attendance.review; Noelia toma o devuelve
// con payroll.novelty.prepare. Todo queda asentado sin borrar nada; el envío se puede retirar mientras no lo tomaron.
import { getAttendanceDedication } from './attendance-dedication.js';
import { AttendanceGatewayError } from './internal-attendance-gateway.js';

const fail = (code, status, message) => { throw new AttendanceGatewayError(code, status, message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERIOD = /^20\d{2}-(0[1-9]|1[0-2])$/;
const STATES = new Set(['submitted', 'withdrawn', 'taken', 'returned']);
const TRANSITIONS = { withdraw: 'withdrawn', take: 'taken', return: 'returned' };

function sessionArgs(principal, session) {
  const tenant = principal?.tenant, email = String(principal?.user?.email || '').trim().toLowerCase();
  if (!email || tenant?.source !== 'membership' || !UUID.test(tenant?.id || '') || !UUID.test(tenant?.membershipId || '')
    || !UUID.test(session?.id || '') || email !== String(session?.email || '').trim().toLowerCase()
    || !Number.isSafeInteger(session?.version) || session.version < 1 || !/^[a-f0-9]{40}$/.test(session?.releaseSha || '')
    || session.releaseSha !== tenant.certifiedReleaseSha) fail('ATTENDANCE_SESSION_INVALID', 401, 'La sesión operativa ya no es válida');
  return [email, session.id, session.version, session.releaseSha, tenant.id, tenant.membershipId];
}

function translate(error) {
  if (error instanceof AttendanceGatewayError) throw error;
  const m = String(error?.message || '');
  if (/SESSION_INVALID/.test(m)) fail('ATTENDANCE_SESSION_INVALID', 401, 'La sesión operativa venció. Volvé a ingresar.');
  if (/CAPABILITY_REQUIRED/.test(m)) fail('ATTENDANCE_CAPABILITY_REQUIRED', 403, 'Tu perfil no permite esta acción.');
  if (/ALREADY_SENT/.test(m)) fail('ATTENDANCE_DEDICATION_ALREADY_SENT', 409, 'Este mes ya está enviado. Retiralo primero si querés cambiarlo.');
  if (/STATE_CONFLICT/.test(m)) fail('ATTENDANCE_DEDICATION_STATE_CONFLICT', 409, 'El envío cambió de estado mientras lo mirabas. Actualizá la pantalla.');
  if (/NOTE_REQUIRED/.test(m)) fail('ATTENDANCE_DEDICATION_NOTE_REQUIRED', 400, 'Escribí en pocas palabras por qué lo devolvés.');
  if (/NOT_FOUND/.test(m)) fail('ATTENDANCE_DEDICATION_NOT_FOUND', 404, 'No se encontró ese envío.');
  if (/ROWS_INVALID|QUERY_INVALID|STATE_INVALID|KEY_REQUIRED/.test(m)) fail('ATTENDANCE_DEDICATION_INVALID', 400, 'Los datos del envío no son válidos. Actualizá la pantalla y probá de nuevo.');
  if (/attendance_dedication_(state|submit|transition)_v1.*does not exist/.test(m)) fail('ATTENDANCE_DEDICATION_UNAVAILABLE', 503, 'Falta instalar el circuito de Mayor dedicación (273).');
  throw error;
}
const first = r => (Array.isArray(r) ? r : r?.rows)?.[0]?.result;

export function assertDedicationState(raw, period) {
  const drift = () => fail('ATTENDANCE_DEDICATION_DRIFT', 502, 'El estado de Mayor dedicación no tiene la forma esperada.');
  if (!raw || raw.version !== 'attendance-dedication-state.v1' || raw.period !== period || !Array.isArray(raw.batches) || !Array.isArray(raw.fixed)
    || !Array.isArray(raw.grhPrevious) || typeof raw.canDecide !== 'boolean' || typeof raw.canTake !== 'boolean') drift();
  for (const b of raw.batches) if (!UUID.test(b?.batchId || '') || !STATES.has(b.state) || !Array.isArray(b.events) || !Array.isArray(b.rows ?? [])) drift();
  for (const x of [...raw.fixed, ...raw.grhPrevious]) if (!UUID.test(x?.contractId || '') || !['44', '95'].includes(x.concept) || !(Number(x.percent) > 0 && Number(x.percent) <= 100)) drift();
  return raw;
}

export async function readDedicationCircuit(sql, principal, { period }, session) {
  if (!PERIOD.test(String(period || ''))) fail('ATTENDANCE_DEDICATION_QUERY_INVALID', 400, 'Elegí el mes a liquidar (AAAA-MM).');
  const args = sessionArgs(principal, session);
  try {
    const state = assertDedicationState(first(await sql.query(
      'SELECT public.attendance_dedication_state_v1($1::text,$2::uuid,$3::integer,$4::text,$5::uuid,$6::uuid,$7::text) AS result', [...args, period])), period);
    const history = await getAttendanceDedication(sql, principal, { period }, session);
    return { history, state };
  } catch (error) { translate(error); }
}

export function normalizeDedicationCommand(body) {
  const bad = () => fail('ATTENDANCE_DEDICATION_INVALID', 400, 'El pedido no es válido.');
  if (!body || typeof body !== 'object' || Array.isArray(body)) bad();
  if (body.command === 'submit') {
    if (Object.keys(body).some(k => !['command', 'period', 'rows'].includes(k)) || !PERIOD.test(String(body.period || ''))
      || !Array.isArray(body.rows) || body.rows.length < 1 || body.rows.length > 5000) bad();
    const seen = new Set();
    const rows = body.rows.map(r => {
      if (!r || typeof r !== 'object' || !UUID.test(r.contractId || '') || seen.has(r.contractId.toLowerCase())
        || !['accept', 'previous', 'custom', 'none'].includes(r.decision) || typeof (r.fixed ?? false) !== 'boolean'
        || (r.note != null && (typeof r.note !== 'string' || r.note.length > 200))) bad();
      seen.add(r.contractId.toLowerCase());
      const concept = r.concept ?? null, percent = r.percent ?? null;
      if (!(concept === null && percent === null || concept === '95' && percent === 100 || concept === '44' && Number.isFinite(percent) && percent > 0 && percent <= 100)) bad();
      return { contractId: r.contractId.toLowerCase(), decision: r.decision, concept, percent, fixed: r.fixed === true, note: r.note ? r.note.trim() : null };
    });
    return { command: 'submit', period: body.period, rows };
  }
  if (TRANSITIONS[body.command]) {
    if (Object.keys(body).some(k => !['command', 'batchId', 'note'].includes(k)) || !UUID.test(body.batchId || '')
      || (body.note != null && (typeof body.note !== 'string' || body.note.length > 300))) bad();
    return { command: body.command, batchId: body.batchId.toLowerCase(), note: body.note ? body.note.trim() : null };
  }
  bad();
}

export async function runDedicationCommand(sql, principal, command, key, session) {
  if (!UUID.test(key || '')) fail('ATTENDANCE_DEDICATION_INVALID', 400, 'Falta la clave del pedido.');
  const args = sessionArgs(principal, session);
  try {
    if (command.command === 'submit') return first(await sql.query(
      'SELECT public.attendance_dedication_submit_v1($1::text,$2::uuid,$3::integer,$4::text,$5::uuid,$6::uuid,$7::text,$8::jsonb,$9::uuid) AS result',
      [...args, command.period, JSON.stringify(command.rows), key]));
    return first(await sql.query(
      'SELECT public.attendance_dedication_transition_v1($1::text,$2::uuid,$3::integer,$4::text,$5::uuid,$6::uuid,$7::uuid,$8::text,$9::text,$10::uuid) AS result',
      [...args, command.batchId, TRANSITIONS[command.command], command.note, key]));
  } catch (error) { translate(error); }
}

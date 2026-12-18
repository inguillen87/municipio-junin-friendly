// Mayor dedicación (44) / Full Time (95): lectura de la historia del mes base desde 270. Sólo lectura.
import { AttendanceGatewayError } from './internal-attendance-gateway.js';

const fail = (code, status, message) => { throw new AttendanceGatewayError(code, status, message); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SQL = 'SELECT public.attendance_dedication_history_v1($1::text,$2::uuid,$3::integer,$4::text,$5::uuid,$6::uuid,$7::text) AS result';

export function normalizeDedicationQuery(options = {}) {
  const period = String(options.period ?? '');
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(period)) fail('ATTENDANCE_DEDICATION_QUERY_INVALID', 400, 'Elegí el mes a liquidar (AAAA-MM).');
  return { period };
}

const seconds = v => Number.isSafeInteger(v) && v >= 0;
export function assertDedicationHistory(raw, period) {
  const drift = () => fail('ATTENDANCE_DEDICATION_DRIFT', 502, 'La historia de dedicación no tiene la forma esperada.');
  if (!raw || raw.version !== 'attendance-dedication.v1' || raw.period !== period || !/^20\d{2}-\d{2}$/.test(raw.basisMonth || '')
    || raw.payrollCalculated !== false || raw.payrollPosted !== false || !Array.isArray(raw.people) || raw.people.length > 20000) drift();
  const r = raw.rule;
  if (!r || r.baseHoursPerDay !== 6 || r.hoursPerStep !== 6 || r.percentPerStep !== 5 || r.maxPercent !== 100 || r.fullTimeFromHours !== 40 || r.lagMonths !== 1) drift();
  const seen = new Set();
  for (const p of raw.people) {
    if (!UUID.test(p?.contractId || '') || seen.has(p.contractId) || typeof p.legajo !== 'string' || !p.legajo || p.legajo.length > 64
      || !seconds(p.days) || !seconds(p.completeDays) || p.completeDays > p.days || !seconds(p.spanSeconds) || !seconds(p.aboveSeconds)
      || p.aboveSeconds > p.spanSeconds) drift();
    if (p.previous !== null && (!p.previous || !['44', '95'].includes(p.previous.concept) || typeof p.previous.percent !== 'number'
      || p.previous.percent < 0 || p.previous.percent > 100)) drift();
    seen.add(p.contractId);
  }
  return raw;
}

export async function getAttendanceDedication(sql, principal, options, session) {
  const q = normalizeDedicationQuery(options), tenant = principal?.tenant;
  const email = String(principal?.user?.email || '').trim().toLowerCase();
  if (!email || tenant?.source !== 'membership' || !UUID.test(tenant?.id || '') || !UUID.test(tenant?.membershipId || '')
    || !UUID.test(session?.id || '') || email !== String(session?.email || '').trim().toLowerCase()
    || !Number.isSafeInteger(session?.version) || session.version < 1 || !/^[a-f0-9]{40}$/.test(session?.releaseSha || '')
    || session.releaseSha !== tenant.certifiedReleaseSha) fail('ATTENDANCE_SESSION_INVALID', 401, 'La sesión operativa ya no es válida');
  try {
    const response = await sql.query(SQL, [email, session.id, session.version, session.releaseSha, tenant.id, tenant.membershipId, q.period]);
    return assertDedicationHistory((Array.isArray(response) ? response : response?.rows)?.[0]?.result, q.period);
  } catch (error) {
    if (error instanceof AttendanceGatewayError) throw error;
    const message = String(error?.message || '');
    if (/SESSION_INVALID/.test(message)) fail('ATTENDANCE_SESSION_INVALID', 401, 'La sesión operativa venció');
    if (/CAPABILITY_REQUIRED|AUTHORITY_REQUIRED/.test(message)) fail('ATTENDANCE_CAPABILITY_REQUIRED', 403, 'Tu perfil no permite consultar la dedicación');
    if (/QUERY_INVALID/.test(message)) fail('ATTENDANCE_DEDICATION_QUERY_INVALID', 400, 'Elegí el mes a liquidar.');
    if (/attendance_dedication_history_v1.*does not exist/.test(message)) fail('ATTENDANCE_DEDICATION_UNAVAILABLE', 503, 'Falta instalar la consulta de dedicación (270).');
    throw error;
  }
}

// «Personal y asistencia hoy» (275): totales en vivo del plantel y de los relojes. Sólo agregados, nunca una persona.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class WorkforceAnalyticsError extends Error { constructor(code, status, message) { super(message); this.code = code; this.status = status; } }
const fail = (code, status, message) => { throw new WorkforceAnalyticsError(code, status, message); };
const count = v => v === null || (Number.isSafeInteger(v) && v >= 0);
const KEYS = ['version', 'generatedAt', 'today', 'active', 'byAgreement', 'bySector', 'byOrganization', 'bySex', 'byAge', 'bySeniority', 'movements', 'daily', 'entryHours', 'weekHour', 'clockCoverage'];

export function assertWorkforceAnalytics(raw) {
  const drift = () => fail('WORKFORCE_ANALYTICS_DRIFT', 502, 'Los totales no tienen la forma esperada.');
  if (!raw || raw.version !== 'workforce-analytics.v1' || !Number.isSafeInteger(raw.active) || !/^\d{4}-\d{2}-\d{2}$/.test(raw.today || '')) drift();
  if (Object.keys(raw).some(k => !KEYS.includes(k))) drift();
  for (const k of ['byAgreement', 'bySector', 'byOrganization', 'bySex', 'byAge', 'bySeniority', 'clockCoverage']) {
    if (!Array.isArray(raw[k]) || raw[k].length > 200) drift();
    // Un grupo con número tiene 10 o más personas (o es un tramo vacío): nada permite reconocer a alguien.
    for (const g of raw[k]) if (Object.keys(g).join() !== 'label,value' || typeof g.label !== 'string' || g.label.length > 120 || !count(g.value) || (g.value > 0 && g.value < 10)) drift();
  }
  if (!Array.isArray(raw.movements) || raw.movements.some(m => !/^\d{4}-\d{2}$/.test(m.period) || !count(m.hires) || !count(m.exits))) drift();
  if (!Array.isArray(raw.daily) || raw.daily.length > 200 || raw.daily.some(d => !/^\d{4}-\d{2}-\d{2}$/.test(d.day) || !count(d.marks) || !count(d.people) || !count(d.sites))) drift();
  if (!Array.isArray(raw.entryHours) || raw.entryHours.some(h => !(h.hour >= 0 && h.hour <= 23) || !count(h.people))) drift();
  if (!Array.isArray(raw.weekHour) || raw.weekHour.some(h => !(h.weekday >= 1 && h.weekday <= 7) || !(h.hour >= 0 && h.hour <= 23) || !count(h.marks))) drift();
  return raw;
}

export async function readWorkforceAnalytics(sql, principal, session) {
  const tenant = principal?.tenant, email = String(principal?.user?.email || '').trim().toLowerCase();
  if (!email || tenant?.source !== 'membership' || !UUID.test(tenant?.id || '') || !UUID.test(tenant?.membershipId || '') || !UUID.test(session?.id || '')
    || email !== String(session?.email || '').trim().toLowerCase() || !Number.isSafeInteger(session?.version) || session.version < 1
    || !/^[a-f0-9]{40}$/.test(session?.releaseSha || '')) fail('WORKFORCE_ANALYTICS_SESSION_INVALID', 401, 'La sesión ya no es válida. Volvé a ingresar.');
  try {
    const r = await sql.query('SELECT public.workforce_analytics_v1($1::text,$2::uuid,$3::integer,$4::text,$5::uuid,$6::uuid) AS result',
      [email, session.id, session.version, session.releaseSha, tenant.id, tenant.membershipId]);
    return assertWorkforceAnalytics((Array.isArray(r) ? r : r?.rows)?.[0]?.result);
  } catch (error) {
    if (error instanceof WorkforceAnalyticsError) throw error;
    const m = String(error?.message || '');
    if (/SESSION_INVALID/.test(m)) fail('WORKFORCE_ANALYTICS_SESSION_INVALID', 401, 'La sesión venció. Volvé a ingresar.');
    if (/CAPABILITY_REQUIRED/.test(m)) fail('WORKFORCE_ANALYTICS_CAPABILITY_REQUIRED', 403, 'Tu perfil no permite ver estos totales.');
    if (/workforce_analytics_v1.*does not exist/.test(m)) fail('WORKFORCE_ANALYTICS_UNAVAILABLE', 503, 'Falta instalar la actualización 275.');
    throw error;
  }
}

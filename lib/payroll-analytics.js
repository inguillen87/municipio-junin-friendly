// «Análisis»: totales agregados de sueldos y asistencia (271). Sólo lectura; nunca devuelve datos de una persona.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONEY = /^-?\d{1,15}(\.\d{1,2})?$/;
export class PayrollAnalyticsError extends Error { constructor(code, status, message) { super(message); this.code = code; this.status = status; } }
const fail = (code, status, message) => { throw new PayrollAnalyticsError(code, status, message); };

export function assertPayrollAnalytics(raw) {
  const drift = () => fail('PAYROLL_ANALYTICS_DRIFT', 502, 'Los totales no tienen la forma esperada.');
  if (!raw || raw.version !== 'payroll-analytics.v1' || !Array.isArray(raw.payroll) || !Array.isArray(raw.attendance) || !Array.isArray(raw.clocks)
    || raw.payroll.length > 20000 || raw.attendance.length > 5000 || raw.clocks.length > 500) drift();
  for (const r of raw.payroll) {
    if (!/^\d{4}-\d{2}$/.test(r?.period || '') || typeof r.kind !== 'string' || r.kind.length > 3 || typeof r.agreement !== 'string' || r.agreement.length > 20
      || !Number.isSafeInteger(r.people) || r.people < 0 || !['gross', 'deduction', 'net', 'employer'].every(k => MONEY.test(r[k] ?? ''))
      || !['GRH', 'MuniControl'].includes(r.origin)) drift();
    // Agregados solamente: ninguna fila trae identificación de personas.
    if (Object.keys(r).some(k => !['period', 'kind', 'agreement', 'people', 'gross', 'deduction', 'net', 'employer', 'origin'].includes(k))) drift();
  }
  for (const a of raw.attendance) if (!/^\d{4}-\d{2}$/.test(a?.period || '') || typeof a.site !== 'string' || !Number.isSafeInteger(a.marks) || !Number.isSafeInteger(a.people)) drift();
  for (const c of raw.clocks) if (typeof c?.site !== 'string' || (c.lastMark !== null && !Number.isFinite(Date.parse(c.lastMark)))) drift();
  return raw;
}

export async function readPayrollAnalytics(sql, principal, session) {
  const tenant = principal?.tenant, email = String(principal?.user?.email || '').trim().toLowerCase();
  if (!email || tenant?.source !== 'membership' || !UUID.test(tenant?.id || '') || !UUID.test(tenant?.membershipId || '') || !UUID.test(session?.id || '')
    || email !== String(session?.email || '').trim().toLowerCase() || !Number.isSafeInteger(session?.version) || session.version < 1
    || !/^[a-f0-9]{40}$/.test(session?.releaseSha || '')) fail('PAYROLL_ANALYTICS_SESSION_INVALID', 401, 'La sesión ya no es válida. Volvé a ingresar.');
  try {
    const r = await sql.query('SELECT public.payroll_analytics_v1($1::text,$2::uuid,$3::integer,$4::text,$5::uuid,$6::uuid) AS result',
      [email, session.id, session.version, session.releaseSha, tenant.id, tenant.membershipId]);
    return assertPayrollAnalytics((Array.isArray(r) ? r : r?.rows)?.[0]?.result);
  } catch (error) {
    if (error instanceof PayrollAnalyticsError) throw error;
    const m = String(error?.message || '');
    if (/SESSION_INVALID/.test(m)) fail('PAYROLL_ANALYTICS_SESSION_INVALID', 401, 'La sesión venció. Volvé a ingresar.');
    if (/CAPABILITY_REQUIRED/.test(m)) fail('PAYROLL_ANALYTICS_CAPABILITY_REQUIRED', 403, 'Tu perfil no permite ver el análisis.');
    if (/payroll_analytics_v1.*does not exist/.test(m)) fail('PAYROLL_ANALYTICS_UNAVAILABLE', 503, 'Falta instalar el análisis (271).');
    throw error;
  }
}

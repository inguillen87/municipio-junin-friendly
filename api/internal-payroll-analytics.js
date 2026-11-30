import { requireCompatibleInternalAccess } from '../lib/internal-access-gateway.js';
import { actionMutationSession, getActionCenterSql } from './internal-actions.js';
import { readPayrollAnalytics, PayrollAnalyticsError } from '../lib/payroll-analytics.js';

export const config = { api: { bodyParser: false } };
const READERS = ['payroll.calculation.read', 'payroll.novelty.read'];
export function createInternalPayrollAnalyticsHandler(dependencies = {}) {
  const env = dependencies.env ?? process.env;
  const accessFn = dependencies.requireCompatibleInternalAccess ?? requireCompatibleInternalAccess;
  const sessionFn = dependencies.actionMutationSession ?? actionMutationSession;
  const sqlFn = dependencies.getInternalSql ?? getActionCenterSql;
  const reader = dependencies.readPayrollAnalytics ?? readPayrollAnalytics;
  return async function internalPayrollAnalytics(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0'); res.setHeader('Pragma', 'no-cache'); res.setHeader('Vary', 'Cookie, Origin');
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
    try {
      if ((req.method ?? 'GET') !== 'GET') { res.setHeader('Allow', 'GET'); throw new PayrollAnalyticsError('METHOD_NOT_ALLOWED', 405, 'Sólo lectura.'); }
      const access = await accessFn(req, res, { env, requiredCapabilities: READERS, capabilityMode: 'any', requireDataPlaneReady: true, requireCertifiedDataBinding: true, allowLegacy: false });
      if (!access) return undefined;
      if (access.mode !== 'managed' || access.principal?.tenant?.source !== 'membership') throw new PayrollAnalyticsError('PAYROLL_ANALYTICS_CAPABILITY_REQUIRED', 403, 'Tu perfil no permite ver el análisis.');
      const data = await reader(await sqlFn(env), access.principal, sessionFn(access, env));
      return res.status(200).json({ ok: true, data });
    } catch (error) {
      const known = error instanceof PayrollAnalyticsError;
      return res.status(known ? error.status : 500).json({ ok: false, code: known ? error.code : 'PAYROLL_ANALYTICS_FAILED', error: known ? error.message : 'No se pudo leer el análisis. Probá de nuevo.' });
    }
  };
}
export default createInternalPayrollAnalyticsHandler();

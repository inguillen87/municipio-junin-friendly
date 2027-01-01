// «Bajas y altas desde GRH» (311): padrón para comparar, lote preparado y decisión del lote por otra persona.
import {requireCompatibleInternalAccess} from '../lib/internal-access-gateway.js';
import {actionMutationSession, getActionCenterSql} from './internal-actions.js';
import {principalHasCapabilities} from '../lib/internal-resource-access.js';
import {schoolCertificateHttp} from './internal-family-certificates.js';
import {schoolCertificateSafeError} from '../lib/internal-family-certificates.js';
import {readPrivateJsonBody} from './internal-employment-catalog.js';
import {EMPLOYMENT_SYNC_READ, EMPLOYMENT_SYNC_CAPS, EMPLOYMENT_SYNC_MAX_BYTES, syncFail, employmentSyncError, employmentSyncOperation} from '../lib/internal-employment-sync.js';

export const config = {api: {bodyParser: false}};

export function createEmploymentSyncHandler(deps = {}) {
 const env = deps.env ?? process.env, authorize = deps.requireAccess ?? requireCompatibleInternalAccess, getSql = deps.getSql ?? getActionCenterSql, sessionFor = deps.sessionFor ?? actionMutationSession;
 return async (req, res) => {
  schoolCertificateHttp.headers(res);
  try {
   const method = req.method || 'GET';
   if (!['GET', 'POST'].includes(method)) { res.setHeader('Allow', 'GET, POST'); syncFail('METHOD_INVALID', 405, 'Método no admitido.'); }
   const q = req.query ?? {};
   if (!q || typeof q !== 'object' || Array.isArray(q) || Object.values(q).some(v => typeof v !== 'string')) syncFail('QUERY_INVALID', 400, 'Consulta inválida.');
   if (typeof req.url === 'string') {
    const entries = [...new URL(req.url, 'http://local.invalid').searchParams];
    if (entries.length !== Object.keys(q).length || entries.some(([k, v]) => q[k] !== v) || new Set(entries.map(([k]) => k)).size !== entries.length) syncFail('QUERY_INVALID', 400, 'Consulta ambigua.');
   }
   let operation, input = {};
   if (method === 'POST') {
    if (Object.keys(q).length) syncFail('QUERY_INVALID', 400, 'No se admiten parámetros en la operación.');
    schoolCertificateHttp.assertOrigin(req, env);
    if (schoolCertificateHttp.header(req, 'content-type').split(';')[0].trim().toLowerCase() !== 'application/json') syncFail('CONTENT_TYPE', 415, 'Se requiere un formulario JSON.');
    schoolCertificateHttp.checkLength(req, EMPLOYMENT_SYNC_MAX_BYTES);
   } else if (Object.keys(q).join('|') === 'resource' && ['roster', 'pending'].includes(q.resource)) operation = q.resource;
   else syncFail('QUERY_INVALID', 400, 'Consulta inválida.');
   const access = await authorize(req, res, {env, requiredCapabilities: [EMPLOYMENT_SYNC_READ], capabilityMode: 'all', requireDataPlaneReady: true, requireCertifiedDataBinding: true, allowLegacy: false});
   if (!access) return;
   if (access.mode !== 'managed' || access.principal?.tenant?.source !== 'membership' || !principalHasCapabilities(access.principal, [EMPLOYMENT_SYNC_READ])) syncFail('FORBIDDEN', 403, 'La membresía no permite consultar el padrón.');
   const session = sessionFor(access, env);
   if (method === 'POST') {
    const body = await readPrivateJsonBody(req, {maxBytes: EMPLOYMENT_SYNC_MAX_BYTES});
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).sort().join('|') !== 'operation|payload' || !Object.hasOwn(EMPLOYMENT_SYNC_CAPS, body.operation)) syncFail('INPUT_INVALID', 400, 'Operación o formulario no admitidos.');
    operation = body.operation;
    if (!principalHasCapabilities(access.principal, [EMPLOYMENT_SYNC_CAPS[operation]])) syncFail('FORBIDDEN', 403, operation === 'prepare' ? 'Tu cuenta no tiene el permiso «Proponer cambios de legajo».' : 'Tu cuenta no tiene el permiso «Aprobar cambios de legajo».');
    input = {body: body.payload, key: schoolCertificateHttp.header(req, 'idempotency-key')};
   }
   const data = await employmentSyncOperation(await getSql(env), access.principal, session, operation, input);
   if (data.replayed) res.setHeader('Idempotency-Replayed', 'true');
   return res.status(method === 'POST' && !data.replayed ? 201 : 200).json({ok: true, data});
  } catch (error) {
   const safe = String(error?.code || '').startsWith('SCHOOL_CERTIFICATE_') ? schoolCertificateSafeError(error) : employmentSyncError(error);
   if (safe.code === 'NATIVE_EMPLOYMENT_SYNC_BUSY') res.setHeader('Retry-After', '2');
   return res.status(safe.status).json({ok: false, code: safe.code, error: safe.message});
  }
 };
}
export default createEmploymentSyncHandler();

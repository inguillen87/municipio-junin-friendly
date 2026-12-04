import { requireCompatibleInternalAccess } from '../lib/internal-access-gateway.js';
import { actionMutationSession, getActionCenterSql } from './internal-actions.js';
import { principalHasCapabilities } from '../lib/internal-resource-access.js';
import { schoolCertificateHttp } from './internal-family-certificates.js';
import { schoolCertificateSafeError } from '../lib/internal-family-certificates.js';
import { readRawPrivateJson } from '../lib/private-json-body.js';
import { employeeContext } from '../lib/internal-native-employees.js';
import { salaryExact } from '../assets/native-salary-catalog-model.js';
import { ownProgramCommand, OWN_PROGRAM_MAX_BYTES } from '../assets/own-payroll-program-model.js';
import { PROGRAM_READ, PROGRAM_CAPS, programFail, programError, programOperation } from '../lib/internal-own-payroll-program.js';
import { busyRetrySql } from '../lib/busy-read-retry.js';
import { getInternalLongSql } from '../lib/internal-neon.js';
export const config = { api: { bodyParser: false } };
export function createOwnProgramHandler(deps = {}) {
  const env = deps.env ?? process.env, authorize = deps.requireAccess ?? requireCompatibleInternalAccess,
    getSql = deps.getSql ?? getActionCenterSql, getLongSql = deps.getLongSql ?? (deps.getSql ? deps.getSql : getInternalLongSql), sessionFor = deps.sessionFor ?? actionMutationSession;
  return async (req, res) => {
    schoolCertificateHttp.headers(res);
    try {
      const method = req.method || 'GET', q = req.query ?? {}; let operation, input;
      if (!['GET', 'POST'].includes(method)) { res.setHeader('Allow', 'GET, POST'); programFail('METHOD_INVALID', 405, 'Método no admitido.'); }
      if (!q || typeof q !== 'object' || Array.isArray(q) || Object.values(q).some(v => typeof v !== 'string')) programFail('QUERY_INVALID', 400, 'Consulta inválida.');
      if (req.url) {
        const entries = [...new URL(req.url, 'http://local.invalid').searchParams];
        if (entries.length !== Object.keys(q).length || entries.some(([k, v]) => q[k] !== v) || new Set(entries.map(([k]) => k)).size !== entries.length) programFail('QUERY_INVALID', 400, 'Consulta ambigua.');
      }
      if (method === 'POST') {
        if (Object.keys(q).length) programFail('QUERY_INVALID', 400, 'La operación no admite parámetros.');
        schoolCertificateHttp.assertOrigin(req, env);
        if (schoolCertificateHttp.header(req, 'content-type').split(';')[0].trim().toLowerCase() !== 'application/json') programFail('CONTENT_TYPE', 415, 'Se requiere un formulario JSON.');
        schoolCertificateHttp.checkLength(req, OWN_PROGRAM_MAX_BYTES);
      } else if ((q.resource === 'bootstrap' || q.resource === 'pending' || q.resource === 'current') && Object.keys(q).join('|') === 'resource') { operation = q.resource === 'bootstrap' && schoolCertificateHttp.header(req, 'x-municontrol-program-read') === 'current' ? 'current' : q.resource; input = {}; }
      else if (q.resource === 'attempt' && Object.keys(q).sort().join('|') === 'key|resource') { operation = 'attempt'; input = { key: q.key }; }
      else programFail('QUERY_INVALID', 400, 'Consulta inválida.');
      const access = await authorize(req, res, { env, requiredCapabilities: PROGRAM_READ, capabilityMode: 'all', requireDataPlaneReady: true, requireCertifiedDataBinding: true, allowLegacy: false });
      if (!access) return;
      if (access.mode !== 'managed' || access.principal?.tenant?.source !== 'membership' || !principalHasCapabilities(access.principal, PROGRAM_READ)) programFail('FORBIDDEN', 403, 'La membresía no permite consultar las reglas.');
      const session = sessionFor(access, env); employeeContext(access.principal, session);
      if (method === 'POST') {
        const body = await readRawPrivateJson(req, { maxBytes: OWN_PROGRAM_MAX_BYTES, maxDepth: 40, timeoutMs: 10000, declaredLength: schoolCertificateHttp.header(req, 'content-length'), fail: kind => {
          if (kind === 'large') programFail('LIMIT', 413, 'El programa supera el tamaño permitido. No se recortaron reglas.');
          if (kind === 'unavailable') programFail('UNAVAILABLE', 503, 'No se pudo leer el envío completo. Reintentá el mismo contenido.');
          programFail('INPUT_INVALID', 400, 'El formulario contiene datos ambiguos o inválidos.');
        } });
        if (!salaryExact(body, ['operation', 'payload']) || !['command', 'part', 'command_parts'].includes(body.operation)) programFail('INPUT_INVALID', 400, 'Operación o formulario no admitidos.');
        if (body.operation === 'command') {
          const command = ownProgramCommand(body.payload);
          if (!principalHasCapabilities(access.principal, PROGRAM_CAPS[command.command])) programFail('FORBIDDEN', 403, 'La membresía no permite esta operación.');
          operation = 'command'; input = { body: command, key: schoolCertificateHttp.header(req, 'idempotency-key') };
        } else {
          // 308: propuesta por partes. Cada parte y el registro final exigen el permiso de preparar.
          if (!principalHasCapabilities(access.principal, PROGRAM_CAPS.propose)) programFail('FORBIDDEN', 403, 'La membresía no permite esta operación.');
          operation = body.operation; input = { body: body.payload, key: schoolCertificateHttp.header(req, 'idempotency-key') };
        }
      }
      // Las lecturas (GET) se reintentan brevemente ante *_BUSY también por la conexión larga (bootstrap y current): Calcular y la
      // bandeja leen el programa a la vez que el padrón y el catálogo, y la segunda lectura chocaba con el bloqueo del catálogo.
      const long = (operation === 'command' && input.body?.command === 'propose') || operation === 'command_parts' || operation === 'bootstrap' || operation === 'current';
      const connection = long ? await getLongSql(env) : await getSql(env);
      const data = await programOperation(method === 'GET' ? busyRetrySql(connection) : connection, access.principal, session, operation, input);
      if (data.replayed) res.setHeader('Idempotency-Replayed', 'true');
      return res.status(method === 'POST' && !data.replayed ? 201 : 200).json({ ok: true, data });
    } catch (e) {
      const safe = String(e?.code ?? '').startsWith('SCHOOL_CERTIFICATE_') ? schoolCertificateSafeError(e) : programError(e);
      return res.status(safe.status).json({ ok: false, code: safe.code, error: safe.message });
    }
  };
}
export default createOwnProgramHandler();

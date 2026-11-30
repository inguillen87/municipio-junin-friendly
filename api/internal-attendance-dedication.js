// Mayor dedicación, circuito Hugo → Noelia (273). GET ?period=AAAA-MM: propuesta, envíos del mes, fijas y lo pagado por GRH.
// POST {command:'submit'|'withdraw'|'take'|'return'} con Idempotency-Key. Los permisos los decide la base en cada función.
import { requireCompatibleInternalAccess } from '../lib/internal-access-gateway.js';
import { actionMutationSession, getActionCenterSql } from './internal-actions.js';
import { assertSameOrigin, assertJsonContentType } from './internal-attendance.js';
import { AttendanceGatewayError } from '../lib/internal-attendance-gateway.js';
import { readDedicationCircuit, normalizeDedicationCommand, runDedicationCommand } from '../lib/attendance-dedication-circuit.js';

export const config = { api: { bodyParser: false } };
const MAX = 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (code, status, message) => { throw new AttendanceGatewayError(code, status, message); };
const header = (req, name) => { const v = req?.headers?.[name]; return Array.isArray(v) ? String(v[0] ?? '') : String(v ?? ''); };

async function readBody(req) {
  if (Number.parseInt(header(req, 'content-length'), 10) > MAX) fail('ATTENDANCE_BODY_TOO_LARGE', 413, 'El envío es demasiado grande.');
  let value = req?.body;
  if (value === undefined && req && typeof req[Symbol.asyncIterator] === 'function') {
    const chunks = []; let size = 0;
    for await (const c of req) { const b = Buffer.isBuffer(c) ? c : Buffer.from(c); size += b.length; if (size > MAX) fail('ATTENDANCE_BODY_TOO_LARGE', 413, 'El envío es demasiado grande.'); chunks.push(b); }
    value = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(value)) value = value.toString('utf8');
  if (typeof value === 'string') { if (Buffer.byteLength(value) > MAX) fail('ATTENDANCE_BODY_TOO_LARGE', 413, 'El envío es demasiado grande.'); try { value = JSON.parse(value); } catch { fail('ATTENDANCE_JSON_INVALID', 400, 'JSON inválido'); } }
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('ATTENDANCE_BODY_INVALID', 400, 'El pedido no es válido.');
  return value;
}

export function createInternalAttendanceDedicationHandler(deps = {}) {
  const env = deps.env ?? process.env;
  const access = deps.requireCompatibleInternalAccess ?? requireCompatibleInternalAccess;
  const sessionFn = deps.actionMutationSession ?? actionMutationSession;
  const sqlFn = deps.getInternalSql ?? getActionCenterSql;
  const read = deps.readDedicationCircuit ?? readDedicationCircuit;
  const run = deps.runDedicationCommand ?? runDedicationCommand;
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0'); res.setHeader('Pragma', 'no-cache'); res.setHeader('Vary', 'Cookie, Origin');
    res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'none'");
    try {
      const method = String(req.method ?? 'GET').toUpperCase();
      if (!['GET', 'POST'].includes(method)) { res.setHeader('Allow', 'GET, POST'); fail('METHOD_NOT_ALLOWED', 405, 'Método no permitido'); }
      let command = null, key = null;
      if (method === 'POST') {
        assertSameOrigin(req, env); assertJsonContentType(req);
        command = normalizeDedicationCommand(await readBody(req));
        key = header(req, 'idempotency-key').trim().toLowerCase(); if (!UUID.test(key)) fail('ATTENDANCE_IDEMPOTENCY_KEY_REQUIRED', 428, 'Falta la clave del pedido.');
      } else {
        const keys = Object.keys(req.query ?? {});
        if (keys.length !== 1 || keys[0] !== 'period' || typeof req.query.period !== 'string') fail('ATTENDANCE_DEDICATION_QUERY_INVALID', 400, 'Elegí el mes a liquidar (AAAA-MM).');
      }
      const granted = await access(req, res, { env, requiredCapabilities: ['attendance.review', 'payroll.novelty.prepare'], capabilityMode: 'any',
        requireDataPlaneReady: true, requireCertifiedDataBinding: true, allowLegacy: false });
      if (!granted) return undefined;
      if (granted.mode !== 'managed' || granted.principal?.tenant?.source !== 'membership') fail('ATTENDANCE_CAPABILITY_REQUIRED', 403, 'Tu perfil no permite esta acción.');
      const session = sessionFn(granted, env), sql = await sqlFn(env);
      const data = method === 'GET' ? await read(sql, granted.principal, { period: req.query.period }, session) : await run(sql, granted.principal, command, key, session);
      return res.status(200).json({ ok: true, data });
    } catch (error) {
      const known = error instanceof AttendanceGatewayError;
      if (!known) console.error('attendance-dedication', error?.message);
      return res.status(known ? error.status : 500).json({ ok: false, code: known ? error.code : 'ATTENDANCE_DEDICATION_FAILED', error: known ? error.message : 'No se pudo completar. Probá de nuevo.' });
    }
  };
}
export default createInternalAttendanceDedicationHandler();

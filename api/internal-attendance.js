import { getPm10Status } from '../lib/internal-pm10-status.js';
import { getAttendanceDedication } from '../lib/attendance-dedication.js';
import { getAttendanceWorkdays, getAttendanceWorkdaysV2, getAttendanceWorkdaysV3, normalizeContinuousWorkdayQueryV3, getAttendancePreparte } from '../lib/internal-attendance-workdays.js';
import { getAttendanceClockDashboard } from '../lib/internal-attendance-clock-dashboard.js';
import { getAttendanceClockOperations } from '../lib/internal-attendance-clock-operations.js';
import { requireCompatibleInternalAccess } from '../lib/internal-access-gateway.js';
import {
  AttendanceGatewayError,
  applyAttendanceCommand,
  getAttendanceBootstrap,
  listAttendanceResources,
} from '../lib/internal-attendance-gateway.js';
import { getReportedAttendanceInventory } from '../lib/internal-attendance-reported-inventory.js';
import { applyAttendanceTimeException, listAttendanceTimeExceptions } from '../lib/internal-attendance-time-exceptions.js';
import { hasEffectivePlatformOwnerAuthority } from '../lib/internal-platform-owner-policy.js';
import { actionMutationSession, getActionCenterSql } from './internal-actions.js';

const MAX_BODY_BYTES = 32 * 1024;
const MUTATION_METHODS = new Set(['POST']);

function hasCurrentOwnerMfaSession(access) {
  // The signed cookie contains session coordinates, never MFA authority. That
  // authority comes from the current database-resolved identity session.
  const signed = access?.session, current = access?.principal?.session;
  return typeof signed?.id === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(signed.id)
    && typeof current?.id === 'string' && current.id.toLowerCase() === signed.id.toLowerCase()
    && Number.isSafeInteger(signed.version) && signed.version > 0
    && Number.isSafeInteger(current.version) && current.version === signed.version
    && typeof signed.email === 'string' && signed.email.includes('@')
    && typeof access.principal.user?.email === 'string'
    && access.principal.user.email.trim().toLowerCase() === signed.email.trim().toLowerCase()
    && current.mfa === true && ['mfa', 'recovery'].includes(current.authLevel)
    && typeof current.expiresAt === 'string' && Number.isFinite(Date.parse(current.expiresAt))
    && Date.parse(current.expiresAt) > Date.now();
}

function setResponseHeaders(res) {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('Vary', 'Cookie');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
}

function send(res, status, payload) {
  setResponseHeaders(res);
  return res.status(status).json(payload);
}

function fail(code, status, message) {
  throw new AttendanceGatewayError(code, status, message);
}

function firstHeader(req, name) {
  const value = typeof req?.headers?.get === 'function'
    ? req.headers.get(name)
    : (req?.headers?.[name] ?? req?.headers?.[name.toLowerCase()]);
  return Array.isArray(value) ? String(value[0] || '') : String(value || '');
}

function queryValue(req, name, fallback = '') {
  const value = req?.query?.[name];
  if (Array.isArray(value)) {
    if (value.length !== 1) fail('ATTENDANCE_QUERY_AMBIGUOUS', 400, `Parámetro ${name} ambiguo`);
    return String(value[0] ?? fallback);
  }
  return String(value ?? fallback);
}

function assertQueryKeys(req, allowed) {
  const extra = Object.keys(req?.query || {}).find((key) => !allowed.has(key));
  if (extra) fail('ATTENDANCE_QUERY_INVALID', 400, `Parámetro no permitido: ${extra}`);
}

function productionLike(env) {
  return env?.NODE_ENV === 'production'
    || env?.VERCEL_ENV === 'production'
    || env?.VERCEL_ENV === 'preview';
}

function trustedOrigin(env) {
  const configured = String(env?.IDENTITY_APP_ORIGIN || env?.INTERNAL_APP_ORIGIN || '').trim();
  const candidate = configured || (env?.VERCEL_URL ? `https://${env.VERCEL_URL}` : '');
  if (!candidate) {
    if (productionLike(env)) fail('ATTENDANCE_ORIGIN_NOT_CONFIGURED', 503, 'Origen canónico no configurado');
    return '';
  }
  try {
    return new URL(candidate).origin;
  } catch {
    fail('ATTENDANCE_ORIGIN_NOT_CONFIGURED', 503, 'Origen canónico no configurado');
  }
  return '';
}

export function assertSameOrigin(req, env) {
  const origin = firstHeader(req, 'origin').trim();
  const fetchSite = firstHeader(req, 'sec-fetch-site').trim().toLowerCase();
  if (fetchSite && !['same-origin', 'none'].includes(fetchSite)) {
    fail('ATTENDANCE_ORIGIN_INVALID', 403, 'Origen de solicitud no permitido');
  }
  if (!origin) {
    if (productionLike(env)) fail('ATTENDANCE_ORIGIN_REQUIRED', 403, 'Origen de solicitud no permitido');
    return;
  }
  let actual;
  try {
    actual = new URL(origin).origin;
  } catch {
    fail('ATTENDANCE_ORIGIN_INVALID', 403, 'Origen de solicitud no permitido');
  }
  const expected = trustedOrigin(env);
  if (expected && actual !== expected) {
    fail('ATTENDANCE_ORIGIN_INVALID', 403, 'Origen de solicitud no permitido');
  }
}

export function assertJsonContentType(req) {
  const mediaType = firstHeader(req, 'content-type').split(';', 1)[0].trim().toLowerCase();
  if (mediaType !== 'application/json') {
    fail('ATTENDANCE_CONTENT_TYPE_REQUIRED', 415, 'Content-Type debe ser application/json');
  }
}

async function requestBody(req) {
  const declaredLength = Number.parseInt(firstHeader(req, 'content-length'), 10);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    fail('ATTENDANCE_BODY_TOO_LARGE', 413, 'El cuerpo supera 32 KiB');
  }
  let value = req?.body;
  if (value === undefined && req && typeof req[Symbol.asyncIterator] === 'function') {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > MAX_BODY_BYTES) fail('ATTENDANCE_BODY_TOO_LARGE', 413, 'El cuerpo supera 32 KiB');
      chunks.push(buffer);
    }
    value = Buffer.concat(chunks).toString('utf8');
  }
  if (Buffer.isBuffer(value)) value = value.toString('utf8');
  if (typeof value === 'string') {
    if (Buffer.byteLength(value, 'utf8') > MAX_BODY_BYTES) {
      fail('ATTENDANCE_BODY_TOO_LARGE', 413, 'El cuerpo supera 32 KiB');
    }
    try { value = JSON.parse(value); } catch { fail('ATTENDANCE_JSON_INVALID', 400, 'JSON inválido'); }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail('ATTENDANCE_BODY_INVALID', 400, 'El cuerpo JSON debe ser un objeto');
  }
  if (Buffer.byteLength(JSON.stringify(value), 'utf8') > MAX_BODY_BYTES) {
    fail('ATTENDANCE_BODY_TOO_LARGE', 413, 'El cuerpo supera 32 KiB');
  }
  return value;
}

function idempotencyKey(req) {
  const value = firstHeader(req, 'idempotency-key').trim();
  if (!value) fail('ATTENDANCE_IDEMPOTENCY_KEY_REQUIRED', 428, 'Idempotency-Key es obligatorio');
  return value;
}

function safeUnexpectedError(error) {
  if (error?.code === 'ACTION_DATABASE_ROLE_REQUIRED') {
    return new AttendanceGatewayError(
      'ATTENDANCE_DATABASE_ROLE_REQUIRED', 503,
      'El rol aislado de marcaciones no está configurado',
    );
  }
  if (error?.code === 'INTERNAL_AUTH_NOT_CONFIGURED') {
    return new AttendanceGatewayError(
      'ATTENDANCE_NOT_CONFIGURED', 503, 'Gateway de marcaciones no configurado',
    );
  }
  return null;
}

export function createInternalAttendanceHandler(dependencies = {}) {
  const env = dependencies.env ?? process.env;
  const requireAccess = dependencies.requireCompatibleInternalAccess
    ?? requireCompatibleInternalAccess;
  const getSql = dependencies.getInternalSql ?? getActionCenterSql;
  const bootstrap = dependencies.getAttendanceBootstrap ?? getAttendanceBootstrap;
  const list = dependencies.listAttendanceResources ?? listAttendanceResources;
  const apply = dependencies.applyAttendanceCommand ?? applyAttendanceCommand;
  const clockOperations = dependencies.getAttendanceClockOperations ?? getAttendanceClockOperations;
  const clockDashboard = dependencies.getAttendanceClockDashboard ?? getAttendanceClockDashboard;
  const clockWorkdays = dependencies.getAttendanceWorkdays ?? getAttendanceWorkdays;
  const clockWorkdaysV2 = dependencies.getAttendanceWorkdaysV2 ?? getAttendanceWorkdaysV2;
  const clockWorkdaysV3 = dependencies.getAttendanceWorkdaysV3 ?? getAttendanceWorkdaysV3;
  const clockPreparte = dependencies.getAttendancePreparte ?? getAttendancePreparte;
  const dedicationHistory = dependencies.getAttendanceDedication ?? getAttendanceDedication;
  const reportedInventory = dependencies.getReportedAttendanceInventory
    ?? getReportedAttendanceInventory;
  const timeExceptions = dependencies.listAttendanceTimeExceptions ?? listAttendanceTimeExceptions;
  const timeExceptionCommand = dependencies.applyAttendanceTimeException ?? applyAttendanceTimeException;

  return async function internalAttendanceHandler(req, res) {
    const method = String(req?.method || 'GET').toUpperCase();
    try {
      if (!['GET', 'POST'].includes(method)) {
        res.setHeader('Allow', 'GET, POST');
        return send(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: 'Método no permitido' });
      }
      let body = null;
      if (MUTATION_METHODS.has(method)) {
        assertSameOrigin(req, env);
        assertJsonContentType(req);
        body = await requestBody(req);
      }
      const requestedResource = method === 'GET'
        ? queryValue(req, 'resource', 'bootstrap').trim().toLowerCase()
        : '';
      // Per-legajo time exceptions (221) use their own body key, never the gateway `command`.
      const timeExceptionAction = method === 'POST' && typeof body?.action === 'string'
        && body.action.startsWith('time-exception.');

      const access = await requireAccess(req, res, {
        env,
        requiredCapabilities: requestedResource === 'clock-preparte' || requestedResource === 'dedication' ? ['attendance.read','workforce.employee.read','payroll.novelty.prepare']
          : requestedResource === 'time-exceptions' ? ['attendance.read','workforce.employee.read']
          : timeExceptionAction ? ['attendance.review','workforce.employee.read'] : [requestedResource === 'audit'
          ? 'attendance.audit.read'
          : 'attendance.read'],
        capabilityMode: 'all',
        requireDataPlaneReady: true,
        requireCertifiedDataBinding: true,
        allowLegacy: false,
        legacySessionOptions: dependencies.sessionOptions || {},
      });
      if (!access) return undefined;
      if (access.mode !== 'managed'
          || access.principal?.tenant?.source !== 'membership'
          || !access.principal?.tenant?.membershipId) {
        return send(res, 403, {
          ok: false,
          code: 'ATTENDANCE_TENANT_MEMBERSHIP_REQUIRED',
          error: 'Marcaciones exige una membresía municipal activa',
        });
      }

      if (method === 'POST' && body?.command === 'site.create'
          && (!hasEffectivePlatformOwnerAuthority(
            access.principal, ['platform.tenants.manage'],
          ) || !hasCurrentOwnerMfaSession(access))) {
        return send(res, 403, {
          ok: false,
          code: 'ATTENDANCE_PLATFORM_OWNER_REQUIRED',
          error: 'El alta de sedes está reservada al propietario vigente de la plataforma',
        });
      }

      if (method === 'GET' && requestedResource === 'reported-inventory') {
        assertQueryKeys(req, new Set(['resource']));
        const result = reportedInventory(access.principal);
        if (!result) {
          return send(res, 404, {
            ok: false,
            code: 'ATTENDANCE_REPORTED_INVENTORY_NOT_AVAILABLE',
            error: 'No hay un inventario reportado para este municipio',
          });
        }
        return send(res, 200, { ok: true, ...result });
      }

      if (method === 'GET' && requestedResource === 'clock-workdays-v3') {
        assertQueryKeys(req,new Set(['resource','source','site','day','page','pageSize','search','status','snapshot','cause']));
        if (Object.values(req.query).some(value=>typeof value!=='string')) fail('ATTENDANCE_QUERY_AMBIGUOUS',400,'La consulta v3 requiere parámetros de texto únicos');
        const options={
          source:queryValue(req,'source'),site:queryValue(req,'site'),day:queryValue(req,'day'),
          page:queryValue(req,'page','1'),pageSize:queryValue(req,'pageSize','25'),
          search:queryValue(req,'search'),status:queryValue(req,'status','all'),snapshot:queryValue(req,'snapshot'),
          cause:req.query.cause===undefined?undefined:queryValue(req,'cause'),
        };
        // Reject an implicit/latest or broadened cut before constructing a SQL client.
        normalizeContinuousWorkdayQueryV3(options);
        const session=actionMutationSession(access,env),client=await getSql(env);
        const result=await clockWorkdaysV3(client,access.principal,options,session);
        return send(res,200,{ok:true,...result});
      }

      const tenantSession = actionMutationSession(access, env);
      const sql = await getSql(env);

      if (method === 'GET') {
        const resource = requestedResource;
        if (resource === 'pm10-reception') {
          assertQueryKeys(req,new Set(['resource']));
          const result=await (dependencies.getPm10Status ?? getPm10Status)(sql,access.principal,tenantSession);
          return send(res,200,{ok:true,...result});
        }
        if (resource === 'time-exceptions') {
          assertQueryKeys(req,new Set(['resource','legajo','from','to']));
          const optional=name=>req?.query?.[name]===undefined?undefined:queryValue(req,name);
          const result=await timeExceptions(sql,access.principal,{
            legajo:optional('legajo'),from:optional('from'),to:optional('to'),
          },tenantSession);
          return send(res,200,{ok:true,...result});
        }
        if (resource === 'dedication') {
          assertQueryKeys(req,new Set(['resource','period']));
          const result=await dedicationHistory(sql,access.principal,{period:queryValue(req,'period')},tenantSession);
          return send(res,200,{ok:true,...result});
        }
        if (resource === 'clock-preparte') {
          assertQueryKeys(req,new Set(['resource','site','period','evidence']));
          const result=await clockPreparte(sql,access.principal,{
            site:queryValue(req,'site','pm-10'),period:queryValue(req,'period'),evidence:queryValue(req,'evidence'),
          },tenantSession);
          return send(res,200,{ok:true,...result});
        }
        if (resource === 'clock-workdays-v2') {
          assertQueryKeys(req,new Set(['resource','source','site','from','to','page','pageSize','search','status','snapshot','cause','context','personRef']));
          const result=await clockWorkdaysV2(sql,access.principal,{
            source:queryValue(req,'source'),site:queryValue(req,'site','pm-10'),
            cause:req?.query?.cause===undefined?undefined:queryValue(req,'cause'),
            context:req?.query?.context===undefined?undefined:queryValue(req,'context'),
            personRef:req?.query?.personRef===undefined?undefined:queryValue(req,'personRef'),
            from:queryValue(req,'from'),to:queryValue(req,'to'),
            page:queryValue(req,'page','1'),pageSize:queryValue(req,'pageSize','25'),
            search:queryValue(req,'search'),status:queryValue(req,'status','all'),snapshot:queryValue(req,'snapshot'),
          },tenantSession);
          return send(res,200,{ok:true,...result});
        }
        if (resource === 'clock-workdays') {
          assertQueryKeys(req,new Set(['resource','site','from','to','page','pageSize','search','status','snapshot']));
          const result=await clockWorkdays(sql,access.principal,{
            site:queryValue(req,'site','pm-10'),from:queryValue(req,'from'),to:queryValue(req,'to'),
            page:queryValue(req,'page','1'),pageSize:queryValue(req,'pageSize','25'),
            search:queryValue(req,'search'),status:queryValue(req,'status','all'),snapshot:queryValue(req,'snapshot'),
          },tenantSession);
          return send(res,200,{ok:true,...result});
        }
        if (resource === 'clock-dashboard') {
          assertQueryKeys(req, new Set(['resource','site','from','to','page','pageSize','search','identity','hour','snapshot','source']));
          const result = await clockDashboard(sql, access.principal, {
            site: queryValue(req,'site','pm-10'), from: queryValue(req,'from'), to: queryValue(req,'to'),
            page: queryValue(req,'page','1'), pageSize: queryValue(req,'pageSize','50'), search: queryValue(req,'search'),
            identity: queryValue(req,'identity','all'), hour: queryValue(req,'hour'), snapshot: queryValue(req,'snapshot'),
            source: queryValue(req,'source'),
          }, tenantSession);
          return send(res,200,{ok:true,...result});
        }
        if (resource === 'clock-operations') {
          assertQueryKeys(req, new Set(['resource', 'site', 'from', 'to', 'page', 'pageSize']));
          const result = await clockOperations(sql, access.principal, {
            site: queryValue(req, 'site', 'pm-10'),
            from: queryValue(req, 'from'), to: queryValue(req, 'to'),
            page: queryValue(req, 'page', '1'), pageSize: queryValue(req, 'pageSize', '50'),
          }, tenantSession);
          return send(res, 200, { ok: true, ...result });
        }
        if (resource === 'bootstrap') {
          assertQueryKeys(req, new Set(['resource']));
          const result = await bootstrap(sql, access.principal, tenantSession);
          const { principal, ...payload } = result;
          return send(res, 200, { ok: true, ...payload });
        }
        assertQueryKeys(req, new Set(['resource', 'page', 'pageSize']));
        const result = await list(sql, access.principal, {
          resource,
          page: queryValue(req, 'page', '1'),
          pageSize: queryValue(req, 'pageSize', '25'),
        }, tenantSession);
        return send(res, 200, { ok: true, ...result });
      }

      assertQueryKeys(req, new Set());
      if (timeExceptionAction) {
        const result = await timeExceptionCommand(sql, access.principal, tenantSession, body);
        if (result.replayed) res.setHeader('Idempotency-Replayed', 'true');
        return send(res, 200, { ok: true, item: result.item });
      }
      const result = await apply(
        sql,
        access.principal,
        tenantSession,
        body,
        idempotencyKey(req),
        { identityPepper: env?.ATTENDANCE_IDENTITY_PEPPER },
      );
      if (result.replayed) res.setHeader('Idempotency-Replayed', 'true');
      return send(res, 200, { ok: true, replayed: Boolean(result.replayed), data: result.data });
    } catch (error) {
      const safe = error instanceof AttendanceGatewayError ? error : safeUnexpectedError(error);
      if (safe) {
        if (safe.status === 409 && /BUSY/.test(safe.code)) res.setHeader('Retry-After', '1');
        return send(res, safe.status, { ok: false, code: safe.code, error: safe.message });
      }
      console.error('internal-attendance unexpected error', {
        name: error?.name, code: error?.code,
      });
      return send(res, 500, {
        ok: false,
        code: 'ATTENDANCE_INTERNAL_ERROR',
        error: 'No se pudo completar la operación de marcaciones',
      });
    }
  };
}

export default createInternalAttendanceHandler();

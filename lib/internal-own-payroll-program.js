import { createHash } from 'node:crypto';
import { employeeContext } from './internal-native-employees.js';
import { SalaryInputError, salaryKey, salarySerialized } from '../assets/native-salary-catalog-model.js';
import { OwnPayrollError } from '../assets/own-payroll-exact.js';
import { ownProgramBootstrap, ownProgramCommand, ownProgramReceipt } from '../assets/own-payroll-program-model.js';
import { ownProgramPartInput, ownProgramPartsCommandInput, OWN_PROGRAM_PARTS_MAX_BYTES } from '../assets/own-program-proposal-parts.js';
import { parseScopedPrivateJson } from './private-json-body.js';
import { missingFunction } from './internal-native-salary.js';
export const PROGRAM_READ = ['workforce.employee.read', 'payroll.parameter.read'];
export const PROGRAM_CAPS = { propose: ['payroll.parameter.prepare'], approve: ['payroll.parameter.approve'], reject: ['payroll.parameter.approve'] };
export class OwnProgramError extends Error { constructor(code, status, message) { super(message); Object.assign(this, { code: 'OWN_PROGRAM_' + code, status }); } }
export const programFail = (code, status, message) => { throw new OwnProgramError(code, status, message); };
export const programFingerprint = body => createHash('sha256').update(salarySerialized(body)).digest('hex');
const errors = {
  INPUT_INVALID: [422, 'Revisá las reglas, entradas y vigencias completas.'],
  PRECISION_REQUIRED: [422, 'Las reglas nuevas deben conservar el resultado exacto en todas las etapas y usar referencias antes del redondeo. Conservamos la carga; revisá la precisión y las fuentes.'],
  FORBIDDEN: [403, 'Tu cuenta no permite esta operación sobre las reglas.'],
  EMPLOYMENT_REQUIRED: [403, 'La operación requiere una identidad municipal vinculada.'],
  NOT_FOUND: [404, 'No se encontró el intento dentro de tu acceso.'],
  BASE_CHANGED: [409, 'Cambió el programa o el catálogo aprobado. Actualizá y revisá el conjunto completo.'],
  SCOPE_CHANGED: [409, 'Cambió la cuenta o el ámbito. Recuperá el intento desde su cuenta original.'],
  INDEPENDENT_REQUIRED: [403, 'La decisión requiere otra persona habilitada.'],
  IDEMPOTENCY_REUSE: [409, 'La referencia pertenece a otro contenido. Consultá el mismo intento.'],
  DECIDED: [409, 'Esta propuesta ya tiene una decisión. Actualizá la consulta.'],
  PROPOSAL_CHANGED: [409, 'La propuesta no coincide con la versión revisada.'],
  HISTORY_REQUIRED: [422, 'Conservá las reglas anteriores y cerrá su vigencia.'],
  LIMIT: [422, 'El conjunto alcanzó su capacidad. No se recortaron reglas.'],
  BUSY: [409, 'Otra operación está en curso. Consultá o reintentá el mismo envío.'],
  PARTS_INCOMPLETE: [409, 'Faltan partes del envío o no coinciden con su huella. Reintentá el envío completo; no se registró nada.'],
};
export function programError(e) {
  if (e instanceof OwnProgramError) return e;
  if (e instanceof OwnPayrollError || e instanceof SalaryInputError) return new OwnProgramError(e.code, /CONTRACT_INVALID/.test(e.code) ? 503 : 422, e.message);
  const m = String(e?.message ?? '');
  const quantityOnly=m.match(/\bQUANTITY_ONLY_(CONTRACT_INVALID|BINDING_REQUIRED|OWNER_REQUIRED|CONSUMER_REQUIRED|POLICY_COLLISION)\b/);
  if(quantityOnly)return new OwnProgramError('QUANTITY_ONLY_'+quantityOnly[1],422,'Revisá la política de cantidad: necesita canal, unidad, entrada y fórmula monetaria vigentes, sin otra interpretación del mismo código.');
  if (/ACTION_SESSION_INVALID|NATIVE_EMPLOYEE_SESSION_INVALID|TENANT_IAM_SESSION_INVALID/.test(m) || /SESSION_INVALID/.test(String(e?.code ?? ''))) return new OwnProgramError('SESSION_INVALID', 401, 'La sesión venció. Volvé a ingresar.');
  if (/NATIVE_EMPLOYEE_FORBIDDEN|NATIVE_EMPLOYMENT_CHANGE_FORBIDDEN|NATIVE_SALARY_FORBIDDEN|ACTION_TENANT_AUTHORITY_REQUIRED|TENANT_IAM_SOD_CONFLICT/.test(m)) return new OwnProgramError('FORBIDDEN', 403, errors.FORBIDDEN[1]);
  const coverage=m.match(/\bOWN_PROGRAM_(SOURCE_COVERAGE_[A-Z_]+)\b/);
  if(coverage){
    const messages={SOURCE_COVERAGE_LIMIT:'La cobertura supera su capacidad de verificación por vigencias. Conservamos el conjunto completo; revisá el alcance.',SOURCE_COVERAGE_INCOMPLETE:'Faltan filas o referencias del inventario de fuente. Revisá el conjunto completo.',SOURCE_COVERAGE_INVENTORY_CHANGED:'Cambió la identidad del inventario de fuente. Recuperá el respaldo exacto de la propuesta.',SOURCE_COVERAGE_EXCLUSION_UNRESOLVED:'Hay una exclusión sin fundamento completo. Incorporá su regla o la disposición documental correspondiente.'};
    return new OwnProgramError(coverage[1],422,messages[coverage[1]]??'La cobertura de fuente no coincide con las reglas, entradas y vigencias del programa. Revisá la disposición indicada.');
  }
  for (const [code, [status, message]] of Object.entries(errors)) if (new RegExp('\\bOWN_PROGRAM_' + code + '\\b').test(m)) return new OwnProgramError(code, status, message);
  if (/\bOWN_PROGRAM_(BINDING_[A-Z_]+|DEFINITION_MISSING|SOURCE_DEFINITION_MISSING|UNIT_MISMATCH|CONVERSION_REQUIRED|OPERATION_UNSUPPORTED|ROUNDING_REQUIRED|EXPRESSION_LIMIT|OVERLAP|DEPENDENCY|CYCLE)\b/.test(m)) return new OwnProgramError('INPUT_INVALID', 422, errors.INPUT_INVALID[1]);
  // Diagnóstico sin datos: sólo el código SQL y el comienzo del mensaje técnico (sin valores de la solicitud).
  console.error('[own-program] unavailable', JSON.stringify({ sqlstate: e?.code ?? null, name: e?.name ?? null, message: m.replace(/[\r\n]+/g, ' ').slice(0, 240) }));
  return new OwnProgramError('UNAVAILABLE', 503, 'No se confirmó la operación. Consultá el mismo intento antes de iniciar otro.');
}
export function ownProgramPendingSummary(b) {
  const keep = ['id', 'status', 'reason', 'decision', 'canReview', 'createdAt', 'authorLabel', 'baseVersion', 'requestSha256', 'salaryVersion'];
  return { version: 'own-program-pending.v1', scopeVersion: b.scopeVersion, permissions: b.permissions,
    program: { version: b.program.version, revision: b.program.revision }, salaryCatalog: { version: b.salaryCatalog.version, revision: b.salaryCatalog.revision },
    proposals: b.proposals.filter(p => p.status === 'pending').map(p => Object.fromEntries(keep.filter(k => Object.hasOwn(p, k)).map(k => [k, p[k]]))) };
}
// Valida el resumen liviano con la misma forma que ownProgramPendingSummary.
export function ownProgramPendingLight(v) {
  const hash = x => typeof x === 'string' && /^[0-9a-f]{64}$/.test(x), rev = x => Number.isInteger(x) && x >= 0 && x <= 1000;
  const exact = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join('|') === [...keys].sort().join('|');
  const keep = ['id', 'status', 'reason', 'decision', 'canReview', 'createdAt', 'authorLabel', 'baseVersion', 'requestSha256', 'salaryVersion'];
  const ok = exact(v, ['version', 'scopeVersion', 'permissions', 'program', 'salaryCatalog', 'proposals']) && v.version === 'own-program-pending.v1' && hash(v.scopeVersion)
    && exact(v.permissions, ['canPropose', 'canReview']) && typeof v.permissions.canPropose === 'boolean' && typeof v.permissions.canReview === 'boolean'
    && exact(v.program, ['version', 'revision']) && hash(v.program.version) && rev(v.program.revision)
    && exact(v.salaryCatalog, ['version', 'revision']) && hash(v.salaryCatalog.version) && rev(v.salaryCatalog.revision)
    && Array.isArray(v.proposals) && v.proposals.length <= 1000
    && v.proposals.every(p => exact(p, keep) && /^[0-9a-f-]{36}$/i.test(p.id) && p.status === 'pending' && p.decision === null && typeof p.canReview === 'boolean'
      && [p.baseVersion, p.requestSha256, p.salaryVersion].every(hash) && typeof p.reason === 'string' && typeof p.authorLabel === 'string' && typeof p.createdAt === 'string');
  if (!ok) programFail('CONTRACT_INVALID', 503, 'No se pudo verificar el resumen del programa.');
  return v;
}
export const OWN_PROGRAM_RECENT_DECISIONS = 3;
function recentProposals(result) {
  if (!result || !Array.isArray(result.proposals)) return result;
  const decided = result.proposals.filter(p => p?.status !== 'pending').sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, OWN_PROGRAM_RECENT_DECISIONS);
  const keep = new Set([...result.proposals.filter(p => p?.status === 'pending'), ...decided]);
  return { ...result, proposals: result.proposals.filter(p => keep.has(p)) };
}
export async function programOperation(sql, principal, session, operation, input = {}) {
  try {
    const ctx = JSON.stringify(employeeContext(principal, session)); let query, values, body;
    // «pending» con la función liviana (279), si ya está instalada: el resumen sin reglas, en lugar de ~18 MB validados.
    if (operation === 'pending') {
      try { const rows = await sql.query('SELECT public.own_program_pending_v1($1::jsonb) AS result', [ctx]); return ownProgramPendingLight((Array.isArray(rows) ? rows : rows?.rows)?.[0]?.result); }
      catch (e) { if (e?.code !== '42883' || !/own_program_pending_v1/.test(String(e?.message))) throw e; }
    }
    // 308: una parte del texto del comando (sin decidir nada) y el registro de las partes ya enviadas.
    if (operation === 'part') {
      const part = ownProgramPartInput(input.body);
      const rows = await sql.query('SELECT public.own_program_part_put_v1($1::jsonb,$2::uuid,$3::integer,$4::integer,$5::text,$6::text) AS result', [ctx, part.uploadId, part.index, part.count, part.totalSha256, part.content]);
      const r = (Array.isArray(rows) ? rows : rows?.rows)?.[0]?.result;
      if (r?.version !== 'own-program-part.v1' || r.uploadId !== part.uploadId || r.index !== part.index || r.count !== part.count || !Number.isInteger(r.received)) programFail('CONTRACT_INVALID', 503, 'No se pudo verificar la parte registrada.');
      return r;
    }
    if (operation === 'command_parts') {
      if (!salaryKey(input.key)) programFail('INPUT_INVALID', 428, 'La operación requiere una referencia de intento.');
      const ref = ownProgramPartsCommandInput(input.body);
      const rows = await sql.query('SELECT public.own_program_part_take_v1($1::jsonb,$2::uuid,$3::integer,$4::text) AS result', [ctx, ref.uploadId, ref.count, ref.totalSha256]);
      const text = (Array.isArray(rows) ? rows : rows?.rows)?.[0]?.result;
      if (typeof text !== 'string' || createHash('sha256').update(text, 'utf8').digest('hex') !== ref.totalSha256) programFail('PARTS_INCOMPLETE', 409, errors.PARTS_INCOMPLETE[1]);
      const bytes = Buffer.byteLength(text, 'utf8');
      if (bytes > OWN_PROGRAM_PARTS_MAX_BYTES) programFail('LIMIT', 413, 'El programa supera el tamaño permitido. No se recortaron reglas.');
      let payload; try { payload = parseScopedPrivateJson(text, { maxDepth: 40 }); } catch { programFail('INPUT_INVALID', 400, 'El envío armado contiene datos ambiguos o inválidos.'); }
      if (payload?.command !== 'propose') programFail('INPUT_INVALID', 400, 'Sólo una propuesta puede enviarse por partes.');
      // El mismo camino que un envío directo: validación estructural, own_program_command_v1 y verificación del comprobante.
      const receipt = await programOperation(sql, principal, session, 'command', { body: payload, key: input.key });
      const { body: _omitted, ...rest } = receipt;
      return { ...rest, version: 'own-payroll-program-parts.v1', parts: { uploadId: ref.uploadId, count: ref.count, bytes } };
    }
    // 312: el servidor arma sólo las propuestas que se conservan (pendientes y las 3 decisiones más recientes; ninguna para
    // «current») en lugar de todas (~69 MB con el programa de producción). Sin la migración, la lectura completa de antes.
    if (operation === 'bootstrap' || operation === 'current') {
      try {
        const rows = await sql.query('SELECT public.own_program_bootstrap_recent_v1($1::jsonb,$2::integer,$3::boolean) AS result', operation === 'bootstrap' ? [ctx, OWN_PROGRAM_RECENT_DECISIONS, true] : [ctx, 0, false]), recent = (Array.isArray(rows) ? rows : rows?.rows)?.[0]?.result;
        return operation === 'bootstrap' ? ownProgramBootstrap(recentProposals(recent)) : ownProgramBootstrap(recent && Array.isArray(recent.proposals) ? { ...recent, proposals: [] } : recent);
      } catch (e) { if (!missingFunction(e, 'own_program_bootstrap_recent_v1')) throw e; }
    }
    if (operation === 'bootstrap' || operation === 'pending' || operation === 'current') { query = 'SELECT public.own_program_bootstrap_v1($1::jsonb) AS result'; values = [ctx]; }
    else {
      if (!salaryKey(input.key)) programFail('INPUT_INVALID', 428, 'La operación requiere una referencia de intento.');
      if (operation === 'attempt') { query = 'SELECT public.own_program_attempt_v1($1::jsonb,$2::uuid) AS result'; values = [ctx, input.key]; }
      else if (operation === 'command') { body = ownProgramCommand(input.body); query = 'SELECT public.own_program_command_v1($1::jsonb,$2::jsonb,$3::uuid) AS result'; values = [ctx, JSON.stringify(body), input.key]; }
      else programFail('INPUT_INVALID', 400, 'Operación no admitida.');
    }
    // SQL links new requests against the approved catalog after locking. It
    // recovers a prior receipt first, so later catalog changes cannot break replay.
    const rows = await sql.query(query, values), result = (Array.isArray(rows) ? rows : rows?.rows)?.[0]?.result;
    // El historial completo de propuestas decididas (cada una con su programa entero) ya supera 64 MB: la lectura
    // devuelve el programa vigente, las pendientes y las 3 decisiones más recientes. Todo lo decidido sigue en la base.
    if (operation === 'bootstrap') return ownProgramBootstrap(recentProposals(result));
    // «current»: sólo el programa vigente, catálogo y permisos (para Calcular): sin propuestas, unas 6 veces más liviano.
    if (operation === 'current') return ownProgramBootstrap(result && Array.isArray(result.proposals) ? { ...result, proposals: [] } : result);
    // «pending»: la misma lectura verificada, pero sólo lo que pide la bandeja (versiones y propuestas pendientes, sin reglas).
    // La respuesta pasa de ~16 MB a unos pocos KB; aprobar sigue usando el contenido conservado por el servidor.
    if (operation === 'pending') return ownProgramPendingSummary(ownProgramBootstrap(result));
    ownProgramReceipt(result, body ? { key: input.key, body } : null);
    if (result.requestKey !== input.key || result.requestSha256 !== programFingerprint(result.body)) programFail('CONTRACT_INVALID', 503, 'No se pudo verificar el contenido del intento.');
    return result;
  } catch (e) { throw programError(e); }
}

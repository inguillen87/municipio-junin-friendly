// Sincronizar el padrón propio con GRH (311): lectura del padrón, lote de bajas y correcciones de alta, decisión del lote.
// El servidor no lee GRH: recibe sólo legajo, fecha y motivo (basis) de cada movimiento y arma motivos fijos.
import {employeeContext} from './internal-native-employees.js';
import {validateSyncRoster, validateSyncPending, validateSyncPrepareReceipt, validateSyncReviewReceipt, syncPrepareInput, syncReviewInput, SyncInputError} from '../assets/grh-roster-sync-model.js';

export const EMPLOYMENT_SYNC_READ = 'workforce.employee.read';
export const EMPLOYMENT_SYNC_CAPS = Object.freeze({prepare: 'employee.record.propose', review: 'employee.record.approve'});
export const EMPLOYMENT_SYNC_MAX_BYTES = 262144;
const KEY = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export class EmploymentSyncError extends Error {
 constructor(code, status, message) { super(message); Object.assign(this, {name: 'EmploymentSyncError', code: 'NATIVE_EMPLOYMENT_SYNC_' + code, status}); }
}
export const syncFail = (code, status, message) => { throw new EmploymentSyncError(code, status, message); };
const messages = {
 INPUT_INVALID: [422, 'Revisá el archivo de GRH: alguna fecha o legajo no es válido.'],
 FORBIDDEN: [403, 'Tu cuenta no tiene el permiso «Proponer cambios de legajo».'],
 EMPLOYMENT_REQUIRED: [403, 'Tu cuenta no está vinculada a un legajo vigente. Para preparar el lote sin legajo vigente hace falta el permiso «Preparar bajas desde GRH sin legajo vigente».'],
 ACTOR_REQUIRED: [403, 'Tu cuenta no tiene una persona vinculada para la auditoría. Pedí el vínculo en Administración › Usuarios y roles.'],
 PENDING_EXISTS: [409, 'Ya hay un lote de sincronización esperando aprobación. Aprobalo o rechazalo antes de preparar otro.'],
 NOTHING_TO_PREPARE: [409, 'Ningún movimiento se pudo preparar: los legajos ya cambiaron o no están en el padrón propio.'],
 NOT_FOUND: [404, 'No se encontró el lote dentro de tu acceso.'],
 DECIDED: [409, 'El lote ya tiene una decisión.'],
 MAKER_CHECKER_REQUIRED: [403, 'El lote lo aprueba otra persona, distinta de quien lo preparó.'],
 IDEMPOTENCY_REUSE: [409, 'Esta clave corresponde a otro envío. Actualizá antes de repetir.'],
 BUSY: [409, 'Hay otra operación en curso sobre los legajos. Probá de nuevo en unos segundos.'],
};
export function employmentSyncError(error) {
 if (error instanceof EmploymentSyncError) return error;
 if (error instanceof SyncInputError) return new EmploymentSyncError('INPUT_INVALID', 422, error.message);
 const source = String(error?.code || '') + ' ' + String(error?.message || '');
 for (const [name, [status, message]] of Object.entries(messages)) if (new RegExp(`\\bNATIVE_EMPLOYMENT_SYNC_${name}\\b`).test(source)) return new EmploymentSyncError(name, status, message);
 if (/NATIVE_EMPLOYMENT_LIFECYCLE_EMPLOYMENT_REQUIRED/.test(source)) return new EmploymentSyncError('EMPLOYMENT_REQUIRED', 403, 'Para aprobar hace falta una cuenta vinculada a un legajo vigente, como en la ficha.');
 if (/NATIVE_EMPLOYMENT_(?:LIFECYCLE|VOID)_FORBIDDEN|NATIVE_EMPLOYEE_FORBIDDEN|ACTION_TENANT_AUTHORITY_REQUIRED/.test(source)) return new EmploymentSyncError('FORBIDDEN', 403, 'Tu cuenta no permite esta operación.');
 if (/ACTION_SESSION_INVALID|TENANT_IAM_SESSION_INVALID|NATIVE_EMPLOYEE_SESSION_INVALID/.test(source)) return new EmploymentSyncError('SESSION_INVALID', 401, 'La sesión venció o cambió. Volvé a ingresar.');
 if (/NATIVE_EMPLOYEE_BINDING_INVALID|ACTION_SOURCE_BINDING_REQUIRED/.test(source)) return new EmploymentSyncError('BINDING_INVALID', 409, 'Cambió el ámbito municipal. Volvé a consultar.');
 if (['55P03', '40P01', '40001'].includes(String(error?.code || '')) || /_BUSY\b/.test(source)) return new EmploymentSyncError('BUSY', ...messages.BUSY);
 return new EmploymentSyncError('UNAVAILABLE', 503, 'No se confirmó la operación. Actualizá el estado antes de repetir.');
}

const first = rows => (Array.isArray(rows) ? rows : rows?.rows)?.[0]?.result;
export async function employmentSyncOperation(sql, principal, session, operation, input = {}) {
 try {
  const ctx = JSON.stringify(employeeContext(principal, session));
  if (operation === 'roster') return validateSyncRoster(first(await sql.query('SELECT public.native_employment_sync_roster_v1($1::jsonb) AS result', [ctx])));
  if (operation === 'pending') return validateSyncPending(first(await sql.query('SELECT public.native_employment_sync_pending_v1($1::jsonb) AS result', [ctx])));
  if (!['prepare', 'review'].includes(operation)) syncFail('INPUT_INVALID', 400, 'Operación no admitida.');
  if (typeof input.key !== 'string' || !KEY.test(input.key)) syncFail('INPUT_INVALID', 428, 'La operación requiere una clave de intento.');
  if (operation === 'prepare') {
   const body = syncPrepareInput(input.body);
   return validateSyncPrepareReceipt(first(await sql.query('SELECT public.native_employment_sync_prepare_v1($1::jsonb,$2::jsonb,$3::uuid) AS result', [ctx, JSON.stringify(body), input.key])));
  }
  const body = syncReviewInput(input.body), value = validateSyncReviewReceipt(first(await sql.query('SELECT public.native_employment_sync_review_v1($1::jsonb,$2::jsonb,$3::uuid) AS result', [ctx, JSON.stringify(body), input.key])));
  if (value.batchId !== body.batchId || value.status !== (body.decision === 'approve' ? 'approved' : 'rejected')) syncFail('CONTRACT_INVALID', 503, 'La confirmación no corresponde a este lote.');
  return value;
 } catch (error) { throw employmentSyncError(error); }
}

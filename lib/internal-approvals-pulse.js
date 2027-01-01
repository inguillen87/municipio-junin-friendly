// Pulso de «Para aprobar» (migración 316): una huella de lo que cambió en los circuitos de aprobación del municipio.
// No devuelve filas ni cantidades: sólo un token. El navegador relee los circuitos recién cuando el token cambia.
import {employeeContext} from './internal-native-employees.js';
import {missingFunction} from './internal-native-salary.js';
export class ApprovalsPulseError extends Error{constructor(code,status,message){super(message);Object.assign(this,{code:code.startsWith('APPROVALS_PULSE_')?code:'APPROVALS_PULSE_'+code,status});}}
export const APPROVALS_PULSE_TOKEN=/^[a-f0-9]{64}$/;
export function approvalsPulseError(e){
 if(e instanceof ApprovalsPulseError)return e;
 const m=String(e?.message??''),c=String(e?.code??'');
 // Sin la 316 instalada el cliente se aparta en silencio (503 con este código) y la campanita sigue como antes.
 if(missingFunction(e,'approvals_pulse_v1'))return new ApprovalsPulseError('UNAVAILABLE',503,'El aviso de cambios todavía no está instalado en este municipio (migración 316).');
 if(/SESSION_INVALID/.test(m+' '+c))return new ApprovalsPulseError('SESSION_INVALID',401,'La sesión venció. Volvé a ingresar.');
 if(/APPROVALS_PULSE_FORBIDDEN|ACTION_TENANT_AUTHORITY_REQUIRED|TENANT_IAM_SOD_CONFLICT/.test(m))return new ApprovalsPulseError('FORBIDDEN',403,'Tu cuenta no consulta circuitos de aprobación.');
 if(/_BUSY\b/.test(m+' '+c))return new ApprovalsPulseError('BUSY',503,'La base está ocupada. Se vuelve a consultar sola.');
 return new ApprovalsPulseError('FAILED',503,'No se pudo consultar si hubo cambios. Se vuelve a consultar sola.');
}
export async function approvalsPulseOperation(sql,principal,session){
 try{
  const ctx=JSON.stringify(employeeContext(principal,session));
  const rows=await sql.query('SELECT public.approvals_pulse_v1($1::jsonb) AS result',[ctx]);
  const result=(Array.isArray(rows)?rows:rows?.rows)?.[0]?.result;
  if(result?.version!=='approvals-pulse.v1'||!APPROVALS_PULSE_TOKEN.test(String(result?.token)))throw new ApprovalsPulseError('FAILED',503,'Respuesta del aviso de cambios inválida.');
  return {token:result.token};
 }catch(e){throw approvalsPulseError(e);}
}

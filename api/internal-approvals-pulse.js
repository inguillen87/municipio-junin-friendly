import {requireCompatibleInternalAccess} from '../lib/internal-access-gateway.js';
import {actionMutationSession,getActionCenterSql} from './internal-actions.js';
import {principalHasCapabilities} from '../lib/internal-resource-access.js';
import {schoolCertificateHttp} from './internal-family-certificates.js';
import {schoolCertificateSafeError} from '../lib/internal-family-certificates.js';
import {employeeContext} from '../lib/internal-native-employees.js';
import {ApprovalsPulseError,approvalsPulseError,approvalsPulseOperation} from '../lib/internal-approvals-pulse.js';
export const config={api:{bodyParser:false}};
// Pulso de «Para aprobar» (migración 316). GET sin parámetros → {ok:true,data:{token}}; con If-None-Match igual → 304 sin cuerpo.
// Toda lectura de circuitos valida la sesión con actions.read: el pulso pide lo mismo y la función filtra por permiso de cada circuito.
export const APPROVALS_PULSE_READ=Object.freeze(['actions.read']);
const fail=(code,status,message)=>{throw new ApprovalsPulseError(code,status,message);};
export const approvalsPulseEtag=token=>'"ap1-'+token+'"';
const matches=(header,etag)=>String(header||'').split(',').map(v=>v.trim().replace(/^W\//,'')).some(v=>v===etag||v==='*');
export function createApprovalsPulseHandler(deps={}){
 const env=deps.env??process.env,authorize=deps.requireAccess??requireCompatibleInternalAccess,getSql=deps.getSql??getActionCenterSql,sessionFor=deps.sessionFor??actionMutationSession,operate=deps.operate??approvalsPulseOperation;
 return async(req,res)=>{schoolCertificateHttp.headers(res);try{
  const method=req.method||'GET',q=req.query??{};
  if(method!=='GET'){res.setHeader('Allow','GET');fail('METHOD_INVALID',405,'Método no admitido.');}
  if(!q||typeof q!=='object'||Array.isArray(q)||Object.keys(q).length)fail('QUERY_INVALID',400,'La consulta no admite parámetros.');
  if(req.url&&new URL(req.url,'http://local.invalid').searchParams.size)fail('QUERY_INVALID',400,'La consulta no admite parámetros.');
  const access=await authorize(req,res,{env,requiredCapabilities:[...APPROVALS_PULSE_READ],capabilityMode:'all',requireDataPlaneReady:true,requireCertifiedDataBinding:true,allowLegacy:false});if(!access)return;
  if(access.mode!=='managed'||access.principal?.tenant?.source!=='membership'||!principalHasCapabilities(access.principal,[...APPROVALS_PULSE_READ]))fail('FORBIDDEN',403,'Tu cuenta no consulta circuitos de aprobación.');
  const session=sessionFor(access,env);employeeContext(access.principal,session);
  const data=await operate(await getSql(env),access.principal,session);
  const etag=approvalsPulseEtag(data.token);
  res.setHeader('ETag',etag);res.setHeader('Cache-Control','private, no-store, max-age=0');
  if(matches(schoolCertificateHttp.header(req,'if-none-match'),etag)){res.status(304);return typeof res.end==='function'?res.end():res.send?.('');}
  return res.status(200).json({ok:true,data:{token:data.token}});
 }catch(e){const safe=String(e?.code??'').startsWith('SCHOOL_CERTIFICATE_')?schoolCertificateSafeError(e):approvalsPulseError(e);if(safe.status===503)res.setHeader('Retry-After','60');return res.status(safe.status).json({ok:false,code:safe.code,error:safe.message});}};
}
export default createApprovalsPulseHandler();

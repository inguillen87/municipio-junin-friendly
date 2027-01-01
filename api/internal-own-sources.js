import {requireCompatibleInternalAccess} from '../lib/internal-access-gateway.js';
import {actionMutationSession,getActionCenterSql} from './internal-actions.js';
import {principalHasCapabilities} from '../lib/internal-resource-access.js';
import {schoolCertificateHttp} from './internal-family-certificates.js';
import {schoolCertificateSafeError} from '../lib/internal-family-certificates.js';
import {readRawPrivateJson} from '../lib/private-json-body.js';
import {employeeContext} from '../lib/internal-native-employees.js';
import {OWN_SOURCE_SCREENS,OWN_SOURCE_DECLARE,ownSourceQuery,ownSourceDeclare} from '../assets/own-sources-model.js';
import {OwnSourceError,ownSourceError,ownSourceOperation} from '../lib/internal-own-sources.js';
export const config={api:{bodyParser:false}};
// Fuentes propias con corte explícito (migración 315). No lee vistas grh_effective_* ni exige un lote GRH efectivo.
// GET ?resource=structure&from&to&year | absence&from&to | leave&year | roster | cutover&screen
// POST {cutoverOn:'aaaa-mm-01',reason,requestKey}: declara el corte (cerrar liquidaciones propias).
const fail=(code,status,message)=>{throw new OwnSourceError(code,status,message);};
export function createOwnSourcesHandler(deps={}){
 const env=deps.env??process.env,authorize=deps.requireAccess??requireCompatibleInternalAccess,getSql=deps.getSql??getActionCenterSql,sessionFor=deps.sessionFor??actionMutationSession,operate=deps.operate??ownSourceOperation;
 return async(req,res)=>{schoolCertificateHttp.headers(res);try{
  const method=req.method||'GET',q=req.query??{};let operation,input,required;
  if(!['GET','POST'].includes(method)){res.setHeader('Allow','GET, POST');fail('METHOD_INVALID',405,'Método no admitido.');}
  if(req.url){const entries=[...new URL(req.url,'http://local.invalid').searchParams];if(entries.length!==Object.keys(q).length||entries.some(([k,v])=>q[k]!==v)||new Set(entries.map(([k])=>k)).size!==entries.length)fail('QUERY_INVALID',400,'Consulta ambigua.');}
  if(method==='POST'){if(Object.keys(q).length)fail('QUERY_INVALID',400,'La operación no admite parámetros.');schoolCertificateHttp.assertOrigin(req,env);if(schoolCertificateHttp.header(req,'content-type').split(';')[0].trim().toLowerCase()!=='application/json')fail('CONTENT_TYPE',415,'Se requiere un formulario JSON.');schoolCertificateHttp.checkLength(req,4096);required=OWN_SOURCE_DECLARE;}
  else{[operation,input]=ownSourceQuery(q);required=OWN_SOURCE_SCREENS[operation==='cutover'?input.screen:operation];}
  const access=await authorize(req,res,{env,requiredCapabilities:required,capabilityMode:'all',requireDataPlaneReady:true,requireCertifiedDataBinding:true,allowLegacy:false});if(!access)return;
  if(access.mode!=='managed'||access.principal?.tenant?.source!=='membership'||!principalHasCapabilities(access.principal,required))fail('FORBIDDEN',403,'Tu cuenta no permite esta consulta o declarar el corte.');
  const session=sessionFor(access,env);employeeContext(access.principal,session);
  if(method==='POST'){
   const raw=await readRawPrivateJson(req,{maxBytes:4096,maxDepth:2,timeoutMs:10000,declaredLength:schoolCertificateHttp.header(req,'content-length'),fail:kind=>{if(kind==='large')fail('LIMIT',413,'El envío supera su tamaño permitido.');if(kind==='unavailable')fail('UNAVAILABLE',503,'No se pudo leer el envío. Reintentá.');fail('INPUT_INVALID',400,'El formulario contiene datos ambiguos o inválidos.');}});
   operation='declare';input=ownSourceDeclare(raw);
  }
  const data=await operate(await getSql(env),access.principal,session,operation,input);
  if(data?.replayed)res.setHeader('Idempotency-Replayed','true');
  res.setHeader('Cache-Control','no-store');
  return res.status(method==='POST'&&!data?.replayed?201:200).json({ok:true,data});
 }catch(e){const safe=String(e?.code??'').startsWith('SCHOOL_CERTIFICATE_')?schoolCertificateSafeError(e):ownSourceError(e);return res.status(safe.status).json({ok:false,code:safe.code,error:safe.message});}};
}
export default createOwnSourcesHandler();

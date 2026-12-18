import {requireCompatibleInternalAccess} from '../lib/internal-access-gateway.js';
import {actionMutationSession,getActionCenterSql} from './internal-actions.js';
import {principalHasCapabilities} from '../lib/internal-resource-access.js';
import {schoolCertificateHttp} from './internal-family-certificates.js';
import {schoolCertificateSafeError} from '../lib/internal-family-certificates.js';
import {readRawPrivateJson} from '../lib/private-json-body.js';
import {employeeContext} from '../lib/internal-native-employees.js';
import {GRH_ARCHIVE_READ,GRH_ARCHIVE_IMPORT,GRH_ARCHIVE_REVIEW,GRH_ARCHIVE_REQUEST_MAX_BYTES,isDay,isPeriod} from '../assets/grh-archive-model.js';
import {grhArchiveFail,grhArchiveError,grhArchiveOperation} from '../lib/internal-grh-archive.js';
export const config={api:{bodyParser:false}};
// «Archivo histórico de GRH» (migración 314).
// GET ?resource=status | search&(legajo|period)[&type][&page][&import] | receipt&legajo&year&month&type&paid[&import]
// POST {operation:'start',payload} | {operation:'part',payload:{importId,seq,data}} | {operation:'decide',payload:{importId,command,sourceSha256}}
const SEARCH=new Set(['resource','legajo','period','type','page','import']),RECEIPT=new Set(['resource','legajo','year','month','type','paid','import']);
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===[...keys].sort().join('|');
const int=(v,max)=>typeof v==='string'&&/^\d{1,9}$/.test(v)&&Number(v)<=max?Number(v):null;
export function grhArchiveQuery(q){
 const keys=Object.keys(q);const bad=()=>grhArchiveFail('QUERY_INVALID',400,'Consulta inválida.');
 if(q.import!==undefined&&!/^[a-f0-9-]{36}$/.test(q.import))bad();const importId=q.import??null;
 if(q.resource==='status'&&keys.length===1)return ['status',{}];
 if(q.resource==='search'&&keys.every(k=>SEARCH.has(k))){
  const legajo=q.legajo===undefined?null:int(q.legajo,999999999),period=q.period===undefined?null:q.period,type=q.type===undefined?null:q.type,page=q.page===undefined?0:int(q.page,10000);
  if(q.legajo!==undefined&&legajo===null||period!==null&&!isPeriod(period)||type!==null&&!/^[A-Z]$/.test(type)||page===null||legajo===null&&period===null)bad();
  return ['search',{importId,legajo,period,type,page}];
 }
 if(q.resource==='receipt'&&keys.every(k=>RECEIPT.has(k))&&['legajo','year','month','type','paid'].every(k=>q[k]!==undefined)){
  const legajo=int(q.legajo,999999999),month=int(q.month,12);
  if(legajo===null||!/^\d{1,4}$/.test(q.year)||!month||!/^[A-Z]$/.test(q.type)||!isDay(q.paid))bad();
  return ['receipt',{importId,legajo,year:q.year,month,type:q.type,paidOn:q.paid}];
 }
 bad();
}
export function grhArchiveCommand(raw){
 const bad=m=>grhArchiveFail('INPUT_INVALID',400,m||'Operación o formulario no admitidos.');
 if(!exact(raw,['operation','payload']))bad();const p=raw.payload;
 if(raw.operation==='start'){if(!exact(p,['version','source','manifest','concepts','runs']))bad();return ['start',{body:p},GRH_ARCHIVE_IMPORT];}
 if(raw.operation==='part'){if(!exact(p,['importId','seq','data'])||typeof p.importId!=='string'||!Number.isSafeInteger(p.seq)||p.seq<0||p.seq>4999||typeof p.data!=='string'||p.data.length>GRH_ARCHIVE_REQUEST_MAX_BYTES)bad();return ['part',{importId:p.importId,seq:p.seq,data:p.data},GRH_ARCHIVE_IMPORT];}
 if(raw.operation==='decide'){if(!exact(p,['importId','command','sourceSha256'])||!['approve','reject'].includes(p.command)||!/^[a-f0-9]{64}$/.test(String(p.sourceSha256)))bad();return ['decide',{importId:p.importId,command:p.command,sourceSha256:p.sourceSha256},GRH_ARCHIVE_REVIEW];}
 bad();
}
export function createGrhArchiveHandler(deps={}){
 const env=deps.env??process.env,authorize=deps.requireAccess??requireCompatibleInternalAccess,getSql=deps.getSql??getActionCenterSql,sessionFor=deps.sessionFor??actionMutationSession,operate=deps.operate??grhArchiveOperation;
 return async(req,res)=>{schoolCertificateHttp.headers(res);try{
  const method=req.method||'GET',q=req.query??{};let operation,input,required=GRH_ARCHIVE_READ;
  if(!['GET','POST'].includes(method)){res.setHeader('Allow','GET, POST');grhArchiveFail('METHOD_INVALID',405,'Método no admitido.');}
  if(!q||typeof q!=='object'||Array.isArray(q)||Object.values(q).some(v=>typeof v!=='string'))grhArchiveFail('QUERY_INVALID',400,'Consulta inválida.');
  if(req.url){const entries=[...new URL(req.url,'http://local.invalid').searchParams];if(entries.length!==Object.keys(q).length||entries.some(([k,v])=>q[k]!==v)||new Set(entries.map(([k])=>k)).size!==entries.length)grhArchiveFail('QUERY_INVALID',400,'Consulta ambigua.');}
  if(method==='POST'){if(Object.keys(q).length)grhArchiveFail('QUERY_INVALID',400,'La operación no admite parámetros.');schoolCertificateHttp.assertOrigin(req,env);if(schoolCertificateHttp.header(req,'content-type').split(';')[0].trim().toLowerCase()!=='application/json')grhArchiveFail('CONTENT_TYPE',415,'Se requiere un formulario JSON.');schoolCertificateHttp.checkLength(req,GRH_ARCHIVE_REQUEST_MAX_BYTES+8192);}
  else [operation,input]=grhArchiveQuery(q);
  const access=await authorize(req,res,{env,requiredCapabilities:GRH_ARCHIVE_READ,capabilityMode:'all',requireDataPlaneReady:true,requireCertifiedDataBinding:true,allowLegacy:false});if(!access)return;
  if(access.mode!=='managed'||access.principal?.tenant?.source!=='membership'||!principalHasCapabilities(access.principal,GRH_ARCHIVE_READ))grhArchiveFail('FORBIDDEN',403,'La membresía no permite consultar el archivo histórico de GRH.');
  const session=sessionFor(access,env);employeeContext(access.principal,session);
  if(method==='POST'){
   const raw=await readRawPrivateJson(req,{maxBytes:GRH_ARCHIVE_REQUEST_MAX_BYTES+8192,maxDepth:8,timeoutMs:20000,declaredLength:schoolCertificateHttp.header(req,'content-length'),fail:kind=>{if(kind==='large')grhArchiveFail('LIMIT',413,'El envío supera su tamaño permitido.');if(kind==='unavailable')grhArchiveFail('UNAVAILABLE',503,'No se pudo leer el envío. Reintentá la misma parte.');grhArchiveFail('INPUT_INVALID',400,'El formulario contiene datos ambiguos o inválidos.');}});
   [operation,input,required]=grhArchiveCommand(raw);
   if(!principalHasCapabilities(access.principal,required))grhArchiveFail('FORBIDDEN',403,operation==='decide'?'Aprobar o rechazar el archivo histórico requiere el permiso de aprobar recibos.':'Importar el archivo histórico requiere el permiso de preparar recibos.');
  }
  const data=await operate(await getSql(env),access.principal,session,operation,input);if(data?.replayed)res.setHeader('Idempotency-Replayed','true');
  return res.status(method==='POST'&&!data?.replayed&&!data?.resumed?201:200).json({ok:true,data});
 }catch(e){const safe=String(e?.code??'').startsWith('SCHOOL_CERTIFICATE_')?schoolCertificateSafeError(e):grhArchiveError(e);return res.status(safe.status).json({ok:false,code:safe.code,error:safe.message});}};
}
export default createGrhArchiveHandler();

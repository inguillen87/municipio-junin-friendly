import {requireCompatibleInternalAccess} from '../lib/internal-access-gateway.js';
import {actionMutationSession,getActionCenterSql} from './internal-actions.js';
import {principalHasCapabilities} from '../lib/internal-resource-access.js';
import {schoolCertificateHttp} from './internal-family-certificates.js';
import {schoolCertificateSafeError} from '../lib/internal-family-certificates.js';
import {readRawPrivateJson} from '../lib/private-json-body.js';
import {employeeContext} from '../lib/internal-native-employees.js';
import {salaryExact} from '../assets/native-salary-catalog-model.js';
import {OWN_RUN_MAX_BODY} from '../assets/own-payroll-run-model.js';
import {ownCloseCommand} from '../assets/own-payroll-close-model.js';
import {OWN_CLOSE_NOMINAL,OWN_CLOSE_WRITE,closeFail,closeError,ownCloseOperation} from '../lib/internal-own-payroll-close.js';
import {OWN_RUN_FULL_JSON} from '../assets/own-payroll-response.js';
import {supportsOwnPayrollStream,sendOwnPayrollStream} from '../lib/own-payroll-response.js';
import {ownReportCensusQuery} from '../assets/own-payroll-report-census-model.js';
import {OWN_F931_HISTORY_ADMISSION,ownF931HistoryAdmission} from '../assets/own-f931-history-admission.js';
import {actionRuntimeDestinationFromTarget} from '../lib/action-runtime-identity.js';
import {ownPeriodReadScopeKey,recoverOwnPeriodRead} from '../lib/own-period-read-recovery.js';
export const config={api:{bodyParser:false}};
export function createOwnCloseHandler(deps={}){
 const env=deps.env??process.env,authorize=deps.requireAccess??requireCompatibleInternalAccess,getSql=deps.getSql??getActionCenterSql,sessionFor=deps.sessionFor??actionMutationSession;
 // La lectura histórica (censo y FULL) existe sólo en una versión con admisión durable activa.
 const historyAdmission=ownF931HistoryAdmission(deps.historyAdmission??OWN_F931_HISTORY_ADMISSION);
 const historyActive=historyAdmission.activated===true,historyDestination=historyActive?actionRuntimeDestinationFromTarget(historyAdmission.target):null;
 return async(req,res)=>{schoolCertificateHttp.headers(res);try{
  const method=req.method||'GET',q=req.query??{};let operation,input;
  if(!['GET','POST'].includes(method)){res.setHeader('Allow','GET, POST');closeFail('METHOD_INVALID',405,'Método no admitido.');}
  if(!q||typeof q!=='object'||Array.isArray(q)||Object.values(q).some(v=>typeof v!=='string'))closeFail('QUERY_INVALID',400,'Consulta inválida.');
  if(req.url){const entries=[...new URL(req.url,'http://local.invalid').searchParams];if(entries.length!==Object.keys(q).length||entries.some(([k,v])=>q[k]!==v)||new Set(entries.map(([k])=>k)).size!==entries.length)closeFail('QUERY_INVALID',400,'Consulta ambigua.');}
  const fullJson=schoolCertificateHttp.header(req,'accept').trim().toLowerCase()===OWN_RUN_FULL_JSON;
  if(fullJson&&!historyActive)closeFail('UNAVAILABLE',503,'La lectura completa del histórico no está habilitada en esta versión.');
  if(fullJson&&!supportsOwnPayrollStream(res))closeFail('UNAVAILABLE',503,'No está disponible la lectura completa. Consultá el mismo intento.');
  if(method==='POST'){
   if(Object.keys(q).length&&!['runId','groupId'].includes(Object.keys(q).join('|')))closeFail('QUERY_INVALID',400,'El cierre sólo admite la corrida o la tanda como parámetro.');schoolCertificateHttp.assertOrigin(req,env);
   if(schoolCertificateHttp.header(req,'content-type').split(';')[0].trim().toLowerCase()!=='application/json')closeFail('CONTENT_TYPE',415,'Se requiere un formulario JSON.');schoolCertificateHttp.checkLength(req,OWN_RUN_MAX_BODY);operation='command';
  }else if(q.resource==='detail'&&['liquidationType|period|resource','liquidationType|period|resource|runId','groupId|liquidationType|period|resource'].includes(Object.keys(q).sort().join('|'))){operation='detail';input={period:q.period,liquidationType:q.liquidationType,...(q.runId?{runId:q.runId}:{}),...(q.groupId?{groupId:q.groupId}:{})};}
  else if(historyActive&&q.resource==='report-census'&&Object.keys(q).sort().join('|')==='liquidationType|period|resource'){operation='report-census';try{input=ownReportCensusQuery({period:q.period,liquidationType:q.liquidationType});}catch{closeFail('INPUT_INVALID',422,'Elegí el período y tipo del histórico cerrado.');}}
  else if(q.resource==='group'&&Object.keys(q).sort().join('|')==='id|resource'){operation='group';input={id:q.id};}
  else if(q.resource==='attempt'&&Object.keys(q).sort().join('|')==='key|resource'){operation='attempt';input={key:q.key};}
  else closeFail('QUERY_INVALID',400,'Consulta inválida.');
  const required=method==='POST'?OWN_CLOSE_WRITE:OWN_CLOSE_NOMINAL;
  const accessOptions={env,requiredCapabilities:required,capabilityMode:'all',requireDataPlaneReady:true,requireCertifiedDataBinding:true,allowLegacy:false};
  const assertAccess=a=>{if(a.mode!=='managed'||a.principal?.tenant?.source!=='membership'||!principalHasCapabilities(a.principal,required))closeFail('FORBIDDEN',403,'La membresía no permite esta operación.');};
  let access=await authorize(req,res,accessOptions);if(!access)return;assertAccess(access);
  let session=sessionFor(access,env);employeeContext(access.principal,session);
  if(method==='POST'){
   const body=await readRawPrivateJson(req,{maxBytes:OWN_RUN_MAX_BODY,timeoutMs:10000,declaredLength:schoolCertificateHttp.header(req,'content-length'),fail:kind=>closeFail(kind==='large'?'LIMIT':kind==='unavailable'?'UNAVAILABLE':'INPUT_INVALID',kind==='large'?413:kind==='unavailable'?503:400,'No se verificó el envío completo. Consultá el mismo intento.')});
   if(!salaryExact(body,['operation','payload'])||body.operation!=='command')closeFail('INPUT_INVALID',400,'Formulario no admitido.');let payload;try{payload=ownCloseCommand(body.payload);}catch{closeFail('INPUT_INVALID',422,'Revisá cierre, alcance y motivo.');}input={body:payload,key:schoolCertificateHttp.header(req,'idempotency-key'),...(q.runId?{runId:q.runId}:{}),...(q.groupId?{groupId:q.groupId}:{})};
   if(q.groupId&&(payload.command!=='reopen'||payload.groupId!==q.groupId))closeFail('INPUT_INVALID',422,'Por tanda sólo se reabre esa misma tanda.');
  }
  const expectedDestination=historyActive&&(fullJson||operation==='report-census')?historyDestination:null;let sql;
  try{sql=await getSql(env,{expectedDestination});}catch(e){if(method==='GET'&&expectedDestination!==null&&e?.code==='ACTION_DATABASE_DESTINATION_REQUIRED')closeFail('UNAVAILABLE',503,'No se pudo verificar el destino de lectura del histórico cerrado. Avisá a administración del sistema antes de volver a consultar.');throw e;}
  const read=()=>ownCloseOperation(sql,access.principal,session,operation,input,{fullJson}),scope=method==='GET'?ownPeriodReadScopeKey(access.principal,session):null;
  const data=method==='GET'?await recoverOwnPeriodRead({method,operation,busyCode:'OWN_CLOSE_BUSY',read,reauthorize:async()=>{
   const next=await authorize(req,res,accessOptions);if(!next)return false;assertAccess(next);const nextSession=sessionFor(next,env);
   if(ownPeriodReadScopeKey(next.principal,nextSession)!==scope)closeFail('SCOPE_CHANGED',409,'Cambió la cuenta, la sesión o el ámbito municipal. Volvé a abrir la consulta.');
   access=next;session=nextSession;return true;
  }}):await read();
  if(data===null)return;if(data.replayed)res.setHeader('Idempotency-Replayed','true');const status=method==='POST'&&!data.replayed?201:200;if(fullJson)return await sendOwnPayrollStream(res,status,data);return res.status(status).json({ok:true,data});
 }catch(e){if(res.headersSent){res.destroy();return;}const safe=String(e?.code??'').startsWith('SCHOOL_CERTIFICATE_')?schoolCertificateSafeError(e):closeError(e);return res.status(safe.status).json({ok:false,code:safe.code,error:safe.message});}};
}
export default createOwnCloseHandler();

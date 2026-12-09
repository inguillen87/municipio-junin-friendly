import {requireCompatibleInternalAccess} from '../lib/internal-access-gateway.js';
import {actionMutationSession,getActionCenterSql} from './internal-actions.js';
import {principalHasCapabilities} from '../lib/internal-resource-access.js';
import {schoolCertificateHttp} from './internal-family-certificates.js';
import {schoolCertificateSafeError} from '../lib/internal-family-certificates.js';
import {readRawPrivateJson} from '../lib/private-json-body.js';
import {employeeContext} from '../lib/internal-native-employees.js';
import {salaryExact} from '../assets/native-salary-catalog-model.js';
import {OWN_RUN_MAX_BODY} from '../assets/own-payroll-run-model.js';
import {ownLiquidationCommand} from '../assets/own-payroll-liquidation-model.js';
import {OWN_LIQ_READ,OWN_LIQ_NOMINAL,OWN_LIQ_REVIEW,OWN_LIQ_CANCEL,liquidationFail,liquidationError,ownLiquidationOperation} from '../lib/internal-own-payroll-liquidation.js';
import {OWN_RUN_FULL_JSON} from '../assets/own-payroll-response.js';
import {supportsOwnPayrollStream,sendOwnPayrollStream} from '../lib/own-payroll-response.js';
import {OWN_F931_HISTORY_ADMISSION,ownF931HistoryAdmission} from '../assets/own-f931-history-admission.js';
import {actionRuntimeDestinationFromTarget} from '../lib/action-runtime-identity.js';
import {ownPeriodReadScopeKey,recoverOwnPeriodRead} from '../lib/own-period-read-recovery.js';
const PERIOD_AGREEMENTS_SQL=`WITH ctx AS (SELECT $1::jsonb AS c),
 approved AS (SELECT DISTINCT e.contract_id FROM public.own_period_classification_event e, ctx
  WHERE e.tenant_id=(ctx.c->>'tenantId')::uuid AND e.source_binding_id=(ctx.c->>'sourceBindingId')::uuid AND e.period_month=($2||'-01')::date AND e.command='approve'),
 resolved AS (SELECT a.contract_id, public.own_period_classification_current_v1(ctx.c,a.contract_id,$2)#>>'{definition,agreementCode}' AS code FROM approved a, ctx),
 names AS (SELECT DISTINCT ON (c.agreement_code) c.agreement_code AS code, c.source_payload#>>'{employment,agreementName}' AS name FROM public.employment_contract c, ctx
  WHERE c.tenant_id=(ctx.c->>'tenantId')::uuid AND c.source_system='MUNICONTROL' AND coalesce(c.source_payload#>>'{employment,agreementName}','')<>''
  GROUP BY c.agreement_code, c.source_payload#>>'{employment,agreementName}' ORDER BY c.agreement_code, count(*) DESC)
SELECT coalesce(jsonb_agg(jsonb_build_object('contractId',r.contract_id,'agreementCode',r.code,'agreement',n.name) ORDER BY r.contract_id),'[]'::jsonb) AS rows
FROM resolved r LEFT JOIN names n ON n.code=r.code WHERE r.code IS NOT NULL`;
export async function ownPeriodAgreements(sql,context,period){
 const out=await sql.query(PERIOD_AGREEMENTS_SQL,[JSON.stringify(context),period]),rows=(Array.isArray(out)?out:out?.rows)?.[0]?.rows;
 if(!Array.isArray(rows)||rows.length>5000)liquidationFail('CONTRACT_INVALID',502,'No se pudo leer la clasificación del mes.');
 return {period,rows:rows.filter(r=>typeof r?.contractId==='string'&&typeof r.agreementCode==='string').map(r=>({contractId:r.contractId,agreementCode:r.agreementCode,agreement:typeof r.agreement==='string'?r.agreement:null}))};
}
export const config={api:{bodyParser:false}};
export function createOwnLiquidationHandler(deps={}){
 const env=deps.env??process.env,authorize=deps.requireAccess??requireCompatibleInternalAccess,getSql=deps.getSql??getActionCenterSql,sessionFor=deps.sessionFor??actionMutationSession;
 const historyAdmission=ownF931HistoryAdmission(deps.historyAdmission??OWN_F931_HISTORY_ADMISSION);
 const historyActive=historyAdmission.activated===true,historyDestination=historyActive?actionRuntimeDestinationFromTarget(historyAdmission.target):null;
 return async(req,res)=>{schoolCertificateHttp.headers(res);
  try{
   const method=req.method||'GET',q=req.query??{};let operation,input,access,totalsOnly=false;
   if(!['GET','POST'].includes(method)){res.setHeader('Allow','GET, POST');liquidationFail('METHOD_INVALID',405,'Método no admitido.');}
   if(!q||typeof q!=='object'||Array.isArray(q)||Object.values(q).some(v=>typeof v!=='string'))liquidationFail('QUERY_INVALID',400,'Consulta inválida.');
   if(req.url){const entries=[...new URL(req.url,'http://local.invalid').searchParams];if(entries.length!==Object.keys(q).length||entries.some(([k,v])=>q[k]!==v)||new Set(entries.map(([k])=>k)).size!==entries.length)liquidationFail('QUERY_INVALID',400,'Consulta ambigua.');}
   const fullJson=schoolCertificateHttp.header(req,'accept').trim().toLowerCase()===OWN_RUN_FULL_JSON;
   if(fullJson&&!historyActive)liquidationFail('UNAVAILABLE',503,'La lectura completa del histórico no está habilitada en esta versión.');
   if(fullJson&&!supportsOwnPayrollStream(res))liquidationFail('UNAVAILABLE',503,'No está disponible la lectura completa. Consultá el mismo intento.');
   if(method==='POST'){
    if(Object.keys(q).length)liquidationFail('QUERY_INVALID',400,'La decisión no admite parámetros.');schoolCertificateHttp.assertOrigin(req,env);
    if(schoolCertificateHttp.header(req,'content-type').split(';')[0].trim().toLowerCase()!=='application/json')liquidationFail('CONTENT_TYPE',415,'Se requiere un formulario JSON.');schoolCertificateHttp.checkLength(req,OWN_RUN_MAX_BODY);operation='command';
   }else if(q.resource==='bootstrap'&&Object.keys(q).join('|')==='resource'){operation='bootstrap';input={};}
   else if(q.resource==='detail'&&Object.keys(q).sort().join('|')==='id|resource'){operation='detail';input={id:q.id};}
   // Sólo los totales por persona de una corrida (bruto, descuentos, neto): para confirmar lo que calculó otra persona sin
   // bajar el resultado completo (decenas de MB por convenio). El servidor lee y verifica el detalle entero y responde poco.
   else if(q.resource==='totals'&&Object.keys(q).sort().join('|')==='id|resource'){operation='detail';input={id:q.id};totalsOnly=true;}
   // Convenio del mes de cada contrato con clasificación aprobada para ese período (la que usa el cálculo), para que la
   // tarjeta agrupe por el convenio real del mes y no por el del padrón.
   else if(q.resource==='classifications'&&Object.keys(q).sort().join('|')==='period|resource'){if(!/^(19|20)[0-9]{2}-(0[1-9]|1[0-2])$/.test(q.period))liquidationFail('QUERY_INVALID',400,'Período inválido.');operation='classifications';input={period:q.period};}
   else if(q.resource==='states'&&Object.keys(q).sort().join('|')==='id|resource'){operation='states';input={id:q.id};}
   else if(q.resource==='attempt'&&Object.keys(q).sort().join('|')==='key|resource'){operation='attempt';input={key:q.key};}
   else liquidationFail('QUERY_INVALID',400,'Consulta inválida.');
   const required=operation==='bootstrap'||operation==='classifications'?OWN_LIQ_READ:OWN_LIQ_NOMINAL;
   const accessOptions={env,requiredCapabilities:required,capabilityMode:'all',requireDataPlaneReady:true,requireCertifiedDataBinding:true,allowLegacy:false};
   const assertAccess=a=>{if(a.mode!=='managed'||a.principal?.tenant?.source!=='membership'||!principalHasCapabilities(a.principal,required))liquidationFail('FORBIDDEN',403,'La membresía no permite consultar estas liquidaciones.');};
   access=await authorize(req,res,accessOptions);if(!access)return;assertAccess(access);
   let session=sessionFor(access,env);employeeContext(access.principal,session);
   if(method==='POST'){
    // Checking both possible authorities before reading private body preserves
    // the independent reviewer path without requiring prepare permission.
    if(![OWN_LIQ_REVIEW,OWN_LIQ_CANCEL].some(caps=>principalHasCapabilities(access.principal,caps)))liquidationFail('FORBIDDEN',403,'No tenés autoridad para decidir sobre este resultado.');
    const body=await readRawPrivateJson(req,{maxBytes:OWN_RUN_MAX_BODY,timeoutMs:10000,declaredLength:schoolCertificateHttp.header(req,'content-length'),fail:kind=>liquidationFail(kind==='large'?'LIMIT':kind==='unavailable'?'UNAVAILABLE':'INPUT_INVALID',kind==='large'?413:kind==='unavailable'?503:400,'No se pudo verificar el envío completo. Consultá el mismo intento.')});
    if(!salaryExact(body,['operation','payload'])||body.operation!=='command')liquidationFail('INPUT_INVALID',400,'Operación o formulario no admitidos.');
    let payload;try{payload=ownLiquidationCommand(body.payload);}catch{liquidationFail('INPUT_INVALID',422,'Revisá decisión, alcance y motivo.');}const caps=payload.command==='cancel'?OWN_LIQ_CANCEL:OWN_LIQ_REVIEW;if(!principalHasCapabilities(access.principal,caps))liquidationFail('FORBIDDEN',403,'Tu cuenta no permite esta decisión.');input={body:payload,key:schoolCertificateHttp.header(req,'idempotency-key')};
   }
   if(operation==='classifications'){const db=await getSql(env,{expectedDestination:null});const result=await ownPeriodAgreements(db,employeeContext(access.principal,session),input.period);return res.status(200).json({ok:true,data:result});}
   const wide=fullJson||totalsOnly&&historyActive,expectedDestination=historyActive&&wide?historyDestination:null;let sql;
   try{sql=await getSql(env,{expectedDestination});}catch(e){if(method==='GET'&&expectedDestination!==null&&e?.code==='ACTION_DATABASE_DESTINATION_REQUIRED')liquidationFail('UNAVAILABLE',503,'No se pudo verificar el destino de lectura del histórico cerrado. Avisá a administración del sistema antes de volver a consultar.');throw e;}
   const read=()=>ownLiquidationOperation(sql,access.principal,session,operation,input,{fullJson:wide}),scope=method==='GET'?ownPeriodReadScopeKey(access.principal,session):null;
   const data=method==='GET'?await recoverOwnPeriodRead({method,operation,busyCode:'OWN_LIQ_BUSY',read,reauthorize:async()=>{
    const next=await authorize(req,res,accessOptions);if(!next)return false;assertAccess(next);const nextSession=sessionFor(next,env);
    if(ownPeriodReadScopeKey(next.principal,nextSession)!==scope)liquidationFail('SCOPE_CHANGED',409,'Cambió la cuenta, la sesión o el ámbito municipal. Volvé a abrir la consulta.');
    access=next;session=nextSession;return true;
   }}):await read();
   if(data===null)return;
   if(totalsOnly){const saved=data.capture?.saved;if(!Array.isArray(saved?.result?.employeeTotals))liquidationFail('CONTRACT_INVALID',502,'No se pudieron leer los totales de la corrida.');return res.status(200).json({ok:true,data:{id:data.id,resultSha256:saved.resultSha256??null,employeeTotals:saved.result.employeeTotals}});}
   if(data.replayed)res.setHeader('Idempotency-Replayed','true');const status=method==='POST'&&!data.replayed?201:200;if(fullJson)return await sendOwnPayrollStream(res,status,data);return res.status(status).json({ok:true,data});
  }catch(e){if(res.headersSent){res.destroy();return;}const safe=String(e?.code??'').startsWith('SCHOOL_CERTIFICATE_')?schoolCertificateSafeError(e):liquidationError(e);return res.status(safe.status).json({ok:false,code:safe.code,error:safe.message});}
 };
}
export default createOwnLiquidationHandler();

import {employeeContext} from './internal-native-employees.js';
import {ownRunHash,verifyOwnRunReceipt,runError} from './internal-own-payroll-run.js';
import {salaryKey,salaryUuid} from '../assets/native-salary-catalog-model.js';
import {OWN_RUN_MAX_RESPONSE} from '../assets/own-payroll-run-model.js';
import {OWN_CLOSE_READ,OWN_CLOSE_NOMINAL,OWN_CLOSE_WRITE,ownCloseCommand,ownCloseDetail,ownCloseReceipt} from '../assets/own-payroll-close-model.js';
import {OWN_RUN_FULL_MAX_BYTES} from '../assets/own-payroll-response.js';
import {ownReportCensus,ownReportCensusQuery,ownReportCensusSource} from '../assets/own-payroll-report-census-model.js';
export {OWN_CLOSE_READ,OWN_CLOSE_NOMINAL,OWN_CLOSE_WRITE};
export class OwnCloseError extends Error{constructor(code,status,message){super(message);Object.assign(this,{code:'OWN_CLOSE_'+code,status});}}
export const closeFail=(code,status,message)=>{throw new OwnCloseError(code,status,message);};
const errors={FORBIDDEN:[403,'Tu cuenta no permite consultar o cerrar estas liquidaciones.'],NOT_FOUND:[404,'No se encontró el grupo o el intento en tu ámbito.'],STATE_CHANGED:[409,'Cambió el padrón o una decisión de este período y tipo. Actualizá y revisá el alcance.'],DECISION_INVALID:[409,'El alcance incluye legajos sin confirmar, cerrados o sin revisión independiente. No se omitió ninguno.'],REOPEN_REQUIRED:[409,'Este legajo tiene una liquidación cerrada. Reabrí su grupo antes de calcular o modificar la versión.'],SELECTION_INVALID:[422,'No se verificó el alcance completo. No se cerró ningún legajo.'],INPUT_INVALID:[422,'Revisá período, tipo, alcance y motivo de la decisión.'],IDEMPOTENCY_REUSE:[409,'La referencia pertenece a otro contenido. Consultá el mismo intento.'],CONTRACT_INVALID:[503,'No se verificó el resultado histórico contra todas sus fuentes guardadas.'],LIMIT:[422,'El conjunto completo supera la capacidad. No se omitieron ni dividieron filas.'],BUSY:[409,'Otra operación está en curso. Consultá o reintentá el mismo envío.']};
export function closeError(e){
 if(e instanceof OwnCloseError)return e;
 if(/\bPAYROLL_FIXED_DATES_INVALID\b/.test(String(e?.message??'')))return new OwnCloseError('SOURCE_DATES_INVALID',422,'Faltan fechas laborales verificadas en el padrón del período. Completá su revisión antes de cerrar; no se omitieron legajos.');
 if(/\bPAYROLL_FIXED_IDENTITY_CHANGED\b/.test(String(e?.message??'')))return new OwnCloseError('SOURCE_IDENTITY_CHANGED',409,'Cambió la identidad o su adopción aprobada. Actualizá y revisá el padrón completo antes de cerrar.');
 for(const[code,[status,message]]of Object.entries(errors))if(new RegExp('\\bOWN_CLOSE_'+code+'\\b').test(String(e?.message??'')))return new OwnCloseError(code,status,message);
 const prior=runError(e);if(prior.status!==503)return new OwnCloseError(prior.code.slice(8),prior.status,prior.message);
 return new OwnCloseError('UNAVAILABLE',503,'No se confirmó el cierre. Consultá el mismo intento antes de enviar otro.');
}
// Cada operación tiene su fachada común (4 MiB) y su fachada de capacidad ampliada (32 MiB), con la misma firma.
const CLOSE_SQL=Object.freeze({
 detail:['SELECT public.own_close_detail_v1($1::jsonb,$2::text,$3::text) AS result','SELECT public.own_close_detail_full_v1($1::jsonb,$2::text,$3::text) AS result'],
 group:['SELECT public.own_close_group_v1($1::jsonb,$2::uuid) AS result','SELECT public.own_close_group_full_v1($1::jsonb,$2::uuid) AS result'],
 attempt:['SELECT public.own_close_attempt_v1($1::jsonb,$2::uuid) AS result','SELECT public.own_close_attempt_full_v1($1::jsonb,$2::uuid) AS result'],
 command:['SELECT public.own_close_command_v1($1::jsonb,$2::jsonb,$3::uuid) AS result','SELECT public.own_close_command_full_v1($1::jsonb,$2::jsonb,$3::uuid) AS result'],
});
export async function ownCloseOperation(sql,principal,session,operation,input={},deps={}){
 try{
  const ctx=JSON.stringify(employeeContext(principal,session)),query=async(q,values)=>{const rows=await sql.query(q,values);return(Array.isArray(rows)?rows:rows?.rows)?.[0]?.result;};let value;
  // FULL elige la fachada de capacidad ampliada (32 MiB) de grupo, detalle, intento y comando, y su tope. Cada fachada conserva
  // la firma, el contexto, la clave y el contenido de su v1; el censo no tiene fachada FULL y sigue con el tope común.
  const fullJson=deps.fullJson===true,limit=fullJson&&['group','detail','attempt','command'].includes(operation)?OWN_RUN_FULL_MAX_BYTES:OWN_RUN_MAX_RESPONSE;
  const facade=name=>CLOSE_SQL[name][fullJson?1:0];
  if(operation==='report-census'){
   let requested;try{requested=ownReportCensusQuery(input);}catch{closeFail('INPUT_INVALID',...errors.INPUT_INVALID);}
   const result=await query('SELECT public.own_close_report_census_v1($1::jsonb,$2::text,$3::text) AS result',[ctx,requested.period,requested.liquidationType]);
   try{value=ownReportCensus(result);if(value.period!==requested.period||value.liquidationType!==requested.liquidationType||value.sourceVersion!==ownRunHash(ownReportCensusSource(value)))throw Error('census mismatch');}catch(e){console.error('own-close report-census rejected:',String(e?.code??''),String(e?.message??'').slice(0,300));closeFail('CONTRACT_INVALID',...errors.CONTRACT_INVALID);}
  }else if(operation==='detail'){
   // Con una corrida, el detalle reúne sólo a sus personas vigentes sin cerrar (264): un mes grande se cierra corrida por corrida.
   if(input.runId!==undefined&&!salaryUuid(input.runId)||input.groupId!==undefined&&!salaryUuid(input.groupId))closeFail('INPUT_INVALID',400,'Elegí una corrida o tanda válida.');
   // 330: el detalle de UNA tanda cerrada, para reabrirla sin leer el mes entero.
   value=ownCloseDetail(await query(input.groupId?'SELECT public.own_close_detail_group_v1($1::jsonb,$2::text,$3::text,$4::uuid,$5::boolean) AS result':input.runId?'SELECT public.own_close_detail_run_v1($1::jsonb,$2::text,$3::text,$4::uuid,$5::boolean) AS result':facade('detail'),input.groupId?[ctx,input.period,input.liquidationType,input.groupId,String(fullJson)]:input.runId?[ctx,input.period,input.liquidationType,input.runId,String(fullJson)]:[ctx,input.period,input.liquidationType]));
   if(value.period!==input.period||value.liquidationType!==input.liquidationType)closeFail('CONTRACT_INVALID',...errors.CONTRACT_INVALID);for(const c of value.captures)verifyOwnRunReceipt(c,{fullJson});
  }else{
   if(operation==='group'){if(!salaryUuid(input.id))closeFail('INPUT_INVALID',400,'Elegí un grupo cerrado.');value=await query(facade('group'),[ctx,input.id]);if(value.groupId!==input.id)closeFail('CONTRACT_INVALID',...errors.CONTRACT_INVALID);}
   else{if(!salaryKey(input.key))closeFail('INPUT_INVALID',428,'Se requiere una referencia de intento.');
    if(operation==='attempt')value=await query(facade('attempt'),[ctx,input.key]);
    else if(operation==='command'){let body;try{body=ownCloseCommand(input.body);}catch{closeFail('INPUT_INVALID',...errors.INPUT_INVALID);}
     if(input.runId!==undefined&&!salaryUuid(input.runId)||input.groupId!==undefined&&!salaryUuid(input.groupId))closeFail('INPUT_INVALID',400,'Elegí una corrida o tanda válida.');
     value=await query(input.groupId?'SELECT public.own_close_command_group_v1($1::jsonb,$2::jsonb,$3::uuid,$4::uuid,$5::boolean) AS result':input.runId?'SELECT public.own_close_command_run_v1($1::jsonb,$2::jsonb,$3::uuid,$4::uuid,$5::boolean) AS result':facade('command'),input.groupId?[ctx,JSON.stringify(body),input.key,input.groupId,String(fullJson)]:input.runId?[ctx,JSON.stringify(body),input.key,input.runId,String(fullJson)]:[ctx,JSON.stringify(body),input.key]);}
    else closeFail('INPUT_INVALID',400,'Operación no admitida.');
   }
   ownCloseReceipt(value,operation==='command'?{key:input.key,body:input.body}:null);
   if(operation!=='group'&&value.key!==input.key||value.bodySha256!==ownRunHash(value.body)||value.snapshotSha256!==ownRunHash(value.snapshot))closeFail('CONTRACT_INVALID',...errors.CONTRACT_INVALID);
  }
  if(Buffer.byteLength(JSON.stringify({ok:true,data:value}))>limit)closeFail('LIMIT',...errors.LIMIT);return value;
 }catch(e){
  const safe=closeError(e);
  if(operation==='report-census'&&safe.code==='OWN_CLOSE_UNAVAILABLE')throw new OwnCloseError('UNAVAILABLE',503,'No se pudo verificar el histórico cerrado. Volvé a consultar; no se reunió un informe parcial.');
  if(operation==='report-census'&&safe.code==='OWN_CLOSE_BUSY')throw new OwnCloseError('BUSY',409,'Otra operación está en curso. Volvé a consultar el histórico cerrado.');
  throw safe;
 }
}

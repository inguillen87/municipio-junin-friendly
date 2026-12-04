// Lectura de cierres propios para las «Entregas de la oficina». Sólo GET, por los mismos caminos que «Archivos para
// entidades», Cajas y F.931: el censo de cierres de cada tipo de liquidación del mes (o la revisión de cierres donde el
// censo no está habilitado), cada foto de cierre DE A UNA con ownReadInOrder (el servidor rechaza lecturas pesadas
// simultáneas) y el padrón propio completo. Nunca entrega una parte: si una lectura falla, no hay fuente.
//
// `read(params)` lee un recurso de cierre y devuelve su `data`; ante un rechazo lanza un Error con `status` y `code`.
// `readRoster()` devuelve el `data` del padrón propio. `session()` vuelve a comprobar cuenta y permisos.
// `valid()` dice si la consulta sigue vigente; `progress(texto)` avisa cada paso; `wait(ms)` espera (para pruebas).
import {verifiedOwnReportCensus,OWN_REPORT_CENSUS_VERSION} from './own-payroll-report-census-model.js';
import {verifiedOwnCloseDetail,verifiedOwnCloseReceipt} from './own-payroll-close-model.js';
import {nativeRoster} from './native-roster-model.js';
import {ownReadInOrder} from './own-payroll-read-pool.js';
import {OWN_MANUAL_TYPES,ownManualParams,verifiedOwnManualSource,ownManualSourceUnchanged} from './own-manual-source-model.js';

export const OWN_MANUAL_BUSY_RETRIES=5;
export const OWN_MANUAL_ROSTER_FILTERS=Object.freeze({search:'',status:'all',jurisdiction:'',organization:'',sector:'',agreement:''});
const retired=()=>Object.assign(Error('La consulta fue retirada.'),{name:'AbortError'});
const busy=error=>(error?.status===409||error?.status===503)&&/BUSY/.test(String(error.code??''));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function tools({read,readRoster,session,valid=()=>true,progress=()=>{},wait=pause}){
 if(![read,readRoster,session].every(fn=>typeof fn==='function'))throw Error('Falta el lector autorizado de cierres propios.');
 const current=()=>{if(!valid())throw retired();};
 const step=text=>{try{progress(text);}catch{/* el aviso no corta la lectura */}};
 async function patient(work){
  for(let attempt=0;;attempt++){
   try{return await work();}catch(error){
    if(!busy(error)||attempt>=OWN_MANUAL_BUSY_RETRIES)throw busy(error)?Object.assign(Error('El servidor sigue ocupado con otra lectura de cierres. Esperá un par de minutos y volvé a buscar; no se generó ninguna planilla.'),{status:error.status,code:error.code}):error;
    step('El servidor está ocupado con otra lectura de cierres. Reintento '+(attempt+1)+' de '+OWN_MANUAL_BUSY_RETRIES+'…');
    await wait(3000*(attempt+1));current();
   }
  }
 }
 async function census(period,type,preferDetail){
  const query={period,liquidationType:type};
  if(!preferDetail)try{return await verifiedOwnReportCensus(await patient(()=>read({resource:'report-census',...query})));}
   catch(error){if(!(error?.status===400||error?.status===503&&/UNAVAILABLE/.test(String(error.code??''))))throw error;}
  return verifiedOwnCloseDetail(await patient(()=>read({resource:'detail',...query})));
 }
 // Los censos también se leen de a uno. Si el primero no está habilitado, el resto va directo por la revisión de cierres.
 async function censuses(period,preferDetail=false){
  const out=[];let detail=preferDetail;
  for(const type of OWN_MANUAL_TYPES){const value=await census(period,type,detail);current();if(value.version!==OWN_REPORT_CENSUS_VERSION)detail=true;out.push(value);}
  if(!out.every(value=>(value.version===OWN_REPORT_CENSUS_VERSION)===(out[0].version===OWN_REPORT_CENSUS_VERSION))){
   // No se mezclan censos con revisiones: se relee todo por el mismo camino.
   out.length=0;for(const type of OWN_MANUAL_TYPES){out.push(await census(period,type,true));current();}
  }
  return out;
 }
 const roster=async()=>nativeRoster(await patient(()=>readRoster()),OWN_MANUAL_ROSTER_FILTERS);
 return {current,step,patient,censuses,roster,session:async()=>{await session();current();}};
}

/** Reúne y verifica todas las liquidaciones cerradas del mes. Devuelve la fuente (ver own-manual-source-model.js). */
export async function loadOwnManualSource(value,options){
 const {period}=ownManualParams(value),t=tools(options);
 await t.session();
 t.step('Buscando los cierres propios del mes (todos los tipos de liquidación)…');
 const details=await t.censuses(period);
 for(const [i,detail]of details.entries())if(detail.period!==period||detail.liquidationType!==OWN_MANUAL_TYPES[i])throw Error('La respuesta no corresponde al mes elegido. Volvé a buscar.');
 const closed=details.flatMap(detail=>detail.groups.filter(group=>group.state==='closed'));
 if(closed.length>1000)throw Error('El mes supera la capacidad de lectura. No se recortaron cierres.');
 if(closed.length)t.step(`Leyendo cierres: 0 de ${closed.length}. Cada cierre grande tarda unos segundos…`);
 const receipts=await ownReadInOrder(closed,async group=>{
  const receipt=await verifiedOwnCloseReceipt(await t.patient(()=>options.read({resource:'group',id:group.id})));t.current();return receipt;
 },{onDone:(done,all)=>t.step(`Leyendo cierres: ${done} de ${all}…`)});
 t.step('Leyendo el padrón propio (nombre y documento de cada persona)…');
 const roster=await t.roster();t.current();
 t.step('Verificando cierres y armando la ficha de cada legajo…');
 const source=await verifiedOwnManualSource(period,details,receipts,roster);t.current();
 t.step('Comprobando que los cierres no cambiaron durante la lectura…');
 const fresh=await t.censuses(period,!source.historical);
 if(!ownManualSourceUnchanged(source,fresh,roster))throw Error('Cambiaron los cierres durante la lectura. Volvé a buscar; no se armó nada parcial.');
 await t.session();return source;
}

/** Control liviano antes de cada descarga: cuenta, cierres del mes y padrón siguen siendo los de la fuente. */
export async function ownManualSourceIsCurrent(source,options){
 const t=tools(options);
 await t.session();
 const details=await t.censuses(source.period,!source.historical);
 const roster=await t.roster();t.current();
 await t.session();
 return ownManualSourceUnchanged(source,details,roster);
}

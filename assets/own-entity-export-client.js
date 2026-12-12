// Lectura de cierres propios para «Archivos para entidades». Sólo GET, por los caminos que ya usan los informes
// propios, Cajas y F.931: censo de cierres del mes (o la revisión de cierres donde el censo no está habilitado), cada
// foto de cierre DE A UNA (el servidor rechaza lecturas pesadas simultáneas) y el padrón propio completo.
// Nunca entrega una parte: si una lectura falla, no hay fuente.
//
// `read(params)` lee un recurso de cierre y devuelve su `data`; ante un rechazo lanza un Error con `status` y `code`.
// `readRoster()` devuelve el `data` del padrón propio completo. `session()` vuelve a comprobar cuenta y permisos.
// `valid()` dice si la consulta sigue vigente; `progress(texto)` avisa cada paso; `wait(ms)` espera (para pruebas).
import {verifiedOwnReportCensus,OWN_REPORT_CENSUS_VERSION} from './own-payroll-report-census-model.js';
import {verifiedOwnCloseDetail,verifiedOwnCloseReceipt} from './own-payroll-close-model.js';
import {nativeRoster} from './native-roster-model.js';
import {ownReadInOrder} from './own-payroll-read-pool.js';
import {ownEntityParams,verifiedOwnEntitySource,ownEntitySourceUnchanged} from './own-entity-export-model.js';

export const OWN_ENTITY_BUSY_RETRIES=5;
export const OWN_ENTITY_ROSTER_FILTERS=Object.freeze({search:'',status:'all',jurisdiction:'',organization:'',sector:'',agreement:''});
const retired=()=>Object.assign(Error('La consulta fue retirada.'),{name:'AbortError'});
const busy=error=>error?.status===409&&/BUSY/.test(String(error.code??''))||error?.status===503&&/BUSY/.test(String(error.code??''));
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function tools({read,readRoster,session,valid=()=>true,progress=()=>{},wait=pause}){
 if(![read,readRoster,session].every(fn=>typeof fn==='function'))throw Error('Falta el lector autorizado de cierres propios.');
 const current=()=>{if(!valid())throw retired();};
 const step=text=>{try{progress(text);}catch{/* el aviso no corta la lectura */}};
 // Una lectura no cambia nada: si el servidor está ocupado con otra lectura pesada, se espera y se repite.
 async function patient(work){
  for(let attempt=0;;attempt++){
   try{return await work();}catch(error){
    if(!busy(error)||attempt>=OWN_ENTITY_BUSY_RETRIES)throw busy(error)?Object.assign(Error('El servidor sigue ocupado con otra lectura de cierres. Esperá un par de minutos y volvé a buscar; no se generó ningún archivo.'),{status:error.status,code:error.code}):error;
    step('El servidor está ocupado con otra lectura de cierres. Reintento '+(attempt+1)+' de '+OWN_ENTITY_BUSY_RETRIES+'…');
    await wait(3000*(attempt+1));current();
   }
  }
 }
 // El censo de cierres es la lectura liviana; donde no está habilitado o instalado sigue la revisión de cierres de siempre.
 async function census(params,preferDetail=false){
  const query={period:params.period,liquidationType:params.type};
  if(!preferDetail)try{return await verifiedOwnReportCensus(await patient(()=>read({resource:'report-census',...query})));}
   catch(error){if(!(error?.status===400||error?.status===503&&/UNAVAILABLE/.test(String(error.code??''))))throw error;}
  return verifiedOwnCloseDetail(await patient(()=>read({resource:'detail',...query})));
 }
 const roster=async()=>nativeRoster(await patient(()=>readRoster()),OWN_ENTITY_ROSTER_FILTERS);
 return {current,step,patient,census,roster,session:async()=>{await session();current();}};
}

/**
 * Reúne y verifica todo el mes: devuelve la fuente lista para elegir conceptos (ver own-entity-export-model.js).
 * Otras pantallas que leen los mismos cierres de la misma forma (OSEP y Seguro Mutual) pasan su propio armado de
 * fuente en `options.verify(params,[censo],fotos,padrón)` y su control `options.unchanged(fuente,censo,padrón)`.
 */
export async function loadOwnEntitySource(value,options){
 const verify=options?.verify??verifiedOwnEntitySource,unchanged=options?.unchanged??ownEntitySourceUnchanged;
 const params=ownEntityParams(value),t=tools(options);
 await t.session();
 t.step('Buscando los cierres propios del mes…');
 const census=await t.census(params);t.current();
 if(census.period!==params.period||census.liquidationType!==params.type)throw Error('La respuesta no corresponde al mes y tipo elegidos. Volvé a buscar.');
 const closed=census.groups.filter(group=>group.state==='closed');
 if(closed.length>1000)throw Error('El mes supera la capacidad de lectura. No se recortaron cierres.');
 if(closed.length)t.step(`Leyendo cierres: 0 de ${closed.length}. Cada cierre grande tarda unos segundos…`);
 const receipts=await ownReadInOrder(closed,async group=>{
  const receipt=await verifiedOwnCloseReceipt(await t.patient(()=>options.read({resource:'group',id:group.id})));t.current();return receipt;
 },{onDone:(done,all)=>t.step(`Leyendo cierres: ${done} de ${all}…`)});
 t.step('Leyendo el padrón propio (documento y nombre de cada persona)…');
 const roster=await t.roster();t.current();
 t.step('Verificando cierres y armando el resumen por concepto…');
 const source=await verify(params,[census],receipts,roster);t.current();
 // Un mes que cambia mientras se lee invalida el conjunto aunque cada respuesta sea válida.
 t.step('Comprobando que los cierres no cambiaron durante la lectura…');
 const fresh=await t.census(params,!source.historical);t.current();
 if(!unchanged(source,fresh,roster))throw Error('Cambiaron los cierres durante la lectura. Volvé a buscar; no se armó un resumen parcial.');
 await t.session();return source;
}

/** Control liviano antes de generar un archivo: cuenta, cierres del mes y padrón siguen siendo los de la fuente. */
export async function ownEntitySourceIsCurrent(source,options){
 const t=tools(options);
 await t.session();
 const census=await t.census({period:source.period,type:source.type},!source.historical);t.current();
 const roster=await t.roster();t.current();
 await t.session();
 return (census.version===OWN_REPORT_CENSUS_VERSION)===source.historical&&(options?.unchanged??ownEntitySourceUnchanged)(source,census,roster);
}

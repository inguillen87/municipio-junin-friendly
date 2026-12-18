import {ownF931Params} from './own-f931-contract.js';
import {prepareOwnF931,prepareOwnF931Historical,trustedOwnF931} from './own-f931-preparation-model.js';
import {ownF931ExportInput,buildOwnF931Export} from './own-f931-export-model.js';
import {verifiedOwnReportCensus} from './own-payroll-report-census-model.js';
import {ownReportBundle} from './own-payroll-report-model.js';
import {verifiedOwnLiquidationDetail} from './own-payroll-liquidation-model.js';
import {verifiedOwnCloseDetail,verifiedOwnCloseReceipt} from './own-payroll-close-model.js';
import {verifiedFiscalFactsCensus} from './own-fiscal-facts-model.js';
import {ownReadInOrder} from './own-payroll-read-pool.js';
// Grupos cerrados y capturas originales se piden de a uno (ownReadInOrder; el servidor rechaza lecturas pesadas simultáneas) y se reúnen en el mismo orden de siempre:
// las verificaciones, la relectura final y el resultado no cambian. `progress(texto)` avisa cada lectura terminada.
async function groupReads(groups,read,current,progress){
 const closed=groups.filter(g=>g.state==='closed');if(closed.length)progress(`Leyendo cierres: 0 de ${closed.length}…`);
 return ownReadInOrder(closed,async group=>{const receipt=await verifiedOwnCloseReceipt(await read({resource:'group',id:group.id}));current();return receipt;},{onDone:(done,all)=>progress(`Leyendo cierres: ${done} de ${all}…`)});
}
// GET-only adapter to the existing own-close authority. No fiscal/nominal
// writes, pagination-derived population or current-roster substitutions.
export async function loadOwnF931Preparation(value,{read,readFiscal=null,session,valid=()=>true,progress=()=>{}}){
 const params=ownF931Params(value),details=[],receipts=[];
 const current=()=>{if(!valid())throw Object.assign(Error('La consulta fue retirada.'),{name:'AbortError'});};
 await session();current();
 for(const type of params.types){
  progress('Leyendo la revisión de cierres del período…');
  const detail=await verifiedOwnCloseDetail(await read({resource:'detail',period:params.period,liquidationType:type}));current();details.push(detail);
  receipts.push(...await groupReads(detail.groups,read,current,progress));
 }
 const fiscal=readFiscal?await verifiedFiscalFactsCensus(await readFiscal({resource:'census',period:params.period}),params.period):null;current();
 const result=await prepareOwnF931(params,details,receipts,fiscal);current();
 // Reject a changing census even when every individual response is valid.
 for(const detail of details){
  const fresh=await verifiedOwnCloseDetail(await read({resource:'detail',period:detail.period,liquidationType:detail.liquidationType}));current();
  if(fresh.stateVersion!==detail.stateVersion||fresh.scopeVersion!==detail.scopeVersion||JSON.stringify(fresh.groups)!==JSON.stringify(detail.groups))throw Error('Cambió el histórico durante la revisión. Consultá de nuevo el conjunto completo.');
 }
 if(fiscal){const fresh=await verifiedFiscalFactsCensus(await readFiscal({resource:'census',period:params.period}),params.period);current();if(fresh.scopeVersion!==fiscal.scopeVersion||fresh.stateVersion!==fiscal.stateVersion)throw Error('Cambió el registro fiscal durante la revisión. Consultá de nuevo el conjunto completo.');}
 await session();current();return result;
}

// Lector histórico explícito (v2). Nunca cae al detalle operativo ni al padrón/reglas actuales;
// una fuente original no disponible conserva su propio fallo. GET-only; la jurisdicción no viaja.
export async function loadOwnF931HistoricalPreparation(value,{read,readCapture,readFiscal=null,session,valid=()=>true,progress=()=>{}}){
 const params=ownF931Params(value),censuses=[],receipts=[],captures=[];
 const current=()=>{if(!valid())throw Object.assign(Error('La consulta fue retirada.'),{name:'AbortError'});};
 await session();current();
 for(const type of params.types){
  progress('Leyendo el censo de cierres del período…');
  const census=await verifiedOwnReportCensus(await read({resource:'report-census',period:params.period,liquidationType:type}));current();censuses.push(census);
  receipts.push(...await groupReads(census.groups,read,current,progress));
 }
 const bundle=ownReportBundle({from:params.period,to:params.period,types:params.types},censuses,receipts);
 const ids=[...new Set(bundle.employees.map(r=>r.employee.runId))].sort();
 if(ids.length&&typeof readCapture!=='function')throw Error('Falta la lectura completa de las capturas originales.');
 if(ids.length)progress(`Leyendo capturas originales: 0 de ${ids.length}. Cada una puede tardar más de un minuto…`);
 captures.push(...await ownReadInOrder(ids,async id=>{const original=await verifiedOwnLiquidationDetail(await readCapture({resource:'detail',id}));current();if(original.id!==id||original.capture.id!==id)throw Error('La captura original pertenece a otra liquidación.');return original.capture;},{onDone:(done,all)=>progress(`Leyendo capturas originales: ${done} de ${all}. Cada una puede tardar más de un minuto…`)}));
 progress('Comprobando que el histórico no cambió durante la revisión…');
 const fiscal=readFiscal?await verifiedFiscalFactsCensus(await readFiscal({resource:'census',period:params.period}),params.period):null;current();
 const result=await prepareOwnF931Historical(params,censuses,receipts,captures,fiscal);current();
 // Un censo que cambia durante la revisión invalida el conjunto aunque cada respuesta sea válida.
 for(const census of censuses){const fresh=await verifiedOwnReportCensus(await read({resource:'report-census',period:census.period,liquidationType:census.liquidationType}));current();if(fresh.sourceVersion!==census.sourceVersion||fresh.scopeVersion!==census.scopeVersion)throw Error('Cambió el histórico durante la revisión. Consultá de nuevo el conjunto completo.');}
 if(fiscal){const fresh=await verifiedFiscalFactsCensus(await readFiscal({resource:'census',period:params.period}),params.period);current();if(fresh.scopeVersion!==fiscal.scopeVersion||fresh.stateVersion!==fiscal.stateVersion)throw Error('Cambió el registro fiscal durante la revisión. Consultá de nuevo el conjunto completo.');}
 await session();current();return result;
}

// Archivos del F.931 para la Contaduría General de la Provincia (SIPRESS). Dos lecturas más, de a una y en
// este orden (el servidor rechaza lecturas pesadas simultáneas): la identidad propia de los cierres
// (la misma fuente verificada que usa ART: CUIL y nombre) y el censo fiscal del período. El adaptador
// comprueba que sean exactamente los cierres y los datos fiscales de la revisión que está en pantalla.
export async function loadOwnF931Export(preparation,{readIdentity,readFiscal,session,valid=()=>true,progress=()=>{},layoutId,confirmedDecisions=[],imponible1Cap=null,zeroRule=null,sacConceptCodes=null}){
 const prep=trustedOwnF931(preparation),current=()=>{if(!valid())throw Object.assign(Error('La consulta fue retirada.'),{name:'AbortError'});};
 if(prep.fiscalProof===null)throw Error('La revisión en pantalla no consultó los datos fiscales. Consultá de nuevo el período.');
 await session();current();
 progress('Leyendo la identidad conservada en los cierres…');
 const identity=await readIdentity({period:prep.params.period,types:prep.params.types.join(',')});current();
 progress('Leyendo los datos fiscales del período…');
 const census=await readFiscal({resource:'census',period:prep.params.period});current();
 progress('Armando los archivos…');
 const input=await ownF931ExportInput(prep,identity,census,{sacConceptCodes});current();
 const result=buildOwnF931Export({...input,layoutId,confirmedDecisions,imponible1Cap,zeroRule});
 await session();current();return result;
}

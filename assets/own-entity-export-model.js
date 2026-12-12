// «Archivos para entidades» desde cierres propios de MuniControl (sin GRH).
//
// Mismo TXT de 76 posiciones que el de las liquidaciones incorporadas: este módulo sólo reúne los renglones de un
// concepto desde las fotos de cierre propio y el padrón propio, y los entrega al ÚNICO armador del diseño
// (entityDiscountLines en entity-discount-export.js). Relleno, orden, codificación y fin de línea son los de siempre.
//
// De dónde sale cada dato:
//   · importe, repartición y legajo: de la foto de cierre (lo que quedó firme al cerrar el mes);
//   · jurisdicción: la que guardó el cierre; si ese cierre no la guardó, la del padrón actual, y se informa cuántas;
//   · documento y nombre: del padrón propio vigente, por contrato (igual que el camino de GRH, que usa la persona actual).
// Nada se redondea ni se completa: un importe que no entra en centavos exactos, una persona sin documento o una
// repartición que no entra en 4 posiciones van a la lista de revisión y el archivo no se genera.
// Los renglones con importe cero no van al archivo (GRH tampoco los guarda); se cuentan aparte y se muestran.
// Puro: sin pedidos de red ni DOM.
import {salaryExact} from './native-salary-catalog-model.js';
import {OWN_CLOSE_NOMINAL} from './own-payroll-close-model.js';
import {verifiedOwnReportBundle} from './own-payroll-report-model.js';
import {OWN_REPORT_CENSUS_VERSION} from './own-payroll-report-census-model.js';
import {ownClosedJurisdiction} from './own-payroll-jurisdiction-model.js';
import {requireNativeRoster} from './native-roster-model.js';
import {OWN_RUN_TYPES} from './own-payroll-run-workspace-model.js';
import {decimal,quantize} from './own-payroll-exact.js';
import {entityDiscountLines} from './entity-discount-export.js';

export const OWN_ENTITY_SOURCE_VERSION='own-entity-source.v1';
export const OWN_ENTITY_ORIGIN='MUNICONTROL';
// Los mismos permisos que piden los informes propios y Cajas para leer cierres nominales (incluye el padrón).
export const OWN_ENTITY_READ=OWN_CLOSE_NOMINAL;
const CONCEPT=/^[1-9]\d{0,8}$/;
const trusted=new WeakSet(),detail=new WeakMap();
const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_ENTITY_EXPORT_INVALID'});};
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const units=text=>[...text].length;
// El mismo orden que la lectura de GRH: largo del legajo, legajo, importe como texto. El contrato sólo desempata.
const order=(a,b)=>units(a.legajo)-units(b.legajo)||(a.legajo<b.legajo?-1:a.legajo>b.legajo?1:0)||(a.amount<b.amount?-1:a.amount>b.amount?1:0)||(a.contractId<b.contractId?-1:a.contractId>b.contractId?1:0);
// Centavos exactos o nada: nunca se redondea un importe del cierre.
function exactCents(amount){
 try{const text=quantize(decimal(amount),{precision:2,mode:'exact'}).amount;return {text,cents:BigInt(text.replace('.',''))};}catch{return null;}
}
const centsText=value=>{const negative=value<0n,abs=negative?-value:value;return (negative?'-':'')+(abs/100n).toString()+'.'+(abs%100n).toString().padStart(2,'0');};

const closeVersion=census=>JSON.stringify([census.version===OWN_REPORT_CENSUS_VERSION?census.sourceVersion:census.stateVersion,census.groups.map(group=>[group.id,group.state,group.snapshotSha256])]);

export function ownEntityParams(value){
 need(salaryExact(value,['period','type'])&&typeof value.period==='string'&&/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(value.period)&&typeof value.type==='string'&&Object.hasOwn(OWN_RUN_TYPES,value.type),'Elegí el mes y el tipo de liquidación.');
 return {period:value.period,type:value.type};
}

/**
 * Verifica los cierres del mes y tipo elegidos (censo o revisión de cierres + cada foto, con sus huellas) y el padrón
 * propio completo, y deja listo el resumen por concepto. No conserva las fotos: sólo los renglones que hacen falta.
 */
export async function verifiedOwnEntitySource(value,details,receipts,roster){
 const params=ownEntityParams(value);
 need(Array.isArray(details)&&details.length===1&&Array.isArray(receipts),'No se reunieron los cierres completos del mes. No se arma un archivo parcial.');
 const bundle=await verifiedOwnReportBundle({from:params.period,to:params.period,types:[params.type]},details,receipts);
 const people=requireNativeRoster(roster);
 need(people.filters.status==='all'&&['search','jurisdiction','organization','sector','agreement'].every(key=>people.filters[key]===''),'El padrón debe consultarse completo, sin filtros.');
 const identities=new Map(people.rows.map(row=>[row.contractId.toLowerCase(),row]));
 const concepts=new Map();let unrepresentable=0;const skipped=new Set();
 for(const receipt of bundle.sources){
  const snapshot=receipt.snapshot,employees=new Map(snapshot.employees.map(employee=>[employee.contractId,employee])),closed=new Map();
  for(const row of snapshot.concepts){
   if(row.nature==='auxiliary')continue;
   if(!CONCEPT.test(row.conceptCode)){if(!skipped.has(row.conceptCode)){skipped.add(row.conceptCode);unrepresentable++;}continue;}
   const employee=employees.get(row.contractId);need(employee,'Un concepto del cierre no pertenece a un legajo cerrado.');
   let jurisdiction=closed.get(row.contractId);
   if(jurisdiction===undefined){try{jurisdiction=ownClosedJurisdiction(employee,snapshot.version).code;}catch{jurisdiction=null;}closed.set(row.contractId,jurisdiction);}
   let entry=concepts.get(row.conceptCode);if(!entry){entry={code:row.conceptCode,natures:new Set(),rows:[]};concepts.set(row.conceptCode,entry);}
   entry.natures.add(row.nature);
   entry.rows.push({contractId:row.contractId.toLowerCase(),legajo:employee.employeeNumber,sector:employee.departmentCode,closedJurisdiction:jurisdiction,unit:row.unit,amount:row.amount,groupId:receipt.groupId});
  }
 }
 const listing=[];
 for(const entry of concepts.values()){
  if(!entry.rows.some(row=>row.unit==='money'))continue;
  let total=0n,lines=0,zero=0,review=0;const contracts=new Set();
  for(const row of entry.rows){
   const exact=row.unit==='money'?exactCents(row.amount):null;
   if(!exact){review++;lines++;contracts.add(row.contractId);continue;}
   if(exact.cents===0n){zero++;continue;}
   lines++;total+=exact.cents;contracts.add(row.contractId);
  }
  listing.push({code:entry.code,nature:entry.natures.size===1?[...entry.natures][0]:null,lines,people:contracts.size,total:review?null:centsText(total),zeroRows:zero});
 }
 // Las retenciones primero (son los descuentos que piden las entidades); después, por código.
 listing.sort((a,b)=>(a.nature==='deduction'?0:1)-(b.nature==='deduction'?0:1)||Number(a.code)-Number(b.code));
 const census=details[0],historical=census.version===OWN_REPORT_CENSUS_VERSION;
 const source=freeze({version:OWN_ENTITY_SOURCE_VERSION,origin:OWN_ENTITY_ORIGIN,period:params.period,type:params.type,
  scopeVersion:census.scopeVersion,closeVersion:closeVersion(census),historical,proof:bundle.proof,
  rosterSnapshot:people.snapshot,rosterQueriedAt:people.queriedAt,
  groupCount:bundle.sources.length,reopenedCount:census.groups.filter(group=>group.state==='reopened').length,
  partialGroupCount:bundle.sources.filter(receipt=>receipt.snapshot.populationComplete!==true).length,
  participantCount:bundle.employees.length,unrepresentableConceptCount:unrepresentable,concepts:listing});
 detail.set(source,{concepts,identities});trusted.add(source);return source;
}

export function trustedOwnEntitySource(source){need(trusted.has(source),'Volvé a buscar los cierres propios antes de generar el archivo.');return source;}

/**
 * Renglones de un concepto en el diseño de 76 posiciones. Devuelve lo mismo que el armador compartido (name, lines,
 * review, totalCents, rows) más los controles propios. `canExport` exige cero observaciones y al menos un renglón.
 */
export function ownEntityFile(source,concept){
 trustedOwnEntitySource(source);
 need(typeof concept==='string'&&CONCEPT.test(concept),'Elegí el concepto.');
 const summary=source.concepts.find(item=>item.code===concept),{concepts,identities}=detail.get(source),entry=concepts.get(concept);
 need(summary&&entry,'El concepto no está en los cierres consultados. Buscá los cierres de nuevo y volvé a elegirlo.');
 const rows=[],review=[],contracts=new Set();let zero=0,fromRoster=0;
 for(const row of entry.rows){
  const exact=row.unit==='money'?exactCents(row.amount):null;
  if(!exact){contracts.add(row.contractId);review.push({legajo:row.legajo,amount:row.amount,reasons:[row.unit==='money'?'importe con más de dos decimales (no se redondea)':'el cierre no guarda este concepto como importe en pesos']});continue;}
  if(exact.cents===0n){zero++;continue;}
  contracts.add(row.contractId);
  const person=identities.get(row.contractId)??null;
  if(person&&person.legajo!==row.legajo){review.push({legajo:row.legajo,amount:exact.text,reasons:['el legajo del padrón actual ('+person.legajo+') no coincide con el del cierre']});continue;}
  let jurisdiction=row.closedJurisdiction;
  if(jurisdiction===null&&person?.jurisdictionCode){jurisdiction=person.jurisdictionCode;fromRoster++;}
  rows.push({contractId:row.contractId,legajo:row.legajo,amount:exact.text,sector:row.sector,jurisdiction,contractMatches:person?1:0,dni:person?.dni??null,name:person?.name??null});
 }
 rows.sort(order);
 const file=entityDiscountLines({period:Number(source.period.slice(0,4)),month:Number(source.period.slice(5)),concept,
  rows:rows.map(({contractId,...row})=>row)});
 const all=[...review,...file.review];
 // Control cruzado: lo que se arma acá tiene que coincidir con el resumen calculado al leer los cierres.
 need(file.lines.length+all.length===summary.lines&&contracts.size===summary.people&&zero===summary.zeroRows&&(all.length>0||centsText(BigInt(file.totalCents))===summary.total),
  'El archivo no coincide con el resumen de los cierres. Buscá los cierres de nuevo; no se generó nada.');
 return freeze({origin:OWN_ENTITY_ORIGIN,period:source.period,type:source.type,concept,name:file.name,lines:file.lines,review:all,totalCents:file.totalCents,
  rows:file.lines.length+all.length,people:contracts.size,zeroRows:zero,jurisdictionFromRoster:fromRoster,canExport:all.length===0&&file.lines.length>0});
}

// Control liviano antes de cada archivo: con el censo (o la revisión) de cierres y el padrón recién leídos y ya
// verificados por quien llama, dice si la fuente sigue siendo la misma. No vuelve a leer las fotos de cierre.
export function ownEntitySourceUnchanged(source,census,roster){
 trustedOwnEntitySource(source);requireNativeRoster(roster);
 return census?.period===source.period&&census.liquidationType===source.type&&census.scopeVersion===source.scopeVersion
  &&(census.version===OWN_REPORT_CENSUS_VERSION)===source.historical&&closeVersion(census)===source.closeVersion&&roster.snapshot===source.rosterSnapshot;
}

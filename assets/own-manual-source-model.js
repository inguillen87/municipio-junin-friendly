// Fuente del mes para las «Entregas de la oficina» (embargos, tope del 45 %, cajas, ART, Casa de Gobierno, mutuales).
//
// Todas esas planillas se arman hoy a mano copiando importes de GRH. Acá salen de los CIERRES PROPIOS de MuniControl:
// se verifican el censo de cierres de cada tipo de liquidación del mes, cada foto de cierre con sus huellas (las mismas
// verificaciones que los informes propios y los archivos para entidades) y el padrón propio completo, y queda una ficha
// por legajo con lo que se le liquidó en cada tipo (mensual, suplementaria, vacaciones…).
//
// De dónde sale cada dato:
//   · conceptos e importes, repartición, convenio y legajo: de la foto de cierre (lo que quedó firme);
//   · jurisdicción: la que guardó el cierre; si no la guardó, la del padrón actual, y se cuenta cuántas;
//   · nombre, documento, CUIL, sexo, nacimiento e ingreso: del padrón propio vigente, por contrato.
// Nada se redondea: un importe que no entra en centavos exactos queda como observación y ninguna planilla se genera.
// Puro: sin pedidos de red ni DOM.
import {salaryExact} from './native-salary-catalog-model.js';
import {OWN_CLOSE_NOMINAL} from './own-payroll-close-model.js';
import {verifiedOwnReportBundle} from './own-payroll-report-model.js';
import {OWN_REPORT_CENSUS_VERSION} from './own-payroll-report-census-model.js';
import {ownClosedJurisdiction} from './own-payroll-jurisdiction-model.js';
import {ownClosedTotalCode} from './own-art-report-model.js';
import {requireNativeRoster} from './native-roster-model.js';
import {OWN_RUN_TYPES} from './own-payroll-run-workspace-model.js';
import {decimal,quantize} from './own-payroll-exact.js';

export const OWN_MANUAL_SOURCE_VERSION='own-manual-source.v1';
export const OWN_MANUAL_READ=OWN_CLOSE_NOMINAL;
/** Todos los tipos de liquidación, en el orden en que se leen. */
export const OWN_MANUAL_TYPES=Object.freeze(Object.keys(OWN_RUN_TYPES));
/** Totales de GRH que usan las planillas de la oficina y cómo se derivan si el cierre no guardó el total oficial. */
export const OWN_MANUAL_TOTALS=Object.freeze({'993':'Remunerativo sujeto a aportes','994':'No remunerativo','995':'Asignaciones familiares','996':'Retenciones del empleado','990':'Contribuciones patronales'});
// Las asignaciones familiares se liquidan con los códigos 300 a 399 (en GRH, grupo 995).
const FAMILY=code=>{const n=Number(code);return n>=300&&n<=399;};
const CONCEPT=/^[1-9]\d{0,8}$/;
const trusted=new WeakSet();
const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_MANUAL_SOURCE_INVALID'});};
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)&&!(value instanceof Map)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
function exactCents(amount){try{return BigInt(quantize(decimal(amount),{precision:2,mode:'exact'}).amount.replace('.',''));}catch{return null;}}
const closeVersion=census=>JSON.stringify([census.period,census.liquidationType,census.version===OWN_REPORT_CENSUS_VERSION?census.sourceVersion:census.stateVersion,census.groups.map(group=>[group.id,group.state,group.snapshotSha256])]);

export function ownManualPeriod(value){
 need(typeof value==='string'&&/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(value),'Elegí el mes.');return value;
}

/**
 * `details`: un censo (o revisión de cierres) por cada tipo de OWN_MANUAL_TYPES, en ese orden. `receipts`: todas las fotos
 * de los cierres vigentes. `roster`: padrón propio completo, sin filtros.
 */
export async function verifiedOwnManualSource(period,details,receipts,roster){
 ownManualPeriod(period);
 need(Array.isArray(details)&&details.length===OWN_MANUAL_TYPES.length&&details.every((d,i)=>d?.period===period&&d.liquidationType===OWN_MANUAL_TYPES[i])&&Array.isArray(receipts),'No se reunieron los cierres completos del mes. No se arma una planilla parcial.');
 const bundle=await verifiedOwnReportBundle({from:period,to:period,types:[...OWN_MANUAL_TYPES]},details,receipts);
 const directory=requireNativeRoster(roster);
 need(directory.filters.status==='all'&&['search','jurisdiction','organization','sector','agreement'].every(key=>directory.filters[key]===''),'El padrón debe consultarse completo, sin filtros.');
 const identities=new Map(directory.rows.map(row=>[row.contractId.toLowerCase(),row]));
 const people=new Map(),issues=[];let fromRoster=0,derivedTotals=0;
 for(const receipt of bundle.sources){
  const snapshot=receipt.snapshot,type=snapshot.liquidationType,byContract=new Map();
  for(const row of snapshot.concepts){let list=byContract.get(row.contractId);if(!list){list=[];byContract.set(row.contractId,list);}list.push(row);}
  for(const employee of snapshot.employees){
   const id=employee.contractId.toLowerCase(),identity=identities.get(id)??null;
   let jurisdiction=null,jurisdictionOrigin='cierre';
   try{jurisdiction=ownClosedJurisdiction(employee,snapshot.version).code;}catch{jurisdiction=null;}
   if(jurisdiction===null&&identity?.jurisdictionCode){jurisdiction=identity.jurisdictionCode;jurisdictionOrigin='padrón';}
   let person=people.get(id);
   if(!person){
    person={contractId:id,legajo:employee.employeeNumber,name:identity?.name??null,dni:identity?.dni??null,cuil:identity?.cuil??null,sex:identity?.sexCode??null,
     birthDate:identity?.birthDate??null,startDate:identity?.startDate??null,agreement:employee.agreementCode,sector:employee.departmentCode,jurisdiction,jurisdictionOrigin,parts:{}};
    people.set(id,person);
    if(!identity)issues.push({legajo:employee.employeeNumber,reason:'el contrato del cierre no está en el padrón propio (faltan nombre y documento)'});
    else if(identity.legajo!==employee.employeeNumber)issues.push({legajo:employee.employeeNumber,reason:'el legajo del padrón actual ('+identity.legajo+') no coincide con el del cierre'});
    if(jurisdiction===null)issues.push({legajo:employee.employeeNumber,reason:'no tiene jurisdicción ni en el cierre ni en el padrón'});
    else if(jurisdictionOrigin==='padrón')fromRoster++;
   }else{
    // La misma persona en dos tipos de liquidación del mes tiene que estar en la misma jurisdicción.
    if(person.jurisdiction!==jurisdiction&&jurisdiction!==null)issues.push({legajo:person.legajo,reason:'figura en jurisdicciones distintas según el tipo de liquidación'});
   }
   need(!Object.hasOwn(person.parts,type),'Un legajo aparece dos veces cerrado en el mismo tipo de liquidación.');
   const concepts=new Map(),auxiliary=new Map();let bad=false;
   for(const row of byContract.get(employee.contractId)??[]){
    if(row.unit!=='money')continue;
    const cents=exactCents(row.amount);
    // Un renglón auxiliar (bases y pasos intermedios) puede tener más decimales: no es un importe liquidado.
    if(cents===null){if(row.nature!=='auxiliary')bad=true;continue;}
    if(row.nature!=='auxiliary'&&!CONCEPT.test(row.conceptCode))continue;
    const target=row.nature==='auxiliary'?auxiliary:concepts,previous=target.get(row.conceptCode);
    target.set(row.conceptCode,{cents:(previous?.cents??0n)+cents,nature:row.nature});
   }
   if(bad)issues.push({legajo:person.legajo,reason:'tiene un importe con más de dos decimales en '+OWN_RUN_TYPES[type]+' (no se redondea)'});
   // Totales: el que guardó el cierre (993, 995… quedan como renglón auxiliar); si no está, se deriva de los conceptos.
   const totals={};
   for(const code of Object.keys(OWN_MANUAL_TOTALS)){
    const saved=ownClosedTotalCode(employee,code),line=auxiliary.get(saved)??(saved!==code?auxiliary.get(code):undefined);
    if(line){totals[code]={cents:line.cents,origin:'cierre'};continue;}
    let sum=0n;
    for(const [concept,value]of concepts){
     if(code==='993'&&value.nature==='remuneration'||code==='996'&&value.nature==='deduction'||code==='990'&&value.nature==='employer_contribution'
      ||code==='995'&&value.nature==='non_remuneration'&&FAMILY(concept)||code==='994'&&value.nature==='non_remuneration'&&!FAMILY(concept))sum+=value.cents;
    }
    totals[code]={cents:sum,origin:'derivado'};derivedTotals++;
   }
   person.parts[type]={groupId:receipt.groupId,agreement:employee.agreementCode,sector:employee.departmentCode,concepts,totals};
  }
 }
 const rows=[...people.values()].sort((a,b)=>a.legajo.length-b.legajo.length||(a.legajo<b.legajo?-1:a.legajo>b.legajo?1:0)||(a.contractId<b.contractId?-1:1));
 const types=OWN_MANUAL_TYPES.filter(type=>rows.some(person=>Object.hasOwn(person.parts,type)));
 const source=freeze({version:OWN_MANUAL_SOURCE_VERSION,period,types,scopeVersion:details[0].scopeVersion,historical:details[0].version===OWN_REPORT_CENSUS_VERSION,
  closeVersions:details.map(closeVersion),proof:bundle.proof,rosterSnapshot:directory.snapshot,rosterQueriedAt:directory.queriedAt,
  groupCount:bundle.sources.length,reopenedCount:details.reduce((n,d)=>n+d.groups.filter(group=>group.state==='reopened').length,0),
  partialGroupCount:bundle.sources.filter(receipt=>receipt.snapshot.populationComplete!==true).length,
  jurisdictionFromRoster:fromRoster,derivedTotalCount:derivedTotals,issues,people:rows});
 trusted.add(source);return source;
}

export function trustedOwnManualSource(source){need(trusted.has(source),'Volvé a buscar los cierres propios antes de generar la planilla.');return source;}
/** Ninguna planilla se genera con observaciones en la fuente: no se entrega nada parcial ni redondeado. */
export function ownManualReady(source){
 trustedOwnManualSource(source);
 need(source.people.length>0,'No hay cierres propios vigentes para ese mes. Cerrá la liquidación y volvé a buscar.');
 if(source.issues.length)need(false,'La fuente tiene '+source.issues.length+' observaciones (legajo '+source.issues[0].legajo+': '+source.issues[0].reason+'). Corregilas antes de generar; no se arma nada parcial.');
 return source;
}
const partsOf=(person,types)=>(types??Object.keys(person.parts)).filter(type=>Object.hasOwn(person.parts,type)).map(type=>person.parts[type]);
/** Suma en centavos de uno o varios conceptos de un legajo, en los tipos de liquidación indicados (todos si se omite). */
export function ownManualConcept(person,codes,types){
 const list=Array.isArray(codes)?codes:[codes];let sum=0n;
 for(const part of partsOf(person,types))for(const code of list)sum+=part.concepts.get(String(code))?.cents??0n;
 return sum;
}
/** Total 993/994/995/996/990 de un legajo. */
export function ownManualTotal(person,code,types){
 need(Object.hasOwn(OWN_MANUAL_TOTALS,code),'Total desconocido.');let sum=0n;
 for(const part of partsOf(person,types))sum+=part.totals[code].cents;
 return sum;
}
/** Conceptos con importe de un legajo (código → centavos), para listar qué se le descontó. */
export function ownManualConcepts(person,types,nature=null){
 const out=new Map();
 for(const part of partsOf(person,types))for(const [code,value]of part.concepts){if(nature&&value.nature!==nature||value.cents===0n)continue;out.set(code,(out.get(code)??0n)+value.cents);}
 return new Map([...out].sort((a,b)=>Number(a[0])-Number(b[0])));
}
export const ownManualHasType=(person,types)=>partsOf(person,types).length>0;
/** Control liviano: con los censos y el padrón recién leídos y verificados, dice si la fuente sigue siendo la misma. */
export function ownManualSourceUnchanged(source,details,roster){
 trustedOwnManualSource(source);requireNativeRoster(roster);
 return Array.isArray(details)&&details.length===source.closeVersions.length&&details.every((d,i)=>d?.scopeVersion===source.scopeVersion&&(d.version===OWN_REPORT_CENSUS_VERSION)===source.historical&&closeVersion(d)===source.closeVersions[i])&&roster.snapshot===source.rosterSnapshot;
}
export const ownManualParams=value=>{need(salaryExact(value,['period'])&&typeof value.period==='string','Elegí el mes.');return {period:ownManualPeriod(value.period)};};

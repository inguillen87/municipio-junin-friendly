// Documentos del expediente de sueldos: planilla de liquidación por repartición, informe de liquidación, resumen de
// conceptos liquidados y listado por concepto, con el mismo contenido que la oficina imprimía desde el sistema anterior.
//
// Este archivo es el MODELO: recibe las liquidaciones ya verificadas en una forma simple (una ficha por persona y tipo
// de liquidación, ver `ownOfficeSource`) y devuelve lo que cada documento tiene que decir. No dibuja, no lee de la red
// y no completa nada: un dato que el cierre no conservó queda como `null` y el documento lo imprime como «sin dato».
//
// Reglas comunes:
//   · Los totales de cada persona (haberes, descuentos, neto, contribuciones) son los del cierre. La suma de renglones
//     se calcula aparte; si no coincide con el total del cierre la diferencia se informa en el documento, no se esconde.
//   · Todo se suma exacto (sin coma flotante ni redondeo). Un importe inválido corta el documento entero.
//   · Asignaciones familiares («salario familiar»): renglones no remunerativos con código 300 a 399, la misma regla de
//     las entregas de la oficina (`own-manual-source-model.js`). El rango se puede cambiar con `family`.
//   · Orden: tipo de liquidación, jurisdicción, repartición (numérica) y, dentro de cada una, documento (como la planilla
//     que se imprime hoy) y legajo.
import {decimal,rational,exactAdd,exactSubtract,exactCompare,quantize} from './own-payroll-exact.js';
import {OWN_RUN_TYPES} from './own-payroll-run-workspace-model.js';

export const OWN_OFFICE_SOURCE_VERSION='own-office-docs-source.v1';
/** Texto que imprime un documento cuando MuniControl no conservó el dato. */
export const OWN_OFFICE_ABSENT='sin dato';
export const OWN_OFFICE_FAMILY=Object.freeze({from:300,to:399});
export const OWN_OFFICE_JURISDICTIONS=Object.freeze({all:'Todas',42:'Jurisdicción 42',55:'Jurisdicción 55'});
const NATURES=['remuneration','non_remuneration','deduction','employer_contribution','auxiliary'];
const TOTAL_KEYS=['remuneration','non_remuneration','deduction','employer_contribution','gross','net'];
const TYPE_ORDER=Object.keys(OWN_RUN_TYPES);
const ZERO=rational(0n);

const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_OFFICE_DOCS_INVALID'});};
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const text=(value,max=240)=>typeof value==='string'&&value.length>=1&&value.length<=max;
const optional=(value,max=240)=>value===null||text(value,max);
const digits=value=>typeof value==='string'&&/^\d{1,11}$/.test(value);
const amount=value=>{try{return decimal(value);}catch{need(false,'Un importe de la liquidación no es un decimal exacto. No se generó el documento.');}};
const places=value=>value.split('.')[1]?.length??0;
const cmp=(a,b)=>a<b?-1:a>b?1:0;
// Códigos numéricos en orden numérico; los que no lo son, después y como texto exacto.
const byCode=(a,b)=>{const na=/^\d+$/.test(a),nb=/^\d+$/.test(b);return na&&nb?cmp(BigInt(a),BigInt(b))||cmp(a,b):na?-1:nb?1:cmp(a,b);};
const typeIndex=type=>{const i=TYPE_ORDER.indexOf(type);return i<0?TYPE_ORDER.length:i;};
const exact=(value,precision)=>quantize(value,{precision,mode:'exact'}).amount;
const sum=values=>values.reduce((total,value)=>exactAdd(total,value),ZERO);

export function ownOfficeFamily(value=OWN_OFFICE_FAMILY){
 need(value&&Number.isSafeInteger(value.from)&&Number.isSafeInteger(value.to)&&value.from>=1&&value.to>=value.from,'El rango de códigos de asignaciones familiares es inválido.');
 return code=>/^\d{1,9}$/.test(code)&&Number(code)>=value.from&&Number(code)<=value.to;
}

/**
 * Valida y congela la fuente. `records`: una ficha por persona y tipo de liquidación:
 *   {period:'AAAA-MM', type, jurisdiction:'42'|'55', departmentCode, agreementCode, employeeNumber, dni, cuil|null, name,
 *    totals:{remuneration, non_remuneration, deduction, employer_contribution, gross, net},
 *    concepts:[{code, label, nature, unit, amount, quantity:null|{text, unit, numerator, denominator}}],
 *    facts:{workedDays, category, positionStructure, jobTitle, startDate, account}}   // cada uno texto o null
 * `coverage`: por cierre de origen, cuántas liquidaciones tiene el cierre y cuántas trae la fuente.
 */
export function ownOfficeSource({issuer,paymentDate=null,records,coverage=[],origin=[]}){
 need(issuer&&text(issuer.name,160)&&optional(issuer.taxId??null,20)&&optional(issuer.address??null,240),'Falta el nombre del municipio que emite el documento.');
 need(paymentDate===null||/^\d{4}-\d{2}-\d{2}$/.test(paymentDate),'La fecha de pago declarada es inválida.');
 need(Array.isArray(records)&&records.length<=250000,'La fuente no es una lista de liquidaciones.');
 const seen=new Set(),list=records.map(record=>{
  need(record&&/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(record.period)&&Object.hasOwn(OWN_RUN_TYPES,record.type)&&['42','55'].includes(record.jurisdiction),'Una liquidación no tiene período, tipo o jurisdicción conservados. No se generó el documento.');
  need(digits(record.departmentCode)&&digits(record.agreementCode)&&text(record.employeeNumber,40)&&text(record.dni,20)&&optional(record.cuil??null,20)&&text(record.name,160),'Una liquidación no tiene repartición, convenio, legajo, documento o nombre.');
  // `contractId` (opcional) sólo sirve para distinguir dos contratos con el mismo legajo; no se conserva en la fuente.
  const key=JSON.stringify([record.period,record.type,record.contractId??record.employeeNumber]);
  need(!seen.has(key),'El legajo '+record.employeeNumber+' aparece dos veces en el mismo tipo de liquidación. No se sumó dos veces.');seen.add(key);
  need(record.totals&&TOTAL_KEYS.every(k=>typeof record.totals[k]==='string'),'Faltan los totales cerrados del legajo '+record.employeeNumber+'.');
  const totals=Object.fromEntries(TOTAL_KEYS.map(k=>{amount(record.totals[k]);return [k,record.totals[k]];}));
  need(Array.isArray(record.concepts),'Faltan los conceptos del legajo '+record.employeeNumber+'.');
  const concepts=record.concepts.map(c=>{
   need(c&&text(c.code,20)&&text(c.label,200)&&NATURES.includes(c.nature)&&text(c.unit,20)&&typeof c.amount==='string','Un concepto del legajo '+record.employeeNumber+' está incompleto.');amount(c.amount);
   const q=c.quantity??null;
   need(q===null||text(q.text,60)&&text(q.unit,20)&&/^-?\d+$/.test(q.numerator)&&/^[1-9]\d*$/.test(q.denominator),'Una cantidad del legajo '+record.employeeNumber+' es inválida.');
   return {code:c.code,label:c.label,nature:c.nature,unit:c.unit,amount:c.amount,quantity:q===null?null:{text:q.text,unit:q.unit,numerator:q.numerator,denominator:q.denominator}};
  }).sort((a,b)=>byCode(a.code,b.code)||cmp(a.nature,b.nature));
  const f=record.facts??{},facts=Object.fromEntries(['workedDays','category','positionStructure','jobTitle','startDate','account'].map(k=>{const v=f[k]??null;need(optional(v),'Un dato del legajo '+record.employeeNumber+' es inválido.');return [k,v];}));
  return {period:record.period,type:record.type,jurisdiction:record.jurisdiction,departmentCode:record.departmentCode,agreementCode:record.agreementCode,employeeNumber:record.employeeNumber,
   dni:record.dni,cuil:record.cuil??null,name:record.name,totals,concepts,facts};
 });
 need(Array.isArray(coverage)&&coverage.every(c=>c&&text(c.period,7)&&Object.hasOwn(OWN_RUN_TYPES,c.type)&&Number.isSafeInteger(c.closed)&&Number.isSafeInteger(c.included)&&c.included>=0&&c.included<=c.closed),'La cobertura de los cierres es inválida.');
 const periods=[...new Set(list.map(r=>r.period))].sort(),types=[...new Set(list.map(r=>r.type))].sort((a,b)=>typeIndex(a)-typeIndex(b));
 return freeze({version:OWN_OFFICE_SOURCE_VERSION,issuer:{name:issuer.name,taxId:issuer.taxId??null,address:issuer.address??null},paymentDate,periods,types,records:list,
  coverage:coverage.map(c=>({period:c.period,type:c.type,closed:c.closed,included:c.included})),complete:coverage.length>0&&coverage.every(c=>c.included===c.closed),origin:origin.map(String)});
}

/** Texto de cobertura para el pie de cada documento: dice si están todas las liquidaciones de los cierres o sólo una parte. */
export function ownOfficeCoverageText(source){
 if(!source.coverage.length)return 'Cobertura de los cierres no informada.';
 const closed=source.coverage.reduce((n,c)=>n+c.closed,0),included=source.coverage.reduce((n,c)=>n+c.included,0);
 return source.complete?'Fuente: las '+closed+' liquidaciones de los cierres de origen, completas.':'FUENTE PARCIAL: '+included+' de las '+closed+' liquidaciones de los cierres de origen.';
}

export function ownOfficeScope(value={}){
 const {jurisdiction='all',types=null}=value;
 need(Object.hasOwn(OWN_OFFICE_JURISDICTIONS,jurisdiction),'Elegí todas las jurisdicciones, la 42 o la 55.');
 need(types===null||Array.isArray(types)&&types.length>0&&types.every(t=>Object.hasOwn(OWN_RUN_TYPES,t))&&new Set(types).size===types.length,'Elegí los tipos de liquidación sin repetirlos.');
 return {jurisdiction:String(jurisdiction),types:types===null?null:[...types].sort((a,b)=>typeIndex(a)-typeIndex(b))};
}
const scoped=(source,scope)=>{const s=ownOfficeScope(scope);return source.records.filter(r=>(s.jurisdiction==='all'||r.jurisdiction===s.jurisdiction)&&(s.types===null||s.types.includes(r.type)));};
const order=(a,b)=>cmp(a.period,b.period)||typeIndex(a.type)-typeIndex(b.type)||cmp(a.jurisdiction,b.jurisdiction)||byCode(a.departmentCode,b.departmentCode)||byCode(a.dni,b.dni)||byCode(a.employeeNumber,b.employeeNumber);
const precisionOf=records=>records.reduce((p,r)=>Math.max(p,...Object.values(r.totals).map(places),...r.concepts.filter(c=>c.nature!=='auxiliary').map(c=>places(c.amount))),2);
const lines=(record,natures)=>record.concepts.filter(c=>natures.includes(c.nature));
const total=(records,key)=>sum(records.map(r=>decimal(r.totals[key])));

/** Nombre de una repartición o convenio según el catálogo que se pase (código → nombre); `null` si no está. */
const nameOf=(names,code)=>{const v=names instanceof Map?names.get(code):names?.[code];return typeof v==='string'&&v.trim()?v.trim():null;};
/** «REP.07 HCD ADMINISTRATIVOS»: así nombra la oficina cada archivo. Sin nombre en el catálogo queda «REP.07». */
export function ownOfficeDepartmentTitle(code,name){
 const safe=(name??'').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().toUpperCase();
 return 'REP.'+code.padStart(2,'0')+(safe?' '+safe:'');
}

function grouped(records){
 const groups=[];
 for(const record of [...records].sort(order)){
  const key=JSON.stringify([record.period,record.type,record.jurisdiction,record.departmentCode]);let group=groups.at(-1);
  if(group?.key!==key){group={key,period:record.period,type:record.type,jurisdiction:record.jurisdiction,departmentCode:record.departmentCode,records:[]};groups.push(group);}
  group.records.push(record);
 }
 return groups;
}

/**
 * 1. Planilla de liquidación de sueldos: una por tipo de liquidación, jurisdicción y repartición (no separa por convenio,
 * igual que la planilla del expediente). Por persona: documento, nombre, días trabajados, clase, estructura
 * presupuestaria del cargo, cuenta, haberes y descuentos con código e importe, total de haberes, de descuentos y neto.
 */
export function ownOfficePlanilla(source,scope={},{departmentNames=null}={}){
 const records=scoped(source,scope),missing={workedDays:0,category:0,positionStructure:0,account:0};
 const sheets=grouped(records).map(group=>{
  const precision=precisionOf(group.records);
  const people=group.records.map(record=>{
   const earnings=lines(record,['remuneration','non_remuneration']),deductions=lines(record,['deduction']);
   for(const key of Object.keys(missing))if(record.facts[key]===null)missing[key]++;
   return {employeeNumber:record.employeeNumber,dni:record.dni,name:record.name,agreementCode:record.agreementCode,facts:record.facts,earnings,deductions,
    gross:record.totals.gross,deduction:record.totals.deduction,net:record.totals.net,
    // Total del cierre menos suma de renglones: distinto de cero sólo si el cierre conserva una diferencia de conciliación.
    grossDifference:exact(exactSubtract(decimal(record.totals.gross),sum(earnings.map(c=>decimal(c.amount)))),precision),
    deductionDifference:exact(exactSubtract(decimal(record.totals.deduction),sum(deductions.map(c=>decimal(c.amount)))),precision)};
  });
  const departmentName=nameOf(departmentNames,group.departmentCode);
  return {period:group.period,type:group.type,jurisdiction:group.jurisdiction,departmentCode:group.departmentCode,departmentName,title:ownOfficeDepartmentTitle(group.departmentCode,departmentName),
   people,count:people.length,totals:{gross:exact(total(group.records,'gross'),precision),deduction:exact(total(group.records,'deduction'),precision),net:exact(total(group.records,'net'),precision)}};
 });
 const precision=precisionOf(records);
 return freeze({kind:'planilla',issuer:source.issuer,paymentDate:source.paymentDate,scope:ownOfficeScope(scope),coverage:ownOfficeCoverageText(source),complete:source.complete,sheets,count:records.length,missing,
  totals:{gross:exact(total(records,'gross'),precision),deduction:exact(total(records,'deduction'),precision),net:exact(total(records,'net'),precision)}});
}

function conceptLines(records,nature,precision){
 const byConcept=new Map();
 for(const record of records)for(const c of lines(record,[nature])){
  const line=byConcept.get(c.code)??{code:c.code,label:c.label,value:ZERO,occurrences:0};
  line.value=exactAdd(line.value,decimal(c.amount));line.occurrences++;byConcept.set(c.code,line);
 }
 return [...byConcept.values()].sort((a,b)=>byCode(a.code,b.code)).map(l=>({code:l.code,label:l.label,occurrences:l.occurrences,amount:exact(l.value,precision)}));
}
function informeSheet(records,head,family,precision){
 // Como el informe que se imprime hoy, cada importe es la suma de los renglones liquidados. Lo que el cierre guardó como
 // total de cada persona se compara aparte (`closeDifferences`): en un cierre propio común da cero en todo.
 const part=(natures,keep=()=>true)=>sum(records.flatMap(r=>lines(r,natures).filter(c=>keep(c.code)).map(c=>decimal(c.amount))));
 const familyOf=record=>sum(lines(record,['non_remuneration']).filter(c=>family(c.code)).map(c=>decimal(c.amount)));
 const remunerative=part(['remuneration']),familyTotal=part(['non_remuneration'],family),nonRemunerative=part(['non_remuneration'],code=>!family(code));
 const gross=sum([remunerative,nonRemunerative,familyTotal]),deduction=part(['deduction']),employer=part(['employer_contribution']),net=exactSubtract(gross,deduction);
 return {...head,count:records.length,familyCount:records.filter(r=>exactCompare(familyOf(r),ZERO)>0).length,
  remunerative:exact(remunerative,precision),nonRemunerative:exact(nonRemunerative,precision),family:exact(familyTotal,precision),gross:exact(gross,precision),
  retentions:conceptLines(records,'deduction',precision),deduction:exact(deduction,precision),contributions:conceptLines(records,'employer_contribution',precision),employer:exact(employer,precision),
  net:exact(net,precision),
  // Costo salarial = total de haberes liquidados + contribuciones patronales.
  cost:exact(exactAdd(gross,employer),precision),
  // Total guardado en el cierre menos suma de renglones.
  closeDifferences:{gross:exact(exactSubtract(total(records,'gross'),gross),precision),deduction:exact(exactSubtract(total(records,'deduction'),deduction),precision),
   employer:exact(exactSubtract(total(records,'employer_contribution'),employer),precision),net:exact(exactSubtract(total(records,'net'),net),precision)}};
}
/**
 * 2. Informe de liquidación: una hoja por tipo de liquidación, jurisdicción y repartición, con cantidad de liquidaciones,
 * cuántas perciben salario familiar, haberes (remunerativos, no remunerativos, salario familiar), cada retención y cada
 * contribución por concepto, neto a pagar y costo salarial. `withTotal` agrega una hoja con el total de cada jurisdicción.
 */
export function ownOfficeInforme(source,scope={},{departmentNames=null,family=OWN_OFFICE_FAMILY,withTotal=false}={}){
 const records=scoped(source,scope),isFamily=ownOfficeFamily(family),sheets=[];
 for(const group of grouped(records)){
  const departmentName=nameOf(departmentNames,group.departmentCode);
  sheets.push(informeSheet(group.records,{period:group.period,type:group.type,jurisdiction:group.jurisdiction,departmentCode:group.departmentCode,departmentName,title:ownOfficeDepartmentTitle(group.departmentCode,departmentName)},isFamily,precisionOf(group.records)));
 }
 if(withTotal){
  const keys=new Map();for(const r of [...records].sort(order)){const k=JSON.stringify([r.period,r.type,r.jurisdiction]);if(!keys.has(k))keys.set(k,[]);keys.get(k).push(r);}
  for(const list of keys.values())sheets.push(informeSheet(list,{period:list[0].period,type:list[0].type,jurisdiction:list[0].jurisdiction,departmentCode:null,departmentName:null,title:'TOTAL JURISDICCION '+list[0].jurisdiction},isFamily,precisionOf(list)));
 }
 return freeze({kind:'informe',issuer:source.issuer,paymentDate:source.paymentDate,scope:ownOfficeScope(scope),coverage:ownOfficeCoverageText(source),complete:source.complete,sheets,count:records.length});
}

const quantityValue=q=>rational(BigInt(q.numerator),BigInt(q.denominator));
// Una cantidad exacta como texto es-AR si su desarrollo decimal es finito (hasta 8 decimales); si no, como fracción.
function quantityText(value){
 for(let precision=0;precision<=8;precision++){try{const t=exact(value,precision),[whole,fraction]=t.replace('-','').split('.');return (t.startsWith('-')?'-':'')+BigInt(whole).toLocaleString('es-AR')+(fraction?','+fraction:'');}catch{/* probar con más decimales */}}
 return value.n.toString()+'/'+value.d.toString();
}
/**
 * 3a. Resumen de conceptos liquidados (la «Estadística de conceptos liquidados»): por concepto, o por repartición y
 * concepto, ocurrencias, cantidad e importe en su columna (haberes con retención, sin retención, asignaciones
 * familiares, retenciones, contribuciones), totales y los dos pies «Haberes − Retenciones» y «Haberes + Contribuciones».
 * La cantidad se suma sólo si todos los renglones del concepto la tienen en la misma unidad.
 */
export function ownOfficeSummary(source,scope={},{groupBy='concept',departmentNames=null,family=OWN_OFFICE_FAMILY}={}){
 need(['concept','department'].includes(groupBy),'Agrupá por concepto o por repartición.');
 const records=scoped(source,scope),isFamily=ownOfficeFamily(family),precision=precisionOf(records),groups=new Map();
 const column=c=>c.nature==='remuneration'?'withRetention':c.nature==='non_remuneration'?(isFamily(c.code)?'family':'withoutRetention'):c.nature==='deduction'?'retentions':'contributions';
 for(const record of records)for(const c of record.concepts){
  if(c.nature==='auxiliary')continue;
  const department=groupBy==='department'?record.departmentCode:null,key=JSON.stringify([department,c.code,column(c)]);
  const row=groups.get(key)??{department,code:c.code,label:c.label,column:column(c),occurrences:0,value:ZERO,quantity:ZERO,quantityUnit:undefined,quantified:0};
  row.occurrences++;row.value=exactAdd(row.value,decimal(c.amount));
  if(c.quantity){row.quantified++;row.quantityUnit=row.quantityUnit===undefined||row.quantityUnit===c.quantity.unit?c.quantity.unit:null;row.quantity=exactAdd(row.quantity,quantityValue(c.quantity));}
  groups.set(key,row);
 }
 const COLUMNS=['withRetention','withoutRetention','family','retentions','contributions'],totals=Object.fromEntries(COLUMNS.map(k=>[k,ZERO]));let occurrences=0;
 const rows=[...groups.values()].sort((a,b)=>byCode(a.department??'',b.department??'')||byCode(a.code,b.code)||COLUMNS.indexOf(a.column)-COLUMNS.indexOf(b.column)).map(row=>{
  totals[row.column]=exactAdd(totals[row.column],row.value);occurrences+=row.occurrences;
  // Cantidad: sólo cuando la unidad es una sola; si algún renglón no la tiene se avisa cuántos sí.
  const quantity=row.quantified===0?null:row.quantityUnit===null?'distintas unidades':quantityText(row.quantity)+(row.quantified<row.occurrences?' ('+row.quantified+' de '+row.occurrences+')':'');
  return {department:row.department,departmentName:row.department===null?null:nameOf(departmentNames,row.department),code:row.code,label:row.label,occurrences:row.occurrences,quantity,
   ...Object.fromEntries(COLUMNS.map(k=>[k,k===row.column?exact(row.value,precision):null]))};
 });
 const earnings=sum([totals.withRetention,totals.withoutRetention,totals.family]);
 // Control contra los totales del cierre: lo que el cierre dice menos lo que suman los renglones.
 const official={gross:total(records,'gross'),deduction:total(records,'deduction'),employer:total(records,'employer_contribution')};
 return freeze({kind:'resumen',issuer:source.issuer,periods:[...new Set(records.map(r=>r.period))].sort(),scope:ownOfficeScope(scope),groupBy,coverage:ownOfficeCoverageText(source),complete:source.complete,count:records.length,rows,occurrences,
  totals:Object.fromEntries(COLUMNS.map(k=>[k,exact(totals[k],precision)])),
  earningsMinusRetentions:exact(exactSubtract(earnings,totals.retentions),precision),earningsPlusContributions:exact(exactAdd(earnings,totals.contributions),precision),
  differences:{gross:exact(exactSubtract(official.gross,earnings),precision),deduction:exact(exactSubtract(official.deduction,totals.retentions),precision),employer:exact(exactSubtract(official.employer,totals.contributions),precision)}});
}

/**
 * 3b. Listado por concepto (el que acompaña el archivo de cada entidad): una fila por persona con convenio, legajo,
 * apellido y nombre, documento, concepto, detalle, cantidad e importe, y el total. `codes`: uno o varios códigos.
 */
export function ownOfficeConceptListing(source,scope={},codes,{agreementNames=null}={}){
 need(Array.isArray(codes)&&codes.length>0&&codes.length<=50&&codes.every(c=>typeof c==='string'&&/^\d{1,9}$/.test(c))&&new Set(codes).size===codes.length,'Indicá el código de uno o más conceptos, sin repetir.');
 const wanted=new Set(codes),records=scoped(source,scope),rows=[];
 for(const record of [...records].sort((a,b)=>byCode(a.employeeNumber,b.employeeNumber)||cmp(a.period,b.period)||typeIndex(a.type)-typeIndex(b.type)))
  for(const c of record.concepts)if(wanted.has(c.code)&&c.nature!=='auxiliary')
   rows.push({period:record.period,type:record.type,jurisdiction:record.jurisdiction,agreementCode:record.agreementCode,agreementName:nameOf(agreementNames,record.agreementCode),employeeNumber:record.employeeNumber,name:record.name,dni:record.dni,code:c.code,label:c.label,nature:c.nature,quantity:c.quantity?.text??null,amount:c.amount});
 const precision=rows.reduce((p,r)=>Math.max(p,places(r.amount)),2);
 const perCode=[...wanted].sort(byCode).map(code=>{const own=rows.filter(r=>r.code===code);return {code,label:own[0]?.label??null,count:own.length,total:exact(sum(own.map(r=>decimal(r.amount))),precision)};});
 return freeze({kind:'listado',issuer:source.issuer,periods:[...new Set(records.map(r=>r.period))].sort(),scope:ownOfficeScope(scope),coverage:ownOfficeCoverageText(source),complete:source.complete,codes:[...wanted].sort(byCode),rows,count:rows.length,perCode,
  total:exact(sum(rows.map(r=>decimal(r.amount))),precision)});
}

/** Códigos de concepto con importe en el alcance, con su descripción y naturaleza: para ofrecerlos en la pantalla. */
export function ownOfficeConceptChoices(source,scope={}){
 const seen=new Map();
 for(const record of scoped(source,scope))for(const c of record.concepts)if(c.nature!=='auxiliary'&&!seen.has(c.code))seen.set(c.code,{code:c.code,label:c.label,nature:c.nature});
 return [...seen.values()].sort((a,b)=>byCode(a.code,b.code));
}

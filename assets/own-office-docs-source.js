// Fuente verificada de los documentos del expediente (planilla, informe, resumen, listado por concepto).
//
// Sale de una o varias EMISIONES DE RECIBOS APROBADAS y de los cierres propios que les dieron origen, con la misma
// verificación que «Planillas de sueldos por repartición» (`prepareOwnPlanilla`): huella de la emisión, cada cierre
// original con su huella, cada persona y cada concepto cotejados contra su cierre, jurisdicción conservada.
//
// De dónde sale cada dato:
//   · importes, conceptos y totales, repartición, convenio, legajo, jurisdicción: del cierre, a través de la emisión;
//   · nombre, documento y CUIL: los que quedaron congelados en la emisión;
//   · clase, cargo, estructura del cargo, fecha de ingreso, cantidades y cuenta declarada (enmascarada): los «datos de
//     impresión» que la emisión congeló (recibo v6). Una emisión anterior no los tiene: quedan «sin dato»;
//   · días trabajados: la cantidad EN DÍAS del concepto básico (código `daysConceptCode`, «1» por omisión) si el cálculo
//     la produjo. No se deduce de fechas ni se completa con 30.
// Nada se lee del padrón ni de las cuentas actuales. Si el mes se emitió por partes, se pasan todas las emisiones y se
// unen; una persona repetida en el mismo tipo de liquidación corta todo. La cobertura dice cuántas liquidaciones de
// cada cierre quedaron incluidas, para que un documento parcial nunca pase por completo.
import {prepareOwnPlanilla} from './own-payroll-receipt-planilla-model.js';
import {ownReceiptBatch} from './own-payroll-receipt-model.js';
import {ownReceiptPrintFacts,ownReceiptQuantityText,ownReceiptDeclaredAccountText} from './own-payroll-receipt-print-facts.js';
import {decimal} from './own-payroll-exact.js';
import {ownOfficeSource} from './own-office-docs-model.js';

const trusted=new WeakSet();
const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_OFFICE_SOURCE_INVALID'});};
const DATE=/^(\d{4})-(\d{2})-(\d{2})$/;

function quantity(value){
 if(value===null||value===undefined)return null;
 const text=ownReceiptQuantityText(value);
 // Una cantidad redondeada vale el decimal que el cálculo ya probó; una exacta, su fracción.
 const exact=value.stage==='rounded'?decimal(value.decimalValue):null;
 return {text,unit:value.unit,numerator:exact?exact.n.toString():String(value.value.numerator),denominator:exact?exact.d.toString():String(value.value.denominator)};
}
function facts(record,daysConceptCode){
 const none={workedDays:null,category:null,positionStructure:null,jobTitle:null,startDate:null,account:null,quantities:new Map()};
 if(!record.printFacts)return none;
 const print=ownReceiptPrintFacts(record),quantities=new Map(print.units.map((unit,index)=>[record.concepts[index].code,quantity(unit.quantity)]));
 const days=quantities.get(daysConceptCode)??null,c=print.classification,start=DATE.exec(print.employmentStartDate??'');
 return {workedDays:days&&days.unit==='days'?days.text.replace(/ d$/,''):null,category:[c.categoryCode,c.categoryLabel].filter(Boolean).join(' · ')||null,positionStructure:c.positionStructure,jobTitle:c.jobTitle,
  startDate:start?`${start[3]}/${start[2]}/${start[1]}`:null,account:ownReceiptDeclaredAccountText(print.paymentDestination)||null,quantities};
}

/**
 * `items`: [{batch, closes}] — cada emisión aprobada con TODOS sus cierres originales, tal como los devuelve el servidor.
 * Devuelve la fuente congelada que usan los modelos de `own-office-docs-model.js`.
 */
export async function prepareOwnOfficeSource(items,{daysConceptCode='1'}={}){
 need(Array.isArray(items)&&items.length>=1&&items.length<=50,'Elegí al menos una emisión aprobada.');
 need(typeof daysConceptCode==='string'&&/^\d{1,9}$/.test(daysConceptCode),'El código del concepto básico es inválido.');
 const records=[],coverage=new Map(),origin=[],seen=new Set();let issuer=null,paymentDate;
 for(const item of items){
  const sheet=await prepareOwnPlanilla(item?.batch,item?.closes,'all'),batch=ownReceiptBatch(structuredClone(item.batch));
  need(!origin.includes(sheet.batchId),'La misma emisión se eligió dos veces.');origin.push(sheet.batchId);
  need(issuer===null||issuer.name===sheet.issuer.name&&issuer.taxId===sheet.issuer.taxId,'Las emisiones elegidas no son del mismo municipio emisor.');issuer??=sheet.issuer;
  paymentDate=paymentDate===undefined||paymentDate===sheet.paymentDate?sheet.paymentDate:null;
  const frozen=new Map(batch.snapshot.records.map(record=>[record.sourceGroupId.toLowerCase()+'|'+record.contractId.toLowerCase(),record]));
  for(const source of sheet.sources){const key=source.id.toLowerCase(),entry=coverage.get(key)??{period:source.period,type:source.type,closed:source.employeeCount,included:0};coverage.set(key,entry);}
  for(const record of sheet.records){
   const key=record.sourceGroupId.toLowerCase()+'|'+record.contractId.toLowerCase(),original=frozen.get(key);
   need(original&&original.employeeNumber===record.employeeNumber,'Un recibo de la emisión no se pudo ubicar. No se generó ningún documento.');
   need(!seen.has(key),'El legajo '+record.employeeNumber+' está en dos de las emisiones elegidas para la misma liquidación. Elegí una sola; no se sumó dos veces.');seen.add(key);
   coverage.get(record.sourceGroupId.toLowerCase()).included++;
   const f=facts(original,daysConceptCode);
   records.push({period:record.period,type:record.type,jurisdiction:record.jurisdiction,departmentCode:record.departmentCode,agreementCode:record.agreementCode,contractId:record.contractId,
    employeeNumber:record.employeeNumber,dni:record.dni,cuil:original.cuil??null,name:record.name,totals:{...record.totals},
    concepts:record.concepts.map(c=>({code:c.code,label:c.label,nature:c.nature,unit:c.unit,amount:c.amount,quantity:f.quantities.get(c.code)??null})),
    facts:{workedDays:f.workedDays,category:f.category,positionStructure:f.positionStructure,jobTitle:f.jobTitle,startDate:f.startDate,account:f.account}});
  }
 }
 for(const entry of coverage.values())need(entry.included<=entry.closed,'La emisión trae más liquidaciones que su cierre. No se generó ningún documento.');
 const source=ownOfficeSource({issuer,paymentDate:paymentDate??null,records,coverage:[...coverage.values()],origin});
 trusted.add(source);return source;
}
/** Las descargas sólo aceptan una fuente armada y verificada por `prepareOwnOfficeSource` en esta misma sesión. */
export function trustedOwnOfficeSource(source){need(trusted.has(source),'Volvé a revisar las emisiones antes de descargar.');return source;}
export const sameOwnOfficeSource=(a,b)=>JSON.stringify(trustedOwnOfficeSource(a))===JSON.stringify(trustedOwnOfficeSource(b));

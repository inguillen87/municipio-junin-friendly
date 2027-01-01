// Pase al sistema contable GAF desde una imputación APROBADA y vigente de una liquidación cerrada.
// No calcula ni reparte nada: agrupa la distribución conservada (cada concepto con su destino aprobado) en
// renglones de imputación y lista los destinos (INSUTACO) y los legajos (INSULEGA) que esos renglones usan.
// Los importes se suman con aritmética exacta y se comprueba, antes de escribir, que cada naturaleza concilia con
// lo que la imputación aprobada tiene con destino y con lo que conservó el cierre. El diseño del archivo es
// versionado (own-gaf-export-layout.js). Ver docs/GAF_PASE_CONTABLE_20261203.md.
import {imputationDetail} from './own-payroll-imputation-workspace-model.js';
import {accountingBankDestination,accountingAssignmentKey} from './own-payroll-accounting-model.js';
import {OWN_RUN_TYPES} from './own-payroll-run-workspace-model.js';
import {decimal,rational,exactAdd,exactCompare,quantize} from './own-payroll-exact.js';
import {GAF_TYPE_CODES,GAF_PRESENTED_LAYOUT_ID,gafExportLayout,formatGafFile,gafEncode,readGafFile} from './own-gaf-export-layout.js';

export const GAF_EXPORT_VERSION='own-gaf-export.v1';
const NATURES=['remuneration','non_remuneration','deduction','employer_contribution'];
const need=(v,message)=>{if(!v)throw Error(message);};
const money=a=>quantize(a,{precision:2,mode:'exact'}).amount;
const sum=values=>values.reduce((t,v)=>exactAdd(t,decimal(v)),rational(0n));
const ordered=(a,b)=>a<b?-1:a>b?1:0;
const keyOf=(r,fields)=>JSON.stringify(fields.map(k=>r[k]??null));
const DESTINATION_FIELDS=['budgetItemReference','supplierReference','creditorReference','accountingAccountReference','bankAccountReference','bankReference','bankConceptReference','bankMovementReference','netCreditorReference','indicatesNet'];
export const GAF_RENGLON_KEY=['jurisdictionCode','agreementCode','departmentCode','conceptCode','typeCode',...DESTINATION_FIELDS,'institutionalReference','functionReference'];

// Destino plano de un concepto imputado, con las referencias bancarias (versión de destino bancario) si existen.
function flatDestination(d){
 const b=accountingBankDestination(d);
 return {budgetItemReference:d.budgetItemReference,supplierReference:d.supplierReference??null,creditorReference:d.creditorReference??null,accountingAccountReference:d.accountingAccountReference??null,bankAccountReference:d.bankAccountReference??null,bankReference:d.bankReference??null,
  bankConceptReference:b.bankConceptReference??null,bankMovementReference:b.bankMovementReference??null,netCreditorReference:b.netCreditorKind==='reference'?b.netCreditorReference:null,indicatesNet:b.indicatesNet===null?null:b.indicatesNet?'S':'N',
  institutionalReference:d.institutionalReference,functionReference:d.functionReference};
}
// Núcleo puro (también lo usa el cotejo privado contra GRH): de las filas de la distribución a los registros.
export function gafRecords({period,liquidationType,fiscalYear,rows,assignments=[]}){
 const byAssignment=new Map(assignments.map(x=>[accountingAssignmentKey(x),x]));
 need(/^\d{4}-\d{2}$/.test(period)&&typeof liquidationType==='string'&&/^\d{4}$/.test(fiscalYear)&&Array.isArray(rows),'Faltan período, tipo o año de la imputación.');
 const groups=new Map(),taco=new Map(),lega=new Map(),totals=Object.fromEntries(NATURES.map(n=>[n,[]]));let auxiliary=0;
 for(const r of rows){
  if(r.state==='auxiliary'){auxiliary++;continue;}
  need(r.state==='allocated'&&r.destination&&Object.hasOwn(GAF_TYPE_CODES,r.nature),'La imputación tiene conceptos sin destino aprobado. No se genera un archivo parcial.');
  const d=r.destination,flat=flatDestination(d),base={jurisdictionCode:r.jurisdictionCode,agreementCode:r.agreementCode,departmentCode:r.departmentCode,conceptCode:r.conceptCode,typeCode:GAF_TYPE_CODES[r.nature],...flat};
  const k=keyOf(base,GAF_RENGLON_KEY),g=groups.get(k)??{...base,nature:r.nature,amounts:[],contracts:new Set()};
  g.amounts.push(r.amount);g.contracts.add(r.contractId.toLowerCase());groups.set(k,g);totals[r.nature].push(r.amount);
  const t={fiscalYear,jurisdictionCode:d.jurisdictionCode,agreementCode:d.agreementCode,departmentCode:d.departmentCode,conceptCode:d.conceptCode,typeCode:GAF_TYPE_CODES[d.nature],...flat,validFrom:d.validFrom,validUntil:d.validUntil};
  delete t.institutionalReference;delete t.functionReference;delete t.bankAccountReference;delete t.bankReference;taco.set(r.mappingKey??keyOf(t,Object.keys(t)),t);
  const assignment=r.assignmentKey?byAssignment.get(r.assignmentKey)??null:null;
  const l={employeeNumber:r.employeeNumber,conceptCode:assignment?.conceptCode??'TODOS',institutionalReference:d.institutionalReference,functionReference:d.functionReference,validFrom:assignment?.validFrom??null,validUntil:assignment?.validUntil??null};
  lega.set(keyOf(l,['employeeNumber','conceptCode','institutionalReference','functionReference','validFrom']),l);
 }
 const insuarte=[...groups.values()].map(g=>({period:period.replace('-',''),liquidationType:OWN_RUN_TYPES[liquidationType]??liquidationType,fiscalYear,...Object.fromEntries(GAF_RENGLON_KEY.map(k=>[k,g[k]])),nature:g.nature,employeeCount:g.contracts.size,amount:money(sum(g.amounts))}))
  .sort((a,b)=>ordered(a.jurisdictionCode,b.jurisdictionCode)||Number(a.departmentCode)-Number(b.departmentCode)||Number(a.conceptCode)-Number(b.conceptCode)||Number(a.agreementCode)-Number(b.agreementCode)||ordered(keyOf(a,GAF_RENGLON_KEY),keyOf(b,GAF_RENGLON_KEY)));
 const insutaco=[...taco.values()].sort((a,b)=>ordered(a.jurisdictionCode,b.jurisdictionCode)||Number(a.departmentCode)-Number(b.departmentCode)||Number(a.conceptCode)-Number(b.conceptCode)||Number(a.agreementCode)-Number(b.agreementCode)||ordered(a.validFrom,b.validFrom));
 const insulega=[...lega.values()].sort((a,b)=>Number(a.employeeNumber)-Number(b.employeeNumber)||ordered(a.employeeNumber,b.employeeNumber)||ordered(a.conceptCode,b.conceptCode)||ordered(a.validFrom??'',b.validFrom??''));
 return {insuarte,insutaco,insulega,auxiliaryCount:auxiliary,totals:Object.fromEntries(NATURES.map(n=>[n,money(sum(totals[n]))]))};
}
// Prepara el pase completo. Sólo una imputación aprobada, vigente y lista; si algo no concilia, no hay archivo.
export async function prepareGafExport(value,{layoutId=GAF_PRESENTED_LAYOUT_ID}={}){
 const layout=gafExportLayout(layoutId),d=await imputationDetail(value),p=d.proposal,a=d.allocation,s=d.source.group.snapshot;
 need(p.status==='approved'&&d.sourceCurrent,'Abrí una imputación aprobada vigente. Una propuesta pendiente, rechazada o reemplazada no habilita el pase a GAF.');
 need(a.ready===true&&a.issues.length===0&&a.globalIssues.length===0,'La imputación tiene observaciones. No se genera un archivo parcial para GAF.');
 const records=gafRecords({period:s.period,liquidationType:s.liquidationType,fiscalYear:a.fiscalYear,rows:a.rows,assignments:d.source.configuration.definition?.assignments??[]});
 // Conciliación: cada naturaleza de los renglones = lo imputado con destino = lo conservado por el cierre.
 const checks=NATURES.map(n=>{const lines=money(sum(records.insuarte.filter(r=>r.nature===n).map(r=>r.amount)));return {nature:n,lines,allocated:a.allocatedTotals[n],source:a.sourceTotals[n],ok:exactCompare(decimal(lines),decimal(a.allocatedTotals[n]))===0&&exactCompare(decimal(lines),decimal(a.sourceTotals[n]))===0};});
 need(checks.every(c=>c.ok),'Los renglones para GAF no concilian con la imputación aprobada. No se generó el archivo.');
 const files=Object.values(layout.files).map(file=>{const list=records[file.id],text=formatGafFile(layout,file.id,list);return {id:file.id,label:file.label,name:file.name(s.period,OWN_RUN_TYPES[s.liquidationType]??s.liquidationType),recordCount:list.length,text};});
 return Object.freeze({version:GAF_EXPORT_VERSION,layoutId:layout.id,layoutStatus:layout.status,period:s.period,liquidationType:s.liquidationType,fiscalYear:a.fiscalYear,proposalId:p.id,approvedRevision:p.decision.revision,allocationSha256:d.allocationSha256,snapshotSha256:a.snapshotSha256,
  employeeCount:a.employeeCount,conceptCount:a.conceptCount,auxiliaryCount:records.auxiliaryCount,checks,records,files});
}
export function createGafFile(review,fileId){
 const file=review.files.find(f=>f.id===fileId);need(file,'Elegí uno de los archivos preparados para GAF.');
 const bytes=gafEncode(file.text),layout=gafExportLayout(review.layoutId);
 // Ida y vuelta: el archivo se vuelve a leer con el mismo diseño y tiene que dar los mismos registros.
 need(readGafFile(layout,fileId,bytes).length===file.recordCount,'El archivo para GAF no se pudo releer completo. No se descargó.');
 return {name:file.name,bytes,recordCount:file.recordCount};
}

// Cotejo con un archivo de referencia (por ejemplo, lo que GRH tiene cargado para GAF). Ambos lados se agrupan por
// repartición, concepto, institucional y nomenclador; se cuentan renglones idénticos y, para los que difieren, cada
// motivo por separado. Devuelve sólo cantidades y claves de catálogo (repartición, concepto).
export const GAF_COMPARE_KEY=['departmentCode','conceptCode','institutionalReference','functionReference'];
export const GAF_COMPARE_REASONS=Object.freeze({
 only_mine:'Sólo en MuniControl',only_reference:'Sólo en la referencia',amount:'Importe distinto',employees:'Cantidad de legajos distinta',
 budgetItemReference:'Partida distinta',supplierReference:'Proveedor distinto',creditorReference:'Acreedor distinto',accountingAccountReference:'Cuenta contable distinta',
 bankConceptReference:'Comprobante bancario distinto',bankMovementReference:'Movimiento bancario distinto',netCreditorReference:'Acreedor neto distinto',indicatesNet:'«Indica neto» distinto',typeCode:'Tipo de concepto distinto'
});
const COMPARED=['typeCode','budgetItemReference','supplierReference','creditorReference','accountingAccountReference','bankConceptReference','bankMovementReference','netCreditorReference','indicatesNet'];
function collapse(records){
 const m=new Map();
 for(const r of records){const k=keyOf(r,GAF_COMPARE_KEY),g=m.get(k)??{key:Object.fromEntries(GAF_COMPARE_KEY.map(x=>[x,r[x]??null])),amounts:[],employees:0,values:Object.fromEntries(COMPARED.map(x=>[x,new Set()]))};
  g.amounts.push(r.amount??'0');g.employees+=Number(r.employeeCount??0);for(const x of COMPARED)g.values[x].add(r[x]??null);m.set(k,g);}
 return m;
}
export function compareGafInsuarte(mine,reference){
 const a=collapse(mine),b=collapse(reference),reasons=Object.fromEntries(Object.keys(GAF_COMPARE_REASONS).map(k=>[k,0])),differ=[];let identical=0;
 for(const [k,x]of a){const y=b.get(k);if(!y){reasons.only_mine++;differ.push({key:x.key,reasons:['only_mine']});continue;}
  const why=[];if(exactCompare(sum(x.amounts),sum(y.amounts))!==0)why.push('amount');if(x.employees!==y.employees)why.push('employees');
  for(const f of COMPARED){const s1=[...x.values[f]].sort().join('|'),s2=[...y.values[f]].sort().join('|');if(s1!==s2)why.push(f);}
  if(why.length){for(const w of why)reasons[w]++;differ.push({key:x.key,reasons:why});}else identical++;}
 for(const [k,y]of b)if(!a.has(k)){reasons.only_reference++;differ.push({key:y.key,reasons:['only_reference']});}
 return {mineCount:a.size,referenceCount:b.size,identical,different:differ.length,reasons,differ};
}

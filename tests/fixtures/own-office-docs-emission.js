// Emisión oficial sintética (recibo v6 con datos de impresión congelados) y su cierre original, para probar la fuente
// de los documentos del expediente de punta a punta. Mismo armado que tests/reader-v45.test.js; nada es real.
import {officialCloseDetail,officialCloseReceipt,hash} from './own-payroll-official-close-synthetic.js';
import {reportGroup} from './own-payroll-report-synthetic.js';
import {bankOutputFixture} from './own-bank-output-synthetic.js';
import {buildOwnOfficialCloseSnapshot} from '../../assets/own-payroll-official-snapshot-model.js';
import {OWN_RECEIPT_PRINT_FACTS_VERSION} from '../../assets/own-payroll-receipt-print-facts.js';

const uid=n=>'90000000-0000-4000-8000-'+String(n).padStart(12,'0');
const clone=structuredClone;
export const officeHash=hash;
function officialSource(name,number){
 const detail=officialCloseDetail(name,number),capture=detail.captures[0];
 const rows=capture.payload.population.employees.map((e,i)=>({contractId:e.contractId,employeeNumber:e.employeeNumber,registrationId:uid(30000+i),identityToken:e.identityToken,jurisdictionCode:i%2?'55':'42'}));
 capture.payload.sourceInventory.jurisdictions={version:'own-run-jurisdictions.v1',complete:true,total:rows.length,rows};
 capture.payloadSha256=hash(capture.payload);
 const snapshot=buildOwnOfficialCloseSnapshot(detail,{kind:'all',values:[]}),receipt=officialCloseReceipt(snapshot);
 detail.groups=[reportGroup(receipt)];for(const row of detail.rows)Object.assign(row,{state:'closed',groupId:receipt.groupId,canClose:false});
 return {detail,capture,receipt};
}
/** Datos de impresión como los congela el servidor: una cantidad por concepto impreso, encuadre y cuenta enmascarada. */
export function officePrintFacts(record,paymentDate,{employment=true,destination=true}={}){
 const quantities=new Map(record.quantities.map(quantity=>[quantity.conceptCode,quantity]));
 return {version:OWN_RECEIPT_PRINT_FACTS_VERSION,frozenAt:'2026-11-11T15:00:00Z',
  units:record.concepts.map(concept=>({rowKey:record.contractId+':concept:'+concept.code,quantity:clone(quantities.get(concept.code)??null)})),
  employmentStartDate:employment?'2019-03-01':null,
  classification:employment?{categoryCode:'8',categoryLabel:'Clase 8 sintética',jobTitle:'Auxiliar sintético',positionStructure:'71000009 Estructura inventada'}:{categoryCode:null,categoryLabel:null,jobTitle:null,positionStructure:null},
  paymentDestination:destination?{bankLabel:'Banco sintético de prueba',accountType:'CA',accountNumberMasked:'**********4321',currency:'ARS',referenceDate:paymentDate}:null,
  sources:{runId:record.runId,payloadSha256:record.payloadSha256,inputSha256:record.inputSha256,resultSha256:record.resultSha256,employmentEvidenceSha256:employment?'b'.repeat(64):null,
   bankConfigurationVersion:destination?'c'.repeat(64):null,bankApprovalId:destination?uid(41):null}};
}
/** {batch, closes}: emisión aprobada con `number` personas (alternan J42 y J55). `v6:false` deja el recibo sin datos de impresión. */
export function officeEmission({name='days14_both_omitted',number=4,v6=true,facts={}}={}){
 const f=officialSource(name,number),bank=bankOutputFixture(f.receipt.snapshot.employeeCount),s=f.receipt.snapshot,c=f.capture;
 const records=s.employees.map((e,i)=>{
  const identity=bank.batch.snapshot.records[i],rows=s.concepts.filter(r=>r.contractId===e.contractId);
  const economicConcepts=rows.map(r=>({code:r.conceptCode,label:c.payload.programState.salaryCatalog.items.find(d=>d.code===r.conceptCode&&d.nature===r.nature&&d.kind===(r.nature==='auxiliary'?'auxiliary':'concept')).label,nature:r.nature,unit:r.unit,amount:r.amount,labelSourceSha256:c.payloadSha256}));
  const concepts=economicConcepts.filter(r=>r.nature!=='auxiliary'&&e.receiptRowKeys.includes(e.contractId+':concept:'+r.code));
  const omissionAudit=e.rowEmissions.filter(d=>d.decision==='omit').map(d=>({decision:d,calculatedRow:rows.find(r=>r.nature!=='auxiliary'&&r.conceptCode===d.conceptCode),quantity:e.quantities.find(q=>q.conceptCode===d.conceptCode),labeledConcept:economicConcepts.find(r=>r.nature!=='auxiliary'&&r.code===d.conceptCode)}));
  const {contractId:ignored,...totals}=e.totals,{contractId:ignored2,...lineTotals}=e.lineTotals;
  const record={...Object.fromEntries(['contractId','employeeNumber','agreementCode','departmentCode','runId','liquidationVersion','precision','namespaceVersion','inputVersion','resultVersion','inputSha256','resultSha256','totalReconciliation','quantities','familyTariffDecisions','familyTariffRecord','rowEmissions','receiptRowKeys'].map(k=>[k,clone(e[k])])),sourceGroupId:f.receipt.groupId,personId:identity.personId,registrationId:uid(30000+i),name:identity.name,dni:identity.dni,cuil:identity.cuil,totals,lineTotals,concepts,payloadSha256:c.payloadSha256,sourceEvidence:clone(s.sources.find(r=>r.runId===e.runId)),economicRows:clone(rows),economicConcepts,economicConceptCount:economicConcepts.length,omissionAudit,omittedRowCount:omissionAudit.length};
  if(v6)record.printFacts=officePrintFacts(record,bank.profile.creditDate,typeof facts==='function'?facts(i):facts);
  return record;
 });
 const snapshot={...bank.batch.snapshot,version:v6?'own-receipt-snapshot.v6':s.version.replace('close','receipt'),params:{...bank.batch.snapshot.params,period:s.period,paymentDate:bank.profile.creditDate},sources:[{id:f.receipt.groupId,snapshotSha256:f.receipt.snapshotSha256,period:s.period,type:s.liquidationType,employeeCount:s.employeeCount,populationCount:s.populationCount,selectedCount:s.employeeCount}],records,recordCount:records.length,conceptCount:records.reduce((n,r)=>n+r.concepts.length,0),economicConceptCount:records.reduce((n,r)=>n+r.economicConceptCount,0),omittedRowCount:records.reduce((n,r)=>n+r.omittedRowCount,0),identityBasis:'owned_registration_verified_at_capture'};
 bank.batch.snapshot=snapshot;bank.batch.snapshotSha256=hash(snapshot);
 return {batch:bank.batch,closes:[f.receipt]};
}

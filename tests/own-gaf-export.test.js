import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareGafExport,createGafFile,compareGafInsuarte,gafRecords,GAF_COMPARE_REASONS} from '../assets/own-gaf-export-model.js';
import {GAF_EXPORT_LAYOUTS,GAF_PRESENTED_LAYOUT_ID,gafExportLayout,readGafFile,formatGafFile,gafDecode} from '../assets/own-gaf-export-layout.js';
import {verifiedImputation} from '../assets/own-payroll-imputation-model.js';
import {accountingHash} from '../assets/own-payroll-accounting-model.js';
import {decimal,rational,exactAdd,exactCompare} from '../assets/own-payroll-exact.js';
import {imputationWorkspaceFixture,remeasureSyntheticClosure} from './fixtures/own-payroll-imputation-synthetic.js';

// Imputación aprobada exclusivamente sintética (mismo armado que la prueba del CSV aprobado).
async function approved(count=31,modify=null){
 const f=await imputationWorkspaceFixture(count),d=f.detail;
 if(modify){modify(d.source);await remeasureSyntheticClosure(d.source,8);d.allocation=await verifiedImputation(d.source);d.allocationSha256=await accountingHash(d.allocation);d.body.sourceVersion=d.source.sourceVersion;d.body.allocationSha256=d.allocationSha256;Object.assign(d.proposal,{sourceVersion:d.body.sourceVersion,allocationSha256:d.allocationSha256,requestSha256:await accountingHash(d.body)});}
 d.proposal.status='approved';d.proposal.decision={command:'approve',reason:'Decisión independiente exclusivamente sintética',actorLabel:'Revisora sintética',recordedAt:'2026-10-09T15:00:00Z',revision:1};return d;
}
const total=values=>values.reduce((t,v)=>exactAdd(t,decimal(v)),rational(0n));

test('diseño versionado: existe el presentado, es provisional y declara sus tres archivos',()=>{
 const layout=gafExportLayout();assert.equal(layout.id,GAF_PRESENTED_LAYOUT_ID);assert.equal(layout.status,'provisional');
 assert.deepEqual(Object.keys(layout.files),['insuarte','insutaco','insulega']);assert.throws(()=>gafExportLayout('no-existe'));
 for(const l of Object.values(GAF_EXPORT_LAYOUTS))for(const file of Object.values(l.files))assert.equal(new Set(file.fields.map(x=>x.key)).size,file.fields.length);
});

test('genera INSUARTE, INSUTACO e INSULEGA desde la imputación aprobada y concilia cada naturaleza',async()=>{
 const d=await approved(),before=structuredClone(d),review=await prepareGafExport(d),a=d.allocation;
 assert.deepEqual(d,before,'generar no modifica la imputación');
 assert.equal(review.files.length,3);assert.ok(review.checks.every(c=>c.ok));
 const allocated=a.rows.filter(r=>r.state==='allocated');assert.ok(allocated.length>0);
 // Cada concepto imputado cae en exactamente un renglón y la suma por renglón es exacta.
 for(const n of ['remuneration','non_remuneration','deduction','employer_contribution'])assert.equal(exactCompare(total(review.records.insuarte.filter(r=>r.nature===n).map(r=>r.amount)),total(allocated.filter(r=>r.nature===n).map(r=>r.amount))),0);
 for(const file of review.files){const out=createGafFile(review,file.id),text=gafDecode(out.bytes);
  assert.ok(text.endsWith('\r\n'));assert.equal(text.split('\r\n').length-1,file.recordCount+1,'encabezado + un renglón por registro');
  assert.equal(readGafFile(gafExportLayout(),file.id,out.bytes).length,file.recordCount);assert.match(out.name,/^(INSUARTE|INSUTACO|INSULEGA) \d{2}\.\d{4} /);}
 // Legajos de INSULEGA: todos los de la distribución con destino, una vez por asociación.
 assert.equal(new Set(review.records.insulega.map(r=>r.employeeNumber)).size,new Set(allocated.map(r=>r.employeeNumber)).size);
 // INSUTACO: un registro por destino anual usado.
 assert.equal(review.records.insutaco.length,new Set(allocated.map(r=>r.mappingKey)).size);
 // Releer el INSUARTE y cotejarlo contra sí mismo: todo idéntico.
 const back=readGafFile(gafExportLayout(),'insuarte',createGafFile(review,'insuarte').bytes),cmp=compareGafInsuarte(review.records.insuarte,back);
 assert.equal(cmp.different,0);assert.equal(cmp.identical,cmp.mineCount);
});

test('sólo aprobada y vigente: pendiente, rechazada o con fuente cambiada no generan archivo',async()=>{
 for(const change of [d=>{d.proposal.status='pending';d.proposal.decision=null;},d=>{d.proposal.status='rejected';},d=>{d.sourceCurrent=false;}]){
  const d=await approved();change(d);await assert.rejects(prepareGafExport(d));}
 const d=await approved();d.allocation.rows[0].amount='1.00';await assert.rejects(prepareGafExport(d),'una distribución alterada no pasa la verificación');
});

test('importes negativos y grandes, como texto exacto; un separador en una referencia corta la descarga',async()=>{
 const d=await approved(31,s=>{s.group.snapshot.concepts.find(r=>r.nature==='remuneration').amount='9007199254740993.01';s.group.snapshot.concepts.find(r=>r.nature==='deduction').amount='-10.01';});
 const review=await prepareGafExport(d),text=review.files.find(f=>f.id==='insuarte').text;assert.ok(review.checks.every(c=>c.ok));
 assert.ok(review.records.insuarte.some(r=>exactCompare(decimal(r.amount),decimal('9007199254740993.01'))>=0),'sin pérdida de precisión');
 const layout=gafExportLayout();assert.throws(()=>formatGafFile(layout,'insutaco',[{budgetItemReference:'A;B'}]),/no admite/);assert.throws(()=>formatGafFile(layout,'insutaco',[{budgetItemReference:'A"B'}]));
 assert.ok(text.includes(';'));
});

test('cotejo: cuenta idénticos y cada motivo de diferencia por separado',()=>{
 const base={departmentCode:'1',conceptCode:'1',institutionalReference:'I-1',functionReference:'F-1',typeCode:'H',budgetItemReference:'P-1',supplierReference:'S',creditorReference:null,accountingAccountReference:null,bankConceptReference:null,bankMovementReference:null,netCreditorReference:null,indicatesNet:'N',employeeCount:2,amount:'100.00'};
 const mine=[base,{...base,conceptCode:'2',amount:'5.00'},{...base,conceptCode:'3'},{...base,conceptCode:'4',amount:'1.00',budgetItemReference:'P-2'}];
 const ref=[{...base,amount:'60.00',employeeCount:1},{...base,amount:'40.00',employeeCount:1},{...base,conceptCode:'2',amount:'5.01'},{...base,conceptCode:'4',amount:'1.00',budgetItemReference:'P-9'},{...base,conceptCode:'5'}];
 const c=compareGafInsuarte(mine,ref);
 assert.equal(c.identical,1,'el concepto 1 suma igual aunque la referencia lo parta en dos renglones');
 assert.equal(c.reasons.amount,1);assert.equal(c.reasons.budgetItemReference,1);assert.equal(c.reasons.only_mine,1);assert.equal(c.reasons.only_reference,1);assert.equal(c.different,4);
 for(const k of Object.keys(c.reasons))assert.ok(GAF_COMPARE_REASONS[k]);
});

test('núcleo: rechaza una fila sin destino aprobado (no hay pase parcial)',()=>{
 assert.throws(()=>gafRecords({period:'2026-08',liquidationType:'monthly',fiscalYear:'2026',rows:[{state:'needs_review',nature:'remuneration',destination:null}]}),/sin destino/);
 const r=gafRecords({period:'2026-08',liquidationType:'monthly',fiscalYear:'2026',rows:[{state:'auxiliary'}]});assert.equal(r.insuarte.length,0);assert.equal(r.auxiliaryCount,1);
});

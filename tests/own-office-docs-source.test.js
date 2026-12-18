// Fuente verificada de los documentos del expediente: emisión de recibos aprobada + sus cierres originales (todo sintético).
import test from 'node:test';import assert from 'node:assert/strict';
import {prepareOwnOfficeSource,trustedOwnOfficeSource,sameOwnOfficeSource} from '../assets/own-office-docs-source.js';
import {ownOfficePlanilla,ownOfficeInforme,ownOfficeSummary,ownOfficeConceptListing} from '../assets/own-office-docs-model.js';
import {ownOfficePlanillaPdf,ownOfficeInformePdf} from '../assets/own-office-docs-pdf.js';
import {officeEmission,officeHash} from './fixtures/own-office-docs-emission.js';
import {bankOutputFixture} from './fixtures/own-bank-output-synthetic.js';
import {decimal,exactAdd,rational,quantize} from '../assets/own-payroll-exact.js';

const sum=values=>quantize(values.reduce((t,v)=>exactAdd(t,decimal(v)),rational(0n)),{precision:2,mode:'exact'}).amount;
const pdfText=bytes=>[...Buffer.from(bytes).toString('latin1').matchAll(/<([a-f0-9]+)> Tj/gi)].map(m=>Buffer.from(m[1],'hex').toString('latin1'));

test('37 liquidaciones oficiales: cada documento concilia con los totales del cierre',async()=>{
 const emission=officeEmission({name:'full_population37'}),close=emission.closes[0].snapshot,source=await prepareOwnOfficeSource([emission]);
 assert.equal(source.records.length,close.employeeCount);assert.equal(source.complete,true);assert.deepEqual(source.coverage,[{period:close.period,type:close.liquidationType,closed:close.employeeCount,included:close.employeeCount}]);
 const planilla=ownOfficePlanilla(source),informe=ownOfficeInforme(source,{},{withTotal:true}),summary=ownOfficeSummary(source);
 assert.equal(planilla.totals.net,close.totals.net);assert.equal(planilla.totals.gross,close.totals.gross);assert.equal(planilla.totals.deduction,close.totals.deduction);
 assert.equal(sum(planilla.sheets.map(s=>s.totals.net)),close.totals.net);assert.equal(planilla.sheets.reduce((n,s)=>n+s.count,0),close.employeeCount);
 // Informe y resumen suman renglones: renglones + diferencia informada = total del cierre.
 const totals=informe.sheets.filter(s=>s.departmentCode===null);assert.equal(sum(totals.flatMap(s=>[s.net,s.closeDifferences.net])),close.totals.net);
 assert.equal(sum(totals.map(s=>s.gross)),close.lineTotals.gross);
 assert.equal(sum([summary.totals.withRetention,summary.totals.withoutRetention,summary.totals.family,summary.differences.gross]),close.totals.gross);
 assert.equal(informe.sheets.filter(s=>s.departmentCode!==null).reduce((n,s)=>n+s.count,0),close.employeeCount);
 assert.deepEqual([...new Set(source.records.map(r=>r.jurisdiction))].sort(),['42','55']);
 assert.ok(ownOfficePlanillaPdf(planilla).length>1000);assert.ok(ownOfficeInformePdf(informe).length>1000);
});
test('recibo v6: clase, estructura, ingreso, cuenta enmascarada, cantidades y días salen de los datos congelados',async()=>{
 const source=await prepareOwnOfficeSource([officeEmission()]),record=source.records[0];
 assert.deepEqual(record.facts,{workedDays:'14',category:'8 · Clase 8 sintética',positionStructure:'71000009 Estructura inventada',jobTitle:'Auxiliar sintético',startDate:'01/03/2019',account:'Banco sintético de prueba · Caja de ahorro · **********4321 · ARS'});
 assert.deepEqual(record.concepts[0].quantity,{text:'14 d',unit:'days',numerator:'14',denominator:'1'});assert.equal(record.concepts[1].quantity,null);
 assert.match(record.cuil,/^\d{11}$/);
 const text=pdfText(ownOfficePlanillaPdf(ownOfficePlanilla(source)));
 for(const expected of ['Días trabajados: 14','Est. presup. cargo: 71000009 Estructura inventada'])assert.ok(text.includes(expected),expected);
 assert.ok(text.join(' ').includes('**********4321'));assert.ok(!text.join(' ').includes(record.cuil),'la planilla no imprime el CUIL');
 assert.equal(ownOfficeSummary(source).rows.find(r=>r.code==='1').quantity,'14');
 // El concepto básico se puede indicar; si no tiene cantidad en días, no se inventa.
 assert.equal((await prepareOwnOfficeSource([officeEmission()],{daysConceptCode:'48'})).records[0].facts.workedDays,null);
});
test('sin datos congelados (recibo anterior a v6 o encuadre sin conservar) queda «sin dato»; no se lee nada actual',async()=>{
 for(const emission of [officeEmission({v6:false}),officeEmission({facts:{employment:false,destination:false}})]){
  const source=await prepareOwnOfficeSource([emission]),facts=source.records[0].facts;
  assert.deepEqual([facts.category,facts.positionStructure,facts.jobTitle,facts.startDate,facts.account],[null,null,null,null,null]);
  const text=pdfText(ownOfficePlanillaPdf(ownOfficePlanilla(source)));for(const expected of ['Clase: sin dato','Est. presup. cargo: sin dato','Cuenta: sin dato'])assert.ok(text.includes(expected),expected);
 }
 assert.equal((await prepareOwnOfficeSource([officeEmission({v6:false})])).records[0].facts.workedDays,null);
});
test('una emisión común de 35 recibos: todas las personas, cobertura completa y listado por concepto',async()=>{
 const f=bankOutputFixture(35),source=await prepareOwnOfficeSource([{batch:f.batch,closes:f.closes}]),close=f.closes[0].snapshot;
 assert.equal(source.records.length,35);assert.equal(ownOfficePlanilla(source).totals.net,close.totals.net);
 const code=source.records[0].concepts.find(c=>c.nature==='deduction').code,listing=ownOfficeConceptListing(source,{},[code]);
 assert.equal(listing.count,source.records.filter(r=>r.concepts.some(c=>c.code===code&&c.nature!=='auxiliary')).length);
 assert.equal(listing.total,sum(close.concepts.filter(c=>c.conceptCode===code&&c.nature!=='auxiliary').map(c=>c.amount)));
});
test('emisión parcial: la cobertura lo dice y los documentos quedan marcados',async()=>{
 const f=bankOutputFixture(35);f.batch.snapshot.records.length=30;f.batch.snapshot.recordCount=30;f.batch.snapshot.conceptCount=f.batch.snapshot.records.reduce((n,r)=>n+r.concepts.length,0);f.batch.snapshot.sources[0].selectedCount=30;f.batch.snapshotSha256=officeHash(f.batch.snapshot);
 const source=await prepareOwnOfficeSource([{batch:f.batch,closes:f.closes}]);
 assert.equal(source.complete,false);assert.deepEqual([source.coverage[0].closed,source.coverage[0].included],[35,30]);
 assert.ok(pdfText(ownOfficePlanillaPdf(ownOfficePlanilla(source))).some(t=>t.includes('FUENTE PARCIAL: 30 de las 35')));
});
test('sólo emisiones aprobadas y verificadas; repetir una emisión o una persona corta todo',async()=>{
 const emission=officeEmission();
 await assert.rejects(prepareOwnOfficeSource([emission,structuredClone(emission)]),/dos veces/);
 const prepared=officeEmission();prepared.batch.state='prepared';prepared.batch.review=null;await assert.rejects(prepareOwnOfficeSource([prepared]),/aprobada/);
 const changed=officeEmission();changed.batch.snapshot.records[0].name='Otra persona sintética';await assert.rejects(prepareOwnOfficeSource([changed]));
 const other=officeEmission();other.batch.id='90000000-0000-4000-8000-000000009999';await assert.rejects(prepareOwnOfficeSource([emission,other]),/dos de las emisiones/);
 await assert.rejects(prepareOwnOfficeSource([]),/al menos una emisión/);await assert.rejects(prepareOwnOfficeSource([{batch:emission.batch,closes:[]}]),/todos los cierres/);
});
test('la fuente verificada es la única que acepta la descarga, y es reproducible',async()=>{
 const a=await prepareOwnOfficeSource([officeEmission()]),b=await prepareOwnOfficeSource([officeEmission()]);
 assert.equal(trustedOwnOfficeSource(a),a);assert.ok(sameOwnOfficeSource(a,b));assert.throws(()=>trustedOwnOfficeSource(structuredClone(a)),/Volvé a revisar/);
 assert.ok(Object.isFrozen(a.records[0].facts));
});

// «Archivos para entidades» desde cierres propios: mismo TXT, byte por byte, que el camino de GRH. Datos sintéticos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {entityExportResponse,entityDiscountFile,entityDiscountLines,entityFileBytes,ENTITY_EXPORT_LAYOUT} from '../assets/entity-discount-export.js';
import {nativeRoster} from '../assets/native-roster-model.js';
import {verifiedOwnCloseDetail,verifiedOwnCloseReceipt,OWN_CLOSE_NOMINAL} from '../assets/own-payroll-close-model.js';
import {verifiedOwnReportCensus} from '../assets/own-payroll-report-census-model.js';
import {OWN_ENTITY_READ,OWN_ENTITY_ORIGIN,ownEntityParams,verifiedOwnEntitySource,ownEntityFile,ownEntitySourceUnchanged,trustedOwnEntitySource} from '../assets/own-entity-export-model.js';
import {entityInput,entityRoster,entityRow,ENTITY_PEOPLE} from './fixtures/own-entity-export-synthetic.js';
import {reportCensusFixture} from './fixtures/own-payroll-report-census-synthetic.js';

const PARAMS={period:'2026-08',type:'monthly'};
async function sourceOf(input,rosterValue=entityRoster(input),params=PARAMS){
 const detail=await verifiedOwnCloseDetail(input.details[0]),receipts=[];
 for(const r of input.receipts)receipts.push(await verifiedOwnCloseReceipt(r));
 const roster=nativeRoster(rosterValue);
 return {source:await verifiedOwnEntitySource(params,[detail],receipts,roster),detail,receipts,roster};
}
// La respuesta que daría payroll_entity_export_v1 (migración 223) para los mismos datos: una fila por renglón del
// concepto, importe con dos decimales, repartición del renglón, identidad única, y ORDER BY length(legajo), legajo, importe.
function grhEquivalent(input,roster,concept){
 const s=input.receipts[0].snapshot,people=new Map(roster.rows.map(r=>[r.contractId,r]));
 const rows=s.concepts.filter(c=>c.conceptCode===concept&&Number(c.amount)!==0).map(c=>{
  const e=s.employees.find(x=>x.contractId===c.contractId),p=people.get(c.contractId);
  return {legajo:e.employeeNumber,amount:c.amount,sector:e.departmentCode,contractMatches:1,dni:p.dni,name:p.name,jurisdiction:e.jurisdiction.code};
 }).sort((a,b)=>a.legajo.length-b.legajo.length||(a.legajo<b.legajo?-1:a.legajo>b.legajo?1:0)||(a.amount<b.amount?-1:a.amount>b.amount?1:0));
 return entityExportResponse({version:'payroll-entity-export.v1',found:true,datasetId:'3fbf3df3-2bad-4d92-ab96-f16fcdd253ac',date:'2026-08-31',period:2026,month:8,type:'M',concept,description:null,concepts:[],rows});
}

test('el cierre propio produce exactamente los mismos bytes que el camino de GRH con datos equivalentes',async()=>{
 const input=entityInput(),rosterValue=entityRoster(input),{source}=await sourceOf(input,rosterValue);
 for(const concept of ['638','210']){
  const own=ownEntityFile(source,concept),grh=entityDiscountFile(grhEquivalent(input,rosterValue,concept));
  assert.equal(own.canExport,true);assert.deepEqual(own.review,[]);
  assert.equal(own.name,grh.name);assert.deepEqual([...own.lines],[...grh.lines]);assert.equal(own.totalCents,grh.totalCents);
  const a=entityFileBytes(own),b=entityFileBytes(grh);
  assert.equal(Buffer.compare(Buffer.from(a),Buffer.from(b)),0,'bytes distintos para el concepto '+concept);
  assert.equal(a.length,own.lines.length*(ENTITY_EXPORT_LAYOUT.width+2));
 }
});

test('diseño posición por posición: relleno, corte del nombre, centavos, orden por legajo, CRLF y Windows-1252',async()=>{
 const input=entityInput(),{source}=await sourceOf(input),file=ownEntityFile(source,'638');
 assert.equal(file.origin,OWN_ENTITY_ORIGIN);assert.equal(file.name,'638 082026.txt');
 assert.deepEqual([...file.lines],[
  '42'+'1305'+'000005111224'+'Ñandú, Inés            '+' '+'9999999999'+'000000000000000638'+'202608',
  '55'+'2700'+'000020111223'+'PERSONA SINTÉTICA CON N'+' '+'0000000005'+'000000000000000638'+'202608',
  '42'+'1000'+'000020111222'+'MUÑOZ, DEMO ÁNGEL      '+' '+'0000123450'+'000000000000000638'+'202608',
 ]);
 assert.ok(file.lines.every(line=>line.length===76));
 const bytes=entityFileBytes(file);
 assert.equal(bytes.length,3*78);
 for(let i=0;i<3;i++)assert.deepEqual([...bytes.slice(i*78+76,i*78+78)],[13,10]);
 assert.equal(bytes[18],0xd1,'Ñ en Windows-1252');assert.equal(bytes[18+4],0xfa,'ú en Windows-1252');
 assert.ok(!bytes.includes(0xc3),'sin UTF-8');
 // Totales de control: cantidad, suma y renglones en cero que no van al archivo.
 assert.equal(file.rows,3);assert.equal(file.people,3);assert.equal(file.zeroRows,1);assert.equal(file.totalCents,'10000123454');
 assert.equal(file.jurisdictionFromRoster,0);assert.ok(Object.isFrozen(file)&&Object.isFrozen(file.lines));
});

test('el resumen por concepto da cantidad, personas y suma exacta; retenciones primero; auxiliares afuera',async()=>{
 const {source}=await sourceOf(entityInput());
 assert.equal(source.origin,'MUNICONTROL');assert.equal(source.groupCount,1);assert.equal(source.participantCount,4);assert.equal(source.reopenedCount,0);
 assert.deepEqual(source.concepts.map(c=>c.code),['210','638','100','110','120','310']);
 assert.deepEqual(source.concepts.find(c=>c.code==='638'),{code:'638',nature:'deduction',lines:3,people:3,total:'100001234.54',zeroRows:1});
 assert.deepEqual(source.concepts.find(c=>c.code==='120'),{code:'120',nature:'non_remuneration',lines:1,people:1,total:'20.00',zeroRows:3});
 assert.ok(!source.concepts.some(c=>c.code==='900'),'los auxiliares no se ofrecen');
 for(const c of source.concepts){const file=ownEntityFile(source,c.code);assert.equal(file.rows,c.lines);assert.equal(file.people,c.people);assert.equal((BigInt(file.totalCents)).toString(),c.total.replace('.','').replace(/^0+(?=\d)/,''));}
});

test('lo que no se puede escribir va a revisión y bloquea el archivo: nunca se adivina ni se recorta',async()=>{
 // Persona que ya no está en el padrón, legajo que cambió, repartición de 5 cifras e importe negativo.
 const input=entityInput(s=>{
  const [a,b,c]=s.employees;
  for(const r of s.concepts){if(r.contractId===b.contractId)r.departmentCode='13055';}
  b.departmentCode='13055';
  Object.assign(s.concepts.find(r=>r.contractId===c.contractId&&r.conceptCode==='638'),entityRow(c,'638','deduction','-5.00'));
  void a;
 });
 const full=entityRoster(input,i=>i===3?{legajo:'231'}:{});
 const rosterValue={...full,rows:full.rows.slice(1),total:3,people:3,counts:{...full.counts,active:3}};
 // el legajo 230 tiene el 638 en cero; para ver el legajo cambiado se usa el 210, que tienen los cuatro
 const {source}=await sourceOf(input,rosterValue);
 const file=ownEntityFile(source,'638');
 assert.equal(file.canExport,false);assert.equal(file.lines.length,0);
 assert.deepEqual(file.review.map(r=>[r.legajo,r.reasons.join('|')]).sort(),[
  ['1001','sin identidad'],['15','repartición inválida para 4 posiciones'],['7','importe negativo'],
 ].sort());
 assert.equal(file.rows,3);
 const other=ownEntityFile(source,'210');
 assert.equal(other.canExport,false);
 assert.ok(other.review.some(r=>r.legajo==='230'&&/el legajo del padrón actual \(231\) no coincide con el del cierre/.test(r.reasons[0])));
 assert.equal(other.lines.length+other.review.length,4);
});

test('jurisdicción: manda la que guardó el cierre; si no la guardó se toma la del padrón y se cuenta',async()=>{
 const input=entityInput(s=>{s.employees[0].jurisdiction={code:null,basis:'not_captured',sourceSha256:null};});
 const {source}=await sourceOf(input,entityRoster(input,i=>i===0?{jurisdictionCode:'55'}:i===2?{jurisdictionCode:'55'}:{}));
 const file=ownEntityFile(source,'638');
 assert.equal(file.canExport,true);assert.equal(file.jurisdictionFromRoster,1);
 assert.equal(file.lines[2].slice(0,2),'55','la del padrón, porque el cierre no la guardó');
 assert.equal(file.lines[0].slice(0,2),'42','la del cierre, aunque el padrón hoy diga 55');
 // Sin jurisdicción en el cierre ni en el padrón: a revisión.
 const none=await sourceOf(input,entityRoster(input,i=>i===0?{jurisdictionCode:null}:{}));
 const blocked=ownEntityFile(none.source,'638');
 assert.equal(blocked.canExport,false);assert.deepEqual(blocked.review.map(r=>[r.legajo,...r.reasons]),[['1001','sin jurisdicción']]);
});

test('un código de concepto que no entra en el diseño (cero a la izquierda) no se ofrece y se cuenta aparte',async()=>{
 const input=entityInput(s=>{s.concepts.push(entityRow(s.employees[0],'0450','deduction','3.00'));});
 const {source}=await sourceOf(input);
 assert.equal(source.unrepresentableConceptCount,1);
 assert.ok(!source.concepts.some(c=>c.code==='0450'||c.code==='450'));
 assert.throws(()=>ownEntityFile(source,'0450'),/Elegí el concepto/);
 assert.equal((await sourceOf(entityInput())).source.unrepresentableConceptCount,0);
});

test('la fuente sólo sale de cierres y padrón verificados y completos, del mes y tipo pedidos',async()=>{
 const input=entityInput(),{source,detail,receipts,roster}=await sourceOf(input);
 assert.throws(()=>ownEntityFile(structuredClone(source),'638'),/Volvé a buscar los cierres propios/);
 assert.throws(()=>ownEntityFile({...source},'638'),/Volvé a buscar/);
 assert.equal(trustedOwnEntitySource(source),source);
 assert.throws(()=>ownEntityFile(source,'999'),/no está en los cierres consultados/);
 assert.throws(()=>ownEntityFile(source,'0638'),/Elegí el concepto/);
 await assert.rejects(verifiedOwnEntitySource(PARAMS,[detail],receipts,entityRoster(input)),'padrón sin verificar');
 await assert.rejects(verifiedOwnEntitySource(PARAMS,[detail],[],roster),'faltan las fotos de cierre');
 await assert.rejects(verifiedOwnEntitySource(PARAMS,[detail,detail],receipts,roster),/parcial/);
 await assert.rejects(verifiedOwnEntitySource({period:'2026-09',type:'monthly'},[detail],receipts,roster));
 const filtered=nativeRoster(entityRoster(input,()=>({}),{filters:{search:'',status:'active',jurisdiction:'',organization:'',sector:'',agreement:''}}));
 await assert.rejects(verifiedOwnEntitySource(PARAMS,[detail],receipts,filtered),/completo, sin filtros/);
 for(const bad of [{period:'2026-13',type:'monthly'},{period:'2026-08',type:'x'},{period:'2026-08'},{period:'2026-08',type:'monthly',extra:1}])assert.throws(()=>ownEntityParams(bad),/Elegí el mes y el tipo/);
 assert.deepEqual(OWN_ENTITY_READ,OWN_CLOSE_NOMINAL,'mismos permisos que los demás informes de cierres propios');
});

test('control previo a cada archivo: cualquier cambio en cierres o padrón invalida la fuente',async()=>{
 const input=entityInput(),{source,detail,roster}=await sourceOf(input);
 assert.equal(ownEntitySourceUnchanged(source,detail,roster),true);
 const moved=structuredClone(input.details[0]);moved.stateVersion='c'.repeat(64);
 assert.equal(ownEntitySourceUnchanged(source,await verifiedOwnCloseDetail(moved),roster),false);
 assert.equal(ownEntitySourceUnchanged(source,detail,nativeRoster(entityRoster(input,()=>({}),{snapshot:'b'.repeat(64)}))),false);
 // Leído por el censo histórico, un control hecho por la revisión de cierres no lo reemplaza (y al revés).
 const census=await verifiedOwnReportCensus(reportCensusFixture({query:{from:'2026-08',types:['monthly']},details:input.details,receipts:input.receipts}));
 assert.equal(ownEntitySourceUnchanged(source,census,roster),false);
 const receipts=[];for(const r of input.receipts)receipts.push(await verifiedOwnCloseReceipt(r));
 const historical=await verifiedOwnEntitySource(PARAMS,[census],receipts,roster);
 assert.equal(historical.historical,true);assert.equal(ownEntitySourceUnchanged(historical,census,roster),true);
 assert.equal(ownEntitySourceUnchanged(historical,detail,roster),false);
 assert.deepEqual([...ownEntityFile(historical,'638').lines],[...ownEntityFile(source,'638').lines]);
});

test('el armador compartido valida igual para los dos orígenes',()=>{
 const row={legajo:'1',amount:'1.00',sector:'1',jurisdiction:'42',contractMatches:1,dni:'20111222',name:'DEMO'};
 assert.equal(entityDiscountLines({period:2026,month:8,concept:'638',rows:[row]}).lines.length,1);
 for(const bad of [{period:2026,month:13,concept:'638',rows:[]},{period:2026,month:8,concept:'0',rows:[]},{period:2026,month:8,concept:'638',rows:[{...row,amount:'1.0'}]},{period:2026,month:8,concept:'638',rows:[{...row,legajo:''}]}])
  assert.throws(()=>entityDiscountLines(bad),e=>e.code==='PAYROLL_ENTITY_EXPORT_INVALID');
 assert.equal(ENTITY_PEOPLE.length,4);
});

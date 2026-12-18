// Cajas asistenciales y canon a mutuales desde cierres propios. Datos, tarifas y cuentas inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import {manualSource} from './fixtures/own-manual-synthetic.js';
import {canonMonth,canonDetailWorkbook,canonNote,cajasMonth,cajasWorkbooks,CAJAS_ROWS,CANON_ENTITIES} from '../assets/own-manual-cajas.js';
import {unzipStored} from './fixtures/own-manual-unzip.js';

const PEOPLE=[
 {legajo:'1',jurisdiction:'42',monthly:[[1,'remuneration','1000.00'],[600,'deduction','110.00'],[601,'deduction','50.00'],[606,'deduction','3.00'],[650,'deduction','40.00'],[665,'deduction','200.00'],[616,'deduction','30.00'],[617,'deduction','20.00'],[670,'deduction','100.00'],[701,'employer_contribution','70.00'],[703,'employer_contribution','107.53']],
  supplementary:[[550,'non_remuneration','240.00'],[601,'deduction','12.00'],[701,'employer_contribution','16.80']]},
 {legajo:'2',jurisdiction:'42',monthly:[[1,'remuneration','800.00'],[600,'deduction','88.00'],[601,'deduction','40.00'],[665,'deduction','150.00'],[616,'deduction','25.00'],[701,'employer_contribution','56.00'],[703,'employer_contribution','86.02']]},
 {legajo:'3',jurisdiction:'55',monthly:[[1,'remuneration','600.00'],[600,'deduction','66.00'],[613,'deduction','12.00'],[601,'deduction','30.00'],[606,'deduction','3.00'],[665,'deduction','90.00'],[701,'employer_contribution','42.00'],[703,'employer_contribution','64.52']]},
];
// Tarifa inventada: 5,00 por registro, 17,00 fijo mensual, 2,00 por listado.
const TARIFF={perRecord:'5',fixedMonthly:'17,00',perListing:'2.00'};

test('canon por entidad calculado a mano',async()=>{
 const canon=canonMonth((await manualSource(PEOPLE)).source,TARIFF),by=Object.fromEntries(canon.entities.map(e=>[e.key,e]));
 // AMAS (665): 3 registros → 3×5 = 15 · fijo 17 · información 3×5 = 15 · 1 listado 2  →  49,00
 assert.equal(by.amas.records,3);assert.equal(by.amas.totalCents,4900n);
 // Sindicato (616, 617): 2 + 1 registros → 10 + 5 · fijo 17 · información 3×5 = 15 · 2 listados 4  →  51,00
 assert.deepEqual(by.sindicato_municipal.codes.map(c=>c.records),[2,1]);assert.equal(by.sindicato_municipal.totalCents,5100n);
 // AMSA (650, 651): sólo el 650 tuvo 1 registro → 5 · 17 · 5 · 1 listado 2  →  29,00
 assert.equal(by.amsa.listings,1);assert.equal(by.amsa.totalCents,2900n);
 // Sin registros en el mes: no paga nada (ni el fijo).
 assert.equal(by.club_junin.totalCents,0n);
 assert.equal(canon.totalCents,4900n+5100n+2900n);
 assert.throws(()=>canonMonth((null),TARIFF),/Volvé a buscar/);
});

test('detalle de lo retenido a mutuales y nota',async()=>{
 const canon=canonMonth((await manualSource(PEOPLE)).source,TARIFF),detail=canonDetailWorkbook(canon),note=canonNote(canon,{addressee:'Nombre Inventado',date:'26 de agosto de 2026'});
 assert.equal(detail.name,'DETALLE DE LO RETENIDO A MUTUALES 08.2026.xlsx');
 assert.match(unzipStored(detail.bytes)['xl/worksheets/sheet1.xml'],/<f>SUM\(D2:D14\)<\/f><v>129\.00<\/v>/);
 const doc=unzipStored(note.bytes)['word/document.xml'];
 assert.equal(note.name,'NOTA AGOSTO.docx');assert.equal(note.entityCount,3);
 assert.match(doc,/Código 665: se procesaron 03 registros a \$ 5,00 cada uno, el monto a ingresar \$ 15,00\./);
 assert.match(doc,/MONTO TOTAL A INGRESAR POR LOS COD\. 616 Y 617: \$ 51,00\./);assert.match(doc,/Por cada listado: \$ 2,00, monto a ingresar \$ 4,00\./);
 assert.match(doc,/ciento veintinueve con 00\/100/);assert.doesNotMatch(doc,/Club Junín:/);
});

test('planilla de Cajas: cada fila por jurisdicción y tipo, canon, depósitos, coparticipación y control',async()=>{
 const {source}=await manualSource(PEOPLE),canon=canonMonth(source,TARIFF),m=cajasMonth(source,{canon});
 const leaf=key=>m.rows.flatMap(r=>r.children??[r]).find(r=>r.key===key);
 assert.deepEqual([leaf('jubilacion').j42,leaf('jubilacion').j55],[19800n,7800n]);           // 110 + 88 · 66 + 12 (2 % docente)
 assert.deepEqual([leaf('osep_retenciones').j42,leaf('osep_retenciones').j42Other,leaf('osep_retenciones').j55],[9000n,1200n,3000n]);
 assert.deepEqual([leaf('amas').j42,leaf('amas').j55,leaf('amas').feeCents],[35000n,9000n,4900n]);
 assert.equal(leaf('osep_contribuciones').j42Other,1680n);
 // Control de integridad: todo lo retenido y aportado está en alguna fila y coincide con 996 + 990 de los cierres.
 assert.equal(m.canExport,true);assert.equal(m.control.differenceCents,0n);
 assert.equal(m.totals.total,m.control.retentionsCents+m.control.contributionsCents);
 assert.deepEqual(m.agents,{'42':2,'55':1});
 const [j42,j55]=cajasWorkbooks(m,{jubilacion:{account:'900000001',bank:''},amas:{account:'',bank:'TRANSFERENCIA INVENTADA'}});
 assert.equal(j42.name,'CAJAS ASISTENCIALES 08.2026- JUR.42.xlsx');assert.equal(j55.name,'CAJAS ASISTENCIALES 08.2026- JUR.55.xlsx');
 const files=unzipStored(j42.bytes);
 assert.deepEqual([...files['xl/workbook.xml'].matchAll(/<sheet name="([^"]+)"/g)].map(x=>x[1]),['AGOSTO 2026- GENERAL','AGOSTO 2026- JUR.42']);
 const general=files['xl/worksheets/sheet1.xml'];
 assert.match(general,/900000001/);assert.match(general,/TRANSFERENCIA INVENTADA/);
 // AMAS en la hoja general: 350 + 0 + 0 + 90 = 440 · canon −49 · a depositar 391
 assert.match(general,/665- AMAS<\/t><\/is><\/c><c r="D\d+" s="2"><v>350\.00<\/v><\/c><c r="E\d+" s="2"><v>0\.00<\/v><\/c><c r="F\d+" s="2"><v>0\.00<\/v><\/c><c r="G\d+" s="2"><v>90\.00<\/v><\/c><c r="H\d+" s="2"><f>SUM\(D\d+:G\d+\)<\/f><v>440\.00<\/v><\/c><c r="I\d+" s="2"><v>-49\.00<\/v><\/c><c r="J\d+" s="2"><v>391\.00<\/v>/);
 assert.match(general,/DIFERENCIA \(debe ser cero\).*<v>0\.00<\/v>/);assert.match(general,/cheque a nombre de Tesorería por: \(\$ 129,00\) ciento veintinueve con 00\/100/);
 // J42: a depositar = embargos 100 + gremios 75 − 51 + AMSA 40 − 29 + AMAS 350 − 49 = 436; J55: seguro mutual 3 + OSEP 30 + AMAS 90 + contrib. OSEP 42 = 165
 assert.equal(j42.depositCents,'43600');assert.equal(j55.depositCents,'16500');
 // Coparticipación J42: jubilación 198 + seguro mutual 3 + OSEP 90 + 12 + contrib. OSEP 126 + 16,80 + contrib. jub. 193,55 = 639,35
 assert.equal(j42.copartCents,'63935');assert.equal(j55.copartCents,String(7800+6452));
});

test('un concepto de retención sin fila bloquea la planilla y se informa cuál',async()=>{
 const people=structuredClone(PEOPLE);people[0].monthly.push([699,'deduction','7.00']);
 const m=cajasMonth((await manualSource(people)).source);
 assert.equal(m.canExport,false);assert.deepEqual(m.unmapped.map(u=>[u.code,u.cents]),[['699',700n]]);assert.equal(m.control.differenceCents,0n);
 assert.throws(()=>cajasWorkbooks(m),/concepto 699/);
});

test('configuración: ningún código repetido entre filas y toda entidad con canon tiene su fila',()=>{
 const leaves=CAJAS_ROWS.flatMap(r=>r.children??[r]),codes=leaves.flatMap(r=>r.codes);
 assert.equal(new Set(codes).size,codes.length);
 for(const entity of CANON_ENTITIES){const row=leaves.find(r=>r.fee===entity.key);assert.ok(row,entity.key);assert.ok(entity.codes.every(code=>row.codes.includes(code)));}
});

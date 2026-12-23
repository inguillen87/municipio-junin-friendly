// Embargos (609 / 670) desde cierres propios y el registro de embargos vigentes. Todo inventado: ninguna persona,
// juzgado, cuenta ni importe real.
import test from 'node:test';
import assert from 'node:assert/strict';
import {manualSource} from './fixtures/own-manual-synthetic.js';
import {parseEmbargoCsv,embargoRegister,embargoMonth,embargoCents,embargoCbuValid,embargoDecree484Limit,embargoRegisterTemplate,EMBARGO_COLUMNS} from '../assets/own-manual-embargos-model.js';
import {embargoWorkbook,embargoCbuWorkbook,embargoNote} from '../assets/own-manual-embargos-export.js';
import {unzipStored} from './fixtures/own-manual-unzip.js';

// Tres personas inventadas. La 101 tiene un embargo alimentario del 30 %, la 202 dos órdenes (25 % y 20 %), la 303 un
// embargo comercial de monto fijo. La 404 no tiene embargo.
const PEOPLE=[
 {legajo:'101',name:'PRUEBA, UNO',dni:'20000001',monthly:[[1,'remuneration','1000000.00'],[301,'non_remuneration','70000.00'],[306,'non_remuneration','3500.00'],
  [600,'deduction','110000.00'],[601,'deduction','50000.00'],[606,'deduction','3000.00'],[665,'deduction','20000.00'],[678,'deduction','13000.00'],[670,'deduction','324600.00'],[703,'employer_contribution','107530.00']]},
 {legajo:'202',name:'PRUEBA, DOS',dni:'20000002',monthly:[[1,'remuneration','800000.00'],[600,'deduction','88000.00'],[601,'deduction','40000.00'],[650,'deduction','4040.00'],[670,'deduction','302400.00']]},
 {legajo:'303',name:'PRUEBA, TRES',dni:'20000003',jurisdiction:'55',monthly:[[1,'remuneration','600000.00'],[600,'deduction','66000.00'],[609,'deduction','40000.00']]},
 {legajo:'404',name:'PRUEBA, CUATRO',dni:'20000004',monthly:[[1,'remuneration','500000.00'],[600,'deduction','55000.00']]},
];
const BASE={retro_mes:'',retro_importe:'',monto_fijo:'',porcentaje:'',asignaciones:'',sucursal:'0006',vencimiento:'10/02',cuota_mes_inicial:'2026-01',cuota_numero_inicial:'5',desde:'2026-01',hasta:'',cargo:'ana.carga',aprobo:'beto.aprueba',fecha_aprobacion:'2026-01-20'};
const ORDERS=[
 {...BASE,id:'A-1',legajo:'101',tipo:'alimentario',modalidad:'porcentaje',porcentaje:'30',asignaciones:'Hijos=301:50|Escolaridad=306|Ayuda escolar=10000,00',autos:'1111/2020',demandante:'DEMANDANTE UNO P/ ALIMENTOS',juzgado:'JUZGADO INVENTADO 1',beneficiario:'Beneficiaria Uno',cbu:'0110000600000000000017',cuenta:'0000000001'},
 {...BASE,id:'A-2',legajo:'202',tipo:'alimentario',modalidad:'porcentaje',porcentaje:'25',autos:'2222/2021',demandante:'DEMANDANTE DOS',juzgado:'JUZGADO INVENTADO 2',beneficiario:'Beneficiaria Dos',cbu:'0110000600000000000024',cuenta:'0000000002'},
 {...BASE,id:'A-3',legajo:'202',tipo:'alimentario',modalidad:'porcentaje',porcentaje:'20',autos:'3333/2022',demandante:'DEMANDANTE TRES',juzgado:'JUZGADO INVENTADO 2',beneficiario:'Beneficiaria Tres',cbu:'1910000100000000000031',cuenta:'0000000003'},
 {...BASE,id:'C-1',legajo:'303',tipo:'comercial',modalidad:'monto_fijo',monto_fijo:'40000,00',autos:'4444',demandante:'FINANCIERA INVENTADA S.A.',juzgado:'JUZGADO DE PAZ INVENTADO',beneficiario:'Financiera Inventada S.A.',cbu:'0720000700000000000048',cuenta:'0000000004',cuota_numero_inicial:'7'},
];
const csv=orders=>'﻿'+EMBARGO_COLUMNS.join(';')+'\r\n'+orders.map(o=>EMBARGO_COLUMNS.map(c=>/[;"]/.test(o[c]??'')?'"'+o[c].replaceAll('"','""')+'"':o[c]??'').join(';')).join('\r\n')+'\r\n';
const registerOf=orders=>embargoRegister(parseEmbargoCsv(csv(orders)));
const month=async(orders=ORDERS,settings={},people=PEOPLE)=>embargoMonth((await manualSource(people)).source,registerOf(orders),settings);

test('ejemplo calculado a mano: base, porcentaje, asignaciones y total por orden',async()=>{
 const m=await month(),by=Object.fromEntries(m.lines.map(l=>[l.order.id,l]));
 // Legajo 101 · remunerativo 1.000.000,00 · retenciones 520.600,00 (110.000 + 50.000 + 3.000 + 20.000 + 13.000 + 324.600)
 // Se restan: 520.600 − embargo 324.600 − voluntarios (665: 20.000 y 678: 13.000) = 163.000  →  base 837.000,00
 // 30 % = 251.100,00 · Hijos 50 % de 70.000 = 35.000 · Escolaridad 100 % de 3.500 · Ayuda fija 10.000  →  299.600,00
 assert.equal(by['A-1'].grossCents,100000000n);assert.equal(by['A-1'].subtractedCents,16300000n);assert.equal(by['A-1'].baseCents,83700000n);
 assert.equal(by['A-1'].percentCents,25110000n);assert.deepEqual(by['A-1'].items.map(i=>i.cents),[3500000n,350000n,1000000n]);assert.equal(by['A-1'].calculatedCents,29960000n);
 // Legajo 202 · 800.000 − (434.440 − 302.400 − 4.040 = 128.000) = 672.000  →  25 % = 168.000 · 20 % = 134.400  →  302.400,00
 assert.equal(by['A-2'].baseCents,67200000n);assert.equal(by['A-2'].calculatedCents,16800000n);assert.equal(by['A-3'].calculatedCents,13440000n);
 // Legajo 303 · monto fijo 40.000,00; cuota 7 en enero → 14 en agosto
 assert.equal(by['C-1'].calculatedCents,4000000n);assert.equal(by['C-1'].installment,14);assert.equal(by['A-1'].installment,12);
 assert.equal(m.totals.calculatedCents,29960000n+16800000n+13440000n+4000000n);
});

test('control contra la liquidación: con una sola orden se transfiere lo retenido y se avisa la diferencia',async()=>{
 const m=await month();
 // La liquidación retuvo 324.600,00 al legajo 101 y el registro calcula 299.600,00: diferencia de 25.000,00 a la vista.
 const c=m.controls.find(x=>x.legajo==='101');assert.equal(c.differenceCents,-2500000n);
 assert.ok(m.warnings.some(w=>/Legajo 101/.test(w)&&/25\.000,00/.test(w)));
 assert.equal(m.lines.find(l=>l.order.id==='A-1').payCents,32460000n);
 // Dos órdenes que suman exactamente lo retenido: sin aviso.
 assert.equal(m.controls.find(x=>x.legajo==='202').differenceCents,0n);
 assert.equal(m.canPay,true);assert.equal(m.totals.payCents,m.totals.withheldCents);
});

test('no se puede pagar: retención sin orden, órdenes que no suman, falta de segunda aprobación, legajo sin cierre',async()=>{
 let m=await month(ORDERS.filter(o=>o.id!=='C-1'));
 assert.equal(m.canPay,false);assert.ok(m.blockers.some(b=>/Legajo 303/.test(b)&&/no hay una orden vigente/.test(b)));
 m=await month(ORDERS.map(o=>o.id==='A-3'?{...o,porcentaje:'10'}:o));
 assert.equal(m.canPay,false);assert.ok(m.blockers.some(b=>/Legajo 202/.test(b)&&/2 órdenes/.test(b)));
 m=await month(ORDERS.map(o=>o.id==='A-2'?{...o,aprobo:'Ana.Carga'}:o));
 assert.equal(m.canPay,false);assert.ok(m.blockers.some(b=>/A-2/.test(b)&&/segunda persona/.test(b)));
 m=await month([...ORDERS,{...ORDERS[0],id:'A-9',legajo:'999',cbu:'0110000600000000000017'}]);
 assert.equal(m.canPay,false);assert.ok(m.blockers.some(b=>/999/.test(b)&&/no tiene liquidación cerrada/.test(b)));
 assert.throws(()=>embargoCbuWorkbook(m),/no se genera con pendientes/);assert.throws(()=>embargoNote(m,'alimentario'),/no se genera con pendientes/);
});

test('regla alternativa «sólo descuentos de ley» y vigencia de las órdenes',async()=>{
 const m=await month(ORDERS,{baseRule:'solo_ley'}),a1=m.lines.find(l=>l.order.id==='A-1');
 // Sólo 600 + 601 + 606 = 163.000: en este ejemplo coincide con la otra regla porque no hay otros descuentos.
 assert.equal(a1.subtractedCents,16300000n);
 const expired=await month(ORDERS.map(o=>o.id==='C-1'?{...o,hasta:'2026-07'}:o));
 assert.equal(expired.inactiveOrders,1);assert.ok(expired.blockers.some(b=>/Legajo 303/.test(b)));
});

test('registro: errores en castellano con la fila, sin descartar nada en silencio',()=>{
 const r=registerOf([{...ORDERS[0],cbu:'0110000600000000000018'},{...ORDERS[1],porcentaje:'130'},{...ORDERS[2],id:'A-2'},{...ORDERS[3],modalidad:'cuotas'}]);
 assert.equal(r.orders.length,1);assert.equal(r.problems.length,3);
 assert.ok(r.problems[0].issues.some(i=>/CBU/.test(i)));assert.ok(r.problems[1].issues.some(i=>/porcentaje/.test(i)));assert.ok(r.problems[2].issues.some(i=>/modalidad/.test(i)));
 assert.throws(()=>parseEmbargoCsv('id;legajo\r\n1;2\r\n'),/faltan columnas/);
 const template=embargoRegister(parseEmbargoCsv(embargoRegisterTemplate()));assert.equal(template.problems.length,0);assert.equal(template.orders[0].approved,true);
 assert.equal(embargoCents('1234,5'),123450n);assert.equal(embargoCents('1.234,50'),null);assert.equal(embargoCbuValid('0110000600000000000017'),true);
});

test('Decreto 484/87: máximo embargable comercial sobre lo que excede el salario mínimo (control informativo)',async()=>{
 // SMVM inventado de 300.000,00. Sueldo 500.000 (no supera el doble): 10 % de 200.000 = 20.000. Sueldo 700.000: 20 % de 400.000 = 80.000.
 assert.equal(embargoDecree484Limit(50000000n,30000000n),2000000n);assert.equal(embargoDecree484Limit(70000000n,30000000n),8000000n);assert.equal(embargoDecree484Limit(30000000n,30000000n),0n);
 const m=await month(ORDERS,{minimumWageCents:'40000000'});
 // Legajo 303: bruto 600.000, SMVM 400.000 → no supera el doble → 10 % de 200.000 = 20.000 < 40.000 retenidos: aviso.
 assert.ok(m.warnings.some(w=>/C-1/.test(w)&&/484\/87/.test(w)));assert.equal(m.canPay,true);
});

test('planilla Excel: una hoja por persona, fórmulas con su valor, totales y control que cierran',async()=>{
 const m=await month(),book=embargoWorkbook(m),files=unzipStored(book.bytes);
 assert.equal(book.name,'PLANILLA DE AGENTES CON EMBARGOS 08.2026.xlsx');
 const workbook=files['xl/workbook.xml'];
 assert.deepEqual([...workbook.matchAll(/<sheet name="([^"]+)"/g)].map(x=>x[1]),['EMBARGOS DE MONTO FIJO','PRUEBA DOS 202','PRUEBA UNO 101','TOTALES','CONTROL']);
 const one=files['xl/worksheets/sheet3.xml'];
 assert.match(one,/<c r="B3" s="2"><f>ROUND\(E4\*3000\/10000,2\)<\/f><v>251100\.00<\/v><\/c>/);
 assert.match(one,/<c r="E4" s="3"><f>E2-E3<\/f><v>837000\.00<\/v><\/c>/);
 assert.match(one,/<c r="B7" s="3"><f>SUM\(B3:B6\)<\/f><v>299600\.00<\/v><\/c>/);
 const two=files['xl/worksheets/sheet2.xml'];assert.match(two,/<f>B5\+B12<\/f><v>302400\.00<\/v>/);
 const totals=files['xl/worksheets/sheet4.xml'];
 assert.match(totals,/<c r="B6" s="3"><f>B4\+B5<\/f><v>642000\.00<\/v><\/c>/);assert.match(totals,/<c r="B8" s="3"><f>B6-B7<\/f><v>-25000\.00<\/v><\/c>/);
 assert.equal(book.totalCents,'64200000');
});

test('listado de CBU por jurisdicción y notas: totales iguales a lo retenido',async()=>{
 const m=await month(),cbu=embargoCbuWorkbook(m),files=unzipStored(cbu.bytes);
 assert.deepEqual([...files['xl/workbook.xml'].matchAll(/<sheet name="([^"]+)"/g)].map(x=>x[1]),['EMBARGOS JUR.42 08.2026','EMBARGOS JUR.55 08.2026','TOTAL GENERAL']);
 assert.equal(cbu.transferCount,4);assert.equal(cbu.totalCents,'66700000');
 assert.match(files['xl/worksheets/sheet1.xml'],/0110000600000000000017/);assert.match(files['xl/worksheets/sheet1.xml'],/<f>SUM\(F2:F4\)<\/f><v>627000\.00<\/v>/);
 const family=embargoNote(m,'alimentario'),doc=unzipStored(family.bytes)['word/document.xml'];
 assert.equal(family.name,'08- Agosto embargos de familia.docx');assert.equal(family.count,3);
 assert.match(doc,/EMBARGO SOBRE REMUNERACIÓN – DE FAMILIA – AGOSTO DE 2026/);assert.match(doc,/20\.000\.001/);assert.match(doc,/\$ 324\.600,00/);assert.match(doc,/JUZGADO INVENTADO 2/);
 const commercial=embargoNote(m,'comercial');assert.equal(commercial.name,'08- Agosto embargos comerciales.docx');assert.match(unzipStored(commercial.bytes)['word/document.xml'],/>14</);
});

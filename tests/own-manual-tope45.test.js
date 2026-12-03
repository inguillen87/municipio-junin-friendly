// Control del tope de descuentos (45 %). Datos inventados.
import test from 'node:test';
import assert from 'node:assert/strict';
import {manualSource} from './fixtures/own-manual-synthetic.js';
import {topeControl,topeWorkbook,topeDecimal} from '../assets/own-manual-tope45.js';
import {unzipStored} from './fixtures/own-manual-unzip.js';

const PEOPLE=[
 // 993 = 1.000.000,00 → ley 165.000 → subtotal 835.000 → 45 % = 375.750 → máximo 540.750,00
 // retenido 600.000,00 → excedido en 59.250,00; sin el embargo (100.000) quedaría en 500.000: no excede.
 {legajo:'10',name:'INVENTADA, ANA',monthly:[[1,'remuneration','1000000.00'],[600,'deduction','110000.00'],[601,'deduction','55000.00'],[665,'deduction','335000.00'],[670,'deduction','100000.00']]},
 // 993 = 333.333,33 → máximo 180.249,998… ; retenido 180.250,00 → excedido por menos de un centavo (no se redondea a favor).
 {legajo:'20',name:'INVENTADO, BETO',monthly:[[1,'remuneration','333333.33'],[600,'deduction','36666.67'],[678,'deduction','143583.33']]},
 // Holgado: 500.000 → máximo 270.375; retenido 82.500.
 {legajo:'30',name:'INVENTADA, CARLA',monthly:[[1,'remuneration','500000.00'],[301,'non_remuneration','35000.00'],[600,'deduction','55000.00'],[601,'deduction','27500.00']]},
 // Sólo cobró una suplementaria: no entra en el control de la mensual.
 {legajo:'40',name:'INVENTADO, DARÍO',supplementary:[[1,'remuneration','100000.00'],[600,'deduction','90000.00']]},
];

test('fórmulas de la planilla reproducidas a mano y orden por diferencia',async()=>{
 const c=topeControl((await manualSource(PEOPLE)).source);
 assert.equal(c.count,3);assert.deepEqual(c.rows.map(r=>r.legajo),['10','20','30']);
 const ana=c.rows[0];
 assert.equal(topeDecimal(ana.legalUnits),'165000.000000');assert.equal(topeDecimal(ana.subtotalUnits),'835000.000000');assert.equal(topeDecimal(ana.capUnits),'375750.000000');
 assert.equal(topeDecimal(ana.maximumUnits),'540750.000000');assert.equal(topeDecimal(ana.differenceUnits),'-59250.000000');
 assert.equal(ana.exceeded,true);assert.equal(ana.judicialCents,10000000n);assert.equal(ana.exceededWithoutJudicial,false);
 assert.deepEqual(ana.deductions.map(d=>[d.code,d.kind]),[['600','ley'],['601','ley'],['665','voluntario'],['670','judicial']]);
 // 333.333,33 × 0,54075 = 180.249,99819…: excede por 0,0018 y se informa excedido (sin redondear a favor de nadie).
 const beto=c.rows[1];assert.equal(topeDecimal(beto.maximumUnits),'180249.998198');assert.equal(beto.exceeded,true);assert.equal(beto.exceededWithoutJudicial,true);
 assert.equal(c.rows[2].exceeded,false);assert.equal(topeDecimal(c.rows[2].differenceUnits),'187875.000000');
 assert.equal(c.exceededCount,2);assert.equal(c.exceededWithoutJudicialCount,1);
});

test('no es un tope: muestra los excedidos y el recorte sugerido sobre descuentos voluntarios, sin tocar embargos ni ley',async()=>{
 const c=topeControl((await manualSource(PEOPLE)).source),[ana,beto,carla]=c.rows;
 // Ana: exceso 59.250,00 · voluntario 665 = 335.000,00 → recorte sugerido 59.250,00, no queda exceso. Embargo 100.000 y ley 165.000 intactos.
 assert.deepEqual([ana.excessCents,ana.voluntaryCents,ana.legalRealCents,ana.judicialCents,ana.suggestedCutCents,ana.remainingExcessCents],[5925000n,33500000n,16500000n,10000000n,5925000n,0n]);
 // Beto: excede por 0,0018 → al centavo, hacia arriba: 0,01. Descuentos de ley reales 36.666,67 (la referencia del 16,5 % da 55.000,00).
 assert.deepEqual([beto.excessCents,beto.voluntaryCents,beto.legalRealCents,beto.suggestedCutCents,beto.remainingExcessCents],[1n,14358333n,3666667n,1n,0n]);
 assert.equal(carla.excessCents,undefined);
 assert.deepEqual([c.suggestedCutCount,c.resolvableCount,c.suggestedCutCents,c.remainingExcessCents],[2,2,5925001n,0n]);
 // Excedido sólo por embargo y ley: no hay nada voluntario para bajar; el exceso queda y se informa.
 // 993 = 100.000 → referencia 54.075,00; retenido 11.000 + 5.000 + 60.000 = 76.000 → exceso 21.925,00.
 const judicial=topeControl((await manualSource([{legajo:'50',name:'INVENTADO, EMBARGO',monthly:[[1,'remuneration','100000.00'],[600,'deduction','11000.00'],[601,'deduction','5000.00'],[670,'deduction','60000.00']]}])).source),row=judicial.rows[0];
 assert.deepEqual([row.excessCents,row.voluntaryCents,row.suggestedCutCents,row.remainingExcessCents,row.exceededWithoutJudicial],[2192500n,0n,0n,2192500n,false]);
 assert.deepEqual([judicial.suggestedCutCount,judicial.resolvableCount],[0,0]);
 // Voluntarios que no alcanzan: se sugiere bajar todos y se dice cuánto exceso queda.
 // 993 = 100.000 → referencia 54.075,00; retenido 16.000 (ley) + 50.000 (embargo) + 10.000 (voluntario) = 76.000 → exceso 21.925,00 → recorte 10.000,00, quedan 11.925,00.
 const short=topeControl((await manualSource([{legajo:'60',name:'INVENTADA, MIXTA',monthly:[[1,'remuneration','100000.00'],[600,'deduction','16000.00'],[609,'deduction','50000.00'],[650,'deduction','10000.00']]}])).source).rows[0];
 assert.deepEqual([short.suggestedCutCents,short.remainingExcessCents],[1000000n,1192500n]);
});

test('porcentajes como parámetro y tipos de liquidación',async()=>{
 const {source}=await manualSource(PEOPLE);
 const c=topeControl(source,{legalRate:'17',capRate:'40',types:['monthly','supplementary']});
 assert.equal(c.count,4);
 // 100.000 → ley 17.000 → 40 % de 83.000 = 33.200 → máximo 50.200; retenido 90.000 → −39.800
 assert.equal(topeDecimal(c.rows.find(r=>r.legajo==='40').differenceUnits),'-39800.000000');
 assert.throws(()=>topeControl(source,{capRate:'cuarenta'}),/no es válido/);
 assert.throws(()=>topeControl(source,{types:['sac']}),/No hay legajos/);
});

test('Excel: mismas columnas y fórmulas que la planilla, más la hoja de excedidos',async()=>{
 const book=topeWorkbook(topeControl((await manualSource(PEOPLE)).source)),files=unzipStored(book.bytes);
 assert.equal(book.name,'TOPE 45 08.2026.xlsx');assert.equal(book.rowCount,3);assert.equal(book.exceededCount,2);
 assert.deepEqual([...files['xl/workbook.xml'].matchAll(/<sheet name="([^"]+)"/g)].map(x=>x[1]),['rrhh','EXCEDIDOS','RECORTE SUGERIDO','PARAMETROS']);
 const sheet=files['xl/worksheets/sheet1.xml'];
 assert.match(sheet,/<c r="E2" s="2"><f>D2\*0\.165<\/f><v>165000\.000000<\/v><\/c><c r="F2" s="2"><f>D2-E2<\/f><v>835000\.000000<\/v><\/c><c r="G2" s="2"><f>F2\*0\.45<\/f><v>375750\.000000<\/v><\/c><c r="H2" s="2"><f>E2\+G2<\/f><v>540750\.000000<\/v><\/c><c r="I2" s="2"><v>600000\.00<\/v><\/c><c r="J2" s="2"><f>H2-I2<\/f><v>-59250\.000000<\/v><\/c>/);
 assert.match(files['xl/worksheets/sheet2.xml'],/Excedidos: 2\. Siguen excedidos sin contar embargos judiciales: 1\./);assert.match(files['xl/worksheets/sheet2.xml'],/LEGAJOS QUE SUPERAN LA REFERENCIA DEL 45%/);
 const cut=files['xl/worksheets/sheet3.xml'];
 assert.match(cut,/Excedidos: 2\. Con algún descuento voluntario para bajar: 2\. Volverían a la referencia bajando sólo voluntarios: 2\. No se tocan embargos ni descuentos de ley\. MuniControl no recorta nada/);
 assert.match(cut,/<c r="C4"[^>]*><v>59250\.00<\/v><\/c><c r="D4"[^>]*><v>100000\.00<\/v><\/c><c r="E4"[^>]*><v>165000\.00<\/v><\/c><c r="F4"[^>]*><v>165000\.000000<\/v><\/c><c r="G4"[^>]*><v>335000\.00<\/v><\/c><c r="H4"[^>]*><v>59250\.00<\/v><\/c><c r="I4"[^>]*><v>0\.00<\/v>/);
 assert.match(cut,/665: 335000,00/);assert.match(cut,/Decisión \(recortado: concepto \/ revisado, queda igual\)/);assert.match(cut,/<f>SUM\(H4:H5\)<\/f><v>59250\.01<\/v>/);
 const parameters=files['xl/worksheets/sheet4.xml'];
 assert.match(parameters,/Revisión manual de la oficina antes de cerrar la mensual\. No es un tope: ni GRH ni MuniControl recortan descuentos\./);assert.match(parameters,/No se encontró la ordenanza o decreto municipal que fije el 45%/);assert.match(parameters,/Cuentan en lo retenido pero no se recortan\./);
});

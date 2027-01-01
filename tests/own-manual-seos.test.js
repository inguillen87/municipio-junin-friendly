// SEOS / Jardines Maternales: planilla de apoyo de la preliquidación, declaración jurada de descargo y nota.
// Datos enteramente inventados; cada total está calculado a mano en el comentario.
import test from 'node:test';
import assert from 'node:assert/strict';
import {manualSource} from './fixtures/own-manual-synthetic.js';
import {seosMonth,seosInstitutions,seosPreliquidacionWorkbook,seosDeclarationInputs,seosDeclarationWorkbook,seosNote,seosCargosWorkbook,SEOS_COLUMNS} from '../assets/own-manual-seos.js';
import {unzipStored} from './fixtures/own-manual-unzip.js';

const PEOPLE=[
 // Docente A (jardín rep. 17): clase 1000 + estado docente 200 = 1200; antigüedad 50 % = 600; arraigo 20 % de 1800 = 360;
 // presentismo 100; radio 50; ítem aula 180 → remunerativo 2.490,00. No rem: garantía prov. 300 + hijos 80 + hijo c/disc. 40.
 {legajo:'501',name:'ALFA, INVENTADA',sector:'17',jurisdiction:'55',startDate:'2015-03-02',
  monthly:[[1,'remuneration','1000.00'],[19,'remuneration','200.00'],[47,'remuneration','600.00'],[90,'remuneration','360.00'],[144,'remuneration','100.00'],[30,'remuneration','50.00'],[70,'remuneration','180.00'],
   [195,'non_remuneration','300.00'],[301,'non_remuneration','80.00'],[302,'non_remuneration','40.00'],[600,'deduction','273.90'],[701,'employer_contribution','174.30'],[703,'employer_contribution','267.68']],
  // Una suplementaria del mes: entra en la rendición, no en la preliquidación.
  supplementary:[[1,'remuneration','100.00'],[703,'employer_contribution','10.75']]},
 // Docente B (rep. 18): clase 800 + adic. directivo 150 + un remunerativo sin columna (código 55) 25 → 975,00; no rem jornada completa 60.
 {legajo:'502',name:'BETA, INVENTADA',sector:'18',jurisdiction:'55',monthly:[[1,'remuneration','800.00'],[79,'remuneration','150.00'],[55,'remuneration','25.00'],[169,'non_remuneration','60.00'],[701,'employer_contribution','68.25'],[703,'employer_contribution','104.81']]},
 // Jurisdicción 55 sin remunerativo en el mes: no va a la planilla y se informa.
 {legajo:'503',name:'GAMA, INVENTADA',sector:'18',jurisdiction:'55',monthly:[[600,'deduction','0.00']]},
 // Jurisdicción 42: no es SEOS.
 {legajo:'9',name:'OTRO, INVENTADO',sector:'1',monthly:[[1,'remuneration','5000.00'],[703,'employer_contribution','537.50']]},
];

test('SEOS: cada columna es un concepto de la mensual; porcentajes deducidos; nada se pierde',async()=>{
 const {source}=await manualSource(PEOPLE),{map,problems}=seosInstitutions('17;44;Jardín Inventado Uno\n\n18;45;Jardín Inventado Dos');
 assert.deepEqual(problems,[]);assert.equal(seosInstitutions('x;1;a\n17;44;b\n17;45;c').problems.length,2);
 const m=seosMonth(source,{institutions:map}),[a,b]=m.rows;
 assert.equal(m.rows.length,2);assert.deepEqual(m.skippedLegajos,['503']);assert.equal(m.staffCount,3);assert.deepEqual(m.missingInstitutions,[]);assert.equal(m.canExport,true);
 assert.equal(a.legajo,'501');assert.equal(a.institution.number,'44');
 assert.deepEqual([a.values.clase,a.values.estadoDocente,a.values.antiguedad,a.values.arraigo,a.values.presentismo,a.values.radio,a.values.itemAula],[100000n,20000n,60000n,36000n,10000n,5000n,18000n]);
 // % antigüedad = 600 / 1200 = 50; % arraigo = 360 / 1800 = 20 (en centésimas de punto).
 assert.equal(a.antiguedadRate,5000n);assert.equal(a.arraigoRate,2000n);assert.equal(b.antiguedadRate,null);
 assert.deepEqual([a.remCents,a.otherRem,a.values.garantiaProvincial,a.values.asignacionHijos,a.otherFamily,a.otherNonRem,a.nonRemCents,a.totalCents],[249000n,0n,30000n,8000n,4000n,0n,42000n,291000n]);
 // B: 800 + 150 mapeados; los 25 del código 55 van a «otros remunerativos»: 975,00 en total.
 assert.deepEqual([b.remCents,b.otherRem,b.values.directivo,b.values.jornadaCompleta,b.totalCents],[97500n,2500n,15000n,6000n,103500n]);
 // Resumen de aporte (mensual): haberes 2490 + 975 = 3465; contrib. jub. 267,68 + 104,81 = 372,49; obra social 174,30 + 68,25 = 242,55.
 assert.deepEqual([m.summary.haberes,m.summary.pension,m.summary.health,m.summary.family,m.summary.garantiaProvincial,m.summary.jornadaCompleta],[346500n,37249n,24255n,12000n,30000n,6000n]);
 // Rendición (todas las liquidaciones): haberes 3465 + 100 = 3565; contrib. jub. 372,49 + 10,75 = 383,24.
 assert.deepEqual([m.applied.haberes,m.applied.pension,m.applied.health,m.applied.asignaciones,m.applied.garantiaProvincial,m.applied.jornadaCompleta,m.applied.otrosNoRem],[356500n,38324n,24255n,12000n,30000n,6000n,0n]);
 for(const column of SEOS_COLUMNS)assert.ok(column.codes.length>=1&&['haberes','remunerativo','noRemunerativo'].includes(column.group));
 const book=seosPreliquidacionWorkbook(m),sheet=unzipStored(book.bytes)['xl/worksheets/sheet1.xml'];
 assert.equal(book.name,'PRELIQUIDACION SEOS AGOSTO 2026 - planilla de apoyo.xlsx');assert.equal(book.rowCount,2);assert.equal(book.totalCents,'394500');
 // Total aporte = 3465 + 372,49 + 242,55 + 120 + 300 + 60 + 0 = 4.560,04
 assert.equal(book.aporteCents,'456004');assert.match(sheet,/<f>SUM\(E11:E17\)<\/f><v>4560\.04<\/v>/);
 assert.match(sheet,/<v>50<\/v>/);assert.match(sheet,/Jardín Inventado Uno/);assert.match(sheet,/sin remunerativo en la mensual[^<]*503/);
 // Total de la columna «ASIGNAC. CLASE» (J): 1000 + 800.
 assert.match(sheet,/<f>SUM\(J6:J7\)<\/f><v>1800\.00<\/v>/);
});

test('SEOS: declaración jurada de descargo calculada a mano, con y sin ART en el subtotal',async()=>{
 const m=seosMonth((await manualSource(PEOPLE)).source);
 assert.deepEqual(m.missingInstitutions,['17','18']);
 assert.throws(()=>seosDeclarationInputs({received:''}),/aporte estatal recibido/);assert.throws(()=>seosDeclarationInputs({received:'12,345'}),/aporte recibido/);
 const inputs=seosDeclarationInputs({received:'3000,00\n2000.50',previousBalance:'10',art:'150,25'});
 assert.deepEqual([inputs.received,inputs.previousBalance,inputs.art,inputs.returned],[[300000n,200050n],1000n,15025n,0n]);
 // (A) = 3565 + 300 + 120 + 60 + 0 = 4.045,00. (B) = 383,24 + 242,55 + 10,00 = 635,79. Total 4.680,79. Recibido 5.000,50 → saldo 319,71.
 const book=seosDeclarationWorkbook(m,inputs,{percent:'100'}),sheet=unzipStored(book.bytes)['xl/worksheets/sheet1.xml'];
 assert.deepEqual([book.receivedCents,book.appliedCents,book.balanceCents],['500050','468079','31971']);
 assert.match(sheet,/<c r="G16" s="2"><f>3000\.00\+2000\.50<\/f><v>5000\.50<\/v>/);assert.match(sheet,/<c r="F29" s="3"><f>SUM\(F21:F28\)<\/f><v>4045\.00<\/v>/);
 assert.match(sheet,/<c r="F34" s="3"><f>SUM\(F30:F32\)<\/f><v>635\.79<\/v>/);assert.match(sheet,/<c r="G35" s="3"><f>F29\+F34<\/f><v>4680\.79<\/v>/);assert.match(sheet,/<c r="G37" s="3"><f>G18-G35<\/f><v>319\.71<\/v>/);
 assert.match(sheet,/<c r="F33" s="2"><v>150\.25<\/v>/);assert.match(sheet,/DE  DESCARGO  DE  APORTE  ESTATAL/);
 // Con ART dentro del subtotal: (B) = 635,79 + 150,25 = 786,04; saldo 5.000,50 − 4.831,04 = 169,46.
 const withArt=seosDeclarationWorkbook(m,inputs,{artInSubtotal:true});
 assert.equal(withArt.balanceCents,'16946');assert.match(unzipStored(withArt.bytes)['xl/worksheets/sheet1.xml'],/<f>SUM\(F30:F33\)<\/f><v>786\.04<\/v>/);
 assert.throws(()=>seosDeclarationWorkbook(m,{received:[1n]}),/aporte recibido/);
 const note=unzipStored(seosNote(m,{date:'5 de septiembre de 2026',signature:['Firma Inventada']}).bytes)['word/document.xml'];
 assert.match(note,/RENDICIÓN DE AGOSTO DE 2026/);assert.match(note,/Dirección de Educación Privada/);assert.match(note,/\$ 4\.670,79/);
 const cargos=seosCargosWorkbook(m),files=unzipStored(cargos.bytes);assert.equal(cargos.sheetCount,2);
 assert.match(files['xl/workbook.xml'],/<sheet name="17- JARDIN"/);assert.match(files['xl/worksheets/sheet2.xml'],/BETA, INVENTADA/);assert.doesNotMatch(files['xl/worksheets/sheet2.xml'],/GAMA/);
});

test('SEOS: sin jurisdicción 55 o sin CUIL no se arma nada',async()=>{
 const none=seosMonth((await manualSource([PEOPLE[3]])).source);
 assert.equal(none.canExport,false);assert.match(none.problems[0],/jurisdicción 55/);assert.throws(()=>seosPreliquidacionWorkbook(none),/jurisdicción 55/);
 assert.throws(()=>seosMonth(null),/Volvé a buscar/);
});

// ART (resumen, nota y planilla nominal) y planilla informativa para el Gobierno de Mendoza. Todo inventado.
import test from 'node:test';
import assert from 'node:assert/strict';
import {manualSource} from './fixtures/own-manual-synthetic.js';
import {artSummary,artSummaryWorkbook,artNote,artNominalWorkbook} from '../assets/own-manual-art.js';
import {gobiernoMonth,gobiernoWorkbook} from '../assets/own-manual-casa-gobierno.js';
import {manualAmountInWords} from '../assets/own-manual-docx.js';
import {unzipStored} from './fixtures/own-manual-unzip.js';

const PEOPLE=[
 // Repartición 1 (ejecutivo permanente): masa 1000 + 100 = 1.100,00
 {legajo:'1',name:'UNO, INVENTADO',dni:'05111224',cuil:'20051112246',sector:'1',startDate:'2001-02-03',birthDate:'1970-12-31',
  monthly:[[1,'remuneration','1000.00'],[301,'non_remuneration','100.00'],[550,'non_remuneration','50.00'],[600,'deduction','110.00'],[601,'deduction','53.00'],[606,'deduction','3.00'],[701,'employer_contribution','73.50'],[703,'employer_contribution','107.53']],
  supplementary:[[550,'non_remuneration','240.00'],[601,'deduction','12.00'],[701,'employer_contribution','16.80']]},
 // Repartición 4 (temporario)
 {legajo:'2',name:'DOS, INVENTADA',sector:'4',monthly:[[1,'remuneration','800.00'],[600,'deduction','88.00'],[601,'deduction','40.00'],[701,'employer_contribution','56.00'],[703,'employer_contribution','86.02']]},
 // Repartición 40: segundo legajo de la docente del legajo 4 (misma persona). Suma masa en «Temporario»; la persona se cuenta una vez, en Jardines.
 {legajo:'3',name:'CUATRO, INVENTADA',dni:'20000004',cuil:'27200000046',sector:'40',monthly:[[1,'remuneration','500.00'],[600,'deduction','55.00'],[613,'deduction','10.00'],[703,'employer_contribution','53.77']]},
 // Jardines (jurisdicción 55), docente
 {legajo:'4',name:'CUATRO, INVENTADA',dni:'20000004',cuil:'27200000046',sector:'21',jurisdiction:'55',monthly:[[1,'remuneration','600.00'],[600,'deduction','66.00'],[613,'deduction','12.00'],[601,'deduction','30.00'],[606,'deduction','3.00'],[701,'employer_contribution','42.00'],[703,'employer_contribution','64.52']]},
];

test('importe en letras',()=>{
 assert.equal(manualAmountInWords(4246451216n),'cuarenta y dos millones cuatrocientos sesenta y cuatro mil quinientos doce con 16/100');
 assert.equal(manualAmountInWords(100n),'uno con 00/100');assert.equal(manualAmountInWords(2100000n),'veintiún mil con 00/100');
 assert.equal(manualAmountInWords(100000000n),'un millón con 00/100');assert.equal(manualAmountInWords(87888600n),'ochocientos setenta y ocho mil ochocientos ochenta y seis con 00/100');
 assert.equal(manualAmountInWords(0n),'cero con 00/100');assert.equal(manualAmountInWords(10100n),'ciento uno con 00/100');
});

test('ART: resumen por grupo calculado a mano (cantidad × suma fija + masa × alícuota)',async()=>{
 const {source}=await manualSource(PEOPLE),s=artSummary(source,{rate:'3,9',fixedPerWorker:'19.05'}),by=Object.fromEntries(s.rows.map(r=>[r.key,r]));
 // Permanente: 1 × 19,05 + 1.100,00 × 3,9 % = 19,05 + 42,90 = 61,95
 assert.equal(by.ejecutivo_permanente.count,1);assert.equal(by.ejecutivo_permanente.masaCents,110000n);assert.equal(by.ejecutivo_permanente.totalUnits,6195n*100000n);
 // Temporario: masa 800 + 500 (repartición 40), cantidad 1 (el legajo de la 40 es de una persona que ya se cuenta en Jardines) → 19,05 + 50,70 = 69,75
 assert.equal(by.temporario.count,1);assert.equal(by.temporario.masaCents,130000n);assert.equal(by.temporario.totalUnits,6975n*100000n);
 // Jardines: 1 × 19,05 + 600 × 3,9 % = 42,45
 assert.equal(by.jardines.totalUnits,4245n*100000n);
 assert.equal(by.jardines.count,1);assert.equal(s.count,3);assert.equal(s.sharedCount,1);assert.equal(s.unpaidCount,0);assert.equal(s.totalCents,6195n+6975n+4245n);assert.equal(s.canExport,true);
 const book=artSummaryWorkbook(s),sheet=unzipStored(book.bytes)['xl/worksheets/sheet1.xml'];
 assert.equal(book.name,'PLANILLA RESUMEN ART SEPTIEMBRE MASA SALARIAL AGOSTO 2026.xlsx');
 assert.match(sheet,/Liquidación A\.R\.T\. MES DE SEPTIEMBRE; MASA SALARIAL AGOSTO 2026/);assert.match(sheet,/<f>E10\*\$F\$8<\/f><v>42\.900000<\/v>/);assert.match(sheet,/<v>174\.150000<\/v>/);
 const note=artNote(s,{addressee:'Nombre Inventado'}),doc=unzipStored(note.bytes)['word/document.xml'];
 assert.match(doc,/ART Mes de SEPTIEMBRE \(Masa Salarial AGOSTO 2026\) por un monto de \$ 174,15 \(son pesos: ciento setenta y cuatro con 15\/100 centavos\)/);
});

test('ART: la cantidad es de personas; quien tiene dos legajos se cuenta una vez, donde tiene masa y por prioridad',async()=>{
 const same={name:'DOBLE, INVENTADA',dni:'20000009',cuil:'27200000097'};
 const people=[
  // Misma persona: horas cátedra de cultura (rep. 13) y jardín (jurisdicción 55) → se cuenta en Jardines.
  {legajo:'10',...same,sector:'13',monthly:[[1,'remuneration','200.00']]},{legajo:'11',...same,sector:'21',jurisdiction:'55',monthly:[[1,'remuneration','300.00']]},
  // Otra persona: HCD con masa y un legajo de jardín sin masa en el mes → se cuenta en HCD.
  {legajo:'12',name:'OTRA, INVENTADA',dni:'20000010',cuil:'27200000100',sector:'6',monthly:[[1,'remuneration','400.00']]},{legajo:'13',name:'OTRA, INVENTADA',dni:'20000010',cuil:'27200000100',sector:'21',jurisdiction:'55',monthly:[[600,'deduction','0.00']]},
  // Una persona con un solo legajo y sin masa (licencia sin goce): se cuenta igual y se avisa.
  {legajo:'14',name:'SOLA, INVENTADA',sector:'14',monthly:[[600,'deduction','0.00']]},
 ];
 const s=artSummary((await manualSource(people)).source,{rate:'4',fixedPerWorker:'10'}),by=Object.fromEntries(s.rows.map(r=>[r.key,r]));
 assert.deepEqual([by.horas_cultura.count,by.jardines.count,by.hcd_permanente.count,by.horas_deportes.count],[0,1,1,1]);
 assert.deepEqual([s.count,s.sharedCount,s.unpaidCount],[3,2,1]);
 // Cultura: 0 × 10 + 200 × 4 % = 8,00. Jardines: 1 × 10 + 300 × 4 % = 22,00. HCD: 10 + 16 = 26,00. Deportes: 10,00. Total 66,00.
 assert.equal(by.horas_cultura.totalUnits,800n*100000n);assert.equal(by.jardines.totalUnits,2200n*100000n);assert.equal(s.totalCents,6600n);
 // Con otra prioridad la misma persona se cuenta en Cultura.
 const other=artSummary((await manualSource(people)).source,{rate:'4',fixedPerWorker:'10',countPriority:['horas_cultura','jardines']});
 assert.equal(other.rows.find(r=>r.key==='horas_cultura').count,1);assert.equal(other.count,3);
});

test('ART: personal sin grupo bloquea el resumen y dice dónde está',async()=>{
 const people=structuredClone(PEOPLE);people[1].sector='77';
 const s=artSummary((await manualSource(people)).source,{rate:'3.9',fixedPerWorker:'19,05'});
 assert.equal(s.canExport,false);assert.deepEqual(s.unassigned.map(u=>[u.where,u.count]),[['42 / repartición 77',1]]);
 assert.throws(()=>artSummaryWorkbook(s),/repartición 77/);assert.throws(()=>artSummary(null,{}),/Volvé a buscar/);
});

test('ART: planilla nominal, una fila por legajo de la mensual, con totales',async()=>{
 const book=artNominalWorkbook((await manualSource(PEOPLE)).source),sheet=unzipStored(book.bytes)['xl/worksheets/sheet1.xml'];
 assert.equal(book.rowCount,4);assert.equal(book.imponibleCents,'290000');assert.equal(book.noImponibleCents,'5000');assert.equal(book.asignacionesCents,'10000');
 // DNI con cero inicial como número, fechas día/mes/año, domicilio vacío.
 assert.match(sheet,/<c r="B12"><v>20051112246<\/v><\/c><c r="C12"><v>5111224<\/v><\/c>/);assert.match(sheet,/03\/02\/2001/);assert.match(sheet,/31\/12\/1970/);
 assert.match(sheet,/<f>SUM\(G12:G15\)<\/f><v>2900\.00<\/v>/);
});

test('Casa de Gobierno: formulario por jurisdicción calculado a mano',async()=>{
 const m=gobiernoMonth((await manualSource(PEOPLE)).source),a=m.scopes['42'],b=m.scopes['55'],g=m.scopes.general;
 // J42: docente sólo el legajo 3 (tiene 613). Remunerativo no docente 1000 + 800; docente 500. No remunerativo 50 + 240 = 290 (sin asignaciones).
 assert.deepEqual([a.agents,a.legajos,a.teachers,a.remNonTeacher,a.remTeacher,a.nonRem],[3,3,1,180000n,50000n,29000n]);
 // OSEP no remunerativo: 6 % de 290 = 17,40 (aporte) y 7 % = 20,30 (contribución). OSEP retenido 53 + 12 + 40 = 105 → 87,60.
 assert.deepEqual([a.osepNonRem,a.osep,a.osepEmployerNonRem,a.osepEmployer],[1740n,8760n,2030n,12600n]);
 assert.deepEqual([a.pensionNonTeacher,a.pensionTeacher,a.teacherExtra,a.mutual,a.pensionEmployer],[19800n,5500n,1000n,300n,24732n]);
 assert.deepEqual([b.agents,b.remTeacher,b.remNonTeacher,b.teacherExtra],[1,60000n,0n,1200n]);
 assert.equal(g.agents,4);assert.equal(g.remTeacher,110000n);
 const book=gobiernoWorkbook(m,{signature:['Firma Inventada','Cargo inventado']}),files=unzipStored(book.bytes);
 assert.deepEqual([...files['xl/workbook.xml'].matchAll(/<sheet name="([^"]+)"/g)].map(x=>x[1]),['TOTAL GENERAL','JUR.42 AGENTES MUNICIPALES','JUR.55 JARDINES MATERNALES','CONTROL SIPRESS']);
 const j42=files['xl/worksheets/sheet2.xml'];
 assert.match(j42,/<c r="G13" s="2"><v>1800\.00<\/v>/);assert.match(j42,/<c r="G19" s="3"><f>G15\+G16<\/f><v>2590\.00<\/v>/);
 // Aportes J42: 198 + 55 + 10 + 87,60 + 17,40 + 3 = 371,00 · Contribuciones: 247,32 + 126,00 + 20,30 = 393,62
 assert.match(j42,/<c r="G31" s="3"><f>G27\+G28\+G29\+G30<\/f><v>371\.00<\/v>/);assert.match(j42,/<c r="G39" s="3"><f>G35\+G36\+G37<\/f><v>393\.62<\/v>/);
 assert.match(j42,/Firma Inventada/);assert.equal(book.agents,4);
 // Un porcentaje que deja OSEP negativo se informa y no se exporta.
 const bad=gobiernoMonth((await manualSource(PEOPLE)).source,{osepEmployeeRate:'60'});assert.equal(bad.canExport,false);assert.throws(()=>gobiernoWorkbook(bad),/supera lo retenido/);
});

// Cantidad de agentes = registros del «Expo» de cada nómina; general = suma simple. Y control SIPRESS hecho a mano.
const GOB=[
 {legajo:'10',name:'ALFA, INVENTADA',dni:'20000771',cuil:'27200007716',sector:'1',monthly:[[1,'remuneration','1000000.00'],[550,'non_remuneration','100000.00'],[600,'deduction','110000.00'],[601,'deduction','50000.00'],[701,'employer_contribution','70000.00'],[703,'employer_contribution','107530.00']]},
 // Supera el tope de 2.000.000,00: GRH le retiene sobre todo el remunerativo; SIPRESS calcula sobre la imponible 1 topeada.
 {legajo:'11',name:'BETA, INVENTADO',dni:'20000772',cuil:'20200007726',sector:'1',monthly:[[1,'remuneration','3000000.00'],[600,'deduction','330000.00'],[703,'employer_contribution','322590.00']]},
 // Repartición 40: segundo legajo, en la J42, de la docente del legajo 13 (J55). Este mes sin importe: cero acá, cobra por la otra.
 {legajo:'12',name:'GAMA, INVENTADA',dni:'20000773',cuil:'27200007736',sector:'40',agreement:'13',monthly:[[1,'remuneration','0.00']]},
 {legajo:'13',name:'GAMA, INVENTADA',dni:'20000773',cuil:'27200007736',sector:'21',agreement:'5',jurisdiction:'55',monthly:[[1,'remuneration','500000.00'],[600,'deduction','55000.00'],[613,'deduction','10000.00'],[703,'employer_contribution','53765.00']]},
 // Sin haber en todo el mes (suspensión): se cuenta, y en el «Expo» va con situación 13.
 {legajo:'14',name:'DELTA, INVENTADO',dni:'20000774',cuil:'20200007746',sector:'4',monthly:[[1,'remuneration','0.00']]},
 // Docente de horas cátedra en la J42.
 {legajo:'15',name:'ÉPSILON, INVENTADA',dni:'20000775',cuil:'27200007756',sector:'12',agreement:'13',monthly:[[1,'remuneration','200000.00'],[600,'deduction','22000.00'],[613,'deduction','4000.00'],[703,'employer_contribution','21506.00']]},
];
test('Casa de Gobierno: cantidad de agentes = registros del «Expo» de cada nómina; el general es la suma simple',async()=>{
 const {source}=await manualSource(GOB),m=gobiernoMonth(source);
 // J42: 5 legajos; el legajo 12 tiene cero acá y cobra por la J55 → no se cuenta; el 14 no cobró nada en el mes → se cuenta.
 assert.deepEqual([m.scopes['42'].agents,m.scopes['42'].legajos,m.scopes['55'].agents,m.scopes['55'].legajos,m.scopes.general.agents],[4,5,1,1,5]);
 assert.deepEqual(m.agentRule,{zeroRule:true,counting:{'42':{records:4,informedZero:['14'],omitted:['12']},'55':{records:1,informedZero:[],omitted:[]}}});
 // Con la regla desactivada se cuentan todos los registros por persona y jurisdicción (como el archivo de GRH).
 const off=gobiernoMonth(source,{zeroRule:false});assert.deepEqual([off.scopes['42'].agents,off.scopes['55'].agents,off.scopes.general.agents],[5,1,6]);
 // Dos legajos de una misma persona en la misma jurisdicción son un solo registro.
 const twin=structuredClone(GOB);twin[4].cuil=twin[0].cuil;twin[4].dni=twin[0].dni;twin[4].name=twin[0].name;
 const t=gobiernoMonth((await manualSource(twin)).source);assert.deepEqual([t.scopes['42'].agents,t.scopes['42'].legajos,t.agentRule.counting['42'].informedZero],[3,5,[]]);
 const files=unzipStored(gobiernoWorkbook(m).bytes);
 assert.match(files['xl/worksheets/sheet2.xml'],/<c r="G9"[^>]*><v>4<\/v>/);assert.match(files['xl/worksheets/sheet3.xml'],/<c r="G9"[^>]*><v>1<\/v>/);assert.match(files['xl/worksheets/sheet1.xml'],/<c r="G9"[^>]*><v>5<\/v>/);
});
test('Casa de Gobierno: hoja «CONTROL SIPRESS» con lo declarado contra lo que SIPRESS va a determinar (ejemplo hecho a mano)',async()=>{
 const {source}=await manualSource(GOB),m=gobiernoMonth(source,{imponible1Cap:'2.000.000,00'}),j42=m.sipress['42'],j55=m.sipress['55'];
 // J42 con tope de 2.000.000,00 → imponible 1 de no docentes = 1.000.000 + 2.000.000 + 0 = 3.000.000,00; docentes (por convenio 13) = 200.000,00
 //   remuneración total = 4.200.000,00
 //   determinado: aportes = 3.000.000 × 11 % + 200.000 × 13 % = 330.000 + 26.000 = 356.000,00
 //                contribuciones = 4.200.000 × 10,753 % = 451.626,00 · OSEP s/NR = 6 % y 7 % de 100.000 = 6.000,00 y 7.000,00
 //   declarado:   aportes = 110.000 + 330.000 (no docentes) + 22.000 (docente) + 4.000 (2 %) = 466.000,00 → diferencia 110.000,00
 //                contribuciones = 107.530 + 322.590 + 21.506 = 451.626,00
 assert.deepEqual([j42.nonTeacherImponible1,j42.teacherRemuneration,j42.cappedLegajos],[300000000n,20000000n,['11']]);
 assert.deepEqual(j42.comparison.rows.map(r=>[r.acuse,r.declaredCents,r.determinedCents,r.differenceCents,r.state]),[
  ['Rem',420000000n,420000000n,0n,'igual'],['Ap S.S.',46600000n,35600000n,11000000n,'revisar'],['Cont S.S.',45162600n,45162600n,0n,'igual'],
  ['No rem',10000000n,10000000n,0n,'igual'],['Ap Osep s/NR',600000n,600000n,0n,'igual'],['Cont Osep s/NR',700000n,700000n,0n,'igual']]);
 assert.equal(j42.comparison.review,1);
 // J55: sólo docentes → 13 % de 500.000 = 65.000,00 = 55.000 + 10.000 declarados; contribuciones 53.765,00.
 assert.deepEqual(j55.comparison.rows.slice(0,3).map(r=>[r.declaredCents,r.determinedCents,r.state]),[[50000000n,50000000n,'igual'],[6500000n,6500000n,'igual'],[5376500n,5376500n,'igual']]);
 // Sin tope informado la imponible 1 queda igual a la remuneración: 4.000.000 × 11 % + 26.000 = 466.000,00.
 const uncapped=gobiernoMonth(source);assert.equal(uncapped.imponible1CapCents,null);assert.equal(uncapped.sipress['42'].comparison.rows[1].determinedCents,46600000n);assert.equal(uncapped.sipress['42'].comparison.review,0);
 assert.throws(()=>gobiernoMonth(source,{imponible1Cap:'mucho'}),/tope de la imponible 1 no es un importe válido/);assert.throws(()=>gobiernoMonth(source,{imponible1Cap:'0'}),/mayor que cero/);
 const sheet=unzipStored(gobiernoWorkbook(m).bytes)['xl/worksheets/sheet4.xml'];
 assert.match(sheet,/CONTROL SIPRESS · lo declarado en esta planilla contra lo que SIPRESS va a determinar del «Expo»/);assert.match(sheet,/Esta hoja no se presenta/);
 assert.match(sheet,/Tope de la imponible 1 usado: \$ 2000000,00/);assert.match(sheet,/Sin haber en todo el mes \(van con situación 13\)/);assert.match(sheet,/1 \(legajos 14\)/);assert.match(sheet,/1 \(legajos 12\)/);assert.match(sheet,/1 \(legajos 11\)/);
 assert.match(sheet,/<v>466000\.00<\/v><\/c><c r="D\d+"[^>]*><v>356000\.00<\/v><\/c><c r="E\d+"[^>]*><f>C\d+-D\d+<\/f><v>110000\.00<\/v>/);assert.match(sheet,/REVISAR antes de subir/);
 assert.match(unzipStored(gobiernoWorkbook(uncapped).bytes)['xl/worksheets/sheet4.xml'],/Tope de la imponible 1 usado: NO INFORMADO/);
 // Un convenio sin actividad definida para el F.931 no se clasifica por las dudas: el control de esa nómina queda sin calcular.
 const odd=structuredClone(GOB);odd[0].agreement='99';const o=gobiernoMonth((await manualSource(odd)).source);assert.equal(o.sipress['42'].comparison,null);assert.match(o.sipress['42'].note,/1 personas tienen un convenio sin actividad definida/);assert.ok(o.sipress['55'].comparison);
});

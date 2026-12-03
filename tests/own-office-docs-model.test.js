// Modelo de los documentos del expediente. Todo lo esperado está calculado a mano sobre tests/fixtures/own-office-docs-synthetic.js.
import test from 'node:test';import assert from 'node:assert/strict';
import {ownOfficeSource,ownOfficePlanilla,ownOfficeInforme,ownOfficeSummary,ownOfficeConceptListing,ownOfficeConceptChoices,ownOfficeDepartmentTitle,ownOfficeCoverageText,OWN_OFFICE_ABSENT} from '../assets/own-office-docs-model.js';
import {officeSource,officeRecords,OFFICE_NAMES,OFFICE_ISSUER} from './fixtures/own-office-docs-synthetic.js';

test('planilla: una hoja por tipo, jurisdicción y repartición, ordenada por documento, con los totales del cierre',()=>{
 const p=ownOfficePlanilla(officeSource(),{types:['monthly']},{departmentNames:OFFICE_NAMES.departments});
 assert.deepEqual(p.sheets.map(s=>[s.jurisdiction,s.departmentCode,s.title,s.count]),[['42','3','REP.03 TALLER DE PRUEBA',2],['42','12','REP.12 ESCUELA INVENTADA',1],['55','17','REP.17 JARDIN DE ENSAYO',1]]);
 const taller=p.sheets[0];assert.deepEqual(taller.people.map(x=>x.dni),['90000001','90000003']);
 assert.deepEqual(taller.totals,{gross:'2100.50',deduction:'340.09',net:'1760.41'});
 const ana=taller.people[1];assert.deepEqual(ana.earnings.map(c=>c.code),['1','48','301','550']);assert.deepEqual(ana.deductions.map(c=>c.code),['600','601']);
 assert.deepEqual([ana.gross,ana.deduction,ana.net,ana.grossDifference,ana.deductionDifference],['1300.50','204.09','1096.41','0.00','0.00']);
 assert.equal(ana.facts.workedDays,'30');assert.equal(taller.people[0].facts.account,null);
 assert.deepEqual(p.totals,{gross:'3535.75',deduction:'594.12',net:'2941.63'});assert.equal(p.count,4);
 // Lo que falta se cuenta; nada se inventa.
 assert.deepEqual(p.missing,{workedDays:2,category:3,positionStructure:3,account:3});assert.equal(OWN_OFFICE_ABSENT,'sin dato');
});
test('planilla: filtra por jurisdicción y no mezcla tipos de liquidación',()=>{
 const j55=ownOfficePlanilla(officeSource(),{jurisdiction:'55'});assert.equal(j55.count,1);assert.equal(j55.sheets[0].title,'REP.17');
 const all=ownOfficePlanilla(officeSource());assert.deepEqual(all.sheets.map(s=>s.type+':'+s.departmentCode),['monthly:3','monthly:12','monthly:17','vacation:3']);
 assert.deepEqual(all.sheets[3].totals,{gross:'400.00',deduction:'24.00',net:'376.00'});
});
test('planilla: una diferencia entre el total del cierre y los renglones queda a la vista',()=>{
 const p=ownOfficePlanilla(officeSource(r=>{r[1].totals.gross='800.07';r[1].totals.net='664.07';return r;}),{types:['monthly'],jurisdiction:'42'});
 assert.equal(p.sheets[0].people[0].grossDifference,'0.07');assert.equal(p.sheets[0].totals.gross,'2100.57');assert.equal(p.sheets[0].totals.net,'1760.48');
});
test('informe: cantidad, salario familiar, haberes, cada retención y contribución, neto y costo salarial',()=>{
 const i=ownOfficeInforme(officeSource(),{types:['monthly'],jurisdiction:'42'},{departmentNames:OFFICE_NAMES.departments});
 assert.equal(i.sheets.length,2);const s=i.sheets[0];
 assert.deepEqual([s.title,s.count,s.familyCount],['REP.03 TALLER DE PRUEBA',2,1]);
 assert.deepEqual([s.remunerative,s.nonRemunerative,s.family,s.gross],['2000.50','30.00','70.00','2100.50']);
 assert.deepEqual(s.retentions.map(l=>[l.code,l.label,l.amount]),[['600','JUBILACION DE PRUEBA','220.06'],['601','OBRA SOCIAL DE PRUEBA','120.03']]);
 assert.deepEqual(s.contributions.map(l=>[l.code,l.amount]),[['701','140.04'],['703','215.11']]);
 assert.deepEqual([s.deduction,s.employer,s.net,s.cost],['340.09','355.15','1760.41','2455.65']);
 assert.deepEqual(s.closeDifferences,{gross:'0.00',deduction:'0.00',employer:'0.00',net:'0.00'});
 const escuela=i.sheets[1];assert.deepEqual([escuela.family,escuela.familyCount,escuela.nonRemunerative],['35.00',1,'0.00']);
});
test('informe: la hoja de total de la jurisdicción suma sus reparticiones y concilia con la planilla',()=>{
 const source=officeSource(),i=ownOfficeInforme(source,{types:['monthly']},{withTotal:true}),p=ownOfficePlanilla(source,{types:['monthly']});
 const total42=i.sheets.find(s=>s.title==='TOTAL JURISDICCION 42');assert.deepEqual([total42.count,total42.gross,total42.deduction,total42.net],[3,'2635.75','495.12','2140.63']);
 for(const sheet of p.sheets){const twin=i.sheets.find(s=>s.departmentCode===sheet.departmentCode&&s.jurisdiction===sheet.jurisdiction);assert.deepEqual([twin.gross,twin.deduction,twin.net],[sheet.totals.gross,sheet.totals.deduction,sheet.totals.net]);}
});
test('informe: si el cierre guardó un total distinto de la suma de renglones, la diferencia se informa',()=>{
 const i=ownOfficeInforme(officeSource(r=>{r[3].totals.deduction='99.02';r[3].totals.net='800.98';return r;}),{jurisdiction:'55'});
 assert.deepEqual(i.sheets[0].closeDifferences,{gross:'0.00',deduction:'0.02',employer:'0.00',net:'-0.02'});assert.equal(i.sheets[0].deduction,'99.00');
});
test('resumen por concepto: ocurrencias, cantidad, columnas y los dos pies',()=>{
 const r=ownOfficeSummary(officeSource());
 const row=code=>r.rows.find(x=>x.code===code);
 assert.deepEqual(r.rows.map(x=>x.code),['1','48','301','306','550','600','601','618','701','703']);
 assert.deepEqual([row('1').occurrences,row('1').quantity,row('1').withRetention,row('1').retentions],[4,'60 (2 de 4)','3200.25',null]);
 assert.deepEqual([row('48').quantity,row('301').family,row('306').family,row('550').withoutRetention,row('550').occurrences],['10','70.00','35.00','430.00',2]);
 assert.deepEqual([row('600').retentions,row('601').retentions,row('601').occurrences,row('618').retentions],['374.09','144.03',3,'100.00']);
 assert.deepEqual([row('701').contributions,row('701').occurrences,row('703').contributions],['266.06',5,'365.68']);
 assert.equal(r.occurrences,26);
 assert.deepEqual(r.totals,{withRetention:'3400.75',withoutRetention:'430.00',family:'105.00',retentions:'618.12',contributions:'631.74'});
 assert.deepEqual([r.earningsMinusRetentions,r.earningsPlusContributions],['3317.63','4567.49']);
 assert.deepEqual(r.differences,{gross:'0.00',deduction:'0.00',employer:'0.00'});
});
test('resumen: por tipo de liquidación, por jurisdicción y por repartición',()=>{
 const source=officeSource();
 const vacation=ownOfficeSummary(source,{types:['vacation']});assert.deepEqual(vacation.rows.map(x=>[x.code,x.occurrences]),[['550',1],['601',1],['701',1]]);assert.equal(vacation.earningsMinusRetentions,'376.00');
 const j55=ownOfficeSummary(source,{jurisdiction:'55'});assert.deepEqual(j55.totals,{withRetention:'900.00',withoutRetention:'0.00',family:'0.00',retentions:'99.00',contributions:'159.78'});
 const by=ownOfficeSummary(source,{types:['monthly']},{groupBy:'department',departmentNames:OFFICE_NAMES.departments});
 assert.deepEqual(by.rows.filter(x=>x.code==='600').map(x=>[x.department,x.departmentName,x.retentions]),[['3','TALLER DE PRUEBA','220.06'],['12','ESCUELA INVENTADA','55.03'],['17','JARDIN DE ENSAYO','99.00']]);
 assert.equal(by.totals.retentions,'594.12');
});
test('listado por concepto: una fila por persona y liquidación, con total y cantidad de filas',()=>{
 const l=ownOfficeConceptListing(officeSource(),{},['601'],{agreementNames:OFFICE_NAMES.agreements});
 assert.deepEqual(l.rows.map(x=>[x.employeeNumber,x.type,x.amount,x.agreementName,x.dni]),[['101','monthly','72.03','PLANTA DE PRUEBA','90000003'],['101','vacation','24.00','PLANTA DE PRUEBA','90000003'],['102','monthly','48.00','PLANTA DE PRUEBA','90000001']]);
 assert.deepEqual([l.count,l.total],[3,'144.03']);
 const two=ownOfficeConceptListing(officeSource(),{types:['monthly']},['618','301']);assert.deepEqual(two.perCode,[{code:'301',label:'HIJO/S',count:1,total:'70.00'},{code:'618',label:'CUOTA VIVIENDA DE PRUEBA',count:1,total:'100.00'}]);assert.equal(two.rows[0].quantity,'2');
 const none=ownOfficeConceptListing(officeSource(),{},['999']);assert.deepEqual([none.count,none.total,none.perCode[0].label],[0,'0.00',null]);
 assert.throws(()=>ownOfficeConceptListing(officeSource(),{},[]),/código/);assert.throws(()=>ownOfficeConceptListing(officeSource(),{},['601','601']),/sin repetir/);
 assert.deepEqual(ownOfficeConceptChoices(officeSource(),{jurisdiction:'55'}).map(x=>x.code),['1','600','701','703']);
});
test('el rango de asignaciones familiares es configurable y explícito',()=>{
 const i=ownOfficeInforme(officeSource(),{types:['monthly'],jurisdiction:'42'},{family:{from:301,to:301}});
 assert.deepEqual([i.sheets[1].family,i.sheets[1].nonRemunerative,i.sheets[1].familyCount],['0.00','35.00',0]);
 assert.throws(()=>ownOfficeInforme(officeSource(),{},{family:{from:5,to:1}}),/rango/);
});
test('la fuente rechaza lo que no puede sumar exacto o identificar; nunca descarta una fila',()=>{
 assert.throws(()=>officeSource(r=>{r[0].concepts[0].amount='1000,00';return r;}),/decimal exacto/);
 assert.throws(()=>officeSource(r=>{r[0].jurisdiction=null;return r;}),/jurisdicción/);
 assert.throws(()=>officeSource(r=>[...r,structuredClone(r[1])]),/dos veces/);
 assert.throws(()=>officeSource(r=>{r[2].concepts[0].nature='otra';return r;}),/incompleto/);
 assert.throws(()=>ownOfficeSource({issuer:{name:''},records:[]}),/municipio/);
 assert.throws(()=>ownOfficePlanilla(officeSource(),{jurisdiction:'99'}),/jurisdicciones/);
 const source=officeSource();assert.ok(Object.isFrozen(source.records[0].concepts[0]));assert.throws(()=>{source.records[0].name='x';},TypeError);
});
test('cobertura: dice si están todas las liquidaciones de los cierres o sólo una parte',()=>{
 assert.equal(ownOfficeCoverageText(officeSource()),'Fuente: las 5 liquidaciones de los cierres de origen, completas.');
 const partial=officeSource(undefined,[{period:'2026-08',type:'monthly',closed:9,included:4},{period:'2026-08',type:'vacation',closed:1,included:1}]);
 assert.equal(partial.complete,false);assert.equal(ownOfficeCoverageText(partial),'FUENTE PARCIAL: 5 de las 10 liquidaciones de los cierres de origen.');
 assert.equal(ownOfficePlanilla(partial).complete,false);
});
test('nombre de archivo como lo nombra la oficina, sin caracteres que el sistema de archivos rechaza',()=>{
 assert.equal(ownOfficeDepartmentTitle('7','H.C.D. Administrat.'),'REP.07 H.C.D. ADMINISTRAT.');assert.equal(ownOfficeDepartmentTitle('40',null),'REP.40');
 assert.equal(ownOfficeDepartmentTitle('3','A/B: C*'),'REP.03 A B C');
});
test('importes con más de dos decimales se suman exactos, sin redondear',()=>{
 const s=officeSource(r=>{r[3].concepts[0].amount='900.005';r[3].totals={...r[3].totals,remuneration:'900.005',gross:'900.005',net:'801.005'};return r;});
 assert.equal(ownOfficePlanilla(s,{jurisdiction:'55'}).totals.net,'801.005');assert.equal(ownOfficeSummary(s,{jurisdiction:'55'}).totals.withRetention,'900.005');
});

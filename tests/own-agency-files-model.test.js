// «Archivos para OSEP y Seguro Mutual» desde cierres propios. Todos los datos son sintéticos: ninguna persona real.
import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeRoster} from '../assets/native-roster-model.js';
import {verifiedOwnCloseDetail,verifiedOwnCloseReceipt,OWN_CLOSE_NOMINAL} from '../assets/own-payroll-close-model.js';
import {parsePayrollOsep206,renderPayrollOsep206,PAYROLL_OSEP_206_BASE_PROFILE} from '../assets/payroll-osep-206-generator.js';
import {parseSeguroMutual121,renderSeguroMutual121,SEGURO_MUTUAL_121_DEFAULTS} from '../assets/payroll-seguro-mutual-121.js';
import {parseLegajoImporte18,renderLegajoImporte18} from '../assets/payroll-simple-fixed-files.js';
import {OWN_AGENCY_READ,OWN_AGENCY_STANCE,OWN_AGENCY_OSEP_COLUMNS,ownAgencyParams,ownAgencyMonthEnd,ownAgencyPercentHundredths,verifiedOwnAgencySource,ownAgencySourceUnchanged,
 trustedOwnAgencySource,ownAgencySet,ownOsepFile,ownSeguroMutualFile,ownLegajoImporteFile,ownDedicationFile} from '../assets/own-agency-files-model.js';
import {ownAgencyControlXlsx,ownAgencyControlRows,ownAgencyControlFileName} from '../assets/own-agency-files-export.js';
import {agencyInput,agencyRoster,agencyRow,AGENCY_BONUS_CONCEPTS} from './fixtures/own-agency-files-synthetic.js';

const PARAMS={period:'2026-08',type:'monthly'};
const same=(a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b))===0;
async function sourceOf(input=agencyInput(),rosterValue=agencyRoster(input),params=PARAMS){
 const detail=await verifiedOwnCloseDetail(input.details[0]),receipts=[];
 for(const r of input.receipts)receipts.push(await verifiedOwnCloseReceipt(r));
 const roster=nativeRoster(rosterValue);
 return {source:await verifiedOwnAgencySource(params,[detail],receipts,roster),detail,receipts,roster};
}
const osep=(patch={})=>({jurisdiction:'42',bankruptLegajos:[],documentTypeCode:'3',...patch});
const seguro=(patch={})=>({jurisdiction:'42',date:'2026-08-31',policyCode:'00010039',fileCode:'10003',documentTypeCode:'1',cahi:'00',sede:'N',c600:'000000000',pie:'0000',allowBlankBirthDate:false,...patch});
const reasons=file=>file.review.map(r=>[r.legajo,r.reasons.join(' | ')]);
const net=(input,i)=>input.receipts[0].snapshot.employees[i].totals.net.replace('.','').padStart(10,'0');

test('la fuente resume el mes: cierres, legajos por jurisdicción y cuántos llevan cada archivo',async()=>{
 const {source}=await sourceOf();
 assert.equal(source.origin,'MUNICONTROL');assert.equal(source.groupCount,1);assert.equal(source.participantCount,4);assert.equal(source.participationCount,4);
 assert.deepEqual(source.byJurisdiction,{'42':2,'55':2});assert.equal(source.jurisdictionFromRosterCount,0);assert.equal(source.withoutJurisdictionCount,0);
 assert.deepEqual(source.people,{osep:3,seguro:3,'97':1,'195':2,'44':0,'95':0});
 assert.ok(Object.isFrozen(source));assert.deepEqual(OWN_AGENCY_READ,OWN_CLOSE_NOMINAL);
 assert.deepEqual(ownAgencyParams(PARAMS),PARAMS);assert.throws(()=>ownAgencyParams({period:'2026-13',type:'monthly'}),/Elegí el mes/);
 assert.equal(ownAgencyMonthEnd('2026-08'),'2026-08-31');assert.equal(ownAgencyMonthEnd('2028-02'),'2028-02-29');assert.equal(ownAgencyMonthEnd('2026-02'),'2026-02-28');
 // La postura es verdadera: mismo diseño, lo manda la oficina, MuniControl no presenta nada.
 assert.deepEqual({...OWN_AGENCY_STANCE,text:undefined},{activation:'OFFICE_DOWNLOAD',sameLayoutAsOfficeFile:true,submittedBy:'office',municontrolSubmits:false,text:undefined});
 assert.match(OWN_AGENCY_STANCE.text,/mismo diseño que la oficina manda hoy.*no lo presenta ante nadie: lo manda la oficina/);
});

test('OSEP 206: renglón posición por posición, orden por legajo, concursado, totales de control y bytes',async()=>{
 const input=agencyInput(),{source}=await sourceOf(input),file=ownOsepFile(source,osep({bankruptLegajos:['7']}));
 assert.equal(file.canExport,true);assert.deepEqual(file.review,[]);assert.equal(file.name,'osep 082026 - AGENTES MUNICIPALES.txt');
 assert.deepEqual([...file.lines],[
  '202608'+'0000000'+'3'+'05111224'+'000000000007'+'Ñandú, Inés'.padEnd(40)+'0001800000'+'0030013261'+net(input,2)+'0001500000'+'0000000000'+'0000000000'+'0000000000'+'0000001000'+'0000000000'+'0000000200'+'0000000300'+'0000000000'+'SI'+'0000000725',
  '202608'+'0000000'+'3'+'20111222'+'000000001001'+'MUÑOZ, DEMO ÁNGEL'.padEnd(40)+'0003000000'+'0051763336'+net(input,0)+'0002500000'+'0000000000'+'0000015050'+'0000000000'+'0000001000'+'0000000500'+'0000000000'+'0000000000'+'0000000000'+'NO'+'0000000725',
 ]);
 assert.ok(file.lines.every(line=>line.length===206));
 assert.equal(file.bytes.length,2*208);for(let i=0;i<2;i++)assert.deepEqual([...file.bytes.slice(i*208+206,i*208+208)],[13,10]);
 assert.equal(file.bytes[34],0xd1,'Ñ en Windows-1252');assert.ok(!file.bytes.includes(0xc3),'sin UTF-8');assert.ok(!file.bytes.includes(9),'sin registro final de tabuladores');
 assert.deepEqual(file.totalsCents,{employerContributionCents:'4800000',subjectSalaryCents:'81776597',netPayCents:String(BigInt(net(input,0))+BigInt(net(input,2))),quotaCents:'4000000',voluntaryPureCents:'15050',voluntaryStudentCents:'0',
  catastrophicCents:'2000',catastrophicIndirectCents:'500',catastrophicVoluntaryCents:'200',catastrophicStudentCents:'300',currentAccountCents:'0',disabilityDirectCents:'1450'});
 assert.equal(file.people,2);assert.equal(file.bankruptCount,1);assert.equal(file.excludedCount,0);assert.equal(file.stance.municontrolSubmits,false);
 // Leer el archivo armado y volver a escribirlo da los mismos bytes.
 const read=parsePayrollOsep206(file.bytes);assert.equal(read.profileId,PAYROLL_OSEP_206_BASE_PROFILE);
 assert.ok(same(renderPayrollOsep206(read.rows.map(r=>({...r}))).bytes,file.bytes));
 // 602 + 608 van juntos; 993 + 994 también.
 assert.deepEqual(OWN_AGENCY_OSEP_COLUMNS.find(c=>c.field==='voluntaryPureCents').codes,['602','608']);
});

test('OSEP 206 con la mensual y un bono del mismo mes: se suman por legajo, como hace GRH con las liquidaciones de la misma fecha',async()=>{
 const monthly=agencyInput(),bonus=agencyInput(null,'vacation',AGENCY_BONUS_CONCEPTS);
 const a=(await sourceOf(monthly)).source,b=(await sourceOf(bonus,agencyRoster(bonus),{period:'2026-08',type:'vacation'})).source;
 const set=ownAgencySet([a,b]);
 assert.deepEqual(set.types,['monthly','vacation']);assert.equal(set.groupCount,2);assert.equal(set.participantCount,4);assert.equal(set.participationCount,8);assert.deepEqual(set.people.osep,3);
 const alone=ownOsepFile(a,osep()),both=ownOsepFile(set,osep());
 assert.equal(both.canExport,true);assert.deepEqual(both.types,['monthly','vacation']);assert.equal(both.name,alone.name);assert.equal(both.lines.length,2);
 // Legajo 1001: cada importe es la suma de las dos liquidaciones; el neto, la suma de los dos netos.
 const line=both.lines[1],old=alone.lines[1],field=(text,start,end)=>BigInt(text.slice(start-1,end));
 assert.equal(field(line,75,84),field(old,75,84)+600000n);assert.equal(field(line,85,94),field(old,85,94)+10011261n);assert.equal(field(line,105,114),field(old,105,114)+500000n);
 assert.equal(field(line,145,154),field(old,145,154)+200n);assert.equal(field(line,197,206),field(old,197,206)+150n);assert.equal(field(line,125,134),field(old,125,134));
 assert.equal(field(line,95,104),field(old,95,104)+BigInt(bonus.receipts[0].snapshot.employees[0].totals.net.replace('.','')));
 // Legajo 7: en el bono no tiene conceptos de OSEP, pero sus haberes y su neto del bono también se suman.
 assert.equal(field(both.lines[0],105,114),field(alone.lines[0],105,114));assert.equal(field(both.lines[0],85,94),field(alone.lines[0],85,94)+6011261n);
 assert.ok(both.control.notes.some(([k,v])=>/Liquidaciones del mes incluidas/.test(k)&&v==='Mensual + Vacaciones'));
 // El seguro mutual sólo está en la mensual: el archivo no cambia por sumar el bono.
 assert.deepEqual([...ownSeguroMutualFile(set,seguro()).lines],[...ownSeguroMutualFile(a,seguro()).lines]);
 // No se mezclan meses, tipos repetidos, padrones distintos ni fuentes sin verificar.
 assert.throws(()=>ownAgencySet([a,a]),/repiten un tipo/);assert.throws(()=>ownAgencySet([a,structuredClone(b)]),/Volvé a buscar/);assert.throws(()=>ownAgencySet([]),/Volvé a buscar/);
 const other=(await sourceOf(bonus,agencyRoster(bonus,()=>({}),{snapshot:'c'.repeat(64)}),{period:'2026-08',type:'vacation'})).source;
 assert.throws(()=>ownAgencySet([a,other]),/El padrón cambió mientras se leían los cierres/);
});

test('OSEP 206 de jardines: quien no tiene conceptos de OSEP no va al archivo y se cuenta; el nombre largo se corta a 40 como en GRH',async()=>{
 const {source}=await sourceOf(),file=ownOsepFile(source,osep({jurisdiction:'55'}));
 assert.equal(file.canExport,true);assert.equal(file.name,'osep 082026 - JARDINES MATERNALES.txt');
 assert.equal(file.lines.length,1);assert.equal(file.excludedCount,1);assert.equal(file.nameCutCount,1);
 assert.equal(file.lines[0].slice(34,74),'PERSONA SINTÉTICA CON UN NOMBRE LARGUÍSI');assert.equal(file.lines[0].slice(22,34),'000000000015');
 assert.equal(file.lines[0].slice(84,94),'0040011261','994 sin renglón vale cero cuando el cierre no lo declara como total propio');
 assert.equal(file.lines[0].slice(134,144),'0000032100');assert.equal(file.lines[0].slice(184,194),'0000000101');
 assert.ok(file.control.notes.some(([k,v])=>/sin conceptos de OSEP/.test(k)&&v==='1'));assert.ok(file.control.notes.some(([k,v])=>/Nombres cortados/.test(k)&&v==='1'));
});

test('OSEP 206: lo que falta bloquea el archivo y se lista por legajo con dónde cargarlo; nunca se completa',async()=>{
 // Importe negativo, total 993 ausente, nombre que el archivo no puede escribir y un concursado que no está.
 const input=agencyInput(s=>{
  const [a,,c]=s.employees;
  Object.assign(s.concepts.find(r=>r.contractId===a.contractId&&r.conceptCode==='601'),agencyRow(a,'601','deduction','-25000.00'));
  s.concepts.splice(s.concepts.findIndex(r=>r.contractId===c.contractId&&r.conceptCode==='993'),1);
 });
 const {source}=await sourceOf(input,agencyRoster(input,i=>i===2?{name:'KOŁO, DEMO'}:{}));
 const file=ownOsepFile(source,osep({bankruptLegajos:['999']}));
 assert.equal(file.canExport,false);assert.equal(file.name,null);assert.equal(file.bytes,null);assert.deepEqual([...file.lines],[]);assert.equal(file.totalsCents,null);
 const list=reasons(file);
 assert.deepEqual(list.map(([legajo])=>legajo),['7','1001','999']);
 assert.match(list[0][1],/carácter que no existe en Windows-1252.*Personal → ficha de la persona/);assert.match(list[0][1],/el cierre no guarda el total 993.*Revisá la liquidación de ese legajo/);
 assert.match(list[1][1],/concepto 601: importe negativo \(el diseño no lo admite\)\. Revisá la liquidación de ese legajo/);
 assert.match(list[2][1],/lista de concursados pero no está en el archivo de esta jurisdicción/);
 // Persona que no está en el padrón, legajo distinto, importe negativo.
 const other=agencyInput(s=>{const a=s.employees[0];Object.assign(s.concepts.find(r=>r.contractId===a.contractId&&r.conceptCode==='685'),agencyRow(a,'685','deduction','-7.25'));});
 const full=agencyRoster(other,i=>i===2?{legajo:'8'}:{});
 const second=ownOsepFile((await sourceOf(other,full)).source,osep());
 assert.match(reasons(second).find(([l])=>l==='7')[1],/el legajo del padrón actual \(8\) no coincide con el del cierre/);
 assert.match(reasons(second).find(([l])=>l==='1001')[1],/concepto 685: importe negativo/);
 const missing={...full,rows:full.rows.filter((_,i)=>i!==0),total:3,people:3,counts:{...full.counts,active:3}};
 const third=ownOsepFile((await sourceOf(agencyInput(),missing)).source,osep());
 assert.equal(third.canExport,false);assert.match(reasons(third).find(([l])=>l==='1001')[1],/el contrato no está en el padrón propio/);
 // Opciones inválidas no arman nada.
 const {source:good}=await sourceOf();
 assert.throws(()=>ownOsepFile(good,osep({jurisdiction:'all'})),/Elegí la jurisdicción/);assert.throws(()=>ownOsepFile(good,osep({documentTypeCode:'9'})),/código de 1 a 6/);
 assert.throws(()=>ownOsepFile(good,osep({bankruptLegajos:['7','7']})),/sin repetir/);assert.throws(()=>ownOsepFile({...good},osep()),/Volvé a buscar los cierres propios/);
});

test('un padrón adoptado sin DNI, CUIL o fechas bloquea por legajo; la jurisdicción que el cierre no guardó sale del padrón y se cuenta',async()=>{
 const input=agencyInput(s=>{for(const e of s.employees)e.jurisdiction={code:null,basis:'not_captured',sourceSha256:null};});
 const adopted=agencyRoster(input,i=>({recordKind:i===0?'adopted':'hire',...(i===0?{dni:null,cuil:null,birthDate:null,startDate:null,status:'unknown',jurisdictionCode:'42'}:{jurisdictionCode:i===2?null:'55'})}),{version:'native-roster.v2',counts:{active:3,pending_start:0,inactive:0,state_error:0,unknown:1}});
 let built;try{built=await sourceOf(input,adopted);}catch(error){assert.fail('la foto sin jurisdicción capturada debe poder leerse: '+error.message);}
 const {source}=built;
 assert.equal(source.jurisdictionFromRosterCount,3);assert.equal(source.withoutJurisdictionCount,1);
 const file=ownOsepFile(source,osep());
 assert.equal(file.canExport,false);
 assert.match(reasons(file).find(([l])=>l==='7')[1],/no tiene jurisdicción \(42 o 55\) en el cierre ni en el padrón\. Cargala en Personal → ficha de la persona/);
 assert.match(reasons(file).find(([l])=>l==='1001')[1],/falta el DNI en el padrón\. Cargalo en Personal → ficha de la persona/);
 const insurance=ownSeguroMutualFile(source,seguro());
 const why=reasons(insurance).find(([l])=>l==='1001')[1];
 assert.match(why,/falta el CUIL en el padrón/);assert.match(why,/falta la fecha de nacimiento en el padrón/);assert.match(why,/falta la fecha de ingreso en el padrón/);
 // Con el permiso expreso, sólo la fecha de nacimiento puede ir en blanco; lo demás sigue bloqueando.
 const allowed=reasons(ownSeguroMutualFile(source,seguro({allowBlankBirthDate:true}))).find(([l])=>l==='1001')[1];
 assert.doesNotMatch(allowed,/nacimiento/);assert.match(allowed,/falta el CUIL/);assert.match(allowed,/fecha de ingreso/);
});

test('Seguro Mutual 121: un renglón por CUIL ordenado por CUIL, con 606, 607 y 612; los retroactivos no viajan y se informan',async()=>{
 const {source}=await sourceOf(),file=ownSeguroMutualFile(source,seguro());
 assert.equal(file.canExport,true);assert.deepEqual(file.review,[]);assert.equal(file.name,'1000320260831.txt');
 assert.deepEqual([...file.lines],[
  '00010039'+'20260831'+'1'+'20051112246'+'Ñandú, Inés'.padEnd(40)+'0120000'+'0000000'+'0000000'+'19900101'+'20201005'+'00'+'N'+'000000000'+'0000',
  '00010039'+'20260831'+'1'+'20201112226'+'MUÑOZ, DEMO ÁNGEL'.padEnd(40)+'0120000'+'0080000'+'0030000'+'19800229'+'20050301'+'00'+'N'+'000000000'+'0000',
 ]);
 assert.equal(file.bytes.length,2*123);assert.deepEqual(file.totalsCents,{c606Cents:'240000',c607Cents:'80000',c612Cents:'30000'});
 assert.deepEqual(file.retroactive,[{code:'666',people:1,totalCents:'5500'},{code:'667',people:0,totalCents:'0'},{code:'668',people:0,totalCents:'0'}]);
 assert.ok(!file.lines.some(line=>line.includes('5500')),'el retroactivo 666 no se suma ni se escribe');
 assert.ok(file.control.notes.some(([k,v])=>/Retroactivo 666 liquidado que NO viaja/.test(k)&&v==='1 personas · $ 55.00'));
 assert.ok(same(renderSeguroMutual121(parseSeguroMutual121(file.bytes).rows).bytes,file.bytes));
 // Jardines: otro código, otro nombre de archivo, y sólo quien tiene seguro.
 const d=SEGURO_MUTUAL_121_DEFAULTS,gardens=ownSeguroMutualFile(source,seguro({jurisdiction:'55',policyCode:d.policyCodes['55'],fileCode:d.fileCodes['55']}));
 assert.equal(gardens.name,'2000820260831.txt');assert.equal(gardens.lines.length,1);assert.equal(gardens.nameCutCount,1);
 assert.equal(gardens.lines[0],'00020008'+'20260831'+'1'+'20201112236'+'PERSONA SINTÉTICA CON UN NOMBRE LARGUÍSI'+'0120000'+'0000000'+'0030000'+'19751231'+'19990715'+'00N0000000000000');
});

test('Seguro Mutual 121: códigos configurables a la vista, dos legajos del mismo CUIL se suman y lo que no entra bloquea',async()=>{
 const input=agencyInput();
 const {source}=await sourceOf(input,agencyRoster(input,i=>i===2?{cuil:'20201112226'}:{}));
 const file=ownSeguroMutualFile(source,seguro({policyCode:'00010040',fileCode:'10039',cahi:'01',sede:'S',date:'2026-08-14'}));
 assert.equal(file.name,'1003920260814.txt');assert.equal(file.lines.length,1);assert.equal(file.mergedCount,1);
 assert.equal(file.lines[0].slice(0,17),'00010040'+'20260814'+'1');assert.equal(file.lines[0].slice(68,89),'0240000'+'0080000'+'0030000');assert.equal(file.lines[0].slice(105,108),'01S');
 const notes=Object.fromEntries(file.control.notes);
 assert.equal(notes['Código de la jurisdicción (posiciones 1 a 8, columna «C3» de GRH; significado sin confirmar)'],'00010040 (distinto del observado: 00010039)');
 assert.equal(notes['Cinco dígitos del nombre del archivo (significado sin confirmar)'],'10039 (distinto del observado: 10003)');
 assert.equal(notes['Constante «Pie» (posiciones 118 a 121)'],'0000 (valor observado en agosto de 2026)');
 assert.equal(notes['Personas con más de un legajo en la jurisdicción (se sumaron en un solo renglón)'],'1');
 assert.match(notes['Quién lo presenta'],/lo manda la oficina/);
 // 100.000,00 no entra en 7 posiciones: no se trunca.
 const big=agencyInput(s=>{const a=s.employees[0];Object.assign(s.concepts.find(r=>r.contractId===a.contractId&&r.conceptCode==='607'),agencyRow(a,'607','deduction','100000.00'));});
 const blocked=ownSeguroMutualFile((await sourceOf(big)).source,seguro());
 assert.equal(blocked.canExport,false);assert.match(reasons(blocked)[0][1],/supera 99\.999,99 \(7 posiciones del diseño; no se trunca\)/);assert.equal(reasons(blocked)[0][0],'1001');
 const {source:good}=await sourceOf();
 assert.throws(()=>ownSeguroMutualFile(good,seguro({date:'2026-09-01'})),/día del mes elegido/);assert.throws(()=>ownSeguroMutualFile(good,seguro({policyCode:'10039'})),/8 dígitos/);
 assert.throws(()=>ownSeguroMutualFile(good,seguro({fileCode:'1003'})),/5 dígitos/);assert.throws(()=>ownSeguroMutualFile(good,seguro({sede:'NO'})),{code:'SEGURO_121_CONSTANT'});
});

test('legajo e importe 18: arraigo y garantía con lo que quedó liquidado, sin renglones en cero, por jurisdicción o juntas',async()=>{
 const {source}=await sourceOf(),arraigo=ownLegajoImporteFile(source,{concept:'97',jurisdiction:'all'});
 assert.equal(arraigo.canExport,true);assert.equal(arraigo.name,'97082026.TXT');assert.deepEqual([...arraigo.lines],['000010010015000.00']);assert.equal(arraigo.totalCents,'1500000');
 const guarantee=ownLegajoImporteFile(source,{concept:'195',jurisdiction:'all'});
 assert.equal(guarantee.name,'195082026.TXT');assert.deepEqual([...guarantee.lines],['000000150000099.90','000010010002500.75']);assert.equal(guarantee.totalCents,'260065');
 assert.equal(guarantee.bytes.length,2*20);assert.ok(guarantee.bytes.every(b=>b<128));
 assert.ok(same(renderLegajoImporte18(parseLegajoImporte18(guarantee.bytes).rows).bytes,guarantee.bytes));
 assert.deepEqual([...ownLegajoImporteFile(source,{concept:'195',jurisdiction:'55'}).lines],['000000150000099.90']);
 const none=ownLegajoImporteFile(source,{concept:'97',jurisdiction:'55'});assert.equal(none.canExport,false);assert.deepEqual(none.review,[]);assert.equal(none.name,null);
 assert.match(Object.fromEntries(guarantee.control.notes)['Qué contiene'],/quedó liquidado en el cierre.*No es la planilla de cálculo/);
 // No va a ningún organismo: es el diseño con que se cargaba la novedad en GRH; acá es constancia de lo liquidado.
 assert.match(Object.fromEntries(guarantee.control.notes)['Para qué sirve'],/no se manda a ningún organismo.*Cargar novedades.*constancia/);
 assert.throws(()=>ownLegajoImporteFile(source,{concept:'678',jurisdiction:'all'}),/97 o 195/);
});

test('mayor dedicación y full time 13: sin el porcentaje guardado en el cierre el archivo no se arma, y se dice por legajo',async()=>{
 const input=agencyInput(s=>{s.concepts.push(agencyRow(s.employees[0],'44','remuneration','9000.00'));});
 const {source}=await sourceOf(input),file=ownDedicationFile(source,{concept:'44',jurisdiction:'all'});
 assert.equal(source.people['44'],1);assert.equal(file.canExport,false);assert.equal(file.name,null);
 assert.deepEqual(reasons(file).map(([l])=>l),['1001']);assert.match(reasons(file)[0][1],/guarda el importe del concepto 44 pero no el porcentaje.*Relojes → Mayor dedicación y Full Time/);
 const empty=ownDedicationFile(source,{concept:'95',jurisdiction:'all'});assert.equal(empty.canExport,false);assert.deepEqual(empty.review,[]);
 assert.throws(()=>ownDedicationFile(source,{concept:'97',jurisdiction:'all'}),/44.*95/);
 // Lectura exacta del porcentaje guardado como cantidad: decimal o fracción; nunca se redondea.
 assert.equal(ownAgencyPercentHundredths('25.00'),2500n);assert.equal(ownAgencyPercentHundredths('100'),10000n);assert.equal(ownAgencyPercentHundredths({numerator:'25',denominator:'2'}),1250n);
 assert.equal(ownAgencyPercentHundredths('12.345'),null);assert.equal(ownAgencyPercentHundredths({numerator:'1',denominator:'3'}),null);assert.equal(ownAgencyPercentHundredths(25),null);
});

test('la fuente deja de valer si cambian los cierres o el padrón',async()=>{
 const {source,detail,roster}=await sourceOf();
 assert.equal(ownAgencySourceUnchanged(source,detail,roster),true);assert.equal(trustedOwnAgencySource(source),source);
 const input=agencyInput(),other=nativeRoster(agencyRoster(input,()=>({}),{snapshot:'b'.repeat(64)}));
 assert.equal(ownAgencySourceUnchanged(source,detail,other),false);
 const moved=await verifiedOwnCloseDetail(agencyInput(s=>{s.concepts.push(agencyRow(s.employees[3],'601','deduction','1.00'));}).details[0]);
 assert.equal(ownAgencySourceUnchanged(source,moved,roster),false);
 assert.throws(()=>trustedOwnAgencySource(structuredClone(source)),/Volvé a buscar/);
});

test('la planilla de control es un Excel con los mismos renglones, importes numéricos exactos, totales y los códigos escritos',async()=>{
 const {unzipSync,strFromU8}=await import('fflate');
 const {source}=await sourceOf(),file=ownOsepFile(source,osep({bankruptLegajos:['7']})),rows=ownAgencyControlRows(file.control);
 assert.deepEqual(rows[0].slice(0,8),['PERIODO','LEGAJO','DOCUMENTO','APELLIDO Y NOMBRE','AP. PATRONAL','HABERES SUJETOS A DESC.','NETOS A PAGAR','OSEP CUOTA']);
 assert.equal(rows.length,4);assert.deepEqual(rows[1].slice(0,4),['202608','7','5111224','Ñandú, Inés']);assert.deepEqual(rows[1][4],{cents:'1800000'});assert.equal(rows[1][15],'SI');
 assert.equal(rows[3][0],'TOTAL');assert.deepEqual(rows[3][7],{cents:'4000000'});
 const bytes=ownAgencyControlXlsx(file.control);assert.equal(bytes[0],0x50);assert.equal(bytes[1],0x4b);
 const zip=unzipSync(bytes),sheet=strFromU8(zip['xl/worksheets/sheet1.xml']),notes=strFromU8(zip['xl/worksheets/sheet2.xml']),book=strFromU8(zip['xl/workbook.xml']);
 assert.match(book,/<sheet name="AGENTES MUNICIPALES 08.2026"/);assert.match(sheet,/<c r="E2" s="1"><v>18000\.00<\/v><\/c>/);assert.match(sheet,/<c r="H4" s="3"><v>40000\.00<\/v><\/c>/);
 assert.match(sheet,/Ñandú, Inés/);assert.ok(!sheet.includes('<f>'),'sin fórmulas');
 assert.match(notes,/Legajos concursados \(SI\)/);assert.match(notes,/lo manda la oficina/);assert.match(notes,/Registro final de 25 bytes/);
 assert.equal(ownAgencyControlFileName(file.name),'CONTROL osep 082026 - AGENTES MUNICIPALES.xlsx');
 const insurance=ownSeguroMutualFile(source,seguro());assert.match(strFromU8(unzipSync(ownAgencyControlXlsx(insurance.control))['xl/workbook.xml']),/<sheet name="1000320260831"/);
});

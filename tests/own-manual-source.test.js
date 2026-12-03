// Fuente del mes para las «Entregas de la oficina»: verificación de cierres, ficha por legajo y lectura de a un cierre.
import test from 'node:test';
import assert from 'node:assert/strict';
import {manualSource,manualInput,manualRoster} from './fixtures/own-manual-synthetic.js';
import {OWN_MANUAL_TYPES,OWN_MANUAL_READ,ownManualConcept,ownManualTotal,ownManualConcepts,ownManualReady,ownManualSourceUnchanged,trustedOwnManualSource,verifiedOwnManualSource} from '../assets/own-manual-source-model.js';
import {loadOwnManualSource,ownManualSourceIsCurrent,OWN_MANUAL_BUSY_RETRIES} from '../assets/own-manual-source-client.js';
import {OWN_CLOSE_NOMINAL} from '../assets/own-payroll-close-model.js';
import {manualXlsx,manualSheetName,manualColumn,manualCentsText,text,number,formula} from '../assets/own-manual-xlsx.js';
import {manualDocx} from '../assets/own-manual-docx.js';
import {unzipStored} from './fixtures/own-manual-unzip.js';

const PEOPLE=[
 {legajo:'101',monthly:[[1,'remuneration','1000.00'],[301,'non_remuneration','70.00'],[550,'non_remuneration','30.00'],[600,'deduction','110.00'],[703,'employer_contribution','107.53'],[900,'auxiliary','33.36666667']],supplementary:[[550,'non_remuneration','240.00'],[601,'deduction','12.00']]},
 {legajo:'7',jurisdiction:'55',monthly:[[1,'remuneration','500.00'],[993,'auxiliary','499.99'],[600,'deduction','55.00']]},
 {legajo:'55',jurisdiction:null,rosterJurisdiction:'42',vacation:[[550,'non_remuneration','240.00']]},
];

test('ficha por legajo: conceptos por tipo de liquidación, totales guardados o derivados y jurisdicción',async()=>{
 const {source}=await manualSource(PEOPLE),by=Object.fromEntries(source.people.map(p=>[p.legajo,p]));
 assert.deepEqual(OWN_MANUAL_READ,OWN_CLOSE_NOMINAL);assert.deepEqual(source.types,['monthly','vacation','supplementary']);
 assert.deepEqual(source.people.map(p=>p.legajo),['7','55','101']);assert.equal(source.groupCount,3);assert.deepEqual(source.issues,[]);
 const p=by['101'];
 // Derivados: 993 = remunerativo; 995 = asignaciones (códigos 300 a 399); 994 = resto de lo no remunerativo; 996; 990.
 assert.deepEqual(['993','994','995','996','990'].map(code=>ownManualTotal(p,code)),[100000n,27000n,7000n,12200n,10753n]);
 assert.equal(ownManualTotal(p,'994',['monthly']),3000n);assert.equal(ownManualConcept(p,['550','600'],['supplementary']),24000n);
 assert.deepEqual([...ownManualConcepts(p,undefined,'deduction')],[['600',11000n],['601',1200n]]);
 // El total que guardó el cierre manda sobre el derivado (acá 499,99 contra 500,00 de conceptos).
 assert.equal(ownManualTotal(by['7'],'993'),49999n);assert.equal(by['7'].jurisdiction,'55');
 // Sin jurisdicción en el cierre: la del padrón actual, y se cuenta.
 assert.equal(by['55'].jurisdiction,'42');assert.equal(by['55'].jurisdictionOrigin,'padrón');assert.equal(source.jurisdictionFromRoster,1);
 assert.ok(Object.isFrozen(source)&&Object.isFrozen(source.people));assert.equal(ownManualReady(source),source);
 assert.throws(()=>trustedOwnManualSource({...source}),/Volvé a buscar/);
});

test('nada se completa: un legajo sin jurisdicción queda como observación y no se genera nada',async()=>{
 const {source}=await manualSource([{legajo:'1',monthly:[[1,'remuneration','10.05']]},{legajo:'2',jurisdiction:null,rosterJurisdiction:null,monthly:[[1,'remuneration','5.00']]}]);
 assert.equal(source.issues.length,1);assert.equal(source.issues[0].legajo,'2');assert.match(source.issues[0].reason,/jurisdicción/);
 assert.throws(()=>ownManualReady(source),/1 observaciones \(legajo 2/);
 const input=manualInput(PEOPLE);
 await assert.rejects(verifiedOwnManualSource('2026-08',input.details.slice(1),input.receipts,null),/No se reunieron los cierres completos/);
});

function transport(people=PEOPLE){
 const input=manualInput(people),state={calls:[],running:0,max:0,fail:null,input};
 const serve=async(label,work)=>{state.calls.push(label);state.running++;state.max=Math.max(state.max,state.running);await new Promise(resolve=>setTimeout(resolve,1));
  try{const error=state.fail?.(label,state);if(error)throw error;return structuredClone(work());}finally{state.running--;}};
 return {state,options:{session:async()=>{state.calls.push('session');},wait:async()=>{},
  read:params=>serve(params.resource,()=>{
   if(params.resource==='report-census')throw Object.assign(Error('censo no habilitado'),{status:400,code:'OWN_CLOSE_INPUT'});
   if(params.resource==='detail')return input.details.find(d=>d.liquidationType===params.liquidationType);
   const receipt=input.receipts.find(r=>r.groupId===params.id);assert.ok(receipt,'cierre desconocido');return receipt;}),
  readRoster:()=>serve('roster',()=>manualRoster(people))}};
}

test('lectura: todos los tipos del mes, cada cierre de a uno, padrón y control final; después, control liviano',async()=>{
 const {state,options}=transport(),progress=[];
 const source=await loadOwnManualSource({period:'2026-08'},{...options,progress:text=>progress.push(text)});
 const n=OWN_MANUAL_TYPES.length;
 assert.deepEqual(state.calls,['session','report-census',...Array(n).fill('detail'),'group','group','group','roster',...Array(n).fill('detail'),'session']);
 assert.equal(state.max,1,'nunca dos lecturas a la vez');assert.equal(source.people.length,3);assert.ok(progress.some(t=>/Leyendo cierres: 3 de 3/.test(t)));
 state.calls.length=0;assert.equal(await ownManualSourceIsCurrent(source,options),true);
 assert.deepEqual(state.calls,['session',...Array(n).fill('detail'),'roster','session']);
 // Un cierre reabierto después de la lectura: la fuente deja de ser actual.
 state.input.details[0].groups[0].state='reopened';state.input.details[0].groups[0].reopenedAt='2026-10-06T10:00:00.000Z';
 const fresh=[];for(const type of OWN_MANUAL_TYPES)fresh.push(state.input.details.find(d=>d.liquidationType===type));
 assert.equal(ownManualSourceUnchanged(source,fresh.map(d=>structuredClone(d)),(await manualSource(PEOPLE)).roster),false);
});

test('lectura: un rechazo corta todo (sin fuente parcial); servidor ocupado se reintenta con paciencia',async()=>{
 const broken=transport();let groups=0;
 broken.state.fail=label=>label==='group'&&++groups===2?Object.assign(Error('Sin permiso'),{status:403,code:'FORBIDDEN'}):null;
 await assert.rejects(loadOwnManualSource({period:'2026-08'},broken.options),/Sin permiso/);
 assert.equal(broken.state.calls.filter(c=>c==='group').length,2);assert.ok(!broken.state.calls.includes('roster'));
 const busy=transport();let tries=0;
 busy.state.fail=label=>label==='roster'&&++tries<=2?Object.assign(Error('ocupado'),{status:409,code:'OWN_CLOSE_BUSY'}):null;
 assert.equal((await loadOwnManualSource({period:'2026-08'},busy.options)).people.length,3);assert.equal(tries,3);
 const stuck=transport();stuck.state.fail=label=>label==='roster'?Object.assign(Error('ocupado'),{status:503,code:'OWN_CLOSE_BUSY'}):null;
 await assert.rejects(loadOwnManualSource({period:'2026-08'},stuck.options),/sigue ocupado/);
 assert.equal(stuck.state.calls.filter(c=>c==='roster').length,OWN_MANUAL_BUSY_RETRIES+1);
 await assert.rejects(loadOwnManualSource({period:'2026-13'},transport().options),/Elegí el mes/);
});

test('armadores: Excel con hojas, números exactos y fórmulas con valor; Word con párrafos y tablas',()=>{
 const bytes=manualXlsx([{name:'Hoja: uno/dos',rows:[[text('Título',true),number('12'),formula('B1*2',2400n)],[text('=HYPERLINK("x")')]],merges:['A1:A2'],widths:[20,10,10],freeze:1},{name:'Otra',rows:[[]]}]),files=unzipStored(bytes);
 assert.match(files['xl/workbook.xml'],/<sheet name="Hoja uno dos"/);
 assert.match(files['xl/worksheets/sheet1.xml'],/<c r="C1" s="2"><f>B1\*2<\/f><v>24\.00<\/v><\/c>/);
 // Un texto que empieza con «=» queda como texto: nunca se convierte en fórmula.
 assert.match(files['xl/worksheets/sheet1.xml'],/t="inlineStr"><is><t xml:space="preserve">=HYPERLINK\(&quot;x&quot;\)<\/t>/);
 assert.throws(()=>manualXlsx([{name:'a',rows:[[{n:'1e5'}]]}]),/Número inválido/);assert.throws(()=>manualXlsx([{name:'a',rows:[[{f:'=1+1',n:'2'}]]}]),/Fórmula no admitida/);
 assert.throws(()=>manualXlsx([{name:'a',rows:[[{f:'HYPERLINK("http://x")',n:'0'}]]}]),/Fórmula no admitida/);assert.throws(()=>manualXlsx([{name:'A',rows:[]},{name:'a',rows:[]}]),/mismo nombre/);
 const sheetName=manualSheetName("'PÉREZ: JUAN/A' "+'x'.repeat(40));assert.ok(sheetName.length<=31&&!/[:\\/?*\[\]]|^'|'$/.test(sheetName));assert.equal(manualColumn(27),'AB');assert.equal(manualCentsText(-5n),'-0.05');
 const doc=unzipStored(manualDocx({blocks:[{p:'Hola & <chau>',align:'right',bold:true},{table:[['A','B'],['1','2']]}],landscape:true}))['word/document.xml'];
 assert.match(doc,/Hola &amp; &lt;chau&gt;/);assert.match(doc,/w:orient="landscape"/);assert.match(doc,/<w:tbl>/);
 assert.throws(()=>manualDocx({blocks:[{table:[['A','B'],['1']]}]}),/Tabla inválida/);
});

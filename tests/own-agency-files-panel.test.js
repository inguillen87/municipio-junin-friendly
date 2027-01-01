// Pantalla real «OSEP y Seguro Mutual» de Liquidaciones. DOM mínimo en memoria; HTTP, cierres, padrón y cuentas son sintéticos.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mountOwnAgencyFiles,ownAgencyLegajoList,OWN_AGENCY_TASK,OWN_AGENCY_FILE_CHOICES} from '../assets/own-agency-files-panel.js';
import {OWN_CLOSE_NOMINAL} from '../assets/own-payroll-close-model.js';
import {parsePayrollOsep206} from '../assets/payroll-osep-206-generator.js';
import {parseSeguroMutual121} from '../assets/payroll-seguro-mutual-121.js';
import {menuShortcuts,MENU_SHORTCUTS} from '../assets/work-area-model.js';
import {agencyInput,agencyRoster,AGENCY_BONUS_CONCEPTS} from './fixtures/own-agency-files-synthetic.js';
import {reportCensusFixture} from './fixtures/own-payroll-report-census-synthetic.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const settle=async(done,label='la pantalla')=>{for(const until=Date.now()+20000;Date.now()<until;){if(done())return;await tick();}assert.fail('No terminó: '+label);};
class Control{
 children=[];events=new Map();textContent='';value='';hidden=false;disabled=false;open=false;checked=false;
 replaceChildren(...children){this.children=children;this.value='';}
 removeAttribute(name){delete this[name];}
 addEventListener(event,fn){this.events.set(event,fn);}
 fire(event){if(!this.disabled)return this.events.get(event)?.();}
}
function setup(t,{caps=OWN_CLOSE_NOMINAL,roster=null,inputs={}}={}){
 const nodes=new Map(),lookup=key=>{const n=nodes.get(key);assert.ok(n,'falta el control '+key);return n;};
 const state={requests:[],active:0,peak:0,input:agencyInput(),roster:null,caps:[...caps],blobs:[],urls:[],revoked:[],listeners:new Map()};
 state.roster=roster?roster(state.input):agencyRoster(state.input);
 const closes={monthly:state.input,...inputs};let reading='monthly';
 const doc=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>new Control(),getElementById:()=>null,addEventListener:(name,fn)=>state.listeners.set(name,fn)}});
 t.after(()=>{if(doc)Object.defineProperty(globalThis,'document',doc);else delete globalThis.document;});
 const OriginalBlob=globalThis.Blob;
 t.mock.method(globalThis,'Blob',class extends OriginalBlob{constructor(...parts){super(...parts);state.blobs.push(this);}});
 t.mock.method(URL,'createObjectURL',blob=>{state.urls.push(blob);return 'blob:synthetic-'+state.urls.length;});
 t.mock.method(URL,'revokeObjectURL',url=>state.revoked.push(url));
 const json=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:{'Content-Type':'application/json'}});
 t.mock.method(globalThis,'fetch',async(url,options={})=>{
  const parsed=new URL(url,'https://demo.invalid'),params=Object.fromEntries(parsed.searchParams);
  assert.ok(!options.method||options.method==='GET','sólo lecturas');assert.equal(options.credentials,'same-origin');
  const label=parsed.pathname==='/api/internal-auth'?'auth':params.resource;
  state.requests.push(label);state.active++;state.peak=Math.max(state.peak,state.active);
  try{
   await tick();
   if(label==='auth')return json(200,{ok:true,authenticated:true,sessionVersion:2,user:{id:'synthetic-user',email:'qa@example.invalid'},
    access:{context:'tenant',tenant:{id:'00000000-0000-4000-8000-000000000001',roleKey:'synthetic-reviewer'},tenantCapabilities:state.caps},expiresAt:new Date(Date.now()+3600000).toISOString()});
   if(parsed.pathname==='/api/internal-own-payroll-close'){
    if(label==='report-census'){reading=params.liquidationType;const input=closes[reading];
     return json(200,{ok:true,data:reportCensusFixture({query:{from:'2026-08',types:[reading]},details:(input??state.input).details,receipts:input?input.receipts:[]},{period:params.period,liquidationType:reading})});}
    if(label==='group')return json(200,{ok:true,data:closes[reading].receipts.find(r=>r.groupId===params.id)});
   }
   if(parsed.pathname==='/api/internal-data'&&label==='nativeroster'){assert.equal(params.status,'all');assert.equal(params.schema,'2');return json(200,{ok:true,data:state.roster});}
   throw Error('Pedido inesperado: '+url);
  }finally{state.active--;}
 });
 const host={dataset:{},classList:{add(){}},
  set innerHTML(html){for(const m of html.matchAll(/<[\w-]+\b([^>]*\bdata-ag-([\w-]+)\b[^>]*)>/g)){const n=new Control();n.hidden=/\bhidden\b/.test(m[1]);n.disabled=/\bdisabled\b/.test(m[1]);n.value=/\bvalue="([^"]*)"/.exec(m[1])?.[1]??'';n.checked=/\bchecked\b/.test(m[1]);nodes.set(m[2],n);}state.html=html;},
  querySelector(selector){return nodes.get(selector.slice(9,-1));}};
 const panel=mountOwnAgencyFiles(host);
 const task=id=>state.listeners.get('taskchange')({detail:{id}});
 const status=()=>lookup('status').textContent;
 const idle=()=>settle(()=>!lookup('load').disabled,'la lectura');
 const load=async(period='2026-08',types=['monthly'])=>{lookup('period').value=period;for(const key of ['monthly','first-fortnight','sac','vacation','supplementary','final','other'])lookup('type-'+key).checked=types.includes(key);lookup('load').fire('click');await tick();await idle();};
 const choose=(file,jurisdiction)=>{const select=lookup('file');assert.ok(select.children.some(c=>c.value===file),'no se ofrece '+file);select.value=file;select.fire('change');
  const j=lookup('jurisdiction');if(jurisdiction!==undefined){assert.ok(j.children.some(c=>c.value===jurisdiction),'no se ofrece la jurisdicción '+jurisdiction);j.value=jurisdiction;j.fire('change');}};
 const build=async()=>{lookup('build').fire('click');await tick();await idle();};
 const noDownload=()=>{for(const key of ['download','download-control']){assert.equal(lookup(key).hidden,true);assert.equal(lookup(key).href,undefined);}assert.equal(lookup('preview').textContent,'');};
 const items=key=>lookup(key).children.map(c=>c.textContent);
 return {state,host,panel,lookup,status,task,load,choose,build,noDownload,items};
}

test('la pantalla dice la verdad sobre el archivo y no pide nada hasta que se abre la tarea y se busca',async t=>{
 const p=setup(t);
 assert.match(p.state.html,/<h2>OSEP y Seguro Mutual<\/h2>/);
 assert.match(p.state.html,/mismo diseño que la oficina manda hoy con GRH\. MuniControl lo arma y lo descarga; no lo presenta ante nadie: lo manda la oficina\./);
 assert.doesNotMatch(p.state.html,/PREPARATION|preparación|homolog|referencia/i);
 assert.match(p.state.html,/No sabemos qué significa cada uno de estos códigos/);
 assert.deepEqual(p.state.requests,[]);assert.equal(p.lookup('build').disabled,true);assert.equal(p.lookup('file').disabled,true);
 p.task(OWN_AGENCY_TASK);
 assert.match(p.status(),/Elegí el mes cerrado y buscá los cierres propios/);
 assert.equal(p.lookup('type-monthly').checked,true,'por omisión, sólo la mensual');assert.equal(p.lookup('type-vacation').checked,false);
 p.lookup('load').fire('click');await tick();await settle(()=>!p.lookup('load').disabled);
 assert.match(p.status(),/Elegí el mes y el tipo de liquidación/);assert.deepEqual(p.state.requests,[]);
 p.lookup('period').value='2026-08';p.lookup('type-monthly').checked=false;p.lookup('load').fire('click');await tick();await settle(()=>!p.lookup('load').disabled);
 assert.match(p.status(),/Marcá al menos una liquidación del mes/);assert.deepEqual(p.state.requests,[]);
 assert.deepEqual(OWN_AGENCY_FILE_CHOICES.map(([value])=>value),['osep','seguro','amount:97','amount:195','dedication:44','dedication:95']);
});

test('OSEP: lee los cierres de a uno, muestra los totales de control y descarga el TXT de 206 y la planilla',async t=>{
 const p=setup(t);p.task(OWN_AGENCY_TASK);await p.load();
 assert.equal(p.state.peak,1,'las lecturas van de a una');
 assert.deepEqual(p.state.requests,['auth','report-census','group','nativeroster','report-census','auth']);
 assert.match(p.lookup('summary').textContent,/Cierre propio de MuniControl · agosto de 2026 · Mensual · 1 cierre vigente · 4 legajos cerrados \(jurisdicción 42: 2; jurisdicción 55: 2\)\./);
 assert.match(p.lookup('summary').textContent,/Con conceptos de OSEP: 3\. Con seguro mutual: 3\. Arraigo \(97\): 1\. Garantía \(195\): 2\. Mayor dedicación \(44\): 0\. Full Time \(95\): 0\./);
 assert.deepEqual(p.lookup('file').children.map(o=>o.value),['','osep','seguro','amount:97','amount:195','dedication:44','dedication:95']);
 p.noDownload();assert.equal(p.lookup('build').disabled,true);
 p.choose('osep');assert.equal(p.lookup('osep-options').hidden,false);assert.equal(p.lookup('seguro-options').hidden,true);assert.equal(p.lookup('build').disabled,true,'falta la jurisdicción');
 assert.deepEqual(p.lookup('jurisdiction').children.map(o=>o.value),['','42','55']);
 p.choose('osep','42');p.lookup('bankrupt').value=' 7 ';
 await p.build();
 assert.equal(p.lookup('lines').textContent,'2');assert.equal(p.lookup('people').textContent,'2');assert.equal(p.lookup('review-count').textContent,'0');assert.equal(p.lookup('review').hidden,true);
 assert.deepEqual(p.items('totals').slice(0,4),['Haberes sujetos a descuento (993 + 994): $ 817.765,97','Neto a pagar: $ '+(()=>{const e=p.state.input.receipts[0].snapshot.employees,n=(BigInt(e[0].totals.net.replace('.',''))+BigInt(e[2].totals.net.replace('.',''))).toString();return n.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+n.slice(-2);})(),'Aporte patronal (701): $ 48.000,00','OSEP cuota (601): $ 40.000,00']);
 assert.ok(p.items('totals').includes('OSEP voluntario puro (602 + 608): $ 150,50'));
 assert.ok(p.items('notes-list').some(text=>/Legajos concursados \(SI\): 7/.test(text)));
 const link=p.lookup('download'),control=p.lookup('download-control');
 assert.equal(link.hidden,false);assert.equal(link.download,'osep 082026 - AGENTES MUNICIPALES.txt');assert.equal(link.textContent,'Descargar osep 082026 - AGENTES MUNICIPALES.txt');
 assert.equal(control.hidden,false);assert.equal(control.download,'CONTROL osep 082026 - AGENTES MUNICIPALES.xlsx');
 assert.equal(p.state.blobs.length,2);assert.equal(p.state.blobs[0].type,'text/plain;charset=windows-1252');
 const bytes=new Uint8Array(await p.state.blobs[0].arrayBuffer()),read=parsePayrollOsep206(bytes);
 assert.equal(bytes.length,2*208);assert.deepEqual(read.rows.map(r=>[r.legajo,r.bankrupt,r.quotaCents]),[['7',true,'1500000'],['1001',false,'2500000']]);
 assert.match(p.lookup('preview').textContent,/^2026080000000305111224000000000007Ñandú, Inés/);
 assert.match(p.status(),/Archivo completo: 2 renglones\. Revisá los totales contra tu control antes de mandarlo\. MuniControl no lo presenta: lo mandás vos, como siempre\./);
 // Antes de armar volvió a comprobar cuenta, cierres y padrón.
 assert.deepEqual(p.state.requests.slice(6),['auth','report-census','nativeroster','auth']);
});

test('Seguro Mutual: al elegir la jurisdicción carga los códigos observados y la fecha de fin de mes; descarga el TXT de 121',async t=>{
 const p=setup(t);p.task(OWN_AGENCY_TASK);await p.load();
 p.choose('seguro','55');
 assert.equal(p.lookup('seguro-options').hidden,false);assert.equal(p.lookup('date').value,'2026-08-31');
 assert.equal(p.lookup('policy').value,'00020008');assert.equal(p.lookup('file-code').value,'20008');assert.equal(p.lookup('seguro-doc').value,'1');assert.equal(p.lookup('cahi').value,'00');assert.equal(p.lookup('sede').value,'N');
 p.choose('seguro','42');assert.equal(p.lookup('policy').value,'00010039');assert.equal(p.lookup('file-code').value,'10003');
 await p.build();
 assert.equal(p.lookup('download').download,'1000320260831.txt');assert.equal(p.lookup('download-control').download,'CONTROL 1000320260831.xlsx');
 const read=parseSeguroMutual121(new Uint8Array(await p.state.blobs[0].arrayBuffer()));
 assert.deepEqual(read.rows.map(r=>[r.cuil,r.c606Cents,r.c607Cents,r.c612Cents,r.policyCode,r.date]),[['20051112246','120000','0','0','00010039','20260831'],['20201112226','120000','80000','30000','00010039','20260831']]);
 assert.deepEqual(p.items('totals'),['Seguro mutual (606): $ 2.400,00','Seguro mutual cónyuge (607): $ 800,00','Seguro mutual hijo (612): $ 300,00','Retroactivo 666 que NO viaja en el archivo: 1 persona · $ 55,00']);
 assert.ok(p.items('notes-list').some(text=>/Código de la jurisdicción.*significado sin confirmar.*00010039 \(valor observado en agosto de 2026\)/.test(text)));
 // Garantía: las dos jurisdicciones juntas por omisión.
 p.choose('amount:195');assert.deepEqual(p.lookup('jurisdiction').children.map(o=>o.value),['all','42','55']);assert.equal(p.lookup('jurisdiction').value,'all');
 await p.build();
 assert.equal(p.lookup('download').download,'195082026.TXT');assert.deepEqual(p.items('totals'),['Total del concepto 195: $ 2.600,65']);
 assert.equal(Buffer.from(await p.state.blobs.at(-2).arrayBuffer()).toString('latin1'),'000000150000099.90\r\n000010010002500.75\r\n');
 assert.ok(p.state.revoked.length>=2,'las descargas anteriores se retiran');
});

test('mensual y bono del mismo mes: cada tipo se lee completo, de a un cierre, y el archivo de OSEP los suma por legajo',async t=>{
 const p=setup(t,{inputs:{vacation:agencyInput(null,'vacation',AGENCY_BONUS_CONCEPTS)}});p.task(OWN_AGENCY_TASK);await p.load('2026-08',['monthly','vacation']);
 assert.equal(p.state.peak,1);
 assert.deepEqual(p.state.requests,['auth','report-census','group','nativeroster','report-census','auth','auth','report-census','group','nativeroster','report-census','auth']);
 assert.match(p.lookup('summary').textContent,/agosto de 2026 · Mensual \+ Vacaciones · 2 cierres vigentes · 4 legajos cerrados/);
 p.choose('osep','42');await p.build();
 assert.match(p.lookup('control').textContent,/^Origen: cierre propio de MuniControl \(agosto de 2026, Mensual \+ Vacaciones\)\./);
 assert.ok(p.items('totals').includes('OSEP cuota (601): $ 45.000,00'),'40.000 de la mensual + 5.000 del bono');
 assert.ok(p.items('notes-list').some(text=>/Liquidaciones del mes incluidas \(se suman por legajo\): Mensual \+ Vacaciones/.test(text)));
 assert.equal(p.lookup('download').download,'osep 082026 - AGENTES MUNICIPALES.txt');
 // Un tipo marcado sin cierres no se saltea en silencio.
 await p.load('2026-08',['monthly','sac']);
 assert.match(p.status(),/No hay cierres propios vigentes de agosto de 2026 \(Aguinaldo\)\. Desmarcá esa liquidación o cerrala, y volvé a buscar\./);
 assert.equal(p.lookup('summary').hidden,true);assert.equal(p.lookup('file').disabled,true);p.noDownload();
});

test('si falta un dato no hay descarga: la lista dice qué falta en cada legajo y dónde cargarlo',async t=>{
 const p=setup(t,{roster:input=>agencyRoster(input,i=>i===0?{name:'KOŁO, DEMO'}:{})});p.task(OWN_AGENCY_TASK);await p.load();
 p.choose('osep','42');p.lookup('bankrupt').value='7, x9';await p.build();
 assert.match(p.status(),/En «Legajos concursados» escribí sólo números de legajo separados por coma/);p.noDownload();
 p.lookup('bankrupt').value='';await p.build();
 assert.equal(p.lookup('result').hidden,false);assert.equal(p.lookup('review').hidden,false);assert.equal(p.lookup('review-count').textContent,'1');assert.equal(p.lookup('lines').textContent,'0');
 assert.deepEqual(p.items('review-list'),['Legajo 1001 · KOŁO, DEMO: el nombre tiene un carácter que no existe en Windows-1252 (el archivo no lo puede escribir). Corregilo en Personal → ficha de la persona.']);
 assert.match(p.status(),/No se generó el archivo: 1 legajo tiene datos que faltan o no entran en el diseño\. Mirá la lista: dice qué falta en cada uno y dónde cargarlo/);
 p.noDownload();assert.equal(p.state.blobs.length,0);
 // Mayor dedicación sin nadie: se dice claro, sin inventar observaciones.
 p.choose('dedication:44');await p.build();
 assert.match(p.status(),/nadie tiene esos conceptos en la jurisdicción elegida/);p.noDownload();
});

test('sin permiso no se lee nada; al salir de la tarea se retira lo leído',async t=>{
 const denied=setup(t,{caps:['payroll.read']});denied.task(OWN_AGENCY_TASK);await denied.load();
 assert.match(denied.status(),/no tiene permiso para leer los cierres propios con el detalle por persona/);assert.deepEqual(denied.state.requests,['auth']);
 assert.equal(denied.lookup('file').disabled,true);
});
test('salir de la tarea retira el resumen, el resultado y las descargas',async t=>{
 const p=setup(t);p.task(OWN_AGENCY_TASK);await p.load();p.choose('amount:97');await p.build();
 assert.equal(p.lookup('download').hidden,false);assert.equal(p.lookup('download').download,'97082026.TXT');
 p.task('resumen');
 assert.equal(p.lookup('summary').hidden,true);assert.equal(p.lookup('result').hidden,true);p.noDownload();assert.equal(p.lookup('file').disabled,true);
 assert.equal(p.state.revoked.length,2);
});

test('legajos concursados: se aceptan comas, espacios y punto y coma; cualquier otra cosa se rechaza',()=>{
 assert.deepEqual(ownAgencyLegajoList(' 12, 345 ;7\n007 '),['12','345','7']);assert.deepEqual(ownAgencyLegajoList(''),[]);
 assert.throws(()=>ownAgencyLegajoList('12, doce'),/sólo números de legajo/);assert.throws(()=>ownAgencyLegajoList('0'),/sólo números de legajo/);
});

test('la tarea está en el menú de Liquidaciones, en el armado publicado y en el buscador con las palabras de la oficina',()=>{
 const navigation=fs.readFileSync('assets/payroll-navigation.js','utf8'),build=fs.readFileSync('scripts/build-friendly.mjs','utf8');
 // Menú por pasos del mes: OSEP y Seguro Mutual van en «6 · Banco y archivos», junto al F.931.
 assert.match(navigation,/label:'6 · Banco y archivos',tasks:\[[^\]]*'f931','osep-seguro'/);
 assert.match(navigation,/\{id:'osep-seguro',label:'OSEP y Seguro Mutual',nodes:\[agencyFiles\]\}/);assert.match(navigation,/mountOwnAgencyFiles\(agencyFiles\)/);
 for(const file of ['fixed-width-1252.js','payroll-seguro-mutual-121.js','payroll-simple-fixed-files.js','own-agency-files-model.js','own-agency-files-export.js','own-agency-files-panel.js','own-agency-files-panel.css'])assert.ok(build.includes("'assets/"+file+"'"),file+' debe estar en el armado');
 const HREF='/nomina#'+OWN_AGENCY_TASK;
 for(const query of ['osep','OSEP','seguro mutual','Seguro Mutual','mayores','full','full time','osep 206','obra social'])assert.equal(menuShortcuts(query)[0]?.href,HREF,'«'+query+'» no lleva a OSEP y Seguro Mutual');
 // Arraigo y garantía: primero el cálculo (Novedades); las constancias de OSEP y Seguro Mutual siguen en la lista.
 for(const query of ['arraigo','garantía','garantia']){assert.equal(menuShortcuts(query)[0]?.href,'/novedades-nomina.html#arraigo-garantia');assert.ok(menuShortcuts(query).some(s=>s.href===HREF),'«'+query+'» también encuentra OSEP y Seguro Mutual');}
 assert.equal(MENU_SHORTCUTS.filter(s=>s.href===HREF).length,1);
 // No tapa los atajos que ya existían.
 assert.equal(menuShortcuts('mutual')[0].href,'/nomina#archivos-entidades');assert.equal(menuShortcuts('seguros')[0].href,'/nomina#archivos-entidades');assert.equal(menuShortcuts('sindicato')[0].href,'/nomina#archivos-entidades');
 assert.equal(menuShortcuts('banco')[0].href,'/nomina#banco');assert.equal(menuShortcuts('931')[0].href,'/nomina#f931');assert.equal(menuShortcuts('art')[0].href,'/nomina#art');
 assert.ok(menuShortcuts('mutual').some(s=>s.href===HREF),'«mutual» también ofrece OSEP y Seguro Mutual');
});

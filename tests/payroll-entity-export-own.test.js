// Panel real de «Archivos para entidades», origen «Cierre propio de MuniControl». DOM mínimo en memoria; HTTP,
// cierres, padrón y cuentas son sintéticos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mountEntityExport} from '../assets/payroll-entity-export-panel.js';
import {entityExportResponse,entityDiscountFile,entityFileBytes} from '../assets/entity-discount-export.js';
import {OWN_CLOSE_NOMINAL} from '../assets/own-payroll-close-model.js';
import {entityInput,entityRoster} from './fixtures/own-entity-export-synthetic.js';
import {reportCensusFixture} from './fixtures/own-payroll-report-census-synthetic.js';

const tick=()=>new Promise(resolve=>setImmediate(resolve));
const settle=async(done,label='la pantalla')=>{for(const until=Date.now()+20000;Date.now()<until;){if(done())return;await tick();}assert.fail('No terminó: '+label);};
class Control{
 children=[];events=new Map();textContent='';value='';hidden=false;disabled=false;open=false;
 replaceChildren(...children){this.children=children;this.value='';}
 get firstChild(){return this.children[0];}
 removeAttribute(name){delete this[name];}
 addEventListener(event,fn){this.events.set(event,fn);}
 fire(event){if(!this.disabled)return this.events.get(event)?.();}
}
const grhId='00000000-0000-4000-8000-000000000001';
const grhMeta={version:'payroll-entity-export.v1',found:true,datasetId:grhId,date:'2026-08-31',period:2026,month:8,type:'M'};

function setup(t,{caps=OWN_CLOSE_NOMINAL,census=true}={}){
 const nodes=new Map(),lookup=key=>{const n=nodes.get(key);assert.ok(n,'falta el control '+key);return n;};
 const state={requests:[],active:0,peak:0,input:entityInput(),roster:null,caps:[...caps],authStatus:200,user:'synthetic-user',grh:[],blobs:[],urls:[],revoked:[]};
 state.roster=entityRoster(state.input);
 const doc=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>new Control(),getElementById:()=>null}});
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
   if(label==='auth')return state.authStatus!==200?json(state.authStatus,{ok:false,error:'synthetic'}):json(200,{ok:true,authenticated:true,sessionVersion:2,user:{id:state.user,email:'qa@example.invalid'},
    access:{context:'tenant',tenant:{id:'00000000-0000-4000-8000-000000000001',roleKey:'synthetic-reviewer'},tenantCapabilities:state.caps},expiresAt:new Date(Date.now()+3600000).toISOString()});
   if(parsed.pathname==='/api/internal-own-payroll-close'){
    if(label==='report-census')return census?json(200,{ok:true,data:reportCensusFixture({query:{from:'2026-08',types:['monthly']},details:state.input.details,receipts:state.input.receipts},{period:params.period,liquidationType:params.liquidationType})}):json(400,{ok:false,code:'OWN_CLOSE_INPUT',error:'synthetic'});
    if(label==='detail')return json(200,{ok:true,data:state.input.details[0]});
    if(label==='group')return json(200,{ok:true,data:state.input.receipts.find(r=>r.groupId===params.id)});
   }
   if(parsed.pathname==='/api/internal-data'&&label==='nativeroster'){assert.equal(params.status,'all');assert.equal(params.schema,'2');return json(200,{ok:true,data:state.roster});}
   if(parsed.pathname==='/api/internal-data'&&label==='payrollentityexport'){const data=state.grh.shift();assert.ok(data,'pedido de GRH inesperado');return json(200,{ok:true,data});}
   throw Error('Pedido inesperado: '+url);
  }finally{state.active--;}
 });
 const host={id:'',classList:{add(){}},
  set innerHTML(html){for(const m of html.matchAll(/<[\w-]+\b([^>]*\bdata-ee-([\w-]+)\b[^>]*)>/g)){const n=new Control();n.hidden=/\bhidden\b/.test(m[1]);n.disabled=/\bdisabled\b/.test(m[1]);nodes.set(m[2],n);}state.html=html;},
  querySelector(selector){return nodes.get(selector.slice(9,-1));}};
 const panel=mountEntityExport(host);
 const status=()=>lookup('status').textContent;
 const origin=async value=>{lookup('origin').value=value;await lookup('origin').fire('change');await tick();};
 const idle=()=>settle(()=>!lookup('own-load').disabled,'la lectura');
 const load=async(period='2026-08',type='monthly')=>{lookup('own-period').value=period;lookup('own-type').value=type;lookup('own-load').fire('click');await tick();await idle();};
 const build=async code=>{const select=lookup('own-concept');assert.ok(select.children.some(c=>c.value===code),'el concepto '+code+' no se ofrece');select.value=code;select.fire('change');lookup('own-build').fire('click');await tick();await idle();};
 const noDownload=()=>{assert.equal(lookup('download').hidden,true);assert.equal(lookup('download').href,undefined);assert.equal(lookup('preview').textContent,'');};
 return {state,host,panel,lookup,status,origin,load,build,noDownload};
}

test('el origen por omisión es GRH; elegir «Cierre propio de MuniControl» muestra sus controles sin pedir nada',async t=>{
 const p=setup(t);
 assert.match(p.state.html,/<option value="grh" selected>Liquidación incorporada de GRH[^<]*<\/option><option value="own">Cierre propio de MuniControl<\/option>/);
 assert.equal(p.host.id,'archivos-entidades');
 assert.equal(p.lookup('own').hidden,true);assert.equal(p.lookup('grh').hidden,false);
 await p.origin('own');
 assert.equal(p.lookup('own').hidden,false);assert.equal(p.lookup('grh').hidden,true);
 assert.match(p.status(),/Elegí el mes cerrado y el tipo de liquidación, y buscá los cierres propios/);
 assert.deepEqual(p.state.requests,[]);assert.equal(p.lookup('own-build').disabled,true);
 // Sin mes elegido no se pide nada.
 p.lookup('own-type').value='monthly';p.lookup('own-load').fire('click');await tick();
 await settle(()=>!p.lookup('own-load').disabled);
 assert.match(p.status(),/Elegí el mes y el tipo de liquidación/);assert.deepEqual(p.state.requests,[]);
});

test('mes con cierre propio: resumen, totales de control antes de descargar y el mismo TXT que el camino de GRH',async t=>{
 const p=setup(t);await p.origin('own');await p.load();
 assert.equal(p.state.peak,1,'las lecturas van de a una');
 assert.deepEqual(p.state.requests,['auth','report-census','group','nativeroster','report-census','auth']);
 assert.match(p.lookup('own-summary').textContent,/Cierre propio de MuniControl · agosto de 2026 · Mensual · 1 cierre vigente · 4 legajos cerrados\./);
 assert.match(p.lookup('own-summary').textContent,/Sólo entran los legajos con cierre vigente/);
 const options=p.lookup('own-concept').children;
 assert.deepEqual(options.map(o=>o.value),['','210','638','100','110','120','310']);
 assert.equal(options[2].textContent,'638 · Retención · 3 personas · $ 100.001.234,54');
 assert.match(p.status(),/6 conceptos con importes en los cierres propios/);
 p.noDownload();assert.equal(p.lookup('result').hidden,true);
 await p.build('638');
 assert.match(p.lookup('control').textContent,/^Origen: cierre propio de MuniControl \(agosto de 2026, Mensual\)\. Resumen de los cierres: 3 renglones, 3 legajos, \$ 100\.001\.234,54\. Archivo armado: 3 renglones, 3 legajos\. 1 renglón en cero no va al archivo\.$/);
 assert.equal(p.lookup('lines').textContent,'3');assert.equal(p.lookup('total').textContent,'$ 100.001.234,54');assert.equal(p.lookup('review-count').textContent,'0');
 assert.equal(p.lookup('review').hidden,true);assert.equal(p.lookup('result').hidden,false);
 const link=p.lookup('download');
 assert.equal(link.hidden,false);assert.equal(link.download,'638 082026.txt');assert.equal(link.textContent,'Descargar 638 082026.txt (cierre propio)');assert.equal(link.href,'blob:synthetic-1');
 assert.match(p.status(),/TXT completo del concepto 638 desde el cierre propio de MuniControl: 3 renglones, 3 legajos y \$ 100\.001\.234,54/);
 assert.equal(p.state.blobs.length,1);assert.equal(p.state.blobs[0].type,'text/plain;charset=windows-1252');
 // Byte por byte lo mismo que arma el camino de GRH con datos equivalentes.
 const s=p.state.input.receipts[0].snapshot,people=new Map(p.state.roster.rows.map(r=>[r.contractId,r]));
 const rows=s.concepts.filter(c=>c.conceptCode==='638'&&c.amount!=='0.00').map(c=>{const e=s.employees.find(x=>x.contractId===c.contractId),who=people.get(c.contractId);return {legajo:e.employeeNumber,amount:c.amount,sector:e.departmentCode,contractMatches:1,dni:who.dni,name:who.name,jurisdiction:e.jurisdiction.code};})
  .sort((a,b)=>a.legajo.length-b.legajo.length||(a.legajo<b.legajo?-1:1));
 const expected=entityFileBytes(entityDiscountFile(entityExportResponse({...grhMeta,concept:'638',description:null,concepts:[],rows})));
 assert.equal(Buffer.compare(Buffer.from(await p.state.blobs[0].arrayBuffer()),Buffer.from(expected)),0);
 assert.match(p.lookup('preview').textContent,/^42130500000511122/);
});

test('nunca se mezclan orígenes: cambiar de origen borra el resultado y la descarga del otro',async t=>{
 const p=setup(t);
 // Con GRH elegido y una liquidación arriba, pasar a cierre propio no deja nada de GRH en pantalla.
 p.state.grh.push({...grhMeta,concept:null,concepts:[{code:'638',lines:1,people:1,total:'5.00',description:'Concepto de prueba'}],rows:[]});
 await p.panel.setDataset(grhId,{datasetId:grhId,sourceLabel:'Origen sintético',date:'2026-08-31',closureStatus:'closed'});await tick();
 assert.equal(p.lookup('own-period').value,'2026-08','propone el mes de la liquidación elegida');
 await p.origin('own');await p.load();await p.build('638');
 assert.equal(p.lookup('download').hidden,false);
 const before=p.state.requests.length;
 // El botón de GRH no hace nada con el origen propio elegido, y elegir otra liquidación arriba tampoco toca la pantalla.
 p.lookup('concept').value='638';p.lookup('build').disabled=false;await p.lookup('build').fire('click');await tick();
 await p.panel.setDataset(grhId,{datasetId:grhId,sourceLabel:'Origen sintético',date:'2026-08-31',closureStatus:'closed'});await tick();
 assert.equal(p.state.requests.length,before);assert.equal(p.lookup('download').hidden,false);assert.match(p.lookup('download').textContent,/cierre propio/);
 // Volver a GRH retira el archivo propio y vuelve a pedir los conceptos de la liquidación.
 p.state.grh.push({...grhMeta,concept:null,concepts:[],rows:[]});
 await p.origin('grh');
 assert.deepEqual(p.state.revoked,['blob:synthetic-1']);p.noDownload();assert.equal(p.lookup('result').hidden,true);
 assert.equal(p.lookup('own').hidden,true);assert.equal(p.lookup('own-summary').hidden,true);assert.equal(p.lookup('own-build').disabled,true);
 assert.deepEqual(p.state.requests.slice(before),['payrollentityexport']);
 // De nuevo en cierre propio hay que volver a buscar: no queda nada leído.
 await p.origin('own');
 assert.equal(p.lookup('own-concept').disabled,true);assert.deepEqual(p.lookup('own-concept').children.map(o=>o.value),['']);
});

test('cambiar el mes, el tipo o el concepto retira el archivo ya armado',async t=>{
 const p=setup(t);await p.origin('own');await p.load();await p.build('210');
 assert.equal(p.lookup('download').hidden,false);
 p.lookup('own-concept').value='638';p.lookup('own-concept').fire('change');
 p.noDownload();assert.deepEqual(p.state.revoked,['blob:synthetic-1']);
 await p.build('638');assert.equal(p.lookup('download').hidden,false);
 p.lookup('own-period').value='2026-09';p.lookup('own-period').fire('change');
 p.noDownload();assert.match(p.status(),/Cambió el mes o el tipo\. Buscá los cierres de nuevo\./);assert.equal(p.lookup('own-build').disabled,true);
});

test('mes sin cierre propio: lo dice claro y ofrece el otro origen, sin archivo',async t=>{
 const p=setup(t);await p.origin('own');await p.load('2026-09');
 assert.match(p.status(),/^No hay cierres propios vigentes de septiembre de 2026 \(Mensual\)\..*cambiá el origen a «Liquidación incorporada de GRH»\.$/);
 assert.ok(!p.state.requests.includes('group'));p.noDownload();assert.equal(p.lookup('own-build').disabled,true);
});

test('una persona que falta en el padrón bloquea el archivo y se lista por legajo',async t=>{
 const p=setup(t);const full=p.state.roster;
 p.state.roster={...full,rows:full.rows.slice(1),total:3,people:3,counts:{...full.counts,active:3}};
 await p.origin('own');await p.load();await p.build('638');
 p.noDownload();assert.equal(p.state.blobs.length,0);
 assert.equal(p.lookup('review').hidden,false);assert.equal(p.lookup('review-count').textContent,'1');assert.equal(p.lookup('lines').textContent,'2');
 assert.equal(p.lookup('review-list').children[0].textContent,'Legajo 1001 · importe 1234.50 · sin identidad');
 assert.match(p.status(),/^No se generó el TXT: hay renglones que no se pueden exportar\./);
});

test('si cambian los cierres o el padrón entre la búsqueda y el archivo, no se genera nada',async t=>{
 const p=setup(t);await p.origin('own');await p.load();
 p.state.roster=entityRoster(p.state.input,()=>({}),{snapshot:'b'.repeat(64)});
 await p.build('638');
 p.noDownload();assert.equal(p.state.blobs.length,0);
 assert.match(p.status(),/Cambiaron los cierres o el padrón desde que los leíste\. Buscá los cierres de nuevo; no se generó ningún archivo\./);
 assert.equal(p.lookup('own-concept').disabled,true);
});

test('permisos y sesión: los mismos que los demás informes de cierres propios, comprobados antes de leer',async t=>{
 const denied=setup(t,{caps:OWN_CLOSE_NOMINAL.filter(c=>c!=='payroll.calculation.approve')});
 await denied.origin('own');await denied.load();
 assert.deepEqual(denied.state.requests,['auth']);
 assert.match(denied.status(),/Tu cuenta no tiene permiso para leer los cierres propios con el detalle por persona/);
 assert.equal(denied.lookup('own-login').hidden,true);denied.noDownload();
});
test('sesión vencida: ofrece volver a ingresar y no deja datos en pantalla',async t=>{
 const p=setup(t);await p.origin('own');await p.load();
 p.state.authStatus=401;await p.build('638');
 assert.match(p.status(),/La sesión venció\. Volvé a ingresar\./);assert.equal(p.lookup('own-login').hidden,false);
 p.noDownload();assert.equal(p.lookup('own-summary').hidden,true);assert.equal(p.lookup('own-concept').disabled,true);
});
test('otra cuenta en la misma pantalla no hereda lo leído',async t=>{
 const p=setup(t);await p.origin('own');await p.load();
 p.state.user='synthetic-other';await p.build('638');
 assert.match(p.status(),/Cambió la cuenta o su ámbito/);p.noDownload();assert.equal(p.state.blobs.length,0);assert.equal(p.lookup('own-concept').disabled,true);
});
test('donde el censo no está habilitado se lee por la revisión de cierres, igual de a una',async t=>{
 const p=setup(t,{census:false});await p.origin('own');await p.load();
 assert.deepEqual(p.state.requests,['auth','report-census','detail','group','nativeroster','detail','auth']);assert.equal(p.state.peak,1);
 await p.build('638');assert.equal(p.lookup('download').hidden,false);
});

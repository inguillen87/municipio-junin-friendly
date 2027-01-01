// Actual calculation panel, models and child widgets over an in-memory DOM.
// Synthetic HTTP only; layout and real SQL remain separate release checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {mountOwnPayrollRun} from '../assets/own-payroll-run-panel.js';
import {createEmployeePicker} from '../assets/employee-picker.js';
import {OWN_RUN_PREPARE} from '../assets/own-payroll-run-workspace-model.js';
import {CATALOG_VERSION} from '../assets/native-employment-catalog-model.js';
import {bootstrap,program,uid,hash} from './fixtures/own-payroll-program-synthetic.js';
import {roster} from './fixtures/native-roster-synthetic.js';
import {catalog as classification} from './fixtures/native-employee-synthetic.js';
import {capture} from './fixtures/own-payroll-run-synthetic.js';
import {ownRunHash} from '../lib/internal-own-payroll-run.js';
import {annulDetail,annulReceipt,afterAnnul} from './fixtures/own-payroll-annulment-synthetic.js';
import {ownRecaptureContext,ownRecaptureEvents} from '../assets/own-payroll-recapture-model.js';
import {hidePageBeyondLimit,hidePageBriefly,returnAndReload,elapseHiddenLimit} from './helpers/page-privacy.js';

class Element{
 constructor(tag='div'){this.tagName=tag.toLowerCase();this.children=[];this.parentElement=null;this.attributes={};this.listeners=new Map();this.hidden=false;this.disabled=false;this.checked=false;this.selected=false;this.open=false;this._value=undefined;this._text='';this.isConnected=true;this.dataset=new Proxy({}, {set:(target,key,value)=>{target[key]=String(value);this.attributes['data-'+String(key).replace(/[A-Z]/g,c=>'-'+c.toLowerCase())]=String(value);return true;}});}
 append(...items){for(const item of items){item.parentElement=this;this.children.push(item);}}
 replaceChildren(...items){this.children=[];this._text='';this.append(...items);}
 setAttribute(name,value){this.attributes[name.toLowerCase()]=String(value);if(name==='hidden')this.hidden=true;if(name==='disabled')this.disabled=true;if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=value;}
 getAttribute(name){return this.attributes[name.toLowerCase()]??null;}
 removeAttribute(name){delete this.attributes[name.toLowerCase()];if(name==='href')delete this.href;}
 get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
 set textContent(value){this._text=String(value);this.children=[];}
 get options(){return this.tagName==='select'?this.children:[];}
 get selectedOptions(){return this.options.filter(o=>o.selected);}
 get value(){return this._value??(this.tagName==='select'?this.children[0]?.value??'':'');}
 set value(value){const s=String(value);this._value=this.tagName==='select'&&!this.children.some(o=>o.value===s)?'':s;}
 focus(){} showModal(){this.open=true;} close(){this.open=false;}
 set innerHTML(html){this.replaceChildren();const stack=[this];for(const token of html.match(/<[^>]*>|[^<]+/g)??[]){if(token.startsWith('</')){stack.pop();continue;}if(token.startsWith('<')){const m=token.match(/^<([a-z][\w-]*)\b([^>]*)>/i);if(!m)continue;const element=new Element(m[1]);for(const a of m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g))element.setAttribute(a[1],a[2]??'');if(element.tagName==='input')element.type=element.getAttribute('type');if(element.tagName==='option')element._value=element.getAttribute('value')??'';stack.at(-1).append(element);if(!['input','link','br','hr','meta'].includes(element.tagName)&&!token.endsWith('/>'))stack.push(element);}else{const text=new Element('#text');text._text=token;stack.at(-1).append(text);}}}
 matches(selector){if(selector.startsWith('#'))return this.getAttribute('id')===selector.slice(1);const attr=selector.match(/^(?:([\w-]+))?\[([\w-]+)(?:="?([^"\]]+)"?)?\]$/);return attr?(!attr[1]||this.tagName===attr[1])&&Object.hasOwn(this.attributes,attr[2])&&(attr[3]===undefined||this.getAttribute(attr[2])===attr[3]):this.tagName===selector;}
 querySelectorAll(selector){const matches=n=>selector.split(',').some(s=>{const parts=s.trim().split(/\s+/);if(!n.matches(parts.pop()))return false;let p=n.parentElement;while(parts.length&&p){if(p.matches(parts.at(-1)))parts.pop();p=p.parentElement;}return !parts.length;}),result=[];const walk=n=>{for(const c of n.children){if(matches(c))result.push(c);walk(c);}};walk(this);return result;}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,[]);this.listeners.get(type).push(fn);}
 removeEventListener(type,fn){this.listeners.set(type,(this.listeners.get(type)??[]).filter(f=>f!==fn));}
 async emit(type){for(let n=this;n;n=n.parentElement)if(n.disabled)return;await Promise.all((this.listeners.get(type)??[]).map(fn=>fn({target:this,preventDefault(){}})));}
}
const events=()=>{const listeners=new Map();return{addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},removeEventListener(type,fn){listeners.set(type,(listeners.get(type)??[]).filter(f=>f!==fn));},dispatch(type,detail){for(const fn of listeners.get(type)??[])fn({detail});}};};
const approved=()=>({version:hash('b'),revision:1,definition:program(),salaryVersion:hash('c'),proposalId:uid(1),approvalId:uid(2)});
const ownRoster=count=>{const n=roster(count);n.version='native-roster.v2';n.counts.unknown=0;n.rows=n.rows.map(r=>({...r,recordKind:'hire'}));return n;};
const settle=()=>new Promise(resolve=>setImmediate(resolve));

function harness(t){
 const host=new Element(),docEvents=events(),winEvents=events(),requests=[],names=['document','window','fetch','setTimeout','clearTimeout','setInterval','clearInterval'],before=new Map(names.map(n=>[n,Object.getOwnPropertyDescriptor(globalThis,n)]));
 const state={annul:null,liquidation:null,lookup:null,caps:[...OWN_RUN_PREPARE],sessionId:uid(30),program:bootstrap({program:approved()}),catalogItems:classification.items,roster:ownRoster(1),readFailure:null,readThrow:null,malformedRoster:false,authFailure:null,postFailure:true,hold:null,receipt:null};
 let clock=0,timerId=0;const intervals=new Map(),deadlines=new Map(),advance=ms=>{clock+=ms;for(const[id,t]of [...deadlines])if(t.at<=clock){deadlines.delete(id);t.fn();}};
 const logoutButton=new Element('button'),document={...docEvents,hidden:false,head:new Element('head'),body:new Element('body'),createElement:tag=>new Element(tag),querySelectorAll:()=>[],getElementById:id=>id==='logoutButton'?logoutButton:null};
 Object.assign(globalThis,{document,window:winEvents,setTimeout:(fn,ms)=>{const id=++timerId;deadlines.set(id,{at:clock+ms,fn});return id;},clearTimeout:id=>deadlines.delete(id),setInterval:(fn,ms)=>{const id=++timerId;intervals.set(id,{fn,ms});return id;},clearInterval:id=>intervals.delete(id)});
 globalThis.fetch=async(url,options={})=>{
  const method=options.method??'GET',request={url,method,body:options.body??null,key:options.headers?.['Idempotency-Key']??null};requests.push(request);
  if(state.readStepMs?.length){advance(state.readStepMs.shift());if(options.signal?.aborted)throw new DOMException('Synthetic single HTTP deadline','AbortError');}
  if(state.hold?.url===url)await state.hold.wait;
  let status=200,payload;
  if(url==='/api/internal-auth'){if(state.authFailure){status=state.authFailure;payload={ok:false,code:'SYNTHETIC_SESSION_UNAVAILABLE'};}else payload={ok:true,authenticated:true,sessionVersion:2,user:{id:state.sessionId,email:'synthetic-readiness@example.invalid'},access:{context:'tenant',tenant:{id:roster(1).scope.tenantId,roleKey:'QA'},tenantCapabilities:state.caps},expiresAt:new Date(Date.now()+3600000).toISOString()};}
  else if(method==='POST'){if(state.postFailure){status=503;payload={ok:false,code:'OWN_RUN_BUSY'};}else{const body=JSON.parse(options.body).payload,c=capture({version:'own-payroll-run.v2',key:request.key,body,bodySha256:ownRunHash(body)});state.receipt=c;payload={ok:true,data:c};}}
  else if(url.startsWith('/api/internal-own-payroll-run?resource=attempt')){if(state.receipt)payload={ok:true,data:state.receipt};else{status=404;payload={ok:false,code:'OWN_RUN_NOT_FOUND'};}}
  else if(url.startsWith('/api/internal-own-payroll-run?'))payload={ok:true,data:{version:'own-payroll-bootstrap.v2',scopeVersion:hash('a'),programVersion:hash('b'),canCalculate:true,runs:[],complete:true}};
  else if(url==='/api/internal-employment-catalog?resource=bootstrap')payload={ok:true,data:{version:CATALOG_VERSION,scopeVersion:hash('a'),catalog:{items:state.catalogItems.map((r,i)=>({...r,key:'synthetic-'+i,agreementCode:r.agreementCode??null})),version:hash('d'),origin:'GRH',revision:0,publishedAt:null},permissions:{canPropose:true,canReview:true},proposals:[],historyTruncated:false}};
  else if(url==='/api/internal-own-payroll-program?resource=bootstrap')payload={ok:true,data:state.program};
  else if(url.startsWith('/api/internal-own-payroll-annulment?resource=attempt')){assert.ok(state.annul);payload={ok:true,data:state.annul.receipt};}
  else if(url.startsWith('/api/internal-own-payroll-annulment?resource=detail')){assert.ok(state.annul);payload={ok:true,data:state.annul.detail};}
  else if(url.startsWith('/api/internal-own-payroll-liquidation?resource=detail')){assert.ok(state.liquidation);payload={ok:true,data:state.liquidation};}
  else if(url.startsWith('/api/internal-data?resource=employees')){assert.ok(state.lookup,'Explicit synthetic directory fixture');payload=state.lookup;}
  else if(url.startsWith('/api/internal-data?resource=nativeroster')){if(state.readThrow)throw state.readThrow;if(state.malformedRoster)return new Response('not JSON');if(state.readFailure){status=state.readFailure.status;payload={ok:false,code:state.readFailure.code};}else payload={ok:true,data:state.roster};}
  else assert.fail('Unexpected synthetic HTTP '+url);
  const response=new Response(JSON.stringify(payload),{status,headers:{'Content-Type':'application/json'}});
  // Deliberately return a response formed BEFORE the hold, even if its signal is later aborted.
  // This tests stale-result guards rather than relying on a cooperative fetch mock.
  const held=state.responseHold;
  if(held?.url===url&&held.remaining>0){held.remaining--;held.payloadSnapshot=structuredClone(payload);held.signal=options.signal;held.entered=true;await held.wait;}
  return response;
 };
 const mounted=mountOwnPayrollRun(host),q=key=>{const value=host.querySelector('[data-own-'+key+']');assert.ok(value,'Actual panel control '+key);return value;};
 const idle=async()=>{const deadline=performance.now()+5000;while(host.getAttribute('aria-busy')!=='false'){if(performance.now()>=deadline)assert.fail('Panel did not settle within 5s; status: '+q('status').textContent+'; preparation: '+q('readiness-title').textContent);await delay(5);}};
 const start=async()=>{docEvents.dispatch('taskchange',{id:'calculo'});await idle();};
 const prepare=async()=>{q('period').value='2026-10';q('date').value='2026-10-31';q('type').value='monthly';q('kind').value='all';await q('kind').emit('change');q('confirm').checked=true;await q('confirm').emit('change');};
 const submit=async()=>{await q('form').emit('submit');await idle();};
 t.after(()=>{winEvents.dispatch('pagehide');for(const [key,descriptor]of before)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});
 return {state,requests,q,host,start,idle,prepare,submit,refresh:mounted.refresh,queuePreparation:mounted.queuePreparation,event:docEvents.dispatch,windowEvent:winEvents.dispatch,logout:()=>logoutButton.emit('click'),document,now:()=>clock,advance,poll:()=>{const ticks=[...intervals.values()].filter(t=>t.ms===60000);assert.equal(ticks.length,2,'Actual calculation and unopened position-client intervals');return Promise.all(ticks.map(t=>t.fn()));},pendingTimers:()=>deadlines.size,intervalCount:()=>intervals.size};
}

function assertActionHelp(h,pattern,{href=null}={}){
 const help=h.q('action-help'),link=h.q('action-help-link');assert.equal(help.hidden,false);assert.match(h.q('action-help-text').textContent,pattern);assert.equal(help.getAttribute('id'),'ownRunActionHelp');
 for(const control of ['send','confirm'])assert.equal(h.q(control).getAttribute('aria-describedby'),help.getAttribute('id'));
 assert.equal(link.hidden,href===null);if(href!==null)assert.equal(link.href,href);else{assert.equal(link.getAttribute('href'),null);assert.ok(!link.href);}
}

test('la guía de reintento se retira al revocar preparar aunque el intento incierto se conserve',async t=>{
 const h=harness(t);await h.start();await h.prepare();await h.submit();
 const posts=h.requests.filter(r=>r.method==='POST');assert.equal(posts.length,1);const first=posts[0];assert.ok(first.key);assert.ok(first.body);
 assert.equal(h.q('recover').hidden,false);assert.equal(h.q('send').hidden,false);assert.equal(h.q('send').disabled,false);assertActionHelp(h,/misma referencia y el mismo contenido/);
 h.event('municontrol:capabilities-ready',{tenantCapabilities:h.state.caps.filter(c=>c!=='payroll.calculation.prepare')});
 assert.equal(h.q('recover').hidden,false);assert.equal(h.q('recover').disabled,false);assert.equal(h.q('send').hidden,false);assert.equal(h.q('send').disabled,true);
 assert.equal(h.q('action-help').hidden,true);assert.equal(h.q('action-help-text').textContent,'');assert.equal(h.q('action-help-link').hidden,true);assert.equal(h.q('action-help-link').getAttribute('href'),null);assert.ok(!h.q('action-help-link').href);
 const before=h.requests.length;await h.submit();assert.equal(h.requests.filter(r=>r.method==='POST').length,1);assert.equal(h.requests.length,before);assert.equal(h.requests.find(r=>r.method==='POST').key,first.key);assert.equal(h.requests.find(r=>r.method==='POST').body,first.body);
});
test('la guía de reintento se retira ante sesión 401 sin borrar el intento ni reenviar el cálculo',async t=>{
 const h=harness(t);await h.start();await h.prepare();await h.submit();
 const posts=h.requests.filter(r=>r.method==='POST');assert.equal(posts.length,1);const first=posts[0];assert.ok(first.key);assert.ok(first.body);
 assert.equal(h.q('recover').hidden,false);assert.equal(h.q('send').hidden,false);assert.equal(h.q('send').disabled,false);assertActionHelp(h,/misma referencia y el mismo contenido/);
 h.state.authFailure=401;const beforeAuth=h.requests.length;await h.q('recover').emit('click');await h.idle();
 const reads=h.requests.slice(beforeAuth);assert.equal(reads.length,1);assert.equal(reads[0].url,'/api/internal-auth');assert.equal(reads[0].method,'GET');assert.equal(h.q('login').hidden,false);
 assert.equal(h.q('recover').hidden,false);assert.equal(h.q('recover').disabled,true);assert.equal(h.q('send').hidden,false);assert.equal(h.q('send').disabled,true);
 assert.equal(h.q('action-help').hidden,true);assert.equal(h.q('action-help-text').textContent,'');assert.equal(h.q('action-help-link').hidden,true);assert.equal(h.q('action-help-link').getAttribute('href'),null);assert.ok(!h.q('action-help-link').href);
 const before=h.requests.length;await h.submit();assert.equal(h.requests.filter(r=>r.method==='POST').length,1);assert.equal(h.requests.length,before);assert.equal(h.requests.find(r=>r.method==='POST').key,first.key);assert.equal(h.requests.find(r=>r.method==='POST').body,first.body);
});

test('permiso de calcular con cero legajos propios no habilita el botón ni una captura',async t=>{
 const h=harness(t);h.state.roster=ownRoster(0);h.state.program=bootstrap({salaryCatalog:{version:hash('c'),revision:0,items:[]}});await h.start();
 assert.equal(h.q('fields').disabled,true);assert.equal(h.q('send').disabled,true);assert.equal(h.q('send').hidden,true);assert.equal(h.q('action-help').hidden,true);assert.equal(h.q('action-help-text').textContent,'');assert.match(h.q('readiness-title').textContent,/incorporar el padrón propio/);assert.equal(h.q('readiness-link').href,'/personal?adopcion=pendientes#legajos');assert.match(h.q('readiness-facts').textContent,/0 legajos propios/);
 await h.submit();assert.equal(h.requests.filter(r=>r.method==='POST').length,0);assert.equal(h.q('recover').hidden,true);
});
test('maestro pendiente y programa pendiente muestran su paso real, sin aprobarlos en pantalla',async t=>{
 const h=harness(t);h.state.program=bootstrap({salaryCatalog:{version:hash('c'),revision:0,items:[]}});await h.start();assert.equal(h.q('readiness-link').href,'/nomina#parametros');assert.equal(h.q('fields').disabled,true);
 h.state.program=bootstrap();await h.refresh();assert.equal(h.q('readiness-link').href,'/nomina#reglas');assert.match(h.q('readiness-facts').textContent,/configuración de cálculo sin registrar/);assert.equal(h.q('send').disabled,true);assert.equal(h.q('readiness').hidden,false);assert.equal(h.q('readiness-link').hidden,false);assert.equal(h.q('action-help').hidden,true);assert.equal(h.q('action-help-text').textContent,'');assert.equal(h.q('action-help-link').hidden,true);assert.equal(h.q('action-help-link').getAttribute('href'),null);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});
test('error de servicio, capacidad, aborto, JSON inválido y filtro se muestran sin verificar, nunca como cero',async t=>{
 const h=harness(t);await h.start();assert.equal(h.q('fields').disabled,false);
 for(const failure of [{status:503,code:'UNAVAILABLE'},{status:422,code:'NATIVE_ROSTER_LIMIT'}]){h.state.readFailure=failure;await h.refresh();assert.match(h.q('readiness-facts').textContent,/sin verificar/);assert.doesNotMatch(h.q('readiness-facts').textContent,/0 legajos/);assert.equal(h.q('readiness-link').hidden,true);assert.equal(h.q('readiness-check').hidden,false);assert.equal(h.q('fields').disabled,true);}
 h.state.readFailure=null;h.state.readThrow=Object.assign(Error('Synthetic aborted response'),{name:'AbortError'});await h.refresh();assert.match(h.q('readiness-facts').textContent,/sin verificar/);assert.equal(h.q('fields').disabled,true);h.state.readThrow=null;
 h.state.malformedRoster=true;await h.refresh();assert.match(h.q('readiness-facts').textContent,/sin verificar/);assert.equal(h.q('fields').disabled,true);h.state.malformedRoster=false;
 h.state.roster={...ownRoster(0),filters:{...ownRoster(0).filters,search:'NO COINCIDE'}};await h.refresh();assert.match(h.q('readiness-facts').textContent,/sin verificar/);assert.equal(h.q('send').disabled,true);
});
test('la consulta verifica lista propia completa, conserva alcance explícito y vuelve a leer antes del POST',async t=>{
 const h=harness(t);h.state.postFailure=false;await h.start();await h.prepare();assert.equal(h.q('send').disabled,false);await h.submit();
 const reads=h.requests.filter(r=>r.url.startsWith('/api/internal-data?resource=nativeroster'));assert.equal(reads.length,2);for(const r of reads){const q=new URL(r.url,'https://example.invalid').searchParams;assert.equal(q.get('schema'),'2');assert.equal(q.get('status'),'all');for(const field of ['search','jurisdiction','organization','sector','agreement'])assert.equal(q.get(field),'');}
 const post=h.requests.find(r=>r.method==='POST'),body=JSON.parse(post.body).payload;assert.deepEqual(body.selection,{kind:'all',values:[]});assert.equal(body.populationDomain,'native_registered');assert.equal(body.liquidationDate,'2026-10-31');assert.equal(h.q('recover').hidden,false);assert.match(h.q('status').textContent,/Captura recuperada/);
});
test('si cambia padrón o reglas después de revisar, no crea clave ni captura hasta nueva revisión',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.state.roster.snapshot=hash('e');await h.submit();assert.equal(h.q('confirm').checked,false);assert.match(h.q('status').textContent,/Cambió el padrón o el programa/);assert.equal(h.q('recover').hidden,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
 await h.prepare();h.state.program=bootstrap();await h.submit();assert.equal(h.q('fields').disabled,false);assert.equal(h.q('confirm').disabled,true);assert.equal(h.q('send').disabled,true);assert.equal(h.q('readiness-link').href,'/nomina#reglas');assert.equal(h.q('recover').hidden,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});
test('consulta y reintento existentes conservan clave y cuerpo aunque el padrón actual esté vacío',async t=>{
 const h=harness(t);await h.start();await h.prepare();await h.submit();const first=h.requests.find(r=>r.method==='POST');assert.ok(first);h.state.roster=ownRoster(0);h.state.program=bootstrap();await h.refresh();
 assert.equal(h.q('recover').disabled,false);assert.equal(h.q('send').disabled,false);assert.equal(h.q('fields').disabled,true);assert.equal(h.q('readiness').hidden,true);assertActionHelp(h,/misma referencia y el mismo contenido/);
 await h.q('recover').emit('click');await h.idle();assert.equal(h.requests.at(-1).url,'/api/internal-own-payroll-run?resource=attempt&key='+first.key);
 const before=h.requests.filter(r=>r.url.startsWith('/api/internal-data?resource=nativeroster')).length;await h.submit();const posts=h.requests.filter(r=>r.method==='POST');assert.equal(posts.length,2);assert.equal(posts[1].key,first.key);assert.equal(posts[1].body,first.body);assert.equal(h.requests.filter(r=>r.url.startsWith('/api/internal-data?resource=nativeroster')).length,before);
 await h.q('revise').emit('click');await h.idle();assert.equal(h.q('recover').hidden,true);assert.equal(h.q('send').disabled,true);assert.equal(h.q('readiness-link').href,'/personal?adopcion=pendientes#legajos');
});
test('ocultar la pestaña con una lectura en curso no la corta; vencido el plazo se retiran datos y preparación',async t=>{
 const h=harness(t);await h.start();let resolve;h.state.hold={url:'/api/internal-own-payroll-program?resource=bootstrap',wait:new Promise(r=>{resolve=r;})};const pending=h.refresh();await settle();assert.equal(hidePageBeyondLimit(h.document,h.event),false,'con la lectura en curso no se retira');resolve();await pending;elapseHiddenLimit(h.document);
 assert.equal(h.q('fields').disabled,true);assert.match(h.q('readiness-facts').textContent,/sin verificar/);assert.equal(h.q('readiness-link').hidden,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});
test('otra sesión o permiso retirado no recupera la habilitación de preparar',async t=>{
 const h=harness(t);await h.start();h.state.sessionId=uid(31);await h.refresh();assert.equal(h.q('fields').disabled,true);assert.match(h.q('readiness-facts').textContent,/sin verificar/);
 h.state.sessionId=uid(30);await h.refresh();h.event('municontrol:capabilities-ready',{tenantCapabilities:h.state.caps.filter(c=>c!=='payroll.calculation.prepare')});assert.equal(h.q('fields').disabled,true);assert.equal(h.q('send').disabled,true);assert.equal(h.q('action-help').hidden,true);assert.equal(h.q('action-help-text').textContent,'');assert.equal(h.q('action-help-link').hidden,true);assert.ok(!h.q('action-help-link').href);
});

test('volver visible revalida sólo GET y restaura fecha y reparticiones del borrador después del permiso fresco',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.q('kind').value='departments';await h.q('kind').emit('change');assert.ok(h.q('codes').options.length);h.q('codes').options[0].selected=true;const selected=h.q('codes').selectedOptions.map(o=>o.value),before=h.requests.length;h.q('confirm').checked=true;
 hidePageBeyondLimit(h.document,h.event);assert.equal(h.q('result').hidden,true);assert.equal(h.q('history').children.length,0);assert.equal(h.q('date').value,'');assert.equal(h.q('readiness-check').disabled,true);
 returnAndReload(h.document,h.event);await h.idle();
 assert.equal(h.q('fields').disabled,false);assert.equal(h.q('readiness-check').disabled,false);assert.equal(h.q('period').value,'2026-10');assert.equal(h.q('date').value,'2026-10-31');assert.equal(h.q('kind').value,'departments');assert.deepEqual(h.q('codes').selectedOptions.map(o=>o.value),selected);assert.equal(h.q('confirm').checked,false);assert.equal(h.q('send').disabled,true);
 const reads=h.requests.slice(before);assert.equal(reads.filter(r=>r.url==='/api/internal-auth').length,2);assert.ok(reads.some(r=>r.url.startsWith('/api/internal-data?resource=nativeroster')));assert.ok(reads.every(r=>r.method==='GET'));assert.ok(reads.every(r=>!r.url.includes('resource=attempt')&&!r.url.includes('resource=detail')));
});
test('un envío incierto conserva cuerpo y clave al volver visible y nunca se reintenta automáticamente',async t=>{
 const h=harness(t);await h.start();await h.prepare();await h.submit();const first=h.requests.find(r=>r.method==='POST');assert.ok(first);const count=h.requests.length;
 hidePageBeyondLimit(h.document,h.event);h.state.roster=ownRoster(0);h.state.program=bootstrap();returnAndReload(h.document,h.event);await h.idle();
 const automatic=h.requests.slice(count);assert.ok(automatic.every(r=>r.method==='GET'));assert.ok(automatic.every(r=>!r.url.includes('resource=attempt')&&!r.url.includes('resource=detail')));assert.equal(h.requests.filter(r=>r.method==='POST').length,1);assert.equal(h.q('recover').disabled,false);assert.equal(h.q('fields').disabled,true);
 await h.submit();const posts=h.requests.filter(r=>r.method==='POST');assert.equal(posts.length,2);assert.equal(posts[1].key,first.key);assert.equal(posts[1].body,first.body);
});
test('fallo de acceso al regresar deja alternativa manual y restaura el borrador sólo tras otra respuesta autorizada',async t=>{
 const h=harness(t);await h.start();await h.prepare();hidePageBeyondLimit(h.document,h.event);h.state.authFailure=503;returnAndReload(h.document,h.event);await h.idle();
 assert.equal(h.q('fields').disabled,true);assert.equal(h.q('readiness-check').disabled,true);assert.equal(h.q('refresh').disabled,false);assert.match(h.q('readiness-facts').textContent,/sin verificar/);assert.equal(h.q('date').value,'');
 h.state.authFailure=null;await h.q('refresh').emit('click');await h.idle();assert.equal(h.q('fields').disabled,false);assert.equal(h.q('date').value,'2026-10-31');assert.equal(h.q('confirm').checked,false);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});
test('otra cuenta o permiso nominal retirado no restaura el borrador de la sesión anterior',async t=>{
 const h=harness(t);await h.start();await h.prepare();hidePageBeyondLimit(h.document,h.event);h.state.sessionId=uid(31);returnAndReload(h.document,h.event);await h.idle();
 assert.equal(h.q('date').value,'');assert.equal(h.q('confirm').checked,false);assert.equal(h.q('chips').children.length,0);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
 await h.prepare();hidePageBeyondLimit(h.document,h.event);h.state.caps=h.state.caps.filter(c=>c!=='payroll.calculation.nominal.read');returnAndReload(h.document,h.event);await h.idle();assert.equal(h.q('fields').disabled,true);assert.equal(h.q('date').value,'');assert.equal(h.q('download').disabled,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});
test('respuesta anterior al ocultamiento no sobrescribe una revalidación nueva ni publica datos fuera de la tarea',async t=>{
 const h=harness(t);await h.start();await h.prepare();let release;h.state.hold={url:'/api/internal-auth',wait:new Promise(resolve=>{release=resolve;})};const prior=h.refresh();await settle();hidePageBeyondLimit(h.document,h.event);returnAndReload(h.document,h.event);release();await prior;await h.idle();
 assert.equal(h.q('fields').disabled,false);assert.equal(h.q('date').value,'2026-10-31');assert.equal(h.q('confirm').checked,false);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
 const before=h.requests.length;h.event('taskchange',{id:'recibos'});hidePageBeyondLimit(h.document,h.event);returnAndReload(h.document,h.event);await settle();assert.equal(h.requests.length,before);assert.equal(h.q('result').hidden,true);
});

test('un código retirado del catálogo fresco impide restaurar una parte de la selección anterior',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.q('kind').value='departments';await h.q('kind').emit('change');assert.ok(h.q('codes').options.length);const removed=h.q('codes').options[0].value;h.q('codes').options[0].selected=true;
 hidePageBeyondLimit(h.document,h.event);h.state.catalogItems=h.state.catalogItems.filter(item=>item.kind!=='sectors'||item.code!==removed);returnAndReload(h.document,h.event);await h.idle();
 assert.equal(h.q('date').value,'2026-10-31');assert.equal(h.q('kind').value,'departments');assert.equal(h.q('codes').selectedOptions.length,0);assert.equal(h.q('confirm').checked,false);assert.equal(h.q('send').disabled,true);assert.match(h.q('status').textContent,/selección anterior cambió/);assert.match(h.q('status').textContent,/No se seleccionó una parte/);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});

test('una preparación encolada mientras está oculta no provoca lectura nominal automática al regresar',async t=>{
 const h=harness(t);await h.start();await h.prepare();hidePageBeyondLimit(h.document,h.event);const accessKey=JSON.stringify([h.state.sessionId,'synthetic-readiness@example.invalid',roster(1).scope.tenantId,'QA']);assert.equal(h.queuePreparation({kind:'consolidated',liquidationDate:null,key:uid(61),accessKey}),true);const before=h.requests.length;
 returnAndReload(h.document,h.event);await h.idle();const automatic=h.requests.slice(before);assert.ok(automatic.length>0);assert.ok(automatic.every(r=>r.method==='GET'));assert.ok(automatic.every(r=>!r.url.includes('resource=attempt')&&!r.url.includes('resource=detail')));assert.ok(automatic.every(r=>!r.url.includes('internal-own-payroll-annulment')&&!r.url.includes('internal-own-payroll-liquidation')));assert.equal(h.requests.filter(r=>r.method==='POST').length,0);assert.equal(h.q('date').value,'2026-10-31');assert.equal(h.q('confirm').checked,false);
});


test('851 propios verificados y programa cero permiten borrador completo sin clave, ACK ni POST',async t=>{
 const h=harness(t);h.state.program=bootstrap();h.state.roster=ownRoster(851);h.state.roster.rows[0].recordKind='adopted';h.state.roster.rows[0].sexCode='Femenino';h.state.roster.rows[1].recordKind='adopted';h.state.roster.rows[1].sexCode='Masculino';await h.start();
 assert.match(h.q('readiness-facts').textContent,/851 legajos propios/);assert.match(h.q('readiness-facts').textContent,/configuración de cálculo sin registrar/);assert.match(h.q('readiness-description').textContent,/borrador/);assert.equal(h.q('fields').disabled,false);assert.equal(h.q('confirm').disabled,true);assert.equal(h.q('send').hidden,false);assert.equal(h.q('send').disabled,true);
 h.q('period').value='2026-10';await h.q('period-end').emit('click');assert.equal(h.q('date').value,'2026-10-31');h.q('type').value='monthly';h.q('kind').value='departments';await h.q('kind').emit('change');assert.ok(h.q('codes').options.length);h.q('codes').options[0].selected=true;await h.q('codes').emit('change');assert.equal(h.q('codes').selectedOptions.length,1);
 // A forged DOM checkbox/submission still cannot cross the unchanged canStart gate.
 h.q('confirm').checked=true;await h.submit();assert.equal(h.requests.filter(r=>r.method==='POST').length,0);assert.equal(h.q('recover').hidden,true);
 h.q('kind').value='all';await h.q('kind').emit('change');assert.match(h.q('scope').textContent,/verificará la elegibilidad/);assert.equal(h.q('confirm').checked,false);assert.equal(h.q('send').disabled,true);
});

test('picker de Calcular busca1339sobre851propios completos sin programa ni directorio histórico y no calcula',async t=>{
 const h=harness(t);h.state.program=bootstrap();h.state.roster=ownRoster(851);const r=h.state.roster.rows[850];Object.assign(r,{legajo:'1339',name:'PERSONA1339SINTÉTICA QA',recordKind:'adopted',sexCode:'Femenino'});
 await h.start();const before=h.requests.length;const dialog=await searchOwnPicker(h,'1339'),rows=dialog.querySelectorAll('[data-picker-results] input');assert.equal(rows.length,1);assert.equal(rows[0].value,r.contractId);assert.equal(rows[0].disabled,false);
 assert.match(dialog.querySelector('[data-picker-source]').textContent,/851 legajos consultados/);assert.doesNotMatch(dialog.querySelector('[data-picker-source]').textContent,/Fuente incorporada/);
 rows[0].checked=true;await rows[0].emit('change');assert.equal(dialog.querySelector('[data-picker-apply]').disabled,false);await dialog.querySelector('[data-picker-apply]').emit('click');assert.equal(dialog.open,false);assert.match(h.q('chips').textContent,/1339/);assert.match(h.q('scope').textContent,/1 legajo propio elegido/);assert.equal(h.q('confirm').disabled,true);assert.equal(h.q('send').disabled,true);await h.submit();
 const reads=h.requests.slice(before);assert.ok(reads.every(r=>r.method==='GET'));assert.equal(reads.filter(r=>r.url.startsWith('/api/internal-data?resource=employees')).length,0);assert.equal(reads.filter(r=>r.url==='/api/internal-auth').length,4);assert.equal(reads.filter(r=>r.url.startsWith('/api/internal-data?resource=nativeroster')).length,2);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});

test('aprobación posterior conserva borrador completo y exige revisión manual antes de POST fresco',async t=>{
 const h=harness(t);h.state.program=bootstrap();h.state.postFailure=false;await h.start();await h.prepare();h.q('kind').value='departments';await h.q('kind').emit('change');h.q('codes').options[0].selected=true;const codes=h.q('codes').selectedOptions.map(o=>o.value);h.state.program=bootstrap({program:approved()});await h.refresh();
 assert.equal(h.q('period').value,'2026-10');assert.equal(h.q('date').value,'2026-10-31');assert.equal(h.q('type').value,'monthly');assert.equal(h.q('kind').value,'departments');assert.deepEqual(h.q('codes').selectedOptions.map(o=>o.value),codes);assert.equal(h.q('confirm').disabled,false);assert.equal(h.q('confirm').checked,false);assert.equal(h.q('send').disabled,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);assertActionHelp(h,/Marcá la revisión de los datos/);
 h.q('confirm').checked=true;await h.q('confirm').emit('change');assert.equal(h.q('send').disabled,false);assert.equal(h.q('readiness').hidden,true);assert.equal(h.q('action-help').hidden,true);assert.equal(h.q('action-help-text').textContent,'');assert.equal(h.q('action-help-link').hidden,true);const before=h.requests.length;await h.submit();const posts=h.requests.filter(r=>r.method==='POST');assert.equal(posts.length,1);assert.deepEqual(JSON.parse(posts[0].body).payload.selection,{kind:'departments',values:codes});assert.ok(h.requests.slice(before).some(r=>r.url.startsWith('/api/internal-data?resource=nativeroster')));
});

test('borrador sin programa se retira al ocultar; sólo vuelve tras padrón y acceso completos frescos',async t=>{
 const h=harness(t);h.state.program=bootstrap();await h.start();await h.prepare();h.q('kind').value='departments';await h.q('kind').emit('change');h.q('codes').options[0].selected=true;const code=h.q('codes').options[0].value;hidePageBeyondLimit(h.document,h.event);assert.equal(h.q('chips').children.length,0);assert.equal(h.q('date').value,'');assert.equal(h.q('fields').disabled,true);returnAndReload(h.document,h.event);await h.idle();
 assert.equal(h.q('date').value,'2026-10-31');assert.deepEqual(h.q('codes').selectedOptions.map(o=>o.value),[code]);assert.equal(h.q('fields').disabled,false);assert.equal(h.q('confirm').disabled,true);assert.equal(h.q('confirm').checked,false);assert.equal(h.q('send').disabled,true);
 h.state.roster={...ownRoster(851),complete:false};await h.refresh();assert.equal(h.q('fields').disabled,true);assert.match(h.q('readiness-facts').textContent,/sin verificar/);await h.submit();assert.equal(h.q('recover').hidden,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});

test('cuenta distinta y revocación parcial retiran borrador y picker aun sin programa',async t=>{
 const h=harness(t);h.state.program=bootstrap();await h.start();await h.prepare();hidePageBeyondLimit(h.document,h.event);h.state.sessionId=uid(31);returnAndReload(h.document,h.event);await h.idle();assert.equal(h.q('date').value,'');assert.equal(h.q('confirm').checked,false);assert.equal(h.q('send').disabled,true);
 assert.equal(h.q('fields').disabled,false);h.event('municontrol:capabilities-ready',{tenantCapabilities:h.state.caps.filter(c=>c!=='payroll.calculation.prepare')});assert.equal(h.q('fields').disabled,true);await h.q('picker').emit('click');assert.equal(h.document.body.querySelector('dialog').open,false);await h.submit();assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});

test('programa pendiente no consume contexto externo ni consulta intentos o detalles nominales',async t=>{
 const h=harness(t);h.state.program=bootstrap();await h.start();const accessKey=JSON.stringify([h.state.sessionId,'synthetic-readiness@example.invalid',roster(1).scope.tenantId,'QA']);assert.equal(h.queuePreparation({kind:'consolidated',liquidationDate:null,key:uid(61),accessKey}),true);const before=h.requests.length;await h.refresh();assert.equal(h.q('fields').disabled,false);assert.equal(h.q('confirm').disabled,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);assert.ok(h.requests.slice(before).every(r=>!r.url.includes('resource=attempt')&&!r.url.includes('resource=detail')&&!r.url.includes('internal-own-payroll-annulment')&&!r.url.includes('internal-own-payroll-liquidation')));
});


test('contexto externo espera reglas y, tras aceptación real, reemplaza el borrador sin reaparecer después',async t=>{
 const h=harness(t),d=annulDetail(1),r=annulReceipt(d);h.state.annul={receipt:r,detail:afterAnnul(d,r)};h.state.program=bootstrap();const selected=r.affected[0],employee=d.runs.find(run=>run.id===selected.runId).capture.saved.input.employees.find(e=>e.contractId===selected.contractId);h.state.roster.rows[0].contractId=selected.contractId;h.state.roster.rows[0].legajo=employee.employeeNumber;
 await h.start();await h.prepare();h.q('period').value='2026-11';h.q('date').value='2026-11-30';const accessKey=JSON.stringify([h.state.sessionId,'synthetic-readiness@example.invalid',roster(1).scope.tenantId,'QA']);assert.equal(h.queuePreparation({kind:'consolidated',liquidationDate:'2026-10-31',key:r.key,accessKey}),true);await h.refresh();assert.equal(h.q('period').value,'2026-11');assert.equal(h.requests.filter(req=>req.url.includes('internal-own-payroll-annulment')).length,0);
 h.state.program=bootstrap({program:approved()});await h.refresh();assert.equal(h.requests.filter(req=>req.url.includes('internal-own-payroll-annulment')).length,2);assert.equal(h.q('period').value,'2026-10');assert.equal(h.q('date').value,'2026-10-31');assert.equal(h.q('kind').value,'contracts');assert.match(h.q('chips').textContent,new RegExp(employee.employeeNumber));assert.equal(h.q('confirm').checked,false);
 await h.refresh();assert.equal(h.q('period').value,'2026-10');assert.equal(h.q('date').value,'2026-10-31');assert.equal(h.q('kind').value,'contracts');assert.match(h.q('chips').textContent,new RegExp(employee.employeeNumber));assert.equal(h.q('confirm').checked,false);assert.equal(h.requests.filter(req=>req.method==='POST').length,0);
});

function recordedRecapture(h){
 const before=annulDetail(6),receipt=annulReceipt(before),detail=afterAnnul(before,receipt).runs[0];h.state.liquidation=detail;h.state.roster=ownRoster(6);
 for(const [index,row]of h.state.roster.rows.entries()){row.contractId=detail.capture.saved.input.employees[index].contractId;row.legajo=detail.capture.saved.input.employees[index].employeeNumber;}
 return ownRecaptureContext({kind:'annulled-event',source:ownRecaptureEvents(detail)[0].source});
}

test('recaptura contextual abre el alcance del evento ajeno con la cuenta receptora y no calcula hasta otra confirmación explícita',async t=>{
 const h=harness(t),context=recordedRecapture(h);assert.equal(h.state.caps.includes('payroll.calculation.approve'),false);
 assert.equal(h.queuePreparation(context),true);await h.start();
 assert.equal(h.q('period').value,'2026-10');assert.equal(h.q('type').value,'monthly');assert.equal(h.q('date').value,'2026-10-31');assert.equal(h.q('kind').value,'contracts');
 assert.equal(h.q('recapture').hidden,false);assert.match(h.q('recapture-summary').textContent,/2026-10.*Mensual.*3 legajos/);assert.ok(h.q('recapture-summary').textContent.includes(context.source.eventId));
 for(const field of ['period','type','date','kind','picker'])assert.equal(h.q(field).disabled,true,field+' conserva el alcance');
 assert.equal(h.q('confirm').checked,false);assert.equal(h.q('send').disabled,true);assert.equal(h.requests.some(request=>request.method==='POST'),false);
 assert.ok(h.requests.some(request=>request.url.startsWith('/api/internal-own-payroll-liquidation?resource=detail')));
 assert.equal(h.requests.some(request=>request.url.includes('resource=attempt')||request.url.includes('internal-own-payroll-annulment')),false,'no consulta intentos privados del actor que anuló');
 h.q('confirm').checked=true;await h.q('confirm').emit('change');assert.equal(h.q('send').disabled,false);await h.submit();
 const posts=h.requests.filter(request=>request.method==='POST');assert.equal(posts.length,1);const body=JSON.parse(posts[0].body).payload;
 assert.deepEqual(body.selection,{kind:'contracts',values:h.state.liquidation.employees.filter(employee=>employee.state==='annulled').map(employee=>employee.contractId).sort()});
 assert.equal(body.period,'2026-10');assert.equal(body.liquidationType,'monthly');assert.equal(body.liquidationDate,'2026-10-31');assert.equal(Object.hasOwn(body,'source'),false,'conserva el contrato SQL existente');
});

test('estado cambiado después de recuperar el evento bloquea el POST completo y retira la confirmación',async t=>{
 const h=harness(t),context=recordedRecapture(h);h.queuePreparation(context);await h.start();
 h.q('confirm').checked=true;await h.q('confirm').emit('change');h.state.liquidation.employees.find(employee=>employee.state==='annulled').blockedBy=uid(999);
 await h.submit();assert.equal(h.requests.some(request=>request.method==='POST'),false);assert.equal(h.q('confirm').checked,false);assert.match(h.q('status').textContent,/alcance parcial/);
});

test('contexto de recaptura adulterado o receptor sin preparar no habilita una consulta nominal ni un cálculo',async t=>{
 const h=harness(t),context=recordedRecapture(h);
 assert.equal(h.queuePreparation({...context,accessKey:'authority-from-another-actor'}),false);assert.equal(h.queuePreparation({...context,source:{...context.source,employeeNumber:'synthetic'}}),false);
 h.state.caps=h.state.caps.filter(cap=>cap!=='payroll.calculation.prepare');assert.equal(h.queuePreparation(context),true);await h.start();
 assert.equal(h.q('recapture').hidden,true);assert.equal(h.q('send').disabled,true);assert.equal(h.requests.some(request=>request.url.includes('resource=detail')||request.method==='POST'),false);
});

test('la referencia se conserva al ocultar para la misma cuenta y se retira sólo con una decisión explícita de otro alcance',async t=>{
 const h=harness(t),context=recordedRecapture(h);h.queuePreparation(context);await h.start();
 hidePageBeyondLimit(h.document,h.event);assert.equal(h.q('recapture').hidden,true);assert.equal(h.q('chips').children.length,0);
 returnAndReload(h.document,h.event);await h.idle();assert.equal(h.q('recapture').hidden,false);assert.ok(h.q('recapture-summary').textContent.includes(context.source.eventId));assert.equal(h.q('confirm').checked,false);
 await h.q('recapture-clear').emit('click');assert.equal(h.q('recapture').hidden,true);assert.equal(h.q('period').disabled,false);assert.equal(h.q('kind').disabled,false);assert.equal(h.q('picker').disabled,false);assert.equal(h.q('confirm').checked,false);assert.equal(h.requests.some(request=>request.method==='POST'),false);
});

async function searchOwnPicker(h,term){
 h.q('kind').value='contracts';await h.q('kind').emit('change');await h.q('picker').emit('click');const dialog=h.document.body.querySelector('dialog');assert.equal(dialog.open,true);dialog.querySelector('#ownRunPickerSearch').value=term;await dialog.querySelector('[data-picker-form]').emit('submit');await settleOwnPicker(dialog);return dialog;
}
async function settleOwnPicker(dialog){const deadline=performance.now()+5000;while(dialog.open&&dialog.querySelector('[data-picker-form]').getAttribute('aria-busy')!=='false'){if(performance.now()>deadline)assert.fail('Synthetic picker did not settle: '+dialog.querySelector('[data-picker-state]').textContent);await settle();}}

test('la selección nativa conserva varias búsquedas y revalida acceso y fuente al aplicar',async t=>{
 const h=harness(t);h.state.program=bootstrap();h.state.roster=ownRoster(851);await h.start();let d=await searchOwnPicker(h,'5001');let rows=d.querySelectorAll('[data-picker-results] input');assert.equal(rows.length,1);rows[0].checked=true;await rows[0].emit('change');const input=d.querySelector('#ownRunPickerSearch');input.value='5851';await input.emit('input');await d.querySelector('[data-picker-form]').emit('submit');await settleOwnPicker(d);rows=d.querySelectorAll('[data-picker-results] input');assert.equal(rows.length,1);rows[0].checked=true;await rows[0].emit('change');await d.querySelector('[data-picker-apply]').emit('click');assert.match(h.q('scope').textContent,/2 legajos propios elegidos/);assert.match(h.q('chips').textContent,/5001/);assert.match(h.q('chips').textContent,/5851/);assert.equal(h.requests.some(r=>r.method==='POST'),false);
});

for(const[label,change]of[['snapshot',r=>r.snapshot=hash('e')],['membership',r=>r.scope.membershipId=uid(990)],['binding',r=>r.scope.bindingId=uid(991)]])test('cambio de '+label+'durante búsqueda retira todo y exige actualización explícita',async t=>{
  const h=harness(t);h.state.program=bootstrap();await h.start();change(h.state.roster);const d=await searchOwnPicker(h,'5001');assert.equal(d.open,false);assert.equal(h.q('chips').children.length,0);assert.equal(h.q('fields').disabled,true);assert.match(h.q('readiness-facts').textContent,/sin verificar/);assert.match(h.q('status').textContent,/Cambió el padrón/);assert.equal(h.requests.some(r=>r.method==='POST'),false);
});

for(const[label,change]of[['cuenta',s=>s.sessionId=uid(31)],['permiso',s=>s.caps=s.caps.filter(c=>c!=='payroll.calculation.prepare')],['401',s=>s.authFailure=401]])test('cambio de '+label+'antes de aplicar nunca usa selección vieja',async t=>{
  const h=harness(t);h.state.program=bootstrap();await h.start();const d=await searchOwnPicker(h,'5001'),row=d.querySelector('[data-picker-results] input');row.checked=true;await row.emit('change');change(h.state);await d.querySelector('[data-picker-apply]').emit('click');assert.equal(d.open,false);assert.equal(h.q('chips').children.length,0);assert.equal(h.q('fields').disabled,true);assert.equal(h.requests.some(r=>r.method==='POST'),false);
});

for(const mode of['hidden','account','closed'])test((mode==='hidden'?'pestaña oculta más del plazo tras la búsqueda: ':'respuesta tardía tras '+mode+' ')+'no restituye nombres',async t=>{const h=harness(t);h.state.program=bootstrap();await h.start();let resolve;h.state.hold={url:'/api/internal-data?resource=nativeroster&schema=2&search=&status=all&jurisdiction=&organization=&sector=&agreement=',wait:new Promise(r=>resolve=r)};
  h.q('kind').value='contracts';await h.q('kind').emit('change');await h.q('picker').emit('click');const d=h.document.body.querySelector('dialog');d.querySelector('#ownRunPickerSearch').value='5001';await d.querySelector('[data-picker-form]').emit('submit');for(let i=0;i<20&&!h.requests.at(-1)?.url.includes('nativeroster');i++)await settle();
  if(mode==='hidden'){hidePageBeyondLimit(h.document,h.event);}else if(mode==='closed')await d.querySelector('[data-picker-close]').emit('click');else h.state.sessionId=uid(31);resolve();await settleOwnPicker(d);await settle();if(mode==='hidden')elapseHiddenLimit(h.document);assert.equal(d.open,false);assert.equal(d.querySelector('[data-picker-results]').children.length,0);assert.equal(h.q('chips').children.length,0);assert.equal(h.requests.some(r=>r.method==='POST'),false);
});

test('fallo del padrón nativo no deriva al histórico ni muestra recuperación de un cálculo inexistente',async t=>{
 const h=harness(t);h.state.program=bootstrap();await h.start();h.state.readFailure={status:503,code:'NATIVE_ROSTER_CHANGED'};const d=await searchOwnPicker(h,'5001');assert.equal(d.querySelector('[data-picker-results]').children.length,0);assert.match(d.querySelector('[data-picker-state]').textContent,/padrón propio/);assert.match(d.querySelector('[data-picker-state]').textContent,/No se inició ningún cálculo/);assert.equal(h.q('recover').hidden,true);assert.equal(h.requests.some(r=>r.url.includes('resource=employees')||r.method==='POST'),false);
});

test('tresHTTPdentro de10/25/10s completan cadena40s sin presupuesto global20s ni POST',async t=>{const h=harness(t);h.state.program=bootstrap();await h.start();h.state.readStepMs=[8000,24000,8000];const d=await searchOwnPicker(h,'5001');assert.equal(h.now(),40000);assert.equal(d.querySelectorAll('[data-picker-results] input').length,1);assert.equal(h.state.readStepMs.length,0);assert.equal(h.requests.some(r=>r.method==='POST'),false);});
test('un auth que supera10s aborta su lectura y no consulta padrón ni prepara un cálculo',async t=>{const h=harness(t);h.state.program=bootstrap();await h.start();const before=h.requests.length;h.state.readStepMs=[10001];const d=await searchOwnPicker(h,'5001');assert.equal(h.now(),10001);assert.equal(d.querySelector('[data-picker-results]').children.length,0);assert.match(d.querySelector('[data-picker-state]').textContent,/interrumpió/);assert.equal(h.requests.slice(before).length,1);assert.equal(h.requests.some(r=>r.method==='POST'),false);});

for(const failure of['onUse','selectionIssue'])test('legacy '+failure+'retiene selección y resultados tras error de aplicación',async t=>{
 const h=harness(t);let issue=false;const employee={contractId:uid(750),legajo:'1339',nombre:'PERSONA LEGACY SINTÉTICA QA',sector:'ÁREA QA',convenio:'CONVENIO QA',activo:true,statusSnapshotDate:'2026-10-01',recordOrigin:'GRH'};
 h.state.lookup={ok:true,version:'employee-picker.v1',data:[employee],pagination:{page:1,limit:20,total:1,pages:1},scope:{status:'administrative_active',payrollEligibilityCertified:false,sourceCutoffFrom:'2026-10-01',sourceCutoffTo:'2026-10-01'}};
 const picker=createEmployeePicker({instanceId:'legacyQaPicker',canUse:()=>true,selectionIssue:()=>issue?'Revisión legacy sintética requerida':null});picker.open({onUse:()=>{throw Object.assign(Error('Aplicación legacy sintética fallida'),{name:'AbortError'});}});const d=h.document.body.querySelectorAll('dialog').at(-1);d.querySelector('#legacyQaPickerSearch').value='1339';await d.querySelector('[data-picker-form]').emit('submit');await settleOwnPicker(d);const row=d.querySelector('[data-picker-results] input');row.checked=true;await row.emit('change');const results=d.querySelector('[data-picker-results]').children[0],chips=d.querySelector('[data-picker-chips]').children[0];issue=failure==='selectionIssue';await d.querySelector('[data-picker-apply]').emit('click');
 assert.equal(d.open,true);assert.equal(d.querySelector('[data-picker-results]').children[0],results);assert.equal(d.querySelector('[data-picker-chips]').children[0],chips);assert.match(d.querySelector('[data-picker-count]').textContent,/1 legajo seleccionado/);assert.equal(d.querySelector('[data-picker-apply]').disabled,false);assert.match(d.querySelector('[data-picker-state]').textContent,failure==='onUse'?/Aplicación legacy sintética fallida/:/Revisión legacy sintética requerida/);assert.equal(h.requests.some(r=>r.method==='POST'),false);picker.close();
});

// Focused poll/picker regression. Original fixtures, DOM, parser and panel modules above are retained.
const POLL_ROSTER_URL='/api/internal-data?resource=nativeroster&schema=2&search=&status=all&jurisdiction=&organization=&sector=&agreement=';
const ownedDeferred=()=>{let release;const wait=new Promise(resolve=>{release=resolve;});return{wait,release};};
async function waitUntil(predicate){for(let i=0;i<200&&!predicate();i++)await settle();assert.ok(predicate(),'Controlled synthetic HTTP reached its hold');}
function holdOneAuth(h){const gate=ownedDeferred(),held={url:'/api/internal-auth',remaining:1,entered:false,wait:gate.wait,release:gate.release};h.state.responseHold=held;return held;}
async function selectedPicker(h){const d=await searchOwnPicker(h,'5001'),row=d.querySelector('[data-picker-results] input');assert.ok(row,'Actual complete roster row');row.checked=true;await row.emit('change');return d;}
const noPollPost=h=>assert.equal(h.requests.some(r=>r.method==='POST'),false,'Session polling never starts a business command');

test('poll60000 same identity during pending roster keeps exact picker row and Buscar usable',async t=>{
 const h=harness(t);await h.start();const gate=ownedDeferred();h.state.hold={url:POLL_ROSTER_URL,wait:gate.wait};
 h.q('kind').value='contracts';await h.q('kind').emit('change');await h.q('picker').emit('click');const d=h.document.body.querySelector('dialog');d.querySelector('#ownRunPickerSearch').value='5001';
 const before=h.requests.length;await d.querySelector('[data-picker-form]').emit('submit');await waitUntil(()=>h.requests.slice(before).some(r=>r.url===POLL_ROSTER_URL));
 const held=holdOneAuth(h),pollStart=h.requests.length,poll=h.poll();
 try{
  await waitUntil(()=>held.entered);
  assert.equal(h.requests.slice(pollStart).filter(r=>r.url==='/api/internal-auth').length,1,'Unopened position client emits no auth; the held request belongs to Calcular');
  assert.equal(held.payloadSnapshot.user.id,h.state.sessionId,'Preformed auth snapshot belongs to the active calculation account');
  assert.deepEqual(held.payloadSnapshot.access.tenantCapabilities,h.state.caps,'Preformed same-account auth retains the original fixture capabilities');
  h.state.hold=null;gate.release();await settleOwnPicker(d);
  assert.equal(d.open,true);const rows=d.querySelectorAll('[data-picker-results] input');assert.equal(rows.length,1,'Same-identity poll must not invalidate the pending roster');
  assert.equal(rows[0].value,h.state.roster.rows[0].contractId,'Original canonical contract identity');
  assert.equal(d.querySelector('[data-picker-form] button').disabled,false);assert.equal(h.q('fields').disabled,false);
  rows[0].checked=true;await rows[0].emit('change');assert.equal(d.querySelector('[data-picker-apply]').disabled,false);noPollPost(h);
 }finally{h.state.hold=null;gate.release();held.release();await poll;await h.idle();await settle();}
 noPollPost(h);assert.equal(h.pendingTimers(),0);
});

for(const[label,change]of[
 ['401',s=>s.authFailure=401],['403',s=>s.authFailure=403],['different-account',s=>s.sessionId=uid(31)],
 ['same-key-nominal-revoked',s=>s.caps=s.caps.filter(c=>c!=='payroll.novelty.nominal.read')],
 ['same-key-prepare-revoked',s=>s.caps=s.caps.filter(c=>c!=='payroll.calculation.prepare')]
])test('poll60000 '+label+' withdraws the old picker without a command',async t=>{
 const h=harness(t);await h.start();const d=await selectedPicker(h);change(h.state);await h.poll();await h.idle();await settle();
 assert.equal(d.open,false);assert.equal(d.querySelector('[data-picker-results]').children.length,0);assert.equal(h.q('fields').disabled,true);assert.equal(h.q('chips').children.length,0);noPollPost(h);assert.equal(h.pendingTimers(),0);
});

test('captured old auth cannot restore prepare revoked by a capability event or the next passive poll',async t=>{
 const h=harness(t);await h.start();const d=await selectedPicker(h),held=holdOneAuth(h),poll=h.poll();
 try{
  await waitUntil(()=>held.entered);assert.ok(held.payloadSnapshot.access.tenantCapabilities.includes('payroll.calculation.prepare'),'Old grant captured before the hold');
  h.event('municontrol:capabilities-ready',{tenantCapabilities:h.state.caps.filter(c=>c!=='payroll.calculation.prepare')});
  assert.equal(d.open,false);assert.equal(h.q('fields').disabled,true);
 }finally{held.release();await poll;await h.idle();await settle();}
 assert.equal(h.q('fields').disabled,true);await h.poll();await h.idle();assert.equal(h.q('fields').disabled,true);assert.equal(d.open,false);noPollPost(h);assert.equal(h.pendingTimers(),0);
});

test('captured old auth cannot overwrite a newer operation with fewer capabilities',async t=>{
 const h=harness(t);await h.start();const d=await selectedPicker(h),held=holdOneAuth(h),poll=h.poll();
 try{
  await waitUntil(()=>held.entered);assert.ok(held.payloadSnapshot.access.tenantCapabilities.includes('payroll.calculation.prepare'));
  h.state.caps=h.state.caps.filter(c=>c!=='payroll.calculation.prepare');await h.refresh();await h.idle();
  assert.equal(h.q('fields').disabled,true);assert.equal(d.open,false);
 }finally{held.release();await poll;await h.idle();await settle();}
 assert.equal(h.q('fields').disabled,true);assert.equal(d.open,false);noPollPost(h);assert.equal(h.pendingTimers(),0);
});
for(const mode of['hidden','taskchange','pagehide','logout'])test('captured old auth after '+mode+' never restores a nominal view',async t=>{
 const h=harness(t);await h.start();const d=await selectedPicker(h),held=holdOneAuth(h),poll=h.poll();
 try{
  await waitUntil(()=>held.entered);
  // Con el control de sesión en curso, ocultar la pestaña no retira: se retira cuando termina y vence el plazo.
  if(mode==='hidden'){hidePageBeyondLimit(h.document,h.event);}
  else if(mode==='taskchange')h.event('taskchange',{id:'decisiones'});
  else if(mode==='pagehide')h.windowEvent('pagehide');
  else await h.logout();
  if(mode!=='hidden'){assert.equal(d.open,false);assert.equal(d.querySelector('[data-picker-results]').children.length,0);}
 }finally{held.release();await poll;await h.idle();await settle();}
 if(mode==='hidden')elapseHiddenLimit(h.document);
 assert.equal(d.open,false);assert.equal(h.q('chips').children.length,0);assert.equal(h.q('fields').disabled,true);noPollPost(h);assert.equal(h.pendingTimers(),0);
 if(mode==='pagehide')assert.equal(h.intervalCount(),0);
});

test('the owned auth deadline remains45000 and cancellation permits the next interval without a command',async t=>{
 const h=harness(t);await h.start();const d=await selectedPicker(h),held=holdOneAuth(h),poll=h.poll();
 try{
  await waitUntil(()=>held.entered);h.advance(44999);assert.equal(held.signal.aborted,false);h.advance(1);assert.equal(held.signal.aborted,true,'Unchanged45000ms budget');
 }finally{held.release();await poll;await h.idle();await settle();}
 assert.equal(h.pendingTimers(),0);assert.equal(d.open,true);assert.equal(h.q('fields').disabled,false);
 await h.poll();await h.idle();await settle();assert.equal(d.open,true);assert.equal(h.q('fields').disabled,false);noPollPost(h);assert.equal(h.pendingTimers(),0);
});

test('the interval starts no auth when the panel is busy and owns no duplicate overlapping poll',async t=>{
 const h=harness(t);await h.start();let held=holdOneAuth(h),work=h.refresh();
 try{await waitUntil(()=>held.entered);const before=h.requests.length;await h.poll();assert.equal(h.requests.length,before,'Original !busy entry guard');}
 finally{held.release();await work;await h.idle();await settle();}
 held=holdOneAuth(h);const poll=h.poll();
 try{await waitUntil(()=>held.entered);const before=h.requests.length;await h.poll();assert.equal(h.requests.length,before,'One owned session poll');}
 finally{held.release();await poll;await h.idle();await settle();}
 noPollPost(h);assert.equal(h.pendingTimers(),0);
});

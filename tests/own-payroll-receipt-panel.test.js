// Actual receipt panel/models over the small DOM/event substrate already used
// by own-period-classification-panel.test.js. All HTTP values are synthetic
// fixtures; no database, browser session, document delivery or municipal write.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {OWN_RUN_TYPES} from '../assets/own-payroll-run-workspace-model.js';
import {mountOwnPayrollReceipts} from '../assets/own-payroll-receipt-panel.js';
import {OWN_RECEIPT_READ,OWN_RECEIPT_PREPARE,OWN_RECEIPT_APPROVE,ownReceiptParams,ownReceiptCommand} from '../assets/own-payroll-receipt-model.js';
import {receiptPreview,receiptBatch} from './fixtures/own-payroll-receipt-synthetic.js';
import {uid,hash} from './fixtures/own-payroll-program-synthetic.js';
import {monthServer} from './fixtures/own-payroll-receipt-month-synthetic.js';
import {ownRunHash} from '../lib/internal-own-payroll-run.js';
import {receiptError} from '../lib/internal-own-payroll-receipts.js';
import {municipalDocumentIssuerProfile} from '../lib/municipal-document-issuer.js';
import {hidePageBeyondLimit,hidePageBriefly,returnAndReload,elapseHiddenLimit} from './helpers/page-privacy.js';

class Element{
 constructor(tag='div'){this.tagName=tag.toLowerCase();this.children=[];this.parentElement=null;this.attributes={};this.dataset={};this.listeners=new Map();this.hidden=false;this.disabled=false;this.checked=false;this.selected=false;this.open=false;this._value=undefined;this._text='';this.isConnected=true;}
 append(...items){for(const item of items){item.parentElement=this;this.children.push(item);}}
 replaceChildren(...items){this.children=[];this._text='';this.append(...items);}
 setAttribute(name,value){this.attributes[name.toLowerCase()]=String(value);if(name==='hidden')this.hidden=true;if(name==='disabled')this.disabled=true;}
 getAttribute(name){return this.attributes[name.toLowerCase()]??null;}
 get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
 set textContent(value){this._text=String(value);this.children=[];}
 get options(){return this.tagName==='select'?this.children:[];}
 get selectedOptions(){return this.options.filter(o=>o.selected);}
 get value(){return this._value??(this.tagName==='select'?this.children[0]?.value??'':'');}
 set value(value){const s=String(value);this._value=this.tagName==='select'&&!this.children.some(o=>o.value===s)?'':s;}
 focus(){}
 set innerHTML(html){this.replaceChildren();const stack=[this];for(const token of html.match(/<[^>]*>|[^<]+/g)??[]){if(token.startsWith('</')){stack.pop();continue;}if(token.startsWith('<')){const m=token.match(/^<([a-z][\w-]*)\b([^>]*)>/i);if(!m)continue;const element=new Element(m[1]);for(const a of m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g))element.setAttribute(a[1],a[2]??'');if(element.tagName==='input')element.type=element.getAttribute('type');if(element.tagName==='option')element._value=element.getAttribute('value')??'';stack.at(-1).append(element);if(!['input','link','br','hr','meta'].includes(element.tagName)&&!token.endsWith('/>'))stack.push(element);}else{const text=new Element('#text');text._text=token;stack.at(-1).append(text);}}}
 querySelectorAll(selector){const attr=selector.match(/^(?:([\w-]+))?\[([\w-]+)(?:="([^"]*)")?\]$/),match=n=>{if(!attr)return n.tagName===selector;const name=attr[2].toLowerCase(),key=name.startsWith('data-')?name.slice(5).replace(/-([a-z])/g,(_all,letter)=>letter.toUpperCase()):null,value=key&&Object.hasOwn(n.dataset,key)?String(n.dataset[key]):n.getAttribute(name);return(!attr[1]||n.tagName===attr[1])&&value!==null&&(attr[3]===undefined||value===attr[3]);};const matches=[],walk=n=>{for(const child of n.children){if(match(child))matches.push(child);walk(child);}};walk(this);return matches;}
 querySelector(selector){return this.querySelectorAll(selector)[0]??null;}
 addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,[]);this.listeners.get(type).push(fn);}
 removeEventListener(type,fn){this.listeners.set(type,(this.listeners.get(type)??[]).filter(f=>f!==fn));}
 async emit(type){for(let n=this;n;n=n.parentElement)if(n.disabled)return;await Promise.all((this.listeners.get(type)??[]).map(fn=>fn({target:this,preventDefault(){}})));}
}
test('receipt DOM fixture selects scoped dataset descendants in document order with a static result',()=>{
 const host=new Element(),list=new Element(),nested=new Element(),first=new Element('button'),second=new Element('button'),attributeRow=new Element('button'),outside=new Element('button');
 list.dataset.receiptOpen='root-is-not-a-descendant';first.dataset.receiptOpen='first';second.dataset.receiptOpen='';attributeRow.setAttribute('data-receipt-open','attribute');outside.dataset.receiptOpen='outside';
 host.append(list,outside);list.append(first,nested);nested.append(second,attributeRow);
 const snapshot=list.querySelectorAll('[data-receipt-open]');assert.deepEqual(snapshot,[first,second,attributeRow]);assert.equal(list.querySelector('[data-receipt-open]'),first);
 assert.deepEqual(list.querySelectorAll('button[data-receipt-open="first"]'),[first]);assert.deepEqual(list.querySelectorAll('[data-receipt-open=""]'),[second]);assert.deepEqual(list.querySelectorAll('[data-receipt-open="outside"]'),[]);
 const later=new Element('button');later.dataset.receiptOpen='later';list.append(later);assert.deepEqual(snapshot,[first,second,attributeRow]);assert.deepEqual(list.querySelectorAll('[data-receipt-open]'),[first,second,attributeRow,later]);
 list.replaceChildren();assert.deepEqual(list.querySelectorAll('[data-receipt-open]'),[]);assert.equal(list.querySelector('[data-receipt-open]'),null);assert.equal(outside.parentElement,host);
});
const events=()=>{const listeners=new Map();return{addEventListener:(type,fn)=>{if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},removeEventListener:(type,fn)=>listeners.set(type,(listeners.get(type)??[]).filter(f=>f!==fn)),dispatch:(type,detail)=>{for(const fn of listeners.get(type)??[])fn({detail});}};};
const capabilities=[...new Set([...OWN_RECEIPT_PREPARE,...OWN_RECEIPT_APPROVE])];

function harness(t){
 const host=new Element(),docEvents=events(),winEvents=events(),requests=[],timers=new Map(),saved=new Map(),batches=new Map();let timer=0,sequence=0;
 const names=['document','window','fetch','setTimeout','clearTimeout','setInterval','clearInterval'],originalGlobals=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 const document={...docEvents,hidden:false,head:new Element('head'),createElement:tag=>new Element(tag),querySelectorAll:()=>[],getElementById:()=>null};
 Object.assign(globalThis,{document,window:winEvents,setTimeout:fn=>{timers.set(++timer,fn);return timer;},clearTimeout:id=>timers.delete(id),setInterval:fn=>{timers.set(++timer,fn);return timer;},clearInterval:id=>timers.delete(id)});
 const state={caps:[...capabilities],operator:'receipt-synthetic-operator',tenantId:uid(700),role:'synthetic-role',scopeVersion:hash('a'),sourceVersion:hash('b'),count:1,zero:false,postError:null,network:false,commitBeforeNetwork:false,recoveryMalformed:false,hold:null,onAuth:null,authCount:0,lastPreview:null};
 const issuer=()=>municipalDocumentIssuerProfile({tenantId:state.tenantId},new Map([[state.tenantId,{id:'synthetic-recovery-municipality',revision:1,issuer:{name:'Municipio de ensayo sintético',taxId:'30990000001',address:'Domicilio inventado 123'},source:{kind:'municipal_official_backup',label:'Respaldo ficticio para prueba local',cutoff:'2026-10-01T15:00:00',validityDeclared:false}}]]));
 const fail=code=>{const error=receiptError(Error(code));return new Response(JSON.stringify({ok:false,code:error.code,error:error.message}),{status:error.status});};
 const commit=(body,key)=>{
  ownReceiptCommand(body);const original=structuredClone(state.lastPreview),batch=receiptBatch(state.count),batchId=uid(1000+(++sequence));Object.assign(batch,{id:batchId,snapshot:original.snapshot,snapshotSha256:original.snapshotSha256,permissions:{...batch.permissions,canApprove:false}});
  const event={version:'own-receipt-event.v1',id:batchId,key,body:structuredClone(body),bodySha256:ownRunHash(body),batchId,recordedAt:'2026-10-14T15:00:00Z',replayed:false};saved.set(key,event);batches.set(batchId,batch);return event;
 };
 globalThis.fetch=async(url,options={})=>{
  const body=options.body?JSON.parse(options.body):null,key=options.headers?.['Idempotency-Key'];requests.push({url,method:options.method??'GET',body,key});await state.hold?.(url,body);
  // Rutas propias de una prueba (mes entero, servidor ocupado): si devuelven una respuesta, reemplazan a las de abajo.
  if(state.route){const routed=await state.route({url,body,key,query:new URL(url,'https://synthetic.example.test').searchParams,fail:code=>fail(code),json:data=>new Response(JSON.stringify({ok:true,data}))});if(routed!==undefined)return routed;}
  if(url==='/api/internal-auth'){state.authCount++;await state.onAuth?.(state.authCount);return new Response(JSON.stringify({ok:true,authenticated:true,sessionVersion:2,user:{id:state.operator,email:'synthetic@example.test'},access:{context:'tenant',tenant:{id:state.tenantId,roleKey:state.role},tenantCapabilities:state.caps},expiresAt:'2099-01-01T00:00:00Z'}));}
  const q=new URL(url,'https://synthetic.example.test').searchParams;
  if(q.get('resource')==='issuer')return new Response(JSON.stringify({ok:true,data:issuer()}));
  if(body?.operation==='preview'){const preview=receiptPreview(state.count);preview.scopeVersion=state.scopeVersion;preview.snapshot.sourceVersion=state.sourceVersion;preview.snapshot.params=ownReceiptParams(body.params);if(preview.snapshot.params.contracts){preview.snapshot.version='own-receipt-snapshot.v2';preview.snapshot.identityBasis='owned_registration_verified_at_capture';}if(state.zero)Object.assign(preview.snapshot,{records:[],sources:[],recordCount:0,conceptCount:0});preview.snapshotSha256=ownRunHash(preview.snapshot);state.lastPreview=structuredClone(preview);return new Response(JSON.stringify({ok:true,data:preview}));}
  if(body?.operation==='command'){
   ownReceiptCommand(body.payload);
   if(state.network){if(state.commitBeforeNetwork)commit(body.payload,key);throw Error('Fallo de red exclusivamente sintético');}
   if(state.postError)return fail(state.postError);
   const event=saved.has(key)?{...saved.get(key),replayed:true}:commit(body.payload,key);return new Response(JSON.stringify({ok:true,data:event}));
  }
  if(q.get('resource')==='attempt'){if(state.recoveryMalformed)return new Response(JSON.stringify({ok:true}));const event=saved.get(q.get('key'));return event?new Response(JSON.stringify({ok:true,data:{...event,replayed:true}})):fail('OWN_RECEIPT_NOT_FOUND');}
  if(q.get('resource')==='batch'){const batch=batches.get(q.get('id'));return batch?new Response(JSON.stringify({ok:true,data:batch})):fail('OWN_RECEIPT_NOT_FOUND');}
  if(q.get('resource')==='list')return new Response(JSON.stringify({ok:true,data:{version:'own-receipt-list.v1',scopeVersion:state.scopeVersion,period:q.get('period'),items:[...batches.values()].filter(b=>b.snapshot.params.period===q.get('period')).map(b=>({id:b.id,preparedAt:b.preparedAt,preparedBy:b.preparedBy,recordCount:b.snapshot.recordCount,types:b.snapshot.params.types}))}}));
  assert.fail('Unexpected API operation '+url);
 };
 t.after(()=>{winEvents.dispatch('pagehide');for(const [name,descriptor]of originalGlobals)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];});
 const q=key=>{const element=host.querySelector('[data-receipt-'+key+']');assert.ok(element,'Actual receipt control '+key);return element;};
 const settled=async()=>{const deadline=Date.now()+5000;while(host.getAttribute('aria-busy')==='true'&&Date.now()<deadline)await delay(1);assert.notEqual(host.getAttribute('aria-busy'),'true','Panel operation must finish');};
 const act=async(key,type='click')=>{await q(key).emit(type);await settled();};
 const chooseTypes=types=>{for(const type of Object.keys(OWN_RUN_TYPES))q('type-'+type).checked=types.includes(type);};
 const start=async()=>{docEvents.dispatch('taskchange',{id:'recibos'});await settled();q('period').value=receiptPreview(1).snapshot.params.period;chooseTypes(['monthly']);q('scope').value='all';await act('scope','change');await act('query','submit');assert.equal(q('prepare').disabled,false);q('reason').value='Conservación de recibo exclusivamente sintético QA';};
 const missingAfterRejection=async(code='OWN_RECEIPT_STATE_CHANGED')=>{state.postError=code;await act('prepare');assert.equal(q('correct').hidden,true);await act('recover');assert.equal(q('correct').hidden,false);};
 const posts=()=>requests.filter(r=>r.body?.operation==='command');
 mountOwnPayrollReceipts(host);
 const fireLast=()=>{const id=Math.max(...timers.keys()),fn=timers.get(id);timers.delete(id);fn();},month=key=>{const element=host.querySelector('[data-month-'+key+']');assert.ok(element,'Actual month control '+key);return element;};
 return{host,q,state,requests,saved,batches,start,act,chooseTypes,settled,missingAfterRejection,posts,commit,timers,fireLast,month,open:async()=>{docEvents.dispatch('taskchange',{id:'recibos'});await settled();q('period').value=receiptPreview(1).snapshot.params.period;chooseTypes(['monthly']);},hide:()=>hidePageBeyondLimit(document,docEvents.dispatch),hideBriefly:()=>hidePageBriefly(document,docEvents.dispatch),elapse:()=>elapseHiddenLimit(document),returnOnly:()=>{document.hidden=false;docEvents.dispatch('visibilitychange');},show:()=>{returnAndReload(document,docEvents.dispatch);},event:docEvents.dispatch};
}

for(const code of ['OWN_RECEIPT_STATE_CHANGED','OWN_RECEIPT_IDENTITY_REQUIRED'])test('definitive '+code+' and same-key404 offer explicit correction with fresh full preview',async t=>{
 const h=harness(t);await h.start();h.q('date').value='2026-09-30';h.q('legend').value='Leyenda de ensayo conservada';await h.act('query','submit');h.q('reason').value='Conservación de recibo exclusivamente sintético QA';await h.missingAfterRejection(code);const original=structuredClone(h.posts()[0]);assert.equal(h.q('fields').disabled,true);h.state.sourceVersion=hash('c');h.state.count=2;const before=h.requests.length;await h.act('correct');const reads=h.requests.slice(before);
 assert.ok(reads.some(r=>r.url.includes('resource=issuer')));assert.ok(reads.some(r=>r.body?.operation==='preview'));assert.ok(reads.some(r=>r.url.includes('resource=attempt')));assert.equal(reads.filter(r=>r.url==='/api/internal-auth').length,2);assert.equal(h.posts().length,1,'Correction does not record an operation');assert.equal(h.q('fields').disabled,false);assert.equal(h.q('correct').hidden,true);assert.equal(h.q('recover').hidden,true);assert.equal(h.q('retry').hidden,true);assert.equal(h.q('previous').hidden,false);assert.match(h.q('previous').textContent,new RegExp(original.key));assert.match(h.q('previous').textContent,/1 recibo y /);assert.match(h.q('summary').textContent,/2 recibos/);assert.equal(h.q('reason').value,original.body.payload.reason);assert.equal(h.q('date').value,original.body.payload.params.paymentDate);assert.equal(h.q('legend').value,original.body.payload.params.legend);assert.equal(h.q('scope').value,'all');assert.equal(h.q('confirm').checked,false);
 h.state.postError=null;await h.act('prepare');assert.equal(h.posts().length,2);const next=h.posts()[1];assert.notEqual(next.key,original.key);assert.equal(next.body.payload.sourceVersion,hash('c'));assert.deepEqual(h.posts()[0],original);assert.match(h.q('state').textContent,/pendiente de revisión/);assert.equal(h.q('approve').disabled,true,'Preparation never approves availability');
});

for(const failure of ['network','server','busy','forbidden'])test('same-key404 after '+failure+' never releases an uncertain original attempt',async t=>{
 const h=harness(t);await h.start();if(failure==='network')h.state.network=true;else h.state.postError=failure==='server'?'OWN_RECEIPT_UNAVAILABLE':failure==='busy'?'OWN_RECEIPT_BUSY':'OWN_RECEIPT_FORBIDDEN';await h.act('prepare');const original=structuredClone(h.posts()[0]);await h.act('recover');assert.equal(h.q('correct').hidden,true);assert.equal(h.q('fields').disabled,true);assert.equal(h.q('previous').hidden,true);await h.act('correct');assert.equal(h.posts().length,1);h.state.network=false;h.state.postError=null;await h.act('retry');assert.equal(h.posts().length,2);assert.deepEqual(h.posts()[1],original);
});

test('an uncertain retry invalidates a previous definitive rejection and absence proof',async t=>{
 const h=harness(t);await h.start();await h.missingAfterRejection();const original=structuredClone(h.posts()[0]);h.state.postError=null;h.state.network=true;await h.act('retry');await h.act('recover');assert.equal(h.q('correct').hidden,true);assert.equal(h.q('fields').disabled,true);assert.equal(h.q('previous').hidden,true);assert.deepEqual(h.posts()[1],original);
});

for(const changed of ['operator','tenant','binding'])test('correction cannot transfer the original receipt attempt to another '+changed,async t=>{
 const h=harness(t);await h.start();await h.missingAfterRejection();if(changed==='operator')h.state.operator='another-synthetic-operator';else if(changed==='tenant')h.state.tenantId=uid(701);else h.state.scopeVersion=hash('d');await h.act('correct');assert.equal(h.q('fields').disabled,true);assert.equal(h.q('previous').hidden,true);assert.equal(h.q('result').hidden,true);assert.equal(h.posts().length,1);assert.match(h.q('status').textContent,changed==='binding'?/Cambió el ámbito/:/Cambió la cuenta/);
});

test('write permission withdrawal after fresh source and attempt404 keeps the original pending',async t=>{
 const h=harness(t);await h.start();await h.missingAfterRejection();const before=h.state.authCount;h.state.onAuth=async count=>{if(count===before+2)h.state.caps=[...OWN_RECEIPT_READ];};await h.act('correct');assert.equal(h.q('fields').disabled,true);assert.equal(h.q('result').hidden,true);assert.equal(h.q('previous').hidden,true);assert.equal(h.posts().length,1);h.state.onAuth=null;h.state.caps=[...capabilities];await h.act('recover');assert.equal(h.q('correct').hidden,false,'The same original remains available after authority is restored');
});

test('a receipt that appears after the first404 is recovered instead of starting another preparation',async t=>{
 const h=harness(t);await h.start();await h.missingAfterRejection();const original=h.posts()[0],event=h.commit(original.body.payload,original.key);await h.act('correct');assert.equal(h.posts().length,1);assert.equal(h.q('recover').hidden,true);assert.equal(h.q('correct').hidden,true);assert.equal(h.q('previous').hidden,true);assert.equal(h.q('result').hidden,false);assert.match(h.q('state').textContent,/pendiente de revisión/);assert.equal(h.q('approve').disabled,true);assert.ok(h.batches.has(event.batchId));
});

test('a malformed successful recovery is not mistaken for404 or allowed to retire a key',async t=>{
 const h=harness(t);await h.start();await h.missingAfterRejection();h.state.recoveryMalformed=true;await h.act('correct');assert.equal(h.q('fields').disabled,true);assert.equal(h.q('previous').hidden,true);assert.equal(h.q('correct').hidden,true);assert.equal(h.q('recover').hidden,false);assert.equal(h.posts().length,1);
});

test('hiding the tab during a correction does not cut it; past the limit its view is withdrawn without sending anything',async t=>{
 const h=harness(t);await h.start();await h.missingAfterRejection();let release,entered;const started=new Promise(resolve=>entered=resolve);h.state.hold=async(_url,body)=>{if(body?.operation==='preview'){entered();await new Promise(resolve=>release=resolve);}};const correcting=h.act('correct');await started;h.hide();release();await correcting;assert.equal(h.q('result').hidden,false,'la corrección en curso termina y se muestra');h.elapse();assert.equal(h.q('result').hidden,true);assert.equal(h.q('previous').hidden,true);assert.equal(h.q('correct').hidden,true);assert.equal(h.posts().length,1);h.state.hold=null;h.show();await h.settled();assert.equal(h.posts().length,1,'volver a cargar no envía nada');
});

test('commit followed by a network loss recovers the original receipt without another POST',async t=>{
 const h=harness(t);await h.start();h.state.network=true;h.state.commitBeforeNetwork=true;await h.act('prepare');const original=h.posts()[0];await h.act('recover');assert.equal(h.posts().length,1);assert.ok(h.saved.has(original.key));assert.equal(h.q('recover').hidden,true);assert.equal(h.q('correct').hidden,true);assert.equal(h.q('result').hidden,false);assert.match(h.q('state').textContent,/pendiente de revisión/);
});

test('correction preserves a single employee range and exact contract selection without broadening it',async t=>{
 const h=harness(t);await h.start();const employee=receiptPreview(1).snapshot.records[0].employeeNumber;h.q('scope').value='employee';await h.act('scope','change');h.q('employeeFrom').value=employee;h.q('employeeTo').value='';await h.act('query','submit');h.q('contracts').options[0].selected=true;await h.act('contracts','change');await h.act('selected');h.q('reason').value='Selección exacta exclusivamente sintética QA';await h.missingAfterRejection();const original=structuredClone(h.posts()[0]);h.state.sourceVersion=hash('c');await h.act('correct');assert.equal(h.q('scope').value,'employee');assert.equal(h.q('employeeFrom').value,employee);assert.equal(h.q('employeeTo').value,employee);assert.equal(h.q('contracts').selectedOptions.length,1);h.state.postError=null;await h.act('prepare');assert.deepEqual(h.posts()[1].body.payload.params.filters,original.body.payload.params.filters);assert.deepEqual(h.posts()[1].body.payload.params.contracts,original.body.payload.params.contracts);assert.equal(h.posts()[1].body.payload.sourceVersion,hash('c'));assert.notEqual(h.posts()[1].key,original.key);
});

test('a fresh zero-receipt source unlocks correction without inventing a result or allowing persistence',async t=>{
 const h=harness(t);await h.start();await h.missingAfterRejection();h.state.zero=true;h.state.sourceVersion=hash('c');await h.act('correct');assert.equal(h.q('fields').disabled,false);assert.equal(h.q('consult').disabled,false);assert.equal(h.q('prepare').disabled,true);assert.equal(h.q('pdf').disabled,true);assert.match(h.q('status').textContent,/no tiene recibos propios cerrados/);assert.match(h.q('summary').textContent,/0 recibos/);assert.match(h.q('previous').textContent,/1 recibo y /);assert.equal(h.posts().length,1);
});

test('correcting a historical batch restores its department scope instead of the unrelated query dropdown',async t=>{
 const h=harness(t);await h.start();const department=receiptPreview(1).snapshot.records[0].departmentCode;h.q('scope').value='department';await h.act('scope','change');h.q('departmentFrom').value=department;await h.act('query','submit');const p=h.state.lastPreview,originalBody={command:'prepare',scopeVersion:p.scopeVersion,sourceVersion:p.snapshot.sourceVersion,params:p.snapshot.params,batchId:null,batchSha256:null,reason:'Preparación anterior por otra persona sintética QA',reviewConfirmed:false},event=h.commit(originalBody,uid(900));h.batches.get(event.batchId).permissions.canApprove=true;
 h.q('scope').value='all';await h.act('scope','change');await h.act('history');const button=h.q('list').querySelector('button');assert.ok(button);await button.emit('click');await h.settled();assert.equal(h.q('scope').value,'all');h.q('confirm').checked=true;h.q('reason').value='Revisión independiente exclusivamente sintética QA';h.state.postError='OWN_RECEIPT_STATE_CHANGED';await h.act('approve');assert.equal(h.posts()[0].body.payload.command,'approve');await h.act('recover');await h.act('correct');assert.equal(h.q('scope').value,'department');assert.equal(h.q('departmentFrom').value,department);assert.equal(h.q('departmentTo').value,department);assert.equal(h.q('approve').hidden,true);assert.equal(h.q('confirm').checked,false);assert.equal(h.posts().length,1,'A failed review is not automatically repeated or approved');
});

test('a late recovered batch after actor withdrawal stays hidden and keeps its original attempt',async t=>{
 const h=harness(t);await h.start();h.state.network=true;h.state.commitBeforeNetwork=true;await h.act('prepare');let release,entered;const started=new Promise(resolve=>entered=resolve);h.state.hold=async url=>{if(url.includes('resource=batch')){entered();await new Promise(resolve=>release=resolve);}};const recovering=h.act('recover');await started;h.state.operator='another-synthetic-operator';release();await recovering;assert.equal(h.q('result').hidden,true);assert.equal(h.q('previous').hidden,true);assert.equal(h.q('recover').hidden,false);assert.match(h.q('status').textContent,/Cambió la cuenta/);assert.equal(h.posts().length,1);
});

test('recovery history remains private to the current view and does not persist browser data',()=>{
 const js=fs.readFileSync(new URL('../assets/own-payroll-receipt-panel.js',import.meta.url),'utf8');assert.doesNotMatch(js,/localStorage|sessionStorage|indexedDB/);assert.match(js,/data-receipt-correct/);assert.match(js,/data-receipt-previous/);
});

test('unconsulted receipt scope does not claim zero documents or a signature failure',async t=>{
 const h=harness(t);assert.equal(h.q('empty').hidden,true);assert.equal(h.q('signature').hidden,true);h.event('taskchange',{id:'recibos'});await h.settled();assert.equal(h.q('empty').hidden,true);assert.equal(h.q('signature').hidden,true);assert.equal(h.q('pdf').disabled,true);assert.equal(h.posts().length,0);
});

test('verified empty scope explains the missing own closure and retains exact filters and offers preparation before closure',async t=>{
 const h=harness(t);await h.start();h.state.zero=true;await h.act('query','submit');assert.equal(h.q('empty').hidden,false);assert.match(h.q('emptyScope').textContent,/0 liquidaciones propias cerradas/);assert.match(h.q('empty').textContent,/cálculo propio confirmado y cerrado/);assert.match(h.q('empty').textContent,/no son recibos propios/);assert.equal(h.q('empty').querySelector('a').getAttribute('href'),'/nomina#calculo');assert.equal(h.q('empty').querySelector('a[href="/reportes#seleccion-documental"]').textContent,'Consultar documentos del respaldo');assert.equal(h.q('result').hidden,true);assert.equal(h.q('signature').hidden,true);assert.equal(h.q('pdf').disabled,true);assert.equal(h.q('prepare').disabled,true);assert.equal(h.posts().length,0);
 h.q('scope').value='employee';await h.act('scope','change');assert.equal(h.q('empty').hidden,true,'The empty state belongs only to its verified selection');assert.equal(h.q('emptyScope').textContent,'');
});

test('an unsigned nonempty preview keeps its review PDF available and explains its copy status',async t=>{
 const h=harness(t);await h.start();assert.equal(h.q('signature').hidden,false);assert.match(h.q('signature').textContent,/no requiere firma digital/);assert.match(h.q('signature').textContent,/COPIA PARA REVISIÓN/);assert.match(h.q('signature').textContent,/no acredita una firma ni un pago/);assert.equal(h.q('empty').hidden,true);assert.ok(!h.q('pdf').disabled);assert.equal(h.posts().length,0);
 h.hide();assert.equal(h.q('signature').hidden,true);assert.equal(h.q('result').hidden,true);assert.equal(h.q('pdf').disabled,true);
});

test('signature guidance never enables a review PDF whose closed source is no longer current',async t=>{
 const h=harness(t);await h.start();h.state.postError=null;await h.act('prepare');const b=[...h.batches.values()][0];b.sourceCurrent=false;b.permissions.canDownload=false;await h.act('history');await h.q('list').querySelector('button').emit('click');await h.settled();assert.equal(h.q('signature').hidden,false);assert.match(h.q('state').textContent,/fuentes cambiadas; descarga retirada/);assert.equal(h.q('pdf').disabled,true);assert.equal(h.q('empty').hidden,true);assert.equal(h.posts().length,1,'A source change is neither a new preparation nor a review decision');
});


test('receipt types start explicit and unchecked, with monthly visible and six secondary native choices',async t=>{
 const h=harness(t);assert.equal(h.q('types').tagName,'fieldset');assert.equal(h.q('types').querySelector('legend').textContent,'Tipos de liquidación');assert.equal(h.q('typeDetails').tagName,'details');assert.equal(h.q('typeDetails').open,false);
 for(const [type,label]of Object.entries(OWN_RUN_TYPES)){assert.equal(h.q('type-'+type).tagName,'input');assert.equal(h.q('type-'+type).type,'checkbox');assert.equal(h.q('type-'+type).checked,false);assert.equal(h.q('type-'+type).parentElement.getAttribute('for'),'ownReceiptType-'+type);assert.match(h.q('type-'+type).parentElement.textContent,new RegExp(label));}
 assert.equal(h.q('type-monthly').parentElement.parentElement,h.q('types'));assert.equal(h.q('typeCount').textContent,'0 tipos seleccionados');assert.match(h.q('all').textContent,/Seleccionar los 7 tipos/);assert.equal(h.q('all').parentElement,h.q('typeDetails'));assert.equal(h.posts().length,0);
});
test('choosing a new type removes prior PDF and ACK while preserving period, ranges and emission draft',async t=>{
 const h=harness(t);await h.start();h.q('date').value='2026-09-30';h.q('legend').value='Leyenda sintética conservada';h.q('confirm').checked=true;assert.ok(!h.q('pdf').disabled);
 const period=h.q('period').value,scope=h.q('scope').value;h.q('type-vacation').checked=true;await h.act('type-vacation','change');assert.equal(h.q('pdf').disabled,true);assert.equal(h.q('prepare').disabled,true);assert.equal(h.q('confirm').checked,false);assert.equal(h.q('result').hidden,true);assert.equal(h.q('period').value,period);assert.equal(h.q('scope').value,scope);assert.equal(h.q('date').value,'2026-09-30');assert.equal(h.q('legend').value,'Leyenda sintética conservada');assert.equal(h.q('typeCount').textContent,'2 tipos seleccionados');assert.equal(h.q('status').dataset.state,'neutral');assert.match(h.q('status').textContent,/Tipos actualizados/);assert.equal(h.posts().length,0);
 await h.act('query','submit');assert.deepEqual(h.requests.filter(r=>r.body?.operation==='preview').at(-1).body.params.types,ownReceiptParams({...h.state.lastPreview.snapshot.params,types:['monthly','vacation']}).types);assert.ok(!h.q('pdf').disabled);
});
test('select all remains a secondary explicit action and cannot retain an old review',async t=>{
 const h=harness(t);await h.start();h.q('confirm').checked=true;await h.act('all');assert.ok(Object.keys(OWN_RUN_TYPES).every(type=>h.q('type-'+type).checked));assert.equal(h.q('typeCount').textContent,'7 tipos seleccionados');assert.equal(h.q('pdf').disabled,true);assert.equal(h.q('confirm').checked,false);assert.equal(h.q('status').dataset.state,'neutral');assert.ok(!h.q('status').textContent.includes('Elegiste todos'));assert.equal(h.posts().length,0);await h.act('query','submit');assert.deepEqual(h.requests.filter(r=>r.body?.operation==='preview').at(-1).body.params.types,Object.keys(OWN_RUN_TYPES).sort());
});
test('no selected type cannot issue a preview, prepare a body or silently restore monthly/all',async t=>{
 const h=harness(t);await h.start();h.q('type-monthly').checked=false;await h.act('type-monthly','change');const before=h.requests.filter(r=>r.body?.operation==='preview').length;await h.act('query','submit');assert.equal(h.requests.filter(r=>r.body?.operation==='preview').length,before);assert.match(h.q('status').textContent,/Elegí al menos un tipo/);assert.equal(h.q('typeCount').textContent,'0 tipos seleccionados');assert.ok(Object.keys(OWN_RUN_TYPES).every(type=>!h.q('type-'+type).checked));assert.equal(h.posts().length,0);
});
test('multi-type uncertain command retains its original body/key and is not altered by the chooser',async t=>{
 const h=harness(t);await h.start();h.q('type-vacation').checked=true;await h.act('type-vacation','change');await h.act('query','submit');h.q('reason').value='Preparación múltiple exclusivamente sintética';h.state.network=true;await h.act('prepare');const original=structuredClone(h.posts()[0]);assert.equal(h.q('fields').disabled,true);await h.act('all');assert.equal(h.q('typeCount').textContent,'2 tipos seleccionados');assert.equal(h.posts().length,1);h.state.network=false;await h.act('retry');assert.deepEqual(h.posts()[1],original);assert.equal(h.q('recover').hidden,true);assert.deepEqual(h.posts()[1].body.payload.params.types,['monthly','vacation']);
});
test('zero closed receipts retains the exact department filter and points to preparation rather than only closing',async t=>{
 const h=harness(t);await h.start();h.state.zero=true;h.q('scope').value='department';await h.act('scope','change');h.q('departmentFrom').value='35';h.q('departmentTo').value='35';await h.act('query','submit');assert.equal(h.q('empty').hidden,false);assert.match(h.q('emptyScope').textContent,/Repartición 35/);assert.match(h.q('emptyScope').textContent,/Mensual/);assert.match(h.q('empty').textContent,/preparación y el cálculo/);assert.equal(h.q('empty').querySelector('a').getAttribute('href'),'/nomina#calculo');assert.equal(h.q('scope').value,'department');assert.equal(h.q('departmentFrom').value,'35');assert.equal(h.q('departmentTo').value,'35');assert.equal(h.q('type-monthly').checked,true);assert.equal(h.q('pdf').disabled,true);assert.equal(h.q('prepare').disabled,true);assert.equal(h.q('confirm').checked,false);assert.equal(h.posts().length,0);
});


// Receipt range intersection: actual public panel and existing v1/v2/v3
// contracts, synthetic HTTP only. No SQL, quantity-v4 reader or delivery.
async function chooseReceiptIntersection(h,filters={}){
 h.q('scope').value='combined';await h.act('scope','change');
 for(const range of ['employee','department','agreement'])for(const end of ['From','To'])h.q(range+end).value=filters[range+end]??'';
}
const receiptIntersectionFixture=()=>receiptPreview(1).snapshot.records[0];
const exactReceiptIntersection=()=>{
 const r=receiptIntersectionFixture();
 return {employeeFrom:r.employeeNumber,employeeTo:r.employeeNumber,departmentFrom:r.departmentCode,departmentTo:r.departmentCode,agreementFrom:r.agreementCode,agreementTo:r.agreementCode};
};

test('receipt intersection is an explicit choice and never turns empty filters into all',async t=>{
 const h=harness(t);assert.equal(h.q('scope').value,'');assert.equal(h.q('combinedHelp').hidden,true);await h.start();const before=h.requests.filter(r=>r.body?.operation==='preview').length;
 await chooseReceiptIntersection(h);
 assert.equal(h.q('combinedHelp').hidden,false);assert.match(h.q('combinedHelp').textContent,/cumplan todos los rangos/);
 for(const range of ['employee','department','agreement']){assert.equal(h.q(range+'Range').hidden,false);assert.equal(h.q(range+'Range').disabled,false);assert.equal(h.q(range+'From').required,false);assert.match(h.q(range+'Help').textContent,/límite abierto/);}
 await h.act('query','submit');assert.equal(h.requests.filter(r=>r.body?.operation==='preview').length,before);assert.match(h.q('status').textContent,/Completá al menos un límite/);assert.equal(h.q('pdf').disabled,true);assert.equal(h.q('prepare').disabled,true);assert.equal(h.posts().length,0);
});

test('receipt intersection sends all three inclusive ranges with exact original codes',async t=>{
 const h=harness(t);await h.start();const filters=exactReceiptIntersection();for(const key of Object.keys(filters))filters[key]=filters[key].padStart(5,'0');
 await chooseReceiptIntersection(h,filters);await h.act('query','submit');
 const sent=h.requests.filter(r=>r.body?.operation==='preview').at(-1).body.params;
 assert.deepEqual(sent.filters,filters);assert.deepEqual(h.state.lastPreview.snapshot.params.filters,filters);assert.ok(!h.q('pdf').disabled);
 for(const label of ['Legajo','Repartición','Convenio'])assert.match(h.q('summary').textContent,new RegExp(label));
 assert.deepEqual(Object.keys(sent).sort(),Object.keys(receiptPreview(1).snapshot.params).sort());assert.equal(h.posts().length,0);
});

test('receipt intersection preserves one-sided bounds instead of closing or broadening them',async t=>{
 const h=harness(t);await h.start();const r=receiptIntersectionFixture(),filters={employeeFrom:r.employeeNumber,employeeTo:'',departmentFrom:'',departmentTo:r.departmentCode,agreementFrom:r.agreementCode,agreementTo:''};
 await chooseReceiptIntersection(h,filters);await h.act('query','submit');
 assert.deepEqual(h.requests.filter(r=>r.body?.operation==='preview').at(-1).body.params.filters,filters);assert.ok(!h.q('pdf').disabled);assert.match(h.q('summary').textContent,/sin límite inicial/);assert.match(h.q('summary').textContent,/sin límite final/);
});

for(const range of ['employee','department','agreement'])test('receipt intersection rejects invalid '+range+' bounds before requesting a preview',async t=>{
 const h=harness(t);await h.start();
 for(const [from,to]of [['20','10'],['1.5','2'],[' 1','2'],['1000000000',''],['','x']]){
  const filters=exactReceiptIntersection();filters[range+'From']=from;filters[range+'To']=to;await chooseReceiptIntersection(h,filters);
  const before=h.requests.filter(r=>r.body?.operation==='preview').length;await h.act('query','submit');
  assert.equal(h.requests.filter(r=>r.body?.operation==='preview').length,before);assert.equal(h.q('pdf').disabled,true);assert.equal(h.q('prepare').disabled,true);assert.equal(h.posts().length,0);
 }
});

test('receipt intersection rejects a returned record outside the complete requested scope',async t=>{
 const h=harness(t);await h.start();h.state.count=2;await chooseReceiptIntersection(h,exactReceiptIntersection());await h.act('query','submit');
 assert.equal(h.q('result').hidden,true);assert.equal(h.q('pdf').disabled,true);assert.equal(h.q('prepare').disabled,true);assert.match(h.q('status').textContent,/fuera de los límites/);assert.equal(h.posts().length,0);
});

test('receipt intersection includes every filter in an empty scope and withdraws review when agreement changes',async t=>{
 const h=harness(t);await h.start();h.state.zero=true;await chooseReceiptIntersection(h,exactReceiptIntersection());await h.act('query','submit');
 for(const label of ['Legajo','Repartición','Convenio'])assert.match(h.q('emptyScope').textContent,new RegExp(label));
 assert.equal(h.q('empty').hidden,false);h.state.zero=false;await h.act('query','submit');assert.ok(!h.q('pdf').disabled);h.q('confirm').checked=true;
 h.q('agreementFrom').value='1';for(const handler of h.q('fields').listeners.get('input')??[])await handler({target:h.q('agreementFrom')});await h.settled();
 assert.equal(h.q('pdf').disabled,true);assert.equal(h.q('prepare').disabled,true);assert.equal(h.q('confirm').checked,false);assert.equal(h.q('result').hidden,true);
 h.hide();for(const range of ['employee','department','agreement'])for(const end of ['From','To'])assert.equal(h.q(range+end).value,'');
});

test('receipt intersection correction restores exact filters and leaves the original attempt unchanged',async t=>{
 const h=harness(t);await h.start();const r=receiptIntersectionFixture(),filters={employeeFrom:r.employeeNumber,employeeTo:'',departmentFrom:'',departmentTo:r.departmentCode,agreementFrom:r.agreementCode,agreementTo:r.agreementCode};
 await chooseReceiptIntersection(h,filters);await h.act('query','submit');h.q('contracts').options[0].selected=true;await h.act('contracts','change');await h.act('selected');h.q('reason').value='Intersección sintética conservada para revisión';
 await h.missingAfterRejection();const original=structuredClone(h.posts()[0]);h.state.sourceVersion=hash('c');await h.act('correct');
 assert.equal(h.q('scope').value,'combined');for(const key of Object.keys(filters))assert.equal(h.q(key).value,filters[key]);assert.deepEqual(h.state.lastPreview.snapshot.params.filters,filters);assert.deepEqual(h.state.lastPreview.snapshot.params.contracts,original.body.payload.params.contracts);assert.deepEqual(h.posts()[0],original);assert.equal(h.q('confirm').checked,false);
 h.state.postError=null;await h.act('prepare');assert.equal(h.posts().length,2);assert.notEqual(h.posts()[1].key,original.key);assert.deepEqual(h.posts()[1].body.payload.params,original.body.payload.params);assert.deepEqual(h.posts()[0],original);
});

test('receipt intersection uncertain retry retains its exact original body and key',async t=>{
 const h=harness(t);await h.start();await chooseReceiptIntersection(h,exactReceiptIntersection());await h.act('query','submit');h.q('reason').value='Intersección con respuesta incierta exclusivamente sintética';h.state.network=true;await h.act('prepare');const original=structuredClone(h.posts()[0]);
 assert.equal(h.q('fields').disabled,true);h.q('scope').value='all';await h.act('scope','change');h.state.network=false;await h.act('retry');
 assert.equal(h.posts().length,2);assert.deepEqual(h.posts()[1],original);assert.equal(h.q('recover').hidden,true);
});

test('receipt intersection filters do not leak into a later explicit all-employees query',async t=>{
 const h=harness(t);await h.start();await chooseReceiptIntersection(h,exactReceiptIntersection());await h.act('query','submit');h.q('scope').value='all';await h.act('scope','change');await h.act('query','submit');
 const filters=h.requests.filter(r=>r.body?.operation==='preview').at(-1).body.params.filters;assert.ok(Object.values(filters).every(value=>value===''));assert.equal(h.q('agreementRange').hidden,true);assert.equal(h.q('agreementRange').disabled,true);assert.equal(h.q('combinedHelp').hidden,true);assert.match(h.q('summary').textContent,/Todos los legajos/);assert.equal(h.posts().length,0);
});


test('los conteos de Recibos concuerdan en número: «1 recibo», «1 grupo cerrado», «1 página»', async () => {
  const { howMany } = await import('../assets/own-payroll-receipt-panel.js');
  assert.equal(howMany(1, 'recibo', 'recibos'), '1 recibo'); assert.equal(howMany(29, 'recibo', 'recibos'), '29 recibos'); assert.equal(howMany(0, 'recibo', 'recibos'), '0 recibos');
  const fs = await import('node:fs');
  const panel = fs.readFileSync(new URL('../assets/own-payroll-receipt-panel.js', import.meta.url), 'utf8');
  assert.doesNotMatch(panel, /(recordCount|total|conceptCount|length)\} (recibos|conceptos|grupos cerrados)/, 'ningún conteo queda con el plural fijo');
  assert.match(panel, /howMany\(s\.recordCount,'recibo','recibos'\)\} · \$\{howMany\(s\.conceptCount,'concepto','conceptos'\)\} · \$\{howMany\(s\.sources\.length,'grupo cerrado','grupos cerrados'\)\}\./);
  assert.match(panel, /pdf\.recordCount===1\?'1 recibo completo':pdf\.recordCount\+' recibos completos'\} en \$\{howMany\(pdf\.pageCount,'página','páginas'\)\}\./);
});


// Product-facing journey: existing DTOs and local controls only, no new request.
async function openJourneyBatch(h,{state='prepared',sourceCurrent=true,canApprove=false,canDownload=true}={}){
 await h.start();const preview=h.state.lastPreview;
 const event=h.commit({command:'prepare',scopeVersion:preview.scopeVersion,sourceVersion:preview.snapshot.sourceVersion,params:preview.snapshot.params,batchId:null,batchSha256:null,reason:'Conjunto sintético preparado para la tarjeta de etapas',reviewConfirmed:false},uid(991));
 const batch=h.batches.get(event.batchId);Object.assign(batch,{state,sourceCurrent,permissions:{canApprove,canWithdraw:true,canDownload}});
 if(state!=='prepared')batch.review={id:uid(992),decision:state,at:'2026-10-14T16:00:00Z',by:'Revisor sintético',reason:'Decisión sintética del conjunto para consultar etapas'};
 await h.act('history');await h.q('list').querySelector('button').emit('click');await h.settled();return batch;
}
test('receipt journey starts unconsulted and never invents completed stages or zero amounts',async t=>{
 const h=harness(t);assert.equal(h.q('journey').hidden,true);h.event('taskchange',{id:'recibos'});await h.settled();assert.equal(h.q('journey').hidden,false);
 assert.equal(h.q('journeyConsult').textContent,'Consulta pendiente');assert.equal(h.q('journeyPrepare').textContent,'Sin conservar');assert.equal(h.q('journeyAvailable').textContent,'Sin habilitar');
 assert.equal(h.q('journeyConsultStep').dataset.state,'current');assert.equal(h.q('journeyAvailableStep').dataset.state,'waiting');assert.doesNotMatch(h.q('journey').textContent,/(?:\$\s*0|0,00|Disponibilidad aprobada)/);assert.equal(h.posts().length,0);
});
test('receipt journey reflects complete preview without changing search, controls or requests',async t=>{
 const h=harness(t);await h.start();assert.equal(h.q('journeyConsult').textContent,'Previa completa verificada');assert.equal(h.q('journeyPrepareStep').dataset.state,'current');assert.equal(h.q('journeyAvailableStep').dataset.state,'waiting');assert.match(h.q('journeyNext').textContent,/Conservar para revisión/);
 const before=h.requests.length,message=h.q('journeyNext').textContent,canPrepare=h.q('prepare').disabled;h.q('search').value='Otra vista';await h.act('search','input');h.q('reason').value='Motivo local sintético';await h.act('reason','input');h.q('confirm').checked=true;await h.act('confirm','change');
 assert.equal(h.requests.length,before);assert.equal(h.q('journeyNext').textContent,message);assert.equal(h.q('prepare').disabled,canPrepare);assert.equal(h.posts().length,0);
});
test('receipt journey empty result points to calculation/confirmation/close without enabling emission',async t=>{
 const h=harness(t);await h.start();h.state.zero=true;await h.act('query','submit');assert.equal(h.q('journeyConsultStep').dataset.state,'empty');assert.equal(h.q('journeyPrepareStep').dataset.state,'waiting');assert.equal(h.q('journeyAvailableStep').dataset.state,'waiting');assert.match(h.q('journeyNext').textContent,/cálculo, la confirmación y el cierre/);assert.equal(h.q('prepare').disabled,true);assert.equal(h.q('pdf').disabled,true);assert.equal(h.posts().length,0);
});
test('receipt journey exact selection requires the existing verification before preparation',async t=>{
 const h=harness(t);await h.start();h.q('contracts').options[0].selected=true;await h.act('contracts','change');assert.equal(h.q('journeyConsult').textContent,'Selección por verificar');assert.match(h.q('journeyNext').textContent,/Revisar sólo los legajos elegidos/);assert.equal(h.q('prepare').disabled,true);assert.equal(h.q('pdf').disabled,true);
 await h.act('selected');assert.equal(h.q('journeyConsult').textContent,'Previa completa verificada');assert.equal(h.q('journeyAvailableStep').dataset.state,'waiting');assert.equal(h.posts().length,0);
});
test('receipt journey pending batch explains independent review and missing local review fields only',async t=>{
 const h=harness(t);await openJourneyBatch(h);assert.match(h.q('journeyNext').textContent,/persona distinta de quien preparó/);assert.equal(h.q('journeyAvailableStep').dataset.state,'current');assert.equal(h.q('approve').disabled,true);
 const batch=[...h.batches.values()][0];batch.permissions.canApprove=true;await h.act('history');await h.q('list').querySelector('button').emit('click');await h.settled();const before=h.requests.length,disabled=h.q('approve').disabled;
 assert.match(h.q('journeyNext').textContent,/motivo de al menos 10 caracteres y marcá/);h.q('reason').value='Motivo sintético de revisión completa';await h.act('reason','input');assert.match(h.q('journeyNext').textContent,/marcá la casilla/);h.q('confirm').checked=true;await h.act('confirm','change');assert.match(h.q('journeyNext').textContent,/volverá a comprobar los permisos/);
 assert.equal(h.q('journeyAvailableStep').dataset.state,'current');assert.equal(h.q('journey').dataset.state,'neutral');assert.equal(h.q('approve').disabled,disabled);assert.equal(h.requests.length,before);assert.equal(h.posts().length,0);
});
test('receipt journey never shows approved availability for changed sources or withdrawn batches',async t=>{
 const h=harness(t);await openJourneyBatch(h,{state:'approved',sourceCurrent:false,canDownload:false});assert.equal(h.q('journeyAvailableStep').dataset.state,'blocked');assert.equal(h.q('journeyAvailable').textContent,'Fuentes cambiadas');assert.match(h.q('journeyNext').textContent,/se retiró su descarga/);assert.doesNotMatch(h.q('journeyNext').textContent,/disponibilidad.*está aprobada/);assert.equal(h.q('pdf').disabled,true);assert.equal(h.posts().length,0);
 const batch=[...h.batches.values()][0];batch.state='withdrawn';batch.review.decision='withdrawn';batch.sourceCurrent=true;await h.act('history');await h.q('list').querySelector('button').emit('click');await h.settled();assert.equal(h.q('journeyAvailable').textContent,'Disponibilidad retirada');assert.equal(h.q('journeyAvailableStep').dataset.state,'blocked');assert.equal(h.q('pdf').disabled,true);
});
test('receipt journey approved batch stays approved independently of new decision form fields',async t=>{
 const h=harness(t);await openJourneyBatch(h,{state:'approved'});assert.equal(h.q('journey').dataset.state,'approved');assert.equal(h.q('journeyAvailable').textContent,'Disponibilidad aprobada');assert.equal(h.q('journeyAvailableStep').dataset.state,'complete');const before=h.requests.length;
 h.q('reason').value='';await h.act('reason','input');h.q('confirm').checked=false;await h.act('confirm','change');assert.equal(h.q('journey').dataset.state,'approved');assert.match(h.q('journeyNext').textContent,/firma y el pago se controlan por separado/);assert.equal(h.requests.length,before);assert.equal(h.posts().length,0);
});
test('receipt journey pending withdrawal overrides approved state and never confirms an uncertain send',async t=>{
 const h=harness(t);await openJourneyBatch(h,{state:'approved'});h.q('reason').value='Retirada exclusivamente sintética sin respuesta confirmada';h.q('confirm').checked=true;h.state.network=true;await h.act('withdraw');assert.equal(h.posts().length,1);const original=structuredClone(h.posts()[0]);assert.equal(h.q('journeyAvailable').textContent,'Sin confirmar');assert.equal(h.q('journeyAvailableStep').dataset.state,'waiting');assert.match(h.q('journeyNext').textContent,/Consultar el envío pendiente/);
 await h.act('recover');assert.equal(h.q('journeyAvailable').textContent,'Sin confirmar');assert.deepEqual(h.posts()[0],original);assert.equal(h.posts().length,1);assert.equal(h.q('fields').disabled,true);
});
test('receipt journey read-only access and sensitive withdrawal do not offer approval or keep prior status',async t=>{
 const h=harness(t);await openJourneyBatch(h,{canApprove:true});h.event('municontrol:capabilities-ready',{tenantCapabilities:[...OWN_RECEIPT_READ]});assert.match(h.q('journeyNext').textContent,/persona distinta/);assert.doesNotMatch(h.q('journeyNext').textContent,/Para solicitar la aprobación/);assert.equal(h.q('approve').disabled,true);
 h.event('municontrol:capabilities-ready',{tenantCapabilities:[]});assert.equal(h.q('journey').hidden,true);assert.equal(h.q('journeyNext').textContent,'');assert.equal(h.q('journeyAvailable').textContent,'');assert.equal(h.q('journeyAvailableStep').dataset.state,'waiting');assert.equal(h.posts().length,0);
});
test('receipt journey semantics use a noninteractive list, one bounded announcement and mobile stack',()=>{
 const source=fs.readFileSync(new URL('../assets/own-payroll-receipt-panel.js',import.meta.url),'utf8'),css=fs.readFileSync(new URL('../assets/own-payroll-receipt-panel.css',import.meta.url),'utf8');const card=source.split('<section class="own-receipt-journey"')[1].split('</section>')[0];
 assert.match(card,/<ol[^>]*aria-label="Etapas de los recibos"/);assert.equal((card.match(/<li /g)??[]).length,3);assert.equal((card.match(/aria-live=/g)??[]).length,1);assert.match(card,/aria-atomic="true"/);assert.doesNotMatch(card,/<button|<a /);assert.match(source,/if\(\$\(key\)\.textContent!==value\)/);assert.match(css,/grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);assert.match(css,/@media\(max-width:720px\).*own-receipt-journey-steps\{grid-template-columns:1fr/s);
});


test('receipt journey filtered empty selection does not deny existing closed source groups',async t=>{
 const h=harness(t);await h.start();const originalFetch=globalThis.fetch;
 globalThis.fetch=async(url,options={})=>{const response=await originalFetch(url,options);if(options.body&&JSON.parse(options.body).operation==='preview'){
  const value=await response.json(),s=value.data.snapshot;s.records=[];s.recordCount=0;s.conceptCount=0;for(const source of s.sources)source.selectedCount=0;assert.ok(s.sources.length>0&&s.sources.every(source=>source.employeeCount>0));value.data.snapshotSha256=ownRunHash(s);return new Response(JSON.stringify(value));
 }return response;};
 await h.act('query','submit');assert.equal(h.q('journeyConsult').textContent,'Sin recibos en esta consulta');assert.match(h.q('journeyNext').textContent,/Revisá el período, los tipos y el alcance/);assert.doesNotMatch(h.q('journeyNext').textContent,/no (?:hay|encontró).*liquidaciones.*cerradas/);assert.equal(h.q('journeyAvailableStep').dataset.state,'waiting');assert.equal(h.q('prepare').disabled,true);assert.equal(h.posts().length,0);
});


// The journey explains the same reason rule that ownReceiptCommand applies before any request.
const REASON_SAMPLES=['Motivo sintético de revisión completa','Motivo sintético\nen dos renglones','Motivo sintético\r\nen dos renglones',' Motivo sintético con espacio inicial','Motivo sintético con espacio final ','Motivo sintético con tab final\t','Motivo con <b>marca</b>','Motivo con a>b','Motivo de revisión descompuesto','Motivo con control \u0007 pegado','Motivo con dirección ‮ invertida','Motivo con aislado ⁦ x','corto','x'.repeat(1000),'x'.repeat(1001),'          motivo          '];
test('receipt reason problem agrees with ownReceiptCommand for every sample',async()=>{
 const {receiptCommand}=await import('./fixtures/own-payroll-receipt-synthetic.js'),{ownReceiptReasonProblem}=await import('../assets/own-payroll-receipt-model.js');
 for(const reason of REASON_SAMPLES){let accepted=true;try{ownReceiptCommand({...receiptCommand(),reason});}catch{accepted=false;}assert.equal(ownReceiptReasonProblem(reason)===null,accepted,JSON.stringify(reason));}
 assert.match(ownReceiptReasonProblem('Motivo sintético\nen dos renglones'),/solo renglón/);assert.match(ownReceiptReasonProblem('Motivo sintético con espacio final '),/espacios al principio y al final/);
 assert.match(ownReceiptReasonProblem('Motivo con <b>marca</b>'),/< ni >/);assert.match(ownReceiptReasonProblem('Motivo de revisión descompuesto'),/acentos/);assert.match(ownReceiptReasonProblem('Motivo con dirección ‮ invertida'),/dirección de texto/);
});
test('receipt journey never reports a reason as ready when the command would reject it',async t=>{
 const h=harness(t);await openJourneyBatch(h);const batch=[...h.batches.values()][0];batch.permissions.canApprove=true;await h.act('history');await h.q('list').querySelector('button').emit('click');await h.settled();
 for(const [reason,expected] of [['Motivo sintético de revisión\nen dos renglones',/solo renglón/],['Motivo sintético de revisión completa ',/espacios al principio y al final/],['Motivo sintético con <marca>',/< ni >/]]){
  h.q('reason').value=reason;await h.act('reason','input');h.q('confirm').checked=false;await h.act('confirm','change');
  assert.match(h.q('journeyNext').textContent,expected);assert.match(h.q('journeyNext').textContent,/Después marcá la casilla/);
  h.q('confirm').checked=true;await h.act('confirm','change');assert.match(h.q('journeyNext').textContent,expected);assert.doesNotMatch(h.q('journeyNext').textContent,/volverá a comprobar/);assert.equal(h.q('journey').dataset.state,'warning');
  const before=h.posts().length;await h.act('approve');assert.equal(h.posts().length,before,'nothing is sent');assert.match(h.q('status').textContent,expected,'the status names the same problem');assert.equal(h.q('reason').value,reason,'the typed reason is kept');assert.match(h.q('journeyNext').textContent,expected,'the batch view is kept');
 }
 h.q('reason').value='Motivo sintético de revisión completa';await h.act('reason','input');assert.match(h.q('journeyNext').textContent,/volverá a comprobar los permisos/);assert.equal(h.q('journey').dataset.state,'neutral');
});

test('approve without the review mark keeps the batch and the reason, and sends nothing',async t=>{
 const h=harness(t);await openJourneyBatch(h);const batch=[...h.batches.values()][0];batch.permissions.canApprove=true;await h.act('history');await h.q('list').querySelector('button').emit('click');await h.settled();
 const reason='Motivo sintético de revisión completa';h.q('reason').value=reason;await h.act('reason','input');h.q('confirm').checked=false;await h.act('confirm','change');
 const before=h.posts().length;await h.act('approve');
 assert.equal(h.posts().length,before);assert.equal(h.q('status').textContent,'Confirmá la revisión del conjunto completo.');assert.equal(h.q('reason').value,reason);assert.equal(h.q('result').hidden,false,'the batch stays on screen');
 h.q('confirm').checked=true;await h.act('confirm','change');await h.act('approve');assert.equal(h.posts().length,before+1,'after fixing it, one approval is sent');
});

test('ocultar la pestaña un rato no retira nada; oculta más del plazo no queda ningún dato, y al volver «Volver a cargar» (el del aviso o el de la pantalla) la carga de nuevo',async t=>{
 const h=harness(t);await h.start();assert.equal(h.q('reload').hidden,true,'sin retiro no hace falta la salida');
 const issuer=h.q('issuer').value;assert.equal(h.hideBriefly(),false);assert.equal(h.q('issuer').value,issuer);assert.equal(h.q('reload').hidden,true);assert.equal(h.q('consult').disabled,false,'ocultar un rato no cambia nada');
 h.hide();assert.equal(h.q('result').hidden,true);assert.equal(h.q('pdf').disabled,true);assert.equal(h.q('issuer').value,'');
 assert.equal(h.q('reload').hidden,false,'la salida queda visible');const asked=h.requests.length;await h.q('reload').emit('click');assert.equal(h.requests.length,asked,'pero no actúa con la pestaña oculta');
 assert.match(h.q('status').textContent,/La pestaña estuvo oculta más de 0 segundos: por seguridad se retiraron los datos\. Tocá «Volver a cargar»/);
 h.returnOnly();assert.equal(h.q('result').hidden,true,'volver no muestra lo retirado');assert.equal(h.q('reload').disabled,false,'la salida de la pantalla ya actúa');
 await h.q('reload').emit('click');await h.settled();assert.equal(h.q('reload').hidden,true,'«Volver a cargar» carga de nuevo el acceso y el emisor');assert.equal(h.q('consult').disabled,false,'la pantalla vuelve a quedar usable');
 h.hide();h.show();await h.q('reload').emit('click');await h.settled();assert.equal(h.q('consult').disabled,false);assert.equal(h.q('reload').hidden,true);
});

// ---- Servidor ocupado y mes entero por partes ----
const until=async(check,what,ms=5000)=>{const deadline=Date.now()+ms;while(!check()&&Date.now()<deadline)await delay(1);assert.ok(check(),what);};
test('una previa que encuentra al servidor ocupado espera y se repite sola; no hay que reintentar a mano',async t=>{
 const h=harness(t);await h.open();h.q('scope').value='all';await h.act('scope','change');
 let busy=2;h.state.route=({body,fail})=>body?.operation==='preview'&&busy-->0?fail('OWN_RECEIPT_BUSY'):undefined;
 const run=h.q('query').emit('submit');
 for(const attempt of [1,2]){await until(()=>new RegExp('intento '+attempt).test(h.q('status').textContent),'aviso de espera '+attempt);assert.match(h.q('status').textContent,/todavía está terminando otra operación de recibos/);assert.equal(h.q('status').dataset.state,'warning');assert.equal(h.host.getAttribute('aria-busy'),'true');h.fireLast();}
 await run;await h.settled();
 assert.equal(h.requests.filter(r=>r.body?.operation==='preview').length,3);assert.equal(h.q('result').hidden,false);assert.match(h.q('status').textContent,/Previa completa verificada/);
});
test('ocultar la pestaña durante la espera no corta la consulta: se repite sola, termina, y recién vencido el plazo se retiran los datos',async t=>{
 const h=harness(t);await h.open();h.q('scope').value='all';await h.act('scope','change');
 let busy=1;h.state.route=({body,fail})=>body?.operation==='preview'&&busy-->0?fail('OWN_RECEIPT_BUSY'):undefined;
 const run=h.q('query').emit('submit');await until(()=>/intento 1/.test(h.q('status').textContent),'aviso de espera');
 assert.equal(h.hide(),false,'la espera cuenta como operación en curso');h.fireLast();await run;await h.settled();
 assert.equal(h.requests.filter(r=>r.body?.operation==='preview').length,2);assert.equal(h.q('result').hidden,false);assert.match(h.q('status').textContent,/Previa completa verificada/);
 h.elapse();assert.match(h.q('status').textContent,/estuvo oculta más de/);assert.equal(h.q('result').hidden,true);
});
const monthRoutes=server=>({url,body,key,query,fail,json})=>{
 const wrap=fn=>{try{return json(fn());}catch(e){if(e.code)return new Response(JSON.stringify({ok:false,code:e.code,error:e.message}),{status:e.status});throw e;}};
 if(query.get('resource')==='month')return wrap(()=>server.month());
 if(body?.operation==='preview'&&body.params.contracts)return wrap(()=>server.rawPreview(body.params));
 if(body?.operation==='command')return wrap(()=>server.command(body.payload,key));
 if(query.get('resource')==='attempt'){const event=server.attempt(query.get('key'));return event?json(event):fail('OWN_RECEIPT_NOT_FOUND');}
 if(query.get('resource')==='batch')return wrap(()=>server.rawBatch(query.get('id')));
 return undefined;
};
// Las dos pruebas siguientes comparten el servidor sintético: primero prepara una persona, después revisa y aprueba otra.
const sharedMonth=monthServer({count:35,limitRecords:9});
test('«Mes entero» conserva todo el mes por partes aunque se oculte la pestaña a mitad de camino',async t=>{
 const server=sharedMonth,h=harness(t);h.state.route=monthRoutes(server);await h.open();
 assert.equal(h.q('month').hidden,false);
 await h.month('consult').emit('click');await h.settled();
 assert.match(h.month('summary').textContent,/35 recibos en 1 cierre vigente/);assert.match(h.month('status').textContent,/Faltan conservar 35 recibos de 35/);assert.equal(h.month('prepare').disabled,true,'sin motivo no se conserva');
 h.month('reason').value='Emisión sintética del mes entero';await h.month('reason').emit('input');assert.equal(h.month('prepare').disabled,false);assert.match(h.month('prepare').textContent,/35 recibos/);
 // Se oculta la pestaña (más que el plazo) después de conservar dos partes: la conservación sigue hasta el final.
 let hidden=false;const original=h.state.route;h.state.route=async request=>{const response=await original(request);if(request.body?.operation==='command'&&server.emissions.size===2&&!hidden){hidden=true;assert.equal(h.hide(),false,'con la conservación en curso no se retira');}return response;};
 await h.month('prepare').emit('click');await until(()=>/El mes tiene sus 35 recibos conservados/.test(h.month('status').textContent),'el mes termina de conservarse con la pestaña oculta',60000);await h.settled();assert.ok(hidden);
 h.state.route=original;h.returnOnly();
 const keys=[...server.emissions.values()].flatMap(e=>e.snapshot.records.map(r=>r.contractId));assert.equal(keys.length,35);assert.equal(new Set(keys).size,35);
 assert.match(h.month('status').textContent,/El mes tiene sus 35 recibos conservados/);assert.match(h.month('summary').textContent,/Faltan conservar: 0/);assert.equal(h.month('prepare').disabled,true);
 assert.equal(h.month('parts').children.length,server.emissions.size);assert.match(h.month('parts').children[0].textContent,/Parte 1 de \d+ · \d+ recibos · legajos? \d+/);
 // Quien preparó puede revisar pero no aprobar.
 await h.month('review').emit('click');await h.settled();assert.match(h.month('reviewed').textContent,/quien las preparó no puede aprobarlas.*Las tiene que revisar y aprobar otra persona/);
 h.month('confirm').checked=true;await h.month('confirm').emit('change');assert.equal(h.month('approve').disabled,true,'regla de dos personas');
});
test('otra persona revisa todas las partes del mes y las aprueba; «Abrir» muestra una parte en la vista de siempre',async t=>{
 const server=sharedMonth,other=harness(t);assert.equal(server.emissions.size>=4,true,'el mes quedó conservado por la prueba anterior');other.state.operator='receipt-synthetic-reviewer';server.state.actor='revisora';other.state.route=monthRoutes(server);await other.open();
 await other.month('consult').emit('click');await other.settled();assert.match(other.month('status').textContent,/falta la revisión y aprobación/);
 other.month('reason').value='Revisión independiente sintética del mes';await other.month('reason').emit('input');assert.equal(other.month('approve').disabled,true,'sin revisar no se aprueba');
 await other.month('review').emit('click');await other.settled();assert.match(other.month('reviewed').textContent,/35 recibos, neto total/,'quien aprueba ve el total de todo el mes');other.month('confirm').checked=true;await other.month('confirm').emit('change');assert.equal(other.month('approve').disabled,false);
 await other.month('approve').emit('click');await other.settled();
 assert.ok([...server.emissions.values()].every(e=>e.review?.decision==='approved'));assert.match(other.month('status').textContent,/partes aprobadas\. El mes está completo y aprobado/);
 // «Abrir» lleva una parte a la vista de siempre.
 const open=other.month('parts').children[0].children.find(n=>n.tagName==='button');await open.emit('click');await other.settled();assert.equal(other.q('result').hidden,false);assert.match(other.q('state').textContent,/disponibilidad aprobada/);
});
test('sin la migración 304 el mes entero lo dice y el resto de la pantalla sigue igual',async t=>{
 const h=harness(t);h.state.route=({query})=>query.get('resource')==='month'?new Response(JSON.stringify({ok:false,code:'OWN_RECEIPT_MONTH_UNAVAILABLE',error:'La emisión del mes entero todavía no está habilitada en este municipio. Mientras tanto, emití por convenio o por rango de legajos.'}),{status:503}):undefined;
 await h.start();await h.month('consult').emit('click');await h.settled();
 assert.match(h.month('status').textContent,/todavía no está habilitada/);assert.equal(h.month('view').hidden,true);assert.equal(h.q('result').hidden,false,'la previa común sigue a la vista');
});

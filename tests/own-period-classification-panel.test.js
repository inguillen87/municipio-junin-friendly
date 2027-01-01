// Executes the actual panel and model against an in-memory DOM and synthetic API
// responses. Browser layout and municipal acceptance require separate checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mountOwnPeriodClassification } from '../assets/own-period-classification-panel.js';
import * as model from '../assets/own-period-classification-model.js';
import {hidePageBeyondLimit,hidePageBriefly,returnAndReload,elapseHiddenLimit} from './helpers/page-privacy.js';

const id=n=>'aaaaaaaa-0000-4000-8000-'+String(n).padStart(12,'0');
const sha=n=>String(n).repeat(64),version='own-period-classification.v1';
const definition=()=>({agreementCode:'01',categoryCode:'007',organizationId:'008',sectorCode:'009',jurisdictionCode:'42',startDate:'2020-02-29',endDate:null,effectiveFrom:'2026-09-01',effectiveUntil:'2026-09-30',documentDate:'2026-10-14',documentReference:'Constancia retrospectiva exclusivamente sintética QA'});
const provenance=()=>({kind:'native_registration',registrationId:id(5),requestSha256:sha('a')});
const preparation=()=>({version,scope:{tenantId:id(1),bindingId:id(2),companyId:901},contractId:id(3),period:'2026-09',scopeVersion:sha('5'),baseVersion:sha('6'),source:{version:sha('2'),scope:{tenantId:id(1),bindingId:id(2),companyId:901},period:'2026-09',subject:{origin:'MUNICONTROL',contractId:id(3),personId:id(4),registrationId:id(5),identityToken:sha('3')},provenance:provenance()},classification:{version:sha('4'),items:[
 {kind:'agreements',key:'synthetic-agreement',code:'01',label:'Convenio sintético',agreementCode:null,registrationAllowed:false},
 {kind:'categories',key:'synthetic-category',code:'007',label:'Clase sintética',agreementCode:'01',registrationAllowed:false},
 {kind:'organizations',key:'synthetic-organization',code:'008',label:'Sector sintético',agreementCode:null,registrationAllowed:false},
 {kind:'sectors',key:'synthetic-department',code:'009',label:'Repartición sintética',agreementCode:null,registrationAllowed:false}
 ]},canPropose:true});
const configuration=()=>({version:sha('6'),revision:0,definition:null,proposalId:null,approvalId:null,sourceVersion:null,identityToken:null,provenance:null,classificationVersion:null});
const bootstrap=()=>({version,preparation:preparation(),configuration:configuration(),proposals:[],permissions:{canPropose:true,canReview:true},complete:true,payrollCalculated:false,payrollPosted:false});
const capList=['workforce.employee.read','payroll.parameter.read','payroll.parameter.prepare','payroll.parameter.approve'];
const selected={contractId:id(3),recordOrigin:'MUNICONTROL',legajo:'9001',nombre:'PERSONA EXCLUSIVAMENTE SINTÉTICA QA'};
const reason='Encuadre documentado exclusivamente sintético QA';
const settle=()=>new Promise(resolve=>setImmediate(resolve));

class Element{
 constructor(tag='div'){this.tagName=tag.toLowerCase();this.children=[];this.parentElement=null;this.attributes={};this.dataset={};this.listeners=new Map();this.hidden=false;this.disabled=false;this.checked=false;this._value=undefined;this._text='';this.isConnected=true;}
 append(...items){for(const item of items){item.parentElement=this;this.children.push(item);}}
 replaceChildren(...items){this.children=[];this._text='';this.append(...items);}
 setAttribute(name,value){this.attributes[name.toLowerCase()]=String(value);if(name==='hidden')this.hidden=true;if(name==='disabled')this.disabled=true;}
 getAttribute(name){return this.attributes[name.toLowerCase()]??null;}
 get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
 set textContent(value){this._text=String(value);this.children=[];}
 get options(){return this.tagName==='select'?this.children:[];}
 get value(){return this._value??(this.tagName==='select'?this.children[0]?.value??'':'');}
 set value(value){const s=String(value);this._value=this.tagName==='select'&&!this.children.some(o=>o.value===s)?'':s;}
 set innerHTML(html){this.replaceChildren();const stack=[this];for(const token of html.match(/<[^>]*>|[^<]+/g)??[]){if(token.startsWith('</')){stack.pop();continue;}if(token.startsWith('<')){const m=token.match(/^<([a-z][\w-]*)\b([^>]*)>/i);if(!m)continue;const element=new Element(m[1]);for(const a of m[2].matchAll(/([\w-]+)(?:="([^"]*)")?/g))element.setAttribute(a[1],a[2]??'');if(element.tagName==='input')element.type=element.getAttribute('type');if(element.tagName==='option')element._value=element.getAttribute('value')??'';stack.at(-1).append(element);if(!['input','link','br','hr','meta'].includes(element.tagName)&&!token.endsWith('/>'))stack.push(element);}else{const text=new Element('#text');text._text=token;stack.at(-1).append(text);}}}
 querySelector(selector){const attr=selector.match(/^(?:([\w-]+))?\[([\w-]+)(?:="([^"]*)")?\]$/),match=n=>attr?(!attr[1]||n.tagName===attr[1])&&Object.hasOwn(n.attributes,attr[2].toLowerCase())&&(attr[3]===undefined||n.attributes[attr[2].toLowerCase()]===attr[3]):n.tagName===selector;const walk=n=>{for(const child of n.children){if(match(child))return child;const nested=walk(child);if(nested)return nested;}return null;};return walk(this);}
 addEventListener(type,fn){if(!this.listeners.has(type))this.listeners.set(type,[]);this.listeners.get(type).push(fn);}
 removeEventListener(type,fn){this.listeners.set(type,(this.listeners.get(type)??[]).filter(f=>f!==fn));}
 async emit(type){for(let n=this;n;n=n.parentElement)if(n.disabled)return;await Promise.all((this.listeners.get(type)??[]).map(fn=>fn({target:this})));}
}
const events=()=>{const listeners=new Map();return {addEventListener:(type,fn)=>{if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},removeEventListener:(type,fn)=>listeners.set(type,(listeners.get(type)??[]).filter(f=>f!==fn)),dispatch:(type,detail)=>{for(const fn of listeners.get(type)??[])fn({detail});}};};

function harness(t){
 const root=new Element(),head=new Element('head'),body=new Element('body'),docEvents=events(),winEvents=events(),requests=[],timers=new Map();let timer=0,pickerOptions=null;
 const state={caps:[...capList],userId:'synthetic-user',boot:bootstrap(),detail:null,hold:null,postFailure:false,postError:null,receipt:null,missing:false,malformed:false,authCount:0,onAuth:null,onPost:null};
 const document={...docEvents,hidden:false,head,body,createElement:tag=>new Element(tag),querySelector:selector=>head.querySelector(selector)};
 const names=['document','window','fetch','Option','setTimeout','clearTimeout','setInterval','clearInterval','location','crypto'],before=new Map(names.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 Object.assign(globalThis,{document,window:winEvents,Option:class extends Element{constructor(text,value){super('option');this.textContent=text;this._value=value;}},setTimeout:fn=>{timers.set(++timer,fn);return timer;},clearTimeout:k=>timers.delete(k),setInterval:fn=>{timers.set(++timer,fn);return timer;},clearInterval:k=>timers.delete(k),location:{pathname:'/nomina',hash:'#encuadre',assign(){}}});
 globalThis.fetch=async(url,options={})=>{requests.push({url,method:options.method??'GET',body:options.body,headers:options.headers});let status=200,data;if(url==='/api/internal-auth'){state.authCount++;await state.onAuth?.(state.authCount);data={ok:true,authenticated:true,sessionVersion:2,user:{id:state.userId,email:'synthetic@example.test'},access:{context:'tenant',tenant:{id:id(1),roleKey:'synthetic-role'},tenantCapabilities:state.caps},expiresAt:'2099-01-01T00:00:00Z'};}else{assert.ok(url.startsWith('/api/internal-own-period-classification'));await state.hold?.(url,options);if(options.method==='POST'){const payload=JSON.parse(options.body).payload;if(state.postFailure)throw Error('Fallo de red exclusivamente sintético QA');if(state.postError){status=state.postError.status;data={ok:false,code:state.postError.code,error:'Rechazo de envío exclusivamente sintético QA'};}else{data={ok:true,data:await receipt(payload,options.headers['Idempotency-Key'])};await state.onPost?.();}}else{const u=new URL(url,'https://synthetic.example.test');switch(u.searchParams.get('resource')){case 'bootstrap':data={ok:true,data:structuredClone(state.boot)};break;case 'detail':data={ok:true,data:structuredClone(state.detail)};break;case 'attempt':if(state.missing){status=404;data={ok:false,code:'PERIOD_CLASSIFICATION_NOT_FOUND',error:'Intento sintético no encontrado'};}else data={ok:true,data:structuredClone(state.receipt)};break;default:assert.fail('Unknown resource');}}}return new Response(state.malformed?'not JSON':JSON.stringify(data),{status});};
 async function receipt(payload,key){return {version,eventId:payload.command==='propose'?id(21):id(20),proposalId:payload.proposalId??id(21),requestKey:key,requestSha256:await model.periodClassificationHash(payload),body:payload,status:payload.command==='approve'?'approved':payload.command==='reject'?'rejected':'pending',revision:payload.command==='approve'?1:0,configurationVersion:payload.command==='approve'?sha('8'):payload.baseVersion,replayed:false,payrollCalculated:false,payrollPosted:false};}
 const mounted=mountOwnPeriodClassification(root,{createPicker:options=>{pickerOptions=options;return {close(){},open(options){state.pickerUse=options.onUse;}};}});
 const q=key=>{const found=root.querySelector('[data-classification-'+key+']');assert.ok(found,'actual panel control '+key);return found;};
 const start=async()=>{docEvents.dispatch('taskchange',{id:'encuadre'});await settle();await q('picker').emit('click');state.pickerUse([structuredClone(selected)]);q('period').value='2026-09';await q('period').emit('change');await q('refresh').emit('click');};
 const edit=async(patch={})=>{for(const [key,value]of Object.entries({...definition(),...patch})){q(key).value=value??'';await q(key).emit('input');}q('reason').value=reason;await q('reason').emit('input');};
 const prepare=async(patch={})=>{await edit(patch);await q('prepare').emit('click');q('confirm').checked=true;await q('confirm').emit('change');};
 const proposal=async({canReview=true,patch={},current=true}={})=>{const p=state.boot.preparation,b=model.preparePeriodClassification(p,{...definition(),...patch},reason),s={id:id(21),requestSha256:await model.periodClassificationHash(b),baseVersion:b.baseVersion,sourceVersion:b.sourceVersion,classificationVersion:b.classificationVersion,reason:b.reason,createdAt:'2026-10-14T12:00:00Z',authorLabel:'Otra persona sintética QA',canReview,status:'pending',decision:null};state.boot.proposals=[s];state.detail={version,scopeVersion:p.scopeVersion,proposal:s,body:b,baseDefinition:null,source:p.source,classification:p.classification,current};};
 const hide=()=>{hidePageBeyondLimit(document,docEvents.dispatch);},show=()=>{returnAndReload(document,docEvents.dispatch);},elapse=()=>elapseHiddenLimit(document);
 t.after(()=>{mounted.dispose();for(const [key,descriptor]of before)if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];});
 return {root,q,state,requests,start,edit,prepare,proposal,hide,show,elapse,event:docEvents.dispatch,mounted,pickerOptions:()=>pickerOptions,receipt};
}

test('explicit own selection, original codes and null dates begin blank; provenance does not supply vigency',async t=>{
 const h=harness(t);await h.start();assert.equal(h.q('content').hidden,false);for(const key of Object.keys(definition()))assert.equal(h.q(key).value,'');assert.equal(h.q('period').value,'2026-09');assert.match(h.q('provenance').textContent,/Alta creada en MuniControl/);assert.match(h.q('approved').textContent,/Sin declaración aprobada/);assert.ok(h.pickerOptions().selectionIssue({...selected,recordOrigin:'GRH'}));assert.equal(h.pickerOptions().historicalAdoptionHelp,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});

test('a null classification is prepared explicitly and never labelled ready to calculate',async t=>{
 const h=harness(t);await h.start();await h.prepare({agreementCode:null,categoryCode:null,organizationId:null,sectorCode:null,jurisdictionCode:null,startDate:null,effectiveFrom:null,effectiveUntil:null});assert.equal(h.q('comparison').hidden,false);assert.match(h.q('after').textContent,/Sin informar/);assert.match(h.q('operation').textContent,/requiere una decisión de otra persona/);assert.doesNotMatch(h.q('operation').textContent,/apto|listo para calcular/i);await h.q('send').emit('click');const write=h.requests.find(r=>r.method==='POST');assert.ok(write);const body=JSON.parse(write.body).payload;assert.equal(body.definition.startDate,null);assert.equal(body.definition.agreementCode,null);assert.equal(body.definition.documentDate,'2026-10-14');assert.equal(body.reviewConfirmed,false);assert.match(h.q('receipt').textContent,/No se calcularon/);
});

test('a failed write and missing recovery retry keep the original immutable key and complete body',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.state.postFailure=true;await h.q('send').emit('click');const first=h.requests.find(r=>r.method==='POST');assert.ok(first);assert.equal(h.q('recover').hidden,false);assert.equal(h.q('fields').disabled,true);h.state.missing=true;await h.q('recover').emit('click');assert.equal(h.q('retry').hidden,false);h.q('startDate').value='1900-01-01';h.q('reason').value='Unexpected changed draft';h.state.postFailure=false;await h.q('retry').emit('click');const last=h.requests.filter(r=>r.method==='POST').at(-1);assert.equal(last.body,first.body);assert.equal(last.headers['Idempotency-Key'],first.headers['Idempotency-Key']);assert.equal(h.q('receipt').hidden,false);
});

for(const [code,status]of [['PERIOD_CLASSIFICATION_NO_CHANGES',422],['PERIOD_CLASSIFICATION_SOURCE_CHANGED',409]])test('a definitive '+code+' can start an explicit corrected preparation only after same-attempt404 and fresh source',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.state.postError={code,status};await h.q('send').emit('click');const first=h.requests.find(r=>r.method==='POST'),original=JSON.parse(first.body).payload;
 assert.equal(h.q('fields').disabled,true);assert.equal(h.q('correct').hidden,true);await h.q('correct').emit('click');assert.equal(h.requests.filter(r=>r.method==='POST').length,1);
 h.state.missing=true;await h.q('recover').emit('click');assert.equal(h.q('correct').hidden,false);assert.equal(h.q('retry').hidden,false);
 h.state.boot.preparation.source.version=sha('7');const reads=h.requests.length;await h.q('correct').emit('click');const correctionReads=h.requests.slice(reads);
 assert.ok(correctionReads.some(r=>r.url.includes('resource=bootstrap')));assert.ok(correctionReads.some(r=>r.url.includes('resource=attempt')));assert.equal(correctionReads.filter(r=>r.url==='/api/internal-auth').length,2);
 assert.equal(h.q('fields').disabled,false);assert.equal(h.q('correct').hidden,true);assert.equal(h.q('retry').hidden,true);assert.equal(h.q('previous').hidden,false);assert.match(h.q('previous').textContent,new RegExp(first.headers['Idempotency-Key']));assert.match(h.q('previous').textContent,/Constancia retrospectiva/);
 for(const [key,value]of Object.entries(original.definition))assert.equal(h.q(key).value,value??'');assert.equal(h.q('reason').value,original.reason);assert.equal(h.requests.filter(r=>r.method==='POST').length,1);assert.equal(h.q('send').hidden,true);assert.equal(h.q('confirm').checked,false);
 h.q('documentReference').value='Constancia corregida exclusivamente sintética QA';await h.q('documentReference').emit('input');await h.q('prepare').emit('click');h.q('confirm').checked=true;await h.q('confirm').emit('change');h.state.postError=null;await h.q('send').emit('click');const next=h.requests.filter(r=>r.method==='POST').at(-1),body=JSON.parse(next.body).payload;
 assert.notEqual(next.headers['Idempotency-Key'],first.headers['Idempotency-Key']);assert.equal(body.sourceVersion,sha('7'));assert.notEqual(body.definition.documentReference,original.definition.documentReference);assert.equal(first.body,JSON.stringify({operation:'command',payload:original}));assert.equal(h.q('receipt').hidden,false);
});

for(const failure of ['network','server','busy'])test('attempt404 after '+failure+' remains recoverable and cannot create another attempt',async t=>{
 const h=harness(t);await h.start();await h.prepare();if(failure==='network')h.state.postFailure=true;else h.state.postError={status:failure==='server'?503:409,code:failure==='server'?'PERIOD_CLASSIFICATION_UNAVAILABLE':'PERIOD_CLASSIFICATION_BUSY'};await h.q('send').emit('click');const first=h.requests.find(r=>r.method==='POST');h.state.missing=true;await h.q('recover').emit('click');assert.equal(h.q('correct').hidden,true);await h.q('correct').emit('click');assert.equal(h.q('fields').disabled,true);assert.equal(h.q('previous').hidden,true);h.state.postFailure=false;h.state.postError=null;await h.q('retry').emit('click');const next=h.requests.filter(r=>r.method==='POST').at(-1);assert.equal(next.headers['Idempotency-Key'],first.headers['Idempotency-Key']);assert.equal(next.body,first.body);
});

test('correction refuses a changed account or binding and keeps the original attempt',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.state.postError={status:422,code:'PERIOD_CLASSIFICATION_NO_CHANGES'};await h.q('send').emit('click');const first=h.requests.find(r=>r.method==='POST');h.state.missing=true;await h.q('recover').emit('click');h.state.userId='another-synthetic-user';await h.q('correct').emit('click');assert.equal(h.q('fields').disabled,true);assert.equal(h.q('previous').hidden,true);assert.match(h.q('status').textContent,/Cambió la cuenta/);assert.equal(h.requests.filter(r=>r.method==='POST').length,1);
 h.state.userId='synthetic-user';await h.q('access').emit('click');await h.q('recover').emit('click');h.state.boot.preparation.scope.bindingId=id(998);h.state.boot.preparation.source.scope.bindingId=id(998);await h.q('correct').emit('click');assert.equal(h.q('fields').disabled,true);assert.equal(h.q('previous').hidden,true);assert.match(h.q('status').textContent,/otro contrato, período o ámbito/);h.state.postError=null;await h.q('retry').emit('click');const next=h.requests.filter(r=>r.method==='POST').at(-1);assert.equal(next.headers['Idempotency-Key'],first.headers['Idempotency-Key']);assert.equal(next.body,first.body);
});

test('correction recovers an existing original receipt instead of retiring the attempt',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.state.postError={status:409,code:'PERIOD_CLASSIFICATION_SOURCE_CHANGED'};await h.q('send').emit('click');const first=h.requests.find(r=>r.method==='POST');h.state.missing=true;await h.q('recover').emit('click');h.state.missing=false;h.state.receipt=await h.receipt(JSON.parse(first.body).payload,first.headers['Idempotency-Key']);h.state.receipt.replayed=true;await h.q('correct').emit('click');assert.equal(h.q('receipt').hidden,false);assert.equal(h.q('previous').hidden,true);assert.equal(h.q('new').hidden,false);assert.match(h.q('status').textContent,/original recuperado/);assert.equal(h.requests.filter(r=>r.method==='POST').length,1);
});

test('a correction read in flight is not cut by hiding the tab; past the limit its view is withdrawn without sending anything',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.state.postError={status:422,code:'PERIOD_CLASSIFICATION_NO_CHANGES'};await h.q('send').emit('click');h.state.missing=true;await h.q('recover').emit('click');let release,entered;const started=new Promise(resolve=>entered=resolve);h.state.hold=async url=>{if(url.includes('resource=bootstrap')){entered();await new Promise(resolve=>release=resolve);}};const correcting=h.q('correct').emit('click');await started;h.hide();release();await correcting;h.elapse();assert.equal(h.q('content').hidden,true);assert.equal(h.q('previous').hidden,true);assert.equal(h.q('correct').hidden,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,1);h.state.hold=null;h.show();await h.q('access').emit('click');assert.equal(h.requests.filter(r=>r.method==='POST').length,1,'la corrección terminada no reenvía nada');
});

test('correction retains the old declaration for comparison but does not apply it to a changed identity',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.state.postError={status:409,code:'PERIOD_CLASSIFICATION_SOURCE_CHANGED'};await h.q('send').emit('click');const first=h.requests.find(r=>r.method==='POST');h.state.missing=true;await h.q('recover').emit('click');h.state.boot.preparation.source.subject.identityToken=sha('8');await h.q('correct').emit('click');assert.equal(h.q('fields').disabled,false);for(const key of Object.keys(definition()))assert.equal(h.q(key).value,'');assert.equal(h.q('previous').hidden,false);assert.match(h.q('previous').textContent,new RegExp(first.headers['Idempotency-Key']));assert.match(h.q('previous').textContent,/Constancia retrospectiva/);assert.equal(h.requests.filter(r=>r.method==='POST').length,1);
});

test('an uncertain retry cancels the old definitive-rejection correction proof',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.state.postError={status:422,code:'PERIOD_CLASSIFICATION_NO_CHANGES'};await h.q('send').emit('click');const first=h.requests.find(r=>r.method==='POST');h.state.missing=true;await h.q('recover').emit('click');assert.equal(h.q('correct').hidden,false);h.state.postError=null;h.state.postFailure=true;await h.q('retry').emit('click');assert.equal(h.q('correct').hidden,true);await h.q('recover').emit('click');assert.equal(h.q('correct').hidden,true);await h.q('correct').emit('click');assert.equal(h.q('fields').disabled,true);assert.equal(h.q('previous').hidden,true);for(const request of h.requests.filter(r=>r.method==='POST')){assert.equal(request.body,first.body);assert.equal(request.headers['Idempotency-Key'],first.headers['Idempotency-Key']);}
});

test('correction rechecks permissions after its fresh source and attempt404 before releasing the original',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.state.postError={status:409,code:'PERIOD_CLASSIFICATION_SOURCE_CHANGED'};await h.q('send').emit('click');h.state.missing=true;await h.q('recover').emit('click');const count=h.state.authCount;h.state.onAuth=async current=>{if(current===count+2)h.state.caps=h.state.caps.filter(c=>c!=='payroll.parameter.prepare');};await h.q('correct').emit('click');assert.equal(h.q('fields').disabled,true);assert.equal(h.q('content').hidden,true);assert.equal(h.q('previous').hidden,true);assert.equal(h.q('correct').hidden,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,1);h.state.onAuth=null;h.state.caps=[...capList];await h.q('access').emit('click');await h.q('recover').emit('click');assert.equal(h.q('correct').hidden,false);
});

test('reads in flight finish while the tab is hidden; past the limit no nominal view remains',async t=>{
 const h=harness(t);await h.start();let release,entered;const started=new Promise(resolve=>entered=resolve);h.state.hold=async()=>{entered();await new Promise(resolve=>release=resolve);};const pending=h.q('refresh').emit('click');await started;h.hide();release();await pending;h.elapse();assert.equal(h.q('content').hidden,true);assert.equal(h.q('subject').textContent,'No hay un legajo seleccionado.');assert.equal(h.q('provenance').textContent,'');h.show();assert.equal(h.q('access').hidden,false);
 let releaseAuth,authEntered;const authStarted=new Promise(resolve=>authEntered=resolve);h.state.onAuth=async()=>{authEntered();await new Promise(resolve=>releaseAuth=resolve);};const auth=h.q('access').emit('click');await authStarted;h.hide();releaseAuth();await auth;h.elapse();h.show();assert.equal(h.q('access').hidden,false);assert.equal(h.q('target').disabled,true);
});

test('capture is withdrawn when the tab stays hidden past the limit and restored only after the same context is rechecked',async t=>{
 const h=harness(t);await h.start();await h.edit();h.hide();assert.equal(h.q('startDate').value,'');assert.equal(h.q('reason').value,'');h.show();await h.q('access').emit('click');assert.equal(h.q('period').value,'2026-09');await h.q('refresh').emit('click');assert.equal(h.q('categoryCode').value,'007');assert.equal(h.q('startDate').value,'2020-02-29');assert.equal(h.q('reason').value,reason);h.state.boot.preparation.source.version=sha('7');await h.q('refresh').emit('click');assert.equal(h.q('startDate').value,'');assert.equal(h.q('reason').value,'');
});

test('hiding the tab during a send does not cut it: the receipt is shown; past the limit it is withdrawn and the same attempt is recovered',async t=>{
 const h=harness(t);await h.start();await h.prepare();let release,entered;const posted=new Promise(resolve=>entered=resolve);h.state.onPost=async()=>{entered();await new Promise(resolve=>release=resolve);};const sending=h.q('send').emit('click');await posted;const post=h.requests.find(r=>r.method==='POST');h.hide();release();await sending;assert.equal(h.q('receipt').hidden,false,'el envío en curso termina y muestra su comprobante');h.elapse();assert.equal(h.q('receipt').hidden,true);assert.equal(h.q('content').hidden,true);h.state.receipt=await h.receipt(JSON.parse(post.body).payload,post.headers['Idempotency-Key']);h.state.receipt.replayed=true;h.show();await h.q('access').emit('click');await h.q('recover').emit('click');assert.equal(h.q('receipt').hidden,false);assert.match(h.q('status').textContent,/original recuperado/);assert.equal(h.requests.filter(r=>r.method==='POST').length,1);
});

test('changed account and revoked capabilities retire fields and cannot replay an old send',async t=>{
 const h=harness(t);await h.start();await h.prepare();h.state.postFailure=true;await h.q('send').emit('click');h.hide();h.show();h.state.userId='another-synthetic-user';await h.q('access').emit('click');assert.equal(h.q('receipt').hidden,true);assert.equal(h.q('recover').disabled,true);assert.match(h.q('status').textContent,/Cambió la cuenta/);h.state.userId='synthetic-user';h.state.caps=h.state.caps.filter(c=>c!=='payroll.parameter.prepare');await h.q('access').emit('click');assert.equal(h.q('target').disabled,true);assert.match(h.q('status').textContent,/no permite/);assert.equal(h.requests.filter(r=>r.method==='POST').length,1);
});

test('malformed and changed-target bootstrap do not expose unverified source or populated fields',async t=>{
 const h=harness(t);await h.start();h.state.boot.preparation.contractId=id(999);h.state.boot.preparation.source.subject.contractId=id(999);await h.q('refresh').emit('click');assert.match(h.q('status').textContent,/otro contrato/);h.state.malformed=true;await h.q('refresh').emit('click');assert.match(h.q('status').textContent,/No se verificó/);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});

test('independent review preserves the complete original declaration and emits only its references',async t=>{
 const h=harness(t);await h.proposal();await h.start();h.q('proposal').value=id(21);await h.q('proposal').emit('change');await h.q('open').emit('click');assert.match(h.q('detail').textContent,/Otra persona sintética/);assert.match(h.q('after').textContent,/007/);h.q('decision').value='approve';h.q('decision-reason').value='Revisión municipal exclusivamente sintética QA';await h.q('review').emit('click');assert.equal(h.q('send').textContent,'Aprobar declaración');h.q('confirm').checked=true;await h.q('confirm').emit('change');await h.q('send').emit('click');const command=JSON.parse(h.requests.find(r=>r.method==='POST').body).payload;assert.equal(command.command,'approve');assert.equal(command.proposalSha256,h.state.detail.proposal.requestSha256);assert.equal(command.definition,null);assert.equal(command.provenance,null);assert.equal(command.reviewConfirmed,true);assert.match(h.q('receipt').textContent,/Aprobada/);
});

test('the preparer cannot review its own proposal and a partial month remains unapproved',async t=>{
 const h=harness(t);await h.proposal({canReview:false});await h.start();h.q('proposal').value=id(21);await h.q('open').emit('click');assert.equal(h.q('decision-fields').disabled,true);assert.match(h.q('detail').textContent,/otra persona autorizada/);h.q('decision').value='approve';h.q('decision-reason').value='No se autoriza una autorrevisión sintética';await h.q('review').emit('click');assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
 await h.proposal({patch:{effectiveFrom:'2026-09-02'}});await h.q('refresh').emit('click');h.q('proposal').value=id(21);await h.q('open').emit('click');h.q('decision').value='approve';h.q('decision-reason').value='Revisión municipal exclusivamente sintética QA';await h.q('review').emit('click');assert.match(h.q('status').textContent,/no cubre todo el mes/);assert.equal(h.q('send').hidden,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);h.q('decision').value='reject';await h.q('decision').emit('input');await h.q('review').emit('click');assert.equal(h.q('send').textContent,'Rechazar propuesta');
});

test('withdrawing during the attempt hash keeps one original key/body and never sends while hidden',async t=>{
 const h=harness(t);await h.start();await h.prepare();const realCrypto=globalThis.crypto;let release,entered,held=true;const started=new Promise(resolve=>entered=resolve);Object.defineProperty(globalThis,'crypto',{configurable:true,value:{randomUUID:()=>id(90),subtle:{digest:async(...args)=>{if(held){entered();await new Promise(resolve=>release=resolve);}return realCrypto.subtle.digest(...args);}}}});const sending=h.q('send').emit('click');await started;h.hide();held=false;release();await sending;assert.equal(h.requests.filter(r=>r.method==='POST').length,0);assert.equal(h.q('receipt').hidden,true);h.show();h.state.missing=true;await h.q('access').emit('click');await h.q('recover').emit('click');await h.q('retry').emit('click');const write=h.requests.find(r=>r.method==='POST');assert.equal(write.headers['Idempotency-Key'],id(90));assert.deepEqual(JSON.parse(write.body).payload.definition,definition());assert.equal(h.q('receipt').hidden,false);
});

test('capability withdrawal clears catalog options and a late decision detail cannot repopulate them',async t=>{
 const h=harness(t);await h.proposal();await h.start();h.q('proposal').value=id(21);let release,entered;const started=new Promise(resolve=>entered=resolve);h.state.hold=async url=>{if(url.includes('resource=detail')){entered();await new Promise(resolve=>release=resolve);}};const opening=h.q('open').emit('click');await started;h.state.caps=[];h.event('municontrol:capabilities-ready');release();await opening;await settle();assert.equal(h.q('content').hidden,true);assert.equal(h.q('detail').textContent,'');assert.equal(h.q('agreementCode').options.length,1);assert.equal(h.q('categoryCode').options.length,1);assert.equal(h.q('send').hidden,true);assert.equal(h.requests.filter(r=>r.method==='POST').length,0);
});

test('panel markup has full comparison and mobile stacking without private persistence',()=>{
 const js=fs.readFileSync(new URL('../assets/own-period-classification-panel.js',import.meta.url),'utf8'),css=fs.readFileSync(new URL('../assets/own-period-classification-panel.css',import.meta.url),'utf8');assert.doesNotMatch(js,/localStorage|sessionStorage|indexedDB/);assert.match(js,/data-classification-before/);assert.match(js,/data-classification-after/);assert.match(js,/aria-live="polite"/);assert.match(css,/@media\(max-width:620px\)/);assert.match(css,/min-height:46px/);assert.match(css,/grid-template-columns:minmax\(0,1fr\)/);
});

import { periodClassificationPending } from '../assets/own-period-classification-model.js';
test('pending classification list for «Aprobar todo» is exact and locating only', () => {
 const row = {id:'11111111-1111-4111-8111-111111111111',contractId:'22222222-2222-4222-8222-222222222222',period:'2026-11',legajo:'1199',agreementCode:'2',categoryCode:'51',reason:'Pasó al convenio 2',authorLabel:'Preparador',createdAt:'2026-11-30T23:00:00Z',canReview:true};
 const ok = periodClassificationPending({version:'own-period-classification-pending.v1',proposals:[row]});
 assert.equal(ok.proposals[0].agreementCode,'2');
 assert.throws(()=>periodClassificationPending({version:'own-period-classification-pending.v1',proposals:[{...row,extra:1}]}));
 assert.throws(()=>periodClassificationPending({version:'own-period-classification-pending.v1',proposals:[{...row,canReview:'yes'}]}));
 assert.throws(()=>periodClassificationPending({version:'own-period-classification-pending.v1',proposals:[row,row]}));
});

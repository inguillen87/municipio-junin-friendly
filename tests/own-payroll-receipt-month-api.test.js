// API de recibos: lectura `month` (migración 304) y envío en partes de los cuerpos grandes. Todo sintético.
import test from 'node:test';import assert from 'node:assert/strict';import {EventEmitter} from 'node:events';
import {createOwnReceiptHandler,sendOwnReceiptStream,OWN_RECEIPT_STREAM_MIN_BYTES} from '../api/internal-own-payroll-receipts.js';
import {OWN_RECEIPT_READ,OWN_RECEIPT_SELF} from '../assets/own-payroll-receipt-model.js';
import {ownRunHash} from '../lib/internal-own-payroll-run.js';
import {receiptPreview} from './fixtures/own-payroll-receipt-synthetic.js';import {uid} from './fixtures/own-payroll-program-synthetic.js';
import {monthServer} from './fixtures/own-payroll-receipt-month-synthetic.js';
import {ACTION_RUNTIME_IDENTITY_SQL} from '../lib/action-runtime-identity.js';
import {syntheticReceiptBindingEnv,syntheticReceiptIdentity,syntheticReceiptClient} from './fixtures/own-receipt-runtime-binding-synthetic.js';
const p={user:{email:'qa@example.invalid'},tenant:{source:'membership',id:uid(50),membershipId:uid(51),effectiveCapabilities:OWN_RECEIPT_READ}},session={email:p.user.email,id:uid(52),version:1,releaseSha:'d'.repeat(40)};
const plain=()=>({headers:{},statusCode:0,setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;}});
// Respuesta con escritura en partes, como la de Node en producción.
function streaming(){const r=new EventEmitter();Object.assign(r,{headers:{},statusCode:0,chunks:[],ended:false,destroyed:false,jsonCalls:0,setHeader(k,v){this.headers[k]=v;},status(n){this.statusCode=n;return this;},json(v){this.jsonCalls++;this.body=v;return this;},write(chunk){this.chunks.push(Buffer.from(chunk));return true;},end(){this.ended=true;},removeListener:EventEmitter.prototype.removeListener});return r;}
function setup(result,caps=OWN_RECEIPT_READ){const calls=[],handler=createOwnReceiptHandler({env:syntheticReceiptBindingEnv(),requireAccess:async()=>({mode:'managed',principal:{...p,tenant:{...p.tenant,effectiveCapabilities:caps}}}),sessionFor:()=>session,getSql:async()=>syntheticReceiptClient(async(q,v)=>{if(q===ACTION_RUNTIME_IDENTITY_SQL)return[syntheticReceiptIdentity()];calls.push({q,v});if(result instanceof Error)throw result;return[{result:typeof result==='function'?result():result}];})});return{handler,calls};}
const get=query=>({method:'GET',url:'/api/internal-own-payroll-receipts?'+new URLSearchParams(query),query,headers:{}});

test('la lectura del mes llama a own_receipt_month_v1 con la sesión y el período, y valida lo que vuelve',async()=>{
 const server=monthServer({count:4}),month=server.month(),a=setup(month),r=plain();
 await a.handler(get({resource:'month',period:month.period}),r);
 assert.equal(r.statusCode,200);assert.match(a.calls[0].q,/own_receipt_month_v1\(\$1::jsonb,\$2::text\)/);assert.equal(a.calls[0].v[1],month.period);assert.equal(JSON.parse(a.calls[0].v[0]).membershipId,p.tenant.membershipId);
 assert.equal(r.body.data.closes[0].employees.length,4);assert.match(r.headers['Cache-Control'],/no-store/);
 // Otro período, una forma inesperada o parámetros de más no pasan.
 const other=setup({...month,period:'2001-01'}),bad=plain();await other.handler(get({resource:'month',period:month.period}),bad);assert.equal(bad.statusCode,503);assert.equal(bad.body.code,'OWN_RECEIPT_CONTRACT_INVALID');
 const extra=setup(month),refused=plain();await extra.handler(get({resource:'month',period:month.period,id:uid(1)}),refused);assert.equal(refused.statusCode,400);assert.equal(extra.calls.length,0);
 const self=setup(month,OWN_RECEIPT_SELF),denied=plain();await self.handler(get({resource:'month',period:month.period}),denied);assert.equal(denied.statusCode,403);assert.equal(self.calls.length,0);
});

test('si la migración 304 todavía no está instalada, el mes entero lo dice con claridad y no se confunde con otro error',async()=>{
 const missing=Object.assign(Error('function public.own_receipt_month_v1(jsonb, text) does not exist'),{code:'42883'}),a=setup(missing),r=plain();
 await a.handler(get({resource:'month',period:'2026-10'}),r);
 assert.equal(r.statusCode,503);assert.equal(r.body.code,'OWN_RECEIPT_MONTH_UNAVAILABLE');assert.match(r.body.error,/todavía no está habilitada/);
 const busy=setup(Error('OWN_RUN_BUSY')),b=plain();await busy.handler(get({resource:'month',period:'2026-10'}),b);assert.equal(b.statusCode,409);assert.equal(b.body.code,'OWN_RECEIPT_BUSY');
});

test('una previa grande sale en partes, como JSON común y sin Content-Length; una chica sale como siempre',async()=>{
 const small=receiptPreview(2),request={method:'POST',url:'/api/internal-own-payroll-receipts',query:{},headers:{origin:'http://localhost:8080','content-type':'application/json'},body:JSON.stringify({operation:'preview',params:small.snapshot.params})};
 const a=setup(small),r=streaming();await a.handler(request,r);assert.equal(r.statusCode,200);assert.equal(r.jsonCalls,1);assert.equal(r.chunks.length,0);
 // Misma previa con una leyenda de relleno que no cambia su validez pero la lleva por encima del umbral.
 const big=receiptPreview(35);for(const record of big.snapshot.records)for(const concept of record.concepts)concept.label='Etiqueta sintética '+'x'.repeat(200);
 const copies=structuredClone(big);while(Buffer.byteLength(JSON.stringify(copies))<=OWN_RECEIPT_STREAM_MIN_BYTES){const base=copies.snapshot.records.length;for(const record of structuredClone(big.snapshot.records)){const n=copies.snapshot.records.length;record.contractId=uid(100000+n);record.personId=uid(200000+n);record.registrationId=uid(300000+n);record.employeeNumber=String(500000+n);copies.snapshot.records.push(record);}copies.snapshot.recordCount=copies.snapshot.records.length;copies.snapshot.conceptCount=copies.snapshot.records.reduce((s,x)=>s+x.concepts.length,0);copies.snapshot.sources[0].selectedCount=copies.snapshot.recordCount;copies.snapshot.sources[0].employeeCount=copies.snapshot.recordCount;copies.snapshot.sources[0].populationCount=copies.snapshot.recordCount;assert.ok(copies.snapshot.records.length>base);}
 copies.snapshotSha256=ownRunHash(copies.snapshot);
 const b=setup(copies),s=streaming();await b.handler({...request,body:JSON.stringify({operation:'preview',params:copies.snapshot.params})},s);
 assert.equal(s.statusCode,200);assert.equal(s.jsonCalls,0);assert.equal(s.ended,true);assert.ok(s.chunks.length>1);assert.ok(s.chunks.every(c=>c.length<=64*1024));
 assert.equal(s.headers['Content-Type'],'application/json; charset=utf-8');assert.ok(!Object.keys(s.headers).some(k=>k.toLowerCase()==='content-length'));
 const bytes=Buffer.concat(s.chunks);assert.equal(s.headers['X-MuniControl-JSON-Bytes'],String(bytes.length));
 const parsed=JSON.parse(bytes.toString('utf8'));assert.equal(parsed.ok,true);assert.equal(parsed.data.snapshotSha256,copies.snapshotSha256);assert.equal(parsed.data.snapshot.recordCount,copies.snapshot.recordCount);
 // Un servidor sin escritura en partes sigue contestando con el JSON de siempre.
 const c=setup(copies),old=plain();await c.handler({...request,body:JSON.stringify({operation:'preview',params:copies.snapshot.params})},old);assert.equal(old.statusCode,200);assert.equal(old.body.data.snapshotSha256,copies.snapshotSha256);
});

test('si el navegador corta en medio del envío no se intenta otra respuesta ni queda un error sin atrapar',async()=>{
 const r=streaming();let writes=0;r.write=function(chunk){writes++;if(writes===2){this.destroyed=true;}this.chunks.push(Buffer.from(chunk));return true;};r.destroy=()=>{};
 await sendOwnReceiptStream(r,200,Buffer.alloc(300*1024,0x20));assert.equal(r.ended,false);assert.equal(writes,2);assert.equal(r.jsonCalls,0);
 const slow=streaming();let n=0;slow.write=function(chunk){this.chunks.push(Buffer.from(chunk));n++;if(n===1){setImmediate(()=>this.emit('drain'));return false;}return true;};
 await sendOwnReceiptStream(slow,200,Buffer.alloc(200*1024,0x20));assert.equal(slow.ended,true);assert.equal(Buffer.concat(slow.chunks).length,200*1024);
});

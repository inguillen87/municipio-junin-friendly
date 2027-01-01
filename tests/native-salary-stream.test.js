import test from 'node:test';
import assert from 'node:assert/strict';
import {readSalaryBootstrap,salaryStreamFrame,salarySnapshotMemory,SALARY_STREAM_MAX_BYTES,SALARY_STREAM_PAGE_BYTES,SALARY_STREAM_PAGE_BYTES_V2,SALARY_STREAM_PARALLEL} from '../assets/native-salary-stream-model.js';
import {bootstrap,proposal,uid} from './fixtures/native-salary-synthetic.js';
import {fullSalaryCatalogFixture} from './fixtures/native-salary-full-catalog-synthetic.js';
import {salaryStreamFixture} from './fixtures/native-salary-stream-synthetic.js';
import {salaryItems,salarySerialized} from '../assets/native-salary-catalog-model.js';

function complete(count=3){
 const {items,history,classification}=fullSalaryCatalogFixture(),all=salaryItems([...history,...items]);
 return bootstrap({classification:{version:'c'.repeat(64),items:classification},catalog:{version:'b'.repeat(64),revision:1,items:all},proposals:Array.from({length:count},(_,n)=>proposal(all,{id:uid(20+n),baseItems:all}))});
}
test('multi-page history larger than4.5MB is returned only as one fully verified unchanged bootstrap',async()=>{
 const value=complete(),before=salarySerialized(value),{bytes,frames,snapshotSha256}=salaryStreamFixture(value),calls=[];
 assert.ok(bytes.length>4.5*1024*1024);assert.ok(frames.length>1);
 const result=await readSalaryBootstrap(async(index,sha)=>{calls.push({index,sha});return frames[index];},{memory:null});
 assert.deepEqual(result,value);assert.equal(result.catalog.items.length,3279);assert.equal(result.proposals.length,3);
 assert.equal(calls.length,frames.length);assert.equal(calls[0].sha,null);assert.ok(calls.slice(1).every(c=>c.sha===snapshotSha256));
 assert.equal(salarySerialized(value),before);assert.ok(frames.every(f=>Buffer.byteLength(JSON.stringify({ok:true,data:f}))<600000));
});
for(const [label,patch]of [
 ['version',{version:'native-salary-stream.v0'}],['scope',{scopeVersion:'b'.repeat(64)}],['snapshot',{snapshotSha256:'f'.repeat(64)}],
 ['page index',{pageIndex:0}],['page count',{pageCount:1}],['size',{totalBytes:1}],['chunk size',{pageBytes:1}],
 ['extra fields',{employeeName:'must never be accepted'}],['empty chunk',{hex:''}],['invalid hex',{hex:'zz'}],
 ])test('rejects changed '+label+' before exposing a partial master',async()=>{
 const {frames}=salaryStreamFixture(complete());let calls=0;
 await assert.rejects(readSalaryBootstrap(async index=>{calls++;return index===1?{...frames[index],...patch}:frames[index];},{parallel:1,memory:null}),e=>e.code==='CONTRACT_INVALID');
 assert.equal(calls,2);
});
test('a truncated but valid hexadecimal payload still fails the complete SHA256',async()=>{
 const {frames}=salaryStreamFixture(bootstrap());frames[0].hex='00'+frames[0].hex.slice(2);
 await assert.rejects(readSalaryBootstrap(async()=>frames[0],{memory:null}),e=>e.code==='CONTRACT_INVALID');
});
test('a UTF8 character split between byte pages is decoded only after complete verification',async()=>{
 const value=bootstrap(),raw=Buffer.from(JSON.stringify(value)),accent=raw.indexOf(Buffer.from('é'));
 assert.ok(accent>0&&accent<SALARY_STREAM_PAGE_BYTES);
 const padded=Buffer.concat([Buffer.alloc(SALARY_STREAM_PAGE_BYTES-accent-1,32),raw]),{frames}=salaryStreamFixture(padded);
 assert.equal(frames[0].hex.slice(-2),'c3');assert.equal(frames[1].hex.slice(0,2),'a9');
 assert.throws(()=>new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(frames[0].hex,'hex')));
 assert.deepEqual(await readSalaryBootstrap(async index=>frames[index],{memory:null}),value);
});
test('page count and byte budgets are global; no oversized snapshot allocation occurs',()=>{
 const {frames}=salaryStreamFixture(bootstrap());
 for(const patch of [{totalBytes:0},{totalBytes:SALARY_STREAM_MAX_BYTES+1},{totalBytes:1.5},{pageCount:0},{pageBytes:SALARY_STREAM_PAGE_BYTES-1}])assert.throws(()=>salaryStreamFrame({...frames[0],...patch},0));
});
test('revocation or pagehide between pages stops further requests and never returns the partial source',async()=>{
 const {frames}=salaryStreamFixture(complete());let calls=0,active=true;
 await assert.rejects(readSalaryBootstrap(async index=>{calls++;if(index===1)active=false;return frames[index];},{isCurrent:()=>active,parallel:1,memory:null}),e=>e.name==='AbortError');
 assert.equal(calls,2);
});
test('scope changes, incomplete bootstrap and invalid UTF8 are rejected after the verified full hash',async()=>{
 for(const value of [bootstrap({scopeVersion:'b'.repeat(64)}),bootstrap({complete:false}),Buffer.from([0xff])]){
  const {frames}=salaryStreamFixture(value);frames.forEach(f=>f.scopeVersion='a'.repeat(64));
  await assert.rejects(readSalaryBootstrap(async index=>frames[index],{memory:null}));
 }
});
test('network failure preserves the original source without an automatic write or replacement attempt',async()=>{
 const value=complete(),before=salarySerialized(value),{frames}=salaryStreamFixture(value);let calls=0;
 await assert.rejects(readSalaryBootstrap(async index=>{calls++;if(index===1)throw Object.assign(Error('synthetic503'),{status:503});return frames[index];},{parallel:1,memory:null}),/synthetic503/);
 assert.equal(calls,2);assert.equal(salarySerialized(value),before);
});

// 312: páginas grandes en base64, pedidas en paralelo, y la última consulta verificada en memoria.
test('las páginas de 2 MiB en base64 reconstruyen el mismo documento y la misma huella que las de 256 KiB en hexadecimal',async()=>{
 const value=complete(),v1=salaryStreamFixture(value),v2=salaryStreamFixture(value,{format:'v2'});
 assert.equal(v1.snapshotSha256,v2.snapshotSha256);assert.ok(v2.frames.length>1&&v2.frames.length<v1.frames.length/4);
 assert.ok(v2.frames.every(f=>Buffer.byteLength(JSON.stringify({ok:true,data:f}))<3*1024*1024),'cada respuesta debajo de 4 MiB');
 assert.deepEqual(await readSalaryBootstrap(async index=>v2.frames[index],{memory:null}),value);
 // Un byte cambiado en base64 válido no pasa la huella; un largo o relleno incorrecto se rechaza antes.
 const forged=v2.frames.map(f=>({...f}));forged[1].base64=(forged[1].base64[0]==='A'?'B':'A')+forged[1].base64.slice(1);
 await assert.rejects(readSalaryBootstrap(async index=>forged[index],{memory:null}),e=>e.code==='CONTRACT_INVALID');
 for(const patch of [{base64:'AAAA'},{base64:v2.frames[1].base64+'='},{pageBytes:SALARY_STREAM_PAGE_BYTES},{hex:'00'}])
  assert.throws(()=>salaryStreamFrame({...v2.frames[1],...patch},1,v2.frames[0]),e=>e.code==='CONTRACT_INVALID');
 // Mezclar formatos dentro de una misma consulta no se acepta.
 await assert.rejects(readSalaryBootstrap(async index=>index===0?v2.frames[0]:v1.frames[index],{memory:null}),e=>e.code==='CONTRACT_INVALID');
});
test('con la lectura de la 312 (v2) el resto de las páginas se pide en paralelo con límite, cualquiera sea el orden de llegada',async()=>{
 const value=complete(5),{frames}=salaryStreamFixture(value,{format:'v2'});let inFlight=0,peak=0;
 assert.ok(frames.length>SALARY_STREAM_PARALLEL+1,'frames '+frames.length);
 const result=await readSalaryBootstrap(async index=>{inFlight++;peak=Math.max(peak,inFlight);await new Promise(r=>setTimeout(r,(frames.length-index)%5));inFlight--;return frames[index];},{memory:null});
 assert.deepEqual(result,value);assert.equal(peak,SALARY_STREAM_PARALLEL);
});
test('sin la 312 (lectura v1, bloqueo exclusivo) las páginas van de a una: en paralelo chocarían con …_BUSY',async()=>{
 const value=complete(),{frames}=salaryStreamFixture(value);let inFlight=0,peak=0;
 const result=await readSalaryBootstrap(async index=>{inFlight++;peak=Math.max(peak,inFlight);await new Promise(r=>setTimeout(r,(frames.length-index)%5));inFlight--;return frames[index];},{memory:null});
 assert.deepEqual(result,value);assert.equal(peak,1);
});
test('ante un error en paralelo no se piden más páginas que las que ya estaban en camino',async()=>{
 const {frames}=salaryStreamFixture(complete());let calls=0;
 await assert.rejects(readSalaryBootstrap(async index=>{calls++;await new Promise(r=>setTimeout(r,1));if(index===1)throw Object.assign(Error('synthetic503'),{status:503});return frames[index];},{memory:null}),/synthetic503/);
 assert.ok(calls<=1+SALARY_STREAM_PARALLEL*2&&calls<frames.length,'calls '+calls);
 let active=true;calls=0;
 await assert.rejects(readSalaryBootstrap(async index=>{calls++;if(index===1)active=false;return frames[index];},{isCurrent:()=>active,memory:null}),e=>e.name==='AbortError');
 assert.ok(calls<=1+SALARY_STREAM_PARALLEL,'calls '+calls);
});
test('si la primera página informa la misma huella, no se vuelven a pedir las demás; si cambió, se lee todo de nuevo',async()=>{
 const memory=salarySnapshotMemory(),value=complete(),{frames}=salaryStreamFixture(value);let calls=0;
 assert.deepEqual(await readSalaryBootstrap(async index=>{calls++;return frames[index];},{memory}),value);assert.equal(calls,frames.length);
 calls=0;const again=await readSalaryBootstrap(async index=>{calls++;return frames[index];},{memory});
 assert.deepEqual(again,value);assert.equal(calls,1,'sólo la primera página');
 const changed=bootstrap(),other=salaryStreamFixture(changed);calls=0;
 assert.deepEqual(await readSalaryBootstrap(async index=>{calls++;return other.frames[index];},{memory}),changed);assert.equal(calls,other.frames.length);
 // Otra cuenta o ámbito con la misma huella no puede pasar: el ámbito forma parte del documento y se compara.
 calls=0;await assert.rejects(readSalaryBootstrap(async()=>({...other.frames[0],scopeVersion:'e'.repeat(64)}),{memory}));
 // Una primera página rechazada (permiso retirado) no devuelve la copia en memoria.
 await assert.rejects(readSalaryBootstrap(async()=>{throw Object.assign(Error('forbidden'),{status:403});},{memory}),/forbidden/);
});

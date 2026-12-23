// Mes entero de recibos por partes: estado, plan, orquestación, revisión y decisiones, con un servidor sintético en memoria.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ownReceiptMonth,ownReceiptMonthBase,ownReceiptMonthStatus,ownReceiptMonthPlan,ownReceiptMonthPartSize,ownReceiptPeriodGroups,prepareOwnReceiptMonth,reviewOwnReceiptMonth,decideOwnReceiptMonth,ownReceiptPatient,ownReceiptBusyText,OWN_RECEIPT_MONTH_FIRST_PART,OWN_RECEIPT_MONTH_TARGET_BYTES,OWN_RECEIPT_MONTH_STEP_TARGET_MS,OWN_RECEIPT_MONTH_MAX_PART} from '../assets/own-payroll-receipt-month.js';
import {OWN_RECEIPT_MAX_BYTES} from '../assets/own-payroll-receipt-model.js';
import {salarySerialized} from '../assets/native-salary-catalog-model.js';
import {monthServer} from './fixtures/own-payroll-receipt-month-synthetic.js';
import {uid,hash} from './fixtures/own-payroll-program-synthetic.js';

const REASON='Emisión sintética del mes entero';
const recordKeys=server=>[...server.emissions.values()].filter(e=>e.review?.decision!=='withdrawn').flatMap(e=>e.snapshot.records.map(r=>r.sourceGroupId+':'+r.contractId));

test('la lectura del mes exige padrón completo, emisiones coherentes y el período pedido',()=>{
 const server=monthServer({count:5}),month=server.month();
 assert.equal(ownReceiptMonth(month,month.period),month);
 assert.throws(()=>ownReceiptMonth(month,'2001-01'),/mes entero/);
 for(const broken of [m=>m.closes[0].employees.pop(),m=>m.closes[0].employees.push(structuredClone(m.closes[0].employees[0])),m=>{m.closes[0].employees[0].extra=1;},m=>{m.version='own-receipt-month.v2';},m=>{delete m.scopeVersion;},m=>m.closes.push(structuredClone(m.closes[0]))]){const copy=structuredClone(month);broken(copy);assert.throws(()=>ownReceiptMonth(copy));}
});

test('el estado dice qué falta, qué cubre cada emisión, y separa repetidos, otras emisiones y emisiones sin vigencia',async()=>{
 const server=monthServer({count:10}),base=server.base();
 let status=ownReceiptMonthStatus(server.month(),base);
 assert.equal(status.expectedCount,10);assert.equal(status.missing.length,10);assert.equal(status.complete,false);assert.equal(status.parts.length,0);
 // Una emisión con otros datos de emisión (otra leyenda) cubre sus recibos pero no es «parte» de este mes.
 const contracts=server.full.records.slice(0,4).map(r=>r.contractId),other=server.rawPreview({...base,filters:server.full.params.filters,legend:'Otra leyenda sintética',contracts});
 server.command({command:'prepare',scopeVersion:other.scopeVersion,sourceVersion:other.snapshot.sourceVersion,params:other.snapshot.params,batchId:null,batchSha256:null,reason:REASON,reviewConfirmed:false},server.key());
 status=ownReceiptMonthStatus(server.month(),base);
 assert.equal(status.others.length,1);assert.equal(status.parts.length,0);assert.equal(status.missing.length,6);assert.equal(status.coveredCount,4);
 // La misma persona en dos emisiones vigentes es un repetido: se informa, nunca se resuelve solo.
 const repeated=server.rawPreview({...base,filters:server.full.params.filters,contracts:contracts.slice(0,2)});
 server.command({command:'prepare',scopeVersion:repeated.scopeVersion,sourceVersion:repeated.snapshot.sourceVersion,params:repeated.snapshot.params,batchId:null,batchSha256:null,reason:REASON,reviewConfirmed:false},server.key());
 status=ownReceiptMonthStatus(server.month(),base);
 assert.equal(status.duplicates.length,2);assert.equal(status.complete,false);
 await assert.rejects(prepareOwnReceiptMonth({io:server,base,reason:REASON}),/más de una emisión vigente/);
 // Si cambia un cierre (otra versión de fuentes), las emisiones anteriores dejan de cubrir: todo vuelve a faltar.
 server.state.sourceVersion=hash('c');status=ownReceiptMonthStatus(server.month(),base);
 assert.equal(status.stale.length,2);assert.equal(status.missing.length,10);assert.equal(status.duplicates.length,0);
});

test('el plan parte por contratos, respeta el máximo de 200 y deja fuera (avisando) al legajo con un tipo ya emitido',()=>{
 const server=monthServer({count:35}),status=ownReceiptMonthStatus(server.month(),server.base());
 const plan=ownReceiptMonthPlan(status,10);assert.deepEqual(plan.parts.map(p=>p.records.length),[10,10,10,5]);assert.equal(plan.blocked.length,0);
 assert.equal(new Set(plan.parts.flatMap(p=>p.contracts)).size,35);for(const part of plan.parts){assert.deepEqual(part.params.contracts,[...part.contracts].sort());assert.equal(salarySerialized(part.params.filters),salarySerialized(status.base.filters));}
 assert.throws(()=>ownReceiptMonthPlan(status,0));assert.throws(()=>ownReceiptMonthPlan(status,OWN_RECEIPT_MONTH_MAX_PART+1));
 // Dos cierres de distinto tipo con la misma persona: si uno ya está emitido, elegir el contrato repetiría ese recibo.
 const month=server.month(),second={...structuredClone(month.closes[0]),id:uid(4242),type:'sac'};month.closes.push(second);
 const first=month.closes[0].employees[0].contractId;
 month.emissions.push({id:uid(4300),preparedAt:'2026-10-05T15:00:00Z',preparedBy:'Persona sintética',state:'prepared',sourceCurrent:true,snapshotSha256:hash('e'),sourceVersion:hash('b'),params:{...server.base(),types:['monthly'],filters:server.full.params.filters,contracts:[first]},recordCount:1,conceptCount:3,records:[{sourceGroupId:month.closes[0].id,contractId:first}],review:null,permissions:{canApprove:false,canWithdraw:true,canDownload:true}});
 const both=ownReceiptMonthStatus(month,{...server.base(),types:['monthly','sac']}),mixed=ownReceiptMonthPlan(both,200);
 assert.equal(both.expectedCount,70);assert.equal(both.missing.length,69);assert.equal(mixed.blocked.length,1);assert.equal(mixed.blocked[0].contractId,first);
 assert.equal(mixed.parts.reduce((n,p)=>n+p.records.length,0),68);assert.ok(mixed.parts.every(p=>!p.contracts.includes(first)&&p.records.length<=200));
});

test('el tamaño de la parte siguiente sale del peso medido y nunca pasa de 200 ni baja de 1',()=>{
 assert.equal(ownReceiptMonthPartSize(0,0),OWN_RECEIPT_MONTH_FIRST_PART);
 assert.equal(ownReceiptMonthPartSize(40*130000,40),Math.floor(OWN_RECEIPT_MONTH_TARGET_BYTES/130000));
 assert.equal(ownReceiptMonthPartSize(40*250000,40),80);
 assert.equal(ownReceiptMonthPartSize(40*1000,40),200);assert.equal(ownReceiptMonthPartSize(OWN_RECEIPT_MAX_BYTES,1),1);
 // Con el promedio medido, una parte planificada queda al 60 % del tope: lejos de 32 MiB.
 for(const perRecord of [130000,210000,250000,700000])assert.ok(ownReceiptMonthPartSize(perRecord*40,40)*perRecord<=OWN_RECEIPT_MONTH_TARGET_BYTES);
});

test('si un paso tardó más de 5 minutos, la parte siguiente se achica en proporción; si va rápido manda el peso',()=>{
 assert.equal(OWN_RECEIPT_MONTH_STEP_TARGET_MS,300000);
 const byBytes=ownReceiptMonthPartSize(40*130000,40);
 assert.equal(ownReceiptMonthPartSize(40*130000,40,0),byBytes);assert.equal(ownReceiptMonthPartSize(40*130000,40,300000),40);assert.equal(ownReceiptMonthPartSize(40*130000,40,1000),byBytes);
 assert.equal(ownReceiptMonthPartSize(40*130000,40,600000),20);
 assert.equal(ownReceiptMonthPartSize(40*250000,40,310000),38);
 assert.equal(ownReceiptMonthPartSize(171*130000,171,778000),65);
 assert.equal(ownReceiptMonthPartSize(40*130000,40,1e9),1);assert.equal(ownReceiptMonthPartSize(40*130000,40,Number.NaN),byBytes);
});

test('con el servidor lento las partes siguientes se achican y el mes igual se completa sin repetir recibos',async()=>{
 const server=monthServer({count:100});let clock=0;const sizes=[];
 const io=Object.create(server);io.now=()=>clock;
 io.preview=async params=>{const value=await server.preview(params);sizes.push(value.value.snapshot.recordCount);clock+=value.value.snapshot.recordCount*15000;return value;};
 const done=await prepareOwnReceiptMonth({io,base:server.base(),reason:REASON});
 assert.equal(done.status.complete,true);assert.equal(new Set(recordKeys(server)).size,100);assert.equal(recordKeys(server).length,100);
 // 40 recibos en 600 s -> 20; 20 en 300 s -> sigue en 20 (apunta a 5 minutos por paso, sin oscilar).
 assert.equal(sizes[0],OWN_RECEIPT_MONTH_FIRST_PART);assert.ok(sizes.slice(1).every(n=>n===20),sizes.join(','));assert.equal(sizes.length,4);
});

test('conserva el mes entero por partes: todos los recibos, una sola vez, con la huella revisada y avisos «Parte N de M»',async()=>{
 const server=monthServer({count:35,bytesPerRecord:1500000}),steps=[];
 const done=await prepareOwnReceiptMonth({io:server,base:server.base(),reason:REASON,onProgress:p=>steps.push(p)});
 assert.equal(done.status.complete,true);assert.equal(done.status.missing.length,0);assert.equal(done.rows.length,35);
 const keys=recordKeys(server);assert.equal(keys.length,35);assert.equal(new Set(keys).size,35);
 // El contenido de cada recibo es el mismo que en el conjunto único: partir no cambia ni un byte de un recibo.
 const whole=new Map(server.full.records.map(r=>[r.contractId,salarySerialized(r)]));
 for(const emission of server.emissions.values())for(const record of emission.snapshot.records)assert.equal(salarySerialized(record),whole.get(record.contractId));
 for(const part of done.prepared){const stored=server.emissions.get(part.id);assert.equal(stored.snapshotSha256,part.snapshotSha256);assert.equal(stored.snapshot.recordCount,part.recordCount);}
 // 1,5 MB por recibo: la primera parte lleva 40 (no hay tantos: 35)… con 35 entra en una; forzamos el tope para ver varias.
 assert.ok(steps.some(p=>p.step==='preview'&&p.number===1));assert.equal(steps.at(-1).step,'done');
 for(const p of steps.filter(p=>p.step==='preview'))assert.ok(p.number<=p.total&&p.expectedCount===35);
});

test('si una parte no entra en el tope se achica sola y se vuelve a planificar, sin recortar ni saltear',async()=>{
 const server=monthServer({count:35,limitRecords:9}),steps=[];
 const done=await prepareOwnReceiptMonth({io:server,base:server.base(),reason:REASON,onProgress:p=>steps.push(p)});
 assert.equal(done.status.complete,true);assert.ok(steps.some(p=>p.step==='smaller'));
 assert.ok([...server.emissions.values()].every(e=>e.snapshot.recordCount<=9));assert.equal(new Set(recordKeys(server)).size,35);
 // Un solo recibo que no entra no tiene arreglo: se dice, no se recorta.
 const tiny=monthServer({count:3,limitRecords:0});
 await assert.rejects(prepareOwnReceiptMonth({io:tiny,base:tiny.base(),reason:REASON}),/Un solo recibo supera la capacidad/);assert.equal(tiny.emissions.size,0);
});

test('un mes a medio emitir se retoma desde lo conservado: no repite ni saltea recibos',async()=>{
 const server=monthServer({count:35,limitRecords:8});let keptParts=0;
 // La pestaña se oculta después de conservar la segunda parte.
 await assert.rejects(prepareOwnReceiptMonth({io:server,base:server.base(),reason:REASON,valid:()=>keptParts<2,onProgress:p=>{if(p.step==='kept')keptParts++;}}),{name:'AbortError'});
 const kept=recordKeys(server).length;assert.ok(kept>0&&kept<35);
 const status=ownReceiptMonthStatus(server.month(),server.base());assert.equal(status.coveredCount,kept);assert.equal(status.missing.length,35-kept);
 const done=await prepareOwnReceiptMonth({io:server,base:server.base(),reason:REASON});
 assert.equal(done.status.complete,true);assert.equal(done.rows.length,35-kept);assert.equal(new Set(recordKeys(server)).size,35);assert.equal(recordKeys(server).length,35);
 // Volver a pedirlo con el mes completo no conserva nada.
 const again=await prepareOwnReceiptMonth({io:server,base:server.base(),reason:REASON});assert.equal(again.prepared.length,0);assert.equal(recordKeys(server).length,35);
});

test('un corte de red después de conservar se resuelve con la misma clave; nunca queda una parte dos veces',async()=>{
 const server=monthServer({count:20,limitRecords:8});server.state.dropAfterCommit=2;
 const done=await prepareOwnReceiptMonth({io:server,base:server.base(),reason:REASON});
 assert.equal(done.status.complete,true);assert.equal(recordKeys(server).length,20);assert.equal(new Set(recordKeys(server)).size,20);assert.ok(server.state.calls.includes('attempt'));
 // Si el intento no quedó registrado, se detiene y lo dice: lo conservado sigue en el servidor.
 const lost=monthServer({count:10});const io={...lost,command:async()=>{throw Error('Corte sintético antes de llegar');}};
 await assert.rejects(prepareOwnReceiptMonth({io,base:lost.base(),reason:REASON}),/No quedó registrada/);assert.equal(lost.emissions.size,0);
});

test('si otra pestaña ya conservó la misma parte (duplicado), se relee el mes y se sigue',async()=>{
 const server=monthServer({count:12,limitRecords:6});let raced=false;
 const io={...server,command:async(body,key)=>{if(!raced){raced=true;server.command(body,server.key());}return server.command(body,key);}};
 const done=await prepareOwnReceiptMonth({io,base:server.base(),reason:REASON});
 assert.equal(done.status.complete,true);assert.equal(recordKeys(server).length,12);assert.equal(new Set(recordKeys(server)).size,12);
});

test('si cambia un cierre mientras se emite, el servidor rechaza y la emisión se detiene con ese motivo',async()=>{
 const server=monthServer({count:12,limitRecords:6});let n=0;
 const io={...server,command:async(body,key)=>{if(++n===2)server.state.sourceVersion=hash('c');return server.command(body,key);}};
 await assert.rejects(prepareOwnReceiptMonth({io,base:server.base(),reason:REASON}),e=>e.code==='OWN_RECEIPT_STATE_CHANGED');
 assert.equal(server.emissions.size,1);
});

test('una previa que no trae exactamente los recibos planificados no se conserva',async()=>{
 const server=monthServer({count:6});
 const io={...server,preview:async params=>{const preview=await server.preview({...params,contracts:params.contracts.slice(1)});preview.value.snapshot.params=params;return preview;}};
 await assert.rejects(prepareOwnReceiptMonth({io,base:server.base(),reason:REASON}),/Cambió el padrón|no corresponde/);assert.equal(server.emissions.size,0);
});

test('revisar el mes lee y verifica cada parte; aprobar exige haberlas revisado y otra persona; retirar las devuelve a faltantes',async()=>{
 const server=monthServer({count:20,limitRecords:8}),base=server.base();
 await prepareOwnReceiptMonth({io:server,base,reason:REASON});const total=server.emissions.size;assert.ok(total>=3);
 // Sin revisar no se aprueba.
 await assert.rejects(decideOwnReceiptMonth({io:server,base,kind:'approve',reason:REASON,reviewed:[]}),/no revisaste/);
 const seen=[],review=await reviewOwnReceiptMonth({io:server,base,each:async(batch,number,all)=>{seen.push([batch.id,number,all]);}});
 assert.equal(review.reviewed.length,total);assert.equal(review.rows.length,20);assert.equal(seen.length,total);assert.deepEqual(seen.map(s=>s[1]),seen.map((_s,i)=>i+1));
 // Quien preparó no puede aprobar (regla de dos personas): no se envía ninguna decisión.
 const before=server.state.calls.filter(c=>c==='command').length;
 await assert.rejects(decideOwnReceiptMonth({io:server,base,kind:'approve',reason:REASON,reviewed:review.reviewed}),/otra persona revisora/);
 assert.equal(server.state.calls.filter(c=>c==='command').length,before);
 server.state.actor='revisora';
 const second=await reviewOwnReceiptMonth({io:server,base});
 const approved=await decideOwnReceiptMonth({io:server,base,kind:'approve',reason:REASON,reviewed:second.reviewed});
 assert.equal(approved.decided.length,total);assert.equal(approved.status.approved,true);assert.ok([...server.emissions.values()].every(e=>e.review.decision==='approved'));
 await assert.rejects(decideOwnReceiptMonth({io:server,base,kind:'approve',reason:REASON,reviewed:second.reviewed}),/No hay partes pendientes/);
 // Una huella revisada que ya no es la conservada no se decide.
 await assert.rejects(decideOwnReceiptMonth({io:server,base,kind:'withdraw',reason:REASON,reviewed:second.reviewed.map(r=>({...r,snapshotSha256:hash('f')}))}),/no revisaste|cambió/);
 const withdrawn=await decideOwnReceiptMonth({io:server,base,kind:'withdraw',reason:REASON,reviewed:second.reviewed});
 assert.equal(withdrawn.decided.length,total);assert.equal(withdrawn.status.missing.length,20);assert.equal(withdrawn.status.parts.length,0);
});

test('una emisión que cambia entre la lectura del mes y su revisión detiene la revisión',async()=>{
 const server=monthServer({count:6}),base=server.base();await prepareOwnReceiptMonth({io:server,base,reason:REASON});
 const io={...server,batch:async id=>{const value=await server.batch(id);return {...value,snapshotSha256:hash('f')};}};
 await assert.rejects(reviewOwnReceiptMonth({io,base}),/cambió mientras se revisaba/);
});

test('ante «otra operación en curso» se espera y se repite el mismo pedido; otros errores no se reintentan',async()=>{
 const waits=[],notes=[];let now=0,calls=0;
 const busy=()=>Object.assign(Error('Otra operación está en curso.'),{status:409,code:'OWN_RECEIPT_BUSY'});
 const value=await ownReceiptPatient(async()=>{if(++calls<4)throw busy();return 'listo';},{wait:async ms=>{waits.push(ms);now+=ms;},onWait:info=>notes.push(ownReceiptBusyText(info)),now:()=>now});
 assert.equal(value,'listo');assert.equal(calls,4);assert.deepEqual(waits,[15000,15000,15000]);assert.match(notes[0],/todavía está terminando otra operación/);assert.match(notes[2],/intento 3/);
 calls=0;await assert.rejects(ownReceiptPatient(async()=>{calls++;throw Object.assign(Error('x'),{status:409,code:'OWN_RECEIPT_STATE_CHANGED'});},{wait:async()=>{}}),/x/);assert.equal(calls,1);
 // Con paciencia pero con tope: después de 14 minutos se avisa y no queda girando para siempre.
 now=0;calls=0;await assert.rejects(ownReceiptPatient(async()=>{calls++;throw busy();},{wait:async ms=>{now+=ms;},now:()=>now}),e=>e.code==='OWN_RECEIPT_BUSY'&&/siguió ocupado/.test(e.message));assert.equal(calls,57);
 // Si la pantalla se oculta durante la espera, la espera rechaza y no se vuelve a pedir.
 calls=0;await assert.rejects(ownReceiptPatient(async()=>{calls++;throw busy();},{wait:async()=>{throw Object.assign(Error('oculta'),{name:'AbortError'});}}),{name:'AbortError'});assert.equal(calls,1);
 // El servidor sintético ocupado dos veces: el mes se conserva igual, sin duplicar.
 const server=monthServer({count:6});server.state.busy=2;const patient=fn=>ownReceiptPatient(fn,{wait:async()=>{}});
 const io={...server,month:()=>patient(async()=>server.month()),preview:p=>patient(()=>server.preview(p)),command:(b,k)=>patient(async()=>server.command(b,k))};
 const done=await prepareOwnReceiptMonth({io,base:server.base(),reason:REASON});assert.equal(done.status.complete,true);assert.equal(recordKeys(server).length,6);
});

test('el banco agrupa las emisiones vigentes del período por tipos, emisor y fecha de pago',async()=>{
 const server=monthServer({count:12,limitRecords:5}),base=server.base();await prepareOwnReceiptMonth({io:server,base,reason:REASON});
 const groups=ownReceiptPeriodGroups(server.month());assert.equal(groups.length,1);assert.equal(groups[0].emissions.length,3);assert.equal(groups[0].recordCount,12);assert.equal(groups[0].approvedCount,0);assert.ok(groups[0].token.startsWith('mes:'));
 server.state.sourceVersion=hash('c');assert.equal(ownReceiptPeriodGroups(server.month()).length,0,'las emisiones sin vigencia no forman un mes');
 const single=monthServer({count:3});await prepareOwnReceiptMonth({io:single,base:single.base(),reason:REASON});assert.equal(ownReceiptPeriodGroups(single.month()).length,0,'una sola emisión se elige como siempre');
});

test('los datos de emisión del mes no admiten selección de contratos ni filtros',()=>{
 const server=monthServer({count:2}),base=ownReceiptMonthBase(server.base());
 assert.ok(Object.values(base.filters).every(v=>v===''));assert.ok(!Object.hasOwn(base,'contracts'));
 assert.throws(()=>ownReceiptMonthBase({...server.base(),contracts:[server.full.records[0].contractId]}));
});

test('los módulos nuevos se publican y la migración 304 no toca el tope por emisión',()=>{
 const build=fs.readFileSync(new URL('../scripts/build-friendly.mjs',import.meta.url),'utf8');
 for(const file of ['assets/own-payroll-receipt-month.js','assets/own-payroll-receipt-month-panel.js'])assert.ok(build.includes("'"+file+"'"),file);
 const sql=fs.readFileSync(new URL('../scripts/migrations/304-own-receipt-month-parts.sql',import.meta.url),'utf8');
 assert.ok(!/BEGIN;|COMMIT;/.test(sql));assert.match(sql,/M304_ALREADY_INSTALLED/);assert.match(sql,/M304_NEEDLE/);assert.match(sql,/M304_UNEXPECTED_BEFORE/);assert.match(sql,/M304_PARAMS_MISMATCH/);assert.ok(!sql.includes('33546240 THEN RAISE EXCEPTION')||sql.includes("octet_length(result_value::text)>33546240"));
 assert.match(sql,/REVOKE ALL ON FUNCTION public\.own_receipt_month_v1\(jsonb,text\) FROM PUBLIC,municontrol_actions_runtime_app/);assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.own_receipt_month_v1\(jsonb,text\) TO municontrol_actions_runtime_app/);
 assert.equal(OWN_RECEIPT_MAX_BYTES,32*1024*1024);assert.equal(OWN_RECEIPT_MONTH_FIRST_PART,40);
});

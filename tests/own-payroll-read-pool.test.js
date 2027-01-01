// Lecturas grandes de liquidación propia: concurrencia acotada en orden y modo completo de entrada (sin trabajo doble
// del servidor), con la misma verificación de siempre y vuelta al camino común si el modo completo no está habilitado.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {ownReadInOrder,ownWaitText} from '../assets/own-payroll-read-pool.js';
import {fetchOwnLiquidationDetail,ownLiquidationDetailUrl} from '../assets/own-payroll-liquidation-read.js';
import {fetchOwnClose,ownCloseUrl} from '../assets/own-payroll-close-read.js';
import {OWN_RUN_FULL_JSON} from '../assets/own-payroll-response.js';

const bytesOf=v=>new TextEncoder().encode(JSON.stringify(v));
const common=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:{'content-type':'application/json; charset=utf-8'}});
const complete=payload=>{const bytes=bytesOf(payload);return new Response(bytes,{status:200,headers:{'content-type':OWN_RUN_FULL_JSON,'x-municontrol-json-bytes':String(bytes.length)}});};
function server(...responses){const calls=[];return {calls,fetch:async(url,init)=>{calls.push({url,accept:init.headers.Accept});const next=responses.shift();if(!next)throw Error('sin respuesta');return next;}};}
const ID='90000000-0000-4000-8000-000000000071';

test('ownReadInOrder: nunca más de tres a la vez, resultados en el orden pedido y progreso por cada lectura',async()=>{
 let running=0,peak=0;const seen=[];
 const result=await ownReadInOrder([50,10,30,5,20,1,15],async(ms,i)=>{running++;peak=Math.max(peak,running);await new Promise(r=>setTimeout(r,ms));running--;return i*10;},{limit:3,onDone:(done,all)=>seen.push([done,all])});
 assert.deepEqual(result,[0,10,20,30,40,50,60]);assert.equal(peak,3);
 assert.deepEqual(seen.map(([d])=>d),[1,2,3,4,5,6,7]);assert.ok(seen.every(([,all])=>all===7));
 assert.deepEqual(await ownReadInOrder([],async()=>1),[]);
});

test('ownReadInOrder: la primera falla rechaza y no se inicia ninguna lectura más',async()=>{
 const started=[];
 await assert.rejects(ownReadInOrder([1,2,3,4,5,6],async x=>{started.push(x);if(x===2)throw Error('falló el cierre 2');await new Promise(r=>setTimeout(r,20));return x;},{limit:3}),/falló el cierre 2/);
 await new Promise(r=>setTimeout(r,50));
 assert.deepEqual(started,[1,2,3],'tras la falla no se pidió nada más');
 assert.throws(()=>ownReadInOrder([1],async()=>1,{limit:0}),/Concurrencia/);
 assert.equal(ownWaitText(600000),'10 minutos');assert.equal(ownWaitText(90000),'90 segundos');
});

test('detalle de liquidación con preferFull: una sola consulta en modo completo, verificada',async()=>{
 const payload={ok:true,data:{id:ID,relleno:'x'.repeat(1000)}},s=server(complete(payload));
 const read=await fetchOwnLiquidationDetail(ID,{fetch:s.fetch,preferFull:true,remaining:1e6});
 assert.deepEqual(read,{status:200,ok:true,payload,bytes:bytesOf(payload).length,full:true});
 assert.deepEqual(s.calls.map(c=>[c.url,c.accept]),[[ownLiquidationDetailUrl(ID),OWN_RUN_FULL_JSON]]);
 // Sin los bytes anunciados no se acepta, igual que en el camino de siempre.
 const bad=server(new Response(bytesOf(payload),{status:200,headers:{'content-type':OWN_RUN_FULL_JSON}}));
 await assert.rejects(fetchOwnLiquidationDetail(ID,{fetch:bad.fetch,preferFull:true}),/No se pudo verificar/);
});

test('preferFull vuelve al camino común si el modo completo no está habilitado, y no oculta otros errores',async()=>{
 const payload={ok:true,data:{id:ID}},off=common(503,{ok:false,code:'OWN_LIQ_UNAVAILABLE',error:'La lectura completa del histórico no está habilitada en esta versión.'});
 const s=server(off,common(200,payload));
 const read=await fetchOwnLiquidationDetail(ID,{fetch:s.fetch,preferFull:true});
 assert.equal(read.ok,true);assert.equal(read.full,false);assert.deepEqual(read.payload,payload);
 assert.deepEqual(s.calls.map(c=>c.accept),[OWN_RUN_FULL_JSON,'application/json']);
 const denied=server(common(403,{ok:false,code:'OWN_LIQ_FORBIDDEN',error:'Sin permiso.'}));
 const r2=await fetchOwnLiquidationDetail(ID,{fetch:denied.fetch,preferFull:true});
 assert.equal(r2.ok,false);assert.equal(r2.status,403);assert.equal(denied.calls.length,1);
});

test('grupo cerrado con preferFull: modo completo de entrada, se anota en known y vuelve al común si no está habilitado',async()=>{
 const params={resource:'group',id:ID},payload={ok:true,data:{groupId:ID}},known=new Set(),s=server(complete(payload));
 const read=await fetchOwnClose(params,{fetch:s.fetch,preferFull:true,known});
 assert.equal(read.ok,true);assert.equal(read.full,true);assert.deepEqual(read.payload,payload);assert.ok(known.has(ownCloseUrl(params)));
 assert.deepEqual(s.calls.map(c=>c.accept),[OWN_RUN_FULL_JSON]);
 const off=server(common(503,{ok:false,code:'OWN_CLOSE_UNAVAILABLE',error:'no habilitada'}),common(200,payload));
 const r2=await fetchOwnClose(params,{fetch:off.fetch,preferFull:true});
 assert.equal(r2.ok,true);assert.equal(r2.full,false);assert.deepEqual(off.calls.map(c=>c.accept),[OWN_RUN_FULL_JSON,'application/json']);
});

test('Cierres pide los grupos en modo completo; Informes no (su verificador cuenta una lectura por captura); Recibos conserva una salida',()=>{
 const read=name=>fs.readFileSync(new URL('../assets/'+name,import.meta.url),'utf8');
 assert.match(read('own-payroll-report-panel.js'),/fetchOwnLiquidationDetail\(id,\{signal:controller\?\.signal,remaining\}\)/);
 assert.match(read('own-payroll-close-panel.js'),/preferFull:params\.resource==='group'/);
 const receipts=read('own-payroll-receipt-panel.js');
 assert.match(receipts,/data-receipt-reload hidden>Volver a cargar esta pantalla</);
 assert.ok(read('../scripts/build-friendly.mjs').includes("'assets/own-payroll-read-pool.js'"),'el módulo se publica');
});

test('preferFull ante un servidor que contesta JSON común: se lee con el tope común, sin segunda consulta',async()=>{
 const payload={ok:true,data:{id:ID}},s=server(common(200,payload));
 const read=await fetchOwnLiquidationDetail(ID,{fetch:s.fetch,preferFull:true});
 assert.deepEqual(read,{status:200,ok:true,payload,bytes:bytesOf(payload).length,full:false});assert.equal(s.calls.length,1);
 const c=server(common(200,payload)),known=new Set();
 const r2=await fetchOwnClose({resource:'group',id:ID},{fetch:c.fetch,preferFull:true,known});
 assert.equal(r2.ok,true);assert.equal(r2.full,false);assert.equal(known.size,0);assert.equal(c.calls.length,1);
});

test('las pantallas leen de a una: el servidor rechaza lecturas pesadas simultáneas (OWN_CLOSE_BUSY)',async()=>{
 const {OWN_READ_CONCURRENCY}=await import('../assets/own-payroll-read-pool.js');assert.equal(OWN_READ_CONCURRENCY,1);
 let running=0,peak=0;await ownReadInOrder([5,1,3],async ms=>{running++;peak=Math.max(peak,running);await new Promise(r=>setTimeout(r,ms));running--;});assert.equal(peak,1);
});

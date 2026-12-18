// Firma del recibo oficial: «no instalada», «sin firma vigente» y falla pasajera son respuestas distintas, y sólo las dos
// primeras dejan bajar el recibo aprobado como copia sin aviso. Datos exclusivamente sintéticos.
import test from 'node:test';import assert from 'node:assert/strict';
import {signatureError,signatureNotInstalled,signatureOperation} from '../lib/internal-own-receipt-signature.js';
import {ownReceiptPresentationFor,OWN_RECEIPT_SIGNATURE_UNVERIFIED_MESSAGE} from '../assets/own-receipt-signature-client.js';
import {ownSignatureProposal,ownSignatureHash} from '../assets/own-receipt-signature-model.js';
import {syntheticSignatureJpeg} from './fixtures/own-receipt-signature-synthetic.js';

const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const principal={user:{email:'qa@example.invalid'},tenant:{source:'membership',id:uid(1),membershipId:uid(2),effectiveCapabilities:['payroll.receipt.self']}};
const session={email:'qa@example.invalid',id:uid(3),version:1,releaseSha:'a'.repeat(40)};
const missing=Object.assign(Error('function public.own_receipt_signature_official_v1(jsonb, text) does not exist'),{code:'42883'});
const none={version:'own-receipt-signature.v1',current:{revision:0,state:'none',signature:null,revokedAt:null,revokedBy:null}};
async function active(){
 const body=await ownSignatureProposal({signerName:'Persona Firmante Sintética',signerRole:'Cargo sintético de prueba',jpeg:syntheticSignatureJpeg(),reason:'Firma exclusivamente sintética para pruebas',baseRevision:0});
 return {version:'own-receipt-signature.v1',current:{revision:1,state:'active',revokedAt:null,revokedBy:null,signature:{proposalId:uid(4),approvalId:uid(5),kind:'scanned_holograph',signerName:body.signerName,signerRole:body.signerRole,imageSha256:body.image.sha256,width:body.image.width,height:body.image.height,authorLabel:'Preparadora sintética',proposedAt:'2026-12-03T10:00:00Z',approvedBy:'Revisora sintética',approvedAt:'2026-12-03T11:00:00Z',requestSha256:await ownSignatureHash(body),image:body.image}}};
}

test('servidor: falta la función de la 309 (42883) es NOT_INSTALLED; otra falla es UNAVAILABLE pasajera',async()=>{
 assert.equal(signatureNotInstalled(missing),true);
 assert.equal(signatureNotInstalled(Error('function public.own_receipt_signature_detail_v1 does not exist')),true,'también por el mensaje');
 assert.equal(signatureNotInstalled(Object.assign(Error('operator does not exist: text = uuid'),{code:'42883'})),false,'un 42883 ajeno a la firma no es «no instalada»');
 const a=signatureError(missing);assert.equal(a.code,'OWN_RECEIPT_SIGNATURE_NOT_INSTALLED');assert.equal(a.status,503);assert.match(a.message,/migración 309/);
 for(const e of [Error('Connection terminated unexpectedly'),Object.assign(Error('canceling statement due to statement timeout'),{code:'57014'}),Object.assign(Error('could not serialize access'),{code:'40001'})]){
  const b=signatureError(e);assert.equal(b.code,'OWN_RECEIPT_SIGNATURE_UNAVAILABLE');assert.equal(b.status,503);assert.match(b.message,/No se confirmó la operación/);}
 const sql=fail=>({query:async()=>{throw fail;}});
 await assert.rejects(signatureOperation(sql(missing),principal,session,'official',{mode:'self'}),e=>e.code==='OWN_RECEIPT_SIGNATURE_NOT_INSTALLED');
 await assert.rejects(signatureOperation(sql(Error('Connection terminated unexpectedly')),principal,session,'official',{mode:'self'}),e=>e.code==='OWN_RECEIPT_SIGNATURE_UNAVAILABLE');
 const ok=await signatureOperation({query:async()=>[{result:none}]},principal,session,'official',{mode:'self'});assert.equal(ok.current.signature,null,'sin firma vigente: respuesta correcta sin firma');
});

function stub(responses){
 const calls=[];globalThis.fetch=async(url,init)=>{calls.push(url);const next=responses.shift();if(next instanceof Error)throw next;const [status,body]=next;return {status,ok:status>=200&&status<300,json:async()=>body};};
 return calls;
}
const real=globalThis.fetch;test.afterEach(()=>{globalThis.fetch=real;});
const unavailable=[503,{ok:false,code:'OWN_RECEIPT_SIGNATURE_UNAVAILABLE',error:'No se confirmó la operación. Consultá el mismo intento antes de iniciar otro.'}];
const notInstalled=[503,{ok:false,code:'OWN_RECEIPT_SIGNATURE_NOT_INSTALLED',error:'La firma del recibo oficial todavía no está instalada en este municipio (migración 309).'}];

test('cliente: no instalada o sin firma vigente → copia sin aviso, con una sola consulta',async()=>{
 for(const r of [notInstalled,[200,{ok:true,data:none}],[404,null],[403,{ok:false,code:'OWN_RECEIPT_SIGNATURE_FORBIDDEN'}]]){
  const calls=stub([r]);assert.equal(await ownReceiptPresentationFor({state:'approved',mode:'self',retryMs:0}),undefined);assert.equal(calls.length,1);assert.match(calls[0],/resource=official&mode=self$/);}
 const calls=stub([]);assert.equal(await ownReceiptPresentationFor({state:'prepared'}),undefined);assert.equal(calls.length,0,'sin aprobar no consulta la firma');
});
test('cliente: falla pasajera se reintenta una vez; si se recupera sale el recibo oficial',async()=>{
 const calls=stub([unavailable,[200,{ok:true,data:await active()}]]);const p=await ownReceiptPresentationFor({state:'approved',retryMs:0});
 assert.equal(calls.length,2);assert.equal(p.subtitle,'Recibo oficial');
 const again=stub([new TypeError('Failed to fetch'),notInstalled]);assert.equal(await ownReceiptPresentationFor({state:'approved',retryMs:0}),undefined);assert.equal(again.length,2,'una caída de red también se reintenta');
});
test('cliente: falla pasajera repetida NO descarga copia y avisa',async()=>{
 for(const second of [unavailable,[502,null],new TypeError('Failed to fetch')]){
  const calls=stub([unavailable,second]);
  await assert.rejects(ownReceiptPresentationFor({state:'approved',retryMs:0}),e=>e.message===OWN_RECEIPT_SIGNATURE_UNVERIFIED_MESSAGE&&e.code==='OWN_RECEIPT_SIGNATURE_UNVERIFIED');
  assert.equal(calls.length,2,'exactamente un reintento');}
 assert.equal(OWN_RECEIPT_SIGNATURE_UNVERIFIED_MESSAGE,'No se pudo verificar la firma del recibo. Probá de nuevo en un momento.');
 stub([[401,{ok:false,code:'OWN_RECEIPT_SIGNATURE_SESSION_INVALID',error:'La sesión venció. Volvé a ingresar.'}]]);await assert.rejects(ownReceiptPresentationFor({state:'approved',retryMs:0}),/La sesión venció/);
});
test('cliente: una interrupción no se reintenta ni se toma como copia',async()=>{
 const controller=new AbortController(),calls=stub([unavailable,unavailable]);const p=ownReceiptPresentationFor({state:'approved',retryMs:60000,signal:controller.signal});
 setTimeout(()=>controller.abort(),10);await assert.rejects(p,e=>e.name==='AbortError');assert.equal(calls.length,1);
});

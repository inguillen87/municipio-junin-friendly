// Navegador aislado con una API de firma simulada en memoria (mismas reglas que la migración 309: propuesta, decisión
// por OTRA persona, revisión vigente, revocación) y una firma exclusivamente sintética. Comprueba la pantalla «Firma
// del recibo oficial» y que la descarga de un recibo aprobado pide la firma vigente y arma el «Recibo oficial».
// Es QA de interfaz: el ensayo de la 309 en PostgreSQL está en docs/OWN_RECEIPT_SIGNATURE.md.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {OWN_RECEIPT_READ} from '../assets/own-payroll-receipt-model.js';
import {ownSignatureCommand,ownSignatureHash} from '../assets/own-receipt-signature-model.js';
import {syntheticSignatureJpeg} from '../tests/fixtures/own-receipt-signature-synthetic.js';
const root=fs.realpathSync(new URL('..',import.meta.url)),origin='http://127.0.0.1:4383',checks=[],errors=[];
const check=(condition,message)=>{assert.ok(condition,message);console.log('ok · '+message);checks.push(message);};
const actors={prep:{email:'preparadora@example.invalid',label:'Preparadora sintética',caps:[...OWN_RECEIPT_READ,'payroll.receipt.prepare']},rev:{email:'revisora@example.invalid',label:'Revisora sintética',caps:[...OWN_RECEIPT_READ,'payroll.receipt.prepare','payroll.receipt.approve']}};
// Estado de la API simulada.
const events=[];let n=0,faults=0,officialReads=0,transient503=0;const id=()=>'00000000-0000-4000-8000-'+String(++n).padStart(12,'0');
const revision=()=>events.filter(e=>['approve','revoke'].includes(e.command)).length;
function current(withImage){const d=[...events].reverse().find(e=>['approve','revoke'].includes(e.command));if(!d||d.command==='revoke')return {revision:revision(),state:'none',signature:null,revokedAt:d?.at??null,revokedBy:d?.actor.label??null};
 const p=events.find(e=>e.id===d.proposalId);return {revision:revision(),state:'active',revokedAt:null,revokedBy:null,signature:{proposalId:p.id,approvalId:d.id,kind:'scanned_holograph',signerName:p.body.signerName,signerRole:p.body.signerRole,imageSha256:p.body.image.sha256,width:p.body.image.width,height:p.body.image.height,authorLabel:p.actor.label,proposedAt:p.at,approvedBy:d.actor.label,approvedAt:d.at,requestSha256:p.sha,...(withImage?{image:p.body.image}:{})}};}
const summary=(p,who)=>{const d=events.find(e=>e.proposalId===p.id&&['approve','reject'].includes(e.command));return {id:p.id,requestSha256:p.sha,kind:'scanned_holograph',signerName:p.body.signerName,signerRole:p.body.signerRole,imageSha256:p.body.image.sha256,width:p.body.image.width,height:p.body.image.height,reason:p.body.reason,baseRevision:p.body.baseRevision,createdAt:p.at,authorLabel:p.actor.label,canReview:!d&&who.caps.includes('payroll.receipt.approve')&&who.email!==p.actor.email,status:d?{approve:'approved',reject:'rejected'}[d.command]:'pending',decision:d?{command:d.command,reason:d.body.reason,actorLabel:d.actor.label,recordedAt:d.at,revision:d.revision}:null};};
async function api(who,method,q,raw){
 if(method==='GET'){const r=q.get('resource');
  if(r==='bootstrap')return {version:'own-receipt-signature.v1',current:current(false),proposals:events.filter(e=>e.command==='propose').map(p=>summary(p,who)).reverse(),permissions:{canPropose:who.caps.includes('payroll.receipt.prepare'),canReview:who.caps.includes('payroll.receipt.approve')},digitalSignature:'not_available'};
  if(r==='detail'){const p=events.find(e=>e.id===q.get('id'));return {version:'own-receipt-signature.v1',proposal:summary(p,who),body:p.body,currentRevision:revision()};}
  if(r==='official')return {version:'own-receipt-signature.v1',current:current(true)};
  throw Object.assign(Error('consulta'),{status:400});}
 const body=ownSignatureCommand(JSON.parse(raw).payload),sha=await ownSignatureHash(body),at=new Date(Date.UTC(2026,11,3,12,0,++n)).toISOString();
 if(body.baseRevision!==revision())throw Object.assign(Error('Cambió la firma vigente.'),{status:409});
 if(body.command==='propose'){const e={id:id(),command:'propose',body,sha,actor:who,at};events.push(e);return {version:'own-receipt-signature.v1',eventId:e.id,proposalId:e.id,requestKey:q.key,requestSha256:sha,command:'propose',status:'pending',revision:revision(),replayed:false};}
 if(!who.caps.includes('payroll.receipt.approve'))throw Object.assign(Error('Tu cuenta no permite esta operación de firma.'),{status:403});
 if(body.command==='revoke'){const e={id:id(),command:'revoke',body,actor:who,at,revision:revision()+1};events.push(e);return {version:'own-receipt-signature.v1',eventId:e.id,proposalId:null,requestKey:q.key,requestSha256:sha,command:'revoke',status:'revoked',revision:e.revision,replayed:false};}
 const p=events.find(e=>e.id===body.proposalId);if(p.actor.email===who.email)throw Object.assign(Error('La aprobación requiere otra persona.'),{status:403});
 const e={id:id(),command:body.command,proposalId:p.id,body,actor:who,at,revision:body.command==='approve'?revision()+1:revision()};events.push(e);
 return {version:'own-receipt-signature.v1',eventId:e.id,proposalId:p.id,requestKey:q.key,requestSha256:sha,command:body.command,status:body.command==='approve'?'approved':'rejected',revision:e.revision,replayed:false};
}
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
const html=`<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><link rel="icon" href="data:,"><title>QA sintética · firma del recibo</title></head><body><main id="fixture"></main><script type="module">import {mountOwnReceiptSignature} from '/assets/own-receipt-signature-panel.js';window.panel=mountOwnReceiptSignature(document.getElementById('fixture'));</script></body></html>`;
async function open(who){
 const context=await browser.newContext({viewport:{width:1100,height:900},locale:'es-AR',serviceWorkers:'block'});
 await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
  if(u.pathname==='/qa.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
  if(u.pathname==='/api/internal-auth')return route.fulfill({json:{ok:true,authenticated:true,sessionVersion:2,user:{id:'sig-'+who.email,email:who.email},access:{context:'tenant',tenant:{id:'10000000-0000-4000-8000-000000009993',roleKey:'QA'},tenantCapabilities:who.caps,platformCapabilities:[],platformRoles:[]},expiresAt:new Date(Date.now()+3600000).toISOString()}});
  // Falla pasajera simulada (503 UNAVAILABLE) en la lectura de la firma vigente: el cliente reintenta una vez y, si sigue, no descarga.
  if(u.pathname==='/api/internal-own-receipt-signature'&&u.searchParams.get('resource')==='official'){officialReads++;if(faults>0){faults--;return route.fulfill({status:503,json:{ok:false,code:'OWN_RECEIPT_SIGNATURE_UNAVAILABLE',error:'No se confirmó la operación. Consultá el mismo intento antes de iniciar otro.'}});}}
  if(u.pathname==='/api/internal-own-receipt-signature'){try{const q=u.searchParams;q.key=req.headers()['idempotency-key'];return route.fulfill({status:req.method()==='POST'?201:200,json:{ok:true,data:await api(who,req.method(),q,req.postData())}});}catch(e){return route.fulfill({status:e.status??500,json:{ok:false,error:e.message}});}}
  if(u.pathname.startsWith('/api/'))return route.fulfill({status:403,json:{ok:false,error:'Fuera del alcance sintético'}});
  const file=path.resolve(root,'.'+u.pathname);if(!file.startsWith(path.join(root,'assets')+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
  return route.fulfill({contentType:{'.js':'text/javascript','.css':'text/css'}[path.extname(file)]??'application/octet-stream',body:fs.readFileSync(file)});});
 const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()!=='error')return;if(/status of 503/.test(m.text()))transient503++;else if(!/40[34]/.test(m.text()))errors.push(m.text());});
 await page.goto(origin+'/qa.html',{waitUntil:'domcontentloaded'});await page.locator('[data-signature] summary').click();await page.waitForFunction(()=>/vigente/.test(document.querySelector('[data-signature-status]')?.textContent??''));return {context,page};
}
const $=(page,k)=>page.locator('[data-signature-'+k+']'),idle=page=>page.waitForFunction(()=>document.querySelector('[data-signature]')?.getAttribute('aria-busy')==='false');
const jpegFile=path.join(fs.mkdtempSync('/tmp/firma-qa-'),'firma-sintetica.jpg');fs.writeFileSync(jpegFile,syntheticSignatureJpeg());
try{
 let {context,page}=await open(actors.prep);
 check(/Sin firma vigente: los recibos salen como copia/.test(await $(page,'current').innerText()),'sin firma vigente, la pantalla dice que los recibos salen como copia');
 check(/Ley 25\.506\): paso futuro, todavía no disponible/.test(await page.locator('[data-signature]').innerText()),'la firma digital con certificado figura como paso futuro');
 const presentation0=await page.evaluate(async()=>{const {ownReceiptPresentationFor}=await import('/assets/own-receipt-signature-client.js');return (await ownReceiptPresentationFor({state:'approved'}))??null;});
 check(presentation0===null,'sin firma vigente, el recibo aprobado se descarga como copia');
 await $(page,'name').fill('Persona Firmante Sintética');await $(page,'role').fill('Cargo sintético de prueba');await $(page,'file').setInputFiles(jpegFile);await $(page,'reason').fill('Firma exclusivamente sintética para el ensayo');
 await $(page,'prepare').click();await idle(page);
 check(await $(page,'image').isVisible()&&await $(page,'image').evaluate(i=>i.complete&&i.naturalWidth>0)&&/Así se imprimirá: Persona Firmante Sintética/.test(await $(page,'review-text').innerText()),'antes de registrar se ve la imagen convertida y cómo se imprimirá');
 await $(page,'confirm').check();await $(page,'send').click();await page.waitForFunction(()=>/propuesta pendiente de revisión/.test(document.querySelector('[data-signature-status]')?.textContent??''));
 check(events.filter(e=>e.command==='propose').length===1&&events[0].body.image.mimeType==='image/jpeg','la propuesta se registra con la imagen en JPEG');
 await $(page,'proposals').selectOption(events[0].id);await $(page,'open').click();await idle(page);
 check(await $(page,'decide').isHidden()&&/otra persona/.test(await $(page,'status').innerText()),'quien propuso no puede aprobar su propia firma');
 await context.close();
 ({context,page}=await open(actors.rev));
 await $(page,'proposals').selectOption(events[0].id);await $(page,'open').click();await idle(page);
 check(await $(page,'image').evaluate((i,w)=>i.complete&&i.naturalWidth===w,events[0].body.image.width),'la revisora ve la imagen propuesta antes de decidir');
 await $(page,'decision').selectOption('approve');await $(page,'decision-reason').fill('Revisada y aprobada por otra persona');await $(page,'review-decision').click();await idle(page);
 await $(page,'confirm').check();await $(page,'send').click();await page.waitForFunction(()=>/firma aprobada y vigente/.test(document.querySelector('[data-signature-status]')?.textContent??''));await idle(page);
 check(/Firma vigente \(revisión 1\): Persona Firmante Sintética · Cargo sintético de prueba/.test(await $(page,'current').innerText()),'aprobada por otra persona, la firma queda vigente');
 const presentation=await page.evaluate(async()=>{const {ownReceiptPresentationFor}=await import('/assets/own-receipt-signature-client.js');const p=await ownReceiptPresentationFor({state:'approved'});return {subtitle:p.subtitle,stamp:p.stampText,w:p.signature.width,seal:p.signature.seal[0],prepared:(await ownReceiptPresentationFor({state:'prepared'}))??null};});
 check(presentation.subtitle==='Recibo oficial'&&/^RECIBO OFICIAL/.test(presentation.stamp)&&presentation.w===240&&/aprobada por Revisora sintética/.test(presentation.seal),'con firma vigente, un recibo aprobado sale como Recibo oficial con firma y sello de control');
 check(presentation.prepared===null,'una emisión sin aprobar sigue siendo copia aunque haya firma');
 {const reads=officialReads;faults=2;const failed=await page.evaluate(async()=>{const {ownReceiptPresentationFor}=await import('/assets/own-receipt-signature-client.js');try{await ownReceiptPresentationFor({state:'approved'});return 'descargó';}catch(e){return e.message;}});
 check(failed==='No se pudo verificar la firma del recibo. Probá de nuevo en un momento.'&&officialReads-reads===2&&faults===0,'con firma vigente, una falla pasajera repetida se reintenta una vez y no baja el recibo como copia');
 faults=1;const recovered=await page.evaluate(async()=>{const {ownReceiptPresentationFor}=await import('/assets/own-receipt-signature-client.js');return (await ownReceiptPresentationFor({state:'approved'}))?.subtitle??null;});
 check(recovered==='Recibo oficial'&&officialReads-reads===4,'una sola falla pasajera se reintenta y sale el Recibo oficial');}
 await $(page,'revoke-reason').fill('Revocación sintética para el ensayo');await $(page,'revoke').click();await idle(page);await $(page,'confirm').check();await $(page,'send').click();await page.waitForFunction(()=>/firma revocada/.test(document.querySelector('[data-signature-status]')?.textContent??''));await idle(page);
 const after=await page.evaluate(async()=>{const {ownReceiptPresentationFor}=await import('/assets/own-receipt-signature-client.js');return (await ownReceiptPresentationFor({state:'approved'}))??null;});
 check(after===null&&/revocada por Revisora sintética/.test(await $(page,'current').innerText()),'revocada la firma, los recibos vuelven a salir como copia');
 await context.close();
 check(transient503===3,'los únicos 503 son las tres fallas pasajeras simuladas: '+transient503);
 check(errors.length===0,'sin errores de página: '+errors.join(' | '));
}finally{await browser.close();}
console.log(checks.length+' comprobaciones en navegador con datos sintéticos.');

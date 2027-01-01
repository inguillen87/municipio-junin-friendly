// Isolated source-panel browser QA of «Mes entero» over explicit fictional HTTP fixtures only.
// No SQL, provider, user profile, real certificate or municipal write. The fixture server keeps the visible rules of the
// service (cap per set, duplicates, two-person rule, idempotency by key) in memory.
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import assert from 'node:assert/strict';
import {launchOwnSyntheticBrowser} from './lib/own-synthetic-browser.mjs';
import {monthServer} from '../tests/fixtures/own-payroll-receipt-month-synthetic.js';
import {uid} from '../tests/fixtures/own-payroll-program-synthetic.js';
import {OWN_RECEIPT_PREPARE,OWN_RECEIPT_APPROVE} from '../assets/own-payroll-receipt-model.js';
import {municipalDocumentIssuerProfile} from '../lib/municipal-document-issuer.js';
const root=path.resolve(import.meta.dirname,'..'),args=process.argv.slice(2);assert.equal(args.length,1);assert.match(args[0],/^--output=verification\/[A-Za-z0-9_.-]+$/);
const output=path.join(root,args[0].slice(9));assert.equal(fs.existsSync(output),false);fs.mkdirSync(output,{recursive:true});
const COUNT=35,LIMIT=9,tenantId=uid(700),requests=[],checks=[],errors=[],egress=[];
// 35 invented payslips and a cap of 9 per set: the month cannot fit in one emission, exactly like a real month and 32 MiB.
const service=monthServer({count:COUNT,limitRecords:LIMIT});
const actors={maker:{id:'receipt-month-maker',actor:'preparadora',caps:[...OWN_RECEIPT_PREPARE]},reviewer:{id:'receipt-month-reviewer',actor:'revisora',caps:[...OWN_RECEIPT_APPROVE]}};
let current=actors.maker,busyPreviews=0,browser,server,failure;
const csp="default-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';connect-src 'self';img-src 'self' data:;font-src 'self';object-src 'none';base-uri 'none'";
const issuer=municipalDocumentIssuerProfile({tenantId},new Map([[tenantId,{id:'qa304-month-receipt-ux',revision:1,issuer:{...service.full.params.issuer},source:{kind:'municipal_official_backup',label:'Antecedente institucional exclusivamente sintético',cutoff:'2026-10-01T15:00:00',validityDeclared:false}}]]));
const html=`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Recibos del mes entero · prueba sintética</title><style>body{margin:12px;font-family:Arial,sans-serif}main{max-width:1200px;margin:auto;min-width:0}</style><main id="qa"></main><script type="module">import{mountOwnPayrollReceipts}from'/assets/own-payroll-receipt-panel.js';mountOwnPayrollReceipts(document.getElementById('qa'));document.dispatchEvent(new CustomEvent('taskchange',{detail:{id:'recibos'}}));</script></html>`;
const check=(value,label)=>{assert.ok(value,label);checks.push(label);};
try{
 server=http.createServer(async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',csp);const url=new URL(req.url,'http://loopback.invalid'),json=(status,value)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));
  try{
   if(url.pathname==='/api/internal-auth')return json(200,{ok:true,authenticated:true,sessionVersion:2,user:{id:current.id,email:current.id+'@example.invalid'},access:{context:'tenant',tenant:{id:tenantId,roleKey:'qa-'+current.id},tenantCapabilities:current.caps},expiresAt:'2099-01-01T00:00:00Z'});
   if(url.pathname==='/api/internal-own-payroll-receipts'){
    let text='';for await(const part of req){text+=part;assert.ok(Buffer.byteLength(text)<=300000);}const body=text?JSON.parse(text):null,resource=url.searchParams.get('resource'),key=req.headers['idempotency-key'];
    requests.push({method:req.method,resource,operation:body?.operation??null,command:body?.payload?.command??null,contracts:body?.params?.contracts?.length??null,key:key??null,actor:current.id});
    service.state.actor=current.actor;
    const answer=work=>{try{return json(200,{ok:true,data:work()});}catch(e){if(!e.code)throw e;return json(e.status,{ok:false,code:e.code,error:e.message});}};
    if(req.method==='GET'&&resource==='issuer')return json(200,{ok:true,data:issuer});
    if(req.method==='GET'&&resource==='list')return json(200,{ok:true,data:{version:'own-receipt-list.v1',period:url.searchParams.get('period'),scopeVersion:service.state.scopeVersion,items:[...service.emissions.values()].map(e=>({id:e.id,preparedAt:e.preparedAt,preparedBy:e.preparedBy,recordCount:e.snapshot.recordCount,types:e.snapshot.params.types}))}});
    if(req.method==='GET'&&resource==='month')return answer(()=>service.month());
    if(req.method==='GET'&&resource==='batch')return answer(()=>service.rawBatch(url.searchParams.get('id')));
    if(req.method==='GET'&&resource==='attempt'){const event=service.attempt(url.searchParams.get('key'));return event?json(200,{ok:true,data:event}):json(404,{ok:false,code:'OWN_RECEIPT_NOT_FOUND',error:'No se encontró la emisión o intento en tu ámbito.'});}
    if(req.method==='POST'&&body?.operation==='preview'){if(busyPreviews>0){busyPreviews--;return json(409,{ok:false,code:'OWN_RECEIPT_BUSY',error:'Otra operación está en curso. Consultá o reintentá el mismo envío.'});}return answer(()=>service.rawPreview(body.params));}
    if(req.method==='POST'&&body?.operation==='command')return answer(()=>service.command(body.payload,key));
    errors.push('Unexpected receipt operation:'+req.method+':'+url.search);return json(405,{ok:false,error:'Operation not enabled in this synthetic verifier.'});
   }
   if(req.method==='GET'&&url.pathname==='/qa.html')return res.writeHead(200,{'Content-Type':'text/html'}).end(html);
   if(req.method!=='GET'||!url.pathname.startsWith('/assets/'))return res.writeHead(404).end();
   const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));assert.ok(file.startsWith(path.join(root,'assets')+path.sep)&&/\.(?:js|css)$/.test(file));if(!fs.existsSync(file))return res.writeHead(404).end();res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':'text/css'}).end(fs.readFileSync(file));
  }catch(error){errors.push(error.message);if(!res.headersSent)json(500,{ok:false,error:'Explicit synthetic fixture failed.'});else res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;let driverName;({browser,driverName}=await launchOwnSyntheticBrowser());
 const period=service.full.params.period,covered=()=>[...service.emissions.values()].filter(e=>e.review?.decision!=='withdrawn').flatMap(e=>e.snapshot.records.map(r=>r.contractId));
 async function open(actor,width){
  current=actor;const context=await browser.newContext({viewport:{width,height:1000},locale:'es-AR',serviceWorkers:'block'}),page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(new URL(r.url()).origin!==origin)egress.push(new URL(r.url()).origin);});
  const q=k=>page.locator('[data-receipt-'+k+']'),m=k=>page.locator('[data-month-'+k+']'),idle=()=>page.waitForFunction(()=>document.querySelector('.own-receipt')?.getAttribute('aria-busy')==='false');
  const said=pattern=>page.waitForFunction(p=>new RegExp(p).test(document.querySelector('[data-month-status]').textContent),pattern);
  await page.goto(origin+'/qa.html');await q('issuerProfile').waitFor({state:'visible'});await idle();await q('period').fill(period);await idle();await q('type-monthly').check();await idle();
  return {context,page,q,m,idle,said};
 }
 // 1. Preparation by parts, with an interruption (hidden tab) in the middle and automatic waiting when the service is busy.
 let s=await open(actors.maker,1366);
 check(await s.m('consult').isVisible()&&!await s.m('view').isVisible(),'The whole-month section is offered with the common form and starts empty');
 await s.m('consult').click();await s.said('Faltan conservar '+COUNT+' recibos de '+COUNT);
 check((await s.m('summary').innerText()).includes(COUNT+' recibos en 1 cierre vigente')&&await s.m('prepare').isDisabled(),'The month reports every closed payslip and requires a reason before keeping anything');
 await s.m('reason').fill('Emisión exclusivamente sintética del mes entero');check(await s.m('prepare').isEnabled()&&(await s.m('prepare').innerText()).includes(COUNT+' recibos'),'A valid reason enables keeping exactly what is missing');
 // The service answers «busy» to the first preview: the screen waits and repeats the same request by itself.
 busyPreviews=1;await s.m('prepare').click();
 await s.said('todavía está terminando otra operación de recibos');check(/intento 1/.test(await s.m('status').innerText())&&/todavía está terminando/.test(await s.q('status').innerText()),'A busy service is explained and retried automatically, without a manual retry');
 await s.page.waitForFunction(()=>/Parte \d+ de \d+/.test(document.querySelector('[data-month-status]').textContent));
 check(await s.m('progress').isVisible(),'Progress «Parte N de M» and a progress bar are shown while the parts are prepared');
 await s.page.waitForFunction(()=>/conservada\. Llevamos/.test(document.querySelector('[data-month-status]').textContent));
 // Hiding the tab (even past the privacy limit) does not stop the run: it is an operation in progress (page-privacy.js).
 await s.page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});((p)=>{document.dispatchEvent(new Event('visibilitychange'));if(!p)return;if(document.hidden){if(!p.busy())p.configure({hiddenMs:0});}else{p.reload();p.configure({hiddenMs:900000});}})(window.MuniControlPagePrivacy);});
 check(await s.page.evaluate(()=>window.MuniControlPagePrivacy.withdrawn())===false,'Hiding the tab during the run withdraws nothing while it is in progress');
 await s.page.waitForFunction(count=>new RegExp('El mes tiene sus '+count+' recibos conservados').test(document.querySelector('[data-month-status]').textContent),COUNT,{timeout:60000});await s.idle();
 check(covered().length===COUNT&&await s.m('view').isVisible(),'With the tab hidden the whole month is still conserved and shown');
 // Once the run is over the limit counts from there; past it the nominal data are withdrawn and «Volver a cargar» is offered.
 await s.page.evaluate(()=>window.MuniControlPagePrivacy.configure({hiddenMs:0}));
 check(!await s.m('view').isVisible()&&/por seguridad se retiraron los datos/.test(await s.q('status').innerText()),'Past the limit, after the run, the data are withdrawn');
 await s.page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});((p)=>{document.dispatchEvent(new Event('visibilitychange'));if(!p)return;if(document.hidden){if(!p.busy())p.configure({hiddenMs:0});}else{p.reload();p.configure({hiddenMs:900000});}})(window.MuniControlPagePrivacy);});await s.q('issuerProfile').waitFor({state:'visible'});await s.idle();
 await s.q('period').fill(period);await s.idle();await s.q('type-monthly').check();await s.idle();
 await s.m('consult').click();await s.page.waitForFunction(()=>/Faltan conservar: 0/.test(document.querySelector('[data-month-summary]')?.textContent??''));await s.idle();
 check((await s.m('parts').locator('li').count())===service.emissions.size,'After «Volver a cargar», the month shows every conserved part');
 const all=covered();check(all.length===COUNT&&new Set(all).size===COUNT,'Every payslip of the month is conserved exactly once across the parts');
 check([...service.emissions.values()].every(e=>e.snapshot.recordCount<=LIMIT)&&service.emissions.size>=Math.ceil(COUNT/LIMIT),'No part exceeds the cap of a set; the month needed several parts');
 check(/Faltan conservar: 0/.test(await s.m('summary').innerText())&&await s.m('prepare').isDisabled(),'A complete month offers nothing else to keep');
 const posts=requests.filter(r=>r.operation==='command'&&r.command==='prepare');check(new Set(posts.map(r=>r.key)).size===posts.length&&posts.length===service.emissions.size,'Each part is one command with its own attempt key');
 await s.m('review').click();await s.said('Se leyeron y verificaron');await s.m('confirm').check();
 check(await s.m('approve').isDisabled(),'Whoever prepared the parts can review them but cannot approve them');
 await s.context.close();
 // 2. Independent review and approval of every part by another person, at a narrow viewport.
 s=await open(actors.reviewer,390);await s.m('consult').click();await s.said('falta la revisión y aprobación de otra persona');
 await s.m('reason').fill('Revisión independiente exclusivamente sintética');check(await s.m('approve').isDisabled(),'Approval requires having reviewed every part in this screen');
 await s.m('review').click();await s.said('Se leyeron y verificaron '+service.emissions.size+' partes');
 check((await s.m('reviewed').innerText()).includes(COUNT+' recibos')&&/neto total/.test(await s.m('reviewed').innerText()),'The review reads and verifies every conserved part and reports the exact net total');
 await s.m('confirm').check();check(await s.m('approve').isEnabled(),'Reviewed parts, a reason and the review mark enable the approval');
 await s.m('approve').click();await s.said('El mes está completo y aprobado');await s.idle();
 check([...service.emissions.values()].every(e=>e.review?.decision==='approved'),'Every part of the month is approved by the independent reviewer');
 const decisions=requests.filter(r=>r.command==='approve');check(decisions.length===service.emissions.size&&decisions.every(r=>r.actor===actors.reviewer.id)&&new Set(decisions.map(r=>r.key)).size===decisions.length,'Each approval is its own command from the reviewer account');
 check(await s.page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),'The whole-month section does not overflow a 390 px viewport');
 await s.m('parts').locator('button').first().click();await s.idle();check(await s.q('result').isVisible()&&/disponibilidad aprobada/.test(await s.q('state').innerText()),'«Abrir» shows one part in the usual single-emission view');
 await s.context.close();
 assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);
 fs.writeFileSync(path.join(output,'result.json'),JSON.stringify({version:'own-receipt-month-browser.v1',passed:true,driverName,checks,checksPassed:checks.length,viewports:[1366,390],sourcePanel:true,syntheticHttp:true,payslips:COUNT,capPerSet:LIMIT,parts:service.emissions.size,prepareCommands:posts.length,approveCommands:decisions.length,sqlExecuted:false,userBrowserUsed:false,productionWrites:0,municipalAcceptance:false},null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({passed:true,checksPassed:checks.length,parts:service.emissions.size,sqlExecuted:false}));
}catch(error){failure=error;fs.writeFileSync(path.join(output,'failure.txt'),error.stack??String(error));fs.writeFileSync(path.join(output,'partial.json'),JSON.stringify({checks,requests,errors,egress,sqlExecuted:false},null,2)+'\n');}
finally{await browser?.close();if(server){server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));}}
if(failure)throw failure;

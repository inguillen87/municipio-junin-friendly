// Isolated source-panel browser QA over explicit fictional HTTP fixtures only.
// No SQL, provider, user profile, real certificate, PDF or business write.
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import assert from 'node:assert/strict';
import {launchOwnSyntheticBrowser} from './lib/own-synthetic-browser.mjs';
import {selectNoeliaReceiptTypes} from './lib/noelia-payroll-circuit-browser.mjs';
import {OWN_RUN_TYPES} from '../assets/own-payroll-run-workspace-model.js';
import {receiptPreview} from '../tests/fixtures/own-payroll-receipt-synthetic.js';
import {uid} from '../tests/fixtures/own-payroll-program-synthetic.js';
import {ownRunHash} from '../lib/internal-own-payroll-run.js';
import {ownReceiptParams,OWN_RECEIPT_PREPARE,OWN_RECEIPT_APPROVE,OWN_RECEIPT_READ} from '../assets/own-payroll-receipt-model.js';
import {municipalDocumentIssuerProfile} from '../lib/municipal-document-issuer.js';
const root=path.resolve(import.meta.dirname,'..'),args=process.argv.slice(2);assert.equal(args.length,1);assert.match(args[0],/^--output=verification\/[A-Za-z0-9_.-]+$/);
const output=path.join(root,args[0].slice(9));assert.equal(fs.existsSync(output),false);fs.mkdirSync(output,{recursive:true});
const caps=[...new Set([...OWN_RECEIPT_PREPARE,...OWN_RECEIPT_APPROVE])],tenantId=uid(700),requests=[],checks=[],errors=[],egress=[];
const csp="default-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';connect-src 'self';img-src 'self' data:;font-src 'self';object-src 'none';base-uri 'none'";
let zero=true,previewSize=2,browser,server,failure;
let accountCapabilities=caps,previewCanPrepare=true;
const issuer=municipalDocumentIssuerProfile({tenantId},new Map([[tenantId,{id:'qa192-independent-receipt-ux',revision:1,issuer:{name:'Municipio exclusivamente sintético',taxId:'30990000001',address:'Domicilio inventado QA'},source:{kind:'municipal_official_backup',label:'Antecedente institucional exclusivamente sintético',cutoff:'2026-10-01T15:00:00',validityDeclared:false}}]]));
const html=`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Recibos · prueba sintética</title><style>body{margin:12px;font-family:Arial,sans-serif}main{max-width:1200px;margin:auto;min-width:0}</style><main id="qa"></main><script type="module">import{mountOwnPayrollReceipts}from'/assets/own-payroll-receipt-panel.js';mountOwnPayrollReceipts(document.getElementById('qa'));document.dispatchEvent(new CustomEvent('taskchange',{detail:{id:'recibos'}}));</script></html>`;
const check=(value,label)=>{assert.ok(value,label);checks.push(label);};
try{
 server=http.createServer(async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',csp);const url=new URL(req.url,'http://loopback.invalid'),json=(status,value)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));
  try{
   if(url.pathname==='/api/internal-auth')return json(200,{ok:true,authenticated:true,sessionVersion:2,user:{id:'receipt-ui-synthetic',email:'synthetic@example.invalid'},access:{context:'tenant',tenant:{id:tenantId,roleKey:'qa-receipt'},tenantCapabilities:accountCapabilities},expiresAt:'2099-01-01T00:00:00Z'});
   if(url.pathname==='/api/internal-own-payroll-receipts'){
    let text='';for await(const part of req){text+=part;assert.ok(Buffer.byteLength(text)<=300000);}const body=text?JSON.parse(text):null;requests.push({method:req.method,resource:url.searchParams.get('resource'),operation:body?.operation??null,params:body?.params??null});
    if(req.method==='GET'&&url.searchParams.get('resource')==='issuer')return json(200,{ok:true,data:issuer});
    if(req.method==='GET'&&url.searchParams.get('resource')==='list')return json(200,{ok:true,data:{version:'own-receipt-list.v1',period:url.searchParams.get('period'),scopeVersion:'a'.repeat(64),items:[]}});
    if(req.method==='POST'&&body?.operation==='preview'){const value=receiptPreview(previewSize);value.permissions.canPrepare=previewCanPrepare;value.snapshot.params=ownReceiptParams(body.params);if(zero)Object.assign(value.snapshot,{records:[],sources:[],recordCount:0,conceptCount:0});value.snapshotSha256=ownRunHash(value.snapshot);return json(200,{ok:true,data:value});}
    errors.push('Unexpected receipt operation:'+req.method+':'+url.search);return json(405,{ok:false,error:'No command or document endpoint is enabled in this synthetic verifier.'});
   }
   if(req.method==='GET'&&url.pathname==='/qa.html')return res.writeHead(200,{'Content-Type':'text/html'}).end(html);
   if(req.method!=='GET'||!url.pathname.startsWith('/assets/'))return res.writeHead(404).end();
   const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));assert.ok(file.startsWith(path.join(root,'assets')+path.sep)&&/\.(?:js|css)$/.test(file));if(!fs.existsSync(file))return res.writeHead(404).end();res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':'text/css'}).end(fs.readFileSync(file));
  }catch(error){errors.push(error.message);if(!res.headersSent)json(500,{ok:false,error:'Explicit synthetic fixture failed.'});else res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;let driverName;({browser,driverName}=await launchOwnSyntheticBrowser());
 const context=await browser.newContext({viewport:{width:1366,height:1000},locale:'es-AR',serviceWorkers:'block'}),page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(new URL(r.url()).origin!==origin)egress.push(new URL(r.url()).origin);});
 const q=k=>page.locator('[data-receipt-'+k+']'),idle=()=>page.waitForFunction(()=>document.querySelector('.own-receipt')?.getAttribute('aria-busy')==='false');
 for(const width of [1366,390,320]){
  zero=true;await page.setViewportSize({width,height:1000});await page.goto(origin+'/qa.html');await idle();
  check(await q('type-monthly').isVisible(),'Monthly is visible at'+width);check(await q('type-monthly').isChecked()===false,'No implicit monthly selection at'+width);check(await q('type-vacation').isVisible()===false,'Other types are progressive at'+width);check(await q('typeCount').innerText()==='0 tipos seleccionados','Empty explicit selection count at'+width);
  await q('type-monthly').focus();await page.keyboard.press('Space');check(await q('type-monthly').isChecked(),'Monthly selects using native keyboard Space at'+width);
  await q('typeDetails').locator('summary').focus();await page.keyboard.press('Space');check(await q('type-vacation').isVisible(),'Native details keyboard opens the secondary choices at'+width);await q('type-vacation').focus();await page.keyboard.press('Space');await q('type-sac').check();check(await q('typeCount').innerText()==='3 tipos seleccionados','Multiple native checkboxes need no modifier key at'+width);
  await q('period').fill('2026-10');await q('scope').selectOption('department');await q('departmentFrom').fill('35');await q('consult').click();await idle();
  check(await q('empty').isVisible(),'Verified zero scope has no fabricated receipts at'+width);check((await q('emptyScope').innerText()).includes('Repartición 35'),'The exact empty department is explicit at'+width);check(await q('scope').inputValue()==='department'&&await q('departmentFrom').inputValue()==='35','Empty scope preserves filters at'+width);check(await q('empty').locator('a.primary').getAttribute('href')==='/nomina#calculo','Empty state begins with preparation/calculation at'+width);check(await q('pdf').isDisabled()&&await q('prepare').isDisabled(),'Empty scope has no enabled PDF or conserve command at'+width);
  const last=requests.filter(r=>r.operation==='preview').at(-1);check(JSON.stringify(last.params.types)===JSON.stringify(['monthly','sac','vacation']),'Exact canonical types[] survives the actual HTTP request at'+width);
  zero=false;await q('scope').selectOption('all');await q('consult').click();await idle();check(await q('pdf').isEnabled(),'Nonempty fictional preview retains the unchanged PDF availability gate at'+width);await q('confirm').check();await q('type-vacation').uncheck();check(await q('pdf').isDisabled()&&await q('confirm').isChecked()===false&&await q('result').isHidden(),'Type change withdraws the prior preview and ACK at'+width);check((await q('status').getAttribute('data-state'))==='neutral','Type update uses actionable neutral status at'+width);
  await q('all').click();check(await q('typeCount').innerText()==='7 tipos seleccionados','Select-all is explicit inside the secondary disclosure at'+width);check(await q('all').evaluate(el=>el.getBoundingClientRect().height<=64),'Select-all has ordinary compact button height at'+width);
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No document horizontal overflow at'+width);for(const key of ['period','scope'])check(await q(key).evaluate(el=>{const h=el.getBoundingClientRect().height;return h>=44&&h<=64;}),'Ordinary '+key+' control height with expanded types at'+width);check(await q('type-monthly').evaluate(el=>!!el.labels?.length&&el.id===el.labels[0].htmlFor),'Monthly has a native associated label at'+width);
  await q('consult').click();await idle();await q('confirm').check();const originalScope={period:await q('period').inputValue(),scope:await q('scope').inputValue(),department:await q('departmentFrom').inputValue()};
  await q('typeDetails').locator('summary').click();await selectNoeliaReceiptTypes(page,['monthly']);check(await q('type-monthly').isChecked()&&await q('typeCount').innerText()==='1 tipo seleccionado','Circuit receipt helper selects only monthly through native checkboxes at'+width);check(await q('pdf').isDisabled()&&!await q('confirm').isChecked()&&await q('result').isHidden(),'Circuit helper type changes invalidate the previous preview and ACK at'+width);check(JSON.stringify({period:await q('period').inputValue(),scope:await q('scope').inputValue(),department:await q('departmentFrom').inputValue()})===JSON.stringify(originalScope),'Circuit helper preserves period and all scope inputs at'+width);
  await q('consult').click();await idle();check(JSON.stringify(requests.filter(r=>r.operation==='preview').at(-1).params.types)===JSON.stringify(['monthly']),'Circuit helper monthly selection reaches the actual preview request at'+width);
  await selectNoeliaReceiptTypes(page,['vacation','sac']);check(!await q('type-monthly').isChecked()&&await q('type-vacation').isChecked()&&await q('type-sac').isChecked()&&await q('typeCount').innerText()==='2 tipos seleccionados','Circuit helper replaces monthly with the exact nonmonthly subset at'+width);await q('consult').click();await idle();check(JSON.stringify(requests.filter(r=>r.operation==='preview').at(-1).params.types)===JSON.stringify(['sac','vacation']),'Circuit helper preserves canonical nonmonthly types in the actual request at'+width);
  await selectNoeliaReceiptTypes(page,Object.keys(OWN_RUN_TYPES));check(await q('typeCount').innerText()==='7 tipos seleccionados','Circuit helper explicitly selects every canonical type at'+width);await assert.rejects(()=>selectNoeliaReceiptTypes(page,['monthly','invalid-synthetic-type']),/QA_RECEIPT_TYPES_INVALID/);check(await q('typeCount').innerText()==='7 tipos seleccionados','Circuit helper refuses invalid types before changing the selection at'+width);
  await page.screenshot({path:path.join(output,'receipt-types-'+width+'.png'),fullPage:true});
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('municontrol:capabilities-ready',{detail:{tenantCapabilities:[]}})));check(await q('result').isHidden()&&await q('pdf').isDisabled(),'Capability withdrawal clears preview at'+width);
 }
 // Reproduce the difference between drafting a first query and invalidating an actual verified receipt set.
 zero=false;
 await page.goto(origin+'/qa.html');
 await q('issuerName').waitFor({state:'visible'});
 await idle();
 await q('period').fill('2026-10');
 await q('type-monthly').check();
 await q('scope').selectOption('employee');
 const [first,last]=receiptPreview(2).snapshot.records;
 await q('employeeFrom').fill(first.employeeNumber);
 await q('employeeTo').fill(last.employeeNumber);
 check(await q('status').getAttribute('data-state')==='neutral','Draft inputs before the first preview show neutral guidance');
 const endpoint=origin+'/api/internal-own-payroll-receipts';
 let releasePreview;
 const resume=new Promise(resolve=>{releasePreview=resolve;});
 await page.route(endpoint,async route=>{
  const request=route.request();
  if(request.method()==='POST'&&request.postDataJSON().operation==='preview')await resume;
  await route.continue();
 });
 try{
  await Promise.all([page.waitForRequest(request=>request.url()===endpoint&&request.method()==='POST'&&request.postDataJSON().operation==='preview'),q('consult').click()]);
  check(await q('consult').isDisabled()&&await q('period').isDisabled(),'Query controls are locked during the outstanding preview');
  check(/(consultando|revisando|buscando|verificando|preparando)/i.test(await q('status').innerText()),'The live status identifies the preview in progress');
 }finally{releasePreview();}
 await idle();
 await page.unroute(endpoint);
 check(await q('pdf').isEnabled(),'The completed preview offers its review PDF');
 await q('confirm').check();
 await q('legend').fill('Leyenda de prueba');
 check(await q('result').isHidden()&&await q('pdf').isDisabled()&&!await q('confirm').isChecked(),'Editing declared receipt data retires the previous preview and acknowledgement');
 check(await q('status').getAttribute('data-state')==='warning'&&/revis/i.test(await q('status').innerText()),'A previously verified result requires explicit review after editing');
 await q('consult').click();
 await idle();
 const decisionHelp=async()=>{
  const help=q('decision').locator('[data-receipt-prepareHelp]');
  assert.ok(await help.isVisible(),'Conservar guidance is visible within its fieldset');
  const ids=(await q('prepare').getAttribute('aria-describedby')??'').split(/\s+/);
  assert.ok(ids.includes(await help.getAttribute('id')),'Conservar references its visible guidance');
  return help.innerText();
 };
 check(/10 caracteres/.test(await decisionHelp()),'An empty reason has actionable guidance beside Conservar');
 await q('reason').fill('Justificación sintética completa');
 check(!/10 caracteres/.test(await decisionHelp())&&await q('prepare').isEnabled(),'A valid reason clears its local guidance for an authorized preview');
 previewCanPrepare=false;
 await q('consult').click();
 await idle();
 check(await q('pdf').isEnabled()&&await q('prepare').isDisabled(),'A non-preparable verified preview remains consultable');
 const unavailable=await decisionHelp();
 check(/(consulta|previa|conjunto|selección)/i.test(unavailable),'The unavailable action identifies the restriction for this preview');
 accountCapabilities=OWN_RECEIPT_READ;
 previewCanPrepare=true;
 await q('consult').click();
 await idle();
 const noRole=await decisionHelp();
 check(await q('prepare').isDisabled()&&await q('pdf').isEnabled()&&noRole!==unavailable&&/(cuenta|permiso)/i.test(noRole),'Missing account capability is distinguished from the service refusing a preview');
 // Navigation fills a blank month synchronously while the initial issuer request can still be outstanding.
 let releaseIssuer;
 const resumeIssuer=new Promise(resolve=>{releaseIssuer=resolve;});
 const issuerUrl=endpoint+'?resource=issuer',openRequests=[];
 const noteOpen=request=>{if(request.url().startsWith(endpoint))openRequests.push(new URL(request.url()));};
 page.on('request',noteOpen);
 await page.route(issuerUrl,async route=>{await resumeIssuer;await route.continue();});
 try{
  await Promise.all([page.waitForRequest(issuerUrl),page.goto(origin+'/qa.html')]);
  await q('period').evaluate(input=>{
   input.value='2026-11';
   input.dispatchEvent(new Event('input',{bubbles:true}));
   input.dispatchEvent(new Event('change',{bubbles:true}));
  });
 }finally{releaseIssuer();}
 await q('issuerName').waitFor({state:'visible'});
 await idle();
 page.off('request',noteOpen);
 await page.unroute(issuerUrl);
 check(openRequests.filter(url=>url.searchParams.get('resource')==='issuer').length===1,'A navigation month set during initial issuer loading reuses that single read');
 const history=openRequests.filter(url=>url.searchParams.get('resource')==='list');
 check(history.length===1&&history[0].searchParams.get('period')==='2026-11'&&await q('consult').isEnabled(),'The initial loading queries the preselected month exactly once and enables the form');
 // Search from page two, recover an empty view, and retain the reviewed scope on desktop and mobile.
 previewSize=31;
 for(const width of [1366,320]){
  await page.setViewportSize({width,height:1000});
  await page.goto(origin+'/qa.html');
  await q('issuerName').waitFor({state:'visible'});
  await idle();
  await q('period').fill('2026-10');
  await q('type-monthly').check();
  await q('scope').selectOption('all');
  await q('consult').click();
  await idle();
  const reads=requests.length;
  const visibleRows=q('rows').getByRole('row');
  await q('next').click();
  check(await visibleRows.count()===6,'Page two contains the last six of 31 receipts at '+width);
  await q('search').fill('sintetico 30');
  check(await visibleRows.count()===1&&/sintético 30/.test(await visibleRows.innerText()),'An unaccented search finds a name across all pages at '+width);
  await q('search').fill('coincidencia-inexistente');
  const clearSearch=page.getByRole('button',{name:/limpiar búsqueda/i});
  check(await clearSearch.isVisible()&&await q('pdf').isEnabled()&&await q('contracts').locator('option').count()===31,'An empty view keeps the complete scope and offers recovery at '+width);
  await clearSearch.focus();
  await page.keyboard.press('Enter');
  check(await q('search').inputValue()===''&&await visibleRows.count()===25&&/1 de 2/.test(await q('page').innerText()),'Keyboard recovery restores the first page at '+width);
  check(requests.length===reads,'Filtering, paging and clearing issue no receipt requests at '+width);
 }
 assert.deepEqual(errors,[]);assert.deepEqual(egress,[]);assert.equal(requests.filter(r=>r.operation==='command').length,0);
 fs.writeFileSync(path.join(output,'result.json'),JSON.stringify({version:'own-receipt-types-browser.v1',passed:true,driverName,checks,checksPassed:checks.length,viewports:[1366,390,320],sourcePanel:true,syntheticHttp:true,commandPosts:0,previewRequests:requests.filter(r=>r.operation==='preview').map(r=>r.params),pdfGenerated:false,sqlExecuted:false,userBrowserUsed:false,productionWrites:0,municipalAcceptance:false},null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({passed:true,checksPassed:checks.length,viewports:[1366,390,320],sqlExecuted:false}));
}catch(error){failure=error;fs.writeFileSync(path.join(output,'failure.txt'),error.stack??String(error));fs.writeFileSync(path.join(output,'partial.json'),JSON.stringify({checks,requests,errors,egress,sqlExecuted:false},null,2)+'\n');}
finally{await browser?.close();if(server){server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));}}
if(failure)throw failure;

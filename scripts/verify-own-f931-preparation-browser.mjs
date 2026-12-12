import {openQaPayrollSidebarTask} from './lib/qa-payroll-sidebar-navigation.mjs';
// Isolated browser, synthetic read fixtures, local built assets only.
// This is UI/transport regression QA, not municipal fiscal acceptance.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {OWN_CLOSE_NOMINAL} from '../assets/own-payroll-close-model.js';
import {reportFixture} from '../tests/fixtures/own-payroll-report-synthetic.js';
import {fiscalFactsHash} from '../assets/own-fiscal-facts-model.js';
import {jurisdictionFixture} from '../tests/fixtures/own-payroll-jurisdiction-synthetic.js';
import {sharedJurisdictionFixture} from '../tests/fixtures/own-f931-jurisdiction-synthetic.js';
import {INACTIVE_F931_HISTORY_ADMISSION} from '../tests/fixtures/own-f931-inactive-admission.js';
import {verifyOwnF931DefaultActiveBrowser} from './lib/own-f931-default-active-browser-qa.mjs';
const root=fs.realpathSync(new URL('../public',import.meta.url)),output=path.resolve(process.env.OWN_F931_QA_OUTPUT??'verification/own-f931-browser-20261011');
assert.ok(output.startsWith(fs.realpathSync(new URL('..',import.meta.url))+path.sep));assert.ok(!fs.existsSync(output),'Preserve earlier browser receipts; choose a new output');fs.mkdirSync(output,{recursive:true});
const origin='http://127.0.0.1:4373',checks=[],errors=[],writes=[],downloads=[];
const check=(condition,message)=>{assert.ok(condition,message);checks.push(message);};
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
// Explicit legacy COMPONENT oracle only. The served module/default F4 remains active;
// this factory option preserves the original v1 cases without calling them a full-shell proof.
function legacyComponentDocument(){
 return `<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><title>QA sintética del componente F931 legado</title><link rel="stylesheet" href="/assets/municontrol-enterprise.css"><link rel="stylesheet" href="/assets/own-f931-preparation-panel.css"></head><body><main id="legacy-fixture"></main><script type="module">import {mountOwnF931Preparation} from '/assets/own-f931-preparation-panel.js';import {OWN_F931_HISTORY_ADMISSION,ownF931HistoryAdmission} from '/assets/own-f931-history-admission.js';if(ownF931HistoryAdmission(OWN_F931_HISTORY_ADMISSION).activated!==true)throw Error('Actual built default F4 must stay active');mountOwnF931Preparation(document.getElementById('legacy-fixture'),{admission:${JSON.stringify(INACTIVE_F931_HISTORY_ADMISSION)}});document.dispatchEvent(new CustomEvent('taskchange',{detail:{id:'f931'}}));</script></body></html>`;
}
async function inspectLegacy(viewport,label,{shellAdmitted=true}={}){
 const pageCaps=Object.freeze([...OWN_CLOSE_NOMINAL,...(shellAdmitted?['payroll.read']:[])]);
 let fixture=reportFixture(61),allowed=true,corrupt=false,fiscalDrift=false,fiscalReads=0,fiscalDriftStart=null,authStatus=200;const closeQueries=[],fiscalQueries=[];
 const context=await browser.newContext({viewport,locale:'es-AR',serviceWorkers:'block'});
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
  if(req.method()!=='GET')writes.push({method:req.method(),path:u.pathname});
  if(u.pathname==='/__qa/f931-legacy.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:legacyComponentDocument()});
  if(u.pathname==='/api/internal-auth'&&authStatus===401)return route.fulfill({status:401,json:{ok:false,error:'Synthetic session expired'}});
  if(u.pathname==='/api/internal-auth')return route.fulfill({json:{ok:true,authenticated:true,sessionVersion:2,user:{id:'f931-synthetic-user',email:'f931-qa@example.invalid'},access:{context:'tenant',tenant:{id:'10000000-0000-4000-8000-000000009991',roleKey:'QA'},tenantCapabilities:allowed?pageCaps:[],platformCapabilities:[],platformRoles:[]},expiresAt:new Date(Date.now()+3600000).toISOString()}});
  if(u.pathname==='/api/internal-own-fiscal-facts'){
   if(!allowed)return route.fulfill({status:403,json:{ok:false,error:'Synthetic access revoked'}});
   assert.equal(u.searchParams.get('resource'),'census');fiscalQueries.push([...u.searchParams.keys()]);fiscalReads++;return route.fulfill({json:{ok:true,data:{version:'own-fiscal-census.v1',period:u.searchParams.get('period'),scopeVersion:'b'.repeat(64),stateVersion:fiscalDrift&&fiscalReads===fiscalDriftStart+2?'c'.repeat(64):await fiscalFactsHash([]),rows:[],complete:true,payrollCalculated:false,payrollPosted:false}}});
  }
  if(u.pathname==='/api/internal-own-payroll-close'){
   if(!allowed)return route.fulfill({status:403,json:{ok:false,error:'Synthetic access revoked'}});
   const q=u.searchParams;closeQueries.push([...q.keys()]);const source=q.get('resource')==='detail'?fixture.details.find(d=>d.liquidationType===q.get('liquidationType'))??fixture.details[0]:fixture.receipts.find(r=>r.id===q.get('id'))??fixture.receipts[0],data=structuredClone(source);
   if(corrupt&&q.get('resource')==='group')data.snapshotSha256='e'.repeat(64);
   return route.fulfill({json:{ok:true,data}});
  }
  if(u.pathname==='/api/internal-data')return route.fulfill({json:{ok:true,status:'ready',sourcePolicy:{label:'QA SINTÉTICA'},latestClosed:{},currentOpen:{},runs:[],quality:{},limitations:[]}});
  if(u.pathname.startsWith('/api/'))return route.fulfill({status:403,json:{ok:false,error:'Outside synthetic test scope'}});
  const file=path.resolve(root,u.pathname==='/nomina'?'nomina-control.html':'.'+u.pathname);
  if(req.method()!=='GET'||!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'}[path.extname(file)]??'application/octet-stream',body:fs.readFileSync(file)});
 });
 const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d));
 await page.addInitScript(()=>{const state={created:[],revoked:[],timers:[],armed:false};window.__f931Urls=state;const createObjectURL=URL.createObjectURL.bind(URL),revokeObjectURL=URL.revokeObjectURL.bind(URL),realSetTimeout=window.setTimeout.bind(window);URL.createObjectURL=blob=>{const url=createObjectURL(blob);state.created.push(url);state.armed=true;return url;};URL.revokeObjectURL=url=>{state.revoked.push(url);return revokeObjectURL(url);};window.setTimeout=(fn,ms,...args)=>{if(state.armed&&ms===1000&&typeof fn==='function'){state.armed=false;const id=realSetTimeout(()=>{},0);state.timers.push({id,fn,fired:false});return id;}return realSetTimeout(fn,ms,...args);};});
 const $=k=>page.locator('.own-f931 [data-own-f931-'+k+']');
 const idle=()=>page.waitForFunction(()=>document.querySelector('.own-f931')?.getAttribute('aria-busy')==='false');
 const openTechnical=async()=>{if(!(await $('technical').evaluate(n=>n.open)))await $('technical').locator('summary').click();};
 const populate=async()=>{$('period');await $('period').fill(fixture.query.from);await $('date').fill('2026-10-31');await $('consult').click();await idle();};
 try{
  await page.goto(origin+(shellAdmitted?'/__qa/f931-legacy.html':'/nomina#f931'),{waitUntil:'domcontentloaded'});
  if(!shellAdmitted){await page.evaluate(async()=>{await window.MuniControlCapabilityGate.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));});check(!pageCaps.includes('payroll.read')&&await page.locator('#mainContent').isHidden()&&await page.locator('.own-f931').isHidden()&&!await $('consult').isVisible(),label+': nominal fiscal capabilities alone do not bypass payroll page admission');return;}
  // The explicit legacy component has no product sidebar; active contexts below use the real sidebar.
  await $('consult').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('[data-own-f931-target]')?.disabled);
  check(await $('period').inputValue()===''&&await $('date').inputValue()==='',label+': period/presentation are explicit, without date defaults');
  await populate();check(await $('view').isVisible(),label+': complete own closed preparation visible');check((await $('count').innerText()).includes('61 participaciones'),label+': all 61 closed participations included');await page.locator('.own-f931 summary',{hasText:'Ver totales exactos de nómina'}).click();check((await $('totals').innerText()).includes('Bruto'),label+': exact payroll totals identified separately from fiscal bases');
  check(await $('technical').getAttribute('open')===null,label+': technical references start closed after a complete review');await openTechnical();
  check(await $('fields').locator('tbody tr').count()===60&&await $('fields').locator('caption').count()===1,label+': one accessible reference table preserves all60 manual fields');check((await $('fields').locator('tbody th[scope="row"]').last().innerText()).startsWith('60 ·')&&await $('fields').locator('thead th[scope="col"]').count()===3&&await $('prev').count()===0&&await $('next').count()===0,label+': final manual field60 remains accessible without next/previous pagination');
  await $('search').fill('remuneración');check((await $('fields').innerText()).includes('Remuneración'),label+': search works');
  const event=page.waitForEvent('download');await $('csv').click();const d=await event;await idle();const csv=fs.readFileSync(await d.path(),'utf8');check((csv.match(/"Campo \d+ ·/g)??[]).length===60,label+': CSV includes all fields despite search/page');check(!csv.includes(fixture.receipts[0].groupId)&&!csv.includes(fixture.receipts[0].body.reason)&&!csv.includes(fixture.receipts[0].snapshotSha256),label+': CSV has no UUID/free text/source hash');check((await $('status').innerText()).includes('No es un TXT fiscal'),label+': download clearly describes preparation only');
  const before=downloads.length;fixture.details[0].stateVersion='c'.repeat(64);await $('csv').click();await idle();check(downloads.length===before&&(await $('status').innerText()).includes('Cambió la fuente'),label+': changed source replaces review without download');
  check(await $('technical').getAttribute('open')===null,label+': a changed source replaces the review with technical references closed');await openTechnical();
  check((await $('rule').innerText()).includes('RG 5915/2026')&&await $('rule').getAttribute('href')==='https://www.argentina.gob.ar/normativa/nacional/norma-430768/actualizacion',label+': version rule cites the official amended text');
  await $('date').fill('2026-11-30');check(!(await $('view').isVisible())&&await $('csv').isDisabled(),label+': changed presentation invalidates old review');await $('consult').click();await idle();await openTechnical();check(!(await $('version').innerText()).includes('Requiere versión 48')&&(await $('version').innerText()).includes('Debe verificarse el diseño aplicable'),label+': November 30 keeps the earlier period unhomologated without selecting V48');
  await $('date').fill('2026-12-01');check(!(await $('view').isVisible())&&await $('csv').isDisabled(),label+': December cutoff invalidates the November review');await $('consult').click();await idle();await openTechnical();check((await $('version').innerText()).includes('Requiere versión 48'),label+': earlier period presented on December 1 requires V48 without F5');
  // Jurisdicción conservada: selector dentro de la consulta, reconsulta GET completa sin F5, filtro nunca en la API.
  const urlState=()=>page.evaluate(()=>({created:[...window.__f931Urls.created],revoked:[...window.__f931Urls.revoked],timers:window.__f931Urls.timers.length}));
  const fireTimer=index=>page.evaluate(i=>{const t=window.__f931Urls.timers[i];if(!t||t.fired)return false;t.fired=true;t.fn();return true;},index);
  const revokedCount=async url=>(await urlState()).revoked.filter(u=>u===url).length;
  const consult=async()=>{const closeBefore=closeQueries.length,fiscalBefore=fiscalReads,url=page.url();await $('consult').click();await idle();if(await $('view').isVisible()){await openTechnical();if(!(await $('contracts').evaluate(n=>n.open)))await $('contracts').locator('summary').click();}return {closeCalls:closeQueries.length-closeBefore,fiscalCalls:fiscalReads-fiscalBefore,sameUrl:page.url()===url};};
  const downloadCsv=async()=>{const event=page.waitForEvent('download');await $('csv').click();const d=await event;await idle();return d;};
  check((await $('jurisdiction').locator('option').allTextContents()).join('|')==='Todas las jurisdicciones|Jurisdicción 42|Jurisdicción 55',label+': jurisdiction selector offers exactly Todas / 42 / 55');
  check((await $('coverage').innerText()).includes('No capturada en el cálculo: 61'),label+': v1 closes show every participation as not captured');
  const periodBefore=await $('period').inputValue();await $('jurisdiction').selectOption('42');
  check(!(await $('view').isVisible())&&await $('csv').isDisabled()&&(await $('status').innerText()).includes('jurisdicción')&&await $('period').inputValue()===periodBefore,label+': changing the jurisdiction invalidates the review, keeps the form and requires a complete reconsultation');
  const refused=await consult();check(refused.sameUrl&&!(await $('view').isVisible())&&(await $('status').innerText()).includes('No capturada en el cálculo: 61'),label+': 42 is refused for a scope with not-captured jurisdictions, with explicit counts and without reload');
  fixture=jurisdictionFixture(61);
  await $('jurisdiction').selectOption('all');const allRun=await consult();check((await $('count').innerText()).includes('61 participaciones')&&(await $('coverage').innerText()).includes('42: 31 · 55: 30')&&allRun.fiscalCalls===2&&allRun.closeCalls===3,label+': Todas keeps the complete census, reads the fiscal census twice and shows the conserved distribution');
  await $('jurisdiction').selectOption('42');const scopedRun=await consult();check((await $('count').innerText()).includes('31 participaciones en Jurisdicción 42 de 61 del alcance completo')&&(await $('contract-count').innerText()).includes('31 en la jurisdicción elegida')&&scopedRun.fiscalCalls===2&&scopedRun.closeCalls===3,label+': 42 shows the selected view against the complete scope with the same complete GET census');
  await $('jurisdiction').selectOption('55');await consult();check((await $('count').innerText()).includes('30 participaciones en Jurisdicción 55 de 61 del alcance completo'),label+': 55 shows its own selected view');
  check(closeQueries.every(keys=>!keys.includes('jurisdiction'))&&fiscalQueries.every(keys=>!keys.includes('jurisdiction')),label+': the jurisdiction never reaches the close or fiscal APIs');
  await $('jurisdiction').selectOption('42');await consult();const scopedDownload=await downloadCsv();const scopedCsv=fs.readFileSync(await scopedDownload.path(),'utf8');
  check(scopedDownload.suggestedFilename().endsWith('_jur42.csv')&&scopedCsv.includes('"Jurisdicción elegida";"Jurisdicción 42"')&&scopedCsv.includes('"42: 31 · 55: 30"')&&(scopedCsv.match(/"Campo \d+ ·/g)??[]).length===60&&!scopedCsv.includes(fixture.receipts[0].snapshotSha256),label+': scoped CSV names its jurisdiction, keeps the complete distribution, all 60 fields and no source hash');
  // Contrato compartido: 42 en mensual y 55 en suplementaria (capturas no conservadas), con censo fiscal leído.
  fixture=sharedJurisdictionFixture();await page.locator('.own-f931 [data-own-f931-types] input[value="supplementary"]').check();await $('jurisdiction').selectOption('all');const sharedAll=await consult();
  check((await $('count').innerText()).includes('2 grupos cerrados · 6 participaciones · 4 contratos distintos')&&(await $('coverage').innerText()).includes('Contratos con más de una jurisdicción: 2')&&(await $('coverage').innerText()).includes('2 sin identidad capturada')&&(await $('issues').innerText()).includes('no se suman entre jurisdicciones')&&sharedAll.closeCalls===6&&sharedAll.fiscalCalls===2,label+': shared contract scenario shows the complete universe, the mixed-jurisdiction notice and the global fiscal identity state');
  await $('jurisdiction').selectOption('42');await consult();check((await $('count').innerText()).includes('4 participaciones en Jurisdicción 42 de 6 del alcance completo')&&(await $('count').innerText()).includes('4 contratos distintos de 4 del alcance completo')&&(await $('coverage').innerText()).includes('2 sin identidad capturada'),label+': 42 lists the four contracts while fiscal identity state stays global');
  await $('jurisdiction').selectOption('55');await consult();check((await $('count').innerText()).includes('2 participaciones en Jurisdicción 55 de 6 del alcance completo')&&(await $('count').innerText()).includes('2 contratos distintos de 4 del alcance completo')&&(await $('coverage').innerText()).includes('Universo completo; 2 de 4 contratos en la jurisdicción elegida')&&(await $('contract-rows').locator('article[data-fiscal-state="identity_not_captured"]').count())===2,label+': 55 lists only the two shared contracts, both without captured identity, against the complete universe');
  await page.locator('.own-f931 [data-own-f931-types] input[value="supplementary"]').uncheck();
  // Universo conocido 42 consultado como 55: selección vacía rotulada, universo y totales completos conservados.
  fixture=jurisdictionFixture(61,()=>'42');await $('jurisdiction').selectOption('55');await consult();
  check(await $('view').isVisible()&&await $('empty').isHidden()&&await $('populated').isVisible()&&await $('selection-note').isVisible()&&(await $('selection-note').innerText()).includes('La jurisdicción elegida no tiene participaciones')&&(await $('count').innerText()).includes('0 participaciones en Jurisdicción 55 de 61 del alcance completo')&&(await $('totals').textContent()).includes('Sin participaciones elegidas')&&(await $('totals').textContent()).includes('alcance completo:')&&(await $('contract-rows').textContent()).includes('Sin participaciones elegidas en esta jurisdicción'),label+': an empty selection over a known universe is labelled as such and keeps the complete totals');
  // Retiro de URLs: cada descarga conserva su propio temporizador; clear() retira pendientes exactamente una vez.
  fixture=jurisdictionFixture(61);await $('jurisdiction').selectOption('all');await consult();
  const base=(await urlState()).created.length;
  await downloadCsv();const afterA=await urlState(),urlA=afterA.created[base];check(afterA.created.length===base+1&&afterA.timers===base+1&&await revokedCount(urlA)===0,label+': a download leaves one pending URL with its own captured timer');
  allowed=false;await $('csv').click();await idle();check(await revokedCount(urlA)===1&&!(await $('view').isVisible())&&await $('csv').isDisabled(),label+': a 403 while a URL is pending retires it exactly once through clear()');
  check(await fireTimer(base)===true&&await revokedCount(urlA)===1,label+': the late timer of a retired URL does not revoke it again');
  allowed=true;await $('access').click();await idle();await consult();
  await downloadCsv();const after401=await urlState(),url401=after401.created.at(-1),before401Reads=closeQueries.length+fiscalQueries.length;authStatus=401;await $('csv').click();await idle();authStatus=200;
  check(await revokedCount(url401)===1&&!(await $('view').isVisible())&&await $('csv').isDisabled()&&await $('login').isVisible()&&(await $('status').innerText()).includes('La sesión venció')&&closeQueries.length+fiscalQueries.length===before401Reads,label+': actual HTTP401 retires pending URL, review and access before any close/fiscal GET');
  check(await fireTimer(after401.timers-1)===true&&await revokedCount(url401)===1,label+': late timer after HTTP401 never revokes twice');
  await $('access').click();await idle();await consult();
  await downloadCsv();const afterB=await urlState(),urlB=afterB.created.at(-1);fixture.details[0].stateVersion='c'.repeat(64);await $('csv').click();await idle();
  check((await $('status').innerText()).includes('Cambió la fuente')&&await revokedCount(urlB)===1&&await $('view').isVisible(),label+': replacing the review by a new proof retires the pending URL once and keeps the fresh review');
  check(await fireTimer(afterB.timers-1)===true&&await revokedCount(urlB)===1,label+': the late timer after a proof replacement does not revoke twice');
  await downloadCsv();await downloadCsv();const afterCD=await urlState(),[urlC,urlD]=afterCD.created.slice(-2);check(urlC!==urlD&&await revokedCount(urlC)===0&&await revokedCount(urlD)===0,label+': two rapid downloads keep two distinct pending URLs');
  check(await fireTimer(afterCD.timers-2)===true&&await revokedCount(urlC)===1&&await revokedCount(urlD)===0,label+': the first timer revokes only its own URL');
  check(await fireTimer(afterCD.timers-1)===true&&await revokedCount(urlD)===1&&await revokedCount(urlC)===1,label+': the second timer revokes only the newer URL, once');
  await downloadCsv();const afterE=await urlState(),urlE=afterE.created.at(-1);const driftReadBefore=fiscalReads;fiscalDriftStart=fiscalReads;fiscalDrift=true;await $('csv').click();await idle();fiscalDrift=false;check(fiscalReads-driftReadBefore===2,label+': changed fiscal census is exercised on the second complete GET');
  check(await revokedCount(urlE)===1&&!(await $('view').isVisible())&&await fireTimer(afterE.timers-1)===true&&await revokedCount(urlE)===1,label+': a changed fiscal census during download retires the pending URL once, without a second revocation from its timer');
  await consult();
  check(await page.locator('.own-f931 button:visible, .own-f931 select:visible').evaluateAll(nodes=>nodes.every(n=>n.getBoundingClientRect().height>=43)),label+': touch controls at least44px');
  check(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),label+': no horizontal overflow');
  await page.screenshot({path:path.join(output,label+'.png'),fullPage:false});
  allowed=false;await page.evaluate(()=>document.dispatchEvent(new CustomEvent('municontrol:capabilities-ready')));await idle();check(!(await $('view').isVisible())&&await $('csv').isDisabled(),label+': permission revocation clears sensitive review and download');
  allowed=true;
  const restorationTraffic=[],watch=request=>{const u=new URL(request.url());if(u.pathname.startsWith('/api/'))restorationTraffic.push({origin:u.origin,path:u.pathname,method:request.method()});},beforeRestoreWrites=writes.length;
  page.on('request',watch);
  try{
   const fresh=await page.evaluate(async()=>{const r=await fetch('/api/internal-auth',{method:'GET',credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!r.ok)throw Error('QA_F931_GLOBAL_SESSION_HTTP_REQUIRED');return r.json();});
   assert.equal(fresh.ok,true);assert.equal(fresh.authenticated,true);assert.equal(fresh.sessionVersion,2);assert.equal(fresh.user.id,'f931-synthetic-user');assert.equal(fresh.user.email,'f931-qa@example.invalid');assert.equal(fresh.access.context,'tenant');assert.equal(fresh.access.tenant.id,'10000000-0000-4000-8000-000000009991');assert.ok(Date.parse(fresh.expiresAt)>Date.now());assert.ok(Array.isArray(fresh.access.tenantCapabilities));assert.deepEqual([...fresh.access.tenantCapabilities].sort(),[...pageCaps].sort());assert.deepEqual(fresh.access.platformCapabilities,[]);assert.deepEqual(fresh.access.platformRoles,[]);
   await page.evaluate(access=>document.dispatchEvent(new CustomEvent('municontrol:capabilities-ready',{detail:access})),fresh.access);await idle();
   check(restorationTraffic.length>0&&restorationTraffic.every(r=>r.origin===origin&&r.path==='/api/internal-auth'&&r.method==='GET')&&writes.length===beforeRestoreWrites,label+': verified global fixture recovery makes only auth GETs and no fiscal query or write');
  }finally{page.off('request',watch);}
  await populate();
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});((p)=>{document.dispatchEvent(new Event('visibilitychange'));if(!p)return;if(document.hidden){if(!p.busy())p.configure({hiddenMs:0});}else{p.reload();p.configure({hiddenMs:900000});}})(window.MuniControlPagePrivacy);});
  check(!(await $('view').isVisible())&&await $('csv').isDisabled()&&await $('period').inputValue()==='',label+': hidden page clears values and download');
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});((p)=>{document.dispatchEvent(new Event('visibilitychange'));if(!p)return;if(document.hidden){if(!p.busy())p.configure({hiddenMs:0});}else{p.reload();p.configure({hiddenMs:900000});}})(window.MuniControlPagePrivacy);});await idle();check(!(await $('access').isVisible()),label+': returning to the page re-verifies access by itself (no manual click)');corrupt=true;await populate();check(!(await $('view').isVisible())&&await $('csv').isDisabled(),label+': invalid source hash blocks entire preparation');
  check(await page.evaluate(()=>!Object.keys(localStorage).some(k=>/f931/i.test(k))),label+': no F931 localStorage state');
  corrupt=false;await populate();await downloadCsv();const afterHide=await urlState(),urlHide=afterHide.created.at(-1);
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  check(await revokedCount(urlHide)===1&&!(await $('view').isVisible())&&await $('csv').isDisabled(),label+': pagehide before the timer retires the pending URL exactly once');
  check(await fireTimer(afterHide.timers-1)===true&&await revokedCount(urlHide)===1,label+': the late timer after pagehide does not revoke twice');
 }finally{await context.close();}
}
try{
 await inspectLegacy({width:1440,height:1000},'fullshell-narrow-route',{shellAdmitted:false});
 await inspectLegacy({width:1440,height:1000},'legacy-desktop');
 await inspectLegacy({width:390,height:844},'legacy-mobile');
 await inspectLegacy({width:320,height:812},'legacy-mobile320');
 const active=await verifyOwnF931DefaultActiveBrowser({browser,origin,root,output,check,errors,writes,downloads});
 assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);check(true,'read-only synthetic transport; no writes or browser pageerrors');
 const scopes={legacyComponent:checks.filter(c=>c.startsWith('legacy-')).length,fullShellAdmission:checks.filter(c=>c.startsWith('fullshell-narrow-route:')).length,defaultActiveFullShell:checks.filter(c=>c.startsWith('active-')).length,commonTransport:1};
 fs.writeFileSync(path.join(output,'result.json'),JSON.stringify({ok:true,scope:'built default-active /nomina shell plus separately labelled explicit legacy component; synthetic GET transport only, no real SQL/SDK/session/municipal acceptance',checks:checks.length,scopes,active,proofs:checks,errors,writes},null,2)+'\n');console.log(JSON.stringify({ok:true,checks:checks.length,scopes,output}));
}finally{await browser.close();}

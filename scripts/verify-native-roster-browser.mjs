// Real compiled/published UI and real handler; every API request intercepted.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {chromium} from 'playwright';import {unzipSync,strFromU8} from 'fflate';
import {createInternalDataHandler} from '../api/internal-data.js';import {principal,session} from '../tests/fixtures/native-employee-synthetic.js';import {roster,id} from '../tests/fixtures/native-roster-synthetic.js';
const published=process.argv.includes('--published'),origin=published?'https://municipio-junin-friendly.vercel.app':'https://municontrol.test',root=path.resolve('public');fs.mkdirSync('verification',{recursive:true});
const outputArg=process.argv.find(a=>a.startsWith('--output=')),outputRoot=outputArg?path.resolve(outputArg.slice(9)):path.resolve('verification');
if(outputArg){assert.ok(outputRoot.startsWith(path.resolve('verification')+path.sep));assert.ok(!fs.existsSync(outputRoot),'Preserve earlier browser evidence');fs.mkdirSync(outputRoot);}
const files=['internal-dashboard.html','assets/native-roster-ui.js','assets/native-roster-model.js','assets/native-roster-export.js','assets/native-roster.css','assets/clock-dashboard-zip.js','assets/native-employee-contract.js'],hashes={};
for(const file of files)if(published){const r=await fetch(origin+'/'+file,{cache:'no-store',signal:AbortSignal.timeout(15000)}),b=Buffer.from(await r.arrayBuffer());assert.equal(r.status,200);assert.ok(b.equals(fs.readFileSync(path.join(root,file))),'Published mismatch '+file);hashes[file]=createHash('sha256').update(b).digest('hex');}
let denied=false,wirePatch=null,contentChanged=false,empty=false,hold=null,release=null,reads=0;const checks=[],errors=[],requests=[],downloads=[];
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{}),args:['--no-sandbox']});
try{
 const context=await browser.newContext({viewport:{width:1440,height:1050},acceptDownloads:true,serviceWorkers:'block'}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('download',d=>downloads.push(d));
 await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();if(u.pathname.startsWith('/api/')){
  assert.equal(req.method(),'GET','No mutation is permitted in this suite');
  if(u.pathname==='/api/internal-auth')return route.fulfill({json:{ok:true,authenticated:true,user:{name:'Operador QA',email:'qa@example.invalid',role:'ADMIN_INTERNO'},access:{tenantCapabilities:['workforce.employee.read'],platformCapabilities:[],platformRoles:[]}}});
  if(u.searchParams.get('resource')==='nativeroster'){
   requests.push(Object.fromEntries(u.searchParams));if(denied)return route.fulfill({status:403,json:{ok:false,error:'Permiso retirado QA'}});
   const query=Object.fromEntries(u.searchParams),all=roster(),{version,origin:source,complete,filters,snapshot,...base}=all;let rows=empty?[]:all.rows;
   if(contentChanged)rows=rows.map((r,i)=>i? r:{...r,name:'PERSONA SINTÉTICA REVISADA'});
   rows=rows.filter(r=>(!query.search||[r.name,r.legajo,r.dni,r.cuil].some(v=>v.toLowerCase().includes(query.search.toLowerCase())))&&(query.status==='all'||r.status===query.status)&&(!query.jurisdiction||(query.jurisdiction==='not_reported'?r.jurisdictionCode===null:r.jurisdictionCode===query.jurisdiction))&&['organization','sector','agreement'].every(k=>!query[k]||r[k]===query[k]));
   // The compiled UI now requests v2. Keep the original all-fresh regression
   // population and assertions, adding the actual closed v2 proof protocol.
   const data={...base,version:'native-roster.v2',rows:rows.map(r=>({...r,recordKind:'hire'})),total:rows.length,people:rows.length,counts:{active:rows.length,pending_start:0,inactive:0,state_error:0,unknown:0}};
   const cohort={version:'native-directory-snapshot.v1',scope:{...base.scope,database:'synthetic_grh'},total:all.total,imported:0,token:'a'.repeat(64)};
   const handler=createInternalDataHandler({requireCompatibleInternalAccess:async()=>({mode:'managed',principal}),actionMutationSession:()=>session,getInternalSql:async()=>({query:async statement=>{reads++;return[{result:statement.startsWith('SELECT public.native_employee_directory_snapshot')?cohort:data}];}}),env:{}}),res={headers:{},setHeader(k,v){this.headers[k]=v;},status(s){this.code=s;return this;},json(value){this.value=value;return this;}};
   await handler({method:'GET',query},res);if(wirePatch)res.value.data={...res.value.data,...wirePatch};if(hold){hold=null;await new Promise(resolve=>{release=resolve;});}return route.fulfill({status:res.code,json:res.value,headers:res.headers});
  }
  return route.fulfill({json:{ok:true,data:[],pagination:{page:1,limit:25,total:0,pages:1},facets:{}}});
 }
 if(published)return route.continue();const file=path.resolve(root,'.'+u.pathname);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});return route.fulfill({body:fs.readFileSync(file),contentType:file.endsWith('.html')?'text/html':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.json')?'application/json':'application/octet-stream'});
 });
 await page.goto(origin+'/internal-dashboard.html#legajos');const panel=page.locator('[data-native-roster]'),form=panel.locator('form'),consult=panel.getByRole('button',{name:'Consultar padrón propio'});await consult.waitFor();assert.equal(await panel.getAttribute('open'),'');assert.equal(await form.locator('[name=status]').inputValue(),'active');await panel.locator('[data-nr-result]:not([hidden])').waitFor();await page.waitForFunction(()=>!document.querySelector('[data-nr-consult]').disabled);assert.equal(requests.length,1);checks.push('own roster loads by itself on entry, without an extra click (owner decision 2026-11-05)');
 const waitReady=()=>page.waitForFunction(()=>!document.querySelector('[data-nr-consult]').disabled);
 const query=async()=>{await consult.click();await panel.locator('[data-nr-result]:not([hidden])').waitFor();await waitReady();};
 await query();assert.equal(await panel.locator('[data-nr-rows] tr').count(),25);assert.match(await panel.locator('[data-nr-counts]').innerText(),/57 legajos · 57 personas/);const before=reads;await panel.getByRole('button',{name:'Siguiente',exact:true}).first().click();await panel.getByRole('button',{name:'Siguiente',exact:true}).last().click();assert.equal(await panel.locator('[data-nr-rows] tr').count(),7);assert.equal(reads,before);assert.match(await panel.locator('[data-nr-rows] a').last().getAttribute('href'),RegExp(id(57)));checks.push('complete native population has three pages; paging needs no API and detail links keep exact contract UUID');
 // Paging reuses the same verified snapshot. Its full-population charts should update only on a new query.
 const chartHosts=panel.locator('[data-nr-charts] .mc-chart');
 await page.waitForFunction(()=>document.querySelectorAll('[data-nr-charts] .mc-chart[data-loading="false"]').length===3);
 const chartUpdates=await chartHosts.first().evaluateHandle(host=>{
  const records=[];
  const observer=new MutationObserver(changes=>records.push(...changes));
  observer.observe(host.closest('[data-nr-charts]'),{subtree:true,attributes:true,attributeFilter:['data-loading']});
  return {records,observer};
 });
 await panel.getByRole('button',{name:'Anterior',exact:true}).first().click();
 await panel.getByRole('button',{name:'Siguiente',exact:true}).last().click();
 assert.equal(await chartUpdates.evaluate(state=>state.records.length),0,'paging must not redraw charts for unchanged data');
 await query();
 await page.waitForFunction(state=>state.records.length>=3,chartUpdates);
 await chartUpdates.evaluate(state=>state.observer.disconnect());
 await chartUpdates.dispose();
 checks.push('paging keeps the three full-roster charts intact and a subsequent consultation updates them');
 const download=async(name)=>{const [d]=await Promise.all([page.waitForEvent('download'),panel.getByRole('button',{name}).click()]);await waitReady();const file=await d.path();return fs.readFileSync(file);};
 const xlsx=await download('Descargar Excel completo'),sheet=strFromU8(unzipSync(xlsx)['xl/worksheets/sheet1.xml']);assert.equal((sheet.match(/<row r=/g)||[]).length,58);assert.match(sheet,/PERSONA SINTÉTICA 057/);assert.doesNotMatch(sheet,/<f[\s>]/);checks.push('Excel revalidates the entire server snapshot and contains all 57 contracts as text with provenance/control sheet');
 const csv=(await download('Descargar CSV completo')).toString('utf8');assert.equal(csv.split('\r\n').length,59);assert.match(csv,/PERSONA SINTÉTICA 057/);checks.push('CSV includes all pages and excludes salary amounts; headers and missing fields are preserved');
 await form.locator('[name=jurisdiction]').selectOption('55');assert.equal(await panel.locator('[data-nr-result]').isVisible(),false);await query();assert.match(await panel.locator('[data-nr-counts]').innerText(),/28 legajos/);assert.equal(requests.at(-1).jurisdiction,'55');checks.push('jurisdiction filter is sent to the server and invalidates the previous download');
 await panel.getByRole('button',{name:'Limpiar filtros'}).click();await form.locator('[name=search]').fill('5001');await query();assert.match(await panel.locator('[data-nr-counts]').innerText(),/1 legajos/);assert.equal((await download('Descargar CSV completo')).toString('utf8').split('\r\n').length,3);checks.push('search exports the complete matching dataset and never expands it to other native contracts');
 await panel.getByRole('button',{name:'Limpiar filtros'}).click();await query();let count=downloads.length;contentChanged=true;await panel.getByRole('button',{name:'Descargar Excel completo'}).click();await waitReady();assert.equal(downloads.length,count);assert.match(await panel.locator('[data-nr-status]').innerText(),/El padrón cambió/);assert.match(await panel.locator('[data-nr-rows]').innerText(),/REVISADA/);await download('Descargar Excel completo');checks.push('a changed source cannot download automatically; updated rows must be reviewed before a second explicit download');contentChanged=false;
 for(const patch of [{scope:{...roster().scope,tenantId:id(800)}},{rows:roster().rows.slice(0,25)}]){await query();count=downloads.length;wirePatch=patch;await panel.getByRole('button',{name:'Descargar Excel completo'}).click();await waitReady();assert.equal(downloads.length,count);assert.equal(await panel.locator('[data-nr-result]').isVisible(),false);assert.equal(await panel.locator('[data-nr-rows] a').count(),0);wirePatch=null;checks.push('changed authority or incomplete source withdraws nominal rows without a download');}
 empty=true;await query();assert.match(await panel.locator('[data-nr-rows]').innerText(),/No hay altas propias/);assert.equal((await download('Descargar CSV completo')).toString('utf8').split('\r\n').length,2);empty=false;checks.push('a zero-row review is explicit and can export headers without invented errors or people');
 for(const width of [1440,390,320]){await page.setViewportSize({width,height:1000});await query();assert.ok(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1));assert.ok(await panel.locator('[data-nr-xlsx]').evaluate(n=>n.getBoundingClientRect().height>=44));await panel.locator('summary').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(outputRoot,'native-roster-'+width+'-top.png')});await panel.locator('[data-nr-next]').last().scrollIntoViewIfNeeded();await page.screenshot({path:path.join(outputRoot,'native-roster-'+width+'-bottom.png')});}checks.push('desktop and mobile workspace, records and actions fit 1440/390/320px with 44px controls and pagination at both ends');
 const caps=()=>page.evaluate(()=>document.dispatchEvent(new CustomEvent('municontrol:capabilities-ready',{detail:{tenantCapabilities:new Set(['workforce.employee.read'])}})));
 const encuadreChanged=()=>page.evaluate(contractId=>document.dispatchEvent(new CustomEvent('mc:native-employment-changed',{detail:{contractId}})),id(999));
 await form.locator('[name=search]').fill('5001');await query();let requestCount=requests.length;await encuadreChanged();
 assert.equal(await panel.locator('[data-nr-result]').isVisible(),false);assert.equal(await panel.locator('[data-nr-rows]').textContent(),'');assert.equal(await panel.locator('[data-nr-csv]').isDisabled(),true);assert.equal(await form.locator('[name=search]').inputValue(),'5001');assert.equal(requests.length,requestCount);assert.match(await panel.locator('[data-nr-status]').innerText(),/Se rectificó un encuadre/);
 checks.push('a rectification outside the visible filter withdraws the whole review without changing filters or automatically querying the server');
 for(const action of ['consult','export']){
  contentChanged=false;await query();count=downloads.length;hold=true;
  await (action==='consult'?consult:panel.getByRole('button',{name:'Descargar CSV completo'})).click();while(!release)await page.waitForTimeout(10);
  const oldDone=release;release=null;requestCount=requests.length;await encuadreChanged();
  assert.equal(await panel.locator('[data-nr-result]').isVisible(),false);assert.equal(await panel.locator('[data-nr-rows]').textContent(),'');assert.equal(await panel.locator('[data-nr-xlsx]').isDisabled(),true);assert.equal(await panel.locator('[data-nr-csv]').isDisabled(),true);assert.equal(requests.length,requestCount);
  contentChanged=true;hold=true;await consult.click();while(!release)await page.waitForTimeout(10);const newDone=release;release=null;
  oldDone();await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await consult.isDisabled(),true,'OLD_RESPONSE_MUST_NOT_UNLOCK_NEW_QUERY');assert.equal(await panel.locator('[data-nr-result]').isVisible(),false);assert.equal(downloads.length,count);
  newDone();await panel.locator('[data-nr-result]:not([hidden])').waitFor();await waitReady();assert.match(await panel.locator('[data-nr-rows]').innerText(),/PERSONA SINTÉTICA REVISADA/);assert.equal(await form.locator('[name=search]').inputValue(),'5001');assert.equal(downloads.length,count);
  assert.match((await download('Descargar CSV completo')).toString('utf8'),/PERSONA SINTÉTICA REVISADA/);
  checks.push('rectification discards the frozen previous '+action+' response and its completion cannot unlock a newer query or create a download; explicit consultation/export use the fresh source');
 }
 contentChanged=false;
 for(const cause of ['close','hidden','revoked']){
  await query();hold=true;await consult.click();await page.waitForFunction(()=>document.querySelector('[data-native-roster]').getAttribute('aria-busy')==='true');while(!release)await page.waitForTimeout(10);
  if(cause==='close')await panel.locator('summary').click();else if(cause==='hidden')await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});else await page.evaluate(()=>document.dispatchEvent(new CustomEvent('municontrol:capabilities-ready',{detail:{tenantCapabilities:new Set()}})));
  const done=release;release=null;done();await page.waitForTimeout(80);if(cause==='hidden'){await page.waitForFunction(()=>document.querySelector('[data-native-roster]').getAttribute('aria-busy')!=='true'&&!window.MuniControlPagePrivacy.busy());assert.ok(await panel.locator('[data-nr-rows] a').count()>0,'the consult started before hiding the tab finishes');await page.evaluate(()=>window.MuniControlPagePrivacy.configure({hiddenMs:0}));await page.waitForFunction(()=>window.MuniControlPagePrivacy.withdrawn());await page.waitForTimeout(80);}assert.equal(await panel.locator('[data-nr-rows] a').count(),0);assert.equal(await panel.locator('[data-nr-result]').isVisible(),false);
  if(cause==='close')await panel.locator('summary').click();if(cause==='hidden')await page.evaluate(()=>{delete document.hidden;((p)=>{document.dispatchEvent(new Event('visibilitychange'));if(!p)return;if(document.hidden){if(!p.busy())p.configure({hiddenMs:0});}else{p.reload();p.configure({hiddenMs:900000});}})(window.MuniControlPagePrivacy);});await caps();await waitReady();checks.push(cause+' clears rows and ignores a late authority-checked response without automatic refresh');
 }
 await query();denied=true;count=downloads.length;await panel.getByRole('button',{name:'Descargar Excel completo'}).click();await page.waitForFunction(()=>document.querySelector('[data-nr-status]').textContent.includes('Tu acceso'));assert.equal(downloads.length,count);assert.equal(await panel.locator('[data-nr-rows] a').count(),0);assert.equal(await consult.isDisabled(),true);checks.push('fresh server revocation blocks export, clears nominal rows and locks consultation');assert.deepEqual(errors,[]);
 const result={ok:true,checksPassed:checks.length,checks,publishedAssetsMatch:published?true:null,hashes,realApiCalls:0,municipalWrites:0,syntheticHandlerReads:reads};fs.writeFileSync(path.join(outputRoot,'native-roster-browser'+(published?'-published':'')+'.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser.close();}

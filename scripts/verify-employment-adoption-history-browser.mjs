// Built UI and real detail/API adapter. All SQL, IAM and sources are synthetic.
// No municipal/provider request or database write is permitted by this runner.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {chromium} from 'playwright';
import {createInternalDataHandler} from '../api/internal-data.js';
import {row,proof,related,historySql,binding,principal,session,CONTRACT} from '../tests/fixtures/employment-adoption-history-synthetic.js';
const origin='http://127.0.0.1:4328',root=path.resolve('public');
const outputOptions=process.argv.slice(2);
assert.ok(outputOptions.length<=1&&outputOptions.every(arg=>arg.startsWith('--output=')),'Only one --output=verification/<fresh path> is supported');
const outputRelative=outputOptions[0]?.slice(9)??'verification/adoption-history-browser-20261006';
const outputRepo=fs.realpathSync(new URL('../',import.meta.url));
assert.ok(/^verification\/(?:[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9_-])?\/)*[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9_-])?$/.test(outputRelative),'--output must be verification/<fresh relative path>');
const outputParts=outputRelative.split('/');
assert.ok(outputParts.every(part=>!(/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(part))),'Windows device names are not output directories');
let outputParent=outputRepo;
const outputWithin=p=>{const relative=path.relative(outputRepo,fs.realpathSync(p));assert.ok(relative!==''&&!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep),'Output escapes repository');};
for(const part of outputParts.slice(0,-1)){
 const next=path.join(outputParent,part);let entry;
 try{entry=fs.lstatSync(next);}catch(error){if(error.code!=='ENOENT')throw error;}
 if(entry)assert.ok(entry.isDirectory()&&!entry.isSymbolicLink(),'Output parent must be a regular directory, without symlinks');
 else fs.mkdirSync(next);
 const current=fs.lstatSync(next);assert.ok(current.isDirectory()&&!current.isSymbolicLink(),'Output parent cannot be replaced with a symlink');outputWithin(next);outputParent=next;
}
const out=path.join(outputParent,outputParts.at(-1));let previousOutput;
try{previousOutput=fs.lstatSync(out);}catch(error){if(error.code!=='ENOENT')throw error;}
assert.equal(previousOutput,undefined,'Preserve prior browser evidence: output already exists');
fs.mkdirSync(out);
assert.ok(fs.lstatSync(out).isDirectory()&&!fs.lstatSync(out).isSymbolicLink(),'Output must be a fresh regular directory');outputWithin(out);
const checks=[],errors=[],requests=[],detailReads=[];let mode='adopted',caps=['workforce.employee.read'];
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},json(v){this.body=v;return this;}});
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});let observedPage;
try{
 const context=await browser.newContext({viewport:{width:1440,height:1000},serviceWorkers:'block'});
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();requests.push({method:req.method(),path:u.pathname});assert.equal(req.method(),'GET','This read feature must never issue a write');
  if(u.pathname==='/api/internal-auth')return route.fulfill({json:{ok:true,authenticated:true,user:{name:'Operador sintético QA',email:session.email,role:'ADMIN_INTERNO'},access:{tenantCapabilities:caps,platformCapabilities:[],platformRoles:[]}}});
  if(u.pathname.startsWith('/api/')){
   const query=Object.fromEntries(u.searchParams);
   if(query.resource==='employee'){
    const detail=row(),relations=related();
    if(mode==='capped'){relations.counts[0].absenceTotal=57;relations.absences=Array.from({length:25},(_,i)=>({...relations.absences[0],comentario:'Antecedente sintético '+i}));relations.counts[0].movementTotal=31;relations.movements=Array.from({length:20},(_,i)=>({...relations.movements[0],sourceId:String(i)}));}
    const sql=historySql({detail,relations,sourceRows:[],onProof:n=>mode==='changed'&&n===2?Error('EMPLOYMENT_ADOPTION_HISTORY_SOURCE_CHANGED'):mode==='revoked'&&n===2?Error('NATIVE_EMPLOYEE_FORBIDDEN'):null});
    const res=response(),handler=createInternalDataHandler({env:{FRIENDLY_GRH_SOURCE_DATABASE:binding.database,FRIENDLY_GRH_COMPANY_ID:'101'},requireCompatibleInternalAccess:async(_req,response)=>{if(!caps.includes('workforce.employee.read')){response.status(403).json({ok:false,code:'FORBIDDEN',error:'Acceso sintético retirado'});return null;}return{mode:'managed',principal:{...principal,tenant:{...principal.tenant,effectiveCapabilities:caps}}};},actionMutationSession:()=>session,getInternalSql:async()=>sql,getActionCenterSql:async()=>sql,reportReadFailure:()=>{}});
    await handler({method:'GET',query},res);detailReads.push({mode,status:res.code,calls:sql.calls.map(c=>c.statement),proofReads:sql.proofReads});return route.fulfill({status:res.code,json:res.body,headers:res.headers});
   }
   if(query.resource==='employees')return route.fulfill({json:{ok:true,data:[{...row(),organizacion:'Sector sintético',sector:'Repartición sintética'}],pagination:{page:1,limit:25,total:1,pages:1},facets:{sectors:[],organizations:[],agreements:[]}}});
   if(query.resource==='summary')return route.fulfill({json:{ok:true,source:{name:'Fuente sintética',cutoff:proof().history.cutoff},workforce:{historicalRecords:1,active:0,inactive:0,sectors:[]},absence:{totalEvents:2,yearly:[]},related:{leaveRecords:1,familyRecords:1},catalogs:{sectors:1,categories:1,unions:1,agreements:1},quality:{flags:{},importedCounts:{}}}});
   return route.fulfill({status:503,json:{ok:false,error:'Consulta operativa fuera del alcance de esta prueba de antecedentes.'}});
  }
  const pagePath=u.pathname==='/personal'?'/internal-dashboard.html':decodeURIComponent(u.pathname),file=path.resolve(root,'.'+pagePath);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});const types={'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};return route.fulfill({body:fs.readFileSync(file),contentType:types[path.extname(file)]||'application/octet-stream'});
 });
 const page=await context.newPage();observedPage=page;page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/personal#legajos');
 // The complementary directory loads when its real entry «Antecedentes» is opened (owner decision ce7eb9cc).
 {const entry=page.locator('#employeeHistory');if(!await entry.evaluate(n=>n.open))await entry.locator('summary').first().click();}
 const open=async()=>{await page.locator('#employeeRows').getByRole('button',{name:'Ver ficha',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#dialogBody').getAttribute('aria-busy')==='false');};
 await open();const dialog=page.locator('#employeeDialog'),history=dialog.locator('[data-adopted-history]');await history.waitFor();
 assert.match(await page.locator('#dialogSubtitle').innerText(),/Registro municipal con antecedentes migrados/);assert.match(await history.innerText(),/sólo consulta|no actualizan/);assert.equal(await history.locator('.timeline').first().locator('li').count(),3);assert.match(await history.innerText(),/historico@example.invalid/);assert.match(await dialog.innerText(),/Documento de adopción/i);assert.equal(await dialog.locator('.employee-quick-actions').count(),0);assert.equal(await history.getByRole('button').count(),0);
 await dialog.getByText('Consultar familiares del respaldo GRH',{exact:true}).click();assert.match(await dialog.innerText(),/FAMILIAR HISTÓRICO SINTÉTICO/);assert.match(await dialog.innerText(),/independiente del registro de hijos y certificados/);assert.equal(await history.getByText('Sin clasificación',{exact:true}).getAttribute('class'),'state-pill unknown');assert.doesNotMatch(await history.innerText(),/Unknown/);checks.push('actual adopted detail preserves history, families and provenance; unknown status is Spanish and never styled active');
 const index=dialog.getByRole('navigation',{name:'Navegación de la ficha'});await index.waitFor();const choices=await index.locator('option').allTextContents();assert.ok(choices.includes('Antecedentes migrados · sólo consulta'));await index.getByRole('combobox',{name:'Ir a una sección'}).selectOption({label:'Antecedentes migrados · sólo consulta'});await index.getByRole('button',{name:'Ir a la sección',exact:true}).click();assert.equal(await page.evaluate(()=>document.activeElement?.textContent),'Antecedentes migrados · sólo consulta');checks.push('history is reachable through accessible keyboard sheet navigation');
 for(const width of [1440,390,320]){await page.setViewportSize({width,height:width===1440?1000:844});await history.scrollIntoViewIfNeeded();assert.ok(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1),'Dialog must fit '+width);await dialog.screenshot({path:path.join(out,'history-'+width+'.png')});}checks.push('desktop, 390 and 320px detail fits without horizontal overflow');
 await page.keyboard.press('Escape');mode='capped';await open();await history.waitFor();const counts=await history.locator('.detail-count').allTextContents();assert.match(counts[0],/57/);assert.match(counts[0],/Recibidos: 25/);assert.match(counts[3],/31/);assert.match(counts[3],/Recibidos: 20/);assert.match(await history.innerText(),/no representa el historial completo/);await dialog.screenshot({path:path.join(out,'capped-320.png')});checks.push('existing relation limits show original totals, received counts and an explicit incomplete warning');
 const storage=await page.evaluate(()=>({local:JSON.stringify({...localStorage}),session:JSON.stringify({...sessionStorage})}));assert.doesNotMatch(JSON.stringify(storage),/PERSONA SINTÉTICA|99999990|historico@example|FAMILIAR HISTÓRICO/);checks.push('no synthetic nominal history is persisted in browser storage');
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});((p)=>{document.dispatchEvent(new Event('visibilitychange'));if(!p)return;if(document.hidden){if(!p.busy())p.configure({hiddenMs:0});}else{p.reload();p.configure({hiddenMs:900000});}})(window.MuniControlPagePrivacy);delete document.hidden;});assert.equal(await dialog.isVisible(),false);assert.equal(await page.locator('#dialogBody').textContent(),'');checks.push('hiding the page aborts, closes and removes the private detail');
 assert.equal(await page.locator('#employeeRows [data-legajo]').count(),0);await page.locator('#employeeRows').getByRole('button',{name:'Volver a consultar',exact:true}).click();await page.waitForFunction(()=>{const wrap=document.querySelector('#employeeTableWrap'),rows=document.querySelector('#employeeRows');return wrap?.getAttribute('aria-busy')==='false'&&!!rows?.querySelector('[data-legajo]')&&[...rows.querySelectorAll('button')].some(button=>button.textContent.trim()==='Ver ficha');});
 mode='changed';await open();assert.equal(await history.count(),0);assert.match(await dialog.innerText(),/Cambió la fuente/);checks.push('changed source during real handler read delivers an actionable error and no stale history');await page.keyboard.press('Escape');
 mode='revoked';await open();assert.equal(await history.count(),0);assert.doesNotMatch(await dialog.innerText(),/FAMILIAR HISTÓRICO SINTÉTICO|historico@example/);checks.push('server-side revocation after relation reads suppresses all private detail');await page.keyboard.press('Escape');
 mode='adopted';await open();await history.waitFor();caps=[];await page.evaluate(()=>document.dispatchEvent(new CustomEvent('municontrol:capabilities-ready',{detail:{tenantCapabilities:new Set()}})));assert.equal(await dialog.isVisible(),false);assert.equal(await page.locator('#dialogBody').textContent(),'');checks.push('withdrawn read capability closes and removes the loaded private detail');
 assert.equal(requests.some(r=>r.method!=='GET'),false);assert.equal(errors.length,0,JSON.stringify(errors));assert.ok(detailReads.filter(r=>r.status===200).every(r=>r.proofReads===2));
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({ok:true,checks,errors,detailReads:detailReads.map(({mode,status,proofReads})=>({mode,status,proofReads})),writes:0,api:'real createInternalDataHandler/employee/readAdoptionHistory',sql:'synthetic adapter; real SQL separately PG17/18',operatorAcceptance:false,published:false},null,2));console.log(JSON.stringify({ok:true,checks:checks.length,writes:0,errors}));
}catch(error){if(observedPage)await observedPage.screenshot({path:path.join(out,'failure.png')}).catch(()=>{});fs.writeFileSync(path.join(out,'failure.json'),JSON.stringify({error:error.message,stack:error.stack,checks,errors,detailReads:detailReads.map(({mode,status,proofReads})=>({mode,status,proofReads}))},null,2));throw error;}finally{await browser.close();}

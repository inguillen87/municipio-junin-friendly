// Isolated source-panel browser QA of the bank output for a whole period emitted in parts («Mes entero»), over explicit
// fictional HTTP fixtures only. No SQL, provider, user profile, real account or municipal write. The same 35 invented
// payslips are served once as a single emission and once as three emissions by exact contracts; the files downloaded
// from the real panel must be the files the model builds for the single emission.
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import assert from 'node:assert/strict';
import {launchOwnSyntheticBrowser} from './lib/own-synthetic-browser.mjs';
import {bankOutputFixture} from '../tests/fixtures/own-bank-output-synthetic.js';import {syntheticCbu} from '../tests/fixtures/own-bank-accounts-synthetic.js';
import {uid,hash} from '../tests/fixtures/own-payroll-program-synthetic.js';
import {ownRunHash} from '../lib/internal-own-payroll-run.js';
import {BANK_OUTPUT_READ,prepareBankOutput,createBankOutputTxt} from '../assets/own-bank-output-model.js';
import {prepareCredicoopOutput,createCredicoopTxt} from '../assets/own-bank-output-credicoop.js';
const root=path.resolve(import.meta.dirname,'..'),args=process.argv.slice(2);assert.equal(args.length,1);assert.match(args[0],/^--output=verification\/[A-Za-z0-9_.-]+$/);
const output=path.join(root,args[0].slice(9));assert.equal(fs.existsSync(output),false);fs.mkdirSync(output,{recursive:true});
const COUNT=35,tenantId=uid(700),requests=[],checks=[],errors=[],egress=[];
const f=bankOutputFixture(COUNT);
// Credicoop needs Credicoop destinations; the BNA scope «all» accepts them too.
for(const[i,a]of f.accounts.configuration.definition.accounts.entries()){a.cbu=syntheticCbu('1910001',String(i+1).padStart(13,'0'));a.accountType='CA';a.accountNumber='001-'+String(i+1).padStart(6,'0')+'-7';}
// The single emission of the sample split into emissions by exact contracts, as «Mes entero» keeps them.
function split(sizes){
 const batches=[];let offset=0;
 for(const [index,size] of sizes.entries()){
  const records=f.batch.snapshot.records.slice(offset,offset+size);offset+=size;
  const batch=structuredClone(f.batch);batch.id=uid(6000+index);batch.preparedAt='2026-10-05T15:0'+index+':00Z';batch.review={...batch.review,id:uid(6100+index)};
  Object.assign(batch.snapshot,{version:'own-receipt-snapshot.v2',identityBasis:'owned_registration_verified_at_capture',params:{...batch.snapshot.params,contracts:records.map(r=>r.contractId).sort()},records:structuredClone(records),recordCount:records.length,conceptCount:records.reduce((n,r)=>n+r.concepts.length,0),sources:[{...batch.snapshot.sources[0],selectedCount:records.length}]});
  batch.snapshotSha256=ownRunHash(batch.snapshot);batches.push(batch);
 }
 return batches;
}
const all=split([15,15,5]);let served=all;
const close=f.closes[0],period=f.batch.snapshot.params.period;
const month=()=>({version:'own-receipt-month.v1',scopeVersion:hash('a'),period,closes:[{id:f.batch.snapshot.sources[0].id,type:f.batch.snapshot.sources[0].type,snapshotSha256:close.snapshotSha256,employeeCount:COUNT,employees:f.batch.snapshot.records.map(r=>({contractId:r.contractId,employeeNumber:r.employeeNumber,agreementCode:r.agreementCode,departmentCode:r.departmentCode}))}],
 emissions:served.map(b=>({id:b.id,preparedAt:b.preparedAt,preparedBy:b.preparedBy,state:b.state,sourceCurrent:b.sourceCurrent,snapshotSha256:b.snapshotSha256,sourceVersion:b.snapshot.sourceVersion,params:structuredClone(b.snapshot.params),recordCount:b.snapshot.recordCount,conceptCount:b.snapshot.conceptCount,records:b.snapshot.records.map(r=>({sourceGroupId:r.sourceGroupId,contractId:r.contractId})),review:structuredClone(b.review),permissions:{...b.permissions}}))});
const csp="default-src 'self';script-src 'self' 'unsafe-inline';style-src 'self' 'unsafe-inline';connect-src 'self';img-src 'self' data:;font-src 'self';object-src 'none';base-uri 'none'";
const html=`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Salida bancaria del mes entero · prueba sintética</title><style>body{margin:12px;font-family:Arial,sans-serif}main{max-width:1200px;margin:auto;min-width:0}</style><button id="logoutButton" hidden></button><main id="qa"></main><script type="module">import{mountOwnBankOutput}from'/assets/own-bank-output-panel.js';mountOwnBankOutput(document.getElementById('qa'));document.dispatchEvent(new CustomEvent('taskchange',{detail:{id:'banco'}}));window.qaReady=true;</script></html>`;
const check=(value,label)=>{assert.ok(value,label);checks.push(label);};
let browser,server,failure;
try{
 server=http.createServer(async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',csp);const url=new URL(req.url,'http://loopback.invalid'),json=(status,value)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));
  try{
   if(req.method!=='GET')return res.writeHead(405).end();
   if(url.pathname==='/api/internal-auth')return json(200,{ok:true,authenticated:true,sessionVersion:2,user:{id:'bank-period-reader',email:'bank-period-reader@example.invalid'},access:{context:'tenant',tenant:{id:tenantId,roleKey:'qa-bank-period'},tenantCapabilities:[...BANK_OUTPUT_READ]},expiresAt:'2099-01-01T00:00:00Z'});
   if(url.pathname==='/api/internal-own-payroll-receipts'){
    const resource=url.searchParams.get('resource');requests.push({resource,id:url.searchParams.get('id')});
    if(resource==='list')return json(200,{ok:true,data:{version:'own-receipt-list.v1',period:url.searchParams.get('period'),scopeVersion:hash('a'),items:served.map(b=>({id:b.id,preparedAt:b.preparedAt,preparedBy:b.preparedBy,recordCount:b.snapshot.recordCount,types:b.snapshot.params.types}))}});
    if(resource==='month')return json(200,{ok:true,data:month()});
    if(resource==='batch'){const batch=served.find(b=>b.id===url.searchParams.get('id'));return batch?json(200,{ok:true,data:batch}):json(404,{ok:false,code:'OWN_RECEIPT_NOT_FOUND',error:'No se encontró la emisión.'});}
    errors.push('Unexpected receipt read:'+url.search);return json(405,{ok:false,error:'Operation not enabled in this synthetic verifier.'});
   }
   if(url.pathname==='/api/internal-own-bank-accounts'&&url.searchParams.get('resource')==='bootstrap'){requests.push({resource:'accounts'});return json(200,{ok:true,data:f.accounts});}
   if(url.pathname==='/api/internal-own-payroll-close'&&url.searchParams.get('resource')==='group'){requests.push({resource:'close',id:url.searchParams.get('id')});return json(200,{ok:true,data:close});}
   if(url.pathname==='/qa.html')return res.writeHead(200,{'Content-Type':'text/html'}).end(html);
   if(!url.pathname.startsWith('/assets/'))return res.writeHead(404).end();
   const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));assert.ok(file.startsWith(path.join(root,'assets')+path.sep)&&/\.(?:js|css)$/.test(file));if(!fs.existsSync(file))return res.writeHead(404).end();res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':'text/css'}).end(fs.readFileSync(file));
  }catch(error){errors.push(error.message);if(!res.headersSent)json(500,{ok:false,error:'Explicit synthetic fixture failed.'});else res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;let driverName;({browser,driverName}=await launchOwnSyntheticBrowser());
 const context=await browser.newContext({viewport:{width:1366,height:1000},locale:'es-AR',serviceWorkers:'block',acceptDownloads:true}),page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(new URL(r.url()).origin!==origin)egress.push(new URL(r.url()).origin);});
 const q=k=>page.locator('[data-bo-'+k+']'),said=pattern=>page.waitForFunction(p=>new RegExp(p).test(document.querySelector('[data-bo-status]').textContent)&&!document.querySelector('[data-bo-consult]').disabled,pattern);
 const download=async kind=>{await q('confirm').check();const [file]=await Promise.all([page.waitForEvent('download'),q(kind).click()]);const target=path.join(output,file.suggestedFilename());await file.saveAs(target);const bytes=fs.readFileSync(target);fs.rmSync(target);await said('filas descargadas');return bytes;};
 await page.goto(origin+'/qa.html');await page.waitForFunction(()=>window.qaReady===true);
 await q('period').fill(period);await q('list').click();await said('Este período se emitió por partes');
 const options=await q('batch').locator('option').allTextContents(),token=await q('batch').locator('option').nth(1).getAttribute('value');
 check(options.length===5&&/^Mes entero · 3 emisiones \(3 aprobadas\) · 35 recibos/.test(options[1])&&token.startsWith('mes:'),'A period kept in three emissions offers «Mes entero» first and still lists each emission');
 // 1. Banco Nación TXT for the whole period = TXT of the single emission.
 await q('batch').selectOption(token);await q('mode').selectOption('bna');await q('currency').selectOption(f.profile.currency);await q('creditDate').fill(f.profile.creditDate);
 await q('destinationScope').selectOption(f.profile.destinationScope);await q('jurisdictionCode').selectOption(f.profile.jurisdictionCode);await q('payerCbu').fill(f.profile.payerCbu);await q('compensationDate').fill(f.profile.compensationDate);await q('agreementCode').fill(f.profile.agreementCode);await q('sendNumber').fill(f.profile.sendNumber);await q('information').fill(f.profile.information);await q('loanIdentifier').selectOption(f.profile.loanIdentifier);await q('detailLayout').selectOption('instructivo');await q('calendarConfirmed').check();
 const before=requests.length;await q('consult').click();await said('Revisión completa verificada');
 const reads=requests.slice(before).filter(r=>r.resource==='batch').map(r=>r.id);
 check(reads.length===3&&new Set(reads).size===3&&all.every(b=>reads.includes(b.id)),'The review reads and verifies each of the three emissions once, one after another');
 check(/35/.test(await q('summary').innerText())&&await q('result').isVisible(),'The review shows the 35 payslips of the whole period');
 const single=await prepareBankOutput(f.batch,f.accounts,f.profile,f.closes),expectedTxt=Buffer.from(createBankOutputTxt(single).bytes);
 const mark=requests.length,txt=await download('txt'),during=requests.slice(mark);
 check(during.filter(r=>r.resource==='batch').length===0&&during.filter(r=>r.resource==='month').length===2&&during.filter(r=>r.resource==='close').length===2&&during.filter(r=>r.resource==='accounts').length===2,'Both source checks of the download read the month, the accounts and the closes again, and do not download again an emission whose fingerprint, state and sources are unchanged');
 check(txt.equals(expectedTxt),'The Banco Nación TXT downloaded for the whole period is byte-identical to the TXT of one emission with the same payslips');
 const csv=(await download('csv')).toString('utf8');check(all.every(b=>csv.includes(b.id)&&csv.includes(b.snapshotSha256)),'The control CSV names the emission and fingerprint behind every row');
 // 2. Credicoop TXT for the whole period = TXT of the single emission.
 await q('mode').selectOption('credicoop');await q('credicoopJurisdiction').selectOption('42');await q('credicoopType').selectOption('all');await q('credicoopConfirmed').check();
 await q('consult').click();await said('Revisión completa verificada');
 const profile={jurisdictionCode:'42',accountType:'all',currency:f.profile.currency,creditDate:f.profile.creditDate,profileConfirmed:true,allowRepeatedDestinations:false};
 const one=await prepareCredicoopOutput(f.batch,f.accounts,profile,f.closes);
 check((await download('txt')).equals(Buffer.from(createCredicoopTxt(one).bytes)),'The Credicoop TXT downloaded for the whole period is byte-identical to the TXT of one emission with the same payslips');
 // 2b. An emission withdrawn after the review: the download is refused, nothing is saved.
 const withdrawn=structuredClone(all[1]);withdrawn.state='withdrawn';withdrawn.review={...withdrawn.review,id:uid(6200),decision:'withdrawn'};withdrawn.permissions={canApprove:false,canWithdraw:false,canDownload:false};
 served=[all[0],withdrawn,all[2]];let saved=0;const count=()=>{saved++;};page.on('download',count);
 await q('confirm').check();await q('txt').click();await said('Cambió la emisión, su cierre, la identidad o las cuentas');await page.waitForTimeout(300);page.off('download',count);
 check(saved===0&&!await q('result').isVisible(),'An emission withdrawn after the review makes the download fail and withdraws the review; no file is saved');
 // 3. A month with a part missing never produces a file: it says the period is incomplete.
 served=all.slice(0,2);await q('period').fill(period);await q('list').click();await said('Este período se emitió por partes');
 await q('batch').selectOption({index:1});await q('mode').selectOption('bna');await q('calendarConfirmed').check();await q('consult').click();await said('Revisión completa con observaciones');
 check(/30/.test(await q('summary').innerText())&&(await q('issues').innerText()).length>0&&await q('txt').isDisabled(),'With an emission missing the review reports the incomplete period and no TXT can be downloaded');
 // 4. One emission alone keeps working as always.
 served=all;await q('list').click();await said('Este período se emitió por partes');
 await q('batch').selectOption(all[2].id);await q('mode').selectOption('control');await q('consult').click();await said('Control completo verificado');
 check(/\b5\b/.test(await q('summary').innerText()),'Choosing one emission alone still reviews only that emission');
 check(errors.length===0,'No page or fixture error: '+errors.join(' | '));check(egress.length===0,'No request left the loopback origin');
 await page.screenshot({path:path.join(output,'salida-bancaria-mes-entero.png'),fullPage:true});await context.close();
 fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({passed:true,driverName,checks,requests:requests.length,sqlExecuted:false},null,1));
 console.log(JSON.stringify({passed:true,checksPassed:checks.length,sqlExecuted:false}));
}catch(error){failure=error;fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify({passed:false,error:String(error?.stack??error),checks,errors},null,1));}
finally{await browser?.close();await new Promise(resolve=>server?.close(resolve)??resolve());}
if(failure)throw failure;

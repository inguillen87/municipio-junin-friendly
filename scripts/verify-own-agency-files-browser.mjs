// Verificación en navegador de Liquidaciones → «OSEP y Seguro Mutual» con el módulo real de assets/.
// Sesión, cierres y padrón son sintéticos (los mismos de las pruebas de Node); sólo lecturas, ningún dato municipal.
// Uso: QA_CHROMIUM=/ruta/al/navegador node scripts/verify-own-agency-files-browser.mjs
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {OWN_CLOSE_NOMINAL} from '../assets/own-payroll-close-model.js';
import {parsePayrollOsep206} from '../assets/payroll-osep-206-generator.js';
import {parseSeguroMutual121} from '../assets/payroll-seguro-mutual-121.js';
import {agencyInput,agencyRoster,AGENCY_BONUS_CONCEPTS} from '../tests/fixtures/own-agency-files-synthetic.js';
import {reportCensusFixture} from '../tests/fixtures/own-payroll-report-census-synthetic.js';
const root=path.resolve(fileURLToPath(new URL('..',import.meta.url))),origin='https://osep.test',checks=[],calls=[],errors=[];
const ok=(condition,label)=>{assert.ok(condition,label);checks.push(label);};
const closes={monthly:agencyInput(),vacation:agencyInput(null,'vacation',AGENCY_BONUS_CONCEPTS)},roster=agencyRoster(closes.monthly);let reading='monthly',active=0,peak=0;
const types={'.js':'text/javascript','.css':'text/css'};
const page0='<!doctype html><html lang="es"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/report-centre.css"></head><body><main id="host"></main><script type="module">import {mountOwnAgencyFiles} from "/assets/own-agency-files-panel.js";window.panel=mountOwnAgencyFiles(document.getElementById("host"));document.dispatchEvent(new CustomEvent("taskchange",{detail:{id:"osep-seguro"}}));window.ready=true;</script></body></html>';
const browser=await chromium.launch({headless:true,...(process.env.QA_CHROMIUM?{executablePath:process.env.QA_CHROMIUM}:{})});
try{
 const context=await browser.newContext({viewport:{width:1280,height:1000},serviceWorkers:'block',locale:'es-AR',acceptDownloads:true}),page=await context.newPage();
 page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
  if(u.pathname.startsWith('/api/')){
   assert.equal(req.method(),'GET','la pantalla sólo lee');const resource=u.searchParams.get('resource');calls.push(u.pathname==='/api/internal-auth'?'auth':resource);
   active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,15));active--;
   if(u.pathname==='/api/internal-auth')return route.fulfill({json:{ok:true,authenticated:true,sessionVersion:2,user:{id:'synthetic-user',email:'qa@example.invalid'},access:{context:'tenant',tenant:{id:'00000000-0000-4000-8000-000000000001',roleKey:'synthetic-reviewer'},tenantCapabilities:[...OWN_CLOSE_NOMINAL]},expiresAt:new Date(Date.now()+3600000).toISOString()}});
   if(resource==='report-census'){reading=u.searchParams.get('liquidationType');const input=closes[reading];return route.fulfill({json:{ok:true,data:reportCensusFixture({query:{from:'2026-08',types:[reading]},details:(input??closes.monthly).details,receipts:input?input.receipts:[]},{period:u.searchParams.get('period'),liquidationType:reading})}});}
   if(resource==='group')return route.fulfill({json:{ok:true,data:closes[reading].receipts.find(r=>r.groupId===u.searchParams.get('id'))}});
   if(resource==='nativeroster')return route.fulfill({json:{ok:true,data:roster}});
   return route.fulfill({status:404,json:{ok:false,error:'recurso sintético inexistente'}});
  }
  if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:page0});
  const file=path.join(root,u.pathname);if(!file.startsWith(path.join(root,'assets')+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
  return route.fulfill({contentType:types[path.extname(file)]??'application/octet-stream',body:fs.readFileSync(file)});
 });
 await page.goto(origin+'/');await page.waitForFunction(()=>window.ready===true);
 const $=key=>page.locator('[data-ag-'+key+']'),status=()=>$('status').textContent();
 const idle=()=>page.waitForFunction(()=>!document.querySelector('[data-ag-load]').disabled);
 const download=async locator=>{const [d]=await Promise.all([page.waitForEvent('download'),locator.click()]);return {name:d.suggestedFilename(),bytes:new Uint8Array(fs.readFileSync(await d.path()))};};
 ok(await page.getByRole('heading',{name:'OSEP y Seguro Mutual'}).isVisible(),'la tarea muestra su título');
 ok((await page.locator('#host').textContent()).includes('no lo presenta ante nadie: lo manda la oficina'),'dice quién presenta el archivo');
 ok(calls.length===0&&await $('build').isDisabled()&&await $('file').isDisabled(),'no pide nada ni ofrece archivos antes de buscar');
 ok(await $('type-monthly').isChecked()&&!await $('type-vacation').isChecked(),'por omisión sólo la mensual');
 await $('period').fill('2026-08');await $('load').click();await idle();
 ok(peak===1,'las lecturas van de a una');ok(calls.join()==='auth,report-census,group,nativeroster,report-census,auth','censo, cierre, padrón y control final');
 ok(/agosto de 2026 · Mensual · 1 cierre vigente · 4 legajos cerrados/.test(await $('summary').textContent()),'resumen del mes');
 await $('file').selectOption('osep');ok(await $('osep-options').isVisible()&&!await $('seguro-options').isVisible()&&await $('build').isDisabled(),'OSEP pide jurisdicción y concursados');
 await $('jurisdiction').selectOption('42');await $('bankrupt').fill('7');await $('build').click();await idle();
 ok(await $('lines').textContent()==='2'&&await $('review-count').textContent()==='0','dos renglones, nada para revisar');
 ok((await $('totals').locator('li').allTextContents()).includes('OSEP cuota (601): $ 40.000,00'),'totales de control por concepto');
 const osep=await download($('download'));
 ok(osep.name==='osep 082026 - AGENTES MUNICIPALES.txt'&&osep.bytes.length===2*208,'TXT de 206 posiciones + CRLF');
 ok(JSON.stringify(parsePayrollOsep206(osep.bytes).rows.map(r=>[r.legajo,r.bankrupt]))==='[["7",true],["1001",false]]','ordenado por legajo, concursado SI sólo donde se indicó');
 ok(osep.bytes[34]===0xd1&&!osep.bytes.includes(0xc3),'Windows-1252, sin UTF-8');
 const control=await download($('download-control'));ok(control.name==='CONTROL osep 082026 - AGENTES MUNICIPALES.xlsx'&&control.bytes[0]===0x50&&control.bytes[1]===0x4b,'planilla de control en Excel');
 await $('file').selectOption('seguro');await $('jurisdiction').selectOption('55');
 ok(await $('policy').inputValue()==='00020008'&&await $('file-code').inputValue()==='20008'&&await $('date').inputValue()==='2026-08-31','Seguro: códigos observados y fecha de fin de mes');
 await $('jurisdiction').selectOption('42');await $('build').click();await idle();
 const seguro=await download($('download'));
 ok(seguro.name==='1000320260831.txt'&&seguro.bytes.length===2*123&&parseSeguroMutual121(seguro.bytes).rows.every(r=>r.policyCode==='00010039'),'TXT de 121 posiciones + CRLF');
 ok((await $('totals').locator('li').allTextContents()).some(t=>/Retroactivo 666 que NO viaja/.test(t)),'avisa el retroactivo que no viaja');
 await $('file').selectOption('dedication:44');await $('build').click();await idle();
 ok(/nadie tiene esos conceptos/.test(await status())&&!await $('download').isVisible(),'sin datos no hay descarga');
 calls.length=0;await $('type-vacation').check();ok(await $('file').isDisabled()&&/Buscá los cierres de nuevo/.test(await status()),'cambiar las liquidaciones retira lo leído');
 await $('load').click();await idle();ok(peak===1&&calls.filter(c=>c==='group').length===2,'mensual y bono: un cierre por vez');
 await $('file').selectOption('osep');await $('jurisdiction').selectOption('42');await $('build').click();await idle();
 ok((await $('totals').locator('li').allTextContents()).includes('OSEP cuota (601): $ 45.000,00'),'la mensual y el bono se suman por legajo');
 await page.evaluate(()=>document.dispatchEvent(new CustomEvent('taskchange',{detail:{id:'resumen'}})));
 ok(!await $('summary').isVisible()&&!await $('result').isVisible()&&await $('file').isDisabled(),'salir de la tarea retira los datos');
 assert.deepEqual(errors,[],'sin errores de consola');
 console.log(JSON.stringify({ok:true,checks:checks.length,detail:checks},null,1));
}finally{await browser.close();}

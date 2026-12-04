// Navegador aislado, imputación exclusivamente sintética y módulos servidos directo desde assets/ (sin build).
// Comprueba la pantalla de descarga del pase a GAF dentro de Contabilidad → Imputación propia: sólo con una
// imputación aprobada vigente, tres archivos que se releen con el mismo diseño, verificación antes de cada descarga y
// cotejo local con un archivo de referencia. Es QA de interfaz: no es una aceptación de Hacienda ni de GAF.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {OWN_RUN_NOMINAL} from '../assets/own-payroll-run-workspace-model.js';
import {readGafFile,gafExportLayout,formatGafFile} from '../assets/own-gaf-export-layout.js';
import {prepareGafExport} from '../assets/own-gaf-export-model.js';
import {imputationWorkspaceFixture} from '../tests/fixtures/own-payroll-imputation-synthetic.js';
const root=fs.realpathSync(new URL('..',import.meta.url)),origin='http://127.0.0.1:4381',checks=[],errors=[],writes=[];
const check=(condition,message)=>{assert.ok(condition,message);console.log('ok · '+message);checks.push(message);};
const f=await imputationWorkspaceFixture(31),approved=structuredClone(f.detail);
approved.proposal.status='approved';approved.proposal.decision={command:'approve',reason:'Decisión independiente exclusivamente sintética',actorLabel:'Revisora sintética',recordedAt:'2026-10-09T15:00:00Z',revision:1};
const boot=structuredClone(f.boot);boot.proposals=[approved.proposal];
let current=approved,calls=[];
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
const html=`<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><link rel="icon" href="data:,"><title>QA sintética · pase a GAF</title></head><body><main id="fixture"></main><script type="module">import {mountOwnPayrollImputation} from '/assets/own-payroll-imputation-panel.js';mountOwnPayrollImputation(document.getElementById('fixture'));document.dispatchEvent(new CustomEvent('taskchange',{detail:{id:'imputacion'}}));</script></body></html>`;
const context=await browser.newContext({viewport:{width:1280,height:900},locale:'es-AR',serviceWorkers:'block',acceptDownloads:true});
await context.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
 if(req.method()!=='GET')writes.push(u.pathname);
 if(u.pathname==='/qa.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
 if(u.pathname==='/api/internal-auth')return route.fulfill({json:{ok:true,authenticated:true,sessionVersion:2,user:{id:'gaf-synthetic-user',email:'gaf-qa@example.invalid'},access:{context:'tenant',tenant:{id:'10000000-0000-4000-8000-000000009992',roleKey:'QA'},tenantCapabilities:[...OWN_RUN_NOMINAL],platformCapabilities:[],platformRoles:[]},expiresAt:new Date(Date.now()+3600000).toISOString()}});
 if(u.pathname==='/api/internal-own-payroll-imputation'){const r=u.searchParams.get('resource');calls.push(r);
  if(r==='bootstrap')return route.fulfill({json:{ok:true,data:structuredClone(boot)}});
  if(r==='detail')return route.fulfill({json:{ok:true,data:structuredClone(current)}});}
 if(u.pathname.startsWith('/api/'))return route.fulfill({status:403,json:{ok:false,error:'Fuera del alcance sintético'}});
 const file=path.resolve(root,'.'+u.pathname);
 if(!file.startsWith(path.join(root,'assets')+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
 return route.fulfill({contentType:{'.js':'text/javascript','.css':'text/css'}[path.extname(file)]??'application/octet-stream',body:fs.readFileSync(file)});
});
const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/40[34]/.test(m.text()))errors.push(m.text());});
const $=k=>page.locator('.own-imputation [data-imputation-'+k+']'),g=k=>page.locator('.own-imputation [data-gaf-'+k+']'),idle=()=>page.waitForFunction(()=>document.querySelector('.own-imputation')?.getAttribute('aria-busy')==='false');
const download=async locator=>{const event=page.waitForEvent('download');await locator.click();const d=await event;await idle();return {name:d.suggestedFilename(),bytes:new Uint8Array(fs.readFileSync(await d.path()))};};
try{
 await page.goto(origin+'/qa.html',{waitUntil:'domcontentloaded'});await idle();
 await $('period').fill(boot.period);await $('type').selectOption(boot.liquidationType);await $('consult').click();await idle();
 await $('proposal').selectOption(approved.proposal.id);await $('open').click();await idle();
 check(await g('prepare').isVisible()&&/Pase a GAF/.test(await $('export').innerText()),'la imputación aprobada ofrece el pase a GAF dentro de Contabilidad');
 check(/pendiente de homologar con Hacienda/.test(await $('export').innerText())&&await g('layout').inputValue()==='municontrol-gaf.v1','el diseño versionado viene elegido y dice que es provisional');
 const before=calls.length;await g('prepare').click();await idle();
 check(calls.slice(before).join(' ')==='detail','preparar vuelve a pedir la imputación antes de armar los archivos');
 check(await page.locator('[data-gaf-download]').count()===3&&/Concilia con la imputación aprobada en las cuatro naturalezas/.test(await g('summary').innerText()),'se ofrecen los tres archivos con la conciliación');
 const expected=await prepareGafExport(structuredClone(approved)),got={};
 for(const id of ['insuarte','insutaco','insulega']){const d=await download(page.locator(`[data-gaf-download="${id}"]`));got[id]=d;
  check(d.name===expected.files.find(x=>x.id===id).name&&readGafFile(gafExportLayout(),id,d.bytes).length===expected.files.find(x=>x.id===id).recordCount,`${id.toUpperCase()}: nombre y renglones correctos, se relee con el diseño`);}
 check(calls.filter(c=>c==='detail').length>=5,'cada descarga vuelve a verificar la imputación');
 // Cotejo local contra una referencia con un importe cambiado: 1 renglón difiere por importe.
 const ref=readGafFile(gafExportLayout(),'insuarte',got.insuarte.bytes);ref[0].amount=(Number(ref[0].amount)+1).toFixed(2);
 const refFile=path.join(fs.mkdtempSync('/tmp/gaf-qa-'),'INSUARTE referencia.txt');fs.writeFileSync(refFile,Buffer.from(formatGafFile(gafExportLayout(),'insuarte',ref),'latin1'));
 await g('compare-box').locator('summary').click();const posts=writes.length;await g('reference').setInputFiles(refFile);await page.waitForFunction(()=>/idénticos/.test(document.querySelector('[data-gaf-compare]')?.textContent??''));
 check(/difieren 1 \(Importe distinto: 1\)/.test(await g('compare').innerText())&&writes.length===posts,'el cotejo cuenta el renglón que difiere y el archivo no sale de la computadora');
 // Si entre preparar y descargar se reabre el cierre o cambia la fuente, no se descarga.
 current=structuredClone(approved);current.sourceCurrent=false;let downloaded=false;page.once('download',()=>{downloaded=true;});
 await page.locator('[data-gaf-download="insuarte"]').click();await idle();
 const said=await $('status').innerText();check(!downloaded&&/aprobada vigente/.test(said),'si la fuente cambió o se reabrió el cierre, la descarga se corta');
 // Una propuesta pendiente no genera archivos.
 current=structuredClone(f.detail);boot.proposals=[current.proposal];await $('consult').click();await idle();await $('proposal').selectOption(current.proposal.id);await $('open').click();await idle();await g('prepare').click();await idle();
 check(await page.locator('[data-gaf-download]').count()===0&&/aprobada vigente/.test(await $('status').innerText()),'una propuesta pendiente no habilita el pase a GAF');
 check(errors.length===0,'sin errores de página: '+errors.join(' | '));check(writes.length===0,'ninguna escritura al servidor');
}finally{await browser.close();}
console.log(checks.length+' comprobaciones en navegador con datos sintéticos.');

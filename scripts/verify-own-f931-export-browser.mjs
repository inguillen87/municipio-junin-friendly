// Navegador aislado, fuentes exclusivamente sintéticas y módulos servidos directo desde assets/ (sin build).
// Comprueba la descarga de los archivos de exportación para Casa de Gobierno desde Preparación F.931.
// Es QA de interfaz y transporte: no es una aceptación de Casa de Gobierno ni una comparación con GRH.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {OWN_CLOSE_NOMINAL} from '../assets/own-payroll-close-model.js';
import {parseF931File,F931_EXPORT_LAYOUTS} from '../assets/own-f931-export-layout.js';
import {ownF931ExportSources} from '../tests/fixtures/own-f931-export-synthetic.js';
import {INACTIVE_F931_HISTORY_ADMISSION} from '../tests/fixtures/own-f931-inactive-admission.js';
const root=fs.realpathSync(new URL('..',import.meta.url)),origin='http://127.0.0.1:4379',checks=[],errors=[],writes=[];
const check=(condition,message)=>{assert.ok(condition,message);checks.push(message);};
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
const html=`<!doctype html><html lang="es-AR"><head><meta charset="utf-8"><link rel="icon" href="data:,"><title>QA sintética · exportación F.931</title></head><body><main id="fixture"></main><script type="module">import {mountOwnF931Preparation} from '/assets/own-f931-preparation-panel.js';mountOwnF931Preparation(document.getElementById('fixture'),{admission:${JSON.stringify(INACTIVE_F931_HISTORY_ADMISSION)}});document.dispatchEvent(new CustomEvent('taskchange',{detail:{id:'f931'}}));</script></body></html>`;
async function run(label,{facts}){
 const f=await ownF931ExportSources(6,{facts}),calls=[];let running=0,overlap=0;
 const context=await browser.newContext({viewport:{width:1280,height:900},locale:'es-AR',serviceWorkers:'block',acceptDownloads:true});
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
  if(req.method()!=='GET')writes.push(u.pathname);
  if(u.pathname==='/qa.html')return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
  if(u.pathname==='/api/internal-auth')return route.fulfill({json:{ok:true,authenticated:true,sessionVersion:2,user:{id:'f931-synthetic-user',email:'f931-qa@example.invalid'},access:{context:'tenant',tenant:{id:'10000000-0000-4000-8000-000000009991',roleKey:'QA'},tenantCapabilities:[...OWN_CLOSE_NOMINAL,'payroll.read','payroll.parameter.read'],platformCapabilities:[],platformRoles:[]},expiresAt:new Date(Date.now()+3600000).toISOString()}});
  if(u.pathname.startsWith('/api/')){
   running++;if(running>1)overlap++;calls.push(u.pathname.replace('/api/internal-','')+':'+(u.searchParams.get('resource')??''));await new Promise(r=>setTimeout(r,20));running--;
   if(u.pathname==='/api/internal-own-fiscal-facts')return route.fulfill({json:{ok:true,data:structuredClone(f.census)}});
   if(u.pathname==='/api/internal-own-art-report'){assert.equal(u.searchParams.get('period'),f.params.period);return route.fulfill({json:{ok:true,data:structuredClone(f.art)}});}
   if(u.pathname==='/api/internal-own-payroll-close'){const q=u.searchParams;return route.fulfill({json:{ok:true,data:structuredClone(q.get('resource')==='detail'?f.report.details[0]:f.report.receipts.find(r=>r.id===q.get('id'))??f.report.receipts[0])}});}
   return route.fulfill({status:403,json:{ok:false,error:'Fuera del alcance sintético'}});
  }
  const file=path.resolve(root,'.'+u.pathname);
  if(!file.startsWith(path.join(root,'assets')+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
  return route.fulfill({contentType:{'.js':'text/javascript','.css':'text/css'}[path.extname(file)]??'application/octet-stream',body:fs.readFileSync(file)});
 });
 const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/404/.test(m.text()))errors.push(m.text());});
 const $=k=>page.locator('.own-f931 [data-own-f931-'+k+']'),idle=()=>page.waitForFunction(()=>document.querySelector('.own-f931')?.getAttribute('aria-busy')==='false');
 const download=async locator=>{const event=page.waitForEvent('download');await locator.click();const d=await event;await idle();return {name:d.suggestedFilename(),bytes:new Uint8Array(fs.readFileSync(await d.path()))};};
 try{
  await page.goto(origin+'/qa.html',{waitUntil:'domcontentloaded'});await $('consult').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('[data-own-f931-target]')?.disabled);
  check(await $('export').isHidden(),label+': sin revisión del período no se ofrecen archivos');
  await $('period').fill(f.params.period);await $('date').fill(f.params.period+'-28');await $('consult').click();await idle();
  check(await $('export').isVisible()&&await $('export-result').isHidden(),label+': con el período revisado aparece la exportación, todavía sin archivos');
  const text=await page.locator('.own-f931').innerText();
  check(/Archivo de exportación para Casa de Gobierno \/ Tribunal de Cuentas \(mismo diseño que GRH\)\. No es una presentación ante ARCA\./.test(text),label+': el rótulo dice qué es el archivo y que no es una presentación ante ARCA');
  check(!/pendientes? de homologación fiscal/i.test(text)&&/la hace la Provincia/.test(text),label+': los textos dicen que el archivo está disponible y que presenta la Provincia');
  check(await $('layout').locator('option').count()===Object.keys(F931_EXPORT_LAYOUTS).length&&await $('layout').inputValue()==='grh-463.2026-08',label+': se elige el diseño; para un período anterior a 2026-12 el sugerido es el de GRH');
  const before=calls.length;await $('export-prepare').click();await idle();
  check(calls.slice(before).join(' ')==='own-art-report: own-fiscal-facts:census'&&overlap===0,label+': preparar lee identidad y datos fiscales de a una, sin lecturas simultáneas');
  if(!facts){
   check(await $('txt="general"').isDisabled()&&await $('txt="jurisdiction_42"').isDisabled()&&await $('txt="jurisdiction_55"').isDisabled(),label+': sin datos fiscales ningún TXT se puede descargar');
   check(/Faltan 6 datos en 6 legajos/.test(await $('export-summary').innerText()),label+': el resumen cuenta los datos que faltan');
   await $('blockers-detail').locator('summary').click();const items=await $('blockers').locator('li').allInnerTexts();
   check(items.length===6&&items.every(t=>/^Legajo \S+ · .*no tiene datos fiscales revisados.*Dónde: Personas → Datos fiscales/.test(t)),label+': cada dato faltante se lista por legajo con el lugar donde cargarlo');
   const list=await download($('blockers-csv'));check(/^F\.931 DATOS QUE FALTAN \d{2}\.\d{4}\.csv$/.test(list.name)&&new TextDecoder().decode(list.bytes).split('\r\n').length===8,label+': la lista de datos faltantes se descarga completa');
   return;
  }
  const expected={general:6,jurisdiction_42:3,jurisdiction_55:3},mm=f.params.period.slice(5)+'.'+f.params.period.slice(0,4);
  for(const [scope,count] of Object.entries(expected)){
   const d=await download($('txt="'+scope+'"')),records=parseF931File(d.bytes);
   check(d.name==='F.931 '+{general:'GENERAL',jurisdiction_42:'JUR.42',jurisdiction_55:'JUR.55'}[scope]+' '+mm+'.TXT'&&d.bytes.length===count*465&&records.length===count&&d.bytes[0]!==0xef,label+': '+scope+' descarga '+count+' registros de 463 bytes + CRLF, sin BOM, legibles con el diseño');
  }
  const control=await download($('control')),csv=new TextDecoder().decode(control.bytes);
  check(control.name==='F.931 CONTROL '+mm+'.csv'&&csv.includes('"General";"F.931 GENERAL '+mm+'.TXT";"6";"6";"Listo";"')&&/"Listo";"[a-f0-9]{64}"/.test(csv)&&(csv.match(/\r\n"\d+";"/g)??[]).length===57,label+': la planilla de control trae cantidades, huella de cada archivo y los 57 campos');
  check(f.art.content.people.every(p=>!csv.includes(p.cuil)&&!csv.includes(p.name.toUpperCase().slice(0,30))),label+': la planilla de control no lleva CUIL ni nombres');
  // Diseño «Expo» con coma decimal.
  await $('layout').selectOption('aplicativo-463.2026-08');check(await $('export-result').isHidden()&&await $('cap-wrap').isVisible(),label+': cambiar de diseño retira los archivos preparados y ofrece el tope opcional');
  await $('cap').fill('50,00');await $('export-prepare').click();await idle();
  const expo=await download($('txt="general"')),lines=new TextDecoder('windows-1252').decode(expo.bytes).split('\r\n').slice(0,-1);
  check(expo.name==='F.931 GENERAL EXPO '+mm+'.TXT'&&lines.length===6&&lines.every(l=>l.length===463&&!l.includes('.')&&/^[TF]$/.test(l[41])&&l.slice(69,81)==='000000100,01')&&parseF931File(expo.bytes,'aplicativo-463.2026-08').length===6,label+': el diseño del aplicativo sale con coma decimal y marcas T/F');
  check(lines.filter(l=>l.slice(81,93)==='000000050,00').length===3&&lines.filter(l=>l.slice(81,93)==='000000000,00').length===3,label+': el tope informado baja sólo la imponible 1 de no docentes');
  // Diseño de 499: exige confirmación expresa de los campos nuevos.
  await $('layout').selectOption('sicoss-499.v47-5');check(await $('decisions-wrap').isVisible()&&/58, 59, 60/.test(await $('decisions-text').innerText())&&/no se comparó con un archivo aceptado/i.test(await $('layout-note').innerText()),label+': el diseño de 499 avisa que no fue comparado y pide confirmar los campos 58 a 60');
  await $('export-prepare').click();await idle();check(await $('txt="general"').isDisabled()&&/Confirmá que van en cero/.test(await $('blockers').textContent()),label+': sin confirmación el diseño de 499 no genera archivos');
  await $('decisions').check();await $('export-prepare').click();await idle();const wide=await download($('txt="general"'));
  check(wide.bytes.length===6*501&&parseF931File(wide.bytes,'sicoss-499.v47-5').length===6,label+': con confirmación descarga registros de 499 bytes + CRLF');
  await $('layout-help').locator('summary').click();check(/Campos agregados: 58 · .*\(464–475\); 59 · .*\(476–487\); 60 · .*\(488–499\)/.test(await $('layout-diff').innerText()),label+': la ayuda explica campo por campo qué agrega el diseño nuevo');
  check(await $('populated').isVisible(),label+': la revisión del período sigue en pantalla después de descargar');
 }finally{await context.close();}
}
try{await run('con datos fiscales',{facts:true});await run('sin datos fiscales',{facts:false});check(errors.length===0,'sin errores de página: '+errors.join(' | '));check(writes.length===0,'ninguna escritura al servidor');}
finally{await browser.close();}
const out=process.env.OWN_F931_EXPORT_QA_OUTPUT;if(out){fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify({checks,synthetic:true},null,1));}
console.log(checks.map(c=>'ok · '+c).join('\n'));console.log(checks.length+' comprobaciones en navegador con datos sintéticos.');

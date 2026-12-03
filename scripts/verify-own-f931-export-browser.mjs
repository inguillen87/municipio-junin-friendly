// Navegador aislado, fuentes exclusivamente sintéticas y módulos servidos directo desde assets/ (sin build).
// Comprueba la descarga de los archivos del F.931 para la Contaduría General de la Provincia (SIPRESS) desde
// Preparación F.931. Es QA de interfaz y transporte: no es una aceptación de SIPRESS ni una comparación con GRH.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {OWN_CLOSE_NOMINAL} from '../assets/own-payroll-close-model.js';
import {parseF931File,F931_EXPORT_LAYOUTS} from '../assets/own-f931-export-layout.js';
import {ownF931ExportSources} from '../tests/fixtures/own-f931-export-synthetic.js';
import {INACTIVE_F931_HISTORY_ADMISSION} from '../tests/fixtures/own-f931-inactive-admission.js';
// CUIT sintético válido (prefijo 30 + número inventado + dígito verificador).
const cuit=n=>{const body='30'+String(71900000+n*13),w=[5,4,3,2,7,6,5,4,3,2];let sum=0;for(let i=0;i<10;i++)sum+=Number(body[i])*w[i];const d=11-sum%11;return d===11?body+'0':d===10?cuit(n+50):body+d;};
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
  check(/Archivo «Expo» para la Contaduría General de la Provincia \(se sube a SIPRESS\): 463 posiciones, coma decimal.*No es una presentación ante ARCA\./.test(text),label+': el rótulo dice qué es el archivo, a quién va y que no es una presentación ante ARCA');
  check(!/pendientes? de homologación fiscal/i.test(text)&&!/Casa de Gobierno|Tribunal de Cuentas|aplicativo de ARCA/.test(text)&&/sube a SIPRESS, la web de la Contaduría General de la Provincia/.test(text),label+': los textos nombran al destinatario real (Contaduría General, por SIPRESS)');
  check(await $('layout').locator('option').count()===Object.keys(F931_EXPORT_LAYOUTS).length&&await $('layout').inputValue()==='aplicativo-463.2026-08'&&/Es el que se sube a SIPRESS, para cualquier período/.test(await $('layout-note').innerText()),label+': el diseño que viene elegido es el «Expo» de 463, sin regla de fecha');
  check(await $('zero-wrap').isVisible()&&await $('zero').isChecked()&&await $('cap-wrap').isVisible()&&await $('cap').inputValue()===''&&/dato oficial del mes.*tabla de topes del aplicativo SICOSS/.test(await $('cap-wrap').innerText()),label+': la regla de registros sin remuneración viene activada y el tope es un parámetro sin importe cargado, con su fuente');
  check(JSON.stringify(await $('sac-list').locator('input').evaluateAll(list=>list.map(i=>[i.value,i.checked])))===JSON.stringify([['3',true],['203',true],['2',false],['292',false],['295',false],['403',false]]),label+': conceptos de aguinaldo configurables: 3 y 203 activos, los históricos apagados');
  await $('steps').locator('summary').click();const steps=await $('steps').innerText();
  check(/Subí las tres nóminas a SIPRESS/.test(steps)&&/Agentes Municipales \(Jurisdicción 42\), Jardines Maternales \(Jurisdicción 55\) y Contratos de Locación/.test(steps)&&/aplicativo SICOSS de escritorio con un formato de 57 campos definido por el usuario/.test(steps)&&/Acuse de recepción/.test(steps),label+': el paso a paso dice a quién, por dónde, las tres nóminas y qué es el «Expo»');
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
  const expected={general:6,jurisdiction_42:3,jurisdiction_55:3},mm=f.params.period.slice(5)+'.'+f.params.period.slice(0,4),EXPO='aplicativo-463.2026-08';
  // Diseño por defecto: «Expo» con coma decimal, sin tope informado.
  for(const [scope,count] of Object.entries(expected)){
   const d=await download($('txt="'+scope+'"')),records=parseF931File(d.bytes,EXPO);
   check(d.name==='F.931 '+{general:'GENERAL',jurisdiction_42:'JUR.42',jurisdiction_55:'JUR.55'}[scope]+' EXPO '+mm+'.TXT'&&d.bytes.length===count*465&&records.length===count&&d.bytes[0]!==0xef,label+': '+scope+' descarga '+count+' registros «Expo» de 463 bytes + CRLF, sin BOM, legibles con el diseño');
  }
  const sipress=await $('sipress').innerText();
  check(/Antes de subir: lo que SIPRESS va a calcular con cada archivo/.test(sipress)&&/Jurisdicción 42 · 3 registros \(cantidad de agentes de la planilla informativa\) · remunerativo \$ [\d.]+,\d{2} · aportes \$ [\d.]+,\d{2} · contribuciones \$ [\d.]+,\d{2}/.test(sipress)&&/no cargaste el tope de la imponible 1/.test(sipress)&&/informados con situación 13: Jurisdicción 42: ninguno/.test(sipress),label+': antes de subir se ve lo que SIPRESS va a determinar, los legajos de cada regla y el aviso de tope sin cargar');
  const control=await download($('control')),csv=new TextDecoder().decode(control.bytes);
  check(control.name==='F.931 CONTROL '+mm+'.csv'&&csv.includes('"General";"F.931 GENERAL EXPO '+mm+'.TXT";"6";"6";"Listo";"')&&/"Listo";"[a-f0-9]{64}"/.test(csv)&&(csv.match(/\r\n"\d+";"/g)??[]).length===57,label+': la planilla de control trae cantidades, huella de cada archivo y los 57 campos');
  check(csv.includes('"A quién se presenta";"Contaduría General de la Provincia (Gobierno de Mendoza), por su web SIPRESS.')&&csv.includes('LO QUE SIPRESS VA A DETERMINAR CON CADA ARCHIVO')&&csv.includes('"Regla de registros sin remuneración";"ACTIVADA')&&csv.includes('ATENCIÓN: no se informó el tope')&&csv.includes('Conceptos 3 y 203 más toda la remuneración'),label+': la planilla de control dice destinatario, regla de ceros, tope sin informar, lista SAC y el recálculo de SIPRESS');
  check(f.art.content.people.every(p=>!csv.includes(p.cuil)&&!csv.includes(p.name.toUpperCase().slice(0,30))),label+': la planilla de control no lleva CUIL ni nombres');
  // Con el tope oficial informado.
  await $('cap').fill('50,00');check(await $('export-result').isHidden(),label+': cambiar el tope retira los archivos preparados');await $('export-prepare').click();await idle();
  const expo=await download($('txt="general"')),lines=new TextDecoder('windows-1252').decode(expo.bytes).split('\r\n').slice(0,-1);
  check(expo.name==='F.931 GENERAL EXPO '+mm+'.TXT'&&lines.length===6&&lines.every(l=>l.length===463&&!l.includes('.')&&/^[TF]$/.test(l[41])&&l.slice(69,81)==='000000100,01')&&parseF931File(expo.bytes,EXPO).length===6,label+': el «Expo» sale con coma decimal y marcas T/F');
  check(lines.filter(l=>l.slice(81,93)==='000000050,00').length===3&&lines.filter(l=>l.slice(81,93)==='000000000,00').length===3&&/Tope de la imponible 1: 50,00 · alcanzó a Jurisdicción 42: \d+ legajos? \(/.test(await $('sipress').innerText()),label+': el tope informado baja sólo la imponible 1 de no docentes y lista los legajos alcanzados');
  // Conceptos SAC históricos: tildar uno retira lo preparado y queda escrito en la planilla de control.
  await $('sac-list').locator('input[value="295"]').check();check(await $('export-result').isHidden(),label+': cambiar la lista de aguinaldo retira los archivos preparados');
  await $('export-prepare').click();await idle();const sacCsv=new TextDecoder().decode((await download($('control'))).bytes);
  check(sacCsv.includes('Conceptos 3, 203 y 295 más toda la remuneración')&&sacCsv.includes('Se sumaron conceptos históricos elegidos por quien descargó: 295.'),label+': un concepto SAC histórico elegido queda escrito en la planilla de control');
  await $('sac-list').locator('input[value="295"]').uncheck();
  // Diseño de GRH (insumo para el aplicativo SICOSS): sin tope ni regla de ceros.
  await $('layout').selectOption('grh-463.2026-08');check(await $('export-result').isHidden()&&await $('cap-wrap').isHidden()&&await $('zero-wrap').isHidden()&&/El que se sube a SIPRESS es otro/.test(await $('layout-note').innerText()),label+': el diseño de GRH no ofrece tope ni regla de ceros y avisa que no es el que se sube');
  await $('export-prepare').click();await idle();
  for(const [scope,count] of Object.entries(expected)){
   const d=await download($('txt="'+scope+'"')),records=parseF931File(d.bytes);
   check(d.name==='F.931 '+{general:'GENERAL',jurisdiction_42:'JUR.42',jurisdiction_55:'JUR.55'}[scope]+' '+mm+'.TXT'&&d.bytes.length===count*465&&records.length===count,label+': '+scope+' con el diseño de GRH descarga '+count+' registros con punto decimal');
  }
  // Diseño de 499: exige confirmación expresa de los campos nuevos.
  await $('layout').selectOption('sicoss-499.v47-5');check(await $('decisions-wrap').isVisible()&&/58, 59, 60/.test(await $('decisions-text').innerText())&&/No hay evidencia de que SIPRESS lo pida.*Confirmá con la Contaduría General de la Provincia/.test(await $('layout-note').innerText()),label+': el diseño de 499 avisa que no tiene respaldo y pide confirmar los campos 58 a 60');
  await $('export-prepare').click();await idle();check(await $('txt="general"').isDisabled()&&/Confirmá que van en cero/.test(await $('blockers').textContent()),label+': sin confirmación el diseño de 499 no genera archivos');
  await $('decisions').check();await $('export-prepare').click();await idle();const wide=await download($('txt="general"'));
  check(wide.bytes.length===6*501&&parseF931File(wide.bytes,'sicoss-499.v47-5').length===6,label+': con confirmación descarga registros de 499 bytes + CRLF');
  await $('layout-help').locator('summary').click();check(/Campos agregados: 58 · .*\(464–475\); 59 · .*\(476–487\); 60 · .*\(488–499\)/.test(await $('layout-diff').innerText()),label+': la ayuda explica campo por campo qué agrega el diseño nuevo');
  check(/El diseño que viene elegido es siempre el «Expo» de 463 posiciones/.test(await $('layout-diff').innerText())&&!/cambia en 2026-12/.test(await $('layout-diff').innerText()),label+': la ayuda ya no anuncia un cambio de diseño por fecha');
  // Contratos de Locación: planilla pegada → revisión → confirmación → «Expo» con códigos fijos.
  await $('contratos').locator('summary').click();
  const sheet=['\tficha de imputación sintética','N\tC.U.I.T\tDETALLE\tPAGOS','1\t'+cuit(1)+'\tContratado Sintético Uno\t150000','2\t'+cuit(2).replace(/^(..)(.{8})(.)$/,'$1-$2-$3')+'\tContratada Sintética Dos\t250.000,50','\tTotal\t\t400000,50'].join('\n');
  await $('contratos-text').fill(sheet.replace('400000,50','999'));await $('contratos-review').click();await idle();
  check(await $('contratos-download').isHidden()&&/no coincide con la fila «Total»/.test(await $('contratos-problems').innerText()),label+': contratos: si la suma no coincide con la fila «Total» no se ofrece el archivo');
  await $('contratos-text').fill(sheet);await $('contratos-review').click();await idle();
  check(/2 contratados leídos · total de pagos \$ 400\.000,50 · coincide con la fila «Total»/.test(await $('contratos-summary').innerText())&&await $('contratos-download').isVisible(),label+': contratos: la revisión muestra cantidad y total cotejado');
  await $('contratos-download').click();await idle();check(/Confirmá que cotejaste/.test(await $('status').innerText()),label+': contratos: sin confirmar el cotejo no se descarga');
  await $('contratos-confirm').check();const contratos=await download($('contratos-download')),crecs=parseF931File(contratos.bytes,EXPO),cl=new TextDecoder('windows-1252').decode(contratos.bytes).split('\r\n').slice(0,-1);
  check(contratos.name==='F.931 CONTRATOS DE LOCACION EXPO '+mm+'.TXT'&&crecs.length===2&&cl.every(l=>l.length===463&&l.slice(48,51)==='913'&&l[41]==='F'&&l.slice(58,61)==='008')&&cl[0].slice(69,81)==='000250000,50'&&cl[1].slice(81,93)==='000150000,00',label+': contratos: el «Expo» sale con actividad 913, modalidad 008, sin cónyuge y remuneración = imponible 1');
  check(await $('populated').isVisible(),label+': la revisión del período sigue en pantalla después de descargar');
 }finally{await context.close();}
}
try{await run('con datos fiscales',{facts:true});await run('sin datos fiscales',{facts:false});check(errors.length===0,'sin errores de página: '+errors.join(' | '));check(writes.length===0,'ninguna escritura al servidor');}
finally{await browser.close();}
const out=process.env.OWN_F931_EXPORT_QA_OUTPUT;if(out){fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify({checks,synthetic:true},null,1));}
console.log(checks.map(c=>'ok · '+c).join('\n'));console.log(checks.length+' comprobaciones en navegador con datos sintéticos.');

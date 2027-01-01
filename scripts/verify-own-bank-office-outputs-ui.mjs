// QA sintético en navegador de las salidas «de la oficina» del panel Salida bancaria: Banco Nación con el
// diseño de la oficina, Credicoop 30 + control 66, Transferencias varias, Santander, HTC y planilla general.
// Las respuestas GET son datos inventados: no hay PostgreSQL, ni manejadores reales, ni aceptación bancaria.
// Uso: node scripts/verify-own-bank-office-outputs-ui.mjs --output=verification/<carpeta-nueva> [--browser=chrome|chromium] [--assets=source|built]
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';import {chromium} from 'playwright';import {unzipSync,strFromU8} from 'fflate';
import {bankOutputFixture} from '../tests/fixtures/own-bank-output-synthetic.js';import {syntheticCbu} from '../tests/fixtures/own-bank-accounts-synthetic.js';import {ownRunHash} from '../lib/internal-own-payroll-run.js';
import {BANK_OUTPUT_READ} from '../assets/own-bank-output-model.js';
import {BNA_GT_LAYOUTS,bnaGtRead,credicoop30Read,credicoop66Read,transfersVar167Read,htc78Read} from '../assets/own-bank-output-layouts.js';
import {santanderPagosRead,SANTANDER_TEMPLATE} from '../assets/own-bank-output-santander.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),args={};for(const a of process.argv.slice(2)){const m=/^--(output|browser|assets)=(.+)$/.exec(a);assert.ok(m&&!Object.hasOwn(args,m[1]),'BANK_OFFICE_QA_OPTION');args[m[1]]=m[2];}
const browserName=args.browser??'chrome',assetsMode=args.assets??'built';assert.ok(['chrome','chromium'].includes(browserName)&&['built','source'].includes(assetsMode),'BANK_OFFICE_QA_OPTION');const pageRoot=assetsMode==='built'?path.join(root,'public'):root;
for(const file of ['layouts','routing','santander','htc','general','office'])assert.ok(fs.existsSync(path.join(pageRoot,'assets/own-bank-output-'+file+'.js')),'El origen elegido debe publicar own-bank-output-'+file+'.js');
const output=path.resolve(args.output??'');assert.ok(args.output&&output.startsWith(path.join(root,'verification')+path.sep)&&!fs.existsSync(output),'BANK_OFFICE_QA_OPTION');fs.mkdirSync(output,{recursive:true});
// 24 recibos: Nación, Santander, Credicoop, dos bancos sin archivo propio y Santander; los últimos 6 son de jurisdicción 55.
const ENTITIES=['0110001','0720001','1910001','2850001','0170001','0720002'];
function fixture(){const f=bankOutputFixture(24);for(const [i,a]of f.accounts.configuration.definition.accounts.entries()){const e=ENTITIES[i%6];a.cbu=syntheticCbu(e,String(i+1).padStart(13,'0'));a.accountType='CA';a.accountNumber=e.startsWith('191')?'319-'+String(i+11).padStart(6,'0')+'-7':e.startsWith('072')?String(4000+i):null;}for(const [i,e]of f.closes[0].snapshot.employees.entries())if(i>=18)e.jurisdiction.code='55';const c=f.closes[0];c.snapshotSha256=ownRunHash(c.snapshot);f.batch.snapshot.sources[0].snapshotSha256=c.snapshotSha256;f.batch.snapshotSha256=ownRunHash(f.batch.snapshot);return f;}
let f=fixture(),posts=0,server,browser,page;const errors=[],checks=[],requests=[],downloads=[],caps=[...BANK_OUTPUT_READ];
const ok=(value,label)=>{assert.ok(value,label);checks.push(label);};
const html='<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Salidas de la oficina sintéticas</title><style>body{margin:0;padding:12px;font-family:system-ui}*{box-sizing:border-box}[hidden]{display:none!important}</style><main id="qa"></main><script type="module">import{mountOwnBankOutput}from"/assets/own-bank-output-panel.js";mountOwnBankOutput(document.querySelector("#qa"));</script></html>';
const list=()=>({version:'own-receipt-list.v1',scopeVersion:'a'.repeat(64),period:f.batch.snapshot.params.period,items:[{id:f.batch.id,preparedAt:f.batch.preparedAt,preparedBy:f.batch.preparedBy,recordCount:f.batch.snapshot.recordCount,types:f.batch.snapshot.params.types}]});
try{
  server=http.createServer((req,res)=>{try{const u=new URL(req.url,'http://127.0.0.1');requests.push({path:u.pathname,method:req.method});res.setHeader('Cache-Control','no-store');const json=data=>{res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({ok:true,data}));};
    if(req.method!=='GET'){posts++;res.writeHead(405).end();return;}
    if(u.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(html);return;}
    if(u.pathname==='/api/internal-auth'){res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({ok:true,authenticated:true,sessionVersion:2,user:{id:'synthetic-office-user',email:'qa-oficina@example.invalid'},access:{context:'tenant',tenant:{id:'aaaaaaaa-0000-4000-8000-000000000001',roleKey:'QA'},tenantCapabilities:caps,platformCapabilities:[],platformRoles:[]},expiresAt:new Date(Date.now()+3600000).toISOString()}));return;}
    if(u.pathname==='/api/internal-own-payroll-receipts'){json(u.searchParams.get('resource')==='list'?list():f.batch);return;}
    if(u.pathname==='/api/internal-own-payroll-close'){json(f.closes.find(c=>c.groupId===u.searchParams.get('id')));return;}
    if(u.pathname==='/api/internal-own-bank-accounts'){json(f.accounts);return;}
    if(u.pathname.startsWith('/assets/')){const file=path.resolve(pageRoot,'.'+u.pathname);assert.ok(file.startsWith(path.join(pageRoot,'assets')+path.sep));res.writeHead(200,{'Content-Type':file.endsWith('.css')?'text/css':'text/javascript'}).end(fs.readFileSync(file));return;}
    if(u.pathname==='/favicon.ico'){res.writeHead(204).end();return;}res.writeHead(404).end();
  }catch(e){errors.push(String(e));if(!res.headersSent)res.writeHead(500);res.end();}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch(browserName==='chrome'?{channel:'chrome',headless:true}:{headless:true});page=await browser.newPage({viewport:{width:1280,height:950}});page.on('pageerror',e=>errors.push(String(e)));page.on('download',d=>downloads.push(d));await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.goto(origin);const $=k=>page.locator('[data-bo-'+k+']'),idle=()=>page.waitForFunction(()=>!document.querySelector('[data-bo-fields]').disabled);
  await $('mode').waitFor();
  const options=await $('mode').locator('option').evaluateAll(nodes=>nodes.map(n=>[n.value,n.textContent]));
  ok(JSON.stringify(options.map(o=>o[0]))===JSON.stringify(['control','bna','credicoop','transfers_var','santander','htc','general']),'el selector «Salida» ofrece las siete salidas, las nuevas al final');
  ok(options.every(o=>!/revisión TXT|review|undefined/.test(o[1]))&&options[4][1].includes('Santander · planilla de pagos del banco')&&options[5][1].includes('Tribunal de Cuentas')&&options[6][1].includes('Planilla de control general'),'las opciones nuevas tienen rótulos en castellano llano');
  async function start(mode){await $('period').fill(f.batch.snapshot.params.period);await $('list').click();await idle();await $('batch').selectOption(f.batch.id);await $('mode').selectOption(mode);await $('currency').selectOption('ARS');await $('creditDate').fill('2026-10-09');}
  async function consult(){await $('consult').click();await idle();await $('result').waitFor({state:'visible'});}
  async function download(kind){await $('confirm').check();const event=page.waitForEvent('download');await $(kind).click();const d=await event;await idle();const file=path.join(output,String(downloads.length).padStart(3,'0')+'-'+d.suggestedFilename());await d.saveAs(file);return {name:d.suggestedFilename(),bytes:new Uint8Array(fs.readFileSync(file))};}
  const visible=async keys=>Object.fromEntries(await Promise.all(keys.map(async k=>[k,await $(k).isVisible()])));

  // Banco Nación con el diseño de la oficina
  await start('bna');await $('destinationScope').selectOption('nacion_ca');await $('jurisdictionCode').selectOption('42');await $('payerCbu').fill(f.profile.payerCbu);await $('compensationDate').fill('2026-10-08');await $('agreementCode').fill('0012340000');await $('detailLayout').selectOption('oficina');await $('sendNumber').fill('1');await $('loanIdentifier').selectOption('0000');await $('calendarConfirmed').check();
  ok(await $('agreementCode').inputValue()==='0012340000'&&await $('agreementCode').getAttribute('maxlength')==='10','el convenio BNA admite los diez dígitos del archivo de la oficina');ok(!await $('officeFields').isVisible()&&!await $('txt2').isVisible(),'Banco Nación no muestra los datos de otras salidas');
  await consult();let file=await download('txt');const gt=bnaGtRead(file.bytes,BNA_GT_LAYOUTS.oficina,{period:'2026-10'});
  ok(/^GT_PAGOS-2026-10-j42-/.test(file.name)&&gt.count===3&&gt.header.agreementCode==='0012340000'&&gt.header.date==='20261009'&&gt.details.every(d=>d.letter==='M'&&d.cbu.startsWith('011')),'GT_PAGOS descargado: 3 pagos de J42, referencia con legajo y letra M, convenio de 10 dígitos y fecha de acreditación en la cabecera');
  ok(new TextDecoder('latin1').decode(file.bytes).split('\r\n').slice(1,-2).every(l=>l.slice(71,74)==='296'&&l.slice(74,77)==='000'),'cada pago lleva 296 y 000 + DNI');
  await $('detailLayout').selectOption('instructivo');ok(!await $('result').isVisible(),'cambiar el diseño retira la revisión');await consult();file=await download('txt');ok(/^haberes-propios-bna-/.test(file.name)&&new TextDecoder('latin1').decode(file.bytes).split('\r\n')[1].slice(71,74)==='102','el diseño del instructivo sigue disponible sin cambios');

  // Credicoop: acreditación de 30 y control de 66
  await start('credicoop');await $('credicoopJurisdiction').selectOption('42');await $('credicoopConfirmed').check();await consult();ok(await $('txt2').isVisible()&&(await $('txt2').textContent()).includes('66'),'Credicoop ofrece además el control TXT de 66 posiciones');
  const c30=await download('txt'),c66=await download('txt2'),r30=credicoop30Read(c30.bytes),r66=credicoop66Read(c66.bytes);
  ok(c30.name==='BANCARIZADOS ACREDITACION 10.2026- CREDICOOP JUR.42.TXT'&&c66.name==='BANCARIZADOS CONTROL 10.2026- CREDICOOP JUR.42.TXT'&&r30.length===3&&r66.length===3&&c66.bytes.length===3*68,'los dos TXT de Credicoop salen con el nombre de la oficina y los mismos 3 registros');
  ok(r66.every((r,i)=>r.number===r30[i].number&&r.cents===r30[i].cents&&/^\d{11}$/.test(r.cuil)&&r.name.length>0),'cada renglón del control termina en los 30 caracteres de la acreditación');

  // Transferencias varias: regla de la oficina, sin canal declarado
  await start('transfers_var');await $('transfersConfirmed').check();await consult();ok((await $('summary').textContent()).includes('8 recibos seleccionados')&&(await $('summary').textContent()).includes('Mismo diseño que usa hoy la oficina'),'Transferencias varias toma los 8 recibos de bancos sin archivo propio, sin canal declarado');
  file=await download('txt');const tv=transfersVar167Read(file.bytes);ok(file.name==='TRANSFERENCIAS VARIAS 10.2026.TXT'&&tv.length===8&&tv.every(r=>!['011','072','191'].includes(r.cbu.slice(0,3))),'el TXT de 167 trae sólo cuentas de otros bancos, las dos jurisdicciones juntas');
  ok(await visible(['txt','xlsx','csv']).then(v=>v.txt&&v.xlsx&&v.csv),'después de otras salidas, Transferencias varias vuelve a mostrar sus tres descargas');

  // Santander: planilla del banco
  await start('santander');ok(await $('officeFields').isVisible()&&!await $('bnaFields').isVisible()&&!await $('credicoopFields').isVisible()&&!await $('transfersFields').isVisible()&&(await $('officeHelp').textContent()).includes('confirmá con el banco'),'Santander muestra un solo bloque de datos con su ayuda');
  ok(await $('officeJurisdictionLabel').isVisible()&&!await $('officeDateLabel').isVisible()&&await $('officeRepeatedLabel').isVisible(),'Santander pide jurisdicción y no pide otra fecha');
  await $('officeJurisdiction').selectOption('42');await $('officeConfirmed').check();await consult();ok((await $('summary').textContent()).includes('6 pagos Santander · J42')&&(await $('summary').textContent()).includes('09/10/2026'),'resumen de Santander con cantidad, jurisdicción y fecha de pago');
  ok(JSON.stringify(await visible(['txt','xlsx','csv','txt2']))===JSON.stringify({txt:false,xlsx:true,csv:true,txt2:false})&&(await $('xlsx').textContent()).includes('planilla Santander J42 (6)'),'Santander ofrece la planilla y el CSV de control, sin TXT');
  ok(await $('rows').locator('tr').count()===24&&(await $('rows').textContent()).includes('Va en otro archivo'),'la revisión muestra los 24 recibos con el motivo de cada uno');
  file=await download('xlsx');let book=unzipSync(file.bytes);const pagos=santanderPagosRead(strFromU8(book['xl/worksheets/sheet2.xml']),strFromU8(book['xl/sharedStrings.xml']));
  ok(file.name==='ACREDITACION SANTANDER 10.2026- JUR.42.xlsx'&&pagos.records.length===6&&pagos.records.every(r=>r.cbu.startsWith('072')&&r.date==='09/10/2026')&&JSON.stringify(pagos.layout.headers)===JSON.stringify(SANTANDER_TEMPLATE.headers),'planilla descargada: 6 pagos Santander con los títulos de la plantilla');
  ok((await $('status').textContent()).includes('6 pagos en la planilla Santander de J42'),'el mensaje final dice qué se descargó');ok((await download('csv')).bytes.length>1000,'CSV de control de Santander descargado');

  // HTC
  await start('htc');ok(await $('officeDateLabel').isVisible()&&(await $('officeDateText').textContent()).includes('Fecha de la liquidación')&&!await $('officeRepeatedLabel').isVisible(),'el Tribunal pide la fecha de la liquidación y no pregunta por CBU repetidos');
  await $('officeJurisdiction').selectOption('all');await $('officeDate').fill('2026-10-31');await $('officeConfirmed').check();await consult();ok(JSON.stringify(await visible(['txt','xlsx','csv']))===JSON.stringify({txt:true,xlsx:false,csv:false}),'el Tribunal ofrece sólo su TXT');
  file=await download('txt');const tribunal=htc78Read(file.bytes);ok(file.name==='HTC 10.2026- ACREDITACION.txt'&&tribunal.records.length===12&&tribunal.records.every(r=>r.date==='2026-10-31')&&file.bytes.length===12*80,'archivo HTC: 12 renglones de 78 posiciones con la fecha de la liquidación');

  // Planilla de control general
  await start('general');ok(!await $('officeJurisdictionLabel').isVisible()&&!await $('officeDateLabel').isVisible(),'la planilla general no pide jurisdicción ni otra fecha');await $('officeConfirmed').check();await consult();
  ok((await $('summary').textContent()).includes('24 recibos · en archivos: 24 · sin archivo: 0')&&(await $('summary').textContent()).includes('Concilia'),'la planilla general concilia los 24 recibos');
  file=await download('xlsx');book=unzipSync(file.bytes);ok(file.name==='PLANILLA CONTROL GENERAL 10.2026.xlsx'&&[...strFromU8(book['xl/workbook.xml']).matchAll(/<sheet name="([^"]+)"/g)].map(m=>m[1]).join()==='Resumen,CRED J42,CRED J55,SANT J42,SANT J55,TRANSF VARIAS,NAC J42,NAC J55','planilla general con una hoja por banco y jurisdicción');
  // Con un recibo sin cuenta, la planilla general igual se puede descargar y lo muestra; los archivos de pago se frenan.
  f.accounts.configuration.definition.accounts.splice(4,1);await start('general');await $('officeConfirmed').check();await consult();ok((await $('summary').textContent()).includes('sin archivo: 1')&&(await $('summary').textContent()).includes('No concilia todavía'),'un recibo sin cuenta queda a la vista en la planilla general');
  file=await download('xlsx');ok(strFromU8(unzipSync(file.bytes)['xl/workbook.xml']).includes('SIN ARCHIVO'),'la planilla general se descarga con la hoja «SIN ARCHIVO»');
  await start('santander');await $('officeJurisdiction').selectOption('42');await $('officeConfirmed').check();await consult();await $('confirm').check();ok(await $('xlsx').isDisabled()&&(await $('issues').textContent()).includes('sin cuenta aprobada vigente'),'con un recibo sin cuenta, la planilla Santander no se puede descargar');
  f=fixture();await start('control');ok(!await $('officeFields').isVisible()&&!await $('txt').isVisible(),'la planilla de control completo sigue como antes');await consult();ok(JSON.stringify(await visible(['xlsx','csv']))===JSON.stringify({xlsx:true,csv:true}),'el control completo conserva Excel y CSV');

  await start('santander');for(const width of [320,390,1280]){await page.setViewportSize({width,height:950});await page.screenshot({path:path.join(output,'oficina-'+width+'.png'),fullPage:true});ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'sin desborde horizontal a '+width);}
  ok(posts===0,'el navegador no hace ningún POST ni presentación bancaria');ok(!requests.some(r=>!/^(?:\/assets\/|\/api\/internal-|\/$|\/favicon\.ico$)/.test(r.path)),'el navegador no sale de los datos de prueba');assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(output,'result.json'),JSON.stringify({ok:true,checks,downloads:downloads.length,posts,requestCount:requests.length,errors,sourceMode:assetsMode,browser:browserName,transport:'synthetic-get-fixtures',sqlExecuted:false,realHandlersUsed:false,municipalAcceptance:false,bankAcceptance:false},null,2)+'\n');console.log(JSON.stringify({ok:true,checks:checks.length,downloads:downloads.length,sourceMode:assetsMode,sqlExecuted:false}));
}catch(e){fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({ok:false,message:e.message,stack:e.stack,checks,errors,sqlExecuted:false,transport:'synthetic-get-fixtures'},null,2)+'\n');console.error(e);process.exitCode=1;}finally{await page?.close().catch(()=>{});await browser?.close().catch(()=>{});await new Promise(resolve=>server?server.close(resolve):resolve());}

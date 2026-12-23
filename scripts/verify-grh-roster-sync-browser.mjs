// «Bajas y altas desde GRH» en un navegador real, con el navegador en INGLÉS (en-US) para probar que todas las fechas
// salen dd/mm/aaaa. Respuestas sintéticas (tests/fixtures/grh-roster-sync-synthetic.js); nada llega a una API municipal.
// Prueba: lectura local del respaldo .sql.gz, comparación, «Preparar todo» con cuerpo exacto (sólo legajo, fecha y
// motivo), reenvío con la misma clave, quien preparó no ve «Aprobar todo», otra persona aprueba todo, y la cuenta sin
// la capacidad explícita ve por qué no puede preparar.
import fs from 'node:fs';import path from 'node:path';import zlib from 'node:zlib';import os from 'node:os';import assert from 'node:assert/strict';import {chromium} from 'playwright';
import {C, DUMP, ROSTER} from '../tests/fixtures/grh-roster-sync-synthetic.js';
const root=fs.realpathSync(new URL('..',import.meta.url));
const arg=process.argv.slice(2);const output=path.resolve(arg[0]?.startsWith('--output=')?arg[0].slice(9):'verification/grh-roster-sync-browser');
assert.ok(output.startsWith(path.join(root,'verification')+path.sep));fs.mkdirSync(output,{recursive:true});
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'grh-sync-'));const dump=path.join(tmp,'grh_respaldo_sintetico.sql.gz');fs.writeFileSync(dump,zlib.gzipSync(Buffer.from(DUMP,'latin1')));
const origin='http://127.0.0.1:4373',checks=[];const check=(ok,label)=>{assert.ok(ok,label);checks.push(label);};
const roster=(permissions)=>({version:'native-employment-sync-roster.v1',today:'2026-12-03',sourceCompanyId:7,rows:ROSTER.rows,permissions});
const item=(n,kind,status='pending')=>({legajo:String(1000+n),contractId:C(n),basis:kind==='void'?'none':'egress',kind,date:kind==='void'?null:'2026-10-31',since:kind==='void'?'2024-01':null,fallback:false,proposalId:C(90+n),employeeName:'PERSONA SINTETICA '+(1000+n),status});
const batch=(canReview,status='pending',items=[item(1,'terminate'),item(4,'terminate'),item(3,'void')])=>({id:C(90),backupDate:'2026-11-29',firstMonth:'2024-01',createdAt:'2026-12-03T15:04:00Z',authorLabel:'Responsable sintético',status,decision:status==='pending'?null:{decision:'approve',reviewerLabel:'Revisora sintética',decidedAt:'2026-12-03T16:00:00Z',results:items.map(x=>({legajo:x.legajo,kind:x.kind,status:'approved'}))},items,skipped:[],canReview});
const pending=batches=>({version:'native-employment-sync-pending.v1',batches});
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
async function scenario(label,plan){
 const context=await browser.newContext({viewport:{width:1100,height:900},locale:'en-US',timezoneId:'America/New_York'});const posts=[];const script=[...plan];
 await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
  if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="es"><head><meta charset="utf-8"><link rel="stylesheet" href="/assets/grh-roster-sync.css"></head><body><main><p>FIXTURE SINTÉTICA · no es una API municipal</p><details data-grh-sync open></details></main><script type="module">import {mountGrhRosterSync} from "/assets/grh-roster-sync-ui.js";</script></body></html>'});
  if(u.pathname==='/api/internal-employment-sync'){
   const step=script.shift();assert.ok(step,label+': pedido inesperado '+req.method()+' '+u.search);
   const got=req.method()==='POST'?'POST':u.searchParams.get('resource');assert.equal(got,step.expect,label+': orden de pedidos');
   if(req.method()==='POST')posts.push({body:JSON.parse(req.postData()),key:req.headers()['idempotency-key']});
   if(step.abort)return route.abort('connectionreset');
   return route.fulfill({status:step.status??200,contentType:'application/json',body:JSON.stringify({ok:(step.status??200)<400,...((step.status??200)<400?{data:step.body}:{code:step.code,error:step.error})})});}
  const file=path.resolve(root,'.'+u.pathname);if(!file.startsWith(path.join(root,'assets')+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
  return route.fulfill({contentType:file.endsWith('.css')?'text/css':'text/javascript',body:fs.readFileSync(file)});});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(8000);
 await page.goto(origin+'/');
 return {page,posts,done:async()=>{check(!errors.length,label+': sin errores de página '+errors.join(' | '));check(script.length===0,label+': se usaron todas las respuestas previstas');await context.close();}};
}
const prepared={version:'native-employment-sync.v1',operation:'prepare',batchId:C(90),status:'pending',terminate:1,void:1,fallback:0,skipped:[],replayed:false};

// 1. Quien prepara (dueño con la capacidad explícita): lee el respaldo, destilda uno, prepara; el primer envío se corta y se reenvía con la misma clave.
{const s=await scenario('preparar',[{expect:'roster',body:roster({canPrepare:true,prepareBlocked:null,canReview:false})},{expect:'pending',body:pending([])},
  {expect:'POST',abort:true},{expect:'POST',status:201,body:prepared},{expect:'roster',body:roster({canPrepare:true,prepareBlocked:null,canReview:false})},{expect:'pending',body:pending([batch(false,'pending',[item(1,'terminate'),item(3,'void')])])}]);
 const p=s.page;await p.getByText(/^Padrón propio: 7 legajos activos al 03\/12\/2026\.$/).waitFor();
 await p.getByLabel('Archivo de GRH',{exact:true}).setInputFiles(dump);await p.getByText(/^Comparación lista:/).waitFor();
 check(await p.getByText('Comparación lista: 1 baja por egreso, 1 baja por falta de liquidación, 1 corrección de alta, 2 avisos.').isVisible(),'preparar: resumen de la comparación');
 check(await p.getByRole('cell',{name:'31/10/2026'}).isVisible()&&await p.getByRole('cell',{name:'01/11/2026'}).isVisible(),'preparar: último día y egreso en dd/mm/aaaa con el navegador en inglés');
 check(await p.getByRole('cell',{name:'06/2025'}).first().isVisible(),'preparar: meses en mm/aaaa');
 check(await p.getByText(/Respaldo de GRH del 29\/11\/2026 · último mes liquidado 11\/2026/).isVisible(),'preparar: fecha del respaldo tomada del archivo');
 check(await p.getByRole('heading',{name:'Aviso: en GRH y no en el padrón propio (1)'}).isVisible(),'preparar: aviso de alta faltante');
 check(await p.getByRole('heading',{name:'Aviso: cobraron hace poco pero no el último mes (1)'}).isVisible(),'preparar: aviso de quien cobró hace poco');
 check(await p.getByRole('button',{name:'Preparar todo (3 movimientos)'}).isEnabled(),'preparar: todo tildado por defecto');
 await p.getByLabel('Incluir legajo 1004').uncheck();await p.getByRole('button',{name:'Preparar todo (2 movimientos)'}).click();
 await p.getByText(/^No se confirmó el envío/).waitFor();
 await p.getByRole('button',{name:'Preparar todo (2 movimientos)'}).click();await p.getByText(/^Lote preparado: 1 baja y 1 corrección de alta/).waitFor();
 check(JSON.stringify(s.posts[0].body)===JSON.stringify({operation:'prepare',payload:{version:'native-employment-sync.v1',backupDate:'2026-11-29',firstMonth:'2024-01',items:[{legajo:'1001',basis:'egress',date:'2026-10-31',since:null},{legajo:'1003',basis:'none',date:null,since:'2024-01'}]}}),'preparar: el cuerpo lleva sólo legajo, fecha y motivo de lo tildado');
 check(s.posts[0].key===s.posts[1].key&&JSON.stringify(s.posts[0].body)===JSON.stringify(s.posts[1].body),'preparar: el reenvío usa la misma clave y el mismo contenido');
 check(!/SINTETICA|Nombre|reason/.test(JSON.stringify(s.posts)),'preparar: no se envían nombres ni texto libre');
 await p.getByRole('heading',{name:'Lote esperando aprobación'}).waitFor();
 check(await p.getByText('Preparado por Responsable sintético el 03/12/2026 12:04 · respaldo de GRH del 29/11/2026 · 1 baja y 1 corrección de alta.').isVisible(),'preparar: resumen del lote con fecha y hora es-AR (hora de Mendoza)');
 check(await p.getByRole('button',{name:/^Aprobar todo/}).count()===0,'preparar: quien preparó no ve «Aprobar todo»');
 check(!(await p.getByLabel('Archivo de GRH',{exact:true}).isVisible()),'preparar: no se ofrece otro lote mientras hay uno pendiente');
 await p.screenshot({path:path.join(output,'preparar.png'),fullPage:true});await s.done();}

// 2. Otra persona aprueba todo.
{const approved={version:'native-employment-sync.v1',operation:'review',batchId:C(90),status:'approved',applied:3,notApplied:0,alreadyDecided:0,results:[],replayed:false};
 const s=await scenario('aprobar',[{expect:'roster',body:roster({canPrepare:false,prepareBlocked:'propose',canReview:true})},{expect:'pending',body:pending([batch(true)])},{expect:'POST',status:201,body:approved},
  {expect:'roster',body:roster({canPrepare:false,prepareBlocked:'propose',canReview:true})},{expect:'pending',body:pending([batch(false,'approved',[item(1,'terminate','approved'),item(4,'terminate','approved'),item(3,'void','approved')])])}]);
 const p=s.page;await p.getByRole('button',{name:'Aprobar todo (3)'}).click();await p.getByText('Lote aprobado: 3 movimientos aplicados.').waitFor();
 check(JSON.stringify(s.posts[0].body)===JSON.stringify({operation:'review',payload:{version:'native-employment-sync.v1',batchId:C(90),decision:'approve'}}),'aprobar: una sola decisión para todo el lote');
 check(await p.getByText(/^Aprobado por Revisora sintética el 03\/12\/2026 13:00 · respaldo del 29\/11\/2026 · 3 aprobadas, 0 rechazadas, 0 no aplicadas\.$/).isVisible(),'aprobar: resultado del último lote en dd/mm/aaaa');
 await p.screenshot({path:path.join(output,'aprobar.png'),fullPage:true});await s.done();}

// 3. Cuenta sin legajo vigente y sin la capacidad explícita: explica qué falta; no ofrece preparar.
{const s=await scenario('sin capacidad',[{expect:'roster',body:roster({canPrepare:false,prepareBlocked:'capability',canReview:false})},{expect:'pending',body:pending([])}]);
 const p=s.page;await p.getByText(/Preparar bajas desde GRH sin legajo vigente/).waitFor();
 check(await p.getByLabel('Archivo de GRH',{exact:true}).count()===0||!(await p.getByLabel('Archivo de GRH',{exact:true}).isVisible()),'sin capacidad: no se ofrece cargar el respaldo');await s.done();}

await browser.close();fs.rmSync(tmp,{recursive:true,force:true});
fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify({checks},null,1));
console.log(checks.length+' comprobaciones OK');

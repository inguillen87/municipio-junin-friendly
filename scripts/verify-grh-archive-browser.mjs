// «Archivo histórico de GRH» en un navegador real, con el navegador en INGLÉS (en-US, hora de Nueva York) para probar que
// fechas, meses e importes salen en formato es-AR. Respaldo y respuestas SINTÉTICOS; nada llega a una API municipal.
// Prueba: quien importa lee el .sql.gz en el navegador, sube las partes (huella de cada parte = la del manifiesto y = la
// del armado en Node), otra persona revisa y aprueba, y quien consulta busca por legajo y por mes y abre el recibo con
// «Fuente: GRH (histórico)», a 390 y 320 px sin desborde horizontal. También la cuenta sin acceso.
import fs from 'node:fs';import path from 'node:path';import zlib from 'node:zlib';import os from 'node:os';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {chromium} from 'playwright';
import {syntheticDump} from '../tests/fixtures/grh-archive-synthetic.js';
import {buildImport} from './grh-archive-import.mjs';
const root=fs.realpathSync(new URL('..',import.meta.url));
const arg=process.argv.slice(2);const output=path.resolve(arg[0]?.startsWith('--output=')?arg[0].slice(9):'verification/grh-archive-browser');
assert.ok(output.startsWith(path.join(root,'verification')+path.sep));fs.mkdirSync(output,{recursive:true});
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'grh-archive-'));const dump=path.join(tmp,'grh_junin.backup_2026112915_sintetico.sql.gz');fs.writeFileSync(dump,zlib.gzipSync(syntheticDump({legajos:6}).text));
const nodeBody=await buildImport(dump);
const origin='http://127.0.0.1:4374',checks=[];const check=(ok,label)=>{assert.ok(ok,label);checks.push(label);};
const sha=t=>crypto.createHash('sha256').update(t,'utf8').digest('hex');
const IID='11111111-2222-4333-8444-555555555555';
// API falsa con estado: una importación que se sube, se revisa y se aprueba.
function fakeApi(){
 const s={imports:[],active:null,parts:new Map(),posts:[],reads:0};
 const summary=(me)=>s.imports.map(i=>({...i,manifest:Object.fromEntries(Object.entries(i.manifest).filter(([k])=>k!=='parts')),partsReceived:s.parts.size,receivedSeqs:i.state==='uploading'?[...s.parts.keys()]:[],mine:me==='importa',
  canUpload:i.state==='uploading'&&me==='importa',canReview:i.state==='ready'&&me==='revisa'}));
 const handle=(me,method,u,body)=>{
  if(me==='sin-acceso')return [403,{ok:false,code:'GRH_ARCHIVE_FORBIDDEN',error:'Tu cuenta no permite esta operación del archivo histórico.'}];
  if(method==='GET'&&u.searchParams.get('resource')==='status')return [200,{ok:true,data:{version:'grh-archive-status.v1',activeImportId:s.active,imports:summary(me),recentReads:me==='revisa'&&s.reads?[{kind:'search',legajo:1001,period:null,runType:null,results:4,by:'Lectora sintética',at:'2026-12-03T15:04:00Z'}]:[],readCount:s.reads,permissions:{canImport:me==='importa',canReview:me==='revisa'}}}];
  if(method==='POST'){s.posts.push({me,body});const p=body.payload;
   if(body.operation==='start'){const i={id:IID,state:'uploading',source:p.source,manifest:p.manifest,manifestSha256:'c'.repeat(64),partCount:p.manifest.parts.length,importedBy:'Importadora sintética',importedAt:'2026-12-03T15:04:00Z',decision:null};s.imports=[i];s.full=p;return [201,{ok:true,data:{version:'grh-archive-start.v1',importId:IID,resumed:false,summary:summary(me)[0]}}];}
   if(body.operation==='part'){const i=s.imports[0];const decl=i.manifest.parts[p.seq];if(sha(p.data)!==decl[2])return [409,{ok:false,code:'GRH_ARCHIVE_PART_MISMATCH',error:'La parte no coincide.'}];s.parts.set(p.seq,JSON.parse(p.data));if(s.parts.size===i.partCount)i.state='ready';return [201,{ok:true,data:{seq:p.seq,rows:decl[1],replayed:false}}];}
   if(body.operation==='decide'){const i=s.imports[0];i.state='approved';i.decision={command:'approve',by:'Revisora sintética',at:'2026-12-03T16:00:00Z',verification:{matches:true}};s.active=IID;return [201,{ok:true,data:{command:'approve',matches:true}}];}
  }
  const receipts=[...s.parts.entries()].filter(([k])=>s.imports[0].manifest.parts[k][0]==='receipts').flatMap(([,rows])=>rows);
  const people=new Map([...s.parts.entries()].filter(([k])=>s.imports[0].manifest.parts[k][0]==='employees').flatMap(([,rows])=>rows));
  const prov={label:'Fuente: GRH (histórico)',importId:IID,sourceSha256:s.imports[0]?.source.sha256,sourceName:s.imports[0]?.source.name,sourceCompletedOn:'2026-11-29',company:'1',importedBy:'Importadora sintética',importedAt:'2026-12-03T15:04:00Z',approved:!!s.active,approvedBy:s.active?'Revisora sintética':null,approvedAt:s.active?'2026-12-03T16:00:00Z':null};
  if(method==='GET'&&u.searchParams.get('resource')==='search'){s.reads++;const leg=u.searchParams.get('legajo'),per=u.searchParams.get('period');
   const items=receipts.filter(r=>(!leg||r[0]===leg)&&(!per||r[1].padStart(4,'0')+'-'+r[2].padStart(2,'0')===per)).map(r=>({legajo:+r[0],name:people.get(r[0])?.name??null,period:r[1].padStart(4,'0')+'-'+r[2].padStart(2,'0'),year:r[1],month:+r[2],runType:r[3],paidOn:r[4],agreement:r[5],lines:r[9].length,netPayable:r[9].find(l=>l[0]==='999')?.[2]??null}))
    .sort((a,b)=>b.period.localeCompare(a.period));
   return [200,{ok:true,data:{version:'grh-archive-search.v1',provenance:prov,total:items.length,page:0,pageSize:200,items,employee:leg?people.get(leg)??null:null,import:u.searchParams.get('import')}}];}
  if(method==='GET'&&u.searchParams.get('resource')==='receipt'){s.reads++;const q=k=>u.searchParams.get(k);const r=receipts.find(x=>x[0]===q('legajo')&&x[1]===q('year')&&x[2]===q('month')&&x[3]===q('type')&&x[4]===q('paid'));
   const c=s.full.concepts;return [200,{ok:true,data:{version:'grh-archive-receipt.v1',provenance:prov,receipt:{legajo:+r[0],period:r[1].padStart(4,'0')+'-'+r[2].padStart(2,'0'),year:r[1],month:+r[2],runType:r[3],paidOn:r[4],agreement:r[5],costCenter:r[6],sector:r[7],payPlace:r[8],lineCount:r[9].length,netPayable:r[9].find(l=>l[0]==='999')?.[2]??null,
    lines:r[9].map(l=>({code:l[0],name:c[l[0]]?.[0]??null,type:c[l[0]]?.[1]??null,group:c[l[0]]?.[2]??null,quantity:l[1],amount:l[2]}))},employee:people.get(r[0])??null,atDate:{period:'2008-03',runType:'M',paidOn:'2008-03-31',data:{category:'CAT 3',agreement:'CONVENIO SINTETICO'}},run:null}}];}
  return [400,{ok:false,code:'GRH_ARCHIVE_QUERY_INVALID',error:'Consulta inválida.'}];
 };
 return {s,handle};
}
const api=fakeApi();
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
async function open(me,width){
 const context=await browser.newContext({viewport:{width,height:900},locale:'en-US',timezoneId:'America/New_York'});
 await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
  if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/grh-archive.css"><style>body{margin:0;font-family:sans-serif}main{padding:10px}</style></head><body><main><p>FIXTURE SINTÉTICA · no es una API municipal</p></main><script type="module">import {mountGrhArchive} from "/assets/grh-archive-panel.js";mountGrhArchive(document.querySelector("main")).show();</script></body></html>'});
  if(u.pathname==='/api/internal-grh-archive'){const [status,body]=api.handle(me,req.method(),u,req.method()==='POST'?JSON.parse(req.postData()):null);return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});}
  const file=path.resolve(root,'.'+u.pathname);if(!file.startsWith(path.join(root,'assets')+path.sep)||!fs.existsSync(file))return route.fulfill({status:404,body:''});
  return route.fulfill({contentType:file.endsWith('.css')?'text/css':'text/javascript',body:fs.readFileSync(file)});});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);await page.goto(origin+'/');
 return {page,done:async()=>{check(!errors.length,me+': sin errores de página '+errors.join(' | '));await context.close();}};
}
const noOverflow=async(p,label)=>check(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),label+': sin desborde horizontal');

// 1. Quien importa: lee el respaldo en el navegador y lo sube por partes.
{const {page:p,done}=await open('importa',1100);await p.getByText('No hay archivo aprobado. Podés importar el respaldo de GRH.').waitFor();
 await p.getByLabel('Respaldo de GRH').setInputFiles(dump);await p.getByRole('button',{name:'Leer respaldo'}).click();await p.getByText(/^Respaldo leído en/).waitFor();
 const facts=await p.locator('[data-ga-manifest]').innerText();
 check(/Recibos\s+24/.test(facts)&&/Desde\s+03\/2008/.test(facts)&&/Hasta\s+06\/2008/.test(facts),'importar: cantidades y meses mm/aaaa del manifiesto');
 check(/Recibos con año fuera de rango en GRH \(se conservan tal cual\)\s+6/.test(facts),'importar: avisa los años mal cargados en GRH sin cambiarlos');
 await p.getByRole('button',{name:'Subir al archivo histórico'}).click();await p.getByText('Importación completa. Ahora otra persona que aprueba recibos la revisa y la aprueba.').waitFor();
 const start=api.s.posts.find(x=>x.body.operation==='start').body.payload;
 check(JSON.stringify(start.manifest.parts)===JSON.stringify(nodeBody.manifest.parts),'importar: las huellas de las partes del navegador son las mismas que las del armado en Node');
 check(start.source.sha256===nodeBody.source.sha256&&start.source.completedOn==='2026-11-29','importar: huella SHA-256 del respaldo y fecha del respaldo');
 check(api.s.posts.filter(x=>x.body.operation==='part').length===start.manifest.parts.length,'importar: una solicitud por parte');
 check(!(await p.getByRole('button',{name:'Aprobar archivo histórico'}).isEnabled()),'importar: quien importó no puede aprobar');
 await p.screenshot({path:path.join(output,'importar.png'),fullPage:true});await done();}

// 2. Otra persona revisa (busca recibos de la importación sin aprobar) y aprueba.
{const {page:p,done}=await open('revisa',1100);await p.getByText('Importación lista: todas las partes llegaron con la huella declarada.').waitFor();
 await p.getByLabel('Comprobar la huella con el archivo (opcional)').setInputFiles(dump);await p.getByText('La huella coincide: es el mismo respaldo.').waitFor();check(true,'revisar: la huella del archivo coincide');
 await p.getByRole('button',{name:'Buscar recibos de esta importación'}).click();await p.getByLabel('Legajo').fill('1002');await p.getByRole('button',{name:'Buscar',exact:true}).click();
 await p.getByText('Encontré 4 recibo(s).').waitFor();check(api.s.reads===1,'revisar: la búsqueda se hizo sobre la importación en revisión');
 await p.getByRole('button',{name:'Aprobar archivo histórico'}).click();await p.getByText('Marcá que revisaste las cantidades y algunos recibos.').waitFor();
 await p.getByLabel('Revisé las cantidades y algunos recibos.').check();await p.getByRole('button',{name:'Aprobar archivo histórico'}).click();
 await p.getByText('Archivo histórico aprobado: ya se puede consultar.').waitFor();
 const decide=api.s.posts.find(x=>x.body.operation==='decide');check(decide.me==='revisa'&&JSON.stringify(decide.body.payload)===JSON.stringify({importId:IID,command:'approve',sourceSha256:nodeBody.source.sha256}),'revisar: aprueba otra persona con la huella del respaldo');
 check(await p.getByText('Archivo vigente: 03/2008 a 06/2008').isVisible(),'revisar: archivo vigente con su rango');
 await done();}

// 3. Quien consulta, en el celular (390 y 320 px): busca por legajo y por mes y abre el recibo.
for(const width of [390,320]){const {page:p,done}=await open('consulta',width);await p.getByText('Archivo histórico disponible. Buscá por legajo o por mes.').waitFor();
 check(!(await p.locator('[data-ga-import]').isVisible())&&!(await p.locator('[data-ga-review]').isVisible()),width+': sin importar ni aprobar para quien sólo consulta');
 await p.getByLabel('Mes (mm/aaaa)').fill('13/2008');await p.getByRole('button',{name:'Buscar',exact:true}).click();await p.getByText('Escribí el mes como mm/aaaa (por ejemplo 03/2008).').waitFor();
 await p.getByLabel('Mes (mm/aaaa)').fill('4/2008');await p.getByRole('button',{name:'Buscar',exact:true}).click();await p.getByText('Encontré 6 recibo(s).').waitFor();
 check(await p.getByText('04/2008').first().isVisible()&&await p.getByText('30/04/2008').first().isVisible(),width+': mes mm/aaaa y pago dd/mm/aaaa con el navegador en inglés');
 await p.getByLabel('Mes (mm/aaaa)').fill('');await p.getByLabel('Legajo').fill('1001');await p.getByRole('button',{name:'Buscar',exact:true}).click();await p.getByText('Encontré 4 recibo(s).').waitFor();
 check(await p.getByText('$ 890,36').first().isVisible(),width+': neto con formato es-AR');await noOverflow(p,width+' px resultados');
 await p.locator('tr',{hasText:'04/2008'}).getByRole('button',{name:'Ver recibo'}).click();
 const rec=p.locator('[data-ga-receipt]');await rec.getByText('Fuente: GRH (histórico)').waitFor();
 const text=await rec.innerText();
 check(/Recibo histórico · 04\/2008 · M · Mensuales/.test(text)&&/BASICO SINTETICO/.test(text)&&/\$ 1\.000,40/.test(text)&&/Neto a pagar: \$ 890,36/.test(text),width+': recibo con conceptos, importes es-AR y neto');
 check(/Haberes/.test(text)&&/Descuentos/.test(text)&&/Contribuciones patronales/.test(text)&&/Totales del recibo/.test(text),width+': recibo agrupado por tipo de concepto');
 check(/Legajo a esa fecha/.test(text)&&/CAT 3/.test(text)&&/31\/12\/2015|01\/02\/2001|Ingreso/.test(text),width+': datos del legajo a esa fecha');
 check(/Procedencia: respaldo grh_junin\.backup_2026112915_sintetico\.sql\.gz del 29\/11\/2026/.test(text)&&/aprobado por Revisora sintética el 03\/12\/2026 13:00/.test(text),width+': procedencia con fecha y hora es-AR (Mendoza)');
 await noOverflow(p,width+' px recibo');await p.screenshot({path:path.join(output,'recibo-'+width+'.png'),fullPage:true});
 await rec.getByRole('button',{name:'Volver a la búsqueda'}).click();check(await p.getByText('Encontré 4 recibo(s).').isVisible()||await p.locator('[data-ga-results]').isVisible(),width+': vuelve a la búsqueda');
 await done();}

// 4. Cuenta sin acceso.
{const {page:p,done}=await open('sin-acceso',390);await p.getByText('Tu cuenta no tiene acceso al archivo histórico de GRH (es para quien consulta recibos).').waitFor();check(!(await p.locator('[data-ga-search]').isVisible()),'sin acceso: no hay búsqueda');await done();}

await browser.close();fs.rmSync(tmp,{recursive:true,force:true});
fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify({checks},null,1));
console.log(checks.length+' comprobaciones OK');

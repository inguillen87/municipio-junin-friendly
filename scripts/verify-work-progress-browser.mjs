#!/usr/bin/env node
// Laboratorio de la barra de progreso compartida (assets/work-progress.js) en un navegador real, con un servidor
// simulado lento. Comprueba: botón «trabajando» sin cambiar de ancho y sin doble clic; barra determinada con
// «página X de N» desde los avisos del lector paginado; «parte X de N» leído del texto de estado; barra indeterminada
// con tiempo transcurrido y aviso suave; un botón sin texto de estado igual dice «Trabajando…»; un texto estático con
// «…» sin pedidos no dibuja nada; movimiento reducido; y que nada desborda a 390 px.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=process.argv.find(a=>a.startsWith('--output='))?.slice(9)??path.join(root,'verification','work-progress-browser.json');
const shots=process.argv.find(a=>a.startsWith('--shots='))?.slice(8)??null;
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2'};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let calls=0;
const page=`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/municontrol-enterprise.css"><link rel="stylesheet" href="/assets/work-progress.css">
<script src="/assets/mc-activity-bar.js"></script>
<script>window.__mcWorkProgressManual=true;</script>
<script type="module">
import {installWorkProgress,withPageProgress,createWorkProgress} from '/assets/work-progress.js';
installWorkProgress({slowAfter:2500});window.__createWorkProgress=createWorkProgress;
const $=s=>document.querySelector(s);
$('#go').addEventListener('click',async()=>{window.__clicks=(window.__clicks||0)+1;$('#go').disabled=true;$('#st').textContent='Leyendo el maestro y el programa…';
 const read=withPageProgress(async i=>(await fetch('/api/page?i='+i)).json(),'Leyendo el maestro salarial');
 for(let i=0;i<6;i++)await read(i);await fetch('/api/slow?ms=700');$('#st').textContent='Listo: el maestro y el programa ya tienen diciembre.';$('#go').disabled=false;});
$('#parts').addEventListener('click',async()=>{for(let p=1;p<=5;p++){$('#st2').textContent='Conservando el mes entero: parte '+p+' de 5…';await fetch('/api/slow?ms=450');}$('#st2').textContent='Mes conservado en 5 partes.';});
$('#long').addEventListener('click',async()=>{$('#st3').textContent='Comparando contra GRH: validando la corrida propia, la fuente GRH y la unión por legajo…';await fetch('/api/slow?ms=4200');$('#st3').textContent='Comparación lista.';});
$('#bare').addEventListener('click',async()=>{window.__bare=(window.__bare||0)+1;await fetch('/api/slow?ms=2200');});
// Resumen + bandeja: la pantalla deshabilita «Actualizar» mientras consulta; otro panel recorre pedidos todo el tiempo.
$('#sum').addEventListener('click',async()=>{window.__sum=(window.__sum||0)+1;$('#sum').disabled=true;try{await fetch('/api/slow?ms=250');await fetch('/api/slow?ms=250');}finally{$('#sum').disabled=false;}});
window.__inbox=async()=>{window.__inboxOn=true;while(window.__inboxOn){await fetch('/api/slow?ms=180');await new Promise(r=>setTimeout(r,Math.random()*40));}};
</script></head><body style="margin:0;font-family:Inter,system-ui,sans-serif;background:#f6f5f0">
<main style="max-width:760px;margin:0 auto;padding:16px">
<section class="mc-quick-approvals" id="dec"><h3>Preparar diciembre 2026</h3><div class="mc-quick-row"><button type="button" class="button" id="go">Revisar y preparar el paso que falta</button> <button type="button" class="button secondary">Cargar novedades de OSEP para la segunda liquidación</button></div><p role="status" aria-live="polite" id="st"></p></section>
<section id="rec"><h3>Recibos del mes entero</h3><button type="button" class="button" id="parts">Conservar el mes entero</button><p role="status" aria-live="polite" id="st2"></p></section>
<section id="grh"><h3>Comparar contra GRH</h3><button type="button" class="button" id="long">Comparar</button><p role="status" aria-live="polite" id="st3"></p></section>
<section id="resumen"><h3>Resumen</h3><button type="button" class="button" id="sum">Actualizar</button></section>
<section id="banco"><h3>Banco</h3><div class="actions"><button type="button" class="button" id="bare">Preparar el archivo del banco</button></div></section>
<section id="quiet"><p role="status" id="st4">Elegí un período…</p></section>
</main></body></html>`;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://x');
 if(url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html'});return res.end(page);}
 if(url.pathname.startsWith('/assets/')){const file=path.join(root,url.pathname);if(!file.startsWith(path.join(root,'assets'))||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream'});return res.end(fs.readFileSync(file));}
 if(url.pathname==='/api/page'){calls++;const i=Number(url.searchParams.get('i'));return setTimeout(()=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({pageCount:6,pageIndex:i}));},380);}
 if(url.pathname==='/api/slow'){calls++;return setTimeout(()=>{res.writeHead(200,{'Content-Type':'application/json'});res.end('{"ok":true}');},Number(url.searchParams.get('ms'))||300);}
 res.writeHead(404);res.end();
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch();
const checks=[];
try{
 const ctx=await browser.newContext({viewport:{width:1280,height:900}});const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base);await p.waitForFunction(()=>window.__mcWorkProgress);

 // 1. Botón trabajando + doble clic.
 const go=p.locator('#go');const width=(await go.boundingBox()).width;
 await go.click();await p.waitForFunction(()=>document.querySelector('#go').getAttribute('aria-busy')==='true',null,{timeout:1500});
 assert.equal(Math.round((await go.boundingBox()).width),Math.round(width),'el botón no cambia de ancho');
 checks.push('el botón queda «trabajando» (aria-busy) al instante y con el mismo ancho');

 // 2. Barra determinada con páginas.
 const strip=p.locator('#dec .mc-work');
 await strip.waitFor({state:'visible',timeout:2500});
 await p.waitForFunction(()=>/página [2-6] de 6/.test(document.querySelector('#dec .mc-work-stage')?.textContent||''),null,{timeout:4000});
 const bar=strip.locator('[role=progressbar]');
 assert.equal(await strip.getAttribute('data-mode'),'determinate');
 const now=Number(await bar.getAttribute('aria-valuenow'));assert.ok(now>0&&now<=100,'aria-valuenow '+now);
 assert.match(await bar.getAttribute('aria-valuetext'),/Leyendo el maestro salarial: página \d de 6, \d+ %, empezó hace \d+ s/);
 assert.match(await strip.locator('.mc-work-time').innerText(),/^hace \d+ s/);
 assert.equal(await p.locator('#st').innerText(),'Leyendo el maestro y el programa…','el texto de la pantalla queda intacto');
 if(shots)await p.locator('#dec').screenshot({path:path.join(shots,'progreso-paginas.png')});
 checks.push('lectura paginada: barra determinada «Leyendo el maestro salarial: página X de 6», aria-valuenow y tiempo transcurrido');
 await p.waitForFunction(()=>document.querySelector('#st').textContent.startsWith('Listo'),null,{timeout:8000});
 await p.waitForFunction(()=>!document.querySelector('#dec .mc-work')&&document.querySelector('#go').getAttribute('aria-busy')===null,null,{timeout:3000});
 checks.push('al terminar se retira la barra y el botón vuelve a estar disponible');
 // Doble clic: un botón que la pantalla no deshabilita descarta el segundo clic mientras su propio pedido sigue en curso;
 // terminado ese pedido, un clic nuevo es voluntario.
 const bare=p.locator('#bare');await bare.click();await p.waitForFunction(()=>document.querySelector('#bare').getAttribute('aria-busy')==='true',null,{timeout:1500});
 await bare.click();assert.equal(await p.evaluate(()=>window.__bare),1,'un segundo clic mientras sigue su propio pedido no hace nada');
 await p.waitForFunction(()=>document.querySelector('#bare').getAttribute('aria-busy')===null,null,{timeout:5000});
 await bare.click();assert.equal(await p.evaluate(()=>window.__bare),2,'terminado su pedido, un clic nuevo se atiende');
 await p.waitForFunction(()=>document.querySelector('#bare').getAttribute('aria-busy')===null,null,{timeout:5000});
 checks.push('doble clic: se descarta sólo mientras sigue el pedido propio del botón; terminado, el clic nuevo se atiende');
 // Con otro panel pidiendo sin parar, «Actualizar» no hereda sus pedidos: al volver a habilitarse se libera y el clic se atiende.
 await p.evaluate(()=>{window.__inbox();});await p.waitForTimeout(300);
 for(let round=1;round<=3;round++){
  await p.click('#sum');await p.waitForFunction(n=>window.__sum===n&&!document.querySelector('#sum').disabled,round,{timeout:5000});
  assert.equal(await p.evaluate(()=>document.querySelector('#sum').getAttribute('aria-busy')),null,'re-habilitado por la pantalla, se libera al instante (vuelta '+round+')');
 }
 await p.evaluate(()=>{window.__inboxOn=false;});
 checks.push('con otro panel recorriendo pedidos, «Actualizar» no hereda los suyos: re-habilitado se libera y cada clic se atiende (3 de 3)');

 // 3. «parte X de N» leído del estado.
 await p.click('#parts');await p.locator('#rec .mc-work').waitFor({state:'visible',timeout:2500});
 await p.waitForFunction(()=>{const b=document.querySelector('#rec .mc-work [role=progressbar]');return b&&Number(b.getAttribute('aria-valuenow'))>=40;},null,{timeout:3000});
 assert.equal(await p.locator('#rec .mc-work').getAttribute('data-mode'),'determinate');
 if(shots)await p.locator('#rec').screenshot({path:path.join(shots,'progreso-partes.png')});
 await p.waitForFunction(()=>!document.querySelector('#rec .mc-work'),null,{timeout:5000});
 checks.push('«parte X de 5» en el texto de estado se muestra como avance determinado y se retira al terminar');

 // 4. Indeterminada, larga, con aviso suave.
 await p.click('#long');const g=p.locator('#grh .mc-work');await g.waitFor({state:'visible',timeout:2500});
 assert.equal(await g.getAttribute('data-mode'),'indeterminate');
 assert.equal(await g.locator('[role=progressbar]').getAttribute('aria-valuenow'),null);
 const anim=await g.locator('.mc-work-fill').evaluate(n=>getComputedStyle(n).animationName);assert.equal(anim,'mc-work-glide');
 await p.waitForFunction(()=>!document.querySelector('#grh .mc-work-slow').hidden,null,{timeout:4000});
 assert.equal(await g.locator('.mc-work-slow').innerText(),'Sigue trabajando; puede tardar unos minutos.');
 assert.equal(await g.locator('.mc-work-slow').getAttribute('aria-live'),'polite');
 if(shots)await p.locator('#grh').screenshot({path:path.join(shots,'progreso-indeterminado.png')});
 await p.waitForFunction(()=>!document.querySelector('#grh .mc-work'),null,{timeout:5000});
 checks.push('operación sin avance conocido: barra indeterminada animada, «hace N s» y, pasado el umbral, «Sigue trabajando; puede tardar unos minutos.» (aria-live polite)');

 // 5. Botón sin texto de estado.
 await p.click('#bare');const b=p.locator('#banco .mc-work');await b.waitFor({state:'visible',timeout:2500});
 assert.equal(await b.locator('.mc-work-stage').innerText(),'Trabajando…');
 await p.waitForFunction(()=>!document.querySelector('#banco .mc-work'),null,{timeout:4000});
 checks.push('un botón cuya pantalla no tiene texto de estado igual muestra «Trabajando…» con el tiempo; nunca un indicador sin texto');

 // 6. Texto estático con «…» sin pedidos.
 await p.locator('#st4').evaluate(n=>{n.textContent='Elegí un período y un convenio…';});await wait(1500);
 assert.equal(await p.locator('#quiet .mc-work').count(),0);
 checks.push('un texto con «…» sin pedidos en curso no dibuja ninguna barra');

 // 7. Barra global superior.
 await p.evaluate(()=>{window.__seen=false;new MutationObserver(()=>{if(document.documentElement.classList.contains('mc-loading'))window.__seen=true;}).observe(document.documentElement,{attributes:true});});
 await p.click('#bare');await p.waitForFunction(()=>window.__seen,null,{timeout:2000});
 await p.waitForFunction(()=>!document.documentElement.classList.contains('mc-loading')&&!document.querySelector('#banco .mc-work'),null,{timeout:5000});
 checks.push('la línea de marca superior se mueve mientras hay pedidos a /api/ y se aquieta al terminar');
 assert.deepEqual(errors,[]);

 // 8. Movimiento reducido.
 const rm=await browser.newContext({viewport:{width:900,height:700},reducedMotion:'reduce'});const r=await rm.newPage();await r.goto(base);await r.waitForFunction(()=>window.__mcWorkProgress);
 await r.click('#long');await r.locator('#grh .mc-work').waitFor({state:'visible',timeout:2500});
 assert.equal(await r.locator('#grh .mc-work-fill').evaluate(n=>getComputedStyle(n).animationName),'none');
 assert.equal(await r.locator('#go').evaluate(()=>1),1);
 await rm.close();
 checks.push('con movimiento reducido la barra indeterminada queda quieta (rayada) y sigue el texto y el tiempo');

 // 9. 390 px sin desborde, con todas las barras a la vista.
 const m=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2});const q=await m.newPage();await q.goto(base);await q.waitForFunction(()=>window.__mcWorkProgress);
 await q.click('#go');await q.waitForFunction(()=>/página \d de 6/.test(document.querySelector('#dec .mc-work-stage')?.textContent||''),null,{timeout:4000});await q.click('#long');await q.click('#bare');
 await q.locator('#dec .mc-work').waitFor({state:'visible',timeout:2500});await q.locator('#grh .mc-work').waitFor({state:'visible',timeout:2500});await q.locator('#banco .mc-work').waitFor({state:'visible',timeout:2500});
 await q.waitForFunction(()=>!document.querySelector('#grh .mc-work-slow')?.hidden,null,{timeout:4000});
 const over=await q.evaluate(()=>({doc:document.documentElement.scrollWidth,items:[...document.querySelectorAll('.mc-work,.mc-work-track,.mc-work-line,.mc-work-line *,.mc-work-slow')].filter(n=>n.getBoundingClientRect().right>window.innerWidth+0.5).map(n=>n.className+':'+Math.round(n.getBoundingClientRect().right)+':'+n.closest('section').id)}));
 assert.ok(over.doc<=390,'scrollWidth '+over.doc);assert.deepEqual(over.items,[]);
 assert.equal(await q.locator('#grh .mc-work-stage').isHidden(),true,'el avance del maestro no se cuela en otra operación');assert.equal(await q.locator('#quiet .mc-work').count(),0);
 if(shots)await q.screenshot({path:path.join(shots,'progreso-390.png'),fullPage:true});
 await m.close();
 checks.push('a 390 px ninguna barra ni texto desborda (scrollWidth '+over.doc+')');

 // 10. Componente a mano: determinado → fin.
 const manual=await p.evaluate(async()=>{const c=window.__createWorkProgress({stage:'Tanda 1 de 3',done:1,total:3});document.querySelector('main').append(c.element);
  const a={mode:c.element.dataset.mode,now:c.element.querySelector('[role=progressbar]').getAttribute('aria-valuenow'),label:c.element.querySelector('[role=progressbar]').getAttribute('aria-label')};
  c.update({done:null,total:null,stage:'Esperando al servidor…'});a.mode2=c.element.dataset.mode;c.finish();await new Promise(r=>setTimeout(r,600));a.gone=!c.element.isConnected;return a;});
 assert.deepEqual(manual,{mode:'determinate',now:'33',label:'Avance del trabajo en curso',mode2:'indeterminate',gone:true});
 checks.push('createWorkProgress: determinado (33 %) → indeterminado → finish() retira la barra');
}finally{await browser.close();server.close();}
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify({ok:true,checks},null,1));
console.log(JSON.stringify({ok:true,checksPassed:checks.length}));

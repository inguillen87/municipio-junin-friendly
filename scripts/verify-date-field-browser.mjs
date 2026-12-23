#!/usr/bin/env node
// Laboratorio del campo de fecha y de mes es-AR (assets/date-field.js) en un navegador en INGLÉS (como Edge en inglés).
// Comprueba: muestra dd/mm/aaaa y «noviembre de 2026»; escribir con o sin barras deja el valor ISO en el campo original
// y dispara input/change; lo que la pantalla escribe en el original se ve; error claro si no se entiende o está fuera de
// rango; un campo creado como en la baja de un legajo (type puesto después, «Último día de vigencia») funciona; el
// original sigue aceptando fill() de las pruebas; el botón de calendario existe; disabled se refleja; 390 px sin desborde.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=process.argv.find(a=>a.startsWith('--output='))?.slice(9)??path.join(root,'verification','date-field-browser.json');
const shots=process.argv.find(a=>a.startsWith('--shots='))?.slice(8)??null;
const types={'.js':'text/javascript','.css':'text/css'};
const page=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/municontrol-enterprise.css"><link rel="stylesheet" href="/assets/date-field.css"><script type="module" src="/assets/date-field.js"></script></head>
<body style="margin:0;background:#f6f5f0"><main style="max-width:720px;margin:0 auto;padding:16px">
<p><label>Desde <input type="date" id="desde" min="2026-01-01" max="2026-12-31" value="2026-11-30"></label></p>
<p><label>Mes <input type="month" id="mes" value="2026-11"></label></p>
<p id="baja"></p><p id="log"></p>
<script>
 window.events=[];for(const id of ['desde','mes'])for(const t of ['input','change'])document.getElementById(id).addEventListener(t,e=>events.push(id+':'+t+':'+e.target.value));
 // Igual que la baja de un legajo: se crea, se le pone el tipo y recién después se agrega.
 setTimeout(()=>{const label=document.createElement('label');label.textContent='Último día de vigencia de la baja (inclusive)';const date=document.createElement('input');date.type='date';date.required=true;date.addEventListener('change',()=>{document.getElementById('log').textContent='baja '+date.value;});label.append(date);document.getElementById('baja').append(label);window.baja=date;},50);
</script></main></body></html>`;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://x');
 if(url.pathname==='/')return res.writeHead(200,{'Content-Type':'text/html'}),res.end(page);
 if(url.pathname.startsWith('/assets/')){const file=path.join(root,url.pathname);if(!file.startsWith(path.join(root,'assets'))||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream'});return res.end(fs.readFileSync(file));}
 res.writeHead(404);res.end();
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch({args:['--lang=en-US']});const checks=[];
try{
 const ctx=await browser.newContext({locale:'en-US',viewport:{width:1100,height:800}});const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base);await p.waitForFunction(()=>window.baja&&document.querySelectorAll('.mc-date').length===3);
 const desde=p.locator('#desde').locator('xpath=..').locator('.mc-date-text'),mes=p.locator('#mes').locator('xpath=..').locator('.mc-date-text');
 assert.equal(await desde.inputValue(),'30/11/2026');assert.equal(await mes.inputValue(),'noviembre de 2026');
 assert.equal(await desde.getAttribute('aria-label'),'Desde (día/mes/año)');assert.equal(await p.getByLabel('Desde',{exact:true}).evaluate(n=>n.id),'desde','la etiqueta sigue nombrando al campo original');
 checks.push('en un navegador en inglés se ve 30/11/2026 y «noviembre de 2026»');
 await desde.fill('15102026');await desde.press('Tab');
 assert.equal(await p.locator('#desde').inputValue(),'2026-10-15');assert.equal(await desde.inputValue(),'15/10/2026');
 assert.ok((await p.evaluate(()=>events)).includes('desde:change:2026-10-15'));
 await mes.fill('3/2026');await mes.press('Tab');assert.equal(await p.locator('#mes').inputValue(),'2026-03');assert.equal(await mes.inputValue(),'marzo de 2026');
 await mes.fill('diciembre 2026');await mes.press('Enter');assert.equal(await p.locator('#mes').inputValue(),'2026-12');
 checks.push('escribir 15102026, 3/2026 o «diciembre 2026» deja el valor ISO en el campo original y avisa input/change');
 await desde.fill('31/02/2026');await desde.press('Tab');
 assert.equal(await p.locator('#desde').locator('xpath=..').locator('.mc-date-msg').innerText(),'No se entiende la fecha. Escribila como dd/mm/aaaa, por ejemplo 30/11/2026.');
 assert.equal(await desde.getAttribute('aria-invalid'),'');assert.equal(await p.locator('#desde').inputValue(),'2026-10-15','un error no cambia el valor');
 await desde.fill('01/01/2027');await desde.press('Tab');assert.equal(await p.locator('#desde').locator('xpath=..').locator('.mc-date-msg').innerText(),'Tiene que ser hasta 31/12/2026.');
 if(shots)await p.locator('main').screenshot({path:path.join(shots,'fecha-error.png')});
 await desde.fill('1/12/2026');await desde.press('Tab');assert.equal(await p.locator('#desde').locator('xpath=..').locator('.mc-date-msg').isHidden(),true);assert.equal(await p.locator('#desde').inputValue(),'2026-12-01');
 checks.push('fecha imposible o fuera de rango: mensaje claro en castellano, sin cambiar el valor; corregida, el mensaje se va');
 await p.evaluate(()=>{document.getElementById('desde').value='2026-06-05';document.getElementById('mes').disabled=true;});
 await p.waitForFunction(()=>document.querySelector('#mes').parentElement.querySelector('.mc-date-text').disabled);
 assert.equal(await desde.inputValue(),'05/06/2026');
 await p.locator('#desde').fill('2026-07-09');assert.equal(await desde.inputValue(),'09/07/2026');
 checks.push('lo que la pantalla escribe en el original (o fill de las pruebas) se ve en castellano; deshabilitado se refleja');
 const baja=p.locator('#baja .mc-date-text');assert.equal(await baja.getAttribute('aria-label'),'Último día de vigencia de la baja (inclusive) (día/mes/año)');assert.equal(await baja.evaluate(n=>n.required),true);
 await baja.fill('30/11/2026');await baja.press('Tab');await p.waitForFunction(()=>document.getElementById('log').textContent==='baja 2026-11-30');
 assert.equal(await p.locator('#baja .mc-date-pick').getAttribute('aria-label'),'Elegir la fecha en el calendario');
 checks.push('«Último día de vigencia» de una baja, creado por código: se escribe 30/11/2026 y la pantalla recibe 2026-11-30; tiene botón de calendario');
 assert.deepEqual(errors,[]);
 const m=await browser.newContext({locale:'en-US',viewport:{width:390,height:800}});const q=await m.newPage();await q.goto(base);await q.waitForFunction(()=>document.querySelectorAll('.mc-date').length===3);
 const wide=await q.evaluate(()=>document.documentElement.scrollWidth);assert.ok(wide<=390,'scrollWidth '+wide);
 if(shots)await q.screenshot({path:path.join(shots,'fecha-390.png')});await m.close();
 checks.push('a 390 px los campos entran sin desborde');
}finally{await browser.close();server.close();}
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify({ok:true,checks},null,1));
console.log(JSON.stringify({ok:true,checksPassed:checks.length}));

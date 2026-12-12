#!/usr/bin/env node
// Laboratorio de Novedades «quién hace qué»: los módulos reales de las tarjetas (Aprobar todo, Preparar aguinaldo,
// Habilitar docentes, Preparar diciembre, Arraigo y garantía, Convivencia con GRH) y el bloque «Tenés N cosas para aprobar», con un servidor simulado.
// Comprueba: el bloque aparece sólo con pendientes que esta cuenta puede decidir, lleva a cada circuito y su botón abre
// «Aprobar todo» y trae la lista; las tarjetas se distinguen por rol; ningún botón se repite; al tocar «Preparar
// diciembre 2026» la barra muestra «Leyendo el maestro salarial: página X de N»; y nada desborda a 390 px.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=process.argv.find(a=>a.startsWith('--output='))?.slice(9)??path.join(root,'verification','novelty-roles-browser.json');
const shots=process.argv.find(a=>a.startsWith('--shots='))?.slice(8)??null;
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2'};
// Maestro sintético de 5 páginas (bytes sin significado: la verificación final falla, a propósito, después de leerlas).
const PAGE=256*1024,total=4*PAGE+100,bytes=Buffer.alloc(total,0x20),sha=crypto.createHash('sha256').update(bytes).digest('hex');
const frame=i=>({version:'native-salary-stream.v1',scopeVersion:'a'.repeat(64),snapshotSha256:sha,totalBytes:total,pageBytes:PAGE,pageCount:5,pageIndex:i,hex:bytes.subarray(i*PAGE,Math.min(total,(i+1)*PAGE)).toString('hex')});
const asked=[];
const page=`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/municontrol-enterprise.css"><link rel="stylesheet" href="/assets/work-progress.css">
<script src="/assets/mc-activity-bar.js"></script><script type="module" src="/assets/work-progress.js"></script>
<script type="module">
import {mountApproverBanner} from '/assets/novelty-approver-banner.js';
import {mountQuickApprovals} from '/assets/approvals-quick.js';
import {mountSacPrepare} from '/assets/sac-prepare-panel.js';
const head=document.querySelector('.page-head'),host=document.getElementById('ownNativeBulkNovelties');
const callout=document.createElement('section');callout.id='para-aprobar';head.after(callout);mountApproverBanner(callout);
const mk=id=>{const s=document.createElement('section');s.id=id;host.before(s);return s;};
mountQuickApprovals(mk('aprobar'));mountSacPrepare(mk('aguinaldo'));
const doc=mk('docentes'),dec=mk('diciembre'),ag=mk('arraigo-garantia'),grh=mk('convivencia-grh');
await Promise.all([import('/assets/docentes-enable-panel.js').then(m=>m.mountDocentesEnable(doc)),import('/assets/diciembre-2026-panel.js').then(m=>m.mountDecemberPrepare(dec)),
 import('/assets/arraigo-garantia-panel.js').then(m=>m.mountArraigoGarantia(ag)),import('/assets/grh-coexistence-panel.js').then(m=>m.mountGrhCoexistence(grh))]);
window.__ready=true;
</script></head><body style="margin:0;background:#f6f5f0"><main id="mainContent" style="max-width:980px;margin:0 auto;padding:16px"><div id="pageContent">
<section class="page-head"><div><h1 id="pageTitle">Cargar novedades de nómina</h1></div></section>
<section id="ownNativeBulkNovelties"></section></div></main></body></html>`;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://x');const send=(s,v,ms=0)=>setTimeout(()=>{res.writeHead(s,{'Content-Type':'application/json'});res.end(JSON.stringify(v));},ms);
 if(url.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html'});return res.end(page);}
 if(url.pathname.startsWith('/assets/')){const file=path.join(root,url.pathname);if(!file.startsWith(path.join(root,'assets'))||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream'});return res.end(fs.readFileSync(file));}
 asked.push(url.pathname+url.search);
 if(url.pathname==='/api/internal-native-salary'&&url.searchParams.get('resource')==='stream')return send(200,{ok:true,data:frame(Number(url.searchParams.get('page')))},450);
 return send(503,{ok:false,code:'LAB_UNAVAILABLE',error:'Laboratorio: sin datos.'},300);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch();const checks=[];
try{
 const ctx=await browser.newContext({viewport:{width:1280,height:1000}});const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base);await p.waitForFunction(()=>window.__ready,null,{timeout:15000});
 const callout=p.locator('#para-aprobar');
 assert.equal(await callout.isHidden(),true,'sin lectura de pendientes no se muestra nada');
 await p.evaluate(()=>document.dispatchEvent(new CustomEvent('mc:pending-counts',{detail:{circuits:[{key:'m',title:'Maestro salarial',href:'/nomina#maestro',count:2,reviewable:0}]}})));
 assert.equal(await callout.isHidden(),true,'lo que preparó la misma persona no cuenta');
 await p.evaluate(()=>document.dispatchEvent(new CustomEvent('mc:pending-counts',{detail:{circuits:[{key:'n',title:'Novedades',href:'/novedades-nomina#aprobar',count:4,reviewable:3},{key:'r',title:'Reglas de cálculo',href:'/nomina#reglas',count:2,reviewable:2},{key:'a',title:'Altas',href:'/nomina#altas',error:true}]}})));
 await callout.waitFor({state:'visible'});
 assert.equal(await callout.locator('h2').innerText(),'Tenés 5 cosas para aprobar');
 assert.deepEqual(await callout.locator('li a').evaluateAll(a=>a.map(x=>[x.textContent,x.getAttribute('href')])),[['Novedades','/novedades-nomina#aprobar'],['Reglas de cálculo','/nomina#reglas']]);
 const order=await p.evaluate(()=>[...document.querySelectorAll('#pageContent > section')].map(s=>s.id||s.className));
 assert.deepEqual(order.slice(0,3),['page-head','para-aprobar','aprobar']);
 checks.push('«Tenés 5 cosas para aprobar» aparece arriba de todo sólo con lo que esta cuenta puede decidir, con un enlace por circuito');

 const roles=await p.evaluate(()=>[...document.querySelectorAll('.mc-quick-approvals')].map(s=>[s.id,s.dataset.cardRole,s.querySelector('.mc-card-role')?.textContent,getComputedStyle(s).borderLeftColor]));
 assert.deepEqual(roles.map(r=>r.slice(0,3)),[['aprobar','aprobar','Para quien aprueba'],['aguinaldo','preparar','Para quien prepara · lo aprueba otra persona'],['docentes','preparar','Para quien prepara · lo aprueba otra persona'],['diciembre','preparar','Para quien prepara · lo aprueba otra persona'],['arraigo-garantia','preparar','Para quien prepara · lo aprueba otra persona'],['convivencia-grh','preparar','Para quien prepara · lo aprueba otra persona']]);
 const what=await p.evaluate(()=>[...document.querySelectorAll('.mc-quick-approvals[data-card-role=preparar]')].map(s=>({id:s.id,dt:[...s.querySelectorAll('.mc-what dt')].filter(d=>d.getClientRects().length).map(d=>d.textContent),big:[...s.querySelectorAll('button')].filter(b=>!b.hidden&&b.getClientRects().length).map(b=>b.className),status:!!s.querySelector('.mc-big-status[role=status]')})));
 for(const w of what){assert.deepEqual(w.dt,['Para qué sirve','Qué hace','Dónde impacta','Qué sigue'],w.id);assert.deepEqual(w.big,['button mc-big-action'],w.id+': una sola acción');assert.ok(w.status,w.id);}
 assert.notEqual(roles[0][3],roles[1][3],'aprobar y preparar se distinguen por color');
 const labels=await p.locator('#pageContent button').evaluateAll(b=>b.filter(x=>!x.hidden&&x.getClientRects().length).map(x=>x.textContent.trim()));
 assert.equal(new Set(labels).size,labels.length,'ningún botón visible se repite: '+labels.join(' | '));
 for(const l of ['Preparar el aguinaldo del semestre','Preparar docentes y aguinaldo','Preparar diciembre 2026','Preparar arraigo y garantía docentes','Preparar el redondeo como GRH'])assert.ok(labels.includes(l),l);
 if(shots)await p.screenshot({path:path.join(shots,'novedades-roles.png'),fullPage:true});
 checks.push('las tarjetas dicen para quién son (aprobar en verde, preparar en gris); cada tarjeta para preparar muestra «Para qué sirve · Qué hace · Dónde impacta · Qué sigue» y un solo botón grande, con nombres distintos');

 const before=asked.length;
 await callout.getByRole('button',{name:'Ver y aprobar ahora'}).click();
 await p.waitForFunction(()=>/Consultando|Ya aparecen|pendiente|No hay|Laboratorio|No se/.test(document.querySelector('[data-quick-status]').textContent)&&document.activeElement?.id==='aprobar',null,{timeout:5000});
 assert.ok(asked.length>before,'trae los pendientes de «Aprobar todo»');
 checks.push('«Ver y aprobar ahora» lleva a «Aprobar todo lo del mes» y trae la lista');

 // «Arraigo y garantía» lee el maestro al abrir (para mostrar los mínimos vigentes): se espera que termine esa lectura.
 const streams=()=>asked.filter(a=>a.startsWith('/api/internal-native-salary?resource=stream')).length;
 for(let i=0;i<100&&streams()<5;i++)await p.waitForTimeout(100);await p.waitForTimeout(800);
 await p.getByRole('button',{name:'Preparar diciembre 2026'}).click();
 await p.waitForFunction(()=>/Leyendo el maestro salarial: página [2-5] de 5/.test(document.querySelector('#diciembre .mc-work-stage')?.textContent||''),null,{timeout:8000});
 assert.equal(await p.locator('#diciembre [data-dec-go]').getAttribute('aria-busy'),'true');
 assert.equal(await p.locator('#docentes .mc-work').count(),0,'la barra queda en su tarjeta');
 if(shots)await p.locator('#diciembre').screenshot({path:path.join(shots,'novedades-diciembre-leyendo.png')});
 await p.waitForFunction(()=>!/…$/.test(document.querySelector('[data-dec-status]').textContent)&&!document.querySelector('#diciembre .mc-work'),null,{timeout:15000});
 const fin=await p.locator('[data-dec-status]').innerText();
 assert.match(fin,/^No se pudo preparar diciembre 2026\. .+ QUÉ HACER: /,'el error dice qué pasó y qué hacer');assert.doesNotMatch(fin,/[A-Z]{3,}_[A-Z_]+/,'sin códigos');
 checks.push('al tocar «Preparar diciembre 2026» el botón queda trabajando y la barra muestra «Leyendo el maestro salarial: página X de 5»; al terminar se retira y el error dice qué pasó y qué hacer, sin códigos');
 assert.deepEqual(errors,[]);

 const m=await browser.newContext({viewport:{width:390,height:844}});const q=await m.newPage();await q.goto(base);await q.waitForFunction(()=>window.__ready,null,{timeout:15000});
 await q.evaluate(()=>document.dispatchEvent(new CustomEvent('mc:pending-counts',{detail:{circuits:[{key:'n',title:'Novedades',href:'/novedades-nomina#aprobar',count:12,reviewable:12},{key:'r',title:'Datos de contratos del período',href:'/nomina#reglas',count:3,reviewable:null}]}})));
 await q.locator('#para-aprobar').waitFor({state:'visible'});
 const wide=await q.evaluate(()=>({doc:document.documentElement.scrollWidth,items:[...document.querySelectorAll('#para-aprobar,#para-aprobar *,.mc-card-role')].filter(n=>n.getBoundingClientRect().right>innerWidth+0.5).map(n=>n.tagName+'.'+n.className)}));
 assert.deepEqual(wide.items,[]);
 if(shots)await q.screenshot({path:path.join(shots,'novedades-390.png')});
 await m.close();
 checks.push('a 390 px el bloque y las etiquetas entran sin desborde');
}finally{await browser.close();server.close();}
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify({ok:true,checks},null,1));
console.log(JSON.stringify({ok:true,checksPassed:checks.length}));

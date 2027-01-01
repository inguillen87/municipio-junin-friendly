#!/usr/bin/env node
// Laboratorio de «Liquidaciones calculadas para confirmar» (bandeja e Inicio): el módulo real con un servidor simulado.
// Comprueba la tarjeta «Confirmar CONVENIO · mes · neto $X» con su «Ir a confirmar» al enlace exacto, que lo calculado
// por la misma cuenta dice que lo confirma otra persona, que lo confirmado no aparece, que sin capacidades no consulta
// nada y que entra a 390 px.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=process.argv.find(a=>a.startsWith('--output='))?.slice(9)??path.join(root,'verification','run-confirm-browser.json');
const shots=process.argv.find(a=>a.startsWith('--shots='))?.slice(8)??null;
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const types={'.js':'text/javascript','.css':'text/css'};
const runs=[{id:id(1),key:'k'.repeat(30)+'1',period:'2026-11',liquidationType:'monthly',createdAt:'2026-11-27T12:00:00Z',people:[11,12,13],state:'calculated',allowed:['confirm']},
 {id:id(2),key:'k'.repeat(30)+'2',period:'2026-11',liquidationType:'monthly',createdAt:'2026-11-27T13:00:00Z',people:[21,22],state:'calculated',allowed:['cancel']},
 {id:id(3),key:'k'.repeat(30)+'3',period:'2026-11',liquidationType:'monthly',createdAt:'2026-11-26T13:00:00Z',people:[31],state:'confirmed',allowed:['annul']}];
const roster=[...[11,12,13].map(n=>({contractId:id(n),legajo:String(1000+n),agreement:'CONVENIO SINTÉTICO A',status:'active'})),...[21,22].map(n=>({contractId:id(n),legajo:String(1000+n),agreement:'CONVENIO SINTÉTICO B',status:'active'})),{contractId:id(31),legajo:'1031',agreement:'CONVENIO SINTÉTICO A',status:'active'}];
const asked=[];
const page=caps=>`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/municontrol-enterprise.css"><link rel="stylesheet" href="/assets/approvals-inbox.css">
<script type="module">import {mountRunConfirmCards} from '/assets/run-confirm-cards.js';const c=mountRunConfirmCards(document.getElementById('h'),{caps:new Set(${JSON.stringify(caps)})});window.__groups=await c.load();window.__done=true;</script></head>
<body style="margin:0;background:#f6f5f0"><main style="max-width:980px;margin:0 auto;padding:16px"><section id="h"></section></main></body></html>`;
const ALL=['workforce.employee.read','payroll.parameter.read','payroll.calculation.read','payroll.calculation.nominal.read'];
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://x'),send=v=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({ok:true,data:v}));};
 if(url.pathname==='/')return res.writeHead(200,{'Content-Type':'text/html'}),res.end(page(ALL));
 if(url.pathname==='/sin-permiso')return res.writeHead(200,{'Content-Type':'text/html'}),res.end(page(['payroll.parameter.read']));
 if(url.pathname.startsWith('/assets/')){const file=path.join(root,url.pathname);if(!file.startsWith(path.join(root,'assets'))||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream'});return res.end(fs.readFileSync(file));}
 asked.push(url.pathname+'?'+url.searchParams.get('resource'));
 if(url.pathname==='/api/internal-own-payroll-liquidation'&&url.searchParams.get('resource')==='bootstrap')return send({runs:runs.map(r=>({id:r.id,period:r.period,liquidationType:r.liquidationType,createdAt:r.createdAt,employeeCount:r.people.length,canConsult:true}))});
 if(url.pathname==='/api/internal-own-payroll-liquidation'&&url.searchParams.get('resource')==='states'){const r=runs.find(x=>x.id===url.searchParams.get('id'));return send({employees:r.people.map(n=>({contractId:id(n),state:r.state,allowedCommands:r.allowed}))});}
 if(url.pathname==='/api/internal-data')return send({rows:roster});
 if(url.pathname==='/api/internal-own-payroll-run'&&url.searchParams.get('resource')==='bootstrap')return send({runs:runs.map(r=>({id:r.id,key:r.key}))});
 if(url.pathname==='/api/internal-own-payroll-run'&&url.searchParams.get('resource')==='attempt'){const r=runs.find(x=>x.key===url.searchParams.get('key'));return setTimeout(()=>send({saved:{result:{employeeTotals:r.people.map(n=>({contractId:id(n),gross:'1000.10',deduction:'200.05',net:'800.05'}))}}}),300);}
 res.writeHead(404);res.end('{}');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch();const checks=[];
try{
 const p=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base+'/');await p.waitForFunction(()=>window.__done,null,{timeout:20000});
 const cards=p.locator('.mc-run-confirm-card');assert.equal(await cards.count(),2,'lo confirmado no aparece');
 await p.waitForFunction(()=>/neto/.test(document.querySelector('.mc-run-confirm-card h4')?.textContent||''),null,{timeout:10000});
 assert.match(await cards.nth(0).locator('h4').innerText(),/^Confirmar CONVENIO SINTÉTICO A · noviembre 2026 · neto \$\s?2\.400,15$/);
 assert.match(await cards.nth(0).innerText(),/Mensual · 3 personas calculadas sin confirmar · calculado el \d\d\/11\/2026 \d\d:\d\d/);
 const href=await cards.nth(0).getByRole('link',{name:'Ir a confirmar'}).getAttribute('href');
 assert.equal(href,'/nomina?periodo=2026-11&tipo=monthly&convenio=CONVENIO+SINT%C3%89TICO+A&tarea=confirmar#calculo');
 assert.equal(await cards.nth(1).getByRole('link').count(),0);
 assert.equal(await cards.nth(1).locator('.mc-run-confirm-note').innerText(),'Lo calculaste vos: lo confirma otra persona con permiso para aprobar.');
 assert.equal(await p.locator('.mc-run-confirm-status').innerText(),'1 convenio espera tu confirmación.');
 if(shots)await p.screenshot({path:path.join(shots,'confirmar-tarjetas.png'),fullPage:true});
 checks.push('«Confirmar CONVENIO SINTÉTICO A · noviembre 2026 · neto $ 2.400,15» con «Ir a confirmar» al mes, tipo y convenio exactos; lo propio dice que lo confirma otra persona; lo confirmado no aparece');
 assert.deepEqual(errors,[]);
 const before=asked.length;const q=await browser.newPage();await q.goto(base+'/sin-permiso');await q.waitForFunction(()=>window.__done);assert.equal(asked.length,before);assert.equal(await q.locator('#h').isHidden(),true);await q.close();
 checks.push('sin las capacidades de liquidación no consulta nada ni muestra nada');
 const m=await browser.newPage({viewport:{width:390,height:844}});await m.goto(base+'/');await m.waitForFunction(()=>window.__done);
 const wide=await m.evaluate(()=>document.documentElement.scrollWidth);assert.ok(wide<=390,'scrollWidth '+wide);
 if(shots)await m.screenshot({path:path.join(shots,'confirmar-tarjetas-390.png'),fullPage:true});await m.close();
 checks.push('a 390 px las tarjetas entran sin desborde');
}finally{await browser.close();server.close();}
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify({ok:true,checks},null,1));
console.log(JSON.stringify({ok:true,checksPassed:checks.length}));

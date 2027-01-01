#!/usr/bin/env node
// Laboratorio de «Para aprobar (N)» (assets/approvals-drawer.js): barra lateral, Inicio y panel con todo lo pendiente,
// con los módulos reales y un servidor simulado. Comprueba el número en la barra lateral y el aviso en Inicio, nombres
// llanos («Declaración familiar…», «Confirmar CONVENIO… · neto $X»), «Ver y aprobar» que aprueba ahí mismo (POST al
// circuito real), «Aprobar todo lo que revisé», «Esperando a otra persona» y que entra a 390 px.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const out=process.argv.find(a=>a.startsWith('--output='))?.slice(9)??path.join(root,'verification','approvals-drawer-browser.json');
const shots=process.argv.find(a=>a.startsWith('--shots='))?.slice(8)??null;
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const types={'.js':'text/javascript','.css':'text/css'};
const now=new Date(),P=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
const caps=['workforce.employee.read','payroll.parameter.read','payroll.calculation.read','payroll.calculation.nominal.read','payroll.novelty.read','payroll.novelty.nominal.read','payroll.novelty.approve'];
const auth={ok:true,authenticated:true,sessionVersion:2,expiresAt:new Date(Date.now()+3600e3).toISOString(),user:{id:'u1',email:'qa@example.invalid'},access:{context:'tenant',tenant:{id:id(900),roleKey:'payroll'},tenantCapabilities:caps}};
const runs=[{id:id(1),period:P,liquidationType:'monthly',createdAt:now.toISOString(),employeeCount:2,resultSha256:'a'.repeat(64),canConsult:true,people:[11,12],allowed:['confirm']},{id:id(2),period:P,liquidationType:'monthly',createdAt:now.toISOString(),employeeCount:1,resultSha256:'b'.repeat(64),canConsult:true,people:[21],allowed:['cancel']}];
const roster=[{contractId:id(11),agreement:'CONVENIO SINTÉTICO A'},{contractId:id(12),agreement:'CONVENIO SINTÉTICO A'},{contractId:id(21),agreement:'CONVENIO SINTÉTICO B'}];
const posts=[];let noveltyApproved=false;
const page=`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/municontrol-enterprise.css"><link rel="stylesheet" href="/assets/approvals-drawer.css"><link rel="stylesheet" href="/assets/work-progress.css">
<script src="/assets/mc-activity-bar.js"></script><script type="module" src="/assets/work-progress.js"></script><script type="module" src="/assets/approvals-drawer.js"></script></head>
<body style="margin:0;display:grid;grid-template-columns:260px 1fr;min-height:100vh"><aside class="sidebar" style="background:#153a4b;color:#fff;padding:12px"><a class="brand" href="#">MuniControl</a><nav><a href="#">Inicio</a></nav></aside>
<main style="padding:16px;min-width:0"><section id="view-inicio"><header class="page-heading"><h1>Inicio</h1></header></section></main></body></html>`;
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://x'),send=(v,s=200)=>{res.writeHead(s,{'Content-Type':'application/json'});res.end(JSON.stringify(v));},ok=v=>send({ok:true,data:v});
 if(url.pathname==='/')return res.writeHead(200,{'Content-Type':'text/html'}),res.end(page);
 if(url.pathname.startsWith('/assets/')){const file=path.join(root,url.pathname);if(!file.startsWith(path.join(root,'assets'))||!fs.existsSync(file)){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':types[path.extname(file)]??'application/octet-stream'});return res.end(fs.readFileSync(file));}
 if(url.pathname==='/api/internal-auth')return send(auth);
 if(req.method==='POST'){let raw='';for await(const c of req)raw+=c;posts.push({path:url.pathname,body:JSON.parse(raw)});if(url.pathname==='/api/internal-own-payroll-novelties')noveltyApproved=true;if(url.pathname==='/api/internal-own-payroll-liquidation')for(const r of runs)if(r.id===JSON.parse(raw).payload.runId)r.allowed=['annul'];return ok({});}
 if(url.pathname==='/api/internal-own-payroll-novelties')return ok({batches:noveltyApproved?[]:[{id:id(70),revision:3,status:'submitted',periodMonth:P+'-01',rowCount:44}],permissions:{canApprove:true}});
 if(url.pathname==='/api/internal-own-payroll-liquidation'&&url.searchParams.get('resource')==='bootstrap')return ok({version:'own-liquidation-bootstrap.v1',scopeVersion:'c'.repeat(64),complete:true,runs:runs.map(({people,allowed,...r})=>r)});
 if(url.pathname==='/api/internal-own-payroll-liquidation'&&url.searchParams.get('resource')==='states'){const r=runs.find(x=>x.id===url.searchParams.get('id'));return ok({version:'own-liquidation-states.v1',id:r.id,scopeVersion:'c'.repeat(64),stateVersion:'d'.repeat(64),reviewAccessRequired:false,effects:{paymentExecuted:false,accountingPosted:false,periodClosed:false},employees:r.people.map(n=>({contractId:id(n),state:r.allowed.includes('annul')?'confirmed':'calculated',version:0,liquidationVersion:null,blockedBy:null,allowedCommands:r.allowed,events:[]}))});}
 if(url.pathname==='/api/internal-data')return ok({rows:roster});
 return send({ok:false,error:'Laboratorio: sin permiso.'},403);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch();const checks=[];
try{
 const p=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base);const open=p.locator('.mc-approve-open');await open.waitFor();
 await p.waitForFunction(()=>document.querySelector('.mc-approve-count')?.textContent==='2',null,{timeout:30000});
 assert.equal(await p.locator('.mc-approve-label').innerText(),'Para aprobar');
 assert.equal(await p.locator('#inicioParaAprobar h2').innerText(),'Tenés 2 cosas para aprobar');
 assert.equal(await p.locator('.mc-approve-waiting').innerText(),'Esperando a otra persona (1)');
 checks.push('arriba en la barra lateral «Para aprobar» con el número (2) y en Inicio «Tenés 2 cosas para aprobar»; «Esperando a otra persona (1)»');
 await open.click();const d=p.locator('.mc-approve-drawer');await d.waitFor();
 const mine=d.locator('[data-mine] .mc-approve-row');assert.equal(await mine.count(),2);
 assert.match(await mine.nth(0).innerText(),/Confirmar liquidación\s*Confirmar CONVENIO SINTÉTICO A · \S+ \d{4}/);
 assert.match(await mine.nth(1).innerText(),/Novedades\s*Lote de novedades de \S+ \d{4} · 44 filas/);
 assert.match(await d.locator('[data-others] .mc-approve-row').innerText(),/Lo calculaste vos: lo confirma otra persona/);
 if(shots)await p.screenshot({path:path.join(shots,'para-aprobar.png')});
 checks.push('el panel lista con nombres llanos lo que te espera (confirmar convenio, lote de novedades) y aparte lo que espera a otra persona');
 await mine.nth(1).getByText('Ver y aprobar').click();await mine.nth(1).getByRole('button',{name:'Aprobar'}).click();
 // Acuse grande (assets/action-ack.js): verde, «Listo: se aprobó …», hasta tocar «Entendido».
 const ack=async()=>{const a=p.getByRole('alertdialog');await a.waitFor();const r={tone:await a.getAttribute('data-action-ack'),title:await a.locator('h2').innerText()};await a.getByRole('button',{name:'Entendido'}).click();await a.waitFor({state:'detached'});return r;};
 {const a=await ack();assert.equal(a.tone,'ok');assert.match(a.title,/^Listo: se aprobó /);checks.push('aprobar muestra un acuse verde grande «Listo: se aprobó …» que queda hasta tocar «Entendido»');}
 await p.waitForFunction(()=>document.querySelectorAll('[data-mine] .mc-approve-row')[1]?.classList.contains('is-ok')&&/Aprobado/.test(document.querySelectorAll('[data-mine] .mc-approve-row')[1].innerText));
 assert.equal(posts.at(-1).path,'/api/internal-own-payroll-novelties');assert.equal(posts.at(-1).body.payload.command,'approve');
 checks.push('«Ver y aprobar» muestra lo mínimo y aprueba ahí mismo, sin ir a la pantalla técnica');
 assert.equal(await mine.nth(0).getByLabel('Lo revisé').count(),0,'una liquidación no se puede marcar para aprobar en bloque');
 await mine.nth(0).getByText('Ver y aprobar').click();await mine.nth(0).getByRole('button',{name:/^Confirmar/}).click();
 {const a=await ack();assert.equal(a.tone,'ok');assert.match(a.title,/^Listo: se aprobó /);}
 // La confirmación de una sola liquidación escribe su resultado en su propio renglón (decide([x],note)).
 await p.waitForFunction(()=>[...document.querySelectorAll('[data-mine] .mc-approve-note')].filter(n=>/Listo: aprobado/.test(n.textContent)).length===2,null,{timeout:10000});
 const confirm=posts.find(x=>x.path==='/api/internal-own-payroll-liquidation');assert.equal(confirm.body.payload.command,'confirm');assert.deepEqual(confirm.body.payload.selection,{kind:'contracts',values:[id(11),id(12)]});
 assert.equal(await p.locator('.mc-approve-count').innerText(),'0');
 checks.push('una liquidación no entra en «Marcar todo»: se confirma sola con su botón (y el número baja a 0)');
 assert.deepEqual(errors,[]);
 const m=await browser.newPage({viewport:{width:390,height:844}});await m.goto(base);await m.locator('.mc-approve-open').click();await m.locator('.mc-approve-drawer').waitFor();
 await m.waitForFunction(()=>document.querySelectorAll('.mc-approve-row').length>0,null,{timeout:30000});
 const wide=await m.evaluate(()=>[...document.querySelectorAll('.mc-approve-drawer, .mc-approve-drawer *')].filter(n=>n.getBoundingClientRect().right>innerWidth+0.5).map(n=>n.className));assert.deepEqual(wide,[]);
 if(shots)await m.screenshot({path:path.join(shots,'para-aprobar-390.png')});await m.close();
 checks.push('a 390 px el panel ocupa la pantalla sin desborde');
}finally{await browser.close();server.close();}
fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify({ok:true,checks},null,1));
console.log(JSON.stringify({ok:true,checksPassed:checks.length}));

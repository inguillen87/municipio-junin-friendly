// Jurídica y Legislativa y el Tablero del Intendente en el menú lateral y en el buscador del menú general.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {classifyWorkItem,directPageRoute,menuShortcuts} from '../assets/work-area-model.js';
import '../assets/app-routes.js';

const LEGAL=['juridica-registro.html','internal-legal-matters.html','internal-legal-expedients.html','internal-legal-followups.html','internal-legal-contracts.html','internal-legal-contract-obligations.html','internal-legal-contract-agenda.html','internal-legal-norm-relations.html','internal-legal-coordination.html','internal-legal-alert-center.html'];
const gate=()=>{const window={MuniControlRoutes:globalThis.MuniControlRoutes,location:{href:'https://municipio.invalid/personal'}};const document={head:{appendChild(){}},getElementById(){return null;},createElement(){return {};}};window.document=document;vm.runInNewContext(fs.readFileSync('assets/internal-capability-gate.js','utf8'),{window,document,URL,Set,Map,Promise});return window.MuniControlCapabilityGate;};

test('cada pantalla jurídica pertenece al área Jurídica y el Tablero a Reportes y control',()=>{
 for(const file of LEGAL)assert.equal(classifyWorkItem({file}),'juridica',file);
 assert.equal(classifyWorkItem({file:'tablero-intendente.html'}),'control');
});

test('el menú reconoce las pantallas jurídicas por su archivo, sin inventar rutas ni salir del origen',()=>{
 const base='https://municipio.invalid/personal';
 assert.deepEqual({...directPageRoute('/internal-legal-matters.html?asunto=x#y',base)},{file:'internal-legal-matters.html',path:'/internal-legal-matters.html',search:'?asunto=x',hash:'#y'});
 assert.equal(directPageRoute('https://otro.invalid/internal-legal-matters.html',base),null);
 assert.equal(directPageRoute('/pagina-inexistente.html',base),null);
 assert.equal(directPageRoute('/api/internal-legal-matters',base),null);
 for(const file of LEGAL.slice(1))assert.equal(globalThis.MuniControlRoutes.resolve('/'+file),null,'sin ruta corta nueva: '+file);
});

test('el buscador encuentra Jurídica por las palabras de la gente',()=>{
 const expect={expediente:'/internal-legal-expedients.html',expedientes:'/internal-legal-expedients.html',contrato:'/internal-legal-contracts.html',contratos:'/internal-legal-contracts.html',decreto:'/juridica',ordenanza:'/juridica','resolución':'/juridica',norma:'/juridica',digesto:'/juridica',vencimiento:'/internal-legal-contract-agenda.html',dictamen:'/internal-legal-matters.html',asuntos:'/internal-legal-matters.html',seguimientos:'/internal-legal-followups.html',obligaciones:'/internal-legal-contract-obligations.html','agenda contractual':'/internal-legal-contract-agenda.html','relaciones entre normas':'/internal-legal-norm-relations.html','coordinación':'/internal-legal-coordination.html','alertas jurídicas':'/internal-legal-alert-center.html','revisión documental':'/juridica?revision=documental'};
 for(const [query,href] of Object.entries(expect))assert.ok(menuShortcuts(query).some(s=>s.href===href),'«'+query+'» no lleva a '+href);
 assert.equal(menuShortcuts('expediente')[0].href,'/internal-legal-expedients.html');
 assert.equal(menuShortcuts('contratos')[0].href,'/internal-legal-contracts.html');
 assert.equal(menuShortcuts('contratos de locación')[0].href,'/nomina#f931','el F.931 conserva su atajo');
 assert.ok(menuShortcuts('expediente',12).some(s=>s.href==='/nomina#documentos-expediente'),'los documentos del expediente de sueldos siguen apareciendo');
 assert.equal(menuShortcuts('tablero')[0].href,'/tablero');assert.equal(menuShortcuts('alertas')[0].href,'/tablero#alertas');
});

test('el build suma al menú lateral cada pantalla jurídica con su permiso y el Tablero con sus Alertas',()=>{
 const s=fs.readFileSync('scripts/build-friendly.mjs','utf8'),g=gate();
 const block=s.match(/const SIDEBAR_SHORTCUT_LINKS = Object\.freeze\(\[([\s\S]*?)\]\);/)?.[1];assert.ok(block);
 const links=[...block.matchAll(/\['([^']+)', '([^']+)', (LEGAL_READ|'')\]/g)].map(m=>({href:m[1],label:m[2],capability:m[3]==='LEGAL_READ'?'legal.norm.read':''}));
 for(const file of LEGAL)assert.ok(links.some(l=>l.href===file),'falta '+file);
 assert.ok(links.some(l=>l.href==='juridica-registro.html?revision=documental'&&l.label==='Revisión documental'));
 assert.ok(links.some(l=>l.href==='tablero-intendente.html'&&l.label==='Tablero del Intendente'));
 assert.ok(links.some(l=>l.href==='tablero-intendente.html#alertas'&&l.label==='Alertas'));
 for(const l of links){const file=l.href.split(/[?#]/)[0],need=g.requirements[file];assert.ok(need,'la pantalla tiene requisito propio: '+file);if(l.capability)assert.deepEqual([...need.any],[l.capability],'mismo permiso que la pantalla: '+file);}
 assert.match(s,/!aside\.includes\('href="' \+ href \+ '"'\)/,'no repite un acceso que la página ya trae');
 const menu=fs.readFileSync('assets/work-area-menu.js','utf8');assert.match(menu,/routes\.resolve\(item\.href,location\.href\)\|\|directPageRoute\(item\.href,location\.href\)/);
 assert.match(menu,/const hits=allowedShortcuts\(query\)/);assert.match(menu,/const hit=allowedShortcuts\(input\.value\)\[0\]/);assert.match(menu,/gate\.allowed\(requirement,tenant,platform,roles\)\;\}\)\.slice\(0,6\)/);
});

test('las pantallas jurídicas no muestran signos de pregunta en lugar de acentos',()=>{
 const broken=/jur\?dic|pr\?xim|actuaci\?n|coordinaci\?n|v\?lid|car\?tula|todav\?a|identificaci\?n|art\?culo|sint\?tic|reversi\?n|est\? incompleto/;
 const files=[...fs.readdirSync('.').filter(f=>/^(internal-legal-.*|juridica-registro)\.html$/.test(f)),...fs.readdirSync('assets').filter(f=>/^legal-.*\.js$/.test(f)).map(f=>'assets/'+f),...fs.readdirSync('src/islands').filter(f=>/^legal-/.test(f)).map(f=>'src/islands/'+f)];
 assert.ok(files.length>30);
 for(const f of files)assert.doesNotMatch(fs.readFileSync(f,'utf8'),broken,f);
 assert.match(fs.readFileSync('internal-legal-coordination.html','utf8'),/<title>Responsable y próxima actuación \| MuniControl<\/title>/);
});

test('las pantallas que dependen de una ficha explican desde dónde se abren cuando se entra por el menú',()=>{
 assert.match(fs.readFileSync('assets/legal-contract-obligations-ui.js','utf8'),/if\(params\.size===0\)\{blocked=true;msg='Las obligaciones se registran dentro de cada contrato/);
 assert.match(fs.readFileSync('assets/legal-norm-relations-ui.js','utf8'),/if\(params\.size===0\)\{blocked=true;say\('Las relaciones se declaran desde la ficha de cada norma/);
 assert.match(fs.readFileSync('assets/legal-coordination-ui.js','utf8'),/if\(p\.size===0\)\{blocked=true;say\('La coordinación se abre desde cada seguimiento/);
});

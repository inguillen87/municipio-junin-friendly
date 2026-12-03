// «Entregas de la oficina»: la pantalla existe, se monta en Liquidaciones, el buscador la encuentra y está publicada.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {menuShortcuts,MENU_SHORTCUTS} from '../assets/work-area-model.js';
import {OWN_MANUAL_GUIDE,OWN_MANUAL_ANCHOR} from '../assets/own-manual-deliveries-panel.js';

const HREF='/nomina#'+OWN_MANUAL_ANCHOR;
test('el buscador del menú lleva a las entregas con las palabras de la oficina, sin tapar atajos existentes',()=>{
 for(const query of ['embargo','embargos','670','609','tope 45','excedidos','juzgado','galeno','casa de gobierno','planilla informativa','canon','cuota alimentaria','seos','preliquidacion','rendicion jardines','ddjj de cargos'])
  assert.ok(menuShortcuts(query).some(s=>s.href===HREF),'«'+query+'» no encuentra las entregas de la oficina');
 assert.equal(menuShortcuts('embargos')[0].href,HREF);
 assert.equal(MENU_SHORTCUTS.filter(s=>s.href===HREF).length,1);
 assert.equal(menuShortcuts('banco')[0].href,'/nomina#banco');assert.equal(menuShortcuts('931')[0].href,'/nomina#f931');
 assert.equal(menuShortcuts('mutual')[0].href,'/nomina#archivos-entidades');assert.equal(menuShortcuts('art')[0].href,'/nomina#art');
 assert.equal(menuShortcuts('cajas')[0].href,'/nomina#conciliacion');
});

test('cada entrega explica en tres pasos qué es, a quién se envía y qué revisar',()=>{
 assert.deepEqual(Object.keys(OWN_MANUAL_GUIDE),['embargos','tope','cajas','art','gobierno','seos']);
 for(const [key,g]of Object.entries(OWN_MANUAL_GUIDE)){
  assert.ok(g.title.length>5&&g.title.length<80,key+'.title');
  for(const field of ['what','who','check'])assert.ok(typeof g[field]==='string'&&g[field].length>20&&g[field].length<420,key+'.'+field);
  // Castellano rioplatense y sin jerga técnica.
  assert.doesNotMatch(g.what+g.who+g.check,/\b(snapshot|hash|JSON|endpoint|payload|tenant)\b/i);
 }
 const panel=fs.readFileSync('assets/own-manual-deliveries-panel.js','utf8');
 assert.match(panel,/Qué es\./);assert.match(panel,/A quién se envía\./);assert.match(panel,/Qué revisar antes de enviar\./);
 // La pantalla no escribe en el servidor: sólo lecturas GET por los caminos de cierres propios y el padrón.
 assert.doesNotMatch(panel,/method:\s*'(POST|PUT|PATCH|DELETE)'/);assert.match(panel,/loadOwnManualSource/);assert.match(panel,/ownManualSourceIsCurrent/);
});

test('la pantalla se monta en Liquidaciones (Reportes) con su ancla y todos sus archivos están publicados',()=>{
 const navigation=fs.readFileSync('assets/payroll-navigation.js','utf8'),build=fs.readFileSync('scripts/build-friendly.mjs','utf8'),workspace=fs.readFileSync('assets/task-workspace.js','utf8');
 assert.match(navigation,/import \{mountOwnManualDeliveries\} from '\.\/own-manual-deliveries-panel\.js';/);
 assert.match(navigation,/mountOwnManualDeliveries\(deliveries\);report\.append\(deliveries\);/);
 assert.match(workspace,/document\.getElementById\(key\);if\(target&&panel\.contains\(target\)\)\{activate\(id\)/);
 for(const file of fs.readdirSync('assets').filter(name=>name.startsWith('own-manual-')))assert.ok(build.includes("'assets/"+file+"'"),file+' no está en la lista de publicación');
});

test('cada control que usa la pantalla existe en su formulario',()=>{
 const panel=fs.readFileSync('assets/own-manual-deliveries-panel.js','utf8'),html=panel.slice(panel.indexOf('const HTML=`'),panel.indexOf('export function mountOwnManualDeliveries'));
 const used=new Set([...panel.matchAll(/\$\('([a-z-]+)'\)/g)].map(m=>m[1]));
 assert.ok(used.size>=25);
 for(const key of used)assert.match(html,new RegExp('data-manual-'+key+'[ >=]'),'falta el control data-manual-'+key);
 for(const key of ['emb','tope','cajas','art','gob','seos'])assert.match(html,new RegExp('data-manual-'+key+'-out'));
});

// «Documentos del expediente»: la pantalla existe, se monta en Liquidaciones → Reportes, el buscador la encuentra y está publicada.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {menuShortcuts,MENU_SHORTCUTS} from '../assets/work-area-model.js';
import {OWN_OFFICE_GUIDE,OWN_OFFICE_ANCHOR,OWN_OFFICE_REVIEW_MINUTES} from '../assets/own-office-docs-panel.js';

const HREF='/nomina#'+OWN_OFFICE_ANCHOR,panel=fs.readFileSync('assets/own-office-docs-panel.js','utf8');
test('el buscador del menú lleva a los documentos con las palabras de la oficina, sin tapar atajos existentes',()=>{
 for(const query of ['planilla de liquidacion','informe de liquidacion','resumen de conceptos','listado por concepto','costo salarial','reparticion','folio','expediente'])
  assert.ok(menuShortcuts(query,12).some(s=>s.href===HREF),'«'+query+'» no encuentra los documentos del expediente');
 assert.equal(MENU_SHORTCUTS.filter(s=>s.href===HREF).length,1);assert.equal(MENU_SHORTCUTS.at(-1).href,HREF,'se agrega al final, sin reordenar');
 // Los primeros resultados de siempre no cambian.
 assert.equal(menuShortcuts('embargos')[0].href,'/nomina#entregas-oficina');assert.equal(menuShortcuts('banco')[0].href,'/nomina#banco');assert.equal(menuShortcuts('931')[0].href,'/nomina#f931');
 assert.equal(menuShortcuts('mutual')[0].href,'/nomina#archivos-entidades');assert.equal(menuShortcuts('art')[0].href,'/nomina#art');assert.equal(menuShortcuts('cajas')[0].href,'/nomina#conciliacion');
});
test('cada documento dice en castellano llano qué es y qué revisar',()=>{
 assert.deepEqual(Object.keys(OWN_OFFICE_GUIDE),['planilla','informe','resumen','listado']);
 for(const [key,g]of Object.entries(OWN_OFFICE_GUIDE)){
  assert.ok(g.title.length>5&&g.title.length<80,key);for(const field of ['what','check'])assert.ok(g[field].length>40&&g[field].length<420,key+'.'+field);
  assert.doesNotMatch(g.title+g.what+g.check,/\b(snapshot|hash|JSON|endpoint|payload|tenant|batch|render)\b/i);
 }
 // Textos visibles: rioplatense, sin jerga.
 const visible=panel.slice(panel.indexOf('const HTML='),panel.indexOf('export function mountOwnOfficeDocs'));
 assert.doesNotMatch(visible,/\b(snapshot|hash|JSON|endpoint|payload|tenant|batch)\b/i);assert.match(panel,/Elegí el mes/);assert.match(OWN_OFFICE_GUIDE.planilla.check,/«sin dato».*no se inventa/);
});
test('la pantalla sólo lee, avisa el avance, no deja descargar sin revisar y vence la revisión',()=>{
 assert.doesNotMatch(panel,/method:\s*'(POST|PUT|PATCH|DELETE)'/);
 assert.match(panel,/loadOwnOfficeSource/);assert.match(panel,/trustedOwnOfficeSource\(review\.source\)/);assert.match(panel,/OWN_OFFICE_REVIEW_MINUTES\*60000/);assert.equal(OWN_OFFICE_REVIEW_MINUTES,15);
 assert.match(panel,/Armando \$\{what\}: \$\{done\} de \$\{total\}/);assert.match(panel,/skipUnapproved:choice===ALL/);
 assert.match(panel,/PAGE_PRIVACY_EVENT/);assert.doesNotMatch(panel,/visibilitychange/);assert.match(panel,/taskchange/);assert.match(panel,/role="status" aria-live="polite"/);
 // Las lecturas pesadas van de a una: la pantalla no llama a los cierres por su cuenta en paralelo.
 assert.doesNotMatch(panel,/Promise\.all\([^)]*readClose/);assert.match(fs.readFileSync('assets/own-office-docs-client.js','utf8'),/ownReadInOrder\(groups/);
});
test('está montada en Reportes y publicada con todos sus módulos',()=>{
 const navigation=fs.readFileSync('assets/payroll-navigation.js','utf8'),build=fs.readFileSync('scripts/build-friendly.mjs','utf8');
 assert.match(navigation,/import \{mountOwnOfficeDocs\} from '\.\/own-office-docs-panel\.js';/);assert.match(navigation,/mountOwnOfficeDocs\(officeDocs\);report\.append\(officeDocs\);/);
 for(const file of ['own-office-docs-model.js','own-office-docs-source.js','own-office-docs-client.js','own-office-docs-pdf.js','own-office-docs-export.js','own-office-docs-panel.js','own-office-docs-panel.css'])assert.ok(build.includes("'assets/"+file+"'"),file);
 assert.ok(fs.readFileSync('assets/own-office-docs-panel.css','utf8').includes('.own-office'));
});

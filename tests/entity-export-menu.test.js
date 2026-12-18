// El buscador del menú lleva a «Archivos para entidades» con las palabras que usa la gente.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {menuShortcuts,MENU_SHORTCUTS} from '../assets/work-area-model.js';

const HREF='/nomina#archivos-entidades';
test('mutual, sindicato y entidades encuentran primero los archivos para entidades',()=>{
 for(const query of ['mutual','mutuales','sindicato','sindicatos','entidades','entidad','Entidades','gremio','seguros','archivo mutual','txt sindicato'])
  assert.equal(menuShortcuts(query)[0]?.href,HREF,'«'+query+'» no lleva a los archivos para entidades');
 assert.equal(MENU_SHORTCUTS.filter(s=>s.href===HREF).length,1);
 // No tapa atajos que ya existían.
 assert.equal(menuShortcuts('banco')[0].href,'/nomina#banco');assert.equal(menuShortcuts('931')[0].href,'/nomina#f931');
 assert.ok(menuShortcuts('sindicato').some(s=>s.href==='/novedades-nomina.html'),'cargar novedades sigue apareciendo');
});
test('el ancla del atajo existe: el panel se identifica y la pantalla de Liquidaciones lo monta dentro de Reportes',()=>{
 const panel=fs.readFileSync('assets/payroll-entity-export-panel.js','utf8'),reports=fs.readFileSync('assets/payroll-source-reports.js','utf8'),
  navigation=fs.readFileSync('assets/payroll-navigation.js','utf8'),workspace=fs.readFileSync('assets/task-workspace.js','utf8');
 assert.match(panel,/host\.id = 'archivos-entidades'/);
 assert.match(reports,/mountEntityExport\(entityHost\)/);
 assert.match(navigation,/mountSourceReports\(sourceReport\)/);assert.match(navigation,/\{id:'reportes',label:'Reportes',nodes:\[report\]\}/);
 // task-workspace abre la tarea que contiene el ancla y despliega los <details> que la envuelven.
 assert.match(workspace,/document\.getElementById\(key\);if\(target&&panel\.contains\(target\)\)\{activate\(id\)/);
});

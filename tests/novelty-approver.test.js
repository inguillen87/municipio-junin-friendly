import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {approverHeadline,approverSummary} from '../assets/novelty-approver-model.js';

test('cuenta sólo lo que esta cuenta puede decidir; un circuito sin respuesta no aporta cero ni aparece', () => {
 const s=approverSummary([
  {key:'novedades',title:'Novedades',href:'/novedades-nomina#aprobar',count:5,reviewable:3},
  {key:'maestro',title:'Maestro salarial',href:'/nomina#maestro',count:2,reviewable:0},
  {key:'reglas',title:'Reglas de cálculo',href:'/nomina#reglas',count:4,reviewable:null},
  {key:'altas',title:'Altas',href:'/nomina#altas',error:true},
  {key:'raro',title:'Raro',href:'/x',count:2,reviewable:9},
  null,{title:'',href:'/x',count:1,reviewable:1}]);
 assert.equal(s.total,7);assert.equal(s.failed,1);
 assert.deepEqual(s.items.map(i=>[i.title,i.count,i.sure]),[['Novedades',3,true],['Reglas de cálculo',4,false]]);
 assert.deepEqual(approverSummary(undefined),{total:0,items:[],failed:0,notices:[]});
 const n=approverSummary([{key:'clock-silence',title:'Relojes sin datos',href:'/relojes',count:6,reviewable:null},{key:'reglas',title:'Reglas',href:'/r',count:1,reviewable:1}]);
 assert.equal(n.total,1,'los avisos de relojes no suman a «Para aprobar»');assert.deepEqual(n.notices.map(x=>[x.title,x.count]),[['Relojes sin datos',6]]);
 assert.equal(approverHeadline(1),'Tenés 1 cosa para aprobar');assert.equal(approverHeadline(7),'Tenés 7 cosas para aprobar');
});

test('las tarjetas de Novedades dicen para quién son y no repiten el mismo botón', () => {
 const read=f=>fs.readFileSync('assets/'+f,'utf8');
 assert.match(read('approvals-quick.js'),/dataset\.cardRole='aprobar'[\s\S]*Para quien aprueba/);
 for(const f of ['sac-prepare-panel.js','docentes-enable-panel.js','diciembre-2026-panel.js'])assert.match(read(f),/dataset\.cardRole = 'preparar'[\s\S]*Para quien prepara · lo aprueba otra persona/,f);
 const labels=['docentes-enable-panel.js','diciembre-2026-panel.js'].map(f=>read(f).match(/data-(?:doc|dec)-go>([^<]+)</)[1]);
 assert.deepEqual(labels,['Preparar docentes y aguinaldo','Preparar diciembre 2026']);
 assert.doesNotMatch(read('docentes-enable-panel.js')+read('diciembre-2026-panel.js'),/Revisar y preparar el paso que falta/);
 assert.match(read('pending-bell-mount.js'),/mc:pending-counts/);
 assert.doesNotMatch(read('pending-bell-mount.js').match(/const announced[^\n]+/)[0],/name|legajo|reason|actor/i,'el aviso lleva sólo cantidades');
});

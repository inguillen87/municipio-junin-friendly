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
 const cards=['sac-prepare-panel.js','docentes-enable-panel.js','diciembre-2026-panel.js','arraigo-garantia-panel.js','grh-coexistence-panel.js','month-prepare.js'];
 for(const f of cards){
  const src=read(f);
  assert.match(src,/dataset\.cardRole ?= ?'preparar'[\s\S]*Para quien prepara · lo aprueba otra persona/,f);
  // Las cuatro preguntas a la vista, un solo botón grande y el resultado en letra grande.
  if(f!=='docentes-enable-panel.js')assert.match(src,/cardWhat\(\{[\s\S]*sirve:[\s\S]*hace:[\s\S]*impacta:[\s\S]*sigue:/,f);
  const card=src.slice(src.search(/dataset\.cardRole ?= ?'preparar'/));assert.equal((card.slice(0,card.indexOf('addEventListener')).match(/<button /g)||[]).length,1,f+': una sola acción por tarjeta');
  assert.match(src,/class="button mc-big-action"/,f);assert.match(src,/class="mc-big-status" role="status"/,f);
 }
 const labels=cards.map(f=>read(f).match(/data-(?:sac|doc|dec|ag|grh|mp)-go>([^<]+)</)[1]);
 assert.deepEqual(labels,['Preparar el aguinaldo del semestre','Preparar docentes y aguinaldo','Preparar diciembre 2026','Preparar arraigo y garantía docentes','Preparar el redondeo como GRH','Preparar el mes siguiente']);
 assert.equal(new Set(labels).size,labels.length,'ningún botón se repite');
 assert.doesNotMatch(cards.map(read).join(''),/Revisar y preparar el paso que falta|Cargar novedades de OSEP para la segunda liquidación/);
 const plain=read('card-plain.js');
 assert.match(plain,/<dt>Para qué sirve<\/dt>[\s\S]*<dt>Qué hace<\/dt>[\s\S]*<dt>Dónde impacta<\/dt>[\s\S]*<dt>Qué sigue<\/dt>/);
 assert.match(plain,/AHORA: otra persona \(no vos\) entra en «Para aprobar» y toca «Aprobar todo lo que revisé»/);
 assert.match(read('pending-bell-mount.js'),/mc:pending-counts/);
 assert.doesNotMatch(read('pending-bell-mount.js').match(/const announced[^\n]+/)[0],/name|legajo|reason|actor/i,'el aviso lleva sólo cantidades');
});

test('los errores de las tarjetas dicen qué pasó y qué hacer, sin códigos', async () => {
 const {plainError}=await import('../assets/card-plain.js');
 const coded=plainError(Object.assign(new Error('OWN_NOVELTY_CONTRACT_INVALID'),{code:'OWN_NOVELTY_CONTRACT_INVALID',status:422}),'preparar el aguinaldo');
 assert.doesNotMatch(coded,/[A-Z]{3,}_[A-Z_]+/);assert.match(coded,/^No se pudo preparar el aguinaldo\. .+ QUÉ HACER: /);
 assert.match(plainError(new TypeError('Failed to fetch'),'x'),/No hay conexión[\s\S]*QUÉ HACER: Revisá la conexión/);
 assert.match(plainError(Object.assign(new Error('x'),{status:403}),'x'),/no tiene permiso/);
 assert.match(plainError(Object.assign(new Error('No hay programa vigente.'),{status:400}),'preparar diciembre'),/^No se pudo preparar diciembre\. No hay programa vigente\. QUÉ HACER:/);
});

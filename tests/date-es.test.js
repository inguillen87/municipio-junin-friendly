import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {formatDateEs,formatMonthEs,parseDateEs,parseMonthEs,rangeProblem} from '../assets/date-es.js';
import {menuShortcuts} from '../assets/work-area-model.js';

test('fechas: muestra dd/mm/aaaa y acepta escribir con o sin barras; el valor interno sigue ISO', () => {
 assert.equal(formatDateEs('2026-11-30'),'30/11/2026');assert.equal(formatDateEs(''),'');assert.equal(formatDateEs('x'),'');
 for(const t of ['30/11/2026','30-11-2026','30.11.2026','30 11 2026','30112026','301126','30/11/26','2026-11-30',' 30/11/2026 '])assert.equal(parseDateEs(t),'2026-11-30',t);
 assert.equal(parseDateEs('3/1/2026'),'2026-01-03');assert.equal(parseDateEs('29/02/2028'),'2028-02-29');
 for(const t of ['31/02/2026','29/02/2026','32/01/2026','00/01/2026','11/30/2026','abc','3011202','1/1/1800'])assert.equal(parseDateEs(t),null,t);
 assert.equal(parseDateEs(''),'');
});

test('meses: «noviembre de 2026», con número o nombre', () => {
 assert.equal(formatMonthEs('2026-11'),'noviembre de 2026');assert.equal(formatMonthEs('2026-13'),'');
 for(const t of ['11/2026','11-2026','11/26','112026','noviembre 2026','Noviembre de 2026','nov 2026','nov. de 2026','2026-11'])assert.equal(parseMonthEs(t),'2026-11',t);
 assert.equal(parseMonthEs('setiembre 2026'),'2026-09');assert.equal(parseMonthEs('septiembre 2026'),'2026-09');assert.equal(parseMonthEs('marzo 26'),'2026-03');
 for(const t of ['13/2026','ma 2026','november 2026','2026'])assert.equal(parseMonthEs(t),null,t);
});

test('validación clara contra mínimo y máximo', () => {
 assert.equal(rangeProblem('2026-11-30',{min:'2026-12-01'}),'Tiene que ser desde 01/12/2026.');
 assert.equal(rangeProblem('2026-11',{max:'2026-10',kind:'month'}),'Tiene que ser hasta octubre de 2026.');
 assert.equal(rangeProblem('2026-11-30',{min:'2026-11-01',max:'2026-12-31'}),'');
});

test('el campo común se carga en toda pantalla y no reemplaza al original', () => {
 const build=fs.readFileSync('scripts/build-friendly.mjs','utf8'),js=fs.readFileSync('assets/date-field.js','utf8');
 assert.match(build,/<script type="module" src="\/assets\/date-field\.js"><\/script>/);
 for(const f of ['date-es.js','date-field.js','date-field.css'])assert.ok(build.includes(`'assets/${f}'`),f);
 assert.match(js,/valueDesc\.set\.call\(input,iso\)/);assert.match(js,/dispatchEvent\(new Event\('change'/);assert.doesNotMatch(js,/\bfetch\s*\(/);
});

test('el buscador de la barra lateral abre la ficha por número de legajo', () => {
 assert.deepEqual(menuShortcuts('1017')[0],{label:'Abrir ficha del legajo 1017',href:'/personal?legajo=1017',keywords:''});
 assert.equal(menuShortcuts('legajo 22')[0].href,'/personal?legajo=22');
 const f931=menuShortcuts('931').map(s=>s.label);assert.equal(f931[0],'F.931 del mes (MuniControl)');assert.ok(f931.includes('Abrir ficha del legajo 931'));
 assert.ok(!menuShortcuts('banco').some(s=>/legajo/.test(s.label)));
});

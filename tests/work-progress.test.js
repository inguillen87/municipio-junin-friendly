import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {workCountIn,workDurationText,workElapsedText,workRemainingMs,workShare,workSlowNotice,workValueText,workingText,WORK_SLOW_AFTER_MS} from '../assets/work-progress-model.js';
import {reportWork,withPageProgress,WORK_PROGRESS_EVENT} from '../assets/work-progress-bus.js';
import {ownReadInOrder} from '../assets/own-payroll-read-pool.js';

function listen(){
 const target=new EventTarget(),seen=[];const before=globalThis.document;
 globalThis.document=target;target.addEventListener(WORK_PROGRESS_EVENT,e=>seen.push(e.detail));
 return {seen,restore(){if(before===undefined)delete globalThis.document;else globalThis.document=before;}};
}

test('tiempo transcurrido en castellano, con segundos de dos cifras después del minuto', () => {
 assert.equal(workElapsedText(0),'hace 0 s');
 assert.equal(workElapsedText(38900),'hace 38 s');
 assert.equal(workElapsedText(65000),'hace 1 min 05 s');
 assert.equal(workElapsedText(12*60000+4000),'hace 12 min');
 assert.equal(workElapsedText(-5),'hace 0 s');
 assert.equal(workDurationText(12000),'15 s');
 assert.equal(workDurationText(170000),'3 min');
 assert.equal(workDurationText(70*60000),'1 h 10 min');
});

test('un estado «en curso» termina en puntos suspensivos; uno terminado no', () => {
 assert.equal(workingText('Leyendo el maestro y el programa…'),true);
 assert.equal(workingText('Consultando...'),true);
 assert.equal(workingText('Listo: el maestro y el programa ya tienen diciembre.'),false);
 assert.equal(workingText(''),false);
 assert.equal(workingText('…'),false);
});

test('lee el avance escrito «X de N» sin confundir fechas ni años', () => {
 assert.deepEqual(workCountIn('Parte 3 de 12: armando su PDF de revisión…'),{done:3,total:12});
 assert.deepEqual(workCountIn('Leyendo cierres de la emisión: 0 de 8…'),{done:0,total:8});
 assert.deepEqual(workCountIn('Mes entero: 1.200 de 4.000 recibos…'),{done:1200,total:4000});
 assert.deepEqual(workCountIn('Confirmando la tanda 2 de 5…'),{done:2,total:5});
 assert.equal(workCountIn('Cierre del 3 de 2026…'),null);
 assert.equal(workCountIn('Consultando el mes entero…'),null);
 assert.equal(workCountIn('Faltan 9 de 4…'),null);
 assert.equal(workCountIn('Período 1 de 1…'),null);
});

test('fracción, estimado y aviso suave por demora', () => {
 assert.equal(workShare(3,12),0.25);assert.equal(workShare(13,12),1);assert.equal(workShare(null,null),null);assert.equal(workShare(1,0),null);
 assert.equal(workRemainingMs(60000,2,6),120000);assert.equal(workRemainingMs(1000,0,6),null);assert.equal(workRemainingMs(1000,6,6),null);
 assert.equal(workSlowNotice(WORK_SLOW_AFTER_MS-1),'');
 assert.match(workSlowNotice(WORK_SLOW_AFTER_MS),/^Sigue trabajando; puede tardar unos minutos\.$/);
 assert.match(workSlowNotice(130000),/varios minutos; no cierres esta pestaña/);
 assert.equal(workValueText({stage:'Leyendo el programa…',done:3,total:12,elapsedMs:40000}),'Leyendo el programa, 25 %, empezó hace 40 s');
 assert.equal(workValueText({elapsedMs:5000}),'Trabajando, empezó hace 5 s');
});

test('reportWork no hace nada sin documento y emite el evento con valores acotados', () => {
 const before=globalThis.document;delete globalThis.document;
 assert.doesNotThrow(()=>reportWork({stage:'x',done:1,total:2}));
 if(before!==undefined)globalThis.document=before;
 const l=listen();
 try{
  reportWork({stage:'Leyendo',done:9,total:4,id:'a'});reportWork({stage:'Sin total',done:3});reportWork({end:true});
  assert.equal(l.seen.length,3);
  assert.deepEqual({...l.seen[0],at:0},{id:'a',stage:'Leyendo',done:4,total:4,end:false,at:0});
  assert.equal(l.seen[1].total,null);assert.equal(l.seen[1].done,null);assert.equal(l.seen[2].end,true);
 }finally{l.restore();}
});

test('withPageProgress avisa «página X de N» y devuelve cada página intacta', async () => {
 const l=listen();
 try{
  const frames=[0,1,2].map(i=>({pageCount:3,pageIndex:i,hex:'ab'}));
  const read=withPageProgress(async(i,snap)=>{assert.equal(snap,i?'s':null);return frames[i];},'Leyendo el maestro salarial');
  for(const i of [0,1,2])assert.equal(await read(i,i?'s':null),frames[i]);
  assert.deepEqual(l.seen.map(d=>d.stage),['Leyendo el maestro salarial: página 1 de 3','Leyendo el maestro salarial: página 2 de 3','Leyendo el maestro salarial: página 3 de 3']);
  assert.deepEqual(l.seen.map(d=>[d.done,d.total]),[[1,3],[2,3],[3,3]]);
 }finally{l.restore();}
});

test('ownReadInOrder avisa lecturas completas sin cambiar el orden ni el resultado', async () => {
 const l=listen();
 try{
  const out=await ownReadInOrder(['a','b','c'],async x=>x.toUpperCase(),{label:'Leyendo cierres'});
  assert.deepEqual(out,['A','B','C']);
  assert.deepEqual(l.seen.map(d=>d.stage),['Leyendo cierres: 0 de 3','Leyendo cierres: 1 de 3','Leyendo cierres: 2 de 3','Leyendo cierres: 3 de 3']);
  l.seen.length=0;await ownReadInOrder(['solo'],async x=>x);assert.equal(l.seen.length,0,'una sola lectura no dibuja avance');
 }finally{l.restore();}
});

test('el componente es accesible, respeta movimiento reducido y nunca es un indicador sin texto', () => {
 const js=fs.readFileSync('assets/work-progress.js','utf8'),css=fs.readFileSync('assets/work-progress.css','utf8');
 assert.match(js,/setAttribute\('role','progressbar'\)/);assert.match(js,/aria-valuenow/);assert.match(js,/aria-valuetext/);
 assert.match(js,/setAttribute\('aria-live','polite'\)/);assert.match(js,/aria-busy/);
 assert.match(css,/@media \(prefers-reduced-motion:reduce\)/);
 assert.doesNotMatch(js,/\bfetch\s*\(|localStorage|sessionStorage|innerHTML/,'sólo presentación');
 assert.match(js,/'Trabajando…'/,'una barra sin estado propio dice qué pasa');
 const build=fs.readFileSync('scripts/build-friendly.mjs','utf8');
 for(const f of ['work-progress-bus.js','work-progress-model.js','work-progress.js','work-progress.css'])assert.ok(build.includes(`'assets/${f}'`),f);
 assert.match(build,/<script type="module" src="\/assets\/work-progress\.js"><\/script>/);
 assert.match(fs.readFileSync('assets/mc-activity-bar.js','utf8'),/mc:api-activity/);
});

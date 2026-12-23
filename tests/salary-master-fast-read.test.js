// 312 · El maestro salarial y las reglas de cálculo se abren sin minutos de espera: el servidor usa las lecturas nuevas
// si la migración está instalada y vuelve a las anteriores sólo si la función todavía no existe.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {salaryOperation,missingFunction} from '../lib/internal-native-salary.js';
import {programOperation} from '../lib/internal-own-payroll-program.js';
import {bootstrap,uid} from './fixtures/native-salary-synthetic.js';
import {salaryStreamFixture} from './fixtures/native-salary-stream-synthetic.js';
import {bootstrap as programBootstrap} from './fixtures/own-payroll-program-synthetic.js';

const principal={user:{email:'qa@example.invalid'},tenant:{source:'membership',id:uid(1),membershipId:uid(2)}};
const session={email:'qa@example.invalid',id:uid(3),version:1,releaseSha:'d'.repeat(40)};
const missing=name=>Object.assign(Error(`function public.${name}(jsonb, integer, text) does not exist`),{code:'42883'});

test('el maestro se lee en páginas de 2 MiB (v2) con la misma verificación de huella',async()=>{
 const {frames,snapshotSha256}=salaryStreamFixture(bootstrap(),{format:'v2'}),asked=[];
 const sql={query:async(q,v)=>{asked.push([q,v]);return[{result:frames[v[1]]}];}};
 assert.equal((await salaryOperation(sql,principal,session,'stream',{page:0,snapshot:null})).base64,frames[0].base64);
 assert.equal(asked.length,1);assert.equal(asked[0][0],'SELECT public.native_salary_stream_v2($1::jsonb,$2::integer,$3::text) AS result');
 await assert.rejects(salaryOperation(sql,principal,session,'stream',{page:0,snapshot:'f'.repeat(64)}),e=>e.code==='NATIVE_SALARY_CONTRACT_INVALID');
 assert.equal(snapshotSha256,frames[0].snapshotSha256);
});
test('sin la 312 vuelve a la lectura de 256 KiB; cualquier otro error no se tapa',async()=>{
 const {frames}=salaryStreamFixture(bootstrap());
 for(const error of [missing('native_salary_stream_v2'),Error('psql:<stdin>:1: ERROR:  function public.native_salary_stream_v2(jsonb, integer, text) does not exist')]){
  const asked=[],sql={query:async(q,v)=>{asked.push(q);if(q.includes('stream_v2'))throw error;return[{result:frames[v[1]]}];}};
  assert.equal((await salaryOperation(sql,principal,session,'stream',{page:0,snapshot:null})).hex,frames[0].hex);
  assert.deepEqual(asked.map(q=>/stream_v(\d)/.exec(q)[1]),['2','1']);
 }
 for(const error of [Error('NATIVE_SALARY_SNAPSHOT_CHANGED'),Error('NATIVE_SALARY_BUSY'),Object.assign(Error('relation "x" does not exist'),{code:'42P01'})]){
  const asked=[],sql={query:async q=>{asked.push(q);throw error;}};
  await assert.rejects(salaryOperation(sql,principal,session,'stream',{page:0,snapshot:null}));assert.equal(asked.length,1);
 }
 assert.equal(missingFunction(Object.assign(Error('function public.otra_v1() does not exist'),{code:'42883'}),'native_salary_stream_v2'),false);
});
test('la lectura del programa pide en SQL sólo pendientes y las 3 decisiones recientes; «current», ninguna',async()=>{
 const asked=[],boot=programBootstrap(),sql={query:async(q,v)=>{asked.push([q,v.slice(1)]);return[{result:structuredClone(boot)}];}};
 assert.deepEqual(await programOperation(sql,principal,session,'bootstrap'),boot);
 assert.deepEqual(await programOperation(sql,principal,session,'current'),{...boot,proposals:[]});
 assert.deepEqual(asked,[['SELECT public.own_program_bootstrap_recent_v1($1::jsonb,$2::integer,$3::boolean) AS result',[3,true]],['SELECT public.own_program_bootstrap_recent_v1($1::jsonb,$2::integer,$3::boolean) AS result',[0,false]]]);
});
test('sin la 312 la lectura del programa es la completa de siempre; otro error no se tapa',async()=>{
 const boot=programBootstrap(),asked=[];
 const sql={query:async q=>{asked.push(q);if(q.includes('recent'))throw Object.assign(Error('function public.own_program_bootstrap_recent_v1(jsonb, integer, boolean) does not exist'),{code:'42883'});return[{result:structuredClone(boot)}];}};
 assert.deepEqual(await programOperation(sql,principal,session,'bootstrap'),boot);
 assert.deepEqual(asked.map(q=>q.includes('recent')),[true,false]);assert.match(asked[1],/own_program_bootstrap_v1\(\$1::jsonb\)/);
 const other=[],busy={query:async q=>{other.push(q);throw Error('OWN_PROGRAM_BUSY');}};
 await assert.rejects(programOperation(busy,principal,session,'bootstrap'),e=>e.code==='OWN_PROGRAM_BUSY');assert.equal(other.length,1);
});
test('la migración 312 sólo agrega funciones: no reemplaza ninguna existente y no abre ni cierra transacciones',()=>{
 const sql=fs.readFileSync(new URL('../scripts/migrations/312-salary-master-fast-read.sql',import.meta.url),'utf8'),code=sql.replace(/--[^\n]*/g,'');
 assert.doesNotMatch(code,/\b(BEGIN|COMMIT|ROLLBACK)\s*;/i);assert.match(code,/M312_ALREADY_INSTALLED/);
 assert.doesNotMatch(code.replace(/\$n\$[\s\S]*?\$n\$/g,''),/CREATE OR REPLACE/i,'fuera de las agujas no hay reemplazos');
 // Las copias se crean con CREATE FUNCTION (falla si ya existiera) y con nombre nuevo.
 for(const name of ['native_salary_bootstrap_shared_v1','own_program_bootstrap_recent_v1'])assert.match(code,new RegExp('\\$n\\$CREATE FUNCTION public\\.'+name+'\\('));
 assert.match(code,/CREATE FUNCTION public\.native_salary_stream_v2\(/);
 assert.match(code,/native_salary_read_lock_candidate_v1\(ctx\)/);assert.match(code,/M312_ACL/);assert.match(code,/M312_OWNER/);
});

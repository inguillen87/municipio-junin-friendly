import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {programOperation,ownProgramPendingSummary,ownProgramPendingLight} from '../lib/internal-own-payroll-program.js';

const light=JSON.parse(fs.readFileSync(new URL('./fixtures/own-program-pending-light.json',import.meta.url),'utf8'));
const principal={user:{email:'maker@example.test'},tenant:{source:'membership',id:'00000000-0000-4000-8000-000000000101',membershipId:'00000000-0000-4000-8000-000000000102'}};
const session={email:'maker@example.test',id:'00000000-0000-4000-8000-000000000103',version:1,releaseSha:'a'.repeat(40)};

test('«pending» usa la lectura liviana (279) y devuelve el resumen tal cual',async()=>{
 const asked=[];const sql={query:async q=>{asked.push(q);return[{result:structuredClone(light)}];}};
 assert.deepEqual(await programOperation(sql,principal,session,'pending'),light);
 assert.equal(asked.length,1);assert.match(asked[0],/own_program_pending_v1/);
});
test('sin 279 instalada vuelve a la lectura completa; otro error no se tapa',async()=>{
 const asked=[];const missing=Object.assign(Error('function public.own_program_pending_v1(jsonb) does not exist'),{code:'42883'});
 const sql={query:async q=>{asked.push(q);if(/pending_v1/.test(q))throw missing;throw Error('OWN_PROGRAM_BUSY');}};
 await assert.rejects(programOperation(sql,principal,session,'pending'),e=>e.code==='OWN_PROGRAM_BUSY');
 assert.equal(asked.length,2);assert.match(asked[1],/own_program_bootstrap_v1/);
 const other=[];const sql2={query:async q=>{other.push(q);throw Error('OWN_PROGRAM_BUSY');}};
 await assert.rejects(programOperation(sql2,principal,session,'pending'),e=>e.code==='OWN_PROGRAM_BUSY');assert.equal(other.length,1);
});
test('el resumen liviano tiene exactamente la forma del resumen de siempre',()=>{
 const p0=light.proposals[0];
 const full={version:'own-payroll-program.v1',scopeVersion:light.scopeVersion,permissions:light.permissions,payrollCalculated:false,payrollPosted:false,
  program:{...light.program,definition:{},salaryVersion:null,proposalId:null,approvalId:null},salaryCatalog:{...light.salaryCatalog,items:[]},
  proposals:[{...p0,salaryItems:[],baseDefinition:null,definition:{}},{...p0,id:'00000000-0000-0000-0000-000000000001',status:'approved',decision:{command:'approve'}},{...light.proposals[1],salaryItems:[],baseDefinition:null,definition:{}}]};
 assert.deepEqual(ownProgramPendingSummary(full),light);
});
test('una respuesta liviana con otra forma no se acepta',()=>{
 for(const bad of [{...light,extra:1},{...light,proposals:[{...light.proposals[0],definition:{}}]},{...light,proposals:[{...light.proposals[0],status:'approved'}]},{...light,program:{...light.program,revision:-1}},null]){
  assert.throws(()=>ownProgramPendingLight(structuredClone(bad)),e=>e.code==='OWN_PROGRAM_CONTRACT_INVALID'&&e.status===503);
 }
});

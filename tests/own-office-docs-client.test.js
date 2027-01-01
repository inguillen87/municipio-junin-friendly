// Lectura de emisiones y cierres para los documentos del expediente (lectores simulados, datos sintéticos).
import test from 'node:test';import assert from 'node:assert/strict';
import {loadOwnOfficeSource,ownOfficeCatalogNames,ownOfficeBatchUsable} from '../assets/own-office-docs-client.js';
import {officeEmission} from './fixtures/own-office-docs-emission.js';

function readers(emissions){
 const log=[],active={n:0,max:0};
 return {log,active,readBatch:async id=>{log.push('batch');return structuredClone(emissions.find(e=>e.batch.id===id)?.batch??null);},
  readClose:async id=>{log.push('close:'+id);active.n++;active.max=Math.max(active.max,active.n);await new Promise(r=>setTimeout(r,2));active.n--;return structuredClone(emissions.flatMap(e=>e.closes).find(c=>c.groupId===id));}};
}
test('lee la emisión, cada cierre de a uno, avisa cada paso y devuelve la fuente verificada',async()=>{
 const emission=officeEmission({name:'full_population37'}),r=readers([emission]),steps=[];
 const {source,used,skipped}=await loadOwnOfficeSource({period:emission.batch.snapshot.params.period,ids:[emission.batch.id],...r,progress:t=>steps.push(t)});
 assert.equal(source.records.length,37);assert.deepEqual([used,skipped],[1,0]);assert.equal(r.active.max,1);
 assert.deepEqual(steps,['Leyendo emisiones de recibos: 1 de 1…','Leyendo cierres originales: 0 de 1…','Leyendo cierres originales: 1 de 1…','Verificando 37 recibos contra sus cierres…']);
});
test('«todas las del mes»: las no aprobadas quedan afuera y se cuentan; si no queda ninguna, se dice qué hacer',async()=>{
 const approved=officeEmission(),draft=officeEmission();draft.batch.id='90000000-0000-4000-8000-000000007777';draft.batch.state='prepared';draft.batch.review=null;
 const period=approved.batch.snapshot.params.period,r=readers([approved,draft]);
 const result=await loadOwnOfficeSource({period,ids:[draft.batch.id,approved.batch.id],...r,skipUnapproved:true});
 assert.deepEqual([result.used,result.skipped,result.source.records.length],[1,1,1]);
 await assert.rejects(loadOwnOfficeSource({period,ids:[draft.batch.id],...readers([draft]),skipUnapproved:true}),/Ninguna emisión.*aprobada/);
 await assert.rejects(loadOwnOfficeSource({period,ids:[draft.batch.id],...readers([draft])}),/no está aprobada/);
 assert.equal(ownOfficeBatchUsable(approved.batch),true);assert.equal(ownOfficeBatchUsable(draft.batch),false);
});
test('una respuesta de otra emisión u otro mes, una lectura fallida o una consulta retirada no dejan fuente',async()=>{
 const emission=officeEmission(),period=emission.batch.snapshot.params.period,r=readers([emission]);
 await assert.rejects(loadOwnOfficeSource({period:'2020-01',ids:[emission.batch.id],...r}),/otro mes/);
 await assert.rejects(loadOwnOfficeSource({period,ids:['90000000-0000-4000-8000-000000000002'],...r}),/otra emisión/);
 await assert.rejects(loadOwnOfficeSource({period,ids:[emission.batch.id],readBatch:r.readBatch,readClose:async()=>{throw Error('sin respuesta');}}),/sin respuesta/);
 let alive=true;await assert.rejects(loadOwnOfficeSource({period,ids:[emission.batch.id],readBatch:async id=>{alive=false;return r.readBatch(id);},readClose:r.readClose,valid:()=>alive}),{name:'AbortError'});
 await assert.rejects(loadOwnOfficeSource({period,ids:[],...r}),/al menos una emisión/);
});
test('nombres de reparticiones y convenios: sólo del catálogo, por código',()=>{
 const names=ownOfficeCatalogNames({catalog:{items:[{kind:'sectors',code:'3',label:' TALLER DE PRUEBA '},{kind:'agreements',code:'1',label:'PLANTA DE PRUEBA'},{kind:'categories',code:'9',label:'OTRA'},{kind:'sectors',code:'4',label:''}]}});
 assert.deepEqual(names,{departments:{'3':'TALLER DE PRUEBA'},agreements:{'1':'PLANTA DE PRUEBA'}});assert.deepEqual(ownOfficeCatalogNames(null),{departments:{},agreements:{}});
});

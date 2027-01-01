// Lectura de cierres propios para «Archivos para entidades»: de a una, completa o nada. Transporte sintético.
import test from 'node:test';
import assert from 'node:assert/strict';
import {loadOwnEntitySource,ownEntitySourceIsCurrent,OWN_ENTITY_BUSY_RETRIES,OWN_ENTITY_ROSTER_FILTERS} from '../assets/own-entity-export-client.js';
import {ownEntityFile} from '../assets/own-entity-export-model.js';
import {entityInput,entityRoster} from './fixtures/own-entity-export-synthetic.js';
import {reportCensusFixture,reopenEvent} from './fixtures/own-payroll-report-census-synthetic.js';

const PARAMS={period:'2026-08',type:'monthly'};
const refused=(status,code,message='synthetic')=>Object.assign(Error(message),{status,code});
function transport({census=true,reopened=[]}={}){
 const input=entityInput(),state={calls:[],sessions:0,active:0,peak:0,waits:[],progress:[],fail:null,roster:entityRoster(input),input,valid:true};
 const censusValue=()=>reportCensusFixture({query:{from:'2026-08',types:['monthly']},details:input.details,receipts:input.receipts},{reopened});
 const serve=async(label,work)=>{
  state.calls.push(label);state.active++;state.peak=Math.max(state.peak,state.active);
  try{await new Promise(resolve=>setImmediate(resolve));const error=state.fail?.(label,state);if(error)throw error;return structuredClone(work());}
  finally{state.active--;}
 };
 const options={
  read:params=>serve(params.resource,()=>{
   if(params.resource==='report-census'){if(!census)throw refused(400,'OWN_CLOSE_INPUT');assert.deepEqual(params,{resource:'report-census',period:'2026-08',liquidationType:'monthly'});return censusValue();}
   if(params.resource==='detail')return input.details[0];
   if(params.resource==='group'){const r=input.receipts.find(x=>x.groupId===params.id);assert.ok(r,'cierre desconocido');return r;}
   throw Error('recurso inesperado');
  }),
  readRoster:()=>serve('roster',()=>state.roster),
  session:async()=>{state.sessions++;},
  valid:()=>state.valid,progress:text=>state.progress.push(text),wait:async ms=>{state.waits.push(ms);},
 };
 return {state,options,input};
}

test('reúne censo, cada cierre de a uno y el padrón; vuelve a comprobar el censo y la sesión al final',async()=>{
 const {state,options}=transport(),source=await loadOwnEntitySource(PARAMS,options);
 assert.deepEqual(state.calls,['report-census','group','roster','report-census']);
 assert.equal(state.peak,1,'nunca dos lecturas a la vez');assert.equal(state.sessions,2);
 assert.equal(source.historical,true);assert.equal(source.groupCount,1);
 assert.equal(ownEntityFile(source,'638').lines.length,3);
 assert.ok(state.progress.some(t=>/Leyendo cierres: 1 de 1/.test(t)));assert.ok(state.progress.some(t=>/padrón propio/.test(t)));
 assert.deepEqual(OWN_ENTITY_ROSTER_FILTERS,{search:'',status:'all',jurisdiction:'',organization:'',sector:'',agreement:''});
});

test('donde el censo no está habilitado sigue por la revisión de cierres, también en el control final',async()=>{
 for(const error of [refused(400,'OWN_CLOSE_INPUT'),refused(503,'OWN_REPORT_CENSUS_UNAVAILABLE')]){
  const {state,options}=transport();state.fail=label=>label==='report-census'?error:null;
  const source=await loadOwnEntitySource(PARAMS,options);
  assert.deepEqual(state.calls,['report-census','detail','group','roster','detail']);
  assert.equal(source.historical,false);assert.equal(state.peak,1);
 }
 // Otro rechazo del censo (por ejemplo, sin permiso) no se disimula con la otra lectura.
 const {state,options}=transport();state.fail=label=>label==='report-census'?refused(403,'FORBIDDEN','Sin permiso'):null;
 await assert.rejects(loadOwnEntitySource(PARAMS,options),/Sin permiso/);assert.deepEqual(state.calls,['report-census']);
});

test('servidor ocupado: espera y repite la misma lectura; si sigue ocupado avisa claro y no arma nada',async()=>{
 const {state,options}=transport();let busy=2;
 state.fail=label=>label==='group'&&busy-->0?refused(409,'OWN_CLOSE_BUSY','Otra operación está en curso'):null;
 const source=await loadOwnEntitySource(PARAMS,options);
 assert.equal(source.groupCount,1);assert.deepEqual(state.waits,[3000,6000]);
 assert.deepEqual(state.calls,['report-census','group','group','group','roster','report-census']);
 assert.ok(state.progress.some(t=>/ocupado con otra lectura de cierres\. Reintento 1 de 5/.test(t)));
 const stuck=transport();stuck.state.fail=label=>label==='group'?refused(409,'OWN_CLOSE_BUSY'):null;
 await assert.rejects(loadOwnEntitySource(PARAMS,stuck.options),error=>/sigue ocupado.*no se generó ningún archivo/.test(error.message)&&error.status===409);
 assert.equal(stuck.state.calls.filter(c=>c==='group').length,OWN_ENTITY_BUSY_RETRIES+1);
 assert.ok(!stuck.state.calls.includes('roster'),'no sigue leyendo después de una falla');
});

test('una falla o un cambio a mitad de la lectura no deja fuente parcial',async()=>{
 const broken=transport();broken.state.fail=label=>label==='roster'?refused(500,'X','No se pudo leer'):null;
 await assert.rejects(loadOwnEntitySource(PARAMS,broken.options),/No se pudo leer/);
 // Los cierres cambian entre la primera lectura y el control final.
 const moved=transport();let censusReads=0;
 moved.state.fail=(label,state)=>{if(label==='report-census'&&++censusReads===2)state.input.receipts.length=0;return null;};
 await assert.rejects(loadOwnEntitySource(PARAMS,moved.options),/Cambiaron los cierres durante la lectura/);
 // Una foto que no corresponde a su huella se rechaza.
 const forged=transport();forged.input.receipts[0].snapshot.concepts.at(-1).amount='1.00';
 await assert.rejects(loadOwnEntitySource(PARAMS,forged.options));
 // La consulta retirada (cambió el origen o el mes) corta sin entregar nada.
 const retired=transport();retired.state.fail=(label,state)=>{if(label==='group')state.valid=false;return null;};
 await assert.rejects(loadOwnEntitySource(PARAMS,retired.options),error=>error.name==='AbortError');
 assert.ok(!retired.state.calls.includes('roster'));
 // La sesión se comprueba antes de leer nada.
 const denied=transport();denied.options.session=async()=>{throw refused(403,'FORBIDDEN','Sin permiso');};
 await assert.rejects(loadOwnEntitySource(PARAMS,denied.options),/Sin permiso/);assert.deepEqual(denied.state.calls,[]);
 await assert.rejects(loadOwnEntitySource({period:'2026-08',type:'otro'},transport().options),/Elegí el mes y el tipo/);
 await assert.rejects(loadOwnEntitySource(PARAMS,{read(){}}),/Falta el lector autorizado/);
});

test('un cierre reabierto no se lee ni entra al archivo: el mes queda sin cierres vigentes',async()=>{
 const input=entityInput(),{state,options}=transport({reopened:[reopenEvent(input.receipts[0].groupId)]});
 const source=await loadOwnEntitySource(PARAMS,options);
 assert.ok(!state.calls.includes('group'));
 assert.equal(source.groupCount,0);assert.equal(source.reopenedCount,1);assert.deepEqual(source.concepts,[]);
});

test('control liviano antes de cada archivo: sin releer las fotos, detecta cambios de cierres o de padrón',async()=>{
 const {state,options}=transport(),source=await loadOwnEntitySource(PARAMS,options);
 state.calls.length=0;state.sessions=0;
 assert.equal(await ownEntitySourceIsCurrent(source,options),true);
 assert.deepEqual(state.calls,['report-census','roster']);assert.equal(state.sessions,2);
 state.roster=entityRoster(state.input,()=>({}),{snapshot:'b'.repeat(64)});
 assert.equal(await ownEntitySourceIsCurrent(source,options),false);
 state.roster=entityRoster(state.input);state.input.receipts.length=0;
 assert.equal(await ownEntitySourceIsCurrent(source,options),false);
});

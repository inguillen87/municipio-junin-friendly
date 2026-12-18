// Servidor sintético de recibos para probar el mes entero por partes: un cierre con `count` personas inventadas,
// emisiones conservadas en memoria y las mismas reglas visibles del servicio (tope por conjunto, duplicados, regla de
// dos personas, idempotencia por clave). Sin base de datos, sin red y sin datos personales.
import crypto from 'node:crypto';
import {receiptPreview} from './own-payroll-receipt-synthetic.js';
import {uid,hash} from './own-payroll-program-synthetic.js';
import {ownRunHash} from '../../lib/internal-own-payroll-run.js';
import {ownReceiptParams,ownReceiptCommand,verifiedOwnReceiptPreview,ownReceiptBatch,ownReceiptVerifyHash} from '../../assets/own-payroll-receipt-model.js';

const failure=(code,status,message=code)=>Object.assign(Error(message),{status,code:'OWN_RECEIPT_'+code});
export function monthServer({count=35,limitRecords=Infinity,bytesPerRecord=null}={}){
 const full=receiptPreview(count).snapshot,close=full.sources[0],state={actor:'preparadora',busy:0,limitRecords,sourceVersion:full.sourceVersion,scopeVersion:hash('a'),dropAfterCommit:0,calls:[]};
 const emissions=new Map(),events=new Map();let sequence=0;
 const snapshotFor=paramsValue=>{
  const params=ownReceiptParams(paramsValue),records=full.records.filter(record=>!params.contracts||params.contracts.includes(record.contractId));
  if(records.length>state.limitRecords)throw failure('LIMIT',422,'El conjunto completo supera la capacidad.');
  const selected=Object.hasOwn(params,'contracts');
  return {...structuredClone(full),version:selected?'own-receipt-snapshot.v2':full.version,identityBasis:selected?'owned_registration_verified_at_capture':full.identityBasis,params,sourceVersion:state.sourceVersion,records:structuredClone(records),recordCount:records.length,conceptCount:records.reduce((n,record)=>n+record.concepts.length,0),sources:[{...close,selectedCount:records.length}]};
 };
 const stateOf=emission=>emission.review?.decision??'prepared';
 const view=emission=>{const current=emission.snapshot.sourceVersion===state.sourceVersion,stateValue=stateOf(emission),independent=emission.actor!==state.actor;return {state:stateValue,sourceCurrent:current,permissions:{canApprove:stateValue==='prepared'&&current&&independent,canWithdraw:stateValue!=='withdrawn',canDownload:stateValue!=='withdrawn'&&current}};};
 const gate=name=>{state.calls.push(name);if(state.busy>0){state.busy--;throw failure('BUSY',409,'Otra operación está en curso.');}};
 const api={
  state,emissions,full,close,
  month(){gate('month');return {version:'own-receipt-month.v1',scopeVersion:state.scopeVersion,period:full.params.period,closes:[{id:close.id,type:close.type,snapshotSha256:close.snapshotSha256,employeeCount:close.employeeCount,employees:full.records.map(record=>({contractId:record.contractId,employeeNumber:record.employeeNumber,agreementCode:record.agreementCode,departmentCode:record.departmentCode}))}],emissions:[...emissions.values()].map(emission=>({id:emission.id,preparedAt:emission.preparedAt,preparedBy:emission.preparedBy,...view(emission),snapshotSha256:emission.snapshotSha256,sourceVersion:emission.snapshot.sourceVersion,params:structuredClone(emission.snapshot.params),recordCount:emission.snapshot.recordCount,conceptCount:emission.snapshot.conceptCount,records:emission.snapshot.records.map(record=>({sourceGroupId:record.sourceGroupId,contractId:record.contractId})),review:emission.review?structuredClone(emission.review):null}))};},
  rawPreview(params){gate('preview');const snapshot=snapshotFor(params);return {version:'own-receipt-preview.v1',scopeVersion:state.scopeVersion,snapshot,snapshotSha256:ownRunHash(snapshot),permissions:{canPrepare:true}};},
  async preview(params){const raw=api.rawPreview(params);return {value:await verifiedOwnReceiptPreview(raw),bytes:bytesPerRecord?bytesPerRecord*raw.snapshot.recordCount:Buffer.byteLength(JSON.stringify({ok:true,data:raw}))};},
  command(bodyValue,key){
   gate('command');const body=ownReceiptCommand(bodyValue);
   if(events.has(key)){const old=events.get(key);if(JSON.stringify(old.body)!==JSON.stringify(body))throw failure('IDEMPOTENCY_REUSE',409);return {...structuredClone(old),replayed:true};}
   if(body.scopeVersion!==state.scopeVersion)throw failure('STATE_CHANGED',409);
   let batchId;
   if(body.command==='prepare'){
    const snapshot=snapshotFor(body.params),sha=ownRunHash(snapshot);if(snapshot.sourceVersion!==body.sourceVersion)throw failure('STATE_CHANGED',409);
    if([...emissions.values()].some(emission=>emission.snapshotSha256===sha&&stateOf(emission)!=='withdrawn'))throw failure('DUPLICATE',409);
    batchId=uid(5000+(++sequence));emissions.set(batchId,{id:batchId,actor:state.actor,preparedAt:'2026-10-05T15:'+String(sequence%60).padStart(2,'0')+':00Z',preparedBy:'Persona sintética '+state.actor,snapshot,snapshotSha256:sha,review:null});
   }else{
    const emission=emissions.get(body.batchId);if(!emission)throw failure('NOT_FOUND',404);
    if(emission.snapshotSha256!==body.batchSha256||emission.snapshot.sourceVersion!==body.sourceVersion)throw failure('STATE_CHANGED',409);
    if(!view(emission).permissions[body.command==='approve'?'canApprove':'canWithdraw'])throw failure('DECISION_INVALID',409);
    batchId=emission.id;emission.review={id:uid(7000+(++sequence)),decision:body.command==='approve'?'approved':'withdrawn',at:'2026-10-06T10:00:00Z',by:'Persona sintética '+state.actor,reason:body.reason};
   }
   const event={version:'own-receipt-event.v1',id:body.command==='prepare'?batchId:uid(9000+(++sequence)),key,body:structuredClone(body),bodySha256:ownRunHash(body),batchId,recordedAt:'2026-10-05T15:00:00Z',replayed:false};events.set(key,event);
   if(state.dropAfterCommit>0){state.dropAfterCommit--;throw Error('Corte de red exclusivamente sintético');}
   return structuredClone(event);
  },
  attempt(key){state.calls.push('attempt');return events.has(key)?{...structuredClone(events.get(key)),replayed:true}:null;},
  rawBatch(id){const emission=emissions.get(id);if(!emission)throw failure('NOT_FOUND',404);return {version:'own-receipt-batch.v1',id,preparedAt:emission.preparedAt,preparedBy:emission.preparedBy,snapshot:structuredClone(emission.snapshot),snapshotSha256:emission.snapshotSha256,...view(emission),review:emission.review?structuredClone(emission.review):null};},
  async batch(id){gate('batch');const value=ownReceiptBatch(api.rawBatch(id));await ownReceiptVerifyHash(value.snapshot,value.snapshotSha256);return value;},
  key:()=>crypto.randomUUID(),
  base:()=>({period:full.params.period,types:[...full.params.types],issuer:{...full.params.issuer},paymentDate:full.params.paymentDate,legend:full.params.legend})
 };
 return api;
}

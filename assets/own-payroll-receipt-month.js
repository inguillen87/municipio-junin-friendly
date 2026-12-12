// Recibos de un mes entero.
//
// Un conjunto de recibos está limitado a 32 MiB y cada recibo oficial pesa entre 130 y 250 KB (lleva su evidencia
// económica completa), así que un mes de 900 a 1.200 recibos no entra en una emisión ni puede verificarse entero en un
// navegador. El mes se emite entonces en varias emisiones comunes («partes»): cada una es una emisión como las de
// siempre, con su previa verificada, su huella, su copia conservada, su revisión por otra persona y su clave de intento.
// Este módulo sólo decide qué falta emitir, arma las partes y las recorre de a una. La verdad es siempre lo que el
// servidor tiene conservado (lectura `month`): por eso un mes a medio emitir se retoma sin repetir ni saltear recibos.
//
// Nada de acá toca el DOM ni la red: recibe las operaciones (`io`) ya verificadas por quien llama.
import {salaryExact,salaryHash,salaryUuid,salarySerialized} from './native-salary-catalog-model.js';
import {ownReceiptParams,ownReceiptPrepareBody,ownReceiptEvent,OWN_RECEIPT_MAX_BYTES} from './own-payroll-receipt-model.js';
import {emptyOwnReportFilters} from './own-payroll-report-model.js';
import {OWN_RUN_TYPES} from './own-payroll-run-workspace-model.js';
import {ownPayrollEmployeeNumber} from './own-payroll-engine.js';

const need=(value,message)=>{if(!value)throw Error(message);};
const at=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
const code=value=>typeof value==='string'&&/^\d{1,9}$/.test(value);
const label=(value,min,max)=>typeof value==='string'&&value.length>=min&&value.length<=max;
const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};

// Una emisión admite hasta 200 contratos exactos (ownReceiptContracts y own_receipt_params_v1).
export const OWN_RECEIPT_MONTH_MAX_PART=200;
// Primera parte: 40 contratos entran con holgura aun con recibos de 700 KB. Las siguientes se ajustan al peso medido.
export const OWN_RECEIPT_MONTH_FIRST_PART=40;
// Cada parte apunta al 60 % del tope de 32 MiB: deja margen para recibos más pesados que el promedio.
export const OWN_RECEIPT_MONTH_TARGET_BYTES=Math.floor(OWN_RECEIPT_MAX_BYTES*0.6);
// Cada pedido tiene 13 minutos de plazo (pantalla y servidor). Si la previa o la conservación de una parte tardó más de
// 5 minutos (servidor cargado), la parte siguiente se achica en proporción para que cada paso apunte a 5 minutos.
// Si va rápido, manda el peso (60 % de 32 MiB), como antes.
export const OWN_RECEIPT_MONTH_STEP_TARGET_MS=300000;
export const OWN_RECEIPT_MONTH_MAX_PARTS=1000;

const participationKey=(groupId,contractId)=>groupId+':'+contractId;

// Lectura `month` (own_receipt_month_v1): padrón de los cierres vigentes y emisiones conservadas del período.
export function ownReceiptMonth(value,expectedPeriod){
 need(salaryExact(value,['version','scopeVersion','period','closes','emissions'])&&value.version==='own-receipt-month.v1'&&salaryHash(value.scopeVersion)&&typeof value.period==='string'&&/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(value.period)&&(expectedPeriod===undefined||value.period===expectedPeriod)&&Array.isArray(value.closes)&&value.closes.length<=1000&&Array.isArray(value.emissions)&&value.emissions.length<=1000,'No se verificó la consulta del mes entero.');
 const groups=new Map(),identities=new Set();
 for(const close of value.closes){
  need(salaryExact(close,['id','type','snapshotSha256','employeeCount','employees'])&&salaryUuid(close.id)&&!groups.has(close.id)&&Object.hasOwn(OWN_RUN_TYPES,close.type)&&salaryHash(close.snapshotSha256)&&Number.isSafeInteger(close.employeeCount)&&close.employeeCount>0&&Array.isArray(close.employees)&&close.employees.length===close.employeeCount,'El padrón de un cierre del mes llegó incompleto o repetido.');
  const contracts=new Set();
  for(const employee of close.employees){
   need(salaryExact(employee,['contractId','employeeNumber','agreementCode','departmentCode'])&&salaryUuid(employee.contractId)&&!contracts.has(employee.contractId)&&ownPayrollEmployeeNumber(employee.employeeNumber)&&code(employee.agreementCode)&&code(employee.departmentCode),'El padrón de un cierre del mes tiene un legajo incompleto o repetido.');
   const identity=close.type+':'+employee.contractId;
   need(!identities.has(identity),'Un contrato figura en dos cierres vigentes del mismo período y tipo.');
   identities.add(identity);contracts.add(employee.contractId);
  }
  groups.set(close.id,contracts);
 }
 const seen=new Set();
 for(const emission of value.emissions){
  need(salaryExact(emission,['id','preparedAt','preparedBy','state','sourceCurrent','snapshotSha256','sourceVersion','params','recordCount','conceptCount','records','review','permissions'])&&salaryUuid(emission.id)&&!seen.has(emission.id)&&at(emission.preparedAt)&&label(emission.preparedBy,1,160)&&['prepared','approved','withdrawn'].includes(emission.state)&&typeof emission.sourceCurrent==='boolean'&&salaryHash(emission.snapshotSha256)&&salaryHash(emission.sourceVersion)&&Number.isSafeInteger(emission.recordCount)&&emission.recordCount>0&&Number.isSafeInteger(emission.conceptCount)&&emission.conceptCount>=0&&Array.isArray(emission.records)&&emission.records.length===emission.recordCount&&salaryExact(emission.permissions,['canApprove','canWithdraw','canDownload'])&&Object.values(emission.permissions).every(v=>typeof v==='boolean'),'Una emisión del mes llegó incompleta o repetida.');
  seen.add(emission.id);
  const params=ownReceiptParams(emission.params);need(params.period===value.period,'Una emisión pertenece a otro período.');
  if(emission.state==='prepared')need(emission.review===null,'Una preparación no tiene una aprobación implícita.');
  else need(salaryExact(emission.review,['id','decision','at','by','reason'])&&salaryUuid(emission.review.id)&&emission.review.decision===emission.state&&at(emission.review.at)&&label(emission.review.by,1,160)&&label(emission.review.reason,10,1000),'La decisión de una emisión no corresponde a su estado.');
  need(!emission.permissions.canDownload||emission.sourceCurrent&&emission.state!=='withdrawn','Una emisión retirada o con fuentes cambiadas no admite descarga.');
  const own=new Set();
  for(const record of emission.records){
   need(salaryExact(record,['sourceGroupId','contractId'])&&salaryUuid(record.sourceGroupId)&&salaryUuid(record.contractId)&&!own.has(participationKey(record.sourceGroupId,record.contractId)),'Una emisión del mes tiene un recibo incompleto o repetido.');
   own.add(participationKey(record.sourceGroupId,record.contractId));
   // Con fuentes vigentes, cada recibo sale de un cierre vigente del período y de un contrato de su padrón.
   need(!emission.sourceCurrent||groups.get(record.sourceGroupId)?.has(record.contractId),'Un recibo conservado no corresponde a un cierre vigente del período.');
  }
 }
 return value;
}

// Los datos de emisión que comparten todas las partes de un mismo mes: período, tipos, emisor, fecha y leyenda.
export function ownReceiptMonthBase(value){
 const params=ownReceiptParams({...value,filters:emptyOwnReportFilters()});
 need(!Object.hasOwn(params,'contracts'),'El mes entero no admite una selección de contratos.');
 return params;
}
export const ownReceiptMonthKey=params=>salarySerialized({period:params.period,types:[...params.types].sort(),issuer:params.issuer,paymentDate:params.paymentDate,legend:params.legend});

// Qué hay y qué falta para emitir el mes con estos datos de emisión.
//  - participations: cada recibo esperado (una persona en un cierre vigente de los tipos elegidos), en el orden del servidor.
//  - parts: emisiones vigentes (no retiradas, con fuentes vigentes) de este mismo mes y datos de emisión, en orden de preparación.
//  - others: emisiones vigentes del período con otros datos de emisión (otra leyenda, fecha, emisor o tipos) que ya
//    contienen recibos esperados. No se vuelven a emitir: se informan.
//  - stale: emisiones no retiradas cuyas fuentes cambiaron (un cierre se reabrió). No cubren nada.
//  - duplicates: recibos que figuran en más de una emisión vigente. Nunca se resuelven solos.
//  - missing: recibos esperados que ninguna emisión vigente contiene.
export function ownReceiptMonthStatus(monthValue,baseValue){
 const base=ownReceiptMonthBase(baseValue),month=ownReceiptMonth(monthValue,base.period),key=ownReceiptMonthKey(base);
 const participations=[],expected=new Map();
 for(const close of month.closes){
  if(!base.types.includes(close.type))continue;
  for(const employee of close.employees){
   const item={key:participationKey(close.id,employee.contractId),sourceGroupId:close.id,type:close.type,...employee};
   participations.push(item);expected.set(item.key,item);
  }
 }
 const parts=[],others=[],stale=[],withdrawn=[],coverage=new Map(),duplicates=[];
 for(const emission of month.emissions){
  if(emission.state==='withdrawn'){withdrawn.push(emission);continue;}
  if(!emission.sourceCurrent){stale.push(emission);continue;}
  const touching=emission.records.filter(record=>expected.has(participationKey(record.sourceGroupId,record.contractId)));
  if(!touching.length)continue;
  const mine=ownReceiptMonthKey(emission.params)===key;
  (mine?parts:others).push(emission);
  for(const record of touching){
   const k=participationKey(record.sourceGroupId,record.contractId);
   if(coverage.has(k))duplicates.push({...expected.get(k),emissions:[coverage.get(k).id,emission.id]});
   else coverage.set(k,emission);
  }
 }
 const missing=participations.filter(item=>!coverage.has(item.key));
 const count=state=>parts.filter(part=>part.state===state).length;
 return freeze({period:base.period,base,key,scopeVersion:month.scopeVersion,participations,expectedCount:participations.length,parts,others,stale,withdrawn,duplicates,missing,
  coveredCount:participations.length-missing.length,coveredByParts:participations.filter(item=>parts.includes(coverage.get(item.key))).length,
  preparedCount:count('prepared'),approvedCount:count('approved'),
  complete:participations.length>0&&missing.length===0&&duplicates.length===0,
  approved:participations.length>0&&missing.length===0&&duplicates.length===0&&others.concat(parts).every(emission=>emission.state==='approved')});
}

// Para el banco: emisiones vigentes del período (no retiradas y con fuentes vigentes) agrupadas por lo que una salida
// bancaria exige que compartan: tipos, emisor y fecha de pago declarada. Cada grupo de dos o más emisiones se ofrece
// como «Mes entero». Que el grupo esté completo, aprobado y sin recibos repetidos lo comprueba la salida bancaria.
export function ownReceiptPeriodGroups(monthValue){
 const month=ownReceiptMonth(monthValue),groups=new Map();
 for(const emission of month.emissions){
  if(emission.state==='withdrawn'||!emission.sourceCurrent)continue;
  const token='mes:'+salarySerialized({period:month.period,types:[...emission.params.types].sort(),issuer:emission.params.issuer,paymentDate:emission.params.paymentDate});
  if(!groups.has(token))groups.set(token,{token,period:month.period,types:[...emission.params.types],issuer:emission.params.issuer,paymentDate:emission.params.paymentDate,emissions:[],recordCount:0,approvedCount:0});
  const group=groups.get(token);group.emissions.push(emission);group.recordCount+=emission.recordCount;if(emission.state==='approved')group.approvedCount++;
 }
 return [...groups.values()].filter(group=>group.emissions.length>1);
}

// Arma las partes de lo que falta. La unidad es el contrato (una emisión se elige por contratos exactos): un contrato
// entra entero, con todos sus recibos de los tipos elegidos. Si un contrato tiene un recibo ya emitido y otro pendiente
// (dos tipos de liquidación emitidos por separado), elegirlo repetiría el que ya está: queda en `blocked` y se informa.
export function ownReceiptMonthPlan(status,perPart=OWN_RECEIPT_MONTH_FIRST_PART){
 need(Number.isSafeInteger(perPart)&&perPart>=1&&perPart<=OWN_RECEIPT_MONTH_MAX_PART,'El tamaño de una parte debe estar entre 1 y 200 recibos.');
 const all=new Map(),pending=new Map();
 for(const item of status.participations)all.set(item.contractId,(all.get(item.contractId)??0)+1);
 for(const item of status.missing){const list=pending.get(item.contractId)??[];list.push(item);pending.set(item.contractId,list);}
 const parts=[],blocked=[];let current=null;
 for(const [contractId,items] of pending){
  if(items.length!==all.get(contractId)){blocked.push(...items);continue;}
  if(!current||current.records.length+items.length>perPart||current.contracts.length>=OWN_RECEIPT_MONTH_MAX_PART){current={contracts:[],records:[]};parts.push(current);}
  current.contracts.push(contractId);current.records.push(...items);
 }
 need(parts.length<=OWN_RECEIPT_MONTH_MAX_PARTS,'El mes necesita demasiadas partes. Emitilo por convenio o repartición.');
 return {parts:parts.map(part=>({contracts:[...part.contracts].sort(),records:part.records,params:ownReceiptParams({...status.base,contracts:part.contracts})})),blocked};
}

// Cuántos recibos llevar en la parte siguiente según lo que pesó la última previa (bytes de la respuesta y recibos).
// Con `stepMs` (lo que tardó el paso más lento de esa parte) también se limita por tiempo: la parte siguiente apunta a
// 5 minutos por paso según los recibos por segundo medidos, y nunca pasa del tamaño que permite el peso.
export function ownReceiptMonthPartSize(bytes,records,stepMs=0){
 if(!Number.isSafeInteger(bytes)||!Number.isSafeInteger(records)||bytes<=0||records<=0)return OWN_RECEIPT_MONTH_FIRST_PART;
 const size=Math.max(1,Math.min(OWN_RECEIPT_MONTH_MAX_PART,Math.floor(OWN_RECEIPT_MONTH_TARGET_BYTES/(bytes/records))));
 if(!Number.isFinite(stepMs)||stepMs<=0)return size;
 return Math.max(1,Math.min(size,Math.floor(records*OWN_RECEIPT_MONTH_STEP_TARGET_MS/stepMs)));
}

// Lo que se muestra de cada recibo del mes sin retener su evidencia (cada parte pesa hasta 32 MiB).
export function ownReceiptMonthRows(snapshot,part){
 const types=new Map(snapshot.sources.map(source=>[source.id,source.type]));
 return snapshot.records.map(record=>({part,sourceGroupId:record.sourceGroupId,contractId:record.contractId,employeeNumber:record.employeeNumber,name:record.name,type:types.get(record.sourceGroupId),agreementCode:record.agreementCode,departmentCode:record.departmentCode,net:record.totals.net}));
}
const sameRecords=(snapshot,expected)=>{
 const got=new Set(snapshot.records.map(record=>participationKey(record.sourceGroupId,record.contractId)));
 return got.size===snapshot.records.length&&got.size===expected.length&&expected.every(item=>got.has(item.key));
};
const failure=(message,codeValue)=>Object.assign(Error(message),codeValue?{code:codeValue}:{});

// Conserva lo que falta del mes, de a una parte.
// io:
//   month()                 -> lectura `month` del período (sin verificar; acá se valida)
//   preview(params)         -> {value, bytes}: previa VERIFICADA (verifiedOwnReceiptPreview) y bytes de su respuesta
//   command(body,key)       -> evento de la decisión (own-receipt-event.v1)
//   attempt(key)            -> evento ya registrado con esa clave, o null si el servidor confirma que no existe
//   key()                   -> clave nueva de intento (UUID v4)
//   now()                   -> opcional: reloj en ms (por defecto Date.now), para achicar las partes si el servidor va lento
// valid() corta entre pasos cuando la pantalla ya no está a la vista; onProgress informa cada paso.
// Devuelve {status, prepared:[{id,recordCount,snapshotSha256}], rows}. Nunca conserva una parte cuyo contenido no sea
// exactamente el planificado, y comprueba contra el servidor que cada parte conservada tenga la huella revisada.
export async function prepareOwnReceiptMonth({io,base,reason,valid=()=>true,onProgress=()=>{}}){
 const prepared=[],rows=[];let perPart=OWN_RECEIPT_MONTH_FIRST_PART,status,steps=0;
 const clock=typeof io.now==='function'?()=>io.now():()=>Date.now();
 const stop=()=>{if(!valid())throw Object.assign(Error('La pantalla dejó de estar a la vista.'),{name:'AbortError'});};
 const read=async()=>{const value=ownReceiptMonthStatus(await io.month(),base);stop();return value;};
 const confirmPrepared=()=>{for(const done of prepared){const stored=status.parts.find(part=>part.id===done.id);need(stored&&stored.snapshotSha256===done.snapshotSha256&&stored.recordCount===done.recordCount,'Una parte conservada no coincide con la previa verificada. No se siguió emitiendo: consultá el mes entero.');}};
 status=await read();
 const initialMissing=status.missing.length;
 while(true){
  need(status.expectedCount>0,'No hay liquidaciones propias cerradas para este período y estos tipos.');
  need(!status.duplicates.length,`Hay ${status.duplicates.length===1?'un recibo que figura':status.duplicates.length+' recibos que figuran'} en más de una emisión vigente del período. Retirá la emisión repetida antes de seguir.`);
  confirmPrepared();
  const plan=ownReceiptMonthPlan(status,perPart);
  if(!plan.parts.length){
   need(!plan.blocked.length,`${plan.blocked.length===1?'Queda un recibo':'Quedan '+plan.blocked.length+' recibos'} de legajos que ya tienen otro tipo de liquidación emitido por separado. Emitilos con el alcance por legajo y un solo tipo.`);
   onProgress({step:'done',status,prepared,rows});return {status,prepared,rows};
  }
  need(++steps<=OWN_RECEIPT_MONTH_MAX_PARTS,'El mes necesitó demasiados intentos. Consultá el mes entero y volvé a intentar.');
  const part=plan.parts[0],number=status.parts.length+status.others.length+1,total=number+plan.parts.length-1,progress={number,total,recordCount:part.records.length,doneRecords:status.coveredCount,expectedCount:status.expectedCount,initialMissing};
  onProgress({step:'preview',...progress});
  let preview;
  const previewStart=clock();
  try{preview=await io.preview(part.params);}
  catch(error){
   // El conjunto no entró en 32 MiB: se achica la parte y se vuelve a planificar. Nunca se recorta un conjunto.
   if(error?.code!=='OWN_RECEIPT_LIMIT')throw error;
   stop();
   need(part.records.length>1,'Un solo recibo supera la capacidad de una emisión. No se puede emitir este legajo: avisá a soporte.');
   perPart=Math.max(1,Math.floor(part.records.length/2));onProgress({step:'smaller',...progress,perPart});continue;
  }
  stop();
  const {value,bytes}=preview,snapshot=value.snapshot;
  need(salarySerialized(snapshot.params)===salarySerialized(part.params),'La previa de una parte no corresponde a los legajos pedidos.');
  need(snapshot.sourceVersion!==undefined&&sameRecords(snapshot,part.records),'Cambió el padrón de un cierre mientras se emitía el mes. No se conservó esta parte: consultá el mes entero.');
  need(value.permissions.canPrepare,'El servicio no habilitó la conservación de esta previa. Consultá el mes entero con una cuenta que pueda preparar recibos.');
  const previewMs=clock()-previewStart;
  const body=ownReceiptPrepareBody(value,reason),key=io.key();
  onProgress({step:'prepare',...progress});
  const prepareStart=clock();
  let event;
  try{event=await io.command(body,key);}
  catch(error){
   // Un rechazo por contenido ya conservado significa que otra pestaña o un intento anterior ya guardó esta parte.
   if(error?.code==='OWN_RECEIPT_DUPLICATE'){stop();status=await read();need(!status.missing.some(item=>part.records.some(record=>record.key===item.key)),'El servicio informó que esta parte ya estaba conservada, pero no figura en el mes. Consultá el mes entero.');continue;}
   // Rechazo definitivo del servidor (4xx con código): no se registró. Cualquier otro corte deja el resultado en duda:
   // se pregunta por la misma clave antes de seguir, y sólo se continúa con una respuesta cierta.
   if(error?.status>=400&&error.status<500&&error.code&&error.code!=='OWN_RECEIPT_BUSY')throw error;
   if(error?.name==='AbortError'||!valid())throw error;
   const recovered=await io.attempt(key);stop();
   if(!recovered)throw failure((error?.message??'No se confirmó la conservación de una parte.')+' No quedó registrada; volvé a usar «Conservar lo que falta del mes».',error?.code);
   event=recovered;
  }
  stop();
  ownReceiptEvent(event,{key,body});
  prepared.push({id:event.batchId,recordCount:snapshot.recordCount,snapshotSha256:value.snapshotSha256});
  rows.push(...ownReceiptMonthRows(snapshot,number));
  perPart=ownReceiptMonthPartSize(bytes,snapshot.recordCount,Math.max(previewMs,clock()-prepareStart));
  onProgress({step:'kept',...progress,doneRecords:status.coveredCount+snapshot.recordCount});
  status=await read();
 }
}

// Revisa (lee y verifica en este navegador) cada emisión vigente del mes, de a una, y devuelve qué huella se revisó de cada
// una. `io.batch(id)` entrega la emisión VERIFICADA (ownReceiptBatch + huella + evidencia). Con `each`, quien llama puede
// usar la emisión completa (por ejemplo, para su PDF) antes de que se suelte.
export async function reviewOwnReceiptMonth({io,base,valid=()=>true,onProgress=()=>{},each=null}){
 const stop=()=>{if(!valid())throw Object.assign(Error('La pantalla dejó de estar a la vista.'),{name:'AbortError'});};
 const status=ownReceiptMonthStatus(await io.month(),base);stop();
 need(!status.duplicates.length,'Hay recibos que figuran en más de una emisión vigente del período. Retirá la emisión repetida antes de revisar el mes.');
 const emissions=[...status.parts,...status.others],reviewed=[],rows=[];
 need(emissions.length>0,'Todavía no hay emisiones conservadas de este mes.');
 for(const [index,emission] of emissions.entries()){
  onProgress({step:'review',number:index+1,total:emissions.length,recordCount:emission.recordCount});
  const batch=await io.batch(emission.id);stop();
  need(batch.id===emission.id&&batch.snapshotSha256===emission.snapshotSha256&&batch.snapshot.recordCount===emission.recordCount&&batch.state===emission.state&&sameRecords(batch.snapshot,emission.records.map(record=>({key:participationKey(record.sourceGroupId,record.contractId)}))),'Una emisión cambió mientras se revisaba el mes. Consultá el mes entero.');
  if(each){await each(batch,index+1,emissions.length);stop();}
  reviewed.push({id:batch.id,snapshotSha256:batch.snapshotSha256,sourceVersion:batch.snapshot.sourceVersion,recordCount:batch.snapshot.recordCount});
  rows.push(...ownReceiptMonthRows(batch.snapshot,index+1));
 }
 onProgress({step:'reviewed',total:emissions.length});
 return {status,reviewed,rows};
}

// Registra la misma decisión (aprobar o retirar) sobre cada emisión revisada del mes, de a una, cada una con su clave.
// Sólo decide sobre emisiones cuya huella actual es la que se revisó en este navegador. El servidor vuelve a comprobar
// permisos, regla de dos personas, vigencia de fuentes y huella en cada una.
export async function decideOwnReceiptMonth({io,base,kind,reason,reviewed,valid=()=>true,onProgress=()=>{}}){
 need(['approve','withdraw'].includes(kind),'Elegí aprobar o retirar.');
 const stop=()=>{if(!valid())throw Object.assign(Error('La pantalla dejó de estar a la vista.'),{name:'AbortError'});};
 const permission=kind==='approve'?'canApprove':'canWithdraw',seen=new Map((reviewed??[]).map(item=>[item.id,item])),decided=[];
 let status=ownReceiptMonthStatus(await io.month(),base);stop();
 const pendingOf=value=>[...value.parts,...value.others].filter(emission=>kind==='approve'?emission.state==='prepared':true);
 const targets=pendingOf(status);
 need(targets.length>0,kind==='approve'?'No hay partes pendientes de aprobación en este mes.':'No hay emisiones vigentes de este mes para retirar.');
 for(const emission of targets){
  const known=seen.get(emission.id);
  need(known&&known.snapshotSha256===emission.snapshotSha256,'Hay una emisión del mes que no revisaste en esta pantalla o que cambió. Usá «Revisar todas las partes» antes de decidir.');
  need(emission.permissions[permission],kind==='approve'?'Una parte requiere otra persona revisora o una cuenta con permiso de aprobación: quien preparó una parte no puede aprobarla.':'Tu cuenta no puede retirar una de las emisiones del mes.');
 }
 for(const [index,target] of targets.entries()){
  const current=[...status.parts,...status.others].find(emission=>emission.id===target.id);
  need(current&&current.snapshotSha256===target.snapshotSha256&&current.permissions[permission],'Una emisión cambió mientras se registraban las decisiones. Consultá el mes entero.');
  const body={command:kind,scopeVersion:status.scopeVersion,sourceVersion:seen.get(target.id).sourceVersion,params:null,batchId:target.id,batchSha256:target.snapshotSha256,reason,reviewConfirmed:true},key=io.key();
  onProgress({step:kind,number:index+1,total:targets.length,recordCount:target.recordCount});
  let event;
  try{event=await io.command(body,key);}
  catch(error){
   if(error?.status>=400&&error.status<500&&error.code&&error.code!=='OWN_RECEIPT_BUSY')throw error;
   if(error?.name==='AbortError'||!valid())throw error;
   const recovered=await io.attempt(key);stop();
   if(!recovered)throw failure((error?.message??'No se confirmó la decisión de una parte.')+` Se registraron ${decided.length} de ${targets.length}; volvé a consultar el mes entero para seguir.`,error?.code);
   event=recovered;
  }
  stop();ownReceiptEvent(event,{key,body});decided.push(target.id);
  status=ownReceiptMonthStatus(await io.month(),base);stop();
 }
 onProgress({step:'decided',total:targets.length});
 return {status,decided};
}

// Espera con paciencia cuando el servidor contesta que hay otra operación en curso (409 OWN_RECEIPT_BUSY). Pasa, por
// ejemplo, cuando la consulta anterior se cortó en el navegador (al ocultar la pestaña se retiran los datos) pero el
// servidor todavía la está terminando. No se pide nada en paralelo: se repite el mismo pedido cuando el anterior terminó.
// `wait(ms)` debe rechazar si la pantalla deja de estar a la vista. Devuelve lo que devuelva `work`.
export const OWN_RECEIPT_BUSY_RETRY_MS=15000;
export const OWN_RECEIPT_BUSY_LIMIT_MS=840000;
export async function ownReceiptPatient(work,{wait,onWait=()=>{},retryMs=OWN_RECEIPT_BUSY_RETRY_MS,limitMs=OWN_RECEIPT_BUSY_LIMIT_MS,now=()=>Date.now()}){
 const started=now();let tries=0;
 while(true){
  try{return await work();}
  catch(error){
   if(error?.status!==409||error.code!=='OWN_RECEIPT_BUSY')throw error;
   const waited=now()-started;
   if(waited+retryMs>limitMs)throw Object.assign(Error(`El servidor siguió ocupado con otra operación de recibos durante ${Math.round(limitMs/60000)} minutos. No se envió nada nuevo: volvé a intentar en unos minutos.`),{status:409,code:'OWN_RECEIPT_BUSY'});
   onWait({tries:++tries,waitedMs:waited,retryMs});
   await wait(retryMs);
  }
 }
}
export function ownReceiptBusyText({tries,waitedMs,retryMs}){
 const seconds=Math.round((waitedMs+retryMs)/1000),time=seconds>=120?Math.round(seconds/60)+' minutos':seconds+' segundos';
 return `El servidor todavía está terminando otra operación de recibos (por ejemplo, la consulta que quedó en curso al ocultar la pestaña). No hace falta tocar nada: se vuelve a pedir solo cada ${Math.round(retryMs/1000)} segundos (intento ${tries}, ${time} de espera). Dejá esta pestaña a la vista.`;
}

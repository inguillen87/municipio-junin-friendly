// «Aprobar todo»: la persona que revisa ve en una sola lista lo que espera su decisión en el mes y lo aprueba con un clic.
// Cubre lotes de novedades propias enviados, novedades fijas pendientes, propuestas de participación del período y bajas o reingresos de legajos. Cada aprobación sigue siendo una
// decisión registrada por propuesta, con el mismo control independiente del servidor: lo que preparó esta misma cuenta
// se muestra como «lo preparaste vos» y no se intenta aprobar.
import {ackDone,showActionAck} from './action-ack.js';
import {monthSelect} from './month-select.js';
import {participationPending, decideParticipation} from './own-period-participation-model.js';
import {periodLabel, patientRead, visibleApprovalSources} from './approvals-inbox-model.js';
import {readSalaryBootstrap} from './native-salary-stream-model.js';
import {salaryCommand} from './native-salary-catalog-model.js';
import {ownProgramCommand} from './own-payroll-program-model.js';
import {familySelectedHistory,decideFamilySelected} from './own-contract-family-payroll-facts-selection.js';
import {salaryNativeHistory,decideSalaryNative} from './own-contract-salary-conditions-native-model.js';
import {salaryConditionsBootstrap,decideSalaryConditions} from './own-contract-salary-conditions-model.js';
import {seniorityPending,decideSeniority} from './own-salary-seniority-model.js';
import {workingTimePending,decideWorkingTime} from './own-contract-working-time-model.js';
import {agreementWorkingTimeBootstrap,decideAgreementWorkingTime} from './own-agreement-working-time-model.js';
import {lifecycleReviewInput,validateLifecycleBootstrap,validateLifecycleProposal} from './native-employment-lifecycle-model.js';
import {reviewedLifecycleAttempt} from './native-employment-lifecycle-review.js';
import {periodClassificationPending,decidePeriodClassification} from './own-period-classification-model.js';
import {validateSyncPending,validateSyncReviewReceipt,syncReviewInput,dayLabel,SYNC_VERSION} from './grh-roster-sync-model.js';

const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
const key=()=>crypto.randomUUID();
async function getJson(url){const r=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});const j=await r.json().catch(()=>null);if(!r.ok||j?.ok!==true)throw Object.assign(new Error(j?.error||'No se pudo consultar.'),{status:r.status,code:j?.code});return j.data;}
async function post(url,body){const k=key();let last;
 for(let attempt=0;attempt<5;attempt++){const r=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json',Accept:'application/json','idempotency-key':k},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>null);if(r.ok&&j?.ok===true)return j.data;last=Object.assign(new Error(j?.error||'No se registró.'),{status:r.status,code:j?.code});
  if(!/BUSY/.test(j?.code||''))break;await new Promise(s=>setTimeout(s,1500*(attempt+1)));}
 throw last;}

/** Lista unificada de lo que espera decisión en el período. */
// Circuitos que lee loadQuickApprovals (novedades, fijas, maestro, programa, convenios y jornada, familia y condiciones,
// encuadre, sincronización con GRH, altas y bajas). Una cuenta que no puede consultar ninguno (por ejemplo, quien sólo
// pide sus licencias) no tiene nada para aprobar acá: no se hace ninguna de esas lecturas, que le contestarían 403.
export const QUICK_APPROVAL_SOURCES=Object.freeze(['program','salary-master','family','classification','agreement-time','own-novelties','fixed-novelties','grh-sync','employment-lifecycle']);
export const quickApprovalsVisible=caps=>visibleApprovalSources(caps).some(s=>QUICK_APPROVAL_SOURCES.includes(s.key));
export async function loadQuickApprovals(periods,{onPartial}={}){
 periods=[].concat(periods);const items=[];const errors=[];
 // Todas las lecturas salen juntas: la lista tarda lo que la más lenta, no la suma de todas. Cada una conserva su
 // propio manejo de errores; el orden final lo fija «order».
 const tasks=[];
 tasks.push((async()=>{try{const b=await patientRead(()=>getJson('/api/internal-own-payroll-novelties?resource=bootstrap'));
  for(const x of b.batches??[])if(x.status==='submitted'&&periods.some(period=>x.periodMonth===period+'-01'))items.push({kind:'novelty',id:x.id,revision:x.revision,period:x.periodMonth.slice(0,7),label:'Lote de novedades de '+periodLabel(x.periodMonth)+' · '+x.rowCount+(x.rowCount===1?' fila':' filas'),canApprove:b.permissions?.canApprove===true});}
 catch(e){if(e.status!==403)errors.push('Novedades: '+e.message);}})());
 // Novedades fijas con propuesta pendiente que ya rigen en el mes elegido (o antes): se aprueban con la misma lista.
 tasks.push((async()=>{try{const f=await patientRead(()=>getJson('/api/internal-payroll-fixed-novelties?resource=list'));const last=[...periods].sort().at(-1);
  for(const r of f.rows??[]){const p=r.pending;if(!p)continue;const from=String(p.values?.validFrom??'').slice(0,7);if(from&&from>last)continue;
   items.push({kind:'fixed',id:r.id,proposalId:p.id,version:r.version,period:from||last,label:'Novedad fija · legajo '+(r.subject?.legajo??'')+' · concepto '+(p.values?.conceptSourceId??'')+(from?' · desde '+periodLabel(from):''),canApprove:p.canReview===true});}}
 catch(e){if(e.status!==403)errors.push('Novedades fijas: '+e.message);}})());
 tasks.push((async()=>{for(const period of periods)try{const p=participationPending(await patientRead(()=>getJson('/api/internal-own-period-participation?resource=pending&period='+encodeURIComponent(period))),period);
  for(const x of p.proposals)items.push({kind:'participation',id:x.proposalId,contractId:x.contractId,period,label:'Participación de '+periodLabel(period)+' · legajo '+(x.legajo??'sin número'),canApprove:x.canReview,author:x.authorLabel});}
 catch(e){if(e.status!==403)errors.push('Participación de '+periodLabel(period)+': '+e.message);}})());
 tasks.push((async()=>{for(const period of periods)try{const h=familySelectedHistory(await patientRead(()=>getJson('/api/internal-own-contract-family-payroll-facts-selection?'+new URLSearchParams({resource:'history',period}))));
  for(const x of h.proposals)if(x.status==='pending')items.push({kind:'family',id:x.id,period,label:'Declaración familiar · '+periodLabel(period)+' · '+x.itemCount+(x.itemCount===1?' contrato':' contratos'),canApprove:x.canReview===true});}
 catch(e){if(e.status!==403)errors.push('Datos familiares de '+periodLabel(period)+': '+e.message);}})());
 tasks.push((async()=>{for(const period of periods)try{const h=salaryNativeHistory(await patientRead(()=>getJson('/api/internal-own-contract-salary-conditions-native?'+new URLSearchParams({resource:'history',period}))));
  for(const x of h.proposals)if(x.status==='pending')items.push({kind:'conditions',id:x.id,period,label:'Condiciones salariales de '+periodLabel(period)+' · '+x.itemCount+(x.itemCount===1?' contrato':' contratos'),canApprove:x.canReview===true});}
 catch(e){if(e.status!==403)errors.push('Condiciones salariales de '+periodLabel(period)+': '+e.message);}})());
 // Antigüedad, título e insalubridad: también se aprueba por mes.
 tasks.push((async()=>{for(const period of periods)try{const b=salaryConditionsBootstrap(await patientRead(()=>getJson('/api/internal-own-contract-salary-conditions?'+new URLSearchParams({resource:'bootstrap',period}))));
  for(const x of b.proposals)if(x.status==='pending')items.push({kind:'seniority',id:x.id,period,label:'Antigüedad, título e insalubridad de '+periodLabel(period)+' · '+x.itemCount+(x.itemCount===1?' contrato':' contratos'),canApprove:x.canReview===true&&b.permissions.canReview===true});}
 catch(e){if(e.status!==403)errors.push('Antigüedad, título e insalubridad de '+periodLabel(period)+': '+e.message);}})());
 // Antigüedad reconocida: una propuesta por contrato; se muestra como un solo renglón por mes y se aprueba de una vez.
 tasks.push((async()=>{for(const period of periods)try{const p=seniorityPending(await patientRead(()=>getJson('/api/internal-own-salary-seniority?'+new URLSearchParams({resource:'pending',period}))),period);
  const mine=p.proposals.filter(x=>x.canReview),others=p.proposals.filter(x=>!x.canReview);
  if(mine.length)items.push({kind:'seniorityYears',period,proposals:mine,label:'Antigüedad reconocida de '+periodLabel(period)+' · '+mine.length+(mine.length===1?' contrato':' contratos'),canApprove:true});
  if(others.length)items.push({kind:'seniorityYears',period,proposals:others,label:'Antigüedad reconocida de '+periodLabel(period)+' · '+others.length+(others.length===1?' contrato':' contratos'),canApprove:false});}
 catch(e){if(e.status!==403)errors.push('Antigüedad reconocida de '+periodLabel(period)+': '+e.message);}})());
 // Jornada contractual: una propuesta por contrato, agrupada en un renglón por mes.
 tasks.push((async()=>{for(const period of periods)try{const p=workingTimePending(await patientRead(()=>getJson('/api/internal-own-contract-working-time?'+new URLSearchParams({resource:'pending',period}))),period);
  const mine=p.proposals.filter(x=>x.canReview),others=p.proposals.filter(x=>!x.canReview);
  for(const [list,can] of [[mine,true],[others,false]])if(list.length)items.push({kind:'workingTime',period,proposals:list,label:'Jornada contractual de '+periodLabel(period)+' · '+list.length+(list.length===1?' contrato':' contratos'),canApprove:can});}
 catch(e){if(e.status!==403)errors.push('Jornada contractual de '+periodLabel(period)+': '+e.message);}})());
 // Jornada del convenio: una propuesta por mes para todos los convenios.
 tasks.push((async()=>{for(const period of periods)try{const b=agreementWorkingTimeBootstrap(await patientRead(()=>getJson('/api/internal-own-agreement-working-time?'+new URLSearchParams({resource:'bootstrap',period}))));
  for(const x of b.proposals)if(x.status==='pending')items.push({kind:'agreementTime',id:x.id,period,label:'Jornada por convenio de '+periodLabel(period),canApprove:x.canReview===true&&b.permissions.canReview===true});}
 catch(e){if(e.status!==403)errors.push('Jornada por convenio de '+periodLabel(period)+': '+e.message);}})());
 // Maestro salarial y reglas no son de un mes: se muestran siempre que esperen decisión.
 tasks.push((async()=>{try{const sal=await patientRead(()=>getJson('/api/internal-native-salary?resource=pending')).catch(async e=>{if(e.status!==400&&e.status!==503)throw e;
   // Antes de instalar la lectura liviana se usa la lectura completa por bloques.
   return readSalaryBootstrap(async(index,snapshot)=>{const q=new URLSearchParams({resource:'stream',page:String(index)});if(snapshot)q.set('snapshot',snapshot);return getJson('/api/internal-native-salary?'+q);});});
  for(const x of sal.proposals??[])if(x.status==='pending')items.push({kind:'salary',proposal:x,scopeVersion:sal.scopeVersion,label:'Maestro salarial · '+(x.reason||'propuesta'),canApprove:x.canReview===true});}
 catch(e){if(e.status!==403)errors.push('Maestro salarial: '+e.message);}})());
 tasks.push((async()=>{try{const pr=await patientRead(()=>getJson('/api/internal-own-payroll-program?resource=pending')).catch(e=>{if(e.status!==400)throw e;return patientRead(()=>getJson('/api/internal-own-payroll-program?resource=bootstrap'));});
  // Una propuesta preparada sobre reglas o maestro que ya cambiaron no se puede aprobar (la reemplazó otra): no se lista.
  const current=x=>(!pr.program?.version||x.baseVersion===pr.program.version)&&(!pr.salaryCatalog?.version||!x.salaryVersion||x.salaryVersion===pr.salaryCatalog.version);
  for(const x of pr.proposals??[])if(x.status==='pending'&&current(x))items.push({kind:'program',proposal:x,scopeVersion:pr.scopeVersion,label:'Reglas de liquidación · '+(x.reason||'propuesta'),canApprove:x.canReview===true});}
 catch(e){if(e.status!==403)errors.push('Reglas: '+e.message);}})());
 // Cuentas bancarias: también se aprueban acá (antes había que ir a su pantalla). Una propuesta armada sobre cuentas o
 // contratos que ya cambiaron no se puede aprobar: no se lista (la pantalla de Cuentas la muestra como «ya no vale»).
 tasks.push((async()=>{try{const b=await patientRead(()=>getJson('/api/internal-own-bank-accounts?resource=bootstrap'));
  for(const x of b.proposals??[])if(x.status==='pending'&&x.baseVersion===b.configuration?.version&&x.sourceVersion===b.sources?.version)items.push({kind:'bankAccounts',proposal:x,scopeVersion:b.scopeVersion,label:'Cuentas bancarias · '+x.accountCount+(x.accountCount===1?' cuenta':' cuentas')+' · '+x.reason,author:x.authorLabel,canApprove:x.canReview===true&&b.permissions?.canReview===true});}
 catch(e){if(e.status!==403)errors.push('Cuentas bancarias: '+e.message);}})());
 // Bajas y reingresos: no son de un mes; se listan siempre que esperen decisión, con nombre, legajo y fecha.
 tasks.push((async()=>{try{const lc=await patientRead(()=>getJson('/api/internal-employment-lifecycle?resource=pending'));
  const day=d=>d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(0,4);
  for(const x of lc.proposals??[])if(x.status==='pending')items.push({kind:'lifecycle',contractId:x.contractId,proposalId:x.id,
   label:(x.movement==='reenter'?'Reingreso de ':'Baja de ')+[x.employeeName,x.legajo!=null?'legajo '+x.legajo:''].filter(Boolean).join(', ')+' desde el '+day(x.date)+(x.reason?' · '+x.reason:''),canApprove:x.canReview===true});
  // Se marca de entrada lo que ya no se puede aprobar porque el legajo cambió después (pocas: se consulta cada una).
  const mine=items.filter(i=>i.kind==='lifecycle'&&i.canApprove);
  if(mine.length<=20)await Promise.all(mine.map(async i=>{try{const b=validateLifecycleBootstrap(await getJson('/api/internal-employment-lifecycle?'+new URLSearchParams({resource:'bootstrap',contractId:i.contractId})),i.contractId);
   const p=(lc.proposals??[]).find(z=>z.id===i.proposalId);if(b.employment.datesVerified===false||p?.baseVersion!==b.employment.version){i.stale=true;i.state='error';i.message='ya no aplica: el legajo cambió después de cargar el movimiento (por ejemplo, se anuló el alta). Se puede descartar.';}}catch{}}));}
 catch(e){if(e.status!==403)errors.push('Bajas y reingresos: '+e.message);}})());
 // Lote «Bajas y altas desde GRH»: un renglón con el resumen; sus bajas no se repiten sueltas en la lista.
 tasks.push((async()=>{try{const s=validateSyncPending(await patientRead(()=>getJson('/api/internal-employment-sync?resource=pending')));
  for(const b of s.batches)if(b.status==='pending'){const n=k=>b.items.filter(x=>x.kind===k&&x.status==='pending').length;
   items.push({kind:'grhSync',id:b.id,proposalIds:b.items.map(x=>x.proposalId),label:'Bajas y altas desde GRH (respaldo del '+dayLabel(b.backupDate)+') · '+n('terminate')+(n('terminate')===1?' baja':' bajas')+' · '+n('void')+(n('void')===1?' corrección de alta':' correcciones de alta')+' · preparó '+b.authorLabel,canApprove:b.canReview});}}
 catch(e){if(e.status!==403&&e.status!==404)errors.push('Bajas y altas desde GRH: '+e.message);}})());
 // Cambios de convenio o categoría de un mes (encuadre del período): no dependen del mes elegido; se listan siempre.
 tasks.push((async()=>{try{const pc=periodClassificationPending(await patientRead(()=>getJson('/api/internal-own-period-classification?resource=pending')));
  for(const x of pc.proposals)items.push({kind:'classification',id:x.id,contractId:x.contractId,period:x.period,
   label:'Cambio de encuadre de '+(x.legajo?'legajo '+x.legajo:'un contrato')+' en '+periodLabel(x.period)+': convenio '+(x.agreementCode??'—')+', categoría '+(x.categoryCode??'—')+(x.reason?' · '+x.reason:''),canApprove:x.canReview});}
 catch(e){if(e.status!==403&&e.status!==400)errors.push('Encuadre del período: '+e.message);}})());
 // El maestro va antes que las reglas: una propuesta de reglas puede depender del maestro nuevo.
 let done=0;for(const t of tasks)t.finally(()=>{done++;if(done<tasks.length)onPartial?.([...items]);});
 await Promise.all(tasks);
 // Las bajas que forman parte de un lote se deciden con el lote.
 {const inBatch=new Set(items.filter(i=>i.kind==='grhSync').flatMap(i=>i.proposalIds));for(let i=items.length-1;i>=0;i--)if(items[i].kind==='lifecycle'&&inBatch.has(items[i].proposalId))items.splice(i,1);}
 const order={fixed:0,novelty:0,classification:1,participation:1,family:2,conditions:3,seniority:3,seniorityYears:3,workingTime:3,agreementTime:3,lifecycle:3,salary:4,program:5};order.grhSync=3;items.sort((a,b)=>order[a.kind]-order[b.kind]);
 return {items,errors};
}

// Aprueba o, con item.decision==='reject', rechaza un pendiente. El servidor valida el permiso y que decida otra persona.
export async function approveOne(item){const period=item.period,rejecting=item.decision==='reject',decision=rejecting?'reject':'approve';
 if(item.kind==='novelty'){
  return post('/api/internal-own-payroll-novelties',{operation:'command',payload:{command:decision,batchId:item.id,expectedRevision:item.revision,reasonReference:rejecting?'ref:'+key():null,reviewConfirmed:true}});
 }
 const reason=rejecting?'Rechazado desde «Para aprobar» después de revisar la lista del período.':'Aprobado desde «Aprobar todo» después de revisar la lista del período.';
 if(item.kind==='bankAccounts'){const x=item.proposal;return post('/api/internal-own-bank-accounts',{operation:'command',payload:{command:decision,scopeVersion:item.scopeVersion,baseVersion:x.baseVersion,sourceVersion:x.sourceVersion,proposalId:x.id,proposalSha256:x.requestSha256,definition:null,reason,reviewConfirmed:true}});}
 if(item.kind==='fixed')return post('/api/internal-payroll-fixed-novelties',{command:'review',payload:{recordId:item.id,proposalId:item.proposalId,expectedVersion:item.version,decision,reason}});
 if(item.kind==='conditions'){const detail=await getJson('/api/internal-own-contract-salary-conditions-native?'+new URLSearchParams({resource:'detail',id:item.id}));
  return post('/api/internal-own-contract-salary-conditions-native',{operation:'command',payload:await decideSalaryNative(detail,decision,reason)});}
 if(item.kind==='workingTime'){
  for(const x of item.proposals){const boot=await patientRead(()=>getJson('/api/internal-own-contract-working-time?'+new URLSearchParams({resource:'bootstrap',contractId:x.contractId,period})));
   if(!boot.proposals.some(r=>r.id===x.proposalId&&r.status==='pending'))continue;
   const detail=await patientRead(()=>getJson('/api/internal-own-contract-working-time?'+new URLSearchParams({resource:'detail',id:x.proposalId})));
   await post('/api/internal-own-contract-working-time',{operation:'command',payload:decideWorkingTime(boot,detail,decision,reason)});item.progress=(item.proposals.indexOf(x)+1)+' de '+item.proposals.length;item.onProgress?.();}
  return {};}
 if(item.kind==='agreementTime'){const boot=await getJson('/api/internal-own-agreement-working-time?'+new URLSearchParams({resource:'bootstrap',period}));const detail=await getJson('/api/internal-own-agreement-working-time?'+new URLSearchParams({resource:'detail',id:item.id}));
  return post('/api/internal-own-agreement-working-time',{operation:'command',payload:await decideAgreementWorkingTime(boot,detail,decision,reason)});}
 if(item.kind==='seniorityYears'){let done=0;
  for(const x of item.proposals){const boot=await patientRead(()=>getJson('/api/internal-own-salary-seniority?'+new URLSearchParams({resource:'bootstrap',contractId:x.contractId,period})));
   if(!boot.proposals.some(r=>r.id===x.proposalId&&r.status==='pending')){done++;continue;}
   const detail=await patientRead(()=>getJson('/api/internal-own-salary-seniority?'+new URLSearchParams({resource:'detail',id:x.proposalId})));
   await post('/api/internal-own-salary-seniority',{operation:'command',payload:decideSeniority(boot,detail,decision,reason)});done++;item.progress=done+' de '+item.proposals.length;item.onProgress?.();}
  return {done};}
 if(item.kind==='seniority'){const boot=await getJson('/api/internal-own-contract-salary-conditions?'+new URLSearchParams({resource:'bootstrap',period}));const detail=await getJson('/api/internal-own-contract-salary-conditions?'+new URLSearchParams({resource:'detail',id:item.id}));
  return post('/api/internal-own-contract-salary-conditions',{operation:'command',payload:await decideSalaryConditions(boot,detail,decision,reason)});}
 if(item.kind==='family'){const detail=await getJson('/api/internal-own-contract-family-payroll-facts-selection?'+new URLSearchParams({resource:'detail',id:item.id}));
  return post('/api/internal-own-contract-family-payroll-facts-selection',{operation:'command',payload:await decideFamilySelected(detail,decision,reason)});}
 if(item.kind==='classification'){const endpoint='/api/internal-own-period-classification';
  // La misma consulta completa que la pantalla de encuadre: contrato, período, propuesta y catálogo vigentes.
  const boot=await patientRead(()=>getJson(endpoint+'?'+new URLSearchParams({resource:'bootstrap',contractId:item.contractId,period:item.period})));
  const detail=await patientRead(()=>getJson(endpoint+'?'+new URLSearchParams({resource:'detail',id:item.id})));
  // Una propuesta que el modelo ya no admite (incompleta, sin el mes completo o con otra base aprobada después) no se puede aprobar: se ofrece descartarla (rechazo con motivo fijo).
  if(item.decision==='reject')return post(endpoint,{operation:'command',payload:await decidePeriodClassification(boot,detail,'reject','Descartada desde «Aprobar todo»: ya no se puede aprobar (incompleta, no cubre el mes o el encuadre cambió después).')});
  let payload;try{payload=await decidePeriodClassification(boot,detail,'approve',reason);}
  catch(e){if(/^PERIOD_CLASSIFICATION_/.test(e.code||''))throw Object.assign(new Error('ya no aplica: '+e.message+' Se puede descartar.'),{code:'LIFECYCLE_STALE'});throw e;}
  return post(endpoint,{operation:'command',payload});}
 if(item.kind==='grhSync'){const decision=item.decision==='reject'?'reject':'approve';
  const r=validateSyncReviewReceipt(await post('/api/internal-employment-sync',{operation:'review',payload:syncReviewInput({version:SYNC_VERSION,batchId:item.id,decision})}));
  if(r.notApplied)item.message=r.notApplied+(r.notApplied===1?' movimiento no se aplicó':' movimientos no se aplicaron')+' (cambiaron después de preparar)';return r;}
 if(item.kind==='lifecycle'){const q=r=>'/api/internal-employment-lifecycle?'+new URLSearchParams({resource:r,contractId:item.contractId,...(r==='proposal'?{id:item.proposalId}:{})});
  // Las mismas comprobaciones que la pantalla del legajo: la propuesta sigue pendiente y el historial no cambió desde que se preparó.
  const boot=validateLifecycleBootstrap(await patientRead(()=>getJson(q('bootstrap'))),item.contractId);
  const detail=validateLifecycleProposal(await patientRead(()=>getJson(q('proposal'))),item.contractId,item.proposalId).proposal;
  // Una baja preparada sobre un legajo que después cambió (por ejemplo, se anuló el alta) ya no se puede aprobar:
  // se avisa en palabras simples y se ofrece descartarla, en lugar de un error de verificación.
  const stale=boot.employment.datesVerified===false||detail.baseVersion!==boot.employment.version;
  if(item.decision!=='reject'&&stale)throw Object.assign(new Error('ya no aplica: el legajo cambió después de cargar el movimiento (por ejemplo, se anuló el alta). Se puede descartar.'),{code:'LIFECYCLE_STALE'});
  const decision=item.decision==='reject'?'reject':'approve',why=decision==='reject'?'Descartada desde «Aprobar todo»: ya no aplica porque el legajo cambió después de cargarla.':reason;
  const attempt=reviewedLifecycleAttempt({operation:'review',payload:lifecycleReviewInput({contractId:item.contractId,proposalId:item.proposalId,scopeVersion:boot.scopeVersion,decision,reason:why})},boot,detail,key());
  return post('/api/internal-employment-lifecycle',attempt.body);}
 if(item.kind==='salary'){const x=item.proposal;
  return post('/api/internal-native-salary',{operation:'command',payload:salaryCommand({command:decision,scopeVersion:item.scopeVersion,baseVersion:x.baseVersion,classificationVersion:x.classificationVersion,proposalId:x.id,proposalSha256:x.requestSha256,items:null,reason,reviewConfirmed:true})});}
 if(item.kind==='program'){const x=item.proposal;
  return post('/api/internal-own-payroll-program',{operation:'command',payload:ownProgramCommand({command:decision,scopeVersion:item.scopeVersion,baseVersion:x.baseVersion,salaryVersion:x.salaryVersion,proposalId:x.id,proposalSha256:x.requestSha256,program:null,reason,reviewConfirmed:true})});}
 const boot=await getJson('/api/internal-own-period-participation?resource=bootstrap&contractId='+item.contractId+'&period='+period);
 const detail=await getJson('/api/internal-own-period-participation?resource=detail&id='+item.id);
 const payload=decideParticipation(boot,detail,decision,reason);
 return post('/api/internal-own-period-participation',{operation:'command',payload});
}

export function mountQuickApprovals(host,{onDone}={}){
 if(!host||host.dataset.quickMounted)return null;host.dataset.quickMounted='';
 const href=new URL('approvals-inbox.css',import.meta.url).href;if(![...document.querySelectorAll('link[rel=stylesheet]')].some(l=>l.href===href)){const link=document.createElement('link');link.rel='stylesheet';link.href=href;document.head.append(link);}
host.className='mc-quick-approvals';host.dataset.cardRole='aprobar';
 host.innerHTML='<header><span class="mc-card-role">Para quien aprueba</span><h3>Aprobar todo lo del mes</h3><p>Revisá la lista y aprobá todo junto. Lo que preparaste vos lo aprueba otra persona.</p></header>'
  +'<div class="mc-quick-row"><label>Mes <select data-quick-period></select></label><button type="button" class="button secondary" data-quick-load>Ver pendientes</button></div>'
  +'<p role="status" aria-live="polite" data-quick-status></p><ul class="mc-quick-list" data-quick-list></ul>'
  +'<button type="button" class="button" data-quick-approve hidden></button> <button type="button" class="button secondary" data-quick-discard hidden></button>';
 const $=s=>host.querySelector('[data-quick-'+s+']');let items=[];let busy=false;let again=false;
 // Mismo mes que el tablero y «Preparar»: el mes en curso (también revisa el siguiente).
 monthSelect($('period'));
 const render=()=>{const list=$('list');list.replaceChildren(...items.map(x=>{const li=el('li',x.state==='ok'?'is-ok':x.state==='error'?'is-error':'');li.append(el('span',null,x.label));
   li.append(el('small',null,x.state==='ok'?(x.discarded?' · descartada':' · aprobado'):x.state==='error'?' · '+x.message:!x.canApprove?' · lo preparaste vos o no podés decidirlo':''));return li;}));
  const can=items.filter(x=>x.canApprove&&x.state!=='ok'&&!x.stale);const b=$('approve');b.hidden=!can.length;b.textContent='Aprobar todo ('+can.length+')';b.disabled=busy;
  const old=items.filter(x=>x.stale&&x.canApprove&&x.state!=='ok');const d=$('discard');d.hidden=!old.length;d.textContent='Descartar las que ya no aplican ('+old.length+')';d.disabled=busy;};
 // Si cambian el mes mientras se consulta, al terminar se vuelve a consultar el mes elegido: el resultado nunca
 // queda mostrando otro mes.
 async function load(){if(busy){again=true;$('status').textContent='Cambiaste el mes: consulto '+periodLabel($('period').value)+' en cuanto termine…';return;}busy=true;again=false;$('status').textContent='Consultando…';items=[];render();
  const picked=$('period').value,[y,m]=picked.split('-').map(Number),following=m===12?(y+1)+'-01':y+'-'+String(m+1).padStart(2,'0');
  try{const r=await loadQuickApprovals([picked,following],{onPartial:partial=>{items=partial;$('status').textContent='Ya aparecen las novedades. Sigo buscando en el maestro salarial y las reglas (puede tardar unos segundos)…';render();}});items=r.items;
   $('status').textContent=(items.length?items.length+' pendiente'+(items.length===1?'':'s')+' entre '+periodLabel(picked)+' y '+periodLabel(following)+'.':'No hay nada pendiente en '+periodLabel(picked)+' ni en '+periodLabel(following)+'.')+(r.errors.length?' '+r.errors.join(' '):'');}
  catch(e){$('status').textContent=e.message;}finally{busy=false;render();if(again){again=false;load();}}}
 async function approveAll(){if(busy)return;busy=true;render();const todo=items.filter(x=>x.canApprove&&x.state!=='ok'&&!x.stale);let ok=0;
  for(const [i,x] of todo.entries()){$('status').textContent='Aprobando '+(i+1)+' de '+todo.length+'…';
   x.onProgress=()=>{$('status').textContent='Aprobando '+(i+1)+' de '+todo.length+' · '+x.label+': '+x.progress+'…';};
   try{await approveOne(x);x.state='ok';ok++;}catch(e){x.state='error';if(e.code==='LIFECYCLE_STALE')x.stale=true;x.message=/INDEPENDENT_REQUIRED/.test(e.code||'')?'lo preparaste vos: lo aprueba otra persona':(e.message||'No se aprobó.');}render();}
  busy=false;$('status').textContent=ok+' de '+todo.length+' aprobados.'+(ok<todo.length?' Revisá los que quedaron marcados.':'');render();onDone?.();
  // Acuse grande: verde si se aprobó todo; rojo con cada pendiente que no se aprobó y qué hacer.
  const bad=todo.filter(x=>x.state==='error');
  if(bad.length)showActionAck({tone:'error',title:'No se pudo aprobar '+(bad.length===1?'1 pendiente':bad.length+' pendientes')+(ok?' (se aprobaron '+ok+' de '+todo.length+').':'.'),detail:bad.map(x=>x.label+': '+x.message).join(' · '),todo:bad.some(x=>/lo preparaste vos/.test(x.message))?'Lo que preparaste vos lo aprueba otra persona con permiso. Para el resto, tocá «Ver pendientes» y volvé a intentar.':'Tocá «Ver pendientes» para leer todo de nuevo y volvé a intentar. Si se repite, avisá a soporte.'});
  else if(ok)ackDone('Listo: '+(ok===1?'se aprobó 1 pendiente':'se aprobaron los '+ok+' pendientes')+'.','Ya no esperan tu decisión.');}
 // Descartar = rechazar con un motivo fijo, sólo lo que ya no aplica; la decisión queda registrada a nombre de quien toca el botón.
 async function discardOld(){if(busy)return;const old=items.filter(x=>x.stale&&x.canApprove&&x.state!=='ok');if(!old.length)return;busy=true;render();let ok=0;
  for(const [i,x] of old.entries()){$('status').textContent='Descartando '+(i+1)+' de '+old.length+'…';
   try{await approveOne({...x,decision:'reject'});x.state='ok';x.discarded=true;ok++;}catch(e){x.message=e.message||'No se descartó.';}render();}
  busy=false;$('status').textContent=ok+' de '+old.length+' descartadas.';render();onDone?.();
  if(ok<old.length)showActionAck({tone:'error',title:'No se pudo descartar '+(old.length-ok===1?'1 pendiente':(old.length-ok)+' pendientes')+'.',detail:old.filter(x=>x.state!=='ok').map(x=>x.label+': '+x.message).join(' · '),todo:'Tocá «Ver pendientes» y volvé a intentar.'});else ackDone('Listo: '+(ok===1?'se descartó 1 pendiente que ya no aplicaba':'se descartaron '+ok+' pendientes que ya no aplicaban')+'.','Quedó registrado a tu nombre.');}
 $('discard').addEventListener('click',discardOld);
 $('load').addEventListener('click',load);$('period').addEventListener('change',load);$('approve').addEventListener('click',approveAll);
 // No consulta sola al abrir la pantalla: sus lecturas chocaban con lo que la persona estaba haciendo (503).
 $('status').textContent='Tocá «Ver pendientes» para traer lo que espera tu aprobación.';return {load};
}

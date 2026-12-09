// «Confirmar CONVENIO · mes · neto $X»: qué convenios quedaron calculados y esperan confirmación, armado con lecturas
// livianas (lista de corridas, estados por persona y padrón). Puro: no consulta nada.
import {BATCH_CALC_TYPES,batchCalcMoney,batchCalcTotals} from './payroll-batch-calc-model.js';
import {periodLabelEs} from './batch-confirm-model.js';

export const RUN_CONFIRM_CAPS=Object.freeze(['workforce.employee.read','payroll.parameter.read','payroll.calculation.read','payroll.calculation.nominal.read']);

/** Corridas a mirar: las de los dos meses más nuevos que tienen corridas, de la más nueva a la más vieja (máx. `limit`). */
export function runsToInspect(runs,{limit=24}={}){
 const list=(Array.isArray(runs)?runs:[]).filter(r=>r&&r.canConsult!==false&&typeof r.period==='string');
 const periods=[...new Set(list.map(r=>r.period))].sort().reverse().slice(0,2);
 return list.filter(r=>periods.includes(r.period)).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,limit);
}

/**
 * @param inspected [{run:{id,period,liquidationType,createdAt}, employees:[{contractId,state,allowedCommands}]}]
 * @param roster [{contractId,agreement}]
 * Devuelve un grupo por mes, tipo y convenio con lo calculado sin confirmar: cuántas personas puede confirmar esta
 * cuenta (`confirmable`) y cuántas calculó ella misma (`mine`: las confirma otra persona).
 */
export function runConfirmGroups(inspected,roster=[]){
 const agreementOf=new Map((Array.isArray(roster)?roster:[]).map(r=>[r?.contractId,typeof r?.agreement==='string'?r.agreement:'']));
 const groups=new Map(),seen=new Set();
 for(const {run,employees} of Array.isArray(inspected)?inspected:[]){
  for(const e of Array.isArray(employees)?employees:[]){
   // La misma persona puede estar en varias corridas del mes: vale la más nueva (llegan ordenadas así).
   const once=run.period+'|'+run.liquidationType+'|'+e?.contractId;if(!e||seen.has(once))continue;seen.add(once);
   if(e.state!=='calculated')continue;
   const allowed=Array.isArray(e.allowedCommands)?e.allowedCommands:[];
   const agreement=agreementOf.get(e.contractId)||'Sin convenio en el padrón';
   const key=run.period+'|'+run.liquidationType+'|'+agreement;
   const g=groups.get(key)??{period:run.period,liquidationType:run.liquidationType,agreement,people:0,confirmable:0,mine:0,runs:new Map(),calculatedAt:null};
   g.people++;if(allowed.includes('confirm'))g.confirmable++;else if(allowed.includes('cancel'))g.mine++;
   const ids=g.runs.get(run.id)??[];ids.push(e.contractId);g.runs.set(run.id,ids);
   if(!g.calculatedAt||Date.parse(run.createdAt)>Date.parse(g.calculatedAt))g.calculatedAt=run.createdAt;
   groups.set(key,g);
  }
 }
 return [...groups.values()].sort((a,b)=>b.period.localeCompare(a.period)||b.confirmable-a.confirmable||a.agreement.localeCompare(b.agreement,'es'));
}

/** Neto del grupo con los totales guardados de sus corridas; null si falta alguna. */
export function groupNet(group,totalsByRun){
 const rows=[];
 for(const [runId,ids] of group.runs){const totals=totalsByRun.get(runId);if(!Array.isArray(totals))return null;const by=new Map(totals.map(t=>[t?.contractId,t]));for(const id of ids){const t=by.get(id);if(!t)return null;rows.push(t);}}
 return batchCalcTotals(rows).net;
}

export function runConfirmTitle(group,net=null){
 return 'Confirmar '+group.agreement+' · '+periodLabelEs(group.period).replace(' de ',' ')+(net!==null&&net!==undefined?' · neto '+batchCalcMoney(net):'');
}
export function runConfirmMeta(group){
 const type=BATCH_CALC_TYPES.find(t=>t.value===group.liquidationType)?.label??group.liquidationType;
 return type+' · '+group.people+(group.people===1?' persona calculada':' personas calculadas')+' sin confirmar';
}
/** Enlace directo a Liquidaciones › Calcular › Confirmar con mes, tipo y convenio ya elegidos (busca solo). */
export function runConfirmHref(group){
 return '/nomina?'+new URLSearchParams({periodo:group.period,tipo:group.liquidationType,convenio:group.agreement,tarea:'confirmar'})+'#calculo';
}

/**
 * Antes de confirmar: ¿hay un cálculo más nuevo de alguien del grupo? `runs`: lista actual del servidor;
 * `statesOf(id)`: personas de una corrida. Devuelve {count, at} (at: fecha del más nuevo) o null si no hay.
 * Una corrida más nueva con la misma persona (calculada, confirmada, anulada o cancelada) deja vieja a la del grupo:
 * confirmar la vieja después bloquea la nueva.
 */
export async function newerRunFor(group,runs,statesOf){
 const inGroup=new Map();
 for(const meta of group.runMeta??[])for(const id of group.runs.get(meta.id)??[])inGroup.set(id,Date.parse(meta.createdAt));
 if(!inGroup.size)return null;
 const oldest=Math.min(...inGroup.values()),own=new Set(group.runs.keys());
 const candidates=(Array.isArray(runs)?runs:[]).filter(r=>r&&!own.has(r.id)&&r.canConsult!==false&&r.period===group.period&&r.liquidationType===group.liquidationType&&Date.parse(r.createdAt)>oldest);
 let count=0,at=null;const hit=new Set();
 for(const r of candidates){
  const when=Date.parse(r.createdAt);let employees=[];
  try{employees=(await statesOf(r.id))??[];}catch{continue;}
  for(const e of employees){const mine=inGroup.get(e?.contractId);if(mine===undefined||when<=mine||hit.has(e.contractId))continue;hit.add(e.contractId);count++;if(!at||when>Date.parse(at))at=r.createdAt;}
 }
 return count?{count,at}:null;
}

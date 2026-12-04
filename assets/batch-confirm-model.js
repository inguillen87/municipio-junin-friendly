// «Confirmar» de Liquidar un convenio: el resumen de lo que se va a confirmar, igual al de «Calcular» (personas, bruto,
// descuentos, neto), con la fecha del cálculo, quién lo calculó (vos u otra persona) y el detalle por persona.
// Puro: recibe lo ya leído (estados por persona, totales guardados de cada corrida y el padrón) y no consulta nada.
import {batchCalcMoney,batchCalcSum,batchCalcTotals} from './payroll-batch-calc-model.js';

const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
/** «noviembre de 2026» (es-AR, sin depender del idioma del navegador). */
export function periodLabelEs(period){const m=/^(\d{4})-(\d{2})$/.exec(String(period??''));if(!m||+m[2]<1||+m[2]>12)return String(period??'');return MONTHS[+m[2]-1]+' de '+m[1];}
/** «12/11/2026 14:05» en hora local. */
export function dateTimeEs(iso){const t=Date.parse(iso??'');if(!Number.isFinite(t))return '';const d=new Date(t),p=n=>String(n).padStart(2,'0');return p(d.getDate())+'/'+p(d.getMonth()+1)+'/'+d.getFullYear()+' '+p(d.getHours())+':'+p(d.getMinutes());}

/**
 * @param targets [{run:{id,createdAt}, command:'confirm'|'cancel'|'annul', contractIds:[]}]
 * @param totalsByRun Map runId → employeeTotals [{contractId,gross,deduction,net}] (sin la corrida si no se pudo leer)
 * @param roster [{contractId,legajo,name}]
 */
export function confirmSummary(targets,totalsByRun,roster=[]){
 const people=new Map((Array.isArray(roster)?roster:[]).map(r=>[r?.contractId,r]));
 const pick=command=>{
  const list=(Array.isArray(targets)?targets:[]).filter(t=>t&&t.command===command);
  const rows=[],runs=[];let missing=0;
  for(const t of list){
   const totals=totalsByRun instanceof Map?totalsByRun.get(t.run?.id):null;
   runs.push({id:t.run?.id,createdAt:t.run?.createdAt??null});
   if(!Array.isArray(totals)){missing+=t.contractIds.length;continue;}
   const byContract=new Map(totals.map(x=>[x?.contractId,x]));
   for(const id of t.contractIds){const x=byContract.get(id);if(!x){missing++;continue;}const p=people.get(id);rows.push({contractId:id,legajo:p?.legajo!=null?String(p.legajo):'',name:typeof p?.name==='string'?p.name:'',gross:x.gross,deduction:x.deduction,net:x.net});}
  }
  rows.sort((a,b)=>(Number(a.legajo)||0)-(Number(b.legajo)||0)||a.legajo.localeCompare(b.legajo));
  const total=rows.length?batchCalcSum([batchCalcTotals(rows)]):{people:0,gross:'0.00',deduction:'0.00',net:'0.00'};
  const times=runs.map(r=>Date.parse(r.createdAt??'')).filter(Number.isFinite);
  return {count:list.reduce((n,t)=>n+t.contractIds.length,0),rows,total,missing,runs:runs.length,from:times.length?new Date(Math.min(...times)).toISOString():null,to:times.length?new Date(Math.max(...times)).toISOString():null};
 };
 return {others:pick('confirm'),mine:pick('cancel')};
}

/** «Confirmar 12 personas · neto $ 1.234,56» (sin neto si no se pudo leer completo). */
export function confirmButtonLabel(count,summary=null){
 const who='Confirmar '+count+(count===1?' persona':' personas');
 return summary&&summary.missing===0&&summary.rows.length===count&&count>0?who+' · neto '+batchCalcMoney(summary.total.net):who;
}

/** Cuándo se calculó: una fecha o un rango si son varias tandas. */
export function calculatedWhen(summary){
 if(!summary?.from)return '';
 const a=dateTimeEs(summary.from),b=dateTimeEs(summary.to);
 return a===b?'Calculado el '+a:'Calculado entre el '+a+' y el '+b;
}

// Tarjetas «Confirmar CONVENIO · mes · neto $X» para la bandeja de aprobaciones y el Inicio de quien aprueba. Lee la
// lista de corridas, los estados por persona (pocos KB por corrida) y el padrón; el neto sale después, de a una corrida,
// de lo guardado en cada cálculo. «Ir a confirmar» abre Liquidaciones › Calcular › Confirmar ya filtrado y buscando.
import {patientRead} from './approvals-inbox-model.js';
import {RUN_CONFIRM_CAPS,groupNet,runConfirmGroups,runConfirmHref,runConfirmMeta,runConfirmTitle,runsToInspect} from './run-confirm-model.js';
import {dateTimeEs} from './batch-confirm-model.js';

const LIQ='/api/internal-own-payroll-liquidation',RUN='/api/internal-own-payroll-run',ROSTER='/api/internal-data?resource=nativeroster&schema=2&status=all';
import {OWN_RUN_FULL_JSON as FULL} from './own-payroll-response.js';
const rosterRows=data=>(Array.isArray(data?.rows)?data.rows:Object.values(data??{}).find(Array.isArray)??[]);

async function json(url,{accept='application/json',signal}={}){
 const r=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:accept},signal});
 const v=await r.json().catch(()=>null);
 if(!r.ok||v?.ok!==true)throw Object.assign(Error(v?.error||'No disponible'),{status:r.status,code:v?.code});
 return v.data;
}

/** Monta las tarjetas en `host`. `caps`: capacidades de la cuenta (Set). Sin capacidades o sin pendientes, no muestra nada. */
export function mountRunConfirmCards(host,{caps,title='Liquidaciones calculadas para confirmar',fetchJson=json,fullAccept=FULL}={}){
 if(!host)return null;
 host.className='mc-run-confirm';host.hidden=true;
 if(!(caps instanceof Set)||!RUN_CONFIRM_CAPS.every(c=>caps.has(c)))return {load:async()=>[]};
 host.innerHTML='<h3 class="mc-run-confirm-title"></h3><p class="mc-run-confirm-status" role="status" aria-live="polite"></p><div class="mc-run-confirm-list"></div>';
 host.querySelector('h3').textContent=title;
 const status=host.querySelector('.mc-run-confirm-status'),list=host.querySelector('.mc-run-confirm-list');
 let run=0;
 async function load(){
  const mine=++run;
  try{
   const boot=await patientRead(()=>fetchJson(LIQ+'?resource=bootstrap'));if(mine!==run)return [];
   let runs=runsToInspect(boot?.runs);
   // Un cálculo viejo de gente que ya está cerrada no es un pendiente: el estado del mes (332) no lo cuenta. Si ese
   // estado no se puede leer, se sigue como antes.
   const pending=new Map();
   for(const c of new Set(runs.map(r=>r.period+'|'+r.liquidationType))){const [period,liquidationType]=c.split('|');try{const m=await patientRead(()=>fetchJson(LIQ+'?'+new URLSearchParams({resource:'month',period,liquidationType})));pending.set(c,Number(m?.calculatedPending)>0);}catch{/* sin dato: no se filtra */}}
   if(mine!==run)return [];
   runs=runs.filter(r=>pending.get(r.period+'|'+r.liquidationType)!==false);
   if(!runs.length){host.hidden=true;return [];}
   // La búsqueda va por detrás: la sección aparece recién cuando hay algo para mostrar (antes mostraba un minuto de «Buscando…» y muchas veces desaparecía).
   list.replaceChildren();
   const inspected=[];
   for(const [i,r] of runs.entries()){
    status.textContent='Buscando liquidaciones calculadas sin confirmar: corrida '+(i+1)+' de '+runs.length+'…';
    try{const s=await patientRead(()=>fetchJson(LIQ+'?'+new URLSearchParams({resource:'states',id:r.id})));inspected.push({run:r,employees:s?.employees??[]});}catch{/* esa corrida no suma */}
    if(mine!==run)return [];
   }
   const roster=rosterRows(await patientRead(()=>fetchJson(ROSTER)).catch(()=>null));if(mine!==run)return [];
   const groups=runConfirmGroups(inspected,roster);
   if(!groups.length){host.hidden=true;status.textContent='';return [];}
   const cards=groups.map(g=>{
    const a=document.createElement('article');a.className='mc-run-confirm-card';a.dataset.state=g.confirmable?'ready':'mine';
    const h=document.createElement('h4');h.textContent=runConfirmTitle(g);
    const meta=document.createElement('p');meta.textContent=runConfirmMeta(g)+(g.calculatedAt?' · calculado el '+dateTimeEs(g.calculatedAt):'');
    a.append(h,meta);
    if(g.confirmable){const go=document.createElement('a');go.className='button primary';go.href=runConfirmHref(g);go.textContent='Ir a confirmar';a.append(go);}
    if(g.mine){const p=document.createElement('p');p.className='mc-run-confirm-note';p.textContent=(g.confirmable?g.mine+(g.mine===1?' persona la calculaste vos':' personas las calculaste vos')+': esas las':'Lo calculaste vos: lo')+' confirma otra persona con permiso para aprobar.';a.append(p);}
    return {g,a,h};
   });
   list.replaceChildren(...cards.map(c=>c.a));host.hidden=false;
   const ready=groups.filter(g=>g.confirmable).length;
   status.textContent=ready?(ready===1?'1 convenio espera tu confirmación.':ready+' convenios esperan tu confirmación.'):'Lo calculado lo confirma otra persona.';
   // El neto: de a una corrida, de lo guardado en cada cálculo (lectura del mismo intento).
   let keys=new Map();try{keys=new Map(((await patientRead(()=>fetchJson(RUN+'?resource=bootstrap&contractVersion=2')))?.runs??[]).map(r=>[r.id,r.key]));}catch{/* sin neto */}
   const totals=new Map();
   for(const c of cards){
    for(const runId of c.g.runs.keys()){
     if(totals.has(runId)||!keys.get(runId))continue;if(mine!==run)return groups;
     try{const v=await fetchJson(RUN+'?'+new URLSearchParams({resource:'attempt',key:keys.get(runId)}),{accept:fullAccept});const result=(v?.saved??v)?.result;if(Array.isArray(result?.employeeTotals))totals.set(runId,result.employeeTotals);}catch{/* sin neto para esa corrida */}
    }
    const net=groupNet(c.g,totals);if(net!==null)c.h.textContent=runConfirmTitle(c.g,net);
   }
   return groups;
  }catch(e){if(mine!==run)return [];host.hidden=true;return [];}
 }
 return {load};
}

// «Para aprobar (N)»: un único lugar fijo arriba en la barra lateral, en todas las pantallas. Al abrirlo, TODO lo pendiente
// con nombres llanos (declaraciones familiares, convenios calculados para confirmar, reglas, novedades, encuadre, bajas…),
// cada renglón con «Ver y aprobar» que muestra lo mínimo y aprueba o rechaza ahí mismo, y «Aprobar todo lo que revisé».
// Debajo, «Esperando a otra persona (N)»: lo que preparaste vos (o que decide alguien con otro permiso), para saber que la
// pelota la tiene otro. Reutiliza los mismos circuitos de «Aprobar todo lo del mes» (approvals-quick.js) y las tarjetas de
// convenios calculados (run-confirm-*). El servidor vuelve a validar cada decisión y la separación de funciones.
import {approveOne,loadQuickApprovals,quickApprovalsVisible} from './approvals-quick.js';
import {approverSummary} from './novelty-approver-model.js';
import {ackDone,showActionAck,plainFailure} from './action-ack.js';
import {RUN_CONFIRM_CAPS,groupNet,newerRunFor,runConfirmGroups,runConfirmMeta,runConfirmTitle,runsToInspect} from './run-confirm-model.js';
import {ownLiquidationCommand,ownLiquidationStates} from './own-payroll-liquidation-model.js';
import {ownRunWorkspaceAccess} from './own-payroll-run-workspace-model.js';
import {OWN_RUN_FULL_JSON} from './own-payroll-response.js';
import {batchCalcMoney} from './payroll-batch-calc-model.js';

const LIQ='/api/internal-own-payroll-liquidation',RUN='/api/internal-own-payroll-run',ROSTER='/api/internal-data?resource=nativeroster&schema=2&status=all';
const KIND={novelty:'Novedades',bankAccounts:'Cuentas bancarias',fixed:'Novedades fijas',participation:'Períodos parciales',family:'Declaración familiar',conditions:'Condiciones salariales',seniority:'Antigüedad',seniorityYears:'Antigüedad',workingTime:'Jornada',agreementTime:'Jornada por convenio',salary:'Maestro salarial',program:'Programa de reglas',lifecycle:'Bajas y reingresos',grhSync:'Bajas y altas desde GRH',classification:'Encuadre',run:'Confirmar liquidación'};
// «Confirmar CONVENIO · noviembre 2026 · 22 personas · neto $X»
const runTitle=(g,net)=>{const base=runConfirmTitle(g),n=g.confirmable||g.mine||g.people;return base+' · '+n+(n===1?' persona':' personas')+(net!=null?' · neto '+batchCalcMoney(net):'');};
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const periodNow=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');};
const shift=(p,k)=>{const [y,m]=p.split('-').map(Number);const d=new Date(Date.UTC(y,m-1+k,1));return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0');};
async function json(url,{accept='application/json'}={}){const r=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:accept}});const v=await r.json().catch(()=>null);if(!r.ok||v?.ok!==true)throw Object.assign(Error(v?.error||'No disponible'),{status:r.status});return v.data;}
const rosterRows=d=>(Array.isArray(d?.rows)?d.rows:Object.values(d??{}).find(Array.isArray)??[]);

/** Convenios calculados (lecturas livianas) con lo necesario para confirmarlos desde acá. */
export async function loadRunGroups(read=json){
 const boot=await read(LIQ+'?resource=bootstrap');let runs=runsToInspect(boot?.runs);
 // Antes de leer corrida por corrida (segundos cada una), el estado del mes dice en un instante si queda algo calculado
 // sin confirmar en ese mes y tipo; los meses sin pendientes no se leen. Si esa lectura falla, se leen igual.
 const combos=[...new Set(runs.map(r=>r.period+'|'+r.liquidationType))],pending=new Map();
 await Promise.all(combos.map(async c=>{const [period,liquidationType]=c.split('|');try{const m=await read(LIQ+'?'+new URLSearchParams({resource:'month',period,liquidationType}));pending.set(c,Number(m?.calculatedPending)>0);}catch{pending.set(c,true);}}));
 runs=runs.filter(r=>pending.get(r.period+'|'+r.liquidationType)!==false);
 const slots=new Array(runs.length).fill(null);
 // De a tres a la vez (antes una por una): la lista aparece mucho antes. El padrón se pide al mismo tiempo.
 const rosterRead=runs.length?read(ROSTER).catch(()=>null):null;
 let next=0;const worker=async()=>{for(;;){const i=next++;if(i>=runs.length)return;try{const s=await read(LIQ+'?'+new URLSearchParams({resource:'states',id:runs[i].id}));slots[i]={run:runs[i],employees:s?.employees??[]};}catch{/* sin esa corrida */}}};
 await Promise.all([worker(),worker(),worker()]);
 const inspected=slots.filter(Boolean);
 if(!inspected.length)return [];
 const roster=rosterRows(await rosterRead);
 const groups=runConfirmGroups(inspected,roster),byId=new Map(runs.map(r=>[r.id,r]));
 for(const g of groups)g.runMeta=[...g.runs.keys()].map(id=>byId.get(id)).filter(Boolean);
 return groups;
}

/** Confirma, corrida por corrida, a las personas del grupo que esta cuenta puede confirmar. Devuelve cuántas. */
export async function confirmGroup(g,{reason}){
 let people=0;
 // Si mientras tanto alguien volvió a calcular a estas personas, se frena: confirmar lo viejo bloquearía lo nuevo.
 const boot=await json(LIQ+'?resource=bootstrap');
 const newer=await newerRunFor(g,boot?.runs,async id=>(await json(LIQ+'?'+new URLSearchParams({resource:'states',id})))?.employees);
 if(newer)throw Object.assign(Error('No se confirmó: hay un cálculo más nuevo de '+newer.count+(newer.count===1?' persona':' personas')+' de este convenio ('+new Date(newer.at).toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short'})+'). Cerrá y volvé a abrir «Para aprobar»: aparece el cálculo nuevo para confirmar.'),{code:'NEWER_RUN'});
 for(const run of g.runMeta){
  const ids=g.runs.get(run.id)??[];
  const states=ownLiquidationStates(await json(LIQ+'?'+new URLSearchParams({resource:'states',id:run.id})));
  const can=new Set(states.employees.filter(e=>e.allowedCommands.includes('confirm')).map(e=>e.contractId));
  const values=ids.filter(id=>can.has(id)).sort();if(!values.length)continue;
  const payload=ownLiquidationCommand({runId:run.id,resultSha256:run.resultSha256,scopeVersion:states.scopeVersion,stateVersion:states.stateVersion,command:'confirm',selection:{kind:'contracts',values},reason,reviewConfirmed:true});
  const r=await fetch(LIQ,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json',Accept:'application/json','Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({operation:'command',payload})});
  const v=await r.json().catch(()=>null);
  if(!r.ok||v?.ok!==true)throw Object.assign(Error(r.status===403?'Tu cuenta no permite confirmar liquidaciones.':v?.error||'No se confirmó.'),{status:r.status});
  people+=values.length;
 }
 return people;
}

// Espera a que la pantalla termine de cargar lo suyo: después de «load», 1,5 s sin pedidos a /api/ (máximo 12 s).
function settled(win=globalThis.window){return new Promise(resolve=>{const start=()=>{let t=setTimeout(resolve,1500);const cap=setTimeout(resolve,12000);win.document.addEventListener('mc:api-activity',e=>{clearTimeout(t);if(!(e.detail?.pending>0))t=setTimeout(()=>{clearTimeout(cap);resolve();},1500);});};if(win.document.readyState==='complete')start();else win.addEventListener('load',start,{once:true});});}

export function mountApprovalsDock({doc=document}={}){
 const sidebar=doc.querySelector('aside.sidebar');if(!sidebar||sidebar.querySelector('[data-approve-dock]'))return null;
 const dock=el('div','mc-approve-dock');dock.dataset.approveDock='';dock.hidden=true;
 const open=el('button','mc-approve-open');open.type='button';open.setAttribute('aria-haspopup','dialog');
 const count=el('span','mc-approve-count','…'),label=el('span','mc-approve-label','Para aprobar');open.append(count,label);
 const waiting=el('button','mc-approve-waiting');waiting.type='button';waiting.setAttribute('aria-haspopup','dialog');waiting.textContent='Esperando a otra persona';
 dock.append(open,waiting);
 const brand=sidebar.querySelector('.brand');if(brand)brand.after(dock);else sidebar.prepend(dock);
 const dialog=el('dialog','mc-approve-drawer');dialog.setAttribute('aria-labelledby','mcApproveDrawerTitle');
 dialog.innerHTML='<header><h2 id="mcApproveDrawerTitle">Para aprobar</h2><button type="button" class="mc-approve-close" aria-label="Cerrar">×</button></header>'
  +'<p class="mc-approve-status" role="status" aria-live="polite"></p><section data-mine><h3>Te espera a vos</h3><ul class="mc-approve-list"></ul>'
  +'<div class="mc-approve-foot"><label class="mc-approve-all"><input type="checkbox" data-approve-all> Marcar todo</label><button type="button" class="button primary" data-approve-reviewed disabled>Aprobar todo lo que revisé</button></div></section>'
  
  +'<section data-others><h3>Esperando a otra persona</h3><p class="mc-approve-hint">Lo preparaste vos o lo decide alguien con permiso de aprobar. La pelota la tiene otro: no hace falta que hagas nada.</p><ul class="mc-approve-list"></ul></section>';
 doc.body.append(dialog);
 const $=s=>dialog.querySelector(s),status=$('.mc-approve-status'),mineList=$('[data-mine] .mc-approve-list'),othersList=$('[data-others] .mc-approve-list'),bulk=$('[data-approve-reviewed]'),all=$('[data-approve-all]');let confirmAll=false;
 let caps=null,items=[],groups=[],busy=false,loading=false,loadedAt=0,bellMine=null,runExtra=0;
 const CACHE='mc-approve-dock:counts';
 const paintCounts=()=>{
  const mine=loadedAt?items.filter(x=>x.canApprove&&x.state!=='ok').length+groups.filter(g=>g.confirmable&&g.state!=='ok').length:bellMine===null?null:bellMine+runExtra;
  const others=items.filter(x=>!x.canApprove&&x.state!=='ok').length+groups.filter(g=>g.mine&&!g.confirmable).length;
  if(loadedAt&&mine!==null)try{sessionStorage.setItem(CACHE,JSON.stringify({mine,at:Date.now()}));}catch{/* sin memoria */}
  count.textContent=mine===null?'…':String(mine);
  // Aviso en Inicio: el mismo número, con un botón que abre la lista.
  const head=doc.querySelector('#view-inicio .page-heading');
  if(head&&!dock.hidden){let note=doc.getElementById('inicioParaAprobar');if(!note&&mine>0){note=el('section','mc-approve-callout');note.id='inicioParaAprobar';const t=el('div','mc-approve-callout-text');t.append(el('h2'),el('p',null,'Las preparó otra persona y esperan tu decisión. Las ves y las aprobás desde la lista, sin cambiar de pantalla.'));const b=el('button','button primary','Ver y aprobar');b.type='button';b.addEventListener('click',()=>show(false));note.append(t,b);head.after(note);}
   if(note){note.hidden=!(mine>0);if(mine>0)note.querySelector('h2').textContent=mine===1?'Tenés 1 cosa para aprobar':'Tenés '+mine+' cosas para aprobar';}}open.dataset.zero=String(mine===0);
  open.setAttribute('aria-label','Para aprobar: '+(mine===null?'consultando':mine===1?'1 pendiente':mine+' pendientes'));
  waiting.textContent='Esperando a otra persona'+(loadedAt?' ('+others+')':'');waiting.hidden=loadedAt>0&&others===0;
 };
 doc.addEventListener('mc:pending-counts',e=>{const total=approverSummary(e.detail?.circuits).total;if(loadedAt){if(loadedAt===1)bellMine=total;return;}bellMine=total;paintCounts();});
 function row(x,{run=false}={}){
  const li=el('li','mc-approve-row'),head=el('div','mc-approve-head');
  head.append(el('span','mc-approve-kind',KIND[run?'run':x.kind]??'Pendiente'),el('span','mc-approve-what',run?runTitle(x,x.net):x.label));
  li.append(head);
  if(!(run?x.confirmable:x.canApprove)){li.append(el('p','mc-approve-who',run?'Lo calculaste vos: lo confirma otra persona con permiso para aprobar.':'Lo decide otra persona (lo preparaste vos o hace falta otro permiso).'));return li;}
  const box=el('details','mc-approve-detail'),sum=el('summary','button secondary','Ver y aprobar');box.append(sum);
  const facts=el('dl');const fact=(k,v)=>{if(!v)return;const d=el('div');d.append(el('dt',null,k),el('dd',null,v));facts.append(d);};
  if(run){fact('Qué',runConfirmMeta(x));fact('Neto',x.net!=null?batchCalcMoney(x.net):'se calcula al abrir');}
  else{fact('Qué',x.label);fact('Mes',x.period?x.period.split('-').reverse().join('/'):'');fact('Preparó',x.author??'');}
  const check=el('label','mc-approve-check');const cb=el('input');cb.type='checkbox';cb.dataset.approveMark='';cb.addEventListener('change',()=>{x.reviewed=cb.checked;confirmAll=false;paintBulk();});check.append(cb,' Lo revisé');x.cb=cb;
  const go=el('button','button primary',run?'Confirmar '+x.confirmable+(x.confirmable===1?' persona':' personas'):'Aprobar');go.type='button';
  const note=el('p','mc-approve-note');note.setAttribute('role','status');
  go.addEventListener('click',()=>decide([x],note));
  // Rechazar: sólo datos y parámetros (una liquidación calculada se corrige con «Anular», no acá). Pide un segundo toque.
  const no=el('button','button quiet danger','Rechazar');no.type='button';no.dataset.approveReject='';let sure=false;
  no.addEventListener('click',()=>{if(busy)return;if(!sure){sure=true;no.textContent='¿Rechazar? Tocá de nuevo para confirmar';return;}sure=false;no.textContent='Rechazar';reject(x,note);});
  box.append(facts,go,...(run?[]:[no]),note);if(!run)head.prepend(check);else box.prepend(el('p','mc-approve-who','Una liquidación se confirma de a una, con este botón: no entra en «Marcar todo».'));li.append(box);
  if(run)box.addEventListener('toggle',async()=>{if(!box.open||x.net!==undefined)return;x.net=null;try{const keys=new Map(((await json(RUN+'?resource=bootstrap&contractVersion=2'))?.runs??[]).map(r=>[r.id,r.key])),totals=new Map();for(const id of x.runs.keys()){const k=keys.get(id);if(!k)continue;const v=await json(RUN+'?'+new URLSearchParams({resource:'attempt',key:k}),{accept:OWN_RUN_FULL_JSON});const res=(v?.saved??v)?.result;if(Array.isArray(res?.employeeTotals))totals.set(id,res.employeeTotals);}x.net=groupNet(x,totals);}catch{x.net=null;}
   if(x.net!=null){head.querySelector('.mc-approve-what').textContent=runTitle(x,x.net);facts.querySelector('div:last-child dd').textContent=batchCalcMoney(x.net);go.textContent='Confirmar '+x.confirmable+(x.confirmable===1?' persona':' personas')+' · neto '+batchCalcMoney(x.net);}});
  x.li=li;return li;
 }
 // Confirmar una liquidación (plata que se paga) nunca entra en «Marcar todo» ni en el botón general: se confirma sola,
 // con su propio botón que muestra el neto. «Marcar todo» es sólo para datos y parámetros.
 const open_=()=>items.filter(x=>x.canApprove&&x.state!=='ok');
 const paintBulk=()=>{const left=open_(),n=left.filter(x=>x.reviewed).length;bulk.parentElement.hidden=!busy&&!left.length;bulk.disabled=busy||!left.length;all.disabled=busy||!left.length;all.checked=left.length>0&&n===left.length;bulk.textContent=confirmAll?'¿Revisaste las '+left.length+'? Tocá de nuevo para aprobarlas':n===1?'Aprobar el marcado':n?'Aprobar los '+n+' marcados':left.length>1?'Aprobar las '+left.length:'Aprobar';};
 all.addEventListener('change',()=>{for(const x of open_()){x.reviewed=all.checked;if(x.cb)x.cb.checked=all.checked;}confirmAll=false;paintBulk();});
 async function decide(list,note=status){
  if(busy)return;busy=true;paintBulk();let ok=0;const failed=[];
  for(const [i,x] of list.entries()){
   note.textContent=(list.length>1?'Aprobando '+(i+1)+' de '+list.length:'Aprobando')+'…';
   try{if(x.runs)await confirmGroup(x,{reason:'Confirmación de la liquidación de '+x.agreement+' ('+x.period+') revisada desde «Para aprobar».'});else await approveOne(x);x.state='ok';ok++;x.li?.classList.add('is-ok');if(x.cb){x.cb.checked=true;x.cb.disabled=true;}const s=x.li?.querySelector('summary');if(s)s.textContent='Aprobado';x.li?.querySelector('details')?.removeAttribute('open');}
   catch(e){x.li?.classList.add('is-error');const why=/INDEPENDENT_REQUIRED/.test(e.code||'')?'lo preparaste vos: lo aprueba otra persona.':e.message||'No se aprobó.';note.textContent=(x.runs?runConfirmTitle(x):x.label)+': '+why;failed.push({name:x.runs?runConfirmTitle(x):x.label,why,e});}
  }
  busy=false;if(ok){note.textContent=ok===1?'Listo: aprobado.':'Listo: '+ok+' aprobados.';doc.dispatchEvent(new CustomEvent('mc:pending-refresh'));}
  // Acuse grande: qué quedó aprobado y, si algo falló, qué fue y qué hacer (queda hasta tocar «Entendido»).
  if(failed.length){const f=plainFailure(failed[0].e);showActionAck({doc,tone:'error',title:failed.length===1&&!ok?'No se pudo aprobar: '+failed[0].name+'.':'No se pudo aprobar '+(failed.length===1?'1 pendiente':failed.length+' pendientes')+(ok?' (se aprobaron '+ok+').':'.'),detail:failed.map(x=>x.name+': '+(/\s/.test(x.why)?x.why:f.what)).join(' · '),todo:/lo preparaste vos/.test(failed[0].why)?'Pedile a otra persona con permiso de aprobar que lo apruebe.':f.todo});}
  else if(ok)ackDone(ok===1?'Listo: se aprobó '+(list[0].runs?runConfirmTitle(list[0]):list[0].label)+'.':'Listo: se aprobaron '+ok+' pendientes.','Ya no esperan tu decisión.',{doc});
  paintCounts();paintBulk();
 }
 async function reject(x,note){
  if(busy)return;busy=true;paintBulk();note.textContent='Rechazando…';
  try{x.decision='reject';await approveOne(x);x.state='ok';x.reviewed=false;x.li?.classList.add('is-ok');if(x.cb){x.cb.checked=false;x.cb.disabled=true;}const s=x.li?.querySelector('summary');if(s)s.textContent='Rechazado';x.li?.querySelector('details')?.removeAttribute('open');
   note.textContent='Listo: rechazado.';doc.dispatchEvent(new CustomEvent('mc:pending-refresh'));ackDone('Listo: se rechazó '+x.label+'.','Vuelve a quien lo preparó para que lo corrija.',{doc});}
  catch(e){x.decision=undefined;x.li?.classList.add('is-error');const why=/INDEPENDENT_REQUIRED/.test(e.code||'')?'lo preparaste vos: lo decide otra persona.':e.message||'No se rechazó.';note.textContent=x.label+': '+why;const f=plainFailure(e);showActionAck({doc,tone:'error',title:'No se pudo rechazar: '+x.label+'.',detail:/\s/.test(why)?why:f.what,todo:f.todo});}
  busy=false;paintCounts();paintBulk();
 }
 bulk.addEventListener('click',()=>{const left=open_(),marked=left.filter(x=>x.reviewed);if(marked.length){confirmAll=false;return decide(marked);}if(!confirmAll){confirmAll=true;paintBulk();return;}confirmAll=false;decide(left);});
 // Lo pendiente se muestra apenas llega: primero datos y parámetros (rápido), después las liquidaciones para confirmar.
 // Mientras sigue buscando ya se puede aprobar o rechazar lo que está a la vista.
 async function load(){
  if(busy||loading)return;loading=true;status.textContent='Buscando lo pendiente…';mineList.replaceChildren();othersList.replaceChildren();items=[];groups=[];
  const shown=new Set(),place=(list,x,run)=>{if(shown.has(x))return;shown.add(x);list.querySelector('.mc-approve-empty')?.remove();list.append(row(x,{run}));};
  const paint=()=>{for(const x of items)place(x.canApprove?mineList:othersList,x,false);for(const g of groups){if(g.confirmable)place(mineList,g,true);else if(g.mine)place(othersList,g,true);}paintBulk();};
  try{
   const p=periodNow(),hint='Ya podés aprobar o rechazar lo que aparece. Sigo buscando el resto…';
   const quick=quickApprovalsVisible(caps)?loadQuickApprovals([shift(p,-1),p,shift(p,1)],{onPartial:part=>{items=part;paint();if(part.length)status.textContent=hint;}}).then(r=>{for(const x of shown)if(!x.runs&&!r.items.includes(x)){x.li?.remove();shown.delete(x);}items=r.items;paint();}).catch(()=>{}):Promise.resolve();
   const runs=RUN_CONFIRM_CAPS.every(c=>caps.has(c))?loadRunGroups().then(g=>{groups=g;paint();}).catch(()=>{groups=[];}):Promise.resolve();
   await quick;let runsDone=false;runs.then(()=>{runsDone=true;});await Promise.resolve();if(!runsDone)status.textContent=(shown.size?'Ya podés aprobar o rechazar lo que aparece. ':'')+'Buscando liquidaciones calculadas para confirmar…';
   await runs;loadedAt=Date.now();
   if(!mineList.children.length)mineList.append(el('li','mc-approve-empty','Nada te espera. Estás al día.'));
   if(!othersList.children.length)othersList.append(el('li','mc-approve-empty','No hay nada tuyo esperando a otra persona.'));
   const mine=mineList.querySelectorAll('.mc-approve-row').length;
   status.textContent=mine?(mine===1?'1 cosa te espera.':mine+' cosas te esperan.')+' Tocá «Ver y aprobar» en cada una para aprobarla o rechazarla, o marcá «Lo revisé» y aprobá todo junto.':'';
  }catch(e){status.textContent=e.message||'No se pudo consultar.';}
  finally{loading=false;paintCounts();paintBulk();}
 }
 const show=focusOthers=>{if(!dialog.open)dialog.showModal();if(!loadedAt||Date.now()-loadedAt>120000)load();(focusOthers?$('[data-others] h3'):$('h2')).scrollIntoView({block:'start'});};
 open.addEventListener('click',()=>show(false));waiting.addEventListener('click',()=>show(true));
 $('.mc-approve-close').addEventListener('click',()=>dialog.close());
 // Lista vencida por un cambio avisado mientras se revisaba: al cerrar, el número vuelve a ser el de la campanita.
 dialog.addEventListener('close',()=>{if(loadedAt===1&&!busy&&!loading){loadedAt=0;paintCounts();}});
 dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
 // Cerrado: el número vuelve a salir de la campanita. Abierto y con un cambio avisado por el pulso (otra persona preparó
 // o decidió algo): la lista se vuelve a leer sola, salvo mientras aprueba o si la persona está revisando un renglón
 // (algo marcado «Lo revisé» o un detalle abierto); en ese caso se relee al volver a abrirla.
 doc.addEventListener('mc:pending-refresh',e=>{if(!dialog.open){loadedAt=0;return;}if(e?.detail?.source!=='pulse')return;
  if(busy||loading||confirmAll||[...groups,...items].some(x=>x.reviewed&&x.state!=='ok')||dialog.querySelector('details.mc-approve-detail[open]')){loadedAt=1;return;}load();});
 // Sólo para cuentas que aprueban algo: sin circuitos ni confirmación de liquidaciones no aparece.
 (async()=>{
  // Los permisos salen del control de acceso que ya cargó la página (sin otra consulta); si no está, de la sesión.
  try{const gate=globalThis.MuniControlCapabilityGate;const access=gate?await gate.ready:null;
   if(access?.tenantCapabilities)caps=new Set(access.tenantCapabilities);
   else{const r=await fetch('/api/internal-auth',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!r.ok)return;caps=ownRunWorkspaceAccess(await r.json()).caps;}}catch{return;}
  if(!quickApprovalsVisible(caps)&&!RUN_CONFIRM_CAPS.every(c=>caps.has(c)))return;dock.hidden=false;
  // El número se recuerda unos minutos en esta pestaña; si no hay, se consulta cuando la pantalla terminó de cargar lo suyo.
  try{const c=JSON.parse(sessionStorage.getItem(CACHE)??'null');if(c&&Date.now()-c.at<180000&&Number.isInteger(c.mine)){bellMine=c.mine;}}catch{/* sin memoria */}
  paintCounts();
  // Donde está la campanita, su lectura da el número (sin repetir consultas); se suman los convenios para confirmar.
  // Donde no está, se consulta todo cuando la pantalla terminó de cargar lo suyo.
  const bell=!!doc.querySelector('script[src*="pending-bell-mount"]');
  // (Los convenios calculados para confirmar se buscan al abrir el panel: así ninguna pantalla recibe lecturas de
  // liquidaciones que no pidió; en Inicio y en Resumen están además sus tarjetas «Confirmar…».)
  // Sin campanita no se consulta nada solo: son lecturas grandes (maestro, programa, novedades…) que competían con la
  // pantalla por la base (…_BUSY) y la demoraban. Se consulta todo cuando la persona abre «Para aprobar».
  void bell;
 })();
 return {dock,dialog,load,show};
}

if(typeof document!=='undefined'&&!globalThis.__mcApprovalsDockManual){const go=()=>mountApprovalsDock();if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',go,{once:true});else go();}

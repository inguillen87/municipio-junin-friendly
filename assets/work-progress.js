// Barra de progreso compartida de MuniControl: que nunca parezca colgada.
//
// 1. createWorkProgress(): una barra con modo determinado (se conoce el avance: páginas, cierres, tandas, partes) o
//    indeterminado (franja que se desliza), texto de etapa, tiempo transcurrido («hace 38 s») y un aviso suave cuando
//    la operación pasa de 20 s. Accesible: role=progressbar con aria-valuenow/aria-valuetext y aviso aria-live polite.
// 2. Automático en toda página que lo cargue (sin tocar la lógica de cada pantalla):
//    · el botón que dispara un pedido a /api/ queda «trabajando» (aria-busy, franja fina, mismo ancho) sólo por los
//      pedidos que nacieron de su clic (nunca los de otro panel); descarta un segundo clic mientras su propio pedido
//      sigue en curso y se libera en el acto si la pantalla lo vuelve a habilitar (ver createButtonWork en el modelo);
//    · un texto de estado (role=status/aria-live) que termina en «…» mientras hay pedidos en curso recibe la barra
//      debajo; si dice «3 de 12» la barra muestra ese avance;
//    · los avisos de reportWork() (assets/work-progress-bus.js: páginas del maestro, lecturas de cierres) se muestran
//      en la barra del trabajo en curso.
//    La barra fina de la parte superior (mc-activity-bar.js) sigue siendo el indicador global de pedidos.
// Sólo presentación: nunca cambia datos, pedidos ni el texto de las pantallas. Un elemento con data-work-free
// (o dentro de uno) queda fuera del modo automático; uno con data-work-own-progress ya muestra su propio avance:
// sus botones quedan «trabajando» pero no se les agrega otra barra.
import {WORK_PROGRESS_EVENT} from './work-progress-bus.js';
import {createButtonWork,WORK_SHOW_AFTER_MS,WORK_SLOW_AFTER_MS,workCountIn,workDurationText,workElapsedText,workRemainingMs,workShare,workSlowNotice,workValueText,workingText} from './work-progress-model.js';
export {reportWork,withPageProgress} from './work-progress-bus.js';

export const API_ACTIVITY_EVENT='mc:api-activity';
const STATUS_SELECTOR='[role="status"],[aria-live="polite"],[aria-live="assertive"],output';
const BUTTON_SELECTOR='button,input[type="submit"],input[type="button"],[role="button"]';

/**
 * Barra de progreso de un trabajo. Devuelve un controlador; el elemento se ubica donde lo ponga quien llama.
 * @param {{stage?:string,done?:number|null,total?:number|null,startedAt?:number,showAfter?:number,slowAfter?:number,label?:string,now?:()=>number,doc?:Document,timer?:boolean}} options
 */
export function createWorkProgress({stage='',done=null,total=null,startedAt,showAfter=0,slowAfter=WORK_SLOW_AFTER_MS,label='Avance del trabajo en curso',now=()=>Date.now(),doc=globalThis.document,timer=true}={}){
 const start=Number.isFinite(startedAt)?startedAt:now();
 const make=(tag,cls)=>{const n=doc.createElement(tag);if(cls)n.className=cls;return n;};
 const element=make('div','mc-work'),track=make('div','mc-work-track'),fill=make('span','mc-work-fill'),line=make('p','mc-work-line'),stageNode=make('span','mc-work-stage'),time=make('span','mc-work-time'),slow=make('p','mc-work-slow');
 track.setAttribute('role','progressbar');track.setAttribute('aria-label',label);track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax','100');
 slow.setAttribute('role','status');slow.setAttribute('aria-live','polite');slow.hidden=true;
 track.append(fill);line.append(stageNode,time);element.append(track,line,slow);
 element.dataset.workFree='';element.hidden=showAfter>0;
 let current={stage,done,total},ended=false,interval=null,lastSecond=-1;
 function paint(force=false){
  if(ended)return;
  const t=now(),elapsed=Math.max(0,t-start);
  if(element.hidden&&elapsed>=showAfter)element.hidden=false;
  const share=workShare(current.done,current.total);
  element.dataset.mode=share===null?'indeterminate':'determinate';
  fill.style.setProperty('--mc-work-share',String(share??0));
  if(share===null)track.removeAttribute('aria-valuenow');else track.setAttribute('aria-valuenow',String(Math.round(share*100)));
  stageNode.textContent=current.stage||'';stageNode.hidden=!current.stage;
  const second=Math.floor(elapsed/1000);
  if(force||second!==lastSecond){
   lastSecond=second;
   const left=share!==null&&share<1&&elapsed>=8000?workRemainingMs(elapsed,current.done,current.total):null;
   time.textContent=workElapsedText(elapsed)+(left!==null?' · faltan unos '+workDurationText(left):'');
   track.setAttribute('aria-valuetext',workValueText({...current,elapsedMs:elapsed}));
   const notice=workSlowNotice(elapsed,{slowAfter});
   if(notice&&slow.textContent!==notice){slow.textContent=notice;slow.hidden=false;element.dataset.slow='';}
  }
 }
 const controller={
  element,
  get startedAt(){return start;},
  get ended(){return ended;},
  get state(){return {...current};},
  update(next={}){
   if('stage' in next)current.stage=typeof next.stage==='string'?next.stage:'';
   if('done' in next||'total' in next){current.done=next.done??null;current.total=next.total??null;}
   paint(true);return controller;
  },
  tick(){paint();return controller;},
  /** Cierra la barra: si se vio, completa el relleno un instante y se retira. */
  finish({ok=true}={}){
   if(ended)return;
   const seen=!element.hidden;
   if(interval)clearInterval(interval);interval=null;
   if(seen&&ok){current.done=1;current.total=1;paint(true);}
   ended=true;element.dataset.state=ok?'done':'stopped';
   const reduce=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
   if(seen&&!reduce)setTimeout(()=>element.remove(),420);else element.remove();
  },
  remove(){if(interval)clearInterval(interval);interval=null;ended=true;element.remove();}
 };
 paint(true);
 if(timer)interval=setInterval(()=>{if(!element.isConnected&&!element.hidden){controller.remove();return;}paint();},500);
 return controller;
}

/** Botón «trabajando» a mano (para trabajos que no pasan por /api/): devuelve la función que lo libera. */
export function markButtonWorking(button){
 if(!button||button.dataset.mcWorking!==undefined)return ()=>{};
 const rect=button.getBoundingClientRect?.(),previous=button.style.minWidth;
 // Mantiene el ancho mientras trabaja, pero nunca más ancho que su lugar (si la ventana se achica, no desborda).
 if(rect?.width&&!previous)button.style.minWidth='min('+rect.width+'px, 100%)';
 const view=button.ownerDocument?.defaultView;
 if(view?.getComputedStyle(button).position==='static')button.classList.add('mc-work-anchor');
 button.dataset.mcWorking='';button.setAttribute('aria-busy','true');
 return ()=>{if(button.dataset.mcWorking===undefined)return;delete button.dataset.mcWorking;button.removeAttribute('aria-busy');button.classList.remove('mc-work-anchor');button.style.minWidth=previous;};
}

function visible(el){return !!el&&el.isConnected&&!el.hidden&&el.getClientRects().length>0;}
function regionOf(el){
 for(let node=el?.parentElement,depth=0;node&&depth<6;node=node.parentElement,depth++){
  if(node.matches('section,article,form,dialog,details,[data-mc-panel],.mc-quick-approvals,main')||node.querySelector(':scope '+STATUS_SELECTOR.split(',').join(',:scope ')))return node;
 }
 return el?.parentElement??null;
}

/** Instala el modo automático en la página (una sola vez). Devuelve el estado interno para pruebas. */
export function installWorkProgress({win=globalThis.window,showAfter=WORK_SHOW_AFTER_MS,slowAfter=WORK_SLOW_AFTER_MS}={}){
 const doc=win?.document;
 if(!doc||win.__mcWorkProgress)return win?.__mcWorkProgress??null;
 const now=()=>Date.now();
 const state={pending:Number(win.__mcApiPending)||0,lastApiStart:0,zeroSince:now(),lastClick:null,buttons:null,strips:new Map(),work:null,workOwner:null,ticker:null};
 const changed=new WeakMap();
 // Qué pedidos nacieron del clic de cada botón (assets/work-progress-model.js): state.buttons son sus entradas.
 const work=createButtonWork({now});state.buttons=work.entries;
 win.__mcWorkProgress=state;
 const quietFor=()=>state.pending>0?0:now()-state.zeroSince;
 // Un aviso de avance vale para el trabajo en curso: reciente y no anterior a la barra que lo muestra.
 const workFresh=(entry=null)=>!!state.work&&now()-state.work.at<(state.pending>0?15000:2500)&&(!entry||(state.workOwner===entry&&state.work.at>=entry.controller.startedAt-250));

 function stripFor(anchor,{after=anchor,status=null,button=null}={}){
  let entry=state.strips.get(anchor);
  if(entry&&!entry.controller.ended&&entry.controller.element.isConnected)return entry;
  const controller=createWorkProgress({showAfter,slowAfter,doc,startedAt:button?state.buttons.get(button)?.since:undefined});
  let place=after;
  if(status){const display=win.getComputedStyle(status).display;if(display.startsWith('inline')&&status.parentElement)place=status.parentElement;}
  if(place.closest?.('summary,button,label,option,select'))place=place.closest('summary,button,label,option,select');
  place.after(controller.element);
  entry={anchor,status,button,controller,created:now()};state.strips.set(anchor,entry);
  apply(entry);ensureTicker();return entry;
 }
 function end(entry,ok=true){entry.controller.finish({ok});state.strips.delete(entry.anchor);}
 function apply(entry){
  const c=entry.controller;
  // Si el propio texto de la pantalla ya dice «X de N», manda ese avance (no se repite la etapa debajo).
  const own=entry.status?workCountIn(entry.status.textContent):null;
  if(own){c.update({stage:'',done:own.done,total:own.total});return;}
  if(workFresh(entry)&&state.work.total){c.update({stage:state.work.stage,done:state.work.done,total:state.work.total});return;}
  if(workFresh(entry)&&state.work.stage){c.update({stage:state.work.stage,done:null,total:null});return;}
  c.update({stage:entry.status?'':'Trabajando…',done:null,total:null});
 }
 function newest(){let best=null;for(const e of state.strips.values())if(!e.controller.ended&&(!best||e.created>best.created))best=e;return best;}

 function considerStatus(el){
  if(!el||el.closest('[data-work-free]'))return;
  const working=workingText(el.textContent);
  const entry=state.strips.get(el);
  if(!working){if(entry)end(entry,true);return;}
  if(entry){apply(entry);return;}
  // Sólo un texto que acaba de cambiar (o el de la zona del botón recién tocado): un «Elegí…» fijo no es trabajo.
  const t=now(),recent=state.pending>0||t-state.lastApiStart<2000||(state.lastClick&&t-state.lastClick.at<2000);
  const fresh=t-(changed.get(el)??-Infinity)<3000||(state.lastClick&&t-state.lastClick.at<2000&&regionOf(state.lastClick.button)?.contains(el));
  if(recent&&fresh&&visible(el))stripFor(el,{status:el});
 }
 function scanStatuses(root=doc){for(const el of root.querySelectorAll(STATUS_SELECTOR))if(workingText(el.textContent))considerStatus(el);}

 // Lo que la persona eligió para ese botón (los campos de su formulario o de su zona): si cambió, un nuevo clic es otro
 // pedido (por ejemplo «Buscar año» con otro año mientras sigue el anterior) y no se frena.
 function inputsOf(button){
  const scope=button.form??regionOf(button);if(!scope)return '';
  try{return [...scope.querySelectorAll('input,select,textarea')].filter(n=>n.type!=='hidden'&&n.type!=='button'&&n.type!=='submit').map(n=>n.type==='checkbox'||n.type==='radio'?(n.checked?'1':'0'):String(n.value)).join('\u0001');}catch{return '';}
 }
 function makeBusy(button){
  const b=state.buttons.get(button);if(!b||b.release)return;
  if(!button.isConnected||button.closest('[data-work-free]')){work.delete(button);return;}
  b.release=markButtonWorking(button);if(button.disabled)b.sawDisabled=true;ensureTicker();
  b.keep=keepAlive();
 }
 // Mientras un botón trabaja, la página sigue aunque la persona cambie de pestaña o minimice: la privacidad de la
 // pestaña oculta no retira datos hasta que termina, y un candado del navegador pide no congelar la pestaña.
 function keepAlive(){
  let hold=null,unlock=null,done=false;
  try{hold=win.MuniControlPagePrivacy?.hold?.()??null;}catch{}
  try{win.navigator?.locks?.request?.('municontrol-trabajo-'+Math.random().toString(36).slice(2),()=>done?undefined:new Promise(r=>{unlock=r;})).catch(()=>{});}catch{}
  return ()=>{done=true;try{hold?.();}catch{}hold=null;unlock?.();};
 }
 function release(button){const b=state.buttons.get(button);if(!b)return;b.release?.();b.keep?.();b.keep=null;work.delete(button);const e=state.strips.get(button);if(e)end(e,true);}
 function regionHasStrip(region){for(const e of state.strips.values())if(!e.controller.ended&&region&&region.contains(e.controller.element))return true;return false;}

 function tick(){
  const t=now(),quiet=quietFor(),calm=quiet>=700&&!workFresh();
  for(const [button,b] of state.buttons){
   // Cada botón espera sólo sus propios pedidos (nacidos de su clic), nunca los de otro panel.
   if(work.settled(button,{disabled:!!button.disabled,connected:button.isConnected,fresh:workFresh()})){release(button);continue;}
   if(t-b.since>=showAfter&&!button.closest('[data-work-own-progress]')){
    const region=regionOf(button);
    if(!regionHasStrip(region)){
     const status=region?.querySelector(STATUS_SELECTOR.split(',').map(s=>s+':not(.mc-work *)').join(','));
     const usable=status&&visible(status)&&!status.closest('[data-work-free]');
     if(usable&&workingText(status.textContent)&&!state.strips.has(status))stripFor(status,{status,button});
     else stripFor(button,{after:usable?status:button.closest('.mc-quick-row,.actions,.button-row,[class*="actions"],[class*="row"]')??button,button});
    }
   }
  }
  for(const entry of [...state.strips.values()]){
   const c=entry.controller;
   if(c.ended){state.strips.delete(entry.anchor);continue;}
   if(!c.element.isConnected){c.remove();state.strips.delete(entry.anchor);continue;}
   if(entry.status){
    if(!visible(entry.status)||!workingText(entry.status.textContent)){end(entry,true);continue;}
    const buttonBusy=entry.button&&state.buttons.has(entry.button);
    if(!buttonBusy&&quiet>=1500&&!workFresh()){end(entry,true);continue;}
   }else if(entry.button&&!state.buttons.has(entry.button)){end(entry,true);continue;}
   apply(entry);c.tick();
  }
  if(!state.buttons.size&&!state.strips.size&&state.ticker){clearInterval(state.ticker);state.ticker=null;}
 }
 function ensureTicker(){if(!state.ticker)state.ticker=setInterval(tick,250);}

 // Un segundo clic sobre un botón se descarta sólo mientras su propio pedido sigue en curso (captura: antes que el de la
 // pantalla). Terminado, o vuelto a habilitar por la pantalla, un nuevo clic es voluntario (por ejemplo «Actualizar»).
 win.addEventListener('click',event=>{
  const button=event.target?.closest?.(BUTTON_SELECTOR);if(!button||button.closest('[data-work-free]'))return;
  const previous=state.buttons.get(button),verdict=work.click(button,{disabled:!!button.disabled,inputs:inputsOf(button)});
  if(verdict.blocked){event.preventDefault();event.stopImmediatePropagation();return;}
  if(verdict.release){previous?.release?.();const e=state.strips.get(button);if(e)end(e,true);}
  state.lastClick={button,at:now()};
  // Lo que empieza mientras se atiende este clic (y sus microtareas) nace de él; después, sólo las continuaciones.
  win.setTimeout(()=>work.clickDone(button),0);
 },true);
 doc.addEventListener(API_ACTIVITY_EVENT,event=>{
  const pending=Math.max(0,Number(event.detail?.pending)||0),grew=pending>state.pending;
  state.pending=pending;if(!pending)state.zeroSince=now();
  const start=event.detail?.start,finish=event.detail?.end;
  if(finish!==undefined)work.end(finish);
  if(start!==undefined){const created=work.start(start);if(created)makeBusy(created);}
  if(grew){
   state.lastApiStart=now();
   queueMicrotask(()=>scanStatuses());
  }
  if(state.strips.size||state.buttons.size)ensureTicker();
 });
 doc.addEventListener(WORK_PROGRESS_EVENT,event=>{
  const d=event.detail;if(!d)return;
  const sameWork=state.work&&state.work.id===d.id;
  state.work=d.end?null:{...d,at:now()};
  // El aviso va a la barra de la tarjeta del último botón tocado que sigue trabajando: el dueño anterior sólo se conserva si
  // está en esa zona (otra lectura con el mismo id, por ejemplo la de otra tarjeta al abrir la página, no se queda la barra).
  const owner=state.workOwner,last=state.lastClick&&state.buttons.has(state.lastClick.button)?regionOf(state.lastClick.button):null;
  const inLast=e=>!last||last.contains(e.controller.element);
  let entry=sameWork&&owner&&!owner.controller.ended&&state.strips.get(owner.anchor)===owner&&inLast(owner)?owner:null;
  if(!entry&&last)for(const e of state.strips.values())if(!e.controller.ended&&last.contains(e.controller.element))entry=e;
  if(!entry)for(const [button] of state.buttons){const region=regionOf(button);for(const e of state.strips.values())if(!e.controller.ended&&region?.contains(e.controller.element))entry=e;}
  entry??=newest();
  if(!entry){const button=[...state.buttons.keys()].at(-1);if(button){tick();entry=newest();}}
  state.workOwner=entry;
  if(entry)apply(entry);
  ensureTicker();
 });
 // Un texto de estado que pasa a «…» con un pedido en curso recibe su barra; lo demás se ve en el tick.
 const seen=new Set();let queued=false;
 const observer=new win.MutationObserver(records=>{
  const mark=el=>{if(el&&!el.closest('.mc-work')){seen.add(el);changed.set(el,Date.now());}};
  for(const r of records){
   if(r.type==='attributes'){const b=r.target;if(state.buttons.has(b)&&work.disabledChanged(b,!!b.disabled))release(b);continue;}
   const node=r.target.nodeType===3?r.target.parentElement:r.target;mark(node?.closest?.(STATUS_SELECTOR));
   // Una pantalla que se dibuja entera (islas, tarjetas nuevas) trae su estado adentro de lo agregado.
   for(const added of r.addedNodes??[])if(added.nodeType===1){if(added.matches(STATUS_SELECTOR))mark(added);else if(added.childElementCount)for(const el of added.querySelectorAll(STATUS_SELECTOR))if(workingText(el.textContent))mark(el);}
  }
  if(seen.size&&!queued){queued=true;queueMicrotask(()=>{queued=false;const list=[...seen];seen.clear();for(const el of list)considerStatus(el);});}
 });
 const watch=()=>observer.observe(doc.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled']});
 if(doc.body)watch();else doc.addEventListener('DOMContentLoaded',watch,{once:true});
 state.tick=tick;
 return state;
}

if(typeof window!=='undefined'&&window.document&&!window.__mcWorkProgressManual)installWorkProgress();

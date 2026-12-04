// Novedades: arriba de todo, para quien puede aprobar y tiene algo esperando, «Tenés N cosas para aprobar» con un
// acceso directo a cada circuito y un botón que abre «Aprobar todo lo del mes» y trae la lista. Las cantidades salen de
// la misma lectura que la campanita (evento «mc:pending-counts», sólo cantidades); sin pendientes no se muestra nada.
import {approverHeadline,approverSummary} from './novelty-approver-model.js';

export function mountApproverBanner(host,{doc=document,target=()=>doc.getElementById('aprobar')}={}){
 if(!host||host.dataset.approverMounted!==undefined)return null;host.dataset.approverMounted='';
 const href=new URL('novelty-roles.css',import.meta.url).href;if(![...doc.querySelectorAll('link[rel=stylesheet]')].some(l=>l.href===href)){const link=doc.createElement('link');link.rel='stylesheet';link.href=href;doc.head.append(link);}
 host.className='mc-approve-callout';host.hidden=true;host.setAttribute('aria-labelledby','mcApproveTitle');
 host.innerHTML='<div class="mc-approve-callout-text"><h2 id="mcApproveTitle"></h2><p>Las preparó otra persona y esperan tu decisión. Revisalas y aprobalas en «Aprobar todo lo del mes», acá abajo.</p><ul class="mc-approve-callout-list"></ul><p class="mc-approve-notices" hidden></p></div>'
  +'<button type="button" class="button primary" data-approve-jump>Ver y aprobar ahora</button>';
 const title=host.querySelector('h2'),list=host.querySelector('ul'),notes=host.querySelector('.mc-approve-notices');
 function paint(circuits){
  const s=approverSummary(circuits);
  host.hidden=s.total===0;
  notes.hidden=!s.notices.length;notes.replaceChildren(...(s.notices.length?['Avisos (no se aprueban, sólo para mirar): ',...s.notices.flatMap((n,i)=>{const a=doc.createElement('a');a.href=n.href;a.textContent=n.title+' ('+n.count+')';return i?[' · ',a]:[a];})]:[]));
  if(!s.total)return s;
  title.textContent=approverHeadline(s.total);
  list.replaceChildren(...s.items.map(i=>{const li=doc.createElement('li'),a=doc.createElement('a');a.href=i.href;a.textContent=i.title;const b=doc.createElement('b');b.textContent=String(i.count);li.append(a,' ',b);if(!i.sure){const small=doc.createElement('small');small.textContent=' (incluye las que preparaste vos)';li.append(small);}return li;}));
  return s;
 }
 doc.addEventListener('mc:pending-counts',e=>paint(e.detail?.circuits));
 host.querySelector('[data-approve-jump]').addEventListener('click',()=>{
  const card=target();if(!card)return;
  card.scrollIntoView({block:'start',behavior:globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?'auto':'smooth'});
  const load=card.querySelector('[data-quick-load]');if(load&&!load.disabled)load.click();
  card.setAttribute('tabindex','-1');card.focus({preventScroll:true});
 });
 return {paint};
}

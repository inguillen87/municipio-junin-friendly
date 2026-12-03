// Campo de fecha y de mes en castellano (es-AR) para toda la plataforma. Edge o Chrome en inglés muestran los
// <input type="date|month"> como «11/30/2026» o «November 2026»; acá cada uno recibe al lado un campo de texto que
// muestra «30/11/2026» o «noviembre de 2026», acepta escribir con o sin barras, valida con un mensaje claro y tiene un
// botón de calendario. El <input> original queda en la página, con su valor ISO, sus eventos y su estado: el código de
// cada pantalla y las API no cambian. Un campo con data-native-date (o dentro de uno) queda como está.
import {DATE_HINT,MONTH_HINT,formatDateEs,formatMonthEs,parseDateEs,parseMonthEs,rangeProblem} from './date-es.js';

const SELECTOR='input[type="date"],input[type="month"]';
const proto=globalThis.HTMLInputElement?.prototype,valueDesc=proto&&Object.getOwnPropertyDescriptor(proto,'value');
let seq=0;

/** Mejora un <input type="date|month">. Devuelve el campo visible (o null si no corresponde). */
export function enhanceDateInput(input){
 if(!input||input.dataset.esDate!==undefined||input.closest('[data-native-date]')||!valueDesc)return null;
 const kind=input.type==='month'?'month':'date',doc=input.ownerDocument;
 const format=kind==='month'?formatMonthEs:formatDateEs,parse=kind==='month'?parseMonthEs:parseDateEs;
 input.dataset.esDate=kind;
 const wrap=doc.createElement('span');wrap.className='mc-date';wrap.dataset.kind=kind;
 const text=doc.createElement('input');text.type='text';text.className='mc-date-text '+(input.className||'');text.inputMode=kind==='month'?'text':'numeric';text.autocomplete='off';text.spellcheck=false;
 text.placeholder=kind==='month'?'mm/aaaa':'dd/mm/aaaa';
 const id='mcDate'+(++seq),msg=doc.createElement('small');msg.className='mc-date-msg';msg.id=id+'Msg';msg.setAttribute('aria-live','polite');msg.hidden=true;
 const pick=doc.createElement('button');pick.type='button';pick.className='mc-date-pick';pick.setAttribute('aria-label',kind==='month'?'Elegir el mes en el calendario':'Elegir la fecha en el calendario');pick.tabIndex=0;
 pick.innerHTML='<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><rect x="3" y="4.5" width="14" height="12.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3 8.5h14M7 2.8v3.4M13 2.8v3.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
 // El nombre accesible del campo visible es el de su etiqueta (o el del original).
 const label=input.getAttribute('aria-label')||input.labels?.[0]?.textContent?.trim()||input.title||'';
 // El original va primero dentro de la etiqueta: sigue siendo «el» control de su etiqueta (las pruebas y los lectores lo
 // encuentran igual) y el campo visible se nombra con la misma etiqueta y el formato que espera.
 if(label)text.setAttribute('aria-label',(label.replace(/\s+/g,' ').slice(0,140))+(kind==='month'?' (mes y año)':' (día/mes/año)'));
 if(input.id&&!input.labels?.length)text.setAttribute('aria-labelledby',input.id);
 text.setAttribute('aria-describedby',msg.id);
 input.after(wrap);wrap.append(input,text,pick,msg);
 input.classList.add('mc-date-native');input.tabIndex=-1;input.setAttribute('aria-hidden','true');
 const show=()=>{const v=valueDesc.get.call(input);if(doc.activeElement!==text||!text.value.trim())text.value=format(v);mirror();};
 const mirror=()=>{text.disabled=input.disabled;pick.disabled=input.disabled||input.readOnly;text.readOnly=input.readOnly;text.required=input.required;wrap.hidden=input.hidden;if(input.title)text.title=input.title;};
 const problem=t=>{msg.textContent=t;msg.hidden=!t;text.toggleAttribute('aria-invalid',!!t);wrap.classList.toggle('is-invalid',!!t);};
 const commit=(final)=>{
  const raw=text.value,iso=parse(raw);
  if(iso===null){if(final)problem((kind==='month'?'No se entiende el mes. ':'No se entiende la fecha. ')+(kind==='month'?MONTH_HINT:DATE_HINT));return;}
  const range=rangeProblem(iso,{min:input.min,max:input.max,kind});
  if(range){if(final)problem(range);return;}
  problem('');
  if(iso!==valueDesc.get.call(input)){valueDesc.set.call(input,iso);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}
  if(final)text.value=format(iso);
 };
 text.addEventListener('input',()=>{if(parse(text.value)!==null)commit(false);});
 text.addEventListener('change',()=>commit(true));
 text.addEventListener('blur',()=>commit(true));
 text.addEventListener('keydown',e=>{if(e.key==='Enter')commit(true);});
 // Una etiqueta asociada al original (for=…) lleva el foco al campo visible.
 input.addEventListener('focus',()=>{if(!text.disabled)queueMicrotask(()=>{if(doc.activeElement===input)text.focus();});});
 pick.addEventListener('click',()=>{try{input.showPicker();}catch{text.focus();}});
 // Lo que la pantalla o el calendario escriban en el original se ve al instante.
 input.addEventListener('input',show);input.addEventListener('change',()=>{problem('');show();});
 Object.defineProperty(input,'value',{configurable:true,get(){return valueDesc.get.call(this);},set(v){valueDesc.set.call(this,v);problem('');show();}});
 new (doc.defaultView.MutationObserver)(mirror).observe(input,{attributes:true,attributeFilter:['disabled','readonly','required','hidden','min','max','title']});
 show();
 return text;
}

/** Mejora los campos que ya están y los que aparezcan después. */
export function installDateFields(root=globalThis.document){
 if(!root||root.__mcDateFields)return;root.__mcDateFields=true;
 const run=scope=>{if(scope.matches?.(SELECTOR))enhanceDateInput(scope);for(const n of scope.querySelectorAll?.(SELECTOR)??[])enhanceDateInput(n);};
 run(root);
 new (root.defaultView.MutationObserver)(records=>{
  for(const r of records){
   if(r.type==='attributes'){const n=r.target;if(n.matches?.(SELECTOR))enhanceDateInput(n);continue;}
   for(const n of r.addedNodes)if(n.nodeType===1)run(n);
  }
 }).observe(root.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['type']});
}

if(typeof document!=='undefined'&&!globalThis.__mcDateFieldsManual){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>installDateFields(),{once:true});else installDateFields();}

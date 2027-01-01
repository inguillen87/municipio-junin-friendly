// Selector de mes propio, en castellano (es-AR) en cualquier navegador: <input type="month"> muestra «November 2026»
// cuando Edge o Chrome están en inglés. Es un <select> común: .value es «AAAA-MM» como antes, así que el código que lo
// lee y lo escribe no cambia; un mes guardado fuera del rango se agrega solo.
import {periodLabelEs} from './batch-confirm-model.js';

const shift=(period,delta)=>{const [y,m]=period.split('-').map(Number);const d=new Date(Date.UTC(y,m-1+delta,1));return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0');};
export const currentPeriod=(now=new Date())=>now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0');
export const validPeriod=v=>typeof v==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(v);

/** Meses de `after` adelante a `before` atrás del actual, del más nuevo al más viejo. */
export function monthChoices(now=new Date(),{before=24,after=3}={}){const c=currentPeriod(now),out=[];for(let i=after;i>=-before;i--)out.push(shift(c,i));return out;}

/** Llena el <select> y deja elegido `value` (o el mes actual). Devuelve setPeriod(v) para fijarlo después. */
export function monthSelect(select,{value=null,now=new Date(),doc=select.ownerDocument}={}){
 select.replaceChildren(...monthChoices(now).map(p=>{const o=doc.createElement('option');o.value=p;o.textContent=periodLabelEs(p);return o;}));
 const setPeriod=v=>{
  if(!validPeriod(v))return false;
  if(![...select.options].some(o=>o.value===v)){const o=doc.createElement('option');o.value=v;o.textContent=periodLabelEs(v);const after=[...select.options].find(x=>x.value<v);select.insertBefore(o,after??null);}
  select.value=v;return true;
 };
 setPeriod(validPeriod(value)?value:currentPeriod(now));
 return setPeriod;
}

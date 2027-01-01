// «Archivos para entidades» · origen «Cierre propio de MuniControl».
// Controla sólo los elementos data-ee-own-* del panel (payroll-entity-export-panel.js) y comparte su zona de resultado.
// Lee con los mismos caminos y permisos que los informes propios; el TXT lo arma el mismo armador que el de GRH.
import {entityFileBytes} from './entity-discount-export.js';
import {OWN_ENTITY_READ,ownEntityParams,ownEntityFile} from './own-entity-export-model.js';
import {loadOwnEntitySource,ownEntitySourceIsCurrent} from './own-entity-export-client.js';
import {fetchOwnClose} from './own-payroll-close-read.js';
import {ownRunWorkspaceAccess,hasOwnRunAccess,OWN_RUN_TYPES,OWN_RUN_NATURES} from './own-payroll-run-workspace-model.js';
import {ownWaitText} from './own-payroll-read-pool.js';

export const OWN_ENTITY_ROSTER_URL='/api/internal-data?resource=nativeroster&schema=2&status=all';
// Plazo de CADA lectura (no del total): una foto de cierre grande tarda unos 10 s; 120 s sin respuesta es una espera trabada.
const READ_WAIT_MS=120000,SESSION_WAIT_MS=20000;
const centsMoney=c=>{const n=BigInt(c),abs=n<0n?-n:n;return '$ '+(n<0n?'-':'')+(abs/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+(abs%100n).toString().padStart(2,'0');};
const textCents=amount=>BigInt(amount.replace('.',''));
const plural=(n,one,many)=>n+' '+(n===1?one:many);
const counts=(lines,people)=>plural(lines,'renglón','renglones')+', '+plural(people,'legajo','legajos');
export const ownEntityMonthLabel=period=>{const names=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];return names[Number(period.slice(5))-1]+' de '+period.slice(0,4);};
const option=(make,label,value)=>{const node=make('option',label);node.value=value;return node;};

/**
 * `$` busca un control data-ee-*; `make` crea nodos; `say` escribe el estado; `reset` limpia la zona de resultado;
 * `publish(file, texto)` muestra la vista previa y habilita la descarga de un archivo ya verificado.
 */
export function attachOwnEntityExport({$,make,say,reset,publish,fetchImpl=(...args)=>globalThis.fetch(...args)}){
 let access=null,source=null,epoch=0,busy=false,controller=null,expired='',active=false;
 const large=new Set();
 const controls=()=>{
  $('own-load').disabled=busy;$('own-period').disabled=busy;$('own-type').disabled=busy;
  $('own-concept').disabled=busy||!source||!source.concepts.some(c=>c.lines>0);
  $('own-build').disabled=busy||!source||!$('own-concept').value;
 };
 const forget=(placeholder='Buscá los cierres del mes')=>{
  source=null;$('own-summary').hidden=true;$('own-summary').textContent='';
  $('own-concept').replaceChildren(option(make,placeholder,''));$('own-concept').value='';
 };
 const timed=async(ms,what,work)=>{
  const current=controller,timer=setTimeout(()=>{expired=`${what} tardó más de ${ownWaitText(ms)}`;current?.abort();},ms);
  try{return await work(current?.signal);}finally{clearTimeout(timer);}
 };
 async function json(url,ms,what){
  return timed(ms,what,async signal=>{
   const response=await fetchImpl(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'},signal});
   const value=await response.json().catch(()=>null);
   if(!response.ok||value?.ok!==true)throw Object.assign(Error(response.status===401?'La sesión venció. Volvé a ingresar.':response.status===403?'Tu cuenta no tiene permiso para leer esto.':typeof value?.error==='string'&&value.error.length<=500?value.error:'No se pudo completar la lectura. Volvé a buscar.'),{status:response.status,code:value?.code});
   return value;
  });
 }
 async function session(){
  const next=ownRunWorkspaceAccess(await json('/api/internal-auth',SESSION_WAIT_MS,'La verificación de la sesión'));
  if(!hasOwnRunAccess(next.caps,OWN_ENTITY_READ))throw Object.assign(Error('Tu cuenta no tiene permiso para leer los cierres propios con el detalle por persona. Pedí el acceso de Liquidaciones a quien administra las cuentas.'),{status:403});
  if(access&&access.key!==next.key)throw Object.assign(Error('Cambió la cuenta o su ámbito. Buscá los cierres de nuevo con la cuenta actual.'),{status:403,changed:true});
  access=next;$('own-login').hidden=true;
 }
 // Cada foto de cierre se pide en modo completo de entrada (son grandes); censo y revisión, por el JSON común.
 const read=params=>timed(READ_WAIT_MS,'La lectura de un cierre',async signal=>{
  let answer;
  try{answer=await fetchOwnClose(params,{signal,known:large,preferFull:params.resource==='group',fetch:fetchImpl});}
  catch(error){if(error.name==='AbortError')throw error;throw Error(/capacidad/.test(error.message??'')?'Un cierre supera la capacidad de lectura. No se recortó; avisá a soporte.':'No se pudo verificar la respuesta completa de un cierre. Volvé a buscar.');}
  if(!answer.ok||answer.payload?.ok!==true)throw Object.assign(Error(answer.status===401?'La sesión venció. Volvé a ingresar.':typeof answer.payload?.error==='string'&&answer.payload.error.length<=500?answer.payload.error:'No se pudieron leer los cierres propios. Volvé a buscar.'),{status:answer.status,code:answer.payload?.code});
  return answer.payload.data;
 });
 const readRoster=async()=>(await json(OWN_ENTITY_ROSTER_URL,READ_WAIT_MS,'La lectura del padrón')).data;
 async function perform(work){
  if(busy)return;
  const mine=++epoch;busy=true;expired='';controller=new AbortController();controls();
  const valid=()=>mine===epoch&&active;
  try{await work(valid,text=>{if(valid())say(text);});}
  catch(error){
   if(mine!==epoch)return;
   reset();
   if(error.status===401||error.status===403){forget();access=null;$('own-login').hidden=error.status!==401;}
   say(error.name==='AbortError'?(expired?expired+' y se canceló. El servidor puede estar ocupado con cierres grandes: esperá un par de minutos y volvé a intentar. No se generó ningún archivo.':'La lectura se interrumpió. Volvé a intentar; no se generó ningún archivo.'):error.message);
  }finally{if(mine===epoch){busy=false;controller=null;controls();}}
 }
 const tools=(valid,progress)=>({read,readRoster,session,valid,progress});
 const params=()=>ownEntityParams({period:$('own-period').value,type:$('own-type').value});
 function describe(){
  const usable=source.concepts.filter(c=>c.lines>0),empty=source.concepts.length-usable.length;
  const notes=[`Cierre propio de MuniControl · ${ownEntityMonthLabel(source.period)} · ${OWN_RUN_TYPES[source.type]} · ${plural(source.groupCount,'cierre vigente','cierres vigentes')} · ${plural(source.participantCount,'legajo cerrado','legajos cerrados')}.`];
  if(source.reopenedCount)notes.push(`Atención: ${plural(source.reopenedCount,'cierre fue reabierto y no se incluye','cierres fueron reabiertos y no se incluyen')}.`);
  notes.push('Sólo entran los legajos con cierre vigente: si falta cerrar una repartición, sus descuentos no van a estar en el archivo.');
  if(empty)notes.push(`${plural(empty,'concepto no tiene','conceptos no tienen')} importes este mes y no se ${empty===1?'ofrece':'ofrecen'}.`);
  if(source.unrepresentableConceptCount)notes.push(`${plural(source.unrepresentableConceptCount,'concepto tiene un código que no entra','conceptos tienen un código que no entra')} en el diseño y no se ${source.unrepresentableConceptCount===1?'ofrece':'ofrecen'}.`);
  $('own-summary').textContent=notes.join(' ');$('own-summary').hidden=false;
  $('own-concept').replaceChildren(option(make,usable.length?'Elegí el concepto':'No hay conceptos con importes',''),...usable.map(c=>option(make,`${c.code} · ${c.nature?OWN_RUN_NATURES[c.nature]:'Varias naturalezas'} · ${plural(c.people,'persona','personas')} · ${c.total===null?'importe a revisar':centsMoney(textCents(c.total))}`,c.code)));
  $('own-concept').value='';
  return usable.length;
 }
 const load=()=>perform(async(valid,progress)=>{
  reset();forget('Buscando cierres…');
  let p;try{p=params();}catch(error){forget();throw error;}
  say('Verificando tu acceso…');
  const loaded=await loadOwnEntitySource(p,tools(valid,progress));
  if(!valid())return;
  if(!loaded.groupCount){
   forget();
   say(`No hay cierres propios vigentes de ${ownEntityMonthLabel(p.period)} (${OWN_RUN_TYPES[p.type]}).${loaded.reopenedCount?' '+plural(loaded.reopenedCount,'cierre fue reabierto','cierres fueron reabiertos')+': volvé a cerrar el mes en Cerrar liquidación.':''} Si ese mes se liquidó en GRH, cambiá el origen a «Liquidación incorporada de GRH».`);
   return;
  }
  source=loaded;const usable=describe();
  say(usable?`${plural(usable,'concepto','conceptos')} con importes en los cierres propios. Las retenciones aparecen primero.`:'Los cierres propios de ese mes no tienen conceptos con importes para exportar.');
 });
 const build=()=>perform(async(valid,progress)=>{
  const concept=$('own-concept').value,original=source;if(!original||!concept)return;
  reset();say('Comprobando que los cierres y el padrón no cambiaron…');
  if(!await ownEntitySourceIsCurrent(original,tools(valid,progress))){
   if(!valid())return;
   forget();say('Cambiaron los cierres o el padrón desde que los leíste. Buscá los cierres de nuevo; no se generó ningún archivo.');return;
  }
  if(!valid()||source!==original)return;
  const file=ownEntityFile(original,concept),summary=original.concepts.find(c=>c.code===concept);
  $('control').textContent=`Origen: cierre propio de MuniControl (${ownEntityMonthLabel(original.period)}, ${OWN_RUN_TYPES[original.type]}). Resumen de los cierres: ${counts(summary.lines,summary.people)}${summary.total===null?'':', '+centsMoney(textCents(summary.total))}. Archivo armado: ${counts(file.rows,file.people)}.`
   +(file.zeroRows?` ${plural(file.zeroRows,'renglón en cero no va','renglones en cero no van')} al archivo.`:'')
   +(file.jurisdictionFromRoster?` ${plural(file.jurisdictionFromRoster,'renglón toma','renglones toman')} la jurisdicción del padrón actual porque el cierre no la guardó.`:'');
  $('lines').textContent=String(file.lines.length);$('total').textContent=centsMoney(file.totalCents);$('review-count').textContent=String(file.review.length);
  $('review').hidden=!file.review.length;
  $('review-list').replaceChildren(...file.review.map(r=>make('li',`Legajo ${r.legajo} · importe ${r.amount} · ${r.reasons.join(', ')}`)));
  $('result').hidden=false;
  if(!file.canExport){
   say(file.review.length?'No se generó el TXT: hay renglones que no se pueden exportar. Mirá los motivos por legajo, corregí el dato (en la ficha de la persona o en la liquidación) y volvé a buscar los cierres.':'No se generó el TXT: el concepto no tiene renglones con importe en los cierres.');
   return;
  }
  publish(file,new Blob([entityFileBytes(file)],{type:'text/plain;charset=windows-1252'}));
  say(`TXT completo del concepto ${concept} desde el cierre propio de MuniControl: ${counts(file.lines.length,file.people)} y ${centsMoney(file.totalCents)}. Revisá los totales antes de enviarlo a la entidad.`);
 });
 $('own-load').addEventListener('click',load);
 $('own-build').addEventListener('click',build);
 $('own-concept').addEventListener('change',()=>{if(busy)return;++epoch;reset();say('');controls();});
 const scopeChanged=()=>{if(busy)return;++epoch;reset();forget();say('Cambió el mes o el tipo. Buscá los cierres de nuevo.');controls();};
 $('own-period').addEventListener('change',scopeChanged);$('own-type').addEventListener('change',scopeChanged);
 $('own-login').addEventListener('click',()=>{globalThis.location?.assign('/acceso?next='+encodeURIComponent(globalThis.location.pathname+globalThis.location.hash));});
 // Retira todo lo leído: al salir del origen propio, al cambiar los permisos o al cerrar la página.
 function retire(message=''){++epoch;controller?.abort();controller=null;busy=false;access=null;forget();reset();say(message);controls();}
 globalThis.document?.addEventListener?.('municontrol:capabilities-ready',()=>{if(active)retire('Cambió el acceso de la cuenta. Buscá los cierres de nuevo.');});
 controls();
 return {
  activate(){active=true;controls();say(source?'':'Elegí el mes cerrado y el tipo de liquidación, y buscá los cierres propios.');},
  deactivate(){active=false;retire('');},
  suggestPeriod(period){if(!busy&&!source&&!$('own-period').value&&/^\d{4}-\d{2}$/.test(period??''))$('own-period').value=period;},
  get busy(){return busy;},
 };
}

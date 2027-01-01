// Sección «Mes entero» de la pantalla de recibos propios.
//
// Muestra qué hay conservado del mes y qué falta, y recorre las partes de a una con avisos «Parte 3 de 8…». La lógica
// (qué falta, cómo se parte, qué se verifica) está en own-payroll-receipt-month.js; acá sólo hay pantalla. La sección no
// guarda recibos: de cada parte conserva lo mínimo para mostrar (cantidades y netos) y suelta el resto.
//
// `hooks` lo entrega la pantalla de recibos:
//   run(work)        ejecuta work(valid) como operación larga de la pantalla (una sola a la vez, cortable, con sesión)
//   io               operaciones ya verificadas: month, preview, command, attempt, batch, key (ver own-payroll-receipt-month.js)
//   base()           datos de emisión del formulario (período, tipos, emisor, fecha, leyenda); lanza si falta algo
//   can(kind)        'prepare' | 'approve': si la cuenta tiene el permiso
//   locked()         si la pantalla está ocupada u oculta
//   open(id)         abre una emisión en la vista de siempre (tabla, PDF, aprobar o retirar esa sola)
//   pdf(batch,name)  genera y descarga el PDF de revisión de una emisión ya verificada
//   announce(text,state) repite el aviso en el estado general de la pantalla
import {decimal,exactAdd,rational,quantize} from './own-payroll-exact.js';
import {formatOwnRunDecimal,OWN_RUN_TYPES} from './own-payroll-run-workspace-model.js';
import {ownReceiptReasonProblem} from './own-payroll-receipt-model.js';
import {ownReceiptMonthStatus,ownReceiptMonthPlan,prepareOwnReceiptMonth,reviewOwnReceiptMonth,decideOwnReceiptMonth,OWN_RECEIPT_MONTH_FIRST_PART} from './own-payroll-receipt-month.js';
import {countWords as howMany} from './count-words.js';
import {ackDone} from './action-ack.js';

const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const stateText=emission=>emission.state==='approved'?'aprobada':emission.state==='withdrawn'?'retirada':'pendiente de revisión';
// Suma exacta de netos (sin pasar por números binarios). Sólo para mostrar; ningún archivo sale de acá.
export function ownReceiptMonthNet(rows){
 let sum=rational(0n),precision=0;
 for(const row of rows){sum=exactAdd(sum,decimal(row.net));precision=Math.max(precision,(row.net.split('.')[1]??'').length);}
 return quantize(sum,{precision,mode:'exact'}).amount;
}
// «legajos 12 a 480» de un grupo de recibos, con el padrón del mes. Los legajos con letras se cuentan aparte.
function numbersText(records,byKey){
 const numbers=records.map(record=>byKey.get(record.sourceGroupId+':'+record.contractId)?.employeeNumber).filter(value=>typeof value==='string'),numeric=numbers.filter(value=>/^\d{1,9}$/.test(value)).map(Number);
 if(!numeric.length)return numbers.length?'legajos con letras':'';
 const low=Math.min(...numeric),high=Math.max(...numeric);
 return (low===high?'legajo '+low:'legajos '+low+' a '+high)+(numeric.length<numbers.length?' y '+howMany(numbers.length-numeric.length,'legajo con letras','legajos con letras'):'');
}

export function mountOwnReceiptMonth(section,hooks){
 section.innerHTML=`<h3 id="ownReceiptMonthHeading">Mes entero</h3><p>Un mes completo no entra en un solo conjunto de recibos. Acá se emite <strong>por partes</strong>: cada parte es una emisión como las de siempre (se verifica, se conserva y la aprueba otra persona) y el banco las toma todas juntas. Usa el período, los tipos, la fecha y la leyenda del formulario de arriba; el alcance siempre es «Todos los legajos».</p>
 <div class="own-receipt-actions"><button class="button" type="button" data-month-consult>Consultar el mes entero</button></div>
 <p data-month-status role="status" aria-live="polite"></p><progress data-month-progress hidden max="1" value="0"></progress>
 <div data-month-view hidden><p data-month-summary></p><details class="own-receipt-month-parts" data-month-partsbox><summary data-month-partssum>Ver las partes</summary><ul data-month-parts></ul></details><p data-month-notes></p>
 <p data-month-done class="own-receipt-month-done" role="status" hidden></p><details class="own-receipt-month-actions" data-month-actionsbox open><summary data-month-actionssum>Conservar, revisar y aprobar</summary><fieldset data-month-decision><legend>Conservar, revisar y aprobar el mes</legend><label for="ownReceiptMonthReason">Motivo (vale para todas las partes)<textarea id="ownReceiptMonthReason" data-month-reason minlength="10" maxlength="1000" rows="2"></textarea></label>
 <div class="own-receipt-actions"><button class="button primary" type="button" data-month-prepare>Conservar lo que falta del mes</button></div>
 <label><input data-month-pdf type="checkbox">Al revisar, descargar también el PDF de cada parte.</label>
 <div class="own-receipt-actions"><button class="button" type="button" data-month-review>Revisar todas las partes</button></div>
 <p data-month-reviewed></p><label><input data-month-confirm type="checkbox">Revisé todas las partes del mes y los datos declarados.</label>
 <div class="own-receipt-actions"><button class="button primary" type="button" data-month-approve>Aprobar las partes revisadas</button><button class="button" type="button" data-month-withdraw>Retirar las emisiones del mes</button></div></fieldset></details></div>`;
 section.setAttribute('aria-labelledby','ownReceiptMonthHeading');
 const $=key=>section.querySelector('[data-month-'+key+']');
 let status=null,reviewed=null,reviewedRows=null,running=false;
 const say=(text,state='neutral')=>{$('status').textContent=text;$('status').dataset.state=state;hooks.announce?.(text,state);};
 const progress=(value,max)=>{const bar=$('progress');bar.hidden=value===null;if(value!==null){bar.max=Math.max(1,max);bar.value=Math.min(value,Math.max(1,max));}};
 function controls(){
  const locked=hooks.locked()||running,reasonOk=!ownReceiptReasonProblem($('reason').value),emissions=status?[...status.parts,...status.others]:[];
  const blocked=!!status?.duplicates.length;
  $('consult').disabled=locked;$('reason').disabled=locked;$('pdf').disabled=locked;$('confirm').disabled=locked||!reviewed;
  $('prepare').disabled=locked||!status||!status.missing.length||blocked||!reasonOk||!hooks.can('prepare');
  $('review').disabled=locked||!emissions.length||blocked;
  const reviewedAll=!!reviewed&&emissions.length>0&&emissions.every(emission=>reviewed.some(item=>item.id===emission.id&&item.snapshotSha256===emission.snapshotSha256));
  const pending=emissions.filter(emission=>emission.state==='prepared');
  $('approve').disabled=locked||!reviewedAll||!pending.length||!pending.every(emission=>emission.permissions.canApprove)||!$('confirm').checked||!reasonOk||!hooks.can('approve');
  $('withdraw').disabled=locked||!reviewedAll||!emissions.length||!emissions.every(emission=>emission.permissions.canWithdraw)||!$('confirm').checked||!reasonOk||!hooks.can('approve');
  for(const button of section.querySelectorAll('[data-month-open]'))button.disabled=locked;
 }
 function render(){
  $('view').hidden=!status;if(!status){$('parts').replaceChildren();controls();return;}
  const byKey=new Map(status.participations.map(item=>[item.key,item])),emissions=[...status.parts,...status.others],types=status.base.types.map(type=>OWN_RUN_TYPES[type]).join(', ');
  $('summary').textContent=status.expectedCount?`${status.period} · ${types}: ${howMany(status.expectedCount,'recibo','recibos')} en ${howMany(new Set(status.participations.map(item=>item.sourceGroupId)).size,'cierre vigente','cierres vigentes')}. Conservados: ${status.coveredCount} en ${howMany(emissions.length,'parte','partes')} (${status.approvedCount+status.others.filter(e=>e.state==='approved').length} ${emissions.length===1?'aprobada':'aprobadas'}). Faltan conservar: ${status.missing.length}.`:`${status.period} · ${types}: no hay liquidaciones propias cerradas. Primero hay que confirmar y cerrar el cálculo del período.`;
  const items=[];
  for(const [index,emission] of emissions.entries()){
   const li=node('li'),own=status.parts.includes(emission),button=node('button','Abrir');
   li.append(node('span',`Parte ${index+1} de ${emissions.length} · ${howMany(emission.recordCount,'recibo','recibos')} · ${numbersText(emission.records,byKey)} · ${stateText(emission)} · preparó ${emission.preparedBy} el ${emission.preparedAt.slice(0,10)}${emission.review?' · revisó '+emission.review.by:''}${own?'':' · con otros datos de emisión (fecha, leyenda, emisor o tipos)'} `));
   button.type='button';button.className='button';button.dataset.monthOpen=emission.id;button.addEventListener('click',()=>hooks.open(emission.id));li.append(button);items.push(li);
  }
  $('parts').replaceChildren(...items);
  // Pantalla corta: las partes quedan plegadas en una línea; con el mes aprobado, las acciones también.
  {const approved=emissions.filter(e=>e.state==='approved').length;$('partssum').textContent=emissions.length?`Ver las ${howMany(emissions.length,'parte','partes')} (${approved===emissions.length?'todas aprobadas':approved+' aprobadas'})`:'Todavía no hay partes';
   const settled=!!status.approved&&!status.missing.length;$('actionsbox').open=!settled;$('actionssum').textContent=settled?'Otras acciones (retirar las emisiones del mes)':'Conservar, revisar y aprobar';}
  const notes=[];
  if(status.duplicates.length)notes.push(`Atención: ${howMany(status.duplicates.length,'recibo figura','recibos figuran')} en más de una emisión vigente (por ejemplo, legajo ${status.duplicates[0].employeeNumber}). Abrí la emisión repetida y retirala antes de seguir: el banco no arma el archivo con recibos repetidos.`);
  if(status.stale.length)notes.push(`${howMany(status.stale.length,'emisión anterior quedó','emisiones anteriores quedaron')} sin vigencia porque cambió un cierre del período después de conservarla${status.stale.length===1?'':'s'}. No se usa${status.stale.length===1?'':'n'}: sus recibos figuran como faltantes y se emiten de nuevo.`);
  if(status.missing.length&&!status.duplicates.length){const plan=ownReceiptMonthPlan(status,OWN_RECEIPT_MONTH_FIRST_PART);notes.push(`Para conservar lo que falta se van a preparar varias partes seguidas (la cantidad se ajusta sola al peso de los recibos). Cada parte tarda entre uno y varios minutos: dejá esta pestaña a la vista. Si se corta, lo ya conservado queda guardado y se sigue desde ahí.${plan.blocked.length?' '+howMany(plan.blocked.length,'recibo queda','recibos quedan')+' fuera porque su legajo ya tiene otro tipo de liquidación emitido por separado.':''}`);}
  if(status.complete)notes.push(status.approved?'El mes está completo y aprobado. En «Archivo para el banco» elegí «Mes entero» para armar la salida con todas las partes.':'El mes está completo. Falta que otra persona (no quien preparó) revise todas las partes y las apruebe.');
  $('notes').textContent=notes.join(' ');
  $('reviewed').textContent=reviewed&&reviewedRows?`Revisadas en esta pantalla: ${howMany(reviewed.length,'parte','partes')}, ${howMany(reviewedRows.length,'recibo','recibos')}, neto total ${formatOwnRunDecimal(ownReceiptMonthNet(reviewedRows))}. Para ver el detalle de una parte, usá «Abrir».`:'Todavía no revisaste las partes en esta pantalla. Primero tocá «Revisar todas las partes»: cuando termine se habilita la casilla de abajo.';
  // Quien preparó no puede aprobar: decirlo antes de que intente, para que no quede trabado frente a una casilla gris.
  {const waiting=emissions.filter(e=>e.state==='prepared'),mine=waiting.length>0&&waiting.every(e=>!e.permissions.canApprove);
   // Lo que ya revisó (cantidad y neto) queda a la vista: el aviso se agrega, no lo reemplaza.
   if(mine)$('reviewed').textContent=(reviewed&&reviewedRows?$('reviewed').textContent+' ':'')+'Tu usuario no puede aprobar estas partes: quien las preparó no puede aprobarlas, y hace falta el permiso de aprobar recibos. Las tiene que revisar y aprobar otra persona desde su sesión.';
   section.dataset.monthMine=mine?'1':'';}
  $('prepare').textContent=status.missing.length?`Conservar lo que falta del mes (${howMany(status.missing.length,'recibo','recibos')})`:'Conservar lo que falta del mes';
  const pending=emissions.filter(emission=>emission.state==='prepared').length;
  $('approve').textContent=pending?`Aprobar las ${pending===1?'parte revisada':pending+' partes revisadas'}`:'Aprobar las partes revisadas';
  // Cartel fijo: qué ya quedó hecho y cuál es el paso que falta, para no dudar si se terminó.
  {const done=$('done'),reviewedOk=!!reviewed&&reviewed.length>0;done.hidden=!(status?.approved||reviewedOk&&pending);done.dataset.state=status?.approved?'approved':'reviewed';
   done.textContent=status?.approved?'✔ Listo: los recibos de este mes están aprobados. No hace falta hacer nada más acá. Ya se puede armar el archivo del banco.':reviewedOk&&pending?`✔ Paso 1 hecho: revisaste ${howMany(reviewed.length,'parte','partes')}. Falta 1 paso: marcá «Revisé todas las partes…» y tocá «${$('approve').textContent}».`:'';}
  controls();
 }
 function forget(){status=null;reviewed=null;reviewedRows=null;$('confirm').checked=false;progress(null);render();}
 // La pantalla retiró los datos (se ocultó, cambió la tarea, la sesión o los permisos).
 function clear(){const was=running;forget();$('reason').value='';$('status').textContent=was?'Se interrumpió la operación del mes. Lo que ya se había conservado o decidido quedó guardado: volvé a «Consultar el mes entero» para seguir desde ahí, sin repetir nada.':'';$('status').dataset.state=was?'warning':'neutral';}
 const partText=p=>`Parte ${p.number} de ${p.total}`+(p.total>p.number?' (estimado)':'');
 function onProgress(p){
  if(p.step==='preview'){progress(p.doneRecords,p.expectedCount);say(`${partText(p)}: calculando y verificando ${howMany(p.recordCount,'recibo','recibos')}… Llevamos ${p.doneRecords} de ${p.expectedCount} recibos del mes conservados. Podés cambiar de pestaña: la conservación sigue.`);}
  else if(p.step==='smaller')say(`${partText(p)}: los recibos pesan más de lo previsto; se vuelve a armar con ${howMany(p.perPart,'recibo','recibos')}. No se recortó nada.`);
  else if(p.step==='prepare')say(`${partText(p)}: previa verificada; conservando ${howMany(p.recordCount,'recibo','recibos')}…`);
  else if(p.step==='kept'){progress(p.doneRecords,p.expectedCount);say(`${partText(p)} conservada. Llevamos ${p.doneRecords} de ${p.expectedCount} recibos del mes.`);}
  else if(p.step==='review'){progress(p.number-1,p.total);say(`Revisando la parte ${p.number} de ${p.total} (${howMany(p.recordCount,'recibo','recibos')}): se lee y se verifica su copia conservada…`);}
  else if(p.step==='approve'||p.step==='withdraw'){progress(p.number-1,p.total);say(`${p.step==='approve'?'Aprobando':'Retirando'} la parte ${p.number} de ${p.total}…`);}
 }
 // Cada operación corre de a una. Un error deja el mes como lo tiene el servidor: se vuelve a consultar para mostrarlo.
 function operate(work){
  if(hooks.locked()||running)return;
  hooks.run(async valid=>{
   running=true;controls();
   try{await work(valid);}
   catch(error){
    if(error?.name==='AbortError'||!valid()||error?.status===401||error?.status===403)throw error;
    progress(null);let base=null;try{base=hooks.base();}catch{/* el formulario cambió: no se vuelve a consultar */}
    if(base){try{status=ownReceiptMonthStatus(await hooks.io.month(base.period),base);}catch{status=null;}}
    if(valid()){render();say(error?.message??'No se completó la operación del mes.','warning');}
   }finally{running=false;controls();}
  });
 }
 $('consult').addEventListener('click',()=>operate(async valid=>{
  const base=hooks.base();forget();say('Consultando el mes entero…');
  const value=ownReceiptMonthStatus(await hooks.io.month(base.period),base);if(!valid())return;
  status=value;render();
  say(!value.expectedCount?'No hay liquidaciones propias cerradas para este período y estos tipos.':value.duplicates.length?'Hay recibos repetidos entre emisiones vigentes. Revisá el aviso antes de seguir.':value.missing.length?`Faltan conservar ${howMany(value.missing.length,'recibo','recibos')} de ${value.expectedCount}. Escribí el motivo y usá «Conservar lo que falta del mes».`:value.approved?'El mes está completo y aprobado.':'El mes está completo; falta la revisión y aprobación de otra persona.',value.duplicates.length?'warning':'neutral');
 }));
 $('prepare').addEventListener('click',()=>{
  const problem=ownReceiptReasonProblem($('reason').value);if(problem){say(problem,'warning');return;}
  operate(async valid=>{
   const base=hooks.base(),reason=$('reason').value;if(!hooks.can('prepare'))throw Error('Tu cuenta no permite conservar recibos.');
   reviewed=null;reviewedRows=null;$('confirm').checked=false;
   const done=await prepareOwnReceiptMonth({io:{...hooks.io,month:()=>hooks.io.month(base.period)},base,reason,valid,onProgress});if(!valid())return;
   status=done.status;progress(null);render();
   say(done.prepared.length?`Listo: se ${done.prepared.length===1?'conservó 1 parte':'conservaron '+done.prepared.length+' partes'} (${howMany(done.rows.length,'recibo','recibos')}, neto ${formatOwnRunDecimal(ownReceiptMonthNet(done.rows))}). El mes tiene sus ${status.expectedCount} recibos conservados. Ahora otra persona debe revisarlos y aprobarlos.`:'No faltaba conservar nada: el mes ya estaba completo.');
  });
 });
 $('review').addEventListener('click',()=>operate(async valid=>{
  const base=hooks.base(),withPdf=$('pdf').checked;reviewed=null;reviewedRows=null;$('confirm').checked=false;controls();
  const done=await reviewOwnReceiptMonth({io:{...hooks.io,month:()=>hooks.io.month(base.period)},base,valid,onProgress,each:withPdf?async(batch,number,total)=>{
   if(!batch.permissions.canDownload)return;
   say(`Parte ${number} de ${total}: armando su PDF de revisión…`);
   await hooks.pdf(batch,`recibos-propios-${base.period}-parte-${number}-de-${total}-revision.pdf`);
  }:null});if(!valid())return;
  status=done.status;reviewed=done.reviewed;reviewedRows=done.rows;progress(null);render();
  say(`Se leyeron y verificaron ${howMany(done.reviewed.length,'parte','partes')} (${howMany(done.rows.length,'recibo','recibos')}). Si está todo bien, marcá la casilla de revisión${status.missing.length?' (ojo: todavía faltan conservar '+status.missing.length+')':''}.`);
  $('confirm').scrollIntoView?.({block:'center'});
  ackDone(`Revisión terminada: ${howMany(done.reviewed.length,'parte','partes')}, ${howMany(done.rows.length,'recibo','recibos')}.`,'Falta un paso para terminar: marcá «Revisé todas las partes del mes y los datos declarados» y tocá «Aprobar».');
 }));
 for(const kind of ['approve','withdraw'])$(kind).addEventListener('click',()=>{
  const problem=!$('confirm').checked?'Marcá la casilla «Revisé todas las partes del mes y los datos declarados».':ownReceiptReasonProblem($('reason').value);if(problem){say(problem,'warning');return;}
  operate(async valid=>{
   const base=hooks.base(),reason=$('reason').value;if(!hooks.can('approve'))throw Error('Tu cuenta no permite aprobar ni retirar recibos.');
   const done=await decideOwnReceiptMonth({io:{...hooks.io,month:()=>hooks.io.month(base.period)},base,kind,reason,reviewed,valid,onProgress});if(!valid())return;
   status=done.status;$('confirm').checked=false;progress(null);if(kind==='withdraw'){reviewed=null;reviewedRows=null;}render();
   say(kind==='approve'?`${howMany(done.decided.length,'parte aprobada','partes aprobadas')}. ${status.approved?'El mes está completo y aprobado: ya se puede armar el archivo del banco con «Mes entero».':'Todavía quedan recibos sin conservar o partes sin aprobar.'}`:`${howMany(done.decided.length,'emisión retirada','emisiones retiradas')}. Sus recibos vuelven a figurar como faltantes.`);
   if(kind==='approve')ackDone(status.approved?'Listo: los recibos del mes quedaron aprobados.':`Listo: ${howMany(done.decided.length,'parte aprobada','partes aprobadas')}.`,status.approved?'Terminaste. No hace falta hacer nada más en esta pantalla.':'Todavía quedan partes sin aprobar o recibos sin conservar.');
  });
 });
 $('reason').addEventListener('reason-default',()=>controls());$('reason').addEventListener('input',controls);$('confirm').addEventListener('change',controls);
 render();
 return {clear,controls,note:(text,state='warning')=>{$('status').textContent=text;$('status').dataset.state=state;},get running(){return running;}};
}

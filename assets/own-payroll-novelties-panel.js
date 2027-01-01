import {ownNoveltyBootstrap,ownNoveltyDetail,ownNoveltyCommand,ownNoveltyReceipt,ownNoveltyWriteAttempt,prepareOwnNoveltyReview,ownNoveltyCsv,OWN_NOVELTY_READ,OWN_NOVELTY_CAPS} from './own-payroll-novelties-model.js';
import {ownRunWorkspaceAccess,OWN_RUN_TYPES} from './own-payroll-run-workspace-model.js';
import {salarySerialized} from './native-salary-catalog-model.js';
import {GRH_CONCEPTS,searchConcepts,conceptInfo,conceptLabel,CONCEPT_GROUPS} from './grh-concept-dictionary.js';
// Conceptos que GRH cargó con unidades (días, horas, cantidad o porcentaje) en las novedades de agosto a noviembre de 2026.
// En los demás el campo no se muestra: se cargan sólo con importe. Un código fuera del diccionario muestra el campo.
export const OWN_NOVELTY_UNIT_CONCEPTS=new Set('19,44,47,90,95,101,102,107,144,195,203,206,209,210,224,301,302,313,314,316,319,459,550,560,601,602,603,640,645,647,670,682'.split(','));
import {GRH_ENTITY_FORMATS,readEntityTxt,resolveEntityRows,entityFormat,entityFormatNeedsScale,entityConceptSuggestion,entityFormatsForLength,entityFormatsForFile,lowestLegajoChoices,pastedSheetCells,pastedSheetSuggestion,pastedSheetValues,readPastedSheet} from './grh-entity-formats.js';
import {countWords} from './count-words.js';
import {readSpreadsheetInput} from './spreadsheet-table-intake.js';
import {OWN_NOVELTY_MOVEMENT_OTHER,ownNoveltyMovementValue,ownNoveltyRowExtras} from './own-payroll-novelties-extra.js';
import {GRH_COST_CENTERS,costCenterCode,costCenterHint} from './grh-cost-centers.js';
import {ownNoveltyImportPage,ownNoveltyImportResolution} from './own-payroll-novelty-import-review.js';
import {PAGE_PRIVACY_EVENT,pageWithdrawn,pageWithdrawnMessage} from './page-privacy.js';
import {mountListPager,forgetListPager} from './list-pager.js';
import {ackDone,showActionAck,plainFailure} from './action-ack.js';
import {formatMonthEs} from './date-es.js';
const endpoint='/api/internal-own-payroll-novelties',node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const labels={draft:'Borrador',submitted:'En revisión',approved:'Aprobado',rejected:'Rechazado',cancelled:'Cancelado'};
const money=v=>{if(v===null)return 'No informado';const n=BigInt(v),a=n<0n?-n:n;return (n<0n?'-':'')+(a/100n).toString()+','+String(a%100n).padStart(2,'0');};
// Sólo para leer: con separador de miles. Los importes editables siguen saliendo de money(), sin separador.
const pesos=v=>{const [whole,cents]=money(v).split(',');return whole.replace(/\B(?=(\d{3})+$)/g,'.')+(cents!==undefined?','+cents:'');};
const cents=v=>{if(v.trim()==='')return null;const s=v.trim().replace(',','.');if(!/^-?(0|[1-9]\d{0,15})(\.\d{1,2})?$/.test(s)||/^-0(\.0+)?$/.test(s))throw Error('El importe admite hasta dos decimales, sin redondeo.');const [a,b='']=s.replace('-','').split('.');return ((BigInt(a)*100n+BigInt(b.padEnd(2,'0')))*(s.startsWith('-')?-1n:1n)).toString();};
const sha=async v=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(salarySerialized(v))))].map(n=>n.toString(16).padStart(2,'0')).join('');
export function mountOwnPayrollNovelties(container,onLock=()=>{}){
 if(!container)return null;
 const style=node('link');style.rel='stylesheet';style.href=new URL('./own-payroll-novelties-panel.css',import.meta.url).href;document.head.append(style);
 container.className='own-novelties';container.innerHTML=`<header><p class="eyebrow">Novedades del mes</p><h2>Para uno o varios legajos</h2><p>Elegí a quién y qué novedad, y revisá todas las filas antes de guardar. Después la aprueba otra persona.</p></header><ol class="own-novelties-progress" data-n-progress aria-label="Pasos para cargar novedades"><li data-step="1"><b>1</b><span>Elegí las personas</span></li><li data-step="2"><b>2</b><span>Concepto e importe</span></li><li data-step="3"><b>3</b><span>Revisá y guardá</span></li><li data-step="4"><b>4</b><span>Se aprueba</span></li></ol>
 <button type="button" data-n-refresh aria-label="Volver a consultar legajos y lotes">Actualizar</button><p role="status" aria-live="polite" data-n-status>Consultando legajos y lotes…</p>
 <div data-n-content hidden><fieldset data-n-fields><legend>1. Armar el lote</legend><div class="own-novelties-grid"><label>Período<input type="month" data-n-period></label><label>Tipo de liquidación<select data-n-type></select></label></div>
 <div class="own-novelties-step"><span class="own-novelties-step-n" aria-hidden="true">1</span><div><strong>¿A quién?</strong><span>Escribí un legajo o un apellido. Podés pegar varios legajos separados por coma o espacio.</span></div></div>
 <div class="own-novelties-picker"><label>Legajo o apellido<input type="search" data-n-search placeholder="Ej.: 571 · Alonso · 571, 1000, 1003" autocomplete="off"></label><button type="button" data-n-add-many hidden>Elegir estos legajos</button></div>
 <div data-n-chips class="own-novelties-chips" aria-label="Legajos elegidos"></div><p data-n-selection class="own-novelties-muted"></p><div data-n-people class="own-novelties-results"></div><div class="own-novelties-actions own-novelties-pager" data-n-pager hidden><button type="button" data-n-previous>Anterior</button><span data-n-page></span><button type="button" data-n-next>Siguiente</button></div>
 <div class="own-novelties-actions"><button type="button" data-n-select-all>Elegir todo el padrón</button><button type="button" data-n-clear-selection>Quitar todos</button></div>
 <div class="own-novelties-step"><span class="own-novelties-step-n" aria-hidden="true">2</span><div><strong>¿Qué novedad?</strong><span>Escribí el código o el nombre del concepto y el importe. Si el concepto se carga en días, horas o cantidad, aparece el campo para completarlo.</span></div></div>
 <div class="own-novelties-grid"><label class="own-novelties-concept">Concepto<input data-n-concept list="ownNoveltyConcepts" autocomplete="off" placeholder="Nombre o número: sindicato, presentismo, 638…"><small data-n-concept-hint aria-live="polite"></small></label><label data-n-quantity-box hidden>Unidades (días, horas o cantidad)<input inputmode="decimal" data-n-quantity placeholder="Ej.: 2 o 2,5"></label><label>Importe en pesos<input inputmode="decimal" data-n-amount placeholder="Sólo si corresponde"></label></div>
 <datalist id="ownNoveltyConcepts">${GRH_CONCEPTS.slice().sort((a,b)=>Number(b.novelty)-Number(a.novelty)||b.uses-a.uses||Number(a.code)-Number(b.code)).map(c=>`<option value="${c.code}" label="${c.label.replace(/"/g,'&quot;')} · ${CONCEPT_GROUPS[c.group]}"></option>`).join('')}</datalist>
 <datalist id="ownNoveltyCostCenters">${GRH_COST_CENTERS.map(c=>`<option value="${c.code}" label="${c.label}"></option>`).join('')}</datalist>
 <details class="own-novelties-more"><summary>Más datos (opcional): centro de costo, mes de ajuste, movimiento, instrumento legal, observación</summary>
 <div class="own-novelties-grid"><label class="own-novelties-concept">Centro de costo<input data-n-cost list="ownNoveltyCostCenters" autocomplete="off" placeholder="Nombre o número: servicios públicos, 2…"><small data-n-cost-hint aria-live="polite"></small></label><label>Mes de ajuste<input type="month" data-n-adjustment></label><label>Movimiento<select data-n-movement><option value="">Sin movimiento</option><option value="standard">Normal</option><option value="adjustment">Ajuste</option><option value="${OWN_NOVELTY_MOVEMENT_OTHER}">Otro movimiento documentado</option></select></label><label data-n-movement-other-box hidden>Movimiento tal como figura en el origen<input data-n-movement-other maxlength="32" autocomplete="off" spellcheck="false" placeholder="Ej.: m"><small>Se guarda igual que en el documento o sistema de origen, sin interpretarlo.</small></label></div>
 <label>Instrumento legal<input maxlength="160" data-n-legal placeholder="Resolución, decreto u ordenanza"></label><label>Observación<textarea rows="2" maxlength="500" data-n-observation></textarea></label><label class="own-novelties-check"><input type="checkbox" data-n-forced>Importe forzado: exige fundamento y una regla expresa antes del cálculo.</label></details>
 <button type="button" data-n-add>Agregar a los legajos seleccionados</button><p>Lo que dejes vacío queda sin informar; no se toma como cero. Si el concepto le corresponde a cada persona lo resuelve la liquidación.</p>
 <details class="own-novelties-import" data-n-import-box><summary>Importar archivo TXT de una entidad (mutuales, sindicatos, OSEP, IPV, MAYOR/FULL, RETRO…)</summary>
 <p>Usá el archivo tal como lo manda la entidad, sin convertirlo ni pasarlo a otro formato: el formato, el concepto y los decimales se proponen solos. Cada DNI se busca entre los legajos activos. Lo que no tiene legajo activo se informa y no se agrega. Revisá todas las filas y elegí un solo legajo para cada persona con varias opciones; esas elecciones deben estar completas antes de agregar las filas con legajo. Después revisás y enviás el lote como siempre.</p>
 <div class="own-novelties-grid"><label>Archivo de la entidad (.txt)<input type="file" accept=".txt,.TXT" data-n-import-file></label><label>Formato<select data-n-import-format>${GRH_ENTITY_FORMATS.map(x=>`<option value="${x.id}">${x.label}</option>`).join('')}</select></label><label>Concepto del archivo<input data-n-import-concept list="ownNoveltyConcepts" autocomplete="off" placeholder="Ej.: 638"></label><label data-n-import-scale-box hidden>Decimales de los campos sin punto<select data-n-import-scale><option value="">Elegí</option><option>0</option><option>1</option><option>2</option><option>3</option><option>4</option></select></label></div>
 <label class="own-novelties-check"><input type="checkbox" data-n-import-sum>Sumar los renglones repetidos del mismo DNI o legajo</label>
 <label class="own-novelties-check"><input type="checkbox" data-n-import-zero>No cargar los renglones con cantidad e importe en cero (GRH tampoco los carga); se informa cuántos quedan afuera</label>
 <label class="own-novelties-check" data-n-import-cents-box hidden><input type="checkbox" data-n-import-cents>Cargar con los centavos que factura la entidad (GRH viene cargando pesos enteros)</label><p data-n-import-hint class="own-novelties-muted" role="status" aria-live="polite"></p>
 <button type="button" data-n-import-read>Leer el archivo y ubicar cada legajo</button>
 <details class="own-novelties-paste" data-n-paste-box><summary>¿Te mandaron una planilla de Excel en lugar de un TXT? Pegá las filas acá</summary>
 <p>Copiá en Excel las filas con sus títulos (por ejemplo legajo e importe) y pegalas. Elegís de las listas qué columna es cada cosa; no hace falta armar un TXT. Valen las mismas opciones de arriba para repetidos y ceros.</p>
 <label>Subí el archivo Excel, CSV o TXT de la planilla <input type="file" accept=".xlsx,.csv,.txt" data-n-paste-file></label>
 <label>O pegá las filas copiadas de la planilla<textarea data-n-paste rows="4" spellcheck="false" autocomplete="off" placeholder="Hacé clic acá y pegá (Ctrl+V)"></textarea></label>
 <div class="own-novelties-grid" data-n-paste-columns hidden><label>Columna que identifica a la persona<select data-n-paste-identity></select></label><label>Esa columna trae<select data-n-paste-kind><option value="legajo">Legajo</option><option value="dni">DNI</option></select></label><label>Columna del importe<select data-n-paste-amount></select></label><label>Columna de la cantidad<select data-n-paste-quantity></select></label><label>Columna del concepto, si la planilla trae varios<select data-n-paste-concept-column></select></label><label>Concepto de la planilla<input data-n-paste-concept list="ownNoveltyConcepts" autocomplete="off" placeholder="Ej.: 678"></label><label>Dejar filas afuera según una columna<select data-n-paste-filter></select></label></div>
 <fieldset class="own-novelties-paste-values" data-n-paste-values hidden><legend>Destildá lo que no se descuenta</legend><div data-n-paste-value-list></div></fieldset>
 <p data-n-paste-hint class="own-novelties-muted" role="status" aria-live="polite"></p>
 <button type="button" data-n-paste-read>Leer la planilla y ubicar cada legajo</button></details>
 <div data-n-import-result role="status" aria-live="polite"></div></details></fieldset>
 <p data-n-restored class="own-novelties-restored" role="status" aria-live="polite" hidden></p>
 <section data-n-draft hidden><h3>2. Revisar todas las filas</h3><p data-n-count></p><button type="button" data-n-review class="primary own-novelties-big">Revisar y guardar</button><div data-n-rows></div></section>
 <section data-n-batches id="lotesGuardados" aria-labelledby="ownBatchesTitle"><h3 id="ownBatchesTitle">Lotes guardados y aprobaciones</h3><label>Lote<select data-n-batch></select></label><button type="button" data-n-open>Consultar lote completo</button><p class="own-novelties-detail-line" data-n-detail-line role="status" aria-live="polite" hidden></p><div class="own-novelties-actions own-novelties-decisions" data-n-decisions></div><button type="button" data-n-download hidden>Descargar CSV completo de revisión</button><div data-n-detail></div></section>
 <section data-n-confirm-box hidden><p data-n-reviewed></p><label class="own-novelties-check"><input type="checkbox" data-n-confirm>Revisé el lote completo, sus legajos, período, tipo y valores.</label></section></div>
 <div class="own-novelties-actions"><button type="button" data-n-send hidden>Guardar y enviar a aprobación</button><button type="button" data-n-recover hidden>Recuperar el mismo intento</button><button type="button" data-n-revise hidden>Revisar intento no registrado</button><button type="button" data-n-new hidden>Nueva preparación</button></div>`;
 const $=key=>container.querySelector('[data-n-'+key+']');for(const [value,label]of Object.entries(OWN_RUN_TYPES))$('type').append(new Option(label,value));
 let access=null,boot=null,rows=[],selected=new Set(),prepared=null,detail=null,attempt=null,receipt=null,busy=false,external=false,stopped=false,sequence=0,page=0,notFound=false,controller=null;
 const contractsByLegajo=new Map();
 // Only an unsent draft is kept in memory while hidden. Restoring it requires the same account, authority and current identities.
 let parked=null;const PARK_MS=30*60*1000;
 const relevantCaps=caps=>[...caps].filter(c=>OWN_NOVELTY_READ.includes(c)||Object.values(OWN_NOVELTY_CAPS).includes(c)||c==='payroll.novelty.export').sort();
 const sameCaps=(a,b)=>JSON.stringify(relevantCaps(a))===JSON.stringify(relevantCaps(b));
 const live=()=>!stopped&&!pageWithdrawn()&&container.isConnected;
 const can=command=>live()&&OWN_NOVELTY_READ.every(c=>access?.caps.has(c))&&(!command||access.caps.has(OWN_NOVELTY_CAPS[command]));
 const status=text=>{$('status').textContent=text;};
 const lock=()=>onLock(busy||!!attempt&&!receipt);
 function progress(){const host=$('progress');if(!host)return;const done=[selected.size>0||rows.length>0,rows.length>0,!!receipt,receipt?.snapshot?.status==='submitted'||receipt?.snapshot?.status==='approved'];const current=done.findIndex(x=>!x);host.querySelectorAll('li').forEach((li,i)=>{li.classList.toggle('is-done',done[i]&&i!==current);li.classList.toggle('is-current',i===(current<0?3:current));});}
 function controls(){progress();
  $('fields').disabled=busy||external||!!attempt||!can('prepare')||!boot?.permissions.canPrepare;
  for(const input of $('rows').querySelectorAll('input,button'))input.disabled=$('fields').disabled;
  for(const key of ['review','open','batch'])$(key).disabled=busy||external||!!attempt||!can();
  $('refresh').disabled=busy||external||pageWithdrawn()||!container.isConnected;$('confirm').disabled=busy||external||!!attempt||!prepared;
  $('send').hidden=(!prepared&&!attempt)||!!receipt;$('send').disabled=busy||external||!can(attempt?.body.command??prepared?.command)||!attempt&&!$('confirm').checked;
  $('send').textContent=attempt?'Reintentar el mismo envío':prepared?.command==='prepare'?'Guardar y enviar a aprobación':prepared?.command==='approve'?'Aprobar lote':prepared?.command==='submit'?'Enviar a revisión':prepared?.command==='reject'?'Rechazar lote':'Cancelar lote completo';
  $('recover').hidden=!attempt||!!receipt;$('recover').disabled=busy||external||!can(attempt?.body.command);
  $('new').hidden=!receipt;$('new').disabled=busy||external||!can();$('revise').hidden=!notFound||!attempt;$('revise').disabled=busy||external||!can();
  $('download').disabled=busy||external||!!attempt||!can()||!access?.caps.has('payroll.novelty.export')||!detail?.rows.every(r=>r.identityCurrent);
  for(const b of $('decisions').querySelectorAll('button'))b.disabled=busy||external||!!attempt||!can(b.dataset.command);
  container.setAttribute('aria-busy',String(busy));lock();
 }
 function invalidate(){if(attempt)return;prepared=null;$('confirm').checked=false;$('confirm-box').hidden=true;controls();}
 function withdraw(message,keep=false){
  if(keep&&!attempt&&access?.caps.has(OWN_NOVELTY_CAPS.prepare)&&boot?.permissions.canPrepare&&rows.length)parked={key:access.key,caps:relevantCaps(access.caps),period:$('period').value,type:$('type').value,rows:structuredClone(rows),at:Date.now()};else if(!keep||attempt)parked=null;
  if(keep&&parked)message+=` Tu lote sin guardar (${countWords(parked.rows.length,'fila','filas')}) se conserva y se recupera al volver.`;
  $('restored').hidden=true;$('restored').textContent='';$('draft').hidden=true;$('count').textContent='';
  sequence++;controller?.abort();invalidateEntity();entityRoster=null;entityChoices=new Map();entityInput='';entityScaleFor=null;entityTwo=false;entityOwn='';entitySuggested='';pastedFor='';
  for(const key of ['import-hint','paste-hint'])$(key).textContent='';$('paste-value-list').replaceChildren();for(const key of ['paste-identity','paste-amount','paste-quantity','paste-filter'])$(key).replaceChildren();$('paste-kind').value='legajo';$('paste-columns').hidden=true;$('paste-values').hidden=true;
  stopped=true;access=null;boot=null;contractsByLegajo.clear();rows=[];selected.clear();prepared=null;detail=null;receipt=null;notFound=false;
  $('content').hidden=true;for(const key of ['people','chips','rows','detail','decisions'])$(key).replaceChildren();$('detail-line').hidden=true;$('batch').replaceChildren();for(const e of container.querySelectorAll('input,textarea'))if(e.type==='checkbox')e.checked=false;else e.value='';$('type').value='monthly';$('confirm-box').hidden=true;$('download').hidden=true;status(message);controls();
 }
 async function request(url,options={}){const token=sequence,response=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:controller?.signal,...options}),value=await response.json();if(token!==sequence||!live())throw Object.assign(Error('Vista retirada.'),{name:'AbortError'});if(!response.ok||value.ok===false)throw Object.assign(Error(value.error??'No se confirmó la consulta.'),{status:response.status,code:value.code});return value;}
 async function authorized(command){const next=ownRunWorkspaceAccess(await request('/api/internal-auth'));if(access&&next.key!==access.key||attempt&&next.key!==attempt.accessKey)throw Object.assign(Error('Cambió la sesión o el ámbito. Recuperá el intento desde su cuenta original.'),{status:403});access=next;if(!can(command))throw Object.assign(Error('Tu cuenta no permite esta operación.'),{status:403});}
 async function work(operation){if(busy||external||!live())return;busy=true;controller=new AbortController();const token=sequence;controls();try{await operation();}catch(e){if(token===sequence){if([401,403].includes(e.status))withdraw(e.message);else if(e.name!=='AbortError')status(e.message);}}finally{busy=false;controls();}}
 // Picker: nothing is listed until something is typed; elected legajos show as chips. Several legajos can be pasted at once.
 const legajoList=q=>{const parts=q.split(/[\s,;]+/).filter(Boolean);return parts.length>1&&parts.every(p=>/^\d{1,12}$/.test(p))?parts:null;};
 function matchLegajos(codes){
  const unique=[],ambiguous=[],missing=[];
  for(const code of new Set(codes)){
   const contracts=contractsByLegajo.get(code)??[];
   if(contracts.length===1)unique.push(contracts[0]);
   else if(contracts.length>1)ambiguous.push(code);
   else missing.push(code);
  }
  return {unique,ambiguous,missing};
 }
 function renderPeople(){
  const raw=$('search').value.trim(),query=raw.toLocaleLowerCase('es'),all=boot?.subjects??[],many=legajoList(raw);
  const filtered=!query||many?[]:all.filter(s=>(s.legajo+' '+(s.employeeName??'')+' '+(s.dni??'')).toLocaleLowerCase('es').includes(query)).sort((a,b)=>(a.legajo===raw?-1:0)-(b.legajo===raw?-1:0)||Number(a.legajo)-Number(b.legajo));
  page=Math.min(page,Math.max(0,Math.ceil(filtered.length/12)-1));$('people').replaceChildren();
  for(const s of filtered.slice(page*12,page*12+12)){
   const label=node('label');label.className='own-novelties-check own-novelties-person';
   const check=node('input');check.type='checkbox';check.checked=selected.has(s.contractId);check.dataset.contract=s.contractId;
   check.addEventListener('change',()=>{if(attempt)return;check.checked?selected.add(s.contractId):selected.delete(s.contractId);invalidate();renderPeople();});
   const name=node('span');name.append(node('b',s.legajo),document.createTextNode(' · '+(s.employeeName??'Nombre no informado')));
   if(contractsByLegajo.get(s.legajo)?.length>1)name.append(node('small',' · Contrato '+s.contractId));
   label.append(check,name);$('people').append(label);
  }
  if(query&&!many&&!filtered.length)$('people').append(node('p','No hay legajos que coincidan con «'+raw+'».'));
  $('add-many').hidden=!many;
  if(many){
   const {unique,ambiguous,missing}=matchLegajos(many);
   $('add-many').disabled=!unique.length;
   $('add-many').textContent='Elegir '+countWords(unique.length,'legajo identificado','legajos identificados');
   if(ambiguous.length)$('people').append(node('p','Con más de un contrato: '+ambiguous.join(', ')+'. Buscá cada legajo por separado para elegir su contrato.'));
   if(missing.length)$('people').append(node('p','Sin coincidencia en el padrón: '+missing.join(', ')+'.'));
  }
  $('pager').hidden=filtered.length<=12;$('page').textContent=`Página ${page+1} de ${Math.max(1,Math.ceil(filtered.length/12))} · ${filtered.length} coincidencias`;$('previous').disabled=page===0;$('next').disabled=(page+1)*12>=filtered.length;
  const chosen=all.filter(s=>selected.has(s.contractId));$('chips').replaceChildren(...chosen.slice(0,40).map(s=>{const chip=node('span');chip.className='own-novelties-chip';chip.append(node('span',s.legajo+' · '+(s.employeeName??'Nombre no informado')));const x=node('button','×');x.type='button';x.setAttribute('aria-label','Quitar legajo '+s.legajo);x.addEventListener('click',()=>{if(attempt)return;selected.delete(s.contractId);invalidate();renderPeople();});chip.append(x);return chip;}));
  if(chosen.length>40)$('chips').append(node('span','… y '+(chosen.length-40)+' más'));
  $('selection').textContent=selected.size?`${selected.size} ${selected.size===1?'legajo elegido':'legajos elegidos'} de ${all.length}.`:query?'Marcá los legajos de la lista.':`Escribí para buscar entre ${countWords(all.length,'legajo','legajos')}.`;
 }
 function table(host,items,editable=false){host.replaceChildren();const wrap=node('div');wrap.className='own-novelties-table';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','Filas completas del lote');const table=node('table'),head=node('thead'),hr=node('tr'),people=new Map((boot?.subjects??[]).map(s=>[s.contractId,s.employeeName]));for(const label of ['Fila','Persona','Concepto','Unidades','Importe en pesos','Otros datos',...(editable?['Acción']:[])])hr.append(node('th',label));head.append(hr);table.append(head);const body=node('tbody');
  for(const item of items){const r=item.values??item,tr=node('tr');for(const [i,value]of [r.rowOrdinal,r.legajo,r.conceptSourceId,r.quantityDecimal??'No informado',money(r.amountCents)].entries()){
   const td=node('td');if(editable&&i>=2){const input=node('input');input.inputMode=i===2?'numeric':'decimal';input.setAttribute('aria-label',`${['','','Concepto','Unidades','Importe'][i]} fila ${r.rowOrdinal}`);input.value=i===3?r.quantityDecimal??'':i===4?r.amountCents===null?'':money(r.amountCents):r.conceptSourceId;input.disabled=busy||external||!!attempt;
    if(i===2){const known=conceptInfo(r.conceptSourceId);input.title=known?known.label:'';}input.addEventListener('change',()=>{if(attempt)return;try{const next={...r};if(i===2)next.conceptSourceId=input.value.trim();if(i===3)next.quantityDecimal=input.value.trim().replace(',','.')||null;if(i===4)next.amountCents=cents(input.value);const candidate=rows.map(v=>v===r?next:v);ownNoveltyCommand(bodyValue(candidate));rows=candidate;invalidate();renderRows();}catch(e){status(e.message);renderRows();}});td.append(input);if(i===2){const known=conceptInfo(r.conceptSourceId);if(known)td.append(node('small',known.label));}
   }else if(i===1){const name=item.subject?.employeeName??people.get(r.contractId)??null;td.className='own-novelties-who';td.append(node('b','Legajo '+value));if(name)td.append(node('span',name));}
   else if(i===2){const known=conceptInfo(value);td.textContent=known?known.code+' · '+known.label:String(value);}
   else td.textContent=String(value);tr.append(td);
  }{const td=node('td'),extras=ownNoveltyRowExtras(r);td.className='own-novelties-extras';if(extras.length)for(const text of extras)td.append(node('span',text));else td.textContent='—';tr.append(td);}
  if(editable){const td=node('td'),remove=node('button','Retirar fila '+r.rowOrdinal);remove.type='button';remove.disabled=busy||external||!!attempt;remove.addEventListener('click',()=>{if(attempt)return;rows=rows.filter(x=>x!==r).map((x,i)=>({...x,rowOrdinal:i+1}));invalidate();renderRows();});td.append(remove);tr.append(td);}body.append(tr);}
  // Tablas largas: se ven de a 10 filas con «Mostrar 10 más», «Mostrar todas» y un buscador por legajo, nombre o concepto.
  body.dataset.mcPager='10';body.dataset.mcPagerMode='more';body.dataset.mcPagerNoun='filas';body.dataset.mcPagerPlaceholder='Legajo, nombre o concepto';if(editable)body.dataset.mcPagerKey='own-novelties-draft';
  table.append(body);wrap.append(table);host.append(wrap);mountListPager(body);
 }
 const bodyValue=(values=rows)=>({command:'prepare',periodMonth:$('period').value+'-01',payrollType:$('type').value,rows:values,reviewConfirmed:true});
 function renderRows(){$('draft').hidden=rows.length===0;if(!rows.length)forgetListPager('own-novelties-draft');$('count').textContent=`${countWords(rows.length,'fila','filas')} en el lote completo. Se guardan todas, aunque la tabla muestre sólo algunas.`;table($('rows'),rows,true);controls();}
 async function bootstrap(){
  const data=ownNoveltyBootstrap((await request(endpoint+'?resource=bootstrap')).data);
  boot=data;
  contractsByLegajo.clear();
  for(const subject of data.subjects){
   const matches=contractsByLegajo.get(subject.legajo);
   if(matches)matches.push(subject);else contractsByLegajo.set(subject.legajo,[subject]);
  }
  $('content').hidden=false;
  if(!$('period').value){const d=new Date();d.setDate(1);$('period').value=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');}
  $('batch').replaceChildren(new Option('Elegir lote…',''),...boot.batches.map(b=>new Option(`${b.periodMonth.slice(0,7)} · ${OWN_RUN_TYPES[b.payrollType]} · ${countWords(b.rowCount,'fila','filas')} · ${labels[b.status]}`,b.id)));
  // Un enlace con ?batchId= (bandeja de aprobaciones) deja elegido ese lote; abrirlo sigue siendo un clic.
  {let wanted=null;try{wanted=new URL(location.href).searchParams.get('batchId');}catch{}if(wanted&&boot.batches.some(b=>b.id===wanted))$('batch').value=wanted;}
  renderPeople();controls();restoreParked();return data;
 }
 // Restore only rows whose own contract and identity still match the freshly authorized census.
 function restoreParked(){const p=parked;parked=null;if(!p||rows.length||attempt||!access)return;const note=text=>{$('restored').textContent=text;$('restored').hidden=false;};
  if(p.key!==access.key)return note('El lote que estaba sin guardar no se recuperó porque cambió la cuenta o el ámbito.');
  if(!sameCaps(p.caps,access.caps)||!can('prepare')||!boot.permissions.canPrepare)return note('El lote que estaba sin guardar no se recuperó porque cambió la autorización para prepararlo.');
  if(Date.now()-p.at>PARK_MS)return note('El lote que estaba sin guardar no se recuperó: pasó más de media hora desde que se retiró. Cargalo de nuevo.');
  const known=new Map(boot.subjects.map(x=>[x.contractId,x])),kept=p.rows.filter(r=>{const x=known.get(r.contractId);return x&&x.identityToken===r.identityToken&&String(x.legajo)===String(r.legajo);});
  $('period').value=p.period;$('type').value=p.type;
  try{rows=kept.length?structuredClone(ownNoveltyCommand(bodyValue(kept.map((r,i)=>({...r,rowOrdinal:i+1})))).rows):[];}catch{rows=[];renderRows();return note('El lote que estaba sin guardar ya no pasó la validación. Revisalo y cargalo de nuevo.');}
  renderRows();const lost=p.rows.length-rows.length;
  note(rows.length?`Recuperé tu lote sin guardar: ${countWords(rows.length,'fila','filas')}.${lost?` ${countWords(lost,'fila no volvió','filas no volvieron')} porque ese legajo cambió.`:''} Revisalo antes de enviarlo.`:'El lote que estaba sin guardar no se pudo recuperar: los legajos cambiaron. Cargalo de nuevo.');}
 async function refresh(){invalidateEntity();entityRoster=null;stopped=false;await work(async()=>{await authorized();await bootstrap();status('Legajos y lotes al día. Ya podés cargar.');});}
 async function verifiedDetail(id){const token=sequence,value=ownNoveltyDetail((await request(endpoint+'?resource=detail&id='+encodeURIComponent(id))).data,id);if(value.rowsSha256!==await sha(value.rows.map(({values,subject})=>({values,subject}))))throw Error('No se verificó el lote completo.');if(token!==sequence||!live())throw Object.assign(Error('Vista retirada.'),{name:'AbortError'});return value;}
 // Regla vigente (12/11/2026): un lote con importes forzados lo aprueba una persona distinta de quien lo preparó. Un lote
 // viejo que quedó presentado con una revisión, de cuando hacían falta dos, lo confirma ese mismo revisor.
 const forcedReviewText=value=>value.approvals.length===0?(value.status==='submitted'?'falta la revisión de otra persona':'sin revisiones'):countWords(value.approvals.length,'revisión independiente','revisiones independientes')+(value.status==='submitted'?'; quien la hizo puede confirmarla para aprobar el lote':'');
 // Acuse grande después de guardar, enviar, aprobar, rechazar o cancelar: en verde lo que quedó, en rojo qué pasó y qué hacer.
 const DOING={prepare:'guardar y enviar el lote',submit:'enviar el lote a aprobación',approve:'aprobar el lote',reject:'rechazar el lote',cancel:'cancelar el lote'};
 const DONE={prepare:'se guardó el lote',submit:'se envió a aprobación el lote',approve:'se aprobó el lote',reject:'se rechazó el lote',cancel:'se canceló el lote'};
 const NEXT={prepare:'Queda guardado sin enviar: envialo a revisión desde «Ver y cancelar lotes guardados».',submit:'Le aparece a quien aprueba en «Aprobar lo del mes». Lo aprueba otra persona.',approve:'Ya cuenta para calcular el período en Liquidaciones.',reject:'No se va a liquidar. Quien lo preparó lo puede corregir y cargar de nuevo.',cancel:'Sus filas no se van a liquidar. El historial del lote se conserva.'};
 const lotName=snap=>'de '+(formatMonthEs(String(snap.periodMonth).slice(0,7))||String(snap.periodMonth).slice(0,7))+' ('+countWords(snap.rowCount,'fila','filas')+')';
 function ackReceipt(command){if(!receipt?.snapshot)return;const snap=receipt.snapshot,c=command==='prepare'&&snap.status==='submitted'?'submit':command;ackDone('Listo: '+DONE[c]+' '+lotName(snap)+'.',NEXT[c]);}
 function ackWriteFailure(e,command){const f=plainFailure(e),pending=!!attempt&&!receipt&&(!e.status||e.status>=500||e.name==='AbortError');showActionAck({tone:'error',title:'No se pudo '+(DOING[command]??'registrar la decisión')+'.',detail:pending?'No sabemos si quedó registrado: la respuesta no llegó bien. '+f.what:f.what,todo:pending?'No empieces de nuevo. Tocá «Recuperar el mismo intento» para ver si quedó registrado; si no quedó, «Reintentar el mismo envío» manda exactamente lo mismo, sin duplicar.':f.todo});}
 function showDetail(value){detail=value;table($('detail'),value.rows);
  // Resumen de una línea y las decisiones arriba de la tabla: no hace falta bajar por todas las filas para decidir.
  $('detail-line').textContent=`${labels[value.status]} · ${countWords(value.rowCount,'fila','filas')} · ${value.periodMonth.slice(0,7)} · ${OWN_RUN_TYPES[value.payrollType]}${value.rows.some(r=>r.values.forced)?' · importes forzados: '+forcedReviewText(value):''}`;$('detail-line').hidden=false;$('decisions').replaceChildren();
  for(const command of value.status==='draft'?['submit','cancel']:value.status==='submitted'?['approve','reject','cancel']:value.status==='approved'?['cancel']:[]){if(!can(command))continue;const button=node('button',{submit:'Enviar a revisión',approve:'Revisar aprobación',reject:'Revisar rechazo',cancel:'Revisar cancelación completa'}[command]);button.type='button';button.className='own-novelties-big';button.dataset.command=command;button.addEventListener('click',()=>work(async()=>{await authorized(command);const current=await verifiedDetail(detail.id);if(salarySerialized(current)!==salarySerialized(detail))throw Error('Cambió el lote revisado. Actualizá su detalle.');prepared=ownNoveltyCommand({command,batchId:detail.id,expectedRevision:detail.revision,reasonReference:['reject','cancel'].includes(command)?'ref:'+crypto.randomUUID():null,reviewConfirmed:true});$('reviewed').textContent=`${command==='cancel'?'Cancelar':command==='reject'?'Rechazar':command==='approve'?'Aprobar':'Enviar a revisión'} ${detail.rowCount===1?'la fila':'las '+detail.rowCount+' filas'} del lote completo. Los antecedentes se conservan.`;$('confirm-box').hidden=false;$('confirm').checked=false;controls();setTimeout(()=>{$('confirm-box').scrollIntoView({block:'nearest'});$('confirm').focus({preventScroll:true});},0);}));$('decisions').append(button);}
  $('download').hidden=false;controls();
 }
 $('add').addEventListener('click',()=>{if(busy||external||attempt||!can('prepare'))return;try{const chosen=boot.subjects.filter(s=>selected.has(s.contractId));if(!chosen.length)throw Error('Elegí al menos un legajo.');const costCenter=costCenterCode($('cost').value)||null;if(costCenter===null&&$('cost').value.trim())throw Error('Elegí el centro de costo de la lista o escribí su número.');const added=chosen.map((s,i)=>({rowOrdinal:rows.length+i+1,legajo:s.legajo,contractId:s.contractId,identityToken:s.identityToken,conceptSourceId:$('concept').value.trim(),costCenterSourceId:costCenter,adjustmentMonth:$('adjustment').value?$('adjustment').value+'-01':null,quantityDecimal:$('quantity').value.trim().replace(',','.')||null,amountCents:cents($('amount').value),movementType:ownNoveltyMovementValue($('movement').value,$('movement-other').value),legalInstrument:$('legal').value.trim()||null,observation:$('observation').value.trim()||null,forced:$('forced').checked}));const normalized=ownNoveltyCommand(bodyValue([...rows,...added]));rows=structuredClone(normalized.rows);invalidate();renderRows();status(`${added.length===1?'Agregada 1 fila':'Agregadas '+added.length+' filas'}. El lote tiene ${countWords(rows.length,'fila completa','filas completas')}.`);}catch(e){status(e.message);}});
 $('review').addEventListener('click',()=>work(async()=>{await authorized('prepare');const data=await bootstrap();const review=prepareOwnNoveltyReview(data,bodyValue());prepared=review.body;$('reviewed').textContent=`Crear un único lote de ${countWords(review.rows.length,'fila','filas')} para ${countWords(new Set(review.rows.map(r=>r.values.contractId)).size,'contrato','contratos')} · ${prepared.periodMonth.slice(0,7)} · ${OWN_RUN_TYPES[prepared.payrollType]}. Se enviará a revisión independiente.`;$('confirm-box').hidden=false;$('confirm').checked=false;status('Lote completo verificado. Revisá y confirmá antes de registrarlo.');controls();}));
 async function accept(value){const token=sequence;ownNoveltyReceipt(value,attempt);if(value.requestSha256!==await sha(value.body)||value.snapshot.rowsSha256!==await sha(value.snapshot.rows.map(({values,subject})=>({values,subject}))))throw Error('El comprobante no coincide con el envío completo.');if(token!==sequence||!live())return;receipt=value;prepared=null;notFound=false;$('confirm-box').hidden=true;showDetail(value.snapshot);status(`${labels[value.snapshot.status]} confirmado · ${countWords(value.snapshot.rowCount,'fila conservada','filas conservadas')}. No se calculó ni pagó desde esta operación.`);controls();}
 $('send').addEventListener('click',()=>work(async()=>{const command=attempt?.body.command??prepared?.command;try{await authorized(command);if(!attempt){if(!prepared||!$('confirm').checked)return;
  if(command==='prepare'){prepareOwnNoveltyReview(await bootstrap(),prepared);}else{const current=await verifiedDetail(prepared.batchId);if(current.revision!==prepared.expectedRevision||salarySerialized(current)!==salarySerialized(detail))throw Error('Cambió el lote. Revisá de nuevo antes de decidir.');}
  attempt=ownNoveltyWriteAttempt({key:crypto.randomUUID(),body:prepared,accessKey:access.key},command==='prepare'?null:detail);rows=[];selected.clear();renderRows();renderPeople();controls();}
  notFound=false;const token=sequence,data=(await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':attempt.key},body:JSON.stringify({operation:'command',payload:attempt.body})})).data;if(token!==sequence||!live())return;await accept(data);
  // Guardar y enviar es un solo paso para quien carga: el lote recién guardado se envía a revisión con su misma versión.
  if(data.body.command==='prepare'&&data.snapshot.status==='draft'&&can('submit')){status('Lote guardado. Enviándolo a aprobación…');await authorized('submit');
   prepared=ownNoveltyCommand({command:'submit',batchId:data.snapshot.id,expectedRevision:data.snapshot.revision,reasonReference:null,reviewConfirmed:true});
   attempt=ownNoveltyWriteAttempt({key:crypto.randomUUID(),body:prepared,accessKey:access.key},detail);controls();
   const next=(await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':attempt.key},body:JSON.stringify({operation:'command',payload:attempt.body})})).data;if(token!==sequence||!live())return;await accept(next);
   status('Listo: el lote quedó enviado a aprobación. Le aparece a quien aprueba en «Aprobar todo».');}
  if(receipt&&live())ackReceipt(command);
 }catch(e){if(live()&&e.name!=='AbortError'||attempt&&!receipt)ackWriteFailure(e,command);throw e;}}));
 $('recover').addEventListener('click',()=>work(async()=>{await authorized(attempt.body.command);try{const token=sequence,value=(await request(endpoint+'?resource=attempt&key='+encodeURIComponent(attempt.key))).data;if(token===sequence&&live()){await accept(value);ackReceipt(value.body.command);}}catch(e){if(e.status===404){notFound=true;status('No hay un registro confirmado para este intento. Podés revisar su preparación o reintentar el mismo contenido.');showActionAck({tone:'info',title:'Ese intento no quedó registrado.',detail:'No se guardó nada: no hay que deshacer nada.',todo:'Tocá «Reintentar el mismo envío» para mandarlo igual, o «Revisar intento no registrado» para cambiarlo antes.'});controls();}else throw e;}}));
 $('open').addEventListener('click',()=>work(async()=>{await authorized();if(!$('batch').value)throw Error('Elegí un lote.');invalidate();showDetail(await verifiedDetail($('batch').value));}));
 $('download').addEventListener('click',()=>work(async()=>{await authorized();if(!access.caps.has('payroll.novelty.export'))throw Object.assign(Error('No tenés permiso de exportación.'),{status:403});const token=sequence,current=await verifiedDetail(detail.id);if(token!==sequence||!live())return;const csv=ownNoveltyCsv(current),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=node('a');a.href=url;a.download='novedades-propias-'+current.periodMonth.slice(0,7)+'.csv';a.click();URL.revokeObjectURL(url);status(`CSV voluntario de ${current.rowCount===1?'la fila completa':'las '+current.rowCount+' filas completas'}.`);}));
 $('new').addEventListener('click',()=>{if(busy||external||!receipt)return;attempt=null;receipt=null;rows=[];selected.clear();detail=null;invalidate();$('detail').replaceChildren();$('decisions').replaceChildren();$('detail-line').hidden=true;$('download').hidden=true;refresh();});
 $('revise').addEventListener('click',()=>{if(busy||external||!attempt||!notFound)return;const previous=attempt.body;attempt=null;receipt=null;notFound=false;prepared=null;if(previous.command==='prepare'){rows=structuredClone(previous.rows);$('period').value=previous.periodMonth.slice(0,7);$('type').value=previous.payrollType;renderRows();}controls();status('El intento no registrado volvió a preparación. Revisá el lote completo antes de un envío nuevo.');});
 $('refresh').addEventListener('click',refresh);$('confirm').addEventListener('change',controls);
 $('search').addEventListener('input',()=>{page=0;renderPeople();});
 $('search').addEventListener('keydown',e=>{
  if(e.key!=='Enter'||attempt)return;
  e.preventDefault();
  const raw=$('search').value.trim();
  if(legajoList(raw)){$('add-many').click();return;}
  const {unique,ambiguous}=matchLegajos([raw]);
  if(ambiguous.length){status('Este legajo tiene más de un contrato. Elegí el que corresponde en la lista.');return;}
  if(unique.length){selected.add(unique[0].contractId);$('search').value='';invalidate();renderPeople();status('Legajo '+raw+' elegido. Escribí otro o seguí con el concepto.');}
 });
 $('add-many').addEventListener('click',()=>{
  const codes=legajoList($('search').value.trim());
  if(attempt||!codes)return;
  const {unique,ambiguous,missing}=matchLegajos(codes);
  const before=selected.size;
  for(const subject of unique)selected.add(subject.contractId);
  $('search').value=[...ambiguous,...missing].join(', ');
  if(selected.size!==before)invalidate();
  renderPeople();
  status(countWords(selected.size-before,'legajo agregado','legajos agregados')+'.'+(ambiguous.length||missing.length?' Revisá los legajos que quedaron en la búsqueda.':''));
 });
 const conceptHint=()=>{const v=$('concept').value.trim(),c=conceptInfo(v),units=!!v&&(!c||OWN_NOVELTY_UNIT_CONCEPTS.has(c.code)||OWN_NOVELTY_UNIT_CONCEPTS.has(v));$('quantity-box').hidden=!units;if(!units)$('quantity').value='';$('concept-hint').textContent=!v?'':c?conceptLabel(c):/^\d+$/.test(v)?'Código '+v+' fuera del catálogo de referencia: se valida al guardar.':(()=>{const m=searchConcepts(v,{limit:3});return m.length?'¿Quisiste decir '+m.map(x=>x.code+' · '+x.label).join(' / ')+'?':'Sin coincidencias en el catálogo.';})();};
 $('concept').addEventListener('input',conceptHint);const costHint=()=>{$('cost-hint').textContent=costCenterHint($('cost').value);};$('cost').addEventListener('input',costHint);$('cost').addEventListener('change',()=>{const code=costCenterCode($('cost').value);if(code)$('cost').value=code;costHint();});$('concept').addEventListener('change',()=>{const v=$('concept').value.trim();if(v&&!/^\d+$/.test(v)){const m=searchConcepts(v,{limit:1});if(m.length)$('concept').value=m[0].code;}conceptHint();});$('previous').addEventListener('click',()=>{page--;renderPeople();});$('next').addEventListener('click',()=>{page++;renderPeople();});
 // Entity TXT → own draft rows. Read the whole file, link every DNI/legajo to one active own contract, add only those.
 let entityRoster=null,entityRead=null,entityChoices=new Map(),entityScaleFor=null,entityTwo=false,entityOwn='',entityGeneration=0,entityInput='';
 function invalidateEntity(){entityGeneration++;entityRead=null;$('import-result').replaceChildren();}
 // Lo que depende del formato se acomoda solo: decimales propuestos, tilde de centavos y, si el archivo trae dos conceptos, el campo de concepto.
 const entityScale=()=>{const f=entityFormat($('import-format').value);$('import-scale-box').hidden=!f||!entityFormatNeedsScale(f);if(f&&entityScaleFor!==f.id){entityScaleFor=f.id;$('import-scale').value=f.defaultScale===null?'':String(f.defaultScale);$('import-cents').checked=true;}
  $('import-cents-box').hidden=!f?.wholePesos;const two=!!f?.split||entityTwo;$('import-concept').disabled=two;$('import-concept').placeholder=f?.split?`${f.split.shared} (cuota) y ${f.split.rest} (lo demás): se reparten solos`:entityTwo?'Cada renglón trae su concepto: se reparten solos':'Ej.: 638';if(two)$('import-concept').value='';};
 // El concepto propuesto sigue al formato: si se cambia de columna (OSEP 601 → 602) no queda el concepto de la anterior.
 // Uno escrito por la persona no se pisa.
 let entitySuggested='';
 const entitySuggest=()=>{const file=$('import-file').files?.[0],f=entityFormat($('import-format').value);const suggestion=f?.split||entityTwo?'':(entityOwn&&f?.concepts.includes(entityOwn)?entityOwn:entityConceptSuggestion(file?.name,f)),current=$('import-concept').value.trim();if(!current||current===entitySuggested){$('import-concept').value=suggestion;entitySuggested=suggestion;}entityScale();};
 $('import-format').addEventListener('change',()=>{invalidateEntity();entityChoices=new Map();entityTwo=false;entityOwn='';$('import-hint').textContent='';entitySuggest();});
 for(const key of ['import-cents','import-zero','import-sum','import-scale','period','type'])$(key).addEventListener('change',invalidateEntity);
 $('import-concept').addEventListener('input',invalidateEntity);
 // Se conservan los ceros explícitos; la omisión requiere elegir la opción para este archivo.
 $('import-zero').checked=false;
 // El formato se propone solo: primero por el nombre, después por el largo de los renglones del archivo elegido.
 // Varios formatos «leen» un archivo ajeno sin error y dan importes equivocados; por eso se mira el largo y se avisa.
 const entityByLength=async file=>{$('import-hint').textContent='';if(!file)return;const generation=entityGeneration,named=/(?:^|[\\/])(\d{2,3})\s?\d{6}\.txt$/i.exec(file.name)?.[1]??'';let found;try{found=entityFormatsForFile(new Uint8Array(await file.arrayBuffer()),named);}catch{return;}
  if(generation!==entityGeneration||!live()||$('import-file').files?.[0]!==file||!found.length)return;const current=entityFormat($('import-format').value),same=found.formats.map(entityFormat);
  if(!same.length){$('import-hint').textContent=`Renglones de ${found.length} posiciones: ningún formato conocido lee este archivo entero. Elegí el formato a mano y revisá el total.`;return;}
  const tie=x=>x.length===same[0].length&&x.concepts.includes(named)===same[0].concepts.includes(named),keep=same.includes(current)&&tie(current),chosen=keep?current:same[0];
  if(!keep)$('import-format').value=String(chosen.id);
  // Lo que el propio archivo dice de su concepto vale más que el nombre: un código en cada renglón, o dos conceptos juntos.
  entityTwo=chosen===same[0]&&!!found.split&&!chosen.split;entityOwn=chosen===same[0]?found.concept??'':'';if(!keep||entityTwo||entityOwn){$('import-concept').value='';entitySuggest();}
  const says=entityTwo?` El archivo trae juntos los conceptos ${found.split.join(' y ')}: cada renglón se carga con el suyo.`:entityOwn?` Cada renglón dice concepto ${entityOwn}.`:'';
  $('import-hint').textContent=keep?`Renglones de ${found.length} posiciones: coincide con el formato elegido.${says}`:`Renglones de ${found.length} posiciones: se eligió «${chosen.label}»${same.length>1?' (hay '+same.length+' formatos que leen este archivo: elegí el de la columna que vas a cargar)':''}. Cambialo si no corresponde.${says}`;};
 $('import-file').addEventListener('change',()=>{invalidateEntity();entityInput='file';entityChoices=new Map();entityTwo=false;entityOwn='';$('import-zero').checked=false;$('import-cents').checked=true;$('import-sum').checked=false;const file=$('import-file').files?.[0],name=file?.name??'';if(/osep/i.test(name))$('import-format').value='7';else if(/mayor|full/i.test(name))$('import-format').value='4';else if(/^(97|195|678)\s?\d{6}\.txt$/i.test(name))$('import-format').value='9';$('import-concept').value='';entitySuggest();entityByLength(file);});
 // Lo leído de un TXT o de una planilla pegada se muestra y se agrega igual: mismo padrón, misma elección de legajo, mismo lote.
 const entityPresent=async({read,concept,f,title,observation,from,current})=>{const out=$('import-result');if(!current())return;
   if(!entityRoster){const r=await fetch('/api/internal-data?resource=nativeroster&schema=2&status=all',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(!current())return;const j=await r.json().catch(()=>null);if(!current())return;if(!r.ok||j?.ok!==true||!Array.isArray(j.data?.rows))throw Error('No se pudo consultar el padrón para ubicar los DNI. Reintentá.');entityRoster=j.data.rows;}
   const who=read.identity==='dni'?'DNI':'legajo',sheetConcepts=read.sheetConcepts??null,concepts=read.split?`conceptos ${read.split.concepts.join(' y ')}`:sheetConcepts?(sheetConcepts.length===1?`concepto ${sheetConcepts[0].concept}`:countWords(sheetConcepts.length,'concepto','conceptos')):`concepto ${concept}`;
   const describe=r=>`${who} ${r.key}${r.name?' · '+r.name:''} · renglón ${r.sourceLines.join(', ')}${r.concept?' · concepto '+r.concept:''}${r.amountCents!==null?' · $ '+pesos(r.amountCents):''}${r.quantityDecimal!==null?' · cantidad '+r.quantityDecimal:''}`;
   const views=new Map();
   const paged=(key,title,items,renderRow,{open=false}={})=>{
    if(!items.length)return null;
    const view=views.get(key)??{search:'',page:1,open};views.set(key,view);
    const d=node('details');d.open=view.open;d.dataset.nImportReview=key;d.addEventListener('toggle',()=>{view.open=d.open;});d.append(node('summary',title+' ('+items.length+')'));
    const label=node('label','Buscar por DNI, legajo, nombre, concepto o renglón '),search=node('input');search.type='search';search.value=view.search;search.dataset.nImportSearch=key;label.append(search);
    const ul=node('ul'),actions=node('div'),previous=node('button','Anteriores'),next=node('button','Siguientes'),count=node('span');
    actions.className='own-novelties-actions';previous.type=next.type='button';previous.dataset.nImportPrevious=key;next.dataset.nImportNext=key;count.dataset.nImportPage=key;count.setAttribute('role','status');count.setAttribute('aria-live','polite');
    const draw=()=>{if(!current())return;const visible=ownNoveltyImportPage(items,view);view.page=visible.page;ul.replaceChildren(...visible.rows.map(renderRow));count.textContent=`${visible.from}–${visible.to} de ${countWords(visible.filtered,'coincidencia','coincidencias')} · ${countWords(visible.total,'fila','filas')} en esta revisión · página ${visible.page} de ${visible.pages}`;previous.disabled=view.page<=1;next.disabled=view.page>=visible.pages;};
    search.addEventListener('input',()=>{view.search=search.value;view.page=1;draw();});previous.addEventListener('click',()=>{if(view.page>1){view.page--;draw();}});next.addEventListener('click',()=>{view.page++;draw();});
    actions.append(previous,count,next);d.append(label,ul,actions);draw();return d;
   };
   const list=(key,title,items)=>paged(key,title,items,r=>node('li',describe(r)+(r.candidates?.length?' · legajos '+r.candidates.map(c=>c.legajo).join(', '):'')));
   // Se vuelve a ubicar cada renglón (sin releer el archivo) cada vez que se elige un legajo para una persona.
   const show=()=>{if(!current())return;
    const linked=resolveEntityRows(read,entityRoster,boot?.subjects,{choices:entityChoices}),resolution=ownNoveltyImportResolution(read,linked);entityRead={file:title,concept,read,linked};
    const total=linked.resolved.reduce((sum,r)=>sum+BigInt(r.amountCents??'0'),0n).toString();
    const add=node('button',`Agregar ${countWords(linked.resolved.length,'fila','filas')} al lote (${concepts})`);add.type='button';add.disabled=!resolution.ready;add.dataset.nImportAdd='';
    add.addEventListener('click',()=>{if(!current()||busy||external||entityRead?.linked!==linked||!ownNoveltyImportResolution(read,linked).ready)return;try{
      const added=linked.resolved.map((r,i)=>({rowOrdinal:rows.length+i+1,legajo:r.legajo,contractId:r.contractId,identityToken:r.identityToken,conceptSourceId:r.concept??concept,costCenterSourceId:null,adjustmentMonth:null,quantityDecimal:r.quantityDecimal,amountCents:r.amountCents,movementType:null,legalInstrument:null,observation:observation.slice(0,200)+' · renglón '+r.sourceLines.join(',').slice(0,120),forced:false}));
      const excluded=resolution.missing?` ${countWords(resolution.missing,'fila sin legajo activo quedó excluida','filas sin legajo activo quedaron excluidas')}.`:'';
      const normalized=ownNoveltyCommand(bodyValue([...rows,...added]));rows=structuredClone(normalized.rows);invalidateEntity();out.replaceChildren(node('p',`Lectura agregada al lote: ${countWords(added.length,'fila','filas')}.${excluded} Para corregirla, editá o retirá sus filas del lote.`));invalidate();renderRows();
      status(`${added.length===1?'Se agregó 1 fila':'Se agregaron '+added.length+' filas'} ${from}. El lote tiene ${countWords(rows.length,'fila completa','filas completas')}; revisalo y envialo.`);
    }catch(e){status(e.message);}});
    const sameLength=f?.length&&read.recordLength!==f.length?entityFormatsForLength(read.recordLength):[];
    // Una persona con varios legajos activos: la novedad va a uno solo y nada se da por sabido. Cada una tiene su lista;
    // mientras no se elige, la fila no entra al lote. El número menor se ofrece como propuesta de un solo paso.
    const several=[...linked.resolved.filter(r=>r.candidates),...linked.ambiguous.filter(r=>r.candidates.length>1)].sort((x,y)=>x.line-y.line),pending=linked.ambiguous.filter(r=>r.candidates.length>1),proposal=lowestLegajoChoices(pending);
    let choose=null;if(several.length){choose=paged('choices','Con más de un legajo activo: va a uno solo, elegí cuál',several,r=>{const li=node('li'),label=node('label',describe(r)+' · legajo '),select=document.createElement('select');select.dataset.nImportLegajo=r.key+(r.concept?':'+r.concept:'');select.append(new Option('Elegí el legajo',''));for(const c of r.candidates)select.append(new Option(c.legajo+(c.detail?' · '+c.detail:''),c.contractId));select.value=r.contractId??'';const mark=select.dataset.nImportLegajo;select.addEventListener('change',()=>{if(!current())return;if(select.value)entityChoices.set(r.key,select.value);else entityChoices.delete(r.key);show();$('import-result').querySelector(`[data-n-import-legajo="${mark}"]`)?.focus();});label.append(select);li.append(label);return li;},{open:true});choose.dataset.nImportSeveral='';choose.append(node('p',pending.length?`${pending.length===1?'Falta elegir 1: esa fila no entra al lote hasta que elijas el legajo.':'Faltan elegir '+pending.length+': esas filas no entran al lote hasta que elijas los legajos.'} Resolvé todas las elecciones pendientes para agregar las filas con legajo activo.`:'Ya está elegido el legajo de cada persona. Podés cambiarlo en cualquier página; el total se actualiza solo.'));
     if(proposal.size){const all=node('button',`Proponer el legajo de número menor ${proposal.size===1?'para la que falta':'para las '+proposal.size+' que faltan'}`);all.type='button';all.dataset.nImportLowest='';all.addEventListener('click',()=>{if(!current())return;for(const [key,contract] of proposal)entityChoices.set(key,contract);show();$('import-result').querySelector('[data-n-import-legajo]')?.focus();});choose.append(all,node('p','Es una propuesta: en GRH la novedad fue al legajo de número menor en 96 de cada 100 casos. Revisá la lista antes de agregar.'));}
    }
    const per=c=>`concepto ${c} (${countWords(read.split.rows[c],'renglón','renglones')})`;
    const notes=[read.split?.kind==='quota'?`Cuota social reconocida en el archivo: $ ${pesos(read.split.sharedAmountCents)} → ${per(read.split.concepts[0])}. Los demás importes → ${per(read.split.concepts[1])}.`:'',
     read.split?.kind==='code'?`El archivo trae más de un concepto, según el código con que empieza cada renglón: ${read.split.concepts.map(per).join(' y ')}. Cada renglón se carga con el suyo.`:'',
     !read.split&&read.codeConcept&&read.codeConcept!==concept?`Atención: cada renglón del archivo dice concepto ${read.codeConcept} y vas a cargarlo como ${concept}. Revisalo antes de agregar.`:'',
     sheetConcepts&&sheetConcepts.length>1?`La planilla trae ${countWords(sheetConcepts.length,'concepto','conceptos')} y cada fila se carga con el suyo: ${sheetConcepts.slice(0,60).map(c=>c.concept+' ('+countWords(c.rows,'fila','filas')+')').join(', ')}${sheetConcepts.length>60?'…':''}.`:'',
     read.mixedCodes?`Atención: los renglones empiezan con códigos distintos (${read.mixedCodes.join(', ')}). Revisá que todo el archivo sea de un solo concepto.`:'',
     read.wholePesos?`Se cargan pesos enteros, como viene saliendo en GRH: el archivo trae centavos y quedan sin descontar $ ${pesos(read.droppedCents)} en total. Para cargar lo que factura la entidad, marcá «Cargar con los centavos».`:'',
     read.duplicatedFile?`Atención: ${countWords(read.repeatedRows,'renglón repetido es copia exacta','renglones repetidos son copias exactas')} de otro (mismo ${who} y mismo valor) y se sumaron. Si el archivo está copiado dos veces, el total queda al doble: revisalo antes de agregar.`:read.repeatedRows?`${countWords(read.repeatedRows,'renglón repetido se sumó','renglones repetidos se sumaron')} al de la misma persona.`:'',
     read.filteredOut?`${countWords(read.filteredOut,'fila quedó afuera','filas quedaron afuera')} por los valores destildados.`:'',
     read.blankIdentity?`${countWords(read.blankIdentity,'fila sin legajo ni DNI no se carga','filas sin legajo ni DNI no se cargan')} (por ejemplo, un total).`:'',
     read.noValueLines?.length?`${countWords(read.noValueLines.length,'fila sin importe ni cantidad no se carga','filas sin importe ni cantidad no se cargan')}: ${read.noValueLines.length===1?'la':'las'} ${read.noValueLines.slice(0,40).join(', ')}${read.noValueLines.length>40?'…':''}. Revisá que no falte un valor.`:'',
     read.zeroLines?`${countWords(read.zeroLines,'renglón','renglones')} en cero no se ${read.zeroLines===1?'carga':'cargan'}, según la opción marcada.`:'',read.shortLines?`${countWords(read.shortLines,'renglón más corto','renglones más cortos')}: el importe se tomó del final del renglón.`:'',
     sameLength.length?`Atención: los renglones tienen ${read.recordLength} posiciones y este formato suele tener ${f.length}. Con ese largo suele usarse «${sameLength[0].label}»; revisá el total antes de agregar.`:''].filter(Boolean);
    out.replaceChildren(node('p',`${title}: ${countWords(read.lines,'renglón','renglones')} → ${countWords(read.rows.length,'fila','filas')} por ${who}${read.longerLines?` (${countWords(read.longerLines,'renglón','renglones')} con posiciones extra, ignoradas como en GRH)`:''}. Con legajo encontrado: ${linked.resolved.length} · importe $ ${pesos(total)}${read.withQuantity?` · ${read.withQuantity} con cantidad`:''}.`),
     ...notes.map(text=>node('p',text)),
     ...(resolution.missing?[node('p',`${countWords(resolution.missing,'fila sin legajo activo se informa y no se agrega','filas sin legajo activo se informan y no se agregan')}. Revisá la lista completa de exclusiones.`)]:[]),
     ...(resolution.ambiguous?[node('p',`Antes de agregar las filas con legajo activo, resolvé ${countWords(resolution.ambiguous,'fila sin una elección válida','filas sin una elección válida')}, incluidas las que estén en otras páginas.`)]:[]),
     ...[list('missing',`Sin legajo activo para ese ${who}`,linked.missing),choose].filter(Boolean),add);
   };show();
 };
 const entityFail=(e,retry,current)=>{if(!current())return;const out=$('import-result');entityRead=null;out.replaceChildren(node('p',e.message));if(e.issues?.length){const ul=node('ul');for(const i of e.issues.slice(0,50))ul.append(node('li','Renglón '+i.line+': '+i.message));out.append(ul);
  if(e.issues.every(i=>i.repeated)&&!e.duplicatedFile&&!$('import-sum').checked){const sum=node('button',`Sumar los ${e.issues.length===1?'dos renglones de esa persona':'renglones repetidos de cada persona'} y leer de nuevo`);sum.type='button';sum.dataset.nImportSumNow='';sum.addEventListener('click',()=>{if(!current())return;$('import-sum').checked=true;retry();});out.append(sum);}}};
 $('import-read').addEventListener('click',async()=>{
  if(busy||external||attempt||!can('prepare'))return;if(entityInput!=='file')entityChoices=new Map();entityInput='file';invalidateEntity();const out=$('import-result'),file=$('import-file').files?.[0],generation=entityGeneration,view=sequence,sourceBoot=boot,sourceAccess=access.key;
  const current=()=>live()&&generation===entityGeneration&&view===sequence&&boot===sourceBoot&&access?.key===sourceAccess&&$('import-file').files?.[0]===file&&!attempt&&can('prepare');
  out.replaceChildren(node('p','Leyendo el archivo completo…'));
  try{
   if(!file)throw Error('Elegí el archivo TXT de la entidad.');
   const f=entityFormat($('import-format').value),scale=$('import-scale').value===''?null:Number($('import-scale').value);
   const typed=$('import-concept').value.trim();if(typed&&!/^[1-9]\d{0,19}$/.test(typed))throw Error('Indicá el concepto del archivo (por ejemplo 638).');
   const options={formatId:f?.id,scale,sumRepeated:$('import-sum').checked,skipZeroRows:$('import-zero').checked,wholePesos:f?.wholePesos?!$('import-cents').checked:null};
   const bytes=await file.arrayBuffer();if(!current())return;const read=readEntityTxt(new Uint8Array(bytes),options);
   const concept=read.split?null:typed||read.codeConcept||'';if(concept===''&&!read.split)throw Error('Indicá el concepto del archivo (por ejemplo 638).');if(!typed&&concept){$('import-concept').value=concept;entitySuggested=concept;}
   await entityPresent({read,concept,f,title:file.name,observation:'Archivo '+file.name,from:'del archivo '+file.name,current});
  }catch(e){entityFail(e,()=>$('import-read').click(),current);}
 });
 // Planilla pegada: Excel copia las celdas separadas por tabulaciones. Las columnas se proponen por sus títulos y se eligen de listas.
 let pastedFor='';
 const pasteColumns=()=>{const text=$('paste').value;if(text===pastedFor)return;pastedFor=text;invalidateEntity();entityInput='paste';$('paste-hint').textContent='';entityChoices=new Map();$('import-sum').checked=false;$('import-zero').checked=false;$('import-cents').checked=true;$('paste-columns').hidden=true;$('paste-values').hidden=true;$('paste-value-list').replaceChildren();if(!text.trim())return;
  try{const sheet=pastedSheetCells(text),guess=pastedSheetSuggestion(sheet);
   const fill=(key,chosen,empty)=>{const select=$(key);select.replaceChildren();if(empty)select.append(new Option(empty,''));guess.labels.forEach((label,i)=>select.append(new Option(label,String(i))));select.value=chosen===null?'':String(chosen);};
   fill('paste-identity',guess.identityColumn,'Elegí la columna');fill('paste-amount',guess.amountColumn,'No trae importe');fill('paste-quantity',guess.quantityColumn,'No trae cantidad');fill('paste-concept-column',guess.conceptColumn,'Un solo concepto: lo indico al lado');pasteConcept();fill('paste-filter',null,'Cargar todas las filas');pasteValues();if(guess.identity)$('paste-kind').value=guess.identity;$('paste-columns').hidden=false;
   $('paste-hint').textContent=`${countWords(sheet.rows.length,'fila pegada','filas pegadas')}${sheet.header?(sheet.leading?', con los títulos en la fila '+(sheet.leading+1):', con títulos en la primera'):', sin fila de títulos'}. ${guess.identityColumn===null?'Elegí qué columna trae el legajo o el DNI.':'Revisá que las columnas propuestas sean las correctas.'}`;
  }catch(e){$('paste-hint').textContent=e.message;}};
 // Con columna de concepto cada fila trae el suyo y el campo de un solo concepto no se usa.
 const pasteConcept=()=>{const several=$('paste-concept-column').value!=='',input=$('paste-concept');input.disabled=several;input.placeholder=several?'Cada fila trae su concepto':'Ej.: 678';if(several)input.value='';};
 // Filtro opcional: los valores distintos de una columna, con su cantidad de filas; se destilda lo que no va.
 function pasteValues(){const box=$('paste-values'),list=$('paste-value-list'),column=$('paste-filter').value===''?null:Number($('paste-filter').value);list.replaceChildren();box.hidden=true;if(column===null)return;let values=null;try{values=pastedSheetValues(pastedSheetCells($('paste').value),column);}catch{}
  if(!values){$('paste-hint').textContent='Esa columna tiene demasiados valores distintos para usarla de filtro. Elegí otra o copiá sólo las filas que van.';$('paste-filter').value='';return;}
  for(const {value,rows:count} of values){const label=node('label'),tick=document.createElement('input');tick.type='checkbox';tick.checked=true;tick.dataset.nPasteValue=value;tick.addEventListener('change',invalidateEntity);label.className='own-novelties-check';label.append(tick,`${value||'(vacío)'} · ${countWords(count,'fila','filas')}`);list.append(label);}box.hidden=false;}
 $('paste-filter').addEventListener('change',()=>{invalidateEntity();pasteValues();});
 $('paste').addEventListener('input',pasteColumns);$('paste-file').addEventListener('change',async()=>{const input=$('paste-file'),file=input.files?.[0];if(!file)return;try{const table=await readSpreadsheetInput(file);const text=table.rows.map(r=>r.map(c=>String(c??'').replace(/[\t\r\n]+/g,' ')).join('\t')).join('\n');$('paste').value=text;$('paste-box').open=true;pasteColumns();$('paste-hint').textContent=`Archivo leído: ${countWords(Math.max(0,table.rows.length-1),'fila','filas')} con sus títulos. Revisá qué columna es cada cosa y presioná Leer la planilla.`;}catch(e){$('paste-hint').textContent=e.message||'No se pudo leer el archivo.';}finally{input.value='';}});for(const key of ['paste-identity','paste-kind','paste-amount','paste-quantity','paste-concept-column'])$(key).addEventListener('change',()=>{invalidateEntity();entityChoices=new Map();if(key==='paste-concept-column')pasteConcept();});
 $('paste-concept').addEventListener('input',invalidateEntity);
 $('paste-read').addEventListener('click',async()=>{
  if(busy||external||attempt||!can('prepare'))return;if(entityInput!=='paste')entityChoices=new Map();entityInput='paste';invalidateEntity();const out=$('import-result'),text=$('paste').value,generation=entityGeneration,view=sequence,sourceBoot=boot,sourceAccess=access.key;
  const current=()=>live()&&generation===entityGeneration&&view===sequence&&boot===sourceBoot&&access?.key===sourceAccess&&$('paste').value===text&&!attempt&&can('prepare');
  out.replaceChildren(node('p','Leyendo la planilla completa…'));
  try{
   const column=key=>$(key).value===''?null:Number($(key).value),conceptColumn=column('paste-concept-column'),concept=conceptColumn===null?$('paste-concept').value.trim():null;
   if(!$('paste').value.trim())throw Error('Pegá las filas copiadas de la planilla.');if(conceptColumn===null&&!/^[1-9]\d{0,19}$/.test(concept))throw Error('Indicá el concepto de la planilla (por ejemplo 678) o elegí la columna que lo trae.');
   const read=readPastedSheet($('paste').value,{identityColumn:column('paste-identity'),identity:$('paste-kind').value,amountColumn:column('paste-amount'),quantityColumn:column('paste-quantity'),sumRepeated:$('import-sum').checked,skipZeroRows:$('import-zero').checked,filterColumn:column('paste-filter'),filterValues:column('paste-filter')===null?null:new Set([...container.querySelectorAll('[data-n-paste-value]')].filter(x=>x.checked).map(x=>x.dataset.nPasteValue)),conceptColumn});
   await entityPresent({read,concept,f:null,title:'Planilla pegada',observation:'Planilla pegada',from:'de la planilla pegada',current});
  }catch(e){entityFail(e,()=>$('paste-read').click(),current);}
 });
 $('select-all').addEventListener('click',()=>{if(attempt)return;selected=new Set(boot.subjects.map(s=>s.contractId));invalidate();renderPeople();});$('clear-selection').addEventListener('click',()=>{if(attempt)return;selected.clear();invalidate();renderPeople();});
 
 $('movement').addEventListener('change',()=>{const other=$('movement').value===OWN_NOVELTY_MOVEMENT_OTHER;$('movement-other-box').hidden=!other;if(!other)$('movement-other').value='';else $('movement-other').focus();});
 for(const key of ['period','type','concept','quantity','amount','cost','adjustment','movement','movement-other','legal','observation','forced'])$(key).addEventListener(['type','period','adjustment','forced'].includes(key)?'change':'input',invalidate);
 window.addEventListener('pagehide',()=>withdraw(pageWithdrawnMessage('Actualizá para volver a verificar el acceso.')));
 document.addEventListener(PAGE_PRIVACY_EVENT,()=>{if(pageWithdrawn())withdraw(pageWithdrawnMessage('Actualizá la consulta.'),true);else controls();});
 document.addEventListener('municontrol:capabilities-ready',e=>{const previous=access?.caps??parked?.caps;if(!previous)return;const caps=new Set(e.detail?.tenantCapabilities??[]);if(!sameCaps(previous,caps))withdraw('Se retiró la vista por un cambio de permisos.');});
 window.addEventListener('beforeunload',e=>{if(attempt&&!receipt){e.preventDefault();e.returnValue='';}});
 controls();return {refresh,setExternalBusy(value){external=!!value;controls();},deny(){withdraw('Hay que verificar de nuevo tu acceso a Novedades.');},hasPending(){return !!attempt&&!receipt;}};
}

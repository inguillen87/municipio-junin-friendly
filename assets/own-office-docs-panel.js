// «Documentos del expediente de sueldos»: la planilla de liquidación por repartición, el informe de liquidación, el
// resumen de conceptos liquidados y el listado por concepto, con el contenido de los que la oficina imprimía desde el
// sistema anterior. Salen de las emisiones de recibos APROBADAS del mes y de sus cierres propios.
// La pantalla sólo lee (GET) y descarga archivos: no guarda, no calcula haberes y no paga nada.
import {OWN_RECEIPT_READ,OWN_RECEIPT_MAX_BYTES,ownReceiptList} from './own-payroll-receipt-model.js';
import {ownRunWorkspaceAccess,hasOwnRunAccess,ownRunEventCapabilities,formatOwnRunDecimal,OWN_RUN_TYPES} from './own-payroll-run-workspace-model.js';
import {fetchOwnClose} from './own-payroll-close-read.js';
import {ownWaitText} from './own-payroll-read-pool.js';
import {validateCatalogBootstrap} from './native-employment-catalog-model.js';
import {countWords} from './count-words.js';
import {loadOwnOfficeSource,ownOfficeCatalogNames} from './own-office-docs-client.js';
import {trustedOwnOfficeSource} from './own-office-docs-source.js';
import {ownOfficePlanilla,ownOfficeInforme,ownOfficeSummary,ownOfficeConceptListing,ownOfficeConceptChoices,ownOfficeCoverageText,OWN_OFFICE_ABSENT} from './own-office-docs-model.js';
import {PAGE_PRIVACY_EVENT,pageWithdrawn,pageWithdrawnMessage} from './page-privacy.js';

export const OWN_OFFICE_ANCHOR='documentos-expediente';
/** Pasado este tiempo desde la revisión hay que volver a revisar antes de descargar: una emisión pudo retirarse. */
export const OWN_OFFICE_REVIEW_MINUTES=15;
const ALL='__todas__',SESSION_WAIT_MS=20000,READ_WAIT_MS=120000;
const SOFT_CODES=['OWN_OFFICE_PDF_INVALID','OWN_OFFICE_EXPORT_INVALID','OWN_OFFICE_DOCS_INVALID','OWN_PDF_UNSUPPORTED_CHARACTER'],soft=message=>Object.assign(Error(message),{soft:true});
const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};

/** Texto de cada documento: qué es y qué revisar. Lo usa la pantalla y lo revisan las pruebas. */
export const OWN_OFFICE_GUIDE=Object.freeze({
 planilla:{title:'Planillas de liquidación por repartición',what:'Una planilla por repartición con cada persona: documento, nombre, días trabajados, clase, estructura del cargo, cuenta, haberes y descuentos con su código, totales y neto. Se descarga un ZIP con un PDF por repartición («REP.01 …») y uno completo por jurisdicción.',
  check:'Que el total de cada repartición coincida con el informe y con lo que se va a pagar. Donde dice «sin dato», MuniControl no tiene ese dato guardado con la liquidación: no se inventa.'},
 informe:{title:'Informes de liquidación',what:'Una hoja por repartición con la cantidad de liquidaciones, cuántas cobran salario familiar, los haberes, cada retención y cada contribución por concepto, el neto a pagar y el costo salarial.',
  check:'Que «Neto a pagar» sea el de la planilla de la misma repartición. Si el cierre guardó un total distinto de la suma de los renglones, el informe lo dice al pie.'},
 resumen:{title:'Resumen de conceptos liquidados',what:'Por concepto (o por repartición y concepto): cuántas veces se liquidó, la cantidad y el importe en su columna, con los totales y los pies «Haberes − Retenciones» y «Haberes + Contribuciones». En PDF y en Excel.',
  check:'Elegí el tipo de liquidación (mes, vacaciones, otros conceptos o todas) y la jurisdicción igual que en el resumen que acompaña la acreditación.'},
 listado:{title:'Listado por concepto',what:'Las personas que tienen un concepto, con convenio, legajo, nombre, documento, cantidad e importe, y el total. Es el listado que acompaña el archivo de cada mutual, sindicato o seguro. En PDF y en Excel.',
  check:'Que la cantidad de filas y el total coincidan con el archivo que se le manda a la entidad.'},
});
const guide=key=>'<p class="office-what"><b>Qué es.</b> '+OWN_OFFICE_GUIDE[key].what+'</p><p class="office-what"><b>Qué revisar.</b> '+OWN_OFFICE_GUIDE[key].check+'</p>';
const HTML=`<header><p class="office-eyebrow">Liquidaciones · documentos del expediente</p><h2>Documentos del expediente de sueldos</h2>
<p>Las planillas, los informes y los resúmenes que se imprimen todos los meses para el expediente de pago. Se arman con los recibos aprobados del mes y sus cierres. Desde acá sólo se descargan archivos: no se guarda, no se calcula y no se paga nada.</p></header>
<p data-office-status role="status" aria-live="polite">Elegí el mes y buscá las emisiones de recibos.</p>
<form data-office-form><fieldset data-office-fields><legend>1. Mes y recibos de origen</legend>
<div class="office-row"><label>Mes<input type="month" data-office-period min="1900-01" max="2099-12" required></label><button type="button" data-office-list>Buscar emisiones del mes</button>
<label>Recibos de origen<select data-office-emission><option value="">Buscá primero las emisiones</option></select></label><button type="button" class="office-primary" data-office-review>Revisar el mes</button></div>
<p class="office-hint">Con «Todas las emisiones aprobadas del mes» se reúnen los recibos de la mensual, las vacaciones y las suplementarias, aunque se hayan emitido por partes. Se lee cada cierre de a uno: con un mes grande puede tardar unos minutos.</p></fieldset></form>
<section data-office-result hidden>
<h3>2. Qué se revisó</h3><p data-office-summary></p><p data-office-coverage></p><ul data-office-missing></ul>
<fieldset><legend>3. Alcance de lo que vas a descargar</legend><div class="office-row">
<label>Tipo de liquidación<select data-office-type></select></label>
<label>Jurisdicción<select data-office-jurisdiction><option value="all">Todas</option><option value="42">Jurisdicción 42</option><option value="55">Jurisdicción 55</option></select></label></div>
<p data-office-scope></p></fieldset>
<fieldset><legend>4. Datos del expediente y firma (optativos)</legend><div class="office-row">
<label>N.º de expediente<input type="text" data-office-expediente maxlength="40" autocomplete="off"></label><label>Folio<input type="text" data-office-folio maxlength="20" autocomplete="off"></label>
<label>Carácter (informe)<input type="text" data-office-character maxlength="60" autocomplete="off" placeholder="9 MUNICIPAL"></label><label>Fecha de emisión<input type="date" data-office-date></label></div>
<div class="office-row"><label>Aclaración de firma<input type="text" data-office-signer maxlength="80" autocomplete="off" placeholder="Nombre de quien firma"></label>
<label>Cargo de quien firma (hasta tres renglones)<textarea data-office-signer-lines rows="3" maxlength="250" placeholder="Subdirección de Liquidación de Haberes"></textarea></label></div>
<p class="office-hint">Si dejás expediente y folio vacíos, salen los casilleros en blanco para completar a mano. Con la aclaración de firma, cada hoja lleva al pie el renglón para firmar; la firma la pone quien corresponda, sobre el papel o con firma digital.</p></fieldset>
<details open data-office-section="planilla"><summary>${OWN_OFFICE_GUIDE.planilla.title}</summary>${guide('planilla')}<div class="office-actions"><button type="button" class="office-primary" data-office-download="planilla-zip">Descargar planillas (ZIP con un PDF por repartición)</button></div></details>
<details data-office-section="informe"><summary>${OWN_OFFICE_GUIDE.informe.title}</summary>${guide('informe')}<div class="office-row"><label>Tamaño de hoja<select data-office-page><option value="oficio">Oficio (como el informe actual)</option><option value="a4">A4</option></select></label>
<label class="office-check"><input type="checkbox" data-office-total>Agregar una hoja con el total de cada jurisdicción</label></div><div class="office-actions"><button type="button" class="office-primary" data-office-download="informe-zip">Descargar informes (ZIP)</button></div></details>
<details data-office-section="resumen"><summary>${OWN_OFFICE_GUIDE.resumen.title}</summary>${guide('resumen')}<div class="office-row"><label>Agrupar por<select data-office-group><option value="concept">Concepto</option><option value="department">Repartición y concepto</option></select></label></div>
<div class="office-actions"><button type="button" class="office-primary" data-office-download="resumen-pdf">Descargar resumen (PDF)</button><button type="button" data-office-download="resumen-xlsx">Descargar resumen (Excel)</button></div></details>
<details data-office-section="listado"><summary>${OWN_OFFICE_GUIDE.listado.title}</summary>${guide('listado')}<div class="office-row"><label>Concepto<select data-office-concept></select></label></div><p data-office-concept-total></p>
<div class="office-actions"><button type="button" class="office-primary" data-office-download="listado-pdf">Descargar listado (PDF)</button><button type="button" data-office-download="listado-xlsx">Descargar listado (Excel)</button></div></details>
<p class="office-hint">Son archivos privados de nómina. Las descargas incluyen todas las personas del alcance elegido; nada se recorta. Si un documento no se puede armar completo, se avisa y no se descarga.</p>
</section>`;

export function mountOwnOfficeDocs(host){
 const href=new URL('own-office-docs-panel.css',import.meta.url).href;
 if(![...document.querySelectorAll('link[rel=stylesheet]')].some(n=>n.href===href)){const link=node('link');link.rel='stylesheet';link.href=href;document.head.append(link);}
 host.className='own-office';if(!document.getElementById(OWN_OFFICE_ANCHOR))host.id=OWN_OFFICE_ANCHOR;host.innerHTML=HTML;
 const $=key=>host.querySelector('[data-office-'+key+']');
 let access=null,catalog=null,review=null,busy=false,active=false,stopped=false,epoch=0,controller=null,expired='';
 const live=()=>active&&!stopped&&!pageWithdrawn(),allowed=()=>live()&&access&&hasOwnRunAccess(access.caps,OWN_RECEIPT_READ);
 const status=(text,state='neutral')=>{$('status').textContent=text;$('status').dataset.state=state;};
 const scope=()=>({jurisdiction:$('jurisdiction').value,types:$('type').value===ALL?null:[$('type').value]});
 function controls(){
  host.setAttribute('aria-busy',String(busy));$('fields').disabled=busy||!live();$('review').disabled=busy||!allowed()||!catalog||!$('emission').value;
  for(const button of host.querySelectorAll('[data-office-download]'))button.disabled=busy||!allowed()||!review;
 }
 function invalidate(message,{sensitive=false,clearCatalog=false}={}){
  epoch++;controller?.abort();controller=null;busy=false;review=null;$('result').hidden=true;
  for(const key of ['summary','coverage','scope','concept-total'])$(key).textContent='';$('missing').replaceChildren();
  if(sensitive||clearCatalog){catalog=null;$('emission').replaceChildren(new Option('Buscá primero las emisiones',''));}
  if(sensitive){access=null;$('form').reset();for(const key of ['expediente','folio','character','date','signer','signer-lines'])$(key).value='';}
  status(message);controls();
 }
 // Lectura JSON acotada: 20 s para la sesión y el catálogo, 120 s para emisiones (hasta 32 MiB con un mes entero).
 async function json(url,maxBytes=65536){
  const wait=maxBytes>1048576?READ_WAIT_MS:SESSION_WAIT_MS,current=controller,timer=setTimeout(()=>{expired=`La lectura tardó más de ${ownWaitText(wait)}`;current?.abort();},wait);
  try{
   const response=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:current?.signal});
   if(response.redirected||!response.headers.get('content-type')?.toLowerCase().startsWith('application/json'))throw Error('No se verificó la respuesta privada. Volvé a consultar.');
   const reader=response.body.getReader(),parts=[];let bytes=0;
   try{for(;;){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>maxBytes)throw Error('La respuesta supera la capacidad de la pantalla. No se recortó: emití los recibos por partes y elegí cada emisión.');parts.push(part.value);}}
   catch(error){await reader.cancel().catch(()=>{});throw error;}
   const all=new Uint8Array(bytes);let offset=0;for(const part of parts){all.set(part,offset);offset+=part.length;}
   const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(all));
   if(!response.ok||value?.ok!==true)throw Object.assign(Error(typeof value?.error==='string'&&value.error.length<=500?value.error:'No se pudo completar la lectura.'),{status:response.status});
   return value;
  }finally{clearTimeout(timer);}
 }
 async function session(valid=live){
  const retired=()=>new DOMException('Consulta retirada','AbortError');if(!valid())throw retired();
  const fresh=ownRunWorkspaceAccess(await json('/api/internal-auth'));if(!valid())throw retired();
  if(!hasOwnRunAccess(fresh.caps,OWN_RECEIPT_READ))throw Object.assign(Error('Tu cuenta no tiene permiso para consultar la nómina completa.'),{status:403});
  if(access&&access.key!==fresh.key){invalidate('Cambió la cuenta o el ámbito. Volvé a consultar desde la sesión que corresponde.',{sensitive:true});throw Error('La revisión era de otra cuenta.');}
  access=fresh;
 }
 async function perform(task){
  if(busy||!live())return;busy=true;expired='';const token=++epoch;controller=new AbortController();const valid=()=>epoch===token&&live();controls();
  try{await session(valid);if(valid())await task(valid);}
  catch(error){
   // Un dato que falta en el formulario o un documento que no se puede armar se avisa sin retirar el mes ya revisado.
   if(epoch===token&&review&&(error?.soft===true||SOFT_CODES.includes(error?.code)))status(error.message,'warn');
   else if(epoch===token)invalidate(error.name==='AbortError'?(expired?expired+' y se canceló. El servidor puede estar ocupado con cierres grandes: probá de nuevo en unos minutos. No se descargó nada.':'La consulta no terminó. Volvé a intentar; no se descargó nada.'):error.message,{sensitive:error.status===401||error.status===403});
  }
  finally{if(epoch===token){busy=false;controller=null;controls();}}
 }
 const largeCloses=new Set();
 async function readClose(id){
  const current=controller,timer=setTimeout(()=>{expired=`La lectura de un cierre tardó más de ${ownWaitText(READ_WAIT_MS)}`;current?.abort();},READ_WAIT_MS);
  try{
   let read;try{read=await fetchOwnClose({resource:'group',id},{signal:current?.signal,known:largeCloses,preferFull:true});}
   catch(error){if(error.name==='AbortError')throw error;throw Error(/capacidad/.test(error.message??'')?'Un cierre supera la capacidad de lectura. No se recortó.':'No se verificó la respuesta privada de un cierre. Volvé a consultar.');}
   if(!read.ok||read.payload?.ok!==true)throw Object.assign(Error(typeof read.payload?.error==='string'&&read.payload.error.length<=500?read.payload.error:'No se pudo leer un cierre original.'),{status:read.status});
   return read.payload.data;
  }finally{clearTimeout(timer);}
 }
 const readBatch=async id=>(await json('/api/internal-own-payroll-receipts?'+new URLSearchParams({resource:'batch',id}),OWN_RECEIPT_MAX_BYTES)).data;
 // Nombres de reparticiones y convenios: del catálogo de encuadre vigente. Si no se puede leer, los documentos salen con el código solo.
 async function names(){try{return {...ownOfficeCatalogNames(validateCatalogBootstrap((await json('/api/internal-employment-catalog?resource=bootstrap',4*1048576)).data)),available:true};}catch(error){if(error.name==='AbortError')throw error;return {departments:{},agreements:{},available:false};}}

 function describeScope(){
  if(!review)return;
  const model=ownOfficePlanilla(review.source,scope(),{departmentNames:review.names.departments}),money=value=>formatOwnRunDecimal(value);
  $('scope').textContent=model.count?`${countWords(model.count,'liquidación','liquidaciones')} en ${countWords(model.sheets.length,'planilla','planillas')} · Haberes ${money(model.totals.gross)} · Descuentos ${money(model.totals.deduction)} · Neto ${money(model.totals.net)}`:'No hay liquidaciones con ese tipo y jurisdicción.';
  const choices=ownOfficeConceptChoices(review.source,scope()),previous=$('concept').value;
  $('concept').replaceChildren(new Option(choices.length?'Elegí un concepto':'Sin conceptos en este alcance',''),...choices.map(c=>new Option(c.code+' · '+c.label,c.code)));
  if(choices.some(c=>c.code===previous))$('concept').value=previous;describeConcept();
 }
 function describeConcept(){
  const code=$('concept').value;if(!review||!code){$('concept-total').textContent='';return;}
  const listing=ownOfficeConceptListing(review.source,scope(),[code]);$('concept-total').textContent=`${countWords(listing.count,'fila','filas')} · Total ${formatOwnRunDecimal(listing.total)}`;
 }
 function show(){
  const {source,used,skipped,names:found}=review,missing=ownOfficePlanilla(source).missing,total=source.records.length;
  $('summary').textContent=`${countWords(total,'liquidación revisada','liquidaciones revisadas')} de ${countWords(used,'emisión aprobada','emisiones aprobadas')}: ${source.types.map(type=>OWN_RUN_TYPES[type]+' ('+source.records.filter(r=>r.type===type).length+')').join(', ')}.`+(skipped?` ${countWords(skipped,'emisión quedó afuera porque no está aprobada o fue retirada','emisiones quedaron afuera porque no están aprobadas o fueron retiradas')}.`:'');
  $('coverage').textContent=ownOfficeCoverageText(source)+(source.complete?'':' Los documentos van a salir marcados como parciales: falta emitir y aprobar los recibos del resto.');$('coverage').dataset.state=source.complete?'ok':'warn';
  const items=[['workedDays','días trabajados'],['category','clase'],['positionStructure','estructura del cargo'],['account','cuenta declarada']].filter(([key])=>missing[key]>0).map(([key,label])=>node('li',`${label}: ${missing[key]} de ${total} liquidaciones no lo tienen guardado; la planilla va a decir «${OWN_OFFICE_ABSENT}».`));
  if(!found.available)items.push(node('li','No se pudo leer el catálogo de reparticiones y convenios: los archivos van a llevar sólo el código («REP.07»).'));
  else{const unnamed=[...new Set(source.records.map(r=>r.departmentCode))].filter(code=>!found.departments[code]);if(unnamed.length)items.push(node('li',`Reparticiones sin nombre en el catálogo: ${unnamed.join(', ')}. Sus archivos llevan sólo el código.`));}
  $('missing').replaceChildren(...items);
  $('type').replaceChildren(new Option('Todas las liquidaciones del mes',ALL),...source.types.map(type=>new Option(OWN_RUN_TYPES[type],type)));if(source.types.includes('monthly'))$('type').value='monthly';
  $('result').hidden=false;describeScope();
 }
 $('list').addEventListener('click',()=>{
  if(!$('period').reportValidity())return;invalidate('Buscando las emisiones de recibos del mes…',{clearCatalog:true});
  perform(async valid=>{
   const period=$('period').value,found=ownReceiptList((await json('/api/internal-own-payroll-receipts?'+new URLSearchParams({resource:'list',period}),OWN_RECEIPT_MAX_BYTES)).data);
   if(found.period!==period)throw Error('El listado pertenece a otro mes.');if(!valid())return;
   catalog=found;$('emission').replaceChildren(...(found.items.length?[new Option('Todas las emisiones aprobadas del mes ('+found.items.length+')',ALL)]:[new Option('No hay emisiones en este mes','')]),...found.items.map(item=>new Option(`${item.preparedAt.slice(0,10)} · ${countWords(item.recordCount,'recibo','recibos')} · ${item.types.map(type=>OWN_RUN_TYPES[type]).join(', ')}`,item.id)));
   status(found.items.length?'Elegí los recibos de origen y tocá «Revisar el mes».':'Ese mes no tiene emisiones de recibos. Preparalas y aprobalas en «Recibos».');
  });
 });
 $('review').addEventListener('click',()=>perform(async valid=>{
  const period=$('period').value,choice=$('emission').value,ids=choice===ALL?catalog.items.map(item=>item.id):[choice];
  if(!catalog||catalog.period!==period||!ids.length||!ids.every(id=>catalog.items.some(item=>item.id===id)))throw Error('Buscá las emisiones del mes y elegí una.');
  const loaded=await loadOwnOfficeSource({period,ids,readBatch,readClose,valid,progress:text=>{if(valid())status(text);},skipUnapproved:choice===ALL});
  status('Leyendo los nombres de reparticiones y convenios…');const found=await names();await session(valid);if(!valid())return;
  review={...loaded,names:found,period,at:Date.now()};show();
  status(loaded.source.complete?'Mes revisado: los recibos coinciden con sus cierres. Elegí el alcance y descargá.':'Mes revisado, pero los recibos aprobados no cubren todos los cierres: los documentos saldrán como parciales.',loaded.source.complete?'ok':'warn');
 }));
 for(const button of host.querySelectorAll('[data-office-download]'))button.addEventListener('click',()=>perform(async valid=>{
  if(!review)throw Error('Revisá el mes antes de descargar.');
  if(Date.now()-review.at>OWN_OFFICE_REVIEW_MINUTES*60000)throw soft(`Pasaron más de ${OWN_OFFICE_REVIEW_MINUTES} minutos desde la revisión. Volvé a tocar «Revisar el mes» para descargar sobre datos vigentes.`);
  const source=trustedOwnOfficeSource(review.source),[kind,format]=button.dataset.officeDownload.split('-'),chosen=scope(),found=review.names;
  const lines=$('signer-lines').value.split('\n').map(line=>line.trim()).filter(Boolean),signer=$('signer').value.trim();
  if(!signer&&lines.length)throw soft('Escribiste el cargo pero falta la aclaración de firma (el nombre de quien firma).');
  const [pdf,exporter]=await Promise.all([import('./own-office-docs-pdf.js'),import('./own-office-docs-export.js')]);
  const presentation=pdf.ownOfficePresentation({expediente:$('expediente').value,folio:$('folio').value,character:$('character').value,issueDate:$('date').value,pageSize:$('page').value,signers:signer?[{name:signer,lines}]:[]});
  const progress=what=>(done,total)=>{if(valid())status(`Armando ${what}: ${done} de ${total}…`);};
  let bytes,name;
  if(kind==='planilla'){
   const model=ownOfficePlanilla(source,chosen,{departmentNames:found.departments});status('Armando las planillas…');
   bytes=exporter.ownOfficeZip(await exporter.ownOfficePlanillaFiles(model,presentation,{progress:progress('las planillas'),signal:controller.signal}));name=exporter.ownOfficeFileName('planilla',model,'zip');
  }else if(kind==='informe'){
   const model=ownOfficeInforme(source,chosen,{departmentNames:found.departments,withTotal:$('total').checked});status('Armando los informes…');
   bytes=exporter.ownOfficeZip(await exporter.ownOfficeInformeFiles(model,presentation,{progress:progress('los informes'),signal:controller.signal}));name=exporter.ownOfficeFileName('informe',model,'zip');
  }else if(kind==='resumen'){
   const model=ownOfficeSummary(source,chosen,{groupBy:$('group').value,departmentNames:found.departments});status('Armando el resumen…');
   bytes=format==='pdf'?pdf.ownOfficeSummaryPdf(model,presentation):exporter.ownOfficeSummaryXlsx(model);name=exporter.ownOfficeFileName('resumen',model,format);
  }else{
   if(!$('concept').value)throw soft('Elegí el concepto del listado.');
   const model=ownOfficeConceptListing(source,chosen,[$('concept').value],{agreementNames:found.agreements});status('Armando el listado…');
   bytes=format==='pdf'?pdf.ownOfficeListingPdf(model,presentation):exporter.ownOfficeListingXlsx(model);name=exporter.ownOfficeFileName('listado',model,format);
  }
  await session(valid);if(!valid())return;
  exporter.saveOwnOfficeFile(bytes,name);status('Se descargó «'+name+'». Revisalo antes de firmarlo o enviarlo.','ok');
 }));
 // Cambiar el mes o los recibos de origen obliga a revisar de nuevo; cambiar el alcance sólo actualiza los totales en pantalla.
 $('period').addEventListener('input',()=>invalidate('Cambió el mes. Buscá las emisiones.',{clearCatalog:true}));
 $('emission').addEventListener('change',()=>invalidate('Cambiaron los recibos de origen. Tocá «Revisar el mes».'));
 for(const key of ['type','jurisdiction'])$(key).addEventListener('change',describeScope);$('concept').addEventListener('change',describeConcept);
 $('form').addEventListener('submit',event=>event.preventDefault());
 const hidden=()=>{if(pageWithdrawn())invalidate(pageWithdrawnMessage('Volvé a revisar el mes.'),{sensitive:true});else controls();};
 const task=event=>{active=event.detail?.id==='reportes';if(!active)invalidate('Se retiraron los datos al cambiar de tarea.',{sensitive:true});else controls();};
 const logout=()=>invalidate('Se retiraron los datos al cerrar la sesión.',{sensitive:true});
 const revoke=event=>{const caps=ownRunEventCapabilities(event.detail?.tenantCapabilities);if(!hasOwnRunAccess(caps,OWN_RECEIPT_READ))invalidate('Se retiraron los datos porque cambiaron los permisos.',{sensitive:true});else if(access){access.caps=caps;controls();}};
 document.addEventListener(PAGE_PRIVACY_EVENT,hidden);document.addEventListener('taskchange',task);document.addEventListener('municontrol:capabilities-ready',revoke);document.getElementById('logoutButton')?.addEventListener('click',logout);
 window.addEventListener('pagehide',()=>{stopped=true;active=false;invalidate('Página cerrada.',{sensitive:true});document.removeEventListener(PAGE_PRIVACY_EVENT,hidden);document.removeEventListener('taskchange',task);document.removeEventListener('municontrol:capabilities-ready',revoke);document.getElementById('logoutButton')?.removeEventListener('click',logout);},{once:true});
 controls();
}

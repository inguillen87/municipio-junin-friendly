// «Entregas de la oficina»: las planillas y notas que Liquidación de Haberes arma a mano todos los meses
// (embargos, revisión del 45 %, cajas asistenciales y canon a mutuales, ART, planilla informativa para la Contaduría
// General de la Provincia, SEOS), más la «Agenda del mes» y la ayuda de presentismo, arraigo y garantía.
// Lee los cierres propios del mes UNA vez (de a un cierre, como el resto de las pantallas) y con esa lectura arma cada
// archivo. No guarda ni modifica nada en el servidor: sólo descarga archivos para revisar, firmar y enviar.
import {fetchOwnClose} from './own-payroll-close-read.js';
import {ownRunWorkspaceAccess,hasOwnRunAccess,OWN_RUN_TYPES} from './own-payroll-run-workspace-model.js';
import {ownWaitText} from './own-payroll-read-pool.js';
import {OWN_MANUAL_READ,ownManualParams} from './own-manual-source-model.js';
import {loadOwnManualSource,ownManualSourceIsCurrent} from './own-manual-source-client.js';
import {MANUAL_XLSX_MIME} from './own-manual-xlsx.js';
import {MANUAL_DOCX_MIME,manualPesos,manualMonthName} from './own-manual-docx.js';
import {parseEmbargoCsv,embargoRegister,embargoMonth,embargoRegisterTemplate,embargoCents,EMBARGO_BASE_RULES} from './own-manual-embargos-model.js';
import {embargoWorkbook,embargoCbuWorkbook,embargoNote} from './own-manual-embargos-export.js';
import {topeControl,topeWorkbook,topeDecimal} from './own-manual-tope45.js';
import {canonMonth,canonDetailWorkbook,canonNote,cajasMonth,cajasWorkbooks,CAJAS_ROWS} from './own-manual-cajas.js';
import {artSummary,artSummaryWorkbook,artNote,artNominalWorkbook} from './own-manual-art.js';
import {gobiernoMonth,gobiernoWorkbook} from './own-manual-casa-gobierno.js';
import {OWN_MANUAL_AGENDA,OWN_MANUAL_AGENDA_BASIS,OWN_MANUAL_AGENDA_RULES,OWN_MANUAL_AGENDA_RECEIPTS,OWN_MANUAL_AGENDA_ROLES,OWN_MANUAL_PRESENTISMO,OWN_MANUAL_INPUT_FILES} from './own-manual-agenda.js';
import {seosMonth,seosInstitutions,seosPreliquidacionWorkbook,seosDeclarationInputs,seosDeclarationWorkbook,seosNote,seosCargosWorkbook} from './own-manual-seos.js';

export const OWN_MANUAL_ROSTER_URL='/api/internal-data?resource=nativeroster&schema=2&status=all';
export const OWN_MANUAL_ANCHOR='entregas-oficina';
const READ_WAIT_MS=120000,SESSION_WAIT_MS=20000,STORE='municontrol.entregas-oficina.v1';
const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const plural=(n,one,many)=>n+' '+(n===1?one:many);

/** Texto de cada entrega: qué es, a quién va y qué mirar antes de enviarla. Lo usa la pantalla y lo revisan las pruebas. */
export const OWN_MANUAL_GUIDE=Object.freeze({
 embargos:{title:'Embargos (609 y 670)',what:'La planilla con el cálculo de cada embargo (una hoja por persona), el listado de CBU y los dos listados: embargos de familia y comerciales. En el sistema anterior el embargo se liquida por fuera: el alimentario (670) es un importe que se calcula en esta planilla y se carga como novedad.',
  who:'Los dos listados van al expediente de Cajas: no son notas a los juzgados. El listado de CBU es para Tesorería, que hace una transferencia por embargo desde Banco Nación. La planilla de cálculo queda en el expediente.',
  check:'Que cada orden del registro esté aprobada por una segunda persona, que el total coincida con lo retenido en la liquidación (la pantalla lo compara) y que los CBU sean los del último oficio.'},
 tope:{title:'Revisión de descuentos contra el 45 %',what:'Una revisión manual que la oficina hace antes de cerrar la mensual: compara lo retenido a cada persona con una referencia (descuentos de ley más el 45 % del resto). No es un tope: ni el sistema anterior ni MuniControl recortan nada, y no se encontró la norma municipal que lo fije.',
  who:'Es de uso interno. En agosto de 2026 hubo 39 excedidos y se recortó a 4, siempre un descuento voluntario de mutual. Los embargos cuentan en lo retenido pero no se tocan.',
  check:'La hoja «EXCEDIDOS» (quién se pasa y por cuánto) y la hoja «RECORTE SUGERIDO» (cuánto habría que bajar de sus descuentos voluntarios). Decidís vos y lo anotás ahí. Ojo: acá se leen meses cerrados; la revisión real se hace sobre el borrador.'},
 cajas:{title:'Cajas asistenciales y canon a mutuales',what:'La planilla de Cajas de cada jurisdicción (qué se retuvo para cada destino, cuánto se deposita y cuánto queda en la coparticipación), el detalle del canon que paga cada entidad y la nota.',
  who:'Las planillas van a Contaduría y Tesorería con el expediente de pago de retenciones. La nota del canon va al Intendente y se notifica a cada entidad.',
  check:'Que la «diferencia» de control dé cero, que los tres valores de la Ordenanza Tarifaria sean los del año y que cada fila tenga su cuenta contable y su banco.'},
 art:{title:'ART: resumen, nota y planilla nominal',what:'La planilla resumen con lo que se paga a la aseguradora (cantidad de personas por suma fija más masa salarial por alícuota), la nota de pago y la planilla nominal con una fila por persona.',
  who:'El resumen y la nota van al Intendente y a Tesorería para el pago. La planilla nominal acompaña la presentación a la aseguradora.',
  check:'Que la alícuota y la suma fija sean las del contrato vigente, y la cantidad de cada grupo: se cuentan personas, no legajos (quien tiene dos legajos va una sola vez). La pantalla avisa si hay personal sin grupo.'},
 gobierno:{title:'Planilla informativa para la Contaduría General (SIPRESS)',what:'El formulario «Planilla informativa de liquidación de haberes» del Gobierno de Mendoza en tres hojas (total general, jurisdicción 42 y jurisdicción 55), más una hoja de control que no se presenta.',
  who:'Sus totales se tipean como «Anexo» en SIPRESS, la web de la Contaduría General de la Provincia, al subir cada «Expo» del F.931. Firmada, va en la documentación del mes junto con los F.931 impresos.',
  check:'La hoja «CONTROL SIPRESS»: la diferencia entre lo declarado y lo que SIPRESS va a calcular tiene que ser de centavos. La cantidad de agentes es la cantidad de registros de cada «Expo»; el total general es la suma simple.'},
 seos:{title:'SEOS: preliquidación y rendición de Jardines Maternales',what:'Para los jardines (jurisdicción 55): la planilla de apoyo de la preliquidación con una fila por docente y las mismas columnas que la planilla de la DGE, la declaración jurada de descargo del aporte estatal, la nota de rendición y la planilla de cargos por jardín para completar.',
  who:'Todo va a la Dirección de Educación Privada de la DGE (Servicio Educativo de Origen Social): la preliquidación antes de pagar; la rendición, firmada, después del pago.',
  check:'Que el aporte recibido sea el de los boletos de ingreso, que cada jardín tenga su número de institución, y completar a mano lo que la liquidación no sabe: categoría del cargo, días u horas cátedra, planta funcional y matrícula.'},
});

const guide=key=>{const g=OWN_MANUAL_GUIDE[key];return '<ol class="manual-steps"><li><b>Qué es.</b> '+g.what+'</li><li><b>A quién se envía.</b> '+g.who+'</li><li><b>Qué revisar antes de enviar.</b> '+g.check+'</li></ol>';};
const HTML=`<header><p class="manual-eyebrow">Liquidaciones · desde los cierres propios</p><h2>Entregas de la oficina</h2>
<p>Las planillas y notas que hasta ahora se armaban a mano en Excel y Word. Elegí el mes, buscá los cierres una sola vez y descargá cada entrega. No se guarda ni se envía nada desde acá: cada archivo es para revisar, firmar y presentar.</p></header>
<p data-manual-status role="status" aria-live="polite">Elegí el mes y buscá los cierres.</p>
<button type="button" data-manual-login hidden>Ingresar de nuevo</button>
<fieldset><legend>1. Mes a preparar</legend><div class="manual-row"><label>Mes<input type="month" data-manual-period></label><button type="button" data-manual-load class="manual-primary">Buscar los cierres del mes</button></div>
<div class="manual-row"><label>Fecha para las notas (opcional)<input type="text" data-manual-note-date placeholder="26 de agosto de 2026"></label><label>Nombre del destinatario de las notas (debajo de «Sr. Intendente»)<input type="text" data-manual-addressee data-manual-keep="addressee"></label></div>
<p class="manual-hint">Se leen todas las liquidaciones cerradas del mes (mensual, suplementarias, vacaciones, bono). Con muchos cierres puede tardar un par de minutos.</p><p data-manual-summary hidden></p><ul data-manual-issues hidden></ul></fieldset>
<details data-manual-section="agenda" data-manual-agenda><summary>Agenda del mes: qué se hace cada día, con qué, para quién y cuándo vence</summary>
 <p>Para que una persona nueva pueda llevar el mes. Está armada con el mes real de la oficina: <span data-manual-agenda-basis></span> No hace falta buscar los cierres para leerla.</p>
 <div data-manual-agenda-roles></div><div data-manual-agenda-stages></div>
 <h4>Reglas prácticas</h4><ol data-manual-agenda-rules></ol>
 <h4>Constancias que conviene guardar siempre</h4><ol data-manual-agenda-receipts></ol></details>
<details data-manual-section="presentismo"><summary>Presentismo (concepto 144): cómo se carga la nota de Recursos Humanos</summary>
 <p>No es una entrega de la oficina: es un insumo. <span data-manual-presentismo-source></span>. En el sistema se carga como <b>cantidad</b> del concepto 144, así:</p>
 <div data-manual-presentismo-table></div>
 <p class="manual-hint">Quien no figura en la nota tiene que cobrar el presentismo entero: controlalo después de liquidar. La nota se reemite entera cuando cambia; vale la última antes del corte de novedades.</p></details>
<details data-manual-section="insumos"><summary>Arraigo (97) y garantía (195): son archivos que entran, no entregas</summary>
 <p>Los dos entran <b>antes</b> de liquidar. Hasta agosto de 2026 se calculaban en Excel y se importaban como TXT; ahora los calcula MuniControl (Novedades → «Arraigo y garantía docentes») y acá queda escrito cómo se arman.</p>
 <div data-manual-insumos-list></div></details>
<div data-manual-deliveries hidden>
<details data-manual-section="embargos"><summary>${OWN_MANUAL_GUIDE.embargos.title}</summary>${guide('embargos')}
 <p>El <b>registro de embargos vigentes</b> es una planilla con una fila por orden judicial. La carga una persona y la aprueba otra (columnas «cargo» y «aprobo»). <button type="button" data-manual-emb-template>Descargar la plantilla del registro</button></p>
 <div class="manual-row"><label>Registro de embargos vigentes (CSV)<input type="file" accept=".csv,text/csv" data-manual-emb-file></label>
 <label>Cómo se calcula la base<select data-manual-emb-rule></select></label>
 <label>Salario mínimo vital y móvil del mes (opcional, para controlar el embargo comercial)<input type="text" inputmode="decimal" data-manual-emb-smvm placeholder="0,00"></label></div>
 <button type="button" data-manual-emb-run class="manual-primary">Calcular los embargos del mes</button><div data-manual-emb-out></div>
 <p class="manual-hint">Los embargos comerciales (609) no tienen planilla de cálculo en la oficina: sólo el listado de lo retenido, los CBU y el listado para Cajas. La columna «cuota N.º» cuenta los meses descontados de cada orden. Antes de adoptar este registro, confirmá si la oficina empezó a cargar embargos en el módulo del sistema anterior: en noviembre de 2026 aparecieron cargas nuevas ahí.</p></details>
<details data-manual-section="tope"><summary>${OWN_MANUAL_GUIDE.tope.title}</summary>${guide('tope')}
 <div class="manual-row"><label>Descuentos de ley (%; aproximación de la oficina)<input type="text" inputmode="decimal" data-manual-tope-legal value="16,5"></label><label>Porcentaje de referencia (%)<input type="text" inputmode="decimal" data-manual-tope-cap value="45"></label></div>
 <button type="button" data-manual-tope-run class="manual-primary">Revisar los descuentos</button><div data-manual-tope-out></div></details>
<details data-manual-section="cajas"><summary>${OWN_MANUAL_GUIDE.cajas.title}</summary>${guide('cajas')}
 <div class="manual-row"><label>Canon: valor por registro ($)<input type="text" inputmode="decimal" data-manual-canon-record data-manual-keep="canonRecord"></label><label>Canon: monto fijo mensual ($)<input type="text" inputmode="decimal" data-manual-canon-fixed data-manual-keep="canonFixed"></label><label>Canon: valor por listado ($)<input type="text" inputmode="decimal" data-manual-canon-listing data-manual-keep="canonListing"></label></div>
 <label>Cuenta contable y banco de cada fila (una por renglón: <code>fila;cuenta contable;banco o forma de pago</code>). Queda guardado en este navegador.<textarea rows="6" data-manual-accounts data-manual-keep="accounts" spellcheck="false"></textarea></label>
 <p class="manual-hint" data-manual-account-keys></p>
 <button type="button" data-manual-cajas-run class="manual-primary">Armar Cajas y canon</button><div data-manual-cajas-out></div></details>
<details data-manual-section="art"><summary>${OWN_MANUAL_GUIDE.art.title}</summary>${guide('art')}
 <div class="manual-row"><label>Alícuota (%)<input type="text" inputmode="decimal" data-manual-art-rate data-manual-keep="artRate"></label><label>Suma fija por trabajador ($)<input type="text" inputmode="decimal" data-manual-art-fixed data-manual-keep="artFixed"></label><label>Aseguradora<input type="text" data-manual-art-insurer data-manual-keep="artInsurer" value="PROVINCIA ART"></label></div>
 <button type="button" data-manual-art-run class="manual-primary">Armar ART</button><div data-manual-art-out></div>
 <p class="manual-hint">La plantilla extra-SUSS con los días trabajados sigue en <a href="/nomina#art">ART Provincia</a>.</p></details>
<details data-manual-section="gobierno"><summary>${OWN_MANUAL_GUIDE.gobierno.title}</summary>${guide('gobierno')}
 <div class="manual-row"><label>OSEP sobre no remunerativo: aporte (%)<input type="text" inputmode="decimal" data-manual-gob-employee value="6"></label><label>OSEP sobre no remunerativo: contribución (%)<input type="text" inputmode="decimal" data-manual-gob-employer value="7"></label></div>
 <label>Tope de la imponible 1 del mes (el mismo que cargás en Preparación F.931; opcional)<input type="text" inputmode="decimal" data-manual-gob-cap placeholder="1234567,89"></label>
 <label>Pie de firma (hasta 4 renglones: nombre, cargo, organismo)<textarea rows="3" data-manual-gob-signature data-manual-keep="signature"></textarea></label>
 <button type="button" data-manual-gob-run class="manual-primary">Armar la planilla informativa</button><div data-manual-gob-out></div></details>
<details data-manual-section="seos"><summary>${OWN_MANUAL_GUIDE.seos.title}</summary>${guide('seos')}
 <label>Número de institución de cada jardín ante la DGE (una por renglón: <code>repartición;número;nombre del jardín</code>). Queda guardado en este navegador.<textarea rows="5" data-manual-seos-institutions data-manual-keep="seosInstitutions" spellcheck="false"></textarea></label>
 <div class="manual-row"><label>Aporte estatal recibido en el mes ($; si hubo más de un boleto, separalos con «;»)<input type="text" data-manual-seos-received placeholder="0,00"></label><label>Saldo del mes anterior ($, opcional)<input type="text" inputmode="decimal" data-manual-seos-previous></label><label>ART de Jardines ($, opcional: sale del resumen de ART)<input type="text" inputmode="decimal" data-manual-seos-art></label></div>
 <div class="manual-row"><label>Domicilio de la institución<input type="text" data-manual-seos-address data-manual-keep="seosAddress"></label><label>Correo y teléfono<input type="text" data-manual-seos-contact data-manual-keep="seosContact"></label><label>% de aporte<input type="text" data-manual-seos-percent data-manual-keep="seosPercent"></label></div>
 <button type="button" data-manual-seos-run class="manual-primary">Armar SEOS</button><div data-manual-seos-out></div>
 <p class="manual-hint">Sin el aporte recibido se arma sólo la planilla de apoyo de la preliquidación y la planilla de cargos. La planilla oficial de la DGE (con sus fórmulas y escala) se sigue presentando en su formato: esta planilla trae los importes para copiar o comparar.</p></details>
<p class="manual-scope">Cada descarga vuelve a comprobar tu acceso y que los cierres no hayan cambiado. Los archivos son para revisión y firma: generarlos no acredita presentación ni pago.</p>
</div>`;

export function mountOwnManualDeliveries(container,{fetchImpl=(...args)=>globalThis.fetch(...args),storage=globalThis.localStorage}={}){
 if(!container||container.dataset.ownManualMounted)return null;container.dataset.ownManualMounted='true';
 if(!document.querySelector('link[data-own-manual-css]')){const link=node('link');link.rel='stylesheet';link.href=new URL('./own-manual-deliveries-panel.css',import.meta.url).href;link.dataset.ownManualCss='true';document.head.append(link);}
 const host=node('section');host.className='own-manual';host.setAttribute('aria-label','Entregas de la oficina desde cierres propios');
 if(!document.getElementById(OWN_MANUAL_ANCHOR))host.id=OWN_MANUAL_ANCHOR;
 host.innerHTML=HTML;container.append(host);
 const $=key=>host.querySelector('[data-manual-'+key+']');
 let access=null,source=null,epoch=0,busy=false,controller=null,expired='';const large=new Set(),urls=[];
 for(const [value,label]of Object.entries(EMBARGO_BASE_RULES)){const option=node('option',label);option.value=value;$('emb-rule').append(option);}
 // Ayuda fija (no depende de los cierres): agenda, presentismo y archivos de entrada.
 $('agenda-basis').textContent=OWN_MANUAL_AGENDA_BASIS;
 const table=(head,rows)=>{const t=node('table'),h=node('thead'),hr=node('tr'),b=node('tbody');t.className='manual-table';for(const label of head){const th=node('th',label);th.scope='col';hr.append(th);}h.append(hr);for(const row of rows){const tr=node('tr');row.forEach((value,i)=>{const cell=node(i===0?'th':'td',value??'—');if(i===0)cell.scope='row';tr.append(cell);});b.append(tr);}t.append(h,b);const wrap=node('div');wrap.className='manual-table-wrap';wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label','Tabla desplazable');wrap.append(t);return wrap;};
 {const roles=node('ul');for(const [role,tasks]of OWN_MANUAL_AGENDA_ROLES){const li=node('li');li.append(node('b',role+': '),document.createTextNode(tasks+'.'));roles.append(li);}$('agenda-roles').append(node('h4','Quién hace qué'),roles);
  for(const stage of OWN_MANUAL_AGENDA){const d=node('details');d.dataset.manualAgendaStage=stage.days;d.append(node('summary',(/^\d/.test(stage.days)?'Día '+stage.days:stage.days)+' · '+stage.title+' ('+stage.rule.charAt(0).toLowerCase()+stage.rule.slice(1)+')'),table(['Qué se produce','Con qué','A quién va','Plazo y constancia','Dónde está en MuniControl'],stage.items.map(i=>[i.what,i.tool,i.to,i.deadline,i.where])));$('agenda-stages').append(d);}
  for(const rule of OWN_MANUAL_AGENDA_RULES)$('agenda-rules').append(node('li',rule));for(const line of OWN_MANUAL_AGENDA_RECEIPTS)$('agenda-receipts').append(node('li',line));
  $('presentismo-source').textContent=OWN_MANUAL_PRESENTISMO.source;$('presentismo-table').append(table(['En la nota','Cantidad del concepto 144','Qué significa'],OWN_MANUAL_PRESENTISMO.rows.map(r=>[r.note,r.quantity===null?'no se carga':String(r.quantity),r.meaning])));
  for(const f of OWN_MANUAL_INPUT_FILES){const box=node('div');box.append(node('h4',f.title));const list=node('ul');for(const [label,value]of [['Cómo se calcula',f.how],['Qué archivo se importa',f.files],['En MuniControl',f.missing]]){const li=node('li');li.append(node('b',label+'. '),document.createTextNode(value));list.append(li);}box.append(list);$('insumos-list').append(box);}}
 $('account-keys').textContent='Filas: '+CAJAS_ROWS.flatMap(row=>[row.key,...(row.children??[]).map(child=>child.key)]).join(', ')+'.';
 // Lo que la oficina carga una vez (tarifas, cuentas, firma) se recuerda en este navegador. Nunca datos de personas.
 const kept=()=>{try{return JSON.parse(storage?.getItem(STORE)??'{}')??{};}catch{return {};}};
 const saved=kept();for(const input of host.querySelectorAll('[data-manual-keep]')){const value=saved[input.dataset.manualKeep];if(typeof value==='string'&&value.length<=20000)input.value=value;
  input.addEventListener('change',()=>{try{storage?.setItem(STORE,JSON.stringify({...kept(),[input.dataset.manualKeep]:input.value.slice(0,20000)}));}catch{/* sin almacenamiento: se vuelve a cargar a mano */}});}
 const say=(text,warning=false)=>{$('status').textContent=text;$('status').dataset.warning=String(warning);};
 const controls=()=>{host.setAttribute('aria-busy',String(busy));for(const button of host.querySelectorAll('button:not([data-manual-login])'))button.disabled=busy;$('period').disabled=busy;};
 const release=()=>{for(const url of urls.splice(0))URL.revokeObjectURL(url);};
 const forget=()=>{source=null;release();$('deliveries').hidden=true;$('summary').hidden=true;$('issues').hidden=true;for(const key of ['emb','tope','cajas','art','gob','seos'])$(key+'-out').replaceChildren();};
 const timed=async(ms,what,work)=>{const current=controller,timer=setTimeout(()=>{expired=`${what} tardó más de ${ownWaitText(ms)}`;current?.abort();},ms);try{return await work(current?.signal);}finally{clearTimeout(timer);}};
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
  if(!hasOwnRunAccess(next.caps,OWN_MANUAL_READ))throw Object.assign(Error('Tu cuenta no tiene permiso para leer los cierres propios con el detalle por persona. Pedí el acceso de Liquidaciones a quien administra las cuentas.'),{status:403});
  if(access&&access.key!==next.key)throw Object.assign(Error('Cambió la cuenta o su ámbito. Buscá los cierres de nuevo con la cuenta actual.'),{status:403,changed:true});
  access=next;$('login').hidden=true;
 }
 const read=params=>timed(READ_WAIT_MS,'La lectura de un cierre',async signal=>{
  let answer;
  try{answer=await fetchOwnClose(params,{signal,known:large,preferFull:params.resource==='group',fetch:fetchImpl});}
  catch(error){if(error.name==='AbortError')throw error;throw Error(/capacidad/.test(error.message??'')?'Un cierre supera la capacidad de lectura. No se recortó; avisá a soporte.':'No se pudo verificar la respuesta completa de un cierre. Volvé a buscar.');}
  if(!answer.ok||answer.payload?.ok!==true)throw Object.assign(Error(answer.status===401?'La sesión venció. Volvé a ingresar.':typeof answer.payload?.error==='string'&&answer.payload.error.length<=500?answer.payload.error:'No se pudieron leer los cierres propios. Volvé a buscar.'),{status:answer.status,code:answer.payload?.code});
  return answer.payload.data;
 });
 const readRoster=async()=>(await json(OWN_MANUAL_ROSTER_URL,READ_WAIT_MS,'La lectura del padrón')).data;
 async function perform(work,{keep=false}={}){
  if(busy)return;
  const mine=++epoch;busy=true;expired='';controller=new AbortController();controls();
  const valid=()=>mine===epoch&&host.isConnected;
  try{await work({read,readRoster,session,valid,progress:text=>{if(valid())say(text);}});}
  catch(error){
   if(mine!==epoch)return;
   if(!keep||error.status===401||error.status===403)forget();
   if(error.status===401||error.status===403){access=null;$('login').hidden=error.status!==401;}
   say(error.name==='AbortError'?(expired?expired+' y se canceló. El servidor puede estar ocupado con cierres grandes: esperá un par de minutos y volvé a intentar. No se generó ningún archivo.':'La lectura se interrumpió. Volvé a intentar; no se generó ningún archivo.'):error.message,true);
  }finally{if(mine===epoch){busy=false;controller=null;controls();}}
 }
 // Descargas: enlaces a archivos armados en memoria. Cada tanda reemplaza a la anterior de esa entrega.
 function publish(out,files,lines=[],warnings=[]){
  out.replaceChildren();
  for(const line of lines)out.append(node('p',line));
  if(warnings.length){const list=node('ul');list.className='manual-warnings';for(const warning of warnings)list.append(node('li',warning));out.append(list);}
  if(files.length){const list=node('ul');list.className='manual-files';
   for(const file of files){const mime=file.name.endsWith('.docx')?MANUAL_DOCX_MIME:file.name.endsWith('.csv')?'text/csv;charset=utf-8':MANUAL_XLSX_MIME,url=URL.createObjectURL(new Blob([file.bytes],{type:mime}));urls.push(url);
    const link=node('a','Descargar «'+file.name+'»');link.href=url;link.download=file.name;const item=node('li');item.append(link);if(file.note)item.append(node('span',' · '+file.note));list.append(item);}
   out.append(list);}
 }
 // Antes de armar cualquier archivo se comprueba que la cuenta, los cierres y el padrón sigan siendo los leídos.
 const deliver=(out,build)=>perform(async tools=>{
  if(!source)throw Error('Primero buscá los cierres del mes.');
  say('Comprobando que los cierres no cambiaron…');
  if(!await ownManualSourceIsCurrent(source,tools)){forget();throw Error('Los cierres o el padrón cambiaron desde la lectura. Buscá los cierres de nuevo; no se generó ningún archivo.');}
  const result=await build();publish(out,result.files,result.lines,result.warnings??[]);
  say(result.files.length?'Listo: '+plural(result.files.length,'archivo armado','archivos armados')+'. Revisalos antes de enviarlos.':'No se generó ningún archivo: revisá los avisos.',result.files.length===0);
 },{keep:true});

 $('load').addEventListener('click',()=>perform(async tools=>{
  forget();const params=ownManualParams({period:$('period').value});
  source=await loadOwnManualSource(params,tools);
  const month=manualMonthName(source.period)+' de '+source.period.slice(0,4);
  $('summary').hidden=false;$('summary').textContent=source.people.length?`${month}: ${plural(source.groupCount,'cierre vigente','cierres vigentes')}, ${plural(source.people.length,'legajo','legajos')}. Liquidaciones: ${source.types.map(type=>OWN_RUN_TYPES[type]).join(', ')}.`+(source.reopenedCount?` Hay ${plural(source.reopenedCount,'cierre reabierto','cierres reabiertos')} que no se incluyen.`:'')+(source.jurisdictionFromRoster?` En ${plural(source.jurisdictionFromRoster,'legajo','legajos')} la jurisdicción se tomó del padrón actual.`:''):`No hay cierres propios vigentes en ${month}.`;
  const issues=$('issues');issues.replaceChildren();issues.hidden=source.issues.length===0;
  for(const issue of source.issues.slice(0,50))issues.append(node('li','Legajo '+issue.legajo+': '+issue.reason+'.'));
  if(source.issues.length>50)issues.append(node('li','… y '+(source.issues.length-50)+' más.'));
  $('deliveries').hidden=source.people.length===0;
  say(source.people.length?(source.issues.length?'Hay '+plural(source.issues.length,'observación','observaciones')+' en los cierres: corregilas antes de generar las entregas.':'Cierres leídos. Abrí la entrega que necesites.'):'No hay nada cerrado en ese mes.',source.issues.length>0||source.people.length===0);
 }));
 $('period').addEventListener('change',()=>{if(source&&source.period!==$('period').value){forget();say('Cambiaste el mes: buscá los cierres de nuevo.');}});
 $('login').addEventListener('click',()=>{globalThis.location.href='/login.html';});
 $('emb-template').addEventListener('click',()=>publish($('emb-out'),[{name:'registro-embargos-vigentes.csv',bytes:embargoRegisterTemplate(),note:'abrila con Excel, una fila por orden'}],['Completá la plantilla, hacela aprobar por otra persona y cargala arriba.']));
 $('emb-run').addEventListener('click',()=>deliver($('emb-out'),async()=>{
  const file=$('emb-file').files?.[0];if(!file)throw Error('Elegí el archivo del registro de embargos vigentes.');
  if(file.size>2000000)throw Error('El registro es demasiado grande.');
  const smvmText=$('emb-smvm').value.trim(),smvm=smvmText?embargoCents(smvmText):null;if(smvmText&&smvm===null)throw Error('El salario mínimo no es un importe válido.');
  const month=embargoMonth(source,embargoRegister(parseEmbargoCsv(await file.text())),{baseRule:$('emb-rule').value,minimumWageCents:smvm===null?null:smvm.toString()});
  const files=[],lines=[plural(month.lines.length,'orden vigente','órdenes vigentes')+' · calculado '+manualPesos(month.totals.calculatedCents)+' · retenido en la liquidación '+manualPesos(month.totals.withheldCents)+'.'];
  if(month.canCalculate)files.push({...embargoWorkbook(month),note:'cálculo por persona y control'});
  if(month.canPay){files.push({...embargoCbuWorkbook(month),note:'para Tesorería: una transferencia por embargo'});for(const kind of ['alimentario','comercial'])if(month.lines.some(line=>line.order.kind===kind))files.push({...embargoNote(month,kind),note:'listado para el expediente de Cajas'});}
  else lines.push('El listado de CBU y los listados para el expediente de Cajas no se generan hasta resolver lo siguiente:');
  return {files,lines,warnings:[...month.blockers,...month.warnings.map(text=>'Revisar: '+text)]};
 }));
 $('tope-run').addEventListener('click',()=>deliver($('tope-out'),async()=>{
  const control=topeControl(source,{legalRate:$('tope-legal').value,capRate:$('tope-cap').value});
  return {files:[{...topeWorkbook(control),note:'revisión completa, excedidos y recorte sugerido'}],lines:[
   plural(control.count,'legajo revisado','legajos revisados')+' · '+plural(control.exceededCount,'excedido','excedidos')+' · '+control.exceededWithoutJudicialCount+' siguen excedidos sin contar embargos judiciales · exceso total $ '+topeDecimal(control.excessUnits).replace(/\.(\d\d)\d+$/,',$1')+'.',
   'Recorte sugerido sobre descuentos voluntarios: '+manualPesos(control.suggestedCutCents)+' en '+plural(control.suggestedCutCount,'legajo','legajos')+'; '+control.resolvableCount+' de '+control.exceededCount+' volverían a la referencia. Exceso que queda aunque se recorte (ley y embargos): '+manualPesos(control.remainingExcessCents)+'.',
   'Es una revisión, no un tope: MuniControl no recorta nada y los embargos no se tocan. La decisión se anota en la hoja «RECORTE SUGERIDO».']};
 }));
 const accounts=()=>{const out={};for(const line of $('accounts').value.split(/\r?\n/)){const [key,account='',bank='']=line.split(';').map(part=>part.trim());if(key)out[key]={account,bank};}return out;};
 $('cajas-run').addEventListener('click',()=>deliver($('cajas-out'),async()=>{
  const tariff={perRecord:$('canon-record').value,fixedMonthly:$('canon-fixed').value,perListing:$('canon-listing').value},hasTariff=Object.values(tariff).every(value=>value.trim()!=='');
  const canon=hasTariff?canonMonth(source,tariff):null,month=cajasMonth(source,{canon}),files=[],lines=[],warnings=[...month.problems];
  if(!hasTariff)warnings.push('Sin los tres valores del canon la planilla sale sin la columna de procesamiento y no se arma la nota a mutuales.');
  lines.push('Total retenido y aportado '+manualPesos(month.totals.total)+' · control contra los cierres: diferencia '+manualPesos(month.control.differenceCents)+'.');
  if(month.canExport)for(const book of cajasWorkbooks(month,accounts()))files.push({...book,note:'a depositar '+manualPesos(book.depositCents)+' · coparticipación '+manualPesos(book.copartCents)});
  if(canon){lines.push('Canon del mes '+manualPesos(canon.totalCents)+'.');files.push({...canonDetailWorkbook(canon),note:'canon por entidad'},{...canonNote(canon,{date:$('note-date').value.trim(),addressee:$('addressee').value.trim()}),note:'nota al Intendente'});}
  return {files,lines,warnings};
 }));
 $('art-run').addEventListener('click',()=>deliver($('art-out'),async()=>{
  const summary=artSummary(source,{rate:$('art-rate').value,fixedPerWorker:$('art-fixed').value}),files=[],warnings=summary.unassigned.map(item=>'Personal sin grupo en '+item.where+': '+plural(item.count,'legajo','legajos')+'. Avisá a soporte para agregar la repartición a un grupo.');
  if(summary.canExport)files.push({...artSummaryWorkbook(summary),note:'resumen'},{...artNote(summary,{date:$('note-date').value.trim(),addressee:$('addressee').value.trim(),insurer:$('art-insurer').value.trim()||'la aseguradora'}),note:'nota de pago'});
  files.push({...artNominalWorkbook(source),note:'una fila por legajo'});
  const lines=[plural(summary.count,'trabajador','trabajadores')+' · masa salarial '+manualPesos(summary.masaCents)+' · total a pagar '+manualPesos(summary.totalCents)+'.'];
  if(summary.sharedCount)lines.push(plural(summary.sharedCount,'persona tiene','personas tienen')+' más de un legajo: se cuentan una sola vez (la masa salarial de todos sus legajos sí se suma).');
  if(summary.unpaidCount)warnings.push('Revisar: '+plural(summary.unpaidCount,'persona figura','personas figuran')+' en la mensual sin masa salarial (por ejemplo, licencia sin goce). Se contaron igual para la suma fija.');
  return {files,lines,warnings};
 }));
 $('gob-run').addEventListener('click',()=>deliver($('gob-out'),async()=>{
  const month=gobiernoMonth(source,{osepEmployeeRate:$('gob-employee').value,osepEmployerRate:$('gob-employer').value,imponible1Cap:$('gob-cap').value}),g=month.scopes.general;
  const signature=$('gob-signature').value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).slice(0,4);
  const lines=[plural(g.agents,'agente','agentes')+' = registros de los «Expo» ('+month.scopes['42'].agents+' en jurisdicción 42 más '+month.scopes['55'].agents+' en 55, suma simple) · '+plural(g.legajos,'legajo','legajos')+' · '+plural(g.teachers,'legajo docente','legajos docentes')+'.'],warnings=[...month.problems];
  for(const j of ['42','55']){const count=month.agentRule.counting[j],c=month.sipress[j];
   if(count.informedZero.length||count.omitted.length)lines.push('Jurisdicción '+j+': sin haber en todo el mes (se cuentan; en el «Expo» van con situación 13): '+(count.informedZero.join(', ')||'ninguno')+' · con cero acá y haber en la otra nómina (no se cuentan acá): '+(count.omitted.join(', ')||'ninguno')+'.');
   if(!c.comparison){warnings.push('Control SIPRESS de la jurisdicción '+j+': '+c.note);continue;}
   const review=c.comparison.rows.filter(row=>row.state==='revisar');
   lines.push('Control SIPRESS jurisdicción '+j+': '+(review.length?plural(review.length,'renglón para revisar','renglones para revisar')+' antes de subir (ver los avisos).':'las diferencias con lo que SIPRESS va a determinar son de centavos o cero.'));
   for(const row of review)warnings.push('Revisar antes de subir la jurisdicción '+j+': '+row.label+' · declarado '+manualPesos(row.declaredCents)+' · SIPRESS va a determinar '+manualPesos(row.determinedCents)+' · diferencia '+manualPesos(row.differenceCents)+'.');}
  if(month.imponible1CapCents===null)warnings.push('Sin el tope de la imponible 1 el control de aportes supone que nadie supera la base imponible máxima del mes. Cargá el mismo tope que en Preparación F.931.');
  return {files:month.canExport?[{...gobiernoWorkbook(month,{signature}),note:'tres hojas del formulario y la hoja de control SIPRESS (no se presenta)'}]:[],lines,warnings};
 }));
 $('seos-run').addEventListener('click',()=>deliver($('seos-out'),async()=>{
  const institutions=seosInstitutions($('seos-institutions').value),month=seosMonth(source,{institutions:institutions.map}),files=[],warnings=[...month.problems,...institutions.problems.map(text=>'Número de institución, '+text+'.')];
  const lines=[plural(month.rows.length,'docente','docentes')+' de la jurisdicción 55 · remunerativo '+manualPesos(month.totals.rem)+' · no remunerativo y asignaciones '+manualPesos(month.totals.nonRem)+'.'];
  if(month.missingInstitutions.length)warnings.push('Revisar: falta el número de institución de las reparticiones '+month.missingInstitutions.join(', ')+'.');
  if(month.skippedLegajos.length)lines.push(plural(month.skippedLegajos.length,'legajo','legajos')+' de la jurisdicción 55 sin remunerativo en la mensual: no van a la preliquidación.');
  if(!month.canExport)return {files,lines,warnings};
  files.push({...seosPreliquidacionWorkbook(month),note:'preliquidación: planilla de apoyo'},{...seosCargosWorkbook(month),note:'declaración de cargos, una hoja por jardín, para completar'});
  if($('seos-received').value.trim()){
   const inputs=seosDeclarationInputs({received:$('seos-received').value,previousBalance:$('seos-previous').value,art:$('seos-art').value}),book=seosDeclarationWorkbook(month,inputs,{address:$('seos-address').value.trim(),contact:$('seos-contact').value.trim(),percent:$('seos-percent').value.trim()});
   lines.push('Rendición: recibido '+manualPesos(book.receivedCents)+' · aplicado '+manualPesos(book.appliedCents)+' · saldo '+manualPesos(book.balanceCents)+'.');
   files.push({...book,note:'declaración jurada de descargo'},{...seosNote(month,{date:$('note-date').value.trim()}),note:'nota de rendición'});
  }else warnings.push('Sin el aporte estatal recibido no se arman la declaración jurada ni la nota de rendición.');
  return {files,lines,warnings};
 }));
 controls();
 return {host};
}

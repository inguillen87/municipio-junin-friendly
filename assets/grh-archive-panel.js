// Pantalla «Archivo histórico de GRH» (Liquidaciones → Consultas). Recibos de GRH de meses pasados, de sólo lectura y
// con procedencia: se buscan por legajo o por mes y se abre el recibo con el aviso «Fuente: GRH (histórico)».
// Importación única: quien prepara recibos elige el respaldo (.sql.gz), que se lee en esta computadora; se sube por
// partes y OTRA persona que aprueba recibos revisa las cantidades y algunos recibos, y aprueba. Cada consulta queda
// registrada (quién, qué buscó, cuántos resultados).
import {GRH_ARCHIVE_ENDPOINT as endpoint,GRH_ARCHIVE_SOURCE_LABEL,GrhSqlDumpReader,GrhArchiveBuilder,grhArchiveStartBody,manifestLines,receiptSections,GRH_ARCHIVE_SECTION_LABELS,
 dayLabel,periodLabel,parsePeriod,moneyLabel,quantityLabel,instantLabel,countLabel,runTypeLabel} from './grh-archive-model.js';
import {PAGE_PRIVACY_EVENT,pageWithdrawn} from './page-privacy.js';
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;if(cls)n.className=cls;return n;};
const hex=buf=>Array.from(new Uint8Array(buf),b=>b.toString(16).padStart(2,'0')).join('');
const sha256Text=async text=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));
const STATES={uploading:'Subiendo partes',ready:'Lista para revisar',approved:'Aprobada',rejected:'Rechazada'};
/** Lee el respaldo elegido (.sql.gz o .sql) y lo pasa al armador; avisa el avance en fracción del archivo. */
async function readBackup(file,builder,onProgress){
 let read=0;let stream=file.stream().pipeThrough(new TransformStream({transform(chunk,ctl){read+=chunk.byteLength;onProgress?.(read/Math.max(1,file.size));ctl.enqueue(chunk);}}));
 if(/\.gz$/i.test(file.name))stream=stream.pipeThrough(new DecompressionStream('gzip'));
 const reader=stream.pipeThrough(new TextDecoderStream('utf-8')).getReader(),dump=new GrhSqlDumpReader((t,r)=>builder.row(t,r));
 for(;;){const {value,done}=await reader.read();if(done)break;dump.push(value);await builder.drain();}
 return dump.finish();
}
export function mountGrhArchive(container,{fetchImpl=(...a)=>fetch(...a)}={}){
 if(!container||container.querySelector('[data-grh-archive]'))return null;
 const host=node('section',null,'grh-archive');host.dataset.grhArchive='';host.setAttribute('aria-labelledby','grhArchiveTitle');
 host.innerHTML=`<header class="grh-archive-head"><h2 id="grhArchiveTitle">Archivo histórico de GRH</h2>
 <p>Recibos de GRH de meses pasados (conceptos, cantidades e importes), guardados en MuniControl para consultarlos sin el sistema viejo. Son de <strong>sólo lectura</strong>: no se recalculan ni se cambian.</p>
 <p class="grh-archive-note">Cada consulta queda registrada: quién la hizo, qué buscó y cuántos recibos vio.</p></header>
 <p data-ga-status role="status" aria-live="polite">Cargando el archivo histórico…</p>
 <div data-ga-active></div>
 <form data-ga-search class="grh-archive-search" hidden><fieldset><legend>Buscar recibos</legend>
  <label>Legajo<input data-ga-legajo inputmode="numeric" pattern="[0-9]*" maxlength="9" autocomplete="off"></label>
  <label>Mes (mm/aaaa)<input data-ga-period inputmode="numeric" placeholder="03/2008" maxlength="7" autocomplete="off"></label>
  <label>Tipo<select data-ga-type><option value="">Todos</option><option value="M">M · Mensuales</option><option value="S">Tipo S</option><option value="V">Tipo V</option><option value="P">Tipo P</option><option value="O">Tipo O</option><option value="F">Tipo F</option></select></label>
  <button type="submit" data-ga-find>Buscar</button></fieldset><p class="grh-archive-note">Escribí un legajo, un mes o los dos.</p></form>
 <div data-ga-results></div>
 <article data-ga-receipt class="grh-archive-receipt" hidden tabindex="-1"></article>
 <section data-ga-import class="grh-archive-box" hidden><h3>Importar el respaldo de GRH</h3>
  <p>Elegí el respaldo completo de GRH (<code>.sql.gz</code>). Se lee en esta computadora; al servidor van los recibos por partes, con la huella del respaldo y la de cada parte. Después, otra persona que aprueba recibos revisa y aprueba. La importación es única.</p>
  <label>Respaldo de GRH<input type="file" accept=".gz,.sql" data-ga-file></label>
  <button type="button" data-ga-read>Leer respaldo</button>
  <progress data-ga-progress max="1" value="0" hidden></progress>
  <dl data-ga-manifest class="grh-archive-facts"></dl>
  <button type="button" data-ga-upload hidden>Subir al archivo histórico</button></section>
 <section data-ga-review class="grh-archive-box" hidden><h3>Revisar y aprobar la importación</h3>
  <p data-ga-review-text></p><dl data-ga-review-facts class="grh-archive-facts"></dl>
  <p>Antes de aprobar, buscá algunos recibos (por legajo o por mes) y comparalos con GRH o con recibos en papel. Si tenés el mismo respaldo, podés comprobar su huella.</p>
  <label>Comprobar la huella con el archivo (opcional)<input type="file" accept=".gz,.sql" data-ga-verify-file></label><p data-ga-verify-result></p>
  <button type="button" data-ga-review-search>Buscar recibos de esta importación</button>
  <label class="grh-archive-check"><input type="checkbox" data-ga-confirm>Revisé las cantidades y algunos recibos.</label>
  <div class="grh-archive-actions"><button type="button" data-ga-approve>Aprobar archivo histórico</button><button type="button" class="secondary" data-ga-reject>Rechazar importación</button></div></section>
 <details data-ga-reads class="grh-archive-box" hidden><summary>Últimas consultas registradas</summary><ul data-ga-reads-list></ul></details>`;
 container.append(host);const $=k=>host.querySelector('[data-ga-'+k+']');
 let busy=false,state=null,built=null,builtFile=null,searchImport=null,reviewImport=null;
 const say=(m,kind='neutral')=>{$('status').textContent=m;$('status').dataset.state=kind;};
 async function request(url,options={}){const r=await fetchImpl(url,{cache:'no-store',credentials:'same-origin',...options});const v=await r.json().catch(()=>null);if(!r.ok||v?.ok!==true)throw Object.assign(Error(v?.error??'No se confirmó la operación.'),{status:r.status,code:v?.code});return v.data;}
 const post=(operation,payload)=>request(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operation,payload})});
 async function perform(work){if(busy)return;busy=true;host.setAttribute('aria-busy','true');try{await work();}catch(e){say(e.message,'error');}finally{busy=false;host.setAttribute('aria-busy','false');}}
 function facts(dl,rows){dl.replaceChildren();for(const [k,v]of rows){dl.append(node('dt',k),node('dd',v));}}
 function provenanceLines(i){return [['Respaldo',i.source.name],['Fecha del respaldo',dayLabel(i.source.completedOn)||'sin fecha'],['Huella SHA-256',i.source.sha256],['Importado por',i.importedBy+' · '+instantLabel(i.importedAt)]]
  .concat(i.decision?[[i.decision.command==='approve'?'Aprobado por':'Rechazado por',i.decision.by+' · '+instantLabel(i.decision.at)]]:[]);}
 function render(){
  const active=state.imports.find(i=>i.id===state.activeImportId)??null;$('active').replaceChildren();
  if(active){const box=node('section',null,'grh-archive-box grh-archive-active');box.append(node('p',GRH_ARCHIVE_SOURCE_LABEL,'grh-archive-source'),node('h3','Archivo vigente: '+periodLabel(active.manifest.regularFirstPeriod??active.manifest.firstPeriod)+' a '+periodLabel(active.manifest.regularLastPeriod??active.manifest.lastPeriod)));const dl=node('dl',null,'grh-archive-facts');facts(dl,[...manifestLines(active.manifest).slice(0,4),...provenanceLines(active)]);box.append(dl);$('active').append(box);}
  else $('active').append(node('p','Todavía no hay un archivo histórico de GRH aprobado en este municipio.','grh-archive-empty'));
  $('search').hidden=!active;
  const pending=state.imports.find(i=>i.state==='uploading'||i.state==='ready')??null;
  $('import').hidden=!(state.permissions.canImport&&!active&&(!pending||pending.mine&&pending.state==='uploading'));
  if(pending?.mine&&pending.state==='uploading')$('read').textContent='Elegir el mismo respaldo y continuar ('+pending.partsReceived+' de '+pending.partCount+' partes subidas)';
  reviewImport=pending?.state==='ready'?pending:null;$('review').hidden=!reviewImport;
  if(reviewImport){$('review-text').textContent=reviewImport.canReview?'Importación lista: todas las partes llegaron con la huella declarada.':'Importación lista. La aprueba otra persona que aprueba recibos (no quien la importó).';
   facts($('review-facts'),[...manifestLines(reviewImport.manifest),...provenanceLines(reviewImport)]);
   for(const k of ['approve','reject','confirm'])$(k).disabled=!reviewImport.canReview;}
  $('reads').hidden=!state.recentReads.length;$('reads-list').replaceChildren(...state.recentReads.map(r=>node('li',instantLabel(r.at)+' · '+r.by+' · '+(r.kind==='receipt'?'abrió el recibo':'buscó')+(r.legajo!==null?' legajo '+r.legajo:'')+(r.period?' · '+periodLabel(r.period):'')+(r.runType?' · '+runTypeLabel(r.runType):'')+' · '+countLabel(r.results)+' resultado(s)')));
 }
 async function load(){
  try{state=await request(endpoint+'?resource=status');}catch(e){if(e.status===403)return say('Tu cuenta no tiene acceso al archivo histórico de GRH (es para quien consulta recibos).');if(e.code==='GRH_ARCHIVE_UNAVAILABLE')return say(e.message);throw e;}
  render();say(state.activeImportId?'Archivo histórico disponible. Buscá por legajo o por mes.':state.permissions.canImport?'No hay archivo aprobado. Podés importar el respaldo de GRH.':'No hay archivo aprobado todavía.');
 }
 function resultsTable(data,importId){
  const box=$('results');box.replaceChildren();box.hidden=false;
  const head=node('p',(data.total?countLabel(data.total)+' recibo(s)':'No hay recibos con esos datos')+(data.employee?.name?' · Legajo de '+data.employee.name:''),'grh-archive-count');box.append(node('p',GRH_ARCHIVE_SOURCE_LABEL,'grh-archive-source'),head);
  if(!data.items.length)return;
  const wrap=node('div',null,'grh-archive-table-wrap'),table=node('table',null,'grh-archive-table');table.append(node('caption','Recibos de GRH (histórico)'));
  const tr=node('tr');for(const h of ['Mes','Tipo','Pago','Legajo','Nombre','Neto a pagar',''])tr.append(node('th',h));const thead=node('thead');thead.append(tr);table.append(thead);
  const body=node('tbody');
  for(const it of data.items){const row=node('tr');const cells=[['Mes',String(it.month).padStart(2,'0')+'/'+it.year],['Tipo',runTypeLabel(it.runType)],['Pago',dayLabel(it.paidOn)],['Legajo',String(it.legajo)],['Nombre',it.name??'—'],['Neto a pagar',it.netPayable===null?'—':'$ '+moneyLabel(it.netPayable)]];
   for(const [l,v]of cells){const td=node('td',v);td.dataset.label=l;row.append(td);}
   const td=node('td');const open=node('button','Ver recibo');open.type='button';open.dataset.gaOpen='';open.addEventListener('click',()=>perform(()=>openReceipt(it,importId)));td.append(open);row.append(td);body.append(row);}
  table.append(body);wrap.append(table);box.append(wrap);
  if((data.page+1)*data.pageSize<data.total){const more=node('button','Ver más recibos');more.type='button';more.addEventListener('click',()=>perform(()=>search(data.page+1)));box.append(more);}
 }
 async function search(page=0){
  const legajo=$('legajo').value.trim(),periodText=$('period').value.trim(),period=periodText?parsePeriod(periodText):'',type=$('type').value;
  if(legajo&&!/^\d{1,9}$/.test(legajo))throw Error('El legajo es un número.');if(periodText&&!period)throw Error('Escribí el mes como mm/aaaa (por ejemplo 03/2008).');if(!legajo&&!period)throw Error('Escribí un legajo o un mes.');
  const importId=searchImport;const q=new URLSearchParams({resource:'search'});if(legajo)q.set('legajo',String(Number(legajo)));if(period)q.set('period',period);if(type)q.set('type',type);if(page)q.set('page',String(page));if(importId)q.set('import',importId);
  say('Buscando…');const data=await request(endpoint+'?'+q);$('receipt').hidden=true;resultsTable(data,importId);say(data.total?'Encontré '+countLabel(data.total)+' recibo(s).':'No hay recibos con esos datos.','success');
 }
 async function openReceipt(it,importId){
  const q=new URLSearchParams({resource:'receipt',legajo:String(it.legajo),year:String(it.year),month:String(it.month),type:it.runType,paid:it.paidOn});if(importId)q.set('import',importId);
  const d=await request(endpoint+'?'+q),r=d.receipt,e=d.employee??{},art=$('receipt');art.replaceChildren();
  art.append(node('p',d.provenance.label,'grh-archive-source grh-archive-banner'),node('h3','Recibo histórico · '+String(r.month).padStart(2,'0')+'/'+r.year+' · '+runTypeLabel(r.runType)));
  const dl=node('dl',null,'grh-archive-facts');facts(dl,[['Legajo',String(r.legajo)],['Nombre',e.name??'—'],['CUIL',e.cuil??'—'],['Ingreso',dayLabel(e.entryDate)||'—'],['Fecha de pago',dayLabel(r.paidOn)],['Convenio',r.agreement??'—'],['Centro de costo',r.costCenter??'—'],['Sector',r.sector??'—'],['Lugar de pago',r.payPlace??'—']]);art.append(dl);
  if(d.atDate){const h=d.atDate.data;art.append(node('h4','Legajo a esa fecha (historia de GRH, '+periodLabel(d.atDate.period)+')'));const hl=node('dl',null,'grh-archive-facts');facts(hl,[['Convenio',h.agreement??'—'],['Categoría',h.category??'—'],['Cargo',h.position??'—'],['Repartición',h.distribution??'—'],['Área',h.area??'—']].filter(x=>x[1]!=='—'));art.append(hl);}
  const sections=receiptSections(r.lines);
  for(const [k,lines]of Object.entries(sections)){if(!lines.length)continue;art.append(node('h4',GRH_ARCHIVE_SECTION_LABELS[k]));const wrap=node('div',null,'grh-archive-table-wrap'),t=node('table',null,'grh-archive-table grh-archive-lines');const tr=node('tr');for(const h of ['Concepto','Descripción','Cantidad','Importe'])tr.append(node('th',h));const th=node('thead');th.append(tr);t.append(th);const tb=node('tbody');
   for(const l of lines){const row=node('tr');for(const [lab,v]of [['Concepto',l.code],['Descripción',l.name??'(sin descripción en GRH)'],['Cantidad',quantityLabel(l.quantity)],['Importe','$ '+moneyLabel(l.amount)]]){const td=node('td',v);td.dataset.label=lab;row.append(td);}tb.append(row);}t.append(tb);wrap.append(t);art.append(wrap);}
  if(r.netPayable!==null)art.append(node('p','Neto a pagar: $ '+moneyLabel(r.netPayable),'grh-archive-net'));
  const p=d.provenance;art.append(node('p','Procedencia: respaldo '+p.sourceName+(p.sourceCompletedOn?' del '+dayLabel(p.sourceCompletedOn):'')+' · huella '+p.sourceSha256.slice(0,16)+'… · importado por '+p.importedBy+(p.approved?' · aprobado por '+p.approvedBy+' el '+instantLabel(p.approvedAt):' · SIN APROBAR (revisión)')+'. Documento de consulta: no reemplaza al recibo firmado original.','grh-archive-note'));
  const tools=node('div',null,'grh-archive-actions'),print=node('button','Imprimir');print.type='button';print.addEventListener('click',()=>{document.body.classList.add('grh-archive-printing');window.print();setTimeout(()=>document.body.classList.remove('grh-archive-printing'),500);});
  const back=node('button','Volver a la búsqueda','secondary');back.type='button';back.addEventListener('click',()=>{art.hidden=true;$('results').hidden=false;$('find').focus();});tools.append(print,back);art.append(tools);
  $('results').hidden=true;art.hidden=false;art.focus();say('Recibo abierto. '+GRH_ARCHIVE_SOURCE_LABEL+'.');
 }
 async function readFile(file,emit){
  const builder=new GrhArchiveBuilder({sha256:sha256Text,emit});$('progress').hidden=false;$('progress').value=0;
  const info=await readBackup(file,builder,f=>{$('progress').value=f;});
  const fileSha=hex(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()));
  let completedOn=info.completedOn;if(!completedOn){const m=/(\d{4})(\d{2})(\d{2})\d{0,2}/.exec(file.name);if(m)completedOn=m[1]+'-'+m[2]+'-'+m[3];}
  return grhArchiveStartBody(await builder.finish({source:{sha256:fileSha,name:file.name.slice(0,200),kind:'sql_gz',completedOn,database:info.database}}));
 }
 $('search').addEventListener('submit',ev=>{ev.preventDefault();perform(()=>search(0));});
 $('read').addEventListener('click',()=>perform(async()=>{const file=$('file').files?.[0];if(!file||!/\.(sql|gz)$/i.test(file.name))throw Error('Elegí el respaldo de GRH (.sql.gz o .sql).');
  say('Leyendo el respaldo en esta computadora… (puede tardar unos minutos)');const t0=performance.now();built=await readFile(file,null);builtFile=file;
  facts($('manifest'),[...manifestLines(built.manifest),['Huella del respaldo',built.source.sha256],['Partes a subir',countLabel(built.manifest.parts.length)]]);
  $('upload').hidden=false;say('Respaldo leído en '+Math.round((performance.now()-t0)/1000)+' s. Revisá las cantidades y subilo.','success');}));
 $('upload').addEventListener('click',()=>perform(async()=>{if(!built||!builtFile)throw Error('Primero leé el respaldo.');
  const started=await post('start',built);const have=new Set(started.summary.receivedSeqs),total=built.manifest.parts.length;let done=have.size;
  say(started.resumed?'Continúo la importación: faltan '+(total-done)+' partes.':'Importación iniciada. Subiendo '+total+' partes…');
  await readFile(builtFile,async(seq,kind,rows,data,sha)=>{if(sha!==built.manifest.parts[seq][2])throw Error('La segunda lectura del respaldo no coincide con la primera (parte '+(seq+1)+'). No se subió nada más.');
   if(have.has(seq))return;for(let attempt=1;;attempt++){try{await post('part',{importId:started.importId,seq,data});break;}catch(e){if(attempt>=3||e.status&&e.status<500)throw e;await new Promise(r=>setTimeout(r,1500*attempt));}}
   done++;$('progress').value=done/total;say('Subiendo… parte '+done+' de '+total+'.');});
  built=null;$('upload').hidden=true;$('manifest').replaceChildren();await load();say('Importación completa. Ahora otra persona que aprueba recibos la revisa y la aprueba.','success');}));
 $('verify-file').addEventListener('change',()=>perform(async()=>{const f=$('verify-file').files?.[0];if(!f||!reviewImport)return;const h=hex(await crypto.subtle.digest('SHA-256',await f.arrayBuffer()));
  $('verify-result').textContent=h===reviewImport.source.sha256?'La huella coincide: es el mismo respaldo.':'La huella NO coincide: es otro archivo.';$('verify-result').dataset.state=h===reviewImport.source.sha256?'success':'error';}));
 $('review-search').addEventListener('click',()=>{if(!reviewImport)return;searchImport=reviewImport.id;$('search').hidden=false;$('legajo').focus();say('Buscá recibos de la importación en revisión (todavía sin aprobar).');});
 const decide=command=>perform(async()=>{if(!reviewImport)return;if(command==='approve'&&!$('confirm').checked)throw Error('Marcá que revisaste las cantidades y algunos recibos.');
  const r=await post('decide',{importId:reviewImport.id,command,sourceSha256:reviewImport.source.sha256});searchImport=null;await load();say(command==='approve'?'Archivo histórico aprobado: ya se puede consultar.':'Importación rechazada.','success');return r;});
 $('approve').addEventListener('click',()=>decide('approve'));$('reject').addEventListener('click',()=>decide('reject'));
 document.addEventListener(PAGE_PRIVACY_EVENT,()=>{if(pageWithdrawn()){$('results').replaceChildren();$('receipt').replaceChildren();$('receipt').hidden=true;}});
 let loaded=false;const show=()=>{if(!loaded){loaded=true;perform(load);}};
 return {show,reload:()=>perform(load)};
}

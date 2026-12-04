// Pantalla «Firma del recibo oficial» (Nómina → Recibos propios). Quien prepara recibos propone firmante (aclaración y
// cargo) y la imagen escaneada de su firma ológrafa; otra persona que aprueba recibos la revisa (ve la imagen) y la
// aprueba o la rechaza. Sólo la aprobada queda vigente; se puede revocar y los recibos vuelven a salir como copia.
// La imagen se convierte en la computadora a JPEG sobre fondo blanco (sin metadatos) antes de enviarse.
import {OWN_RECEIPT_SIGNATURE_ENDPOINT as endpoint,OWN_RECEIPT_SIGNATURE_ANY,OWN_RECEIPT_SIGNATURE_CAPS,OWN_RECEIPT_SIGNATURE_KINDS,ownSignatureBootstrap,ownSignatureDetail,ownSignatureProposal,ownSignatureDecision,ownSignatureRevocation,ownSignatureReceipt,ownSignatureAttempt,ownFromBase64} from './own-receipt-signature-model.js';
import {ownRunWorkspaceAccess} from './own-payroll-run-workspace-model.js';
import {PAGE_PRIVACY_EVENT,pageWithdrawn} from './page-privacy.js';
const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const statuses={pending:'Pendiente de revisión',approved:'Aprobada',rejected:'Rechazada'};
const when=v=>{const d=new Date(v);return Number.isNaN(d.getTime())?String(v):d.toLocaleString('es-AR');};
// Lee una imagen elegida y la reescribe como JPEG (máx. 1200×450, fondo blanco). Devuelve los bytes.
async function toJpeg(file){
 if(!file||!/^image\/(png|jpeg)$/.test(file.type)||file.size>8*1024*1024)throw Error('Elegí una imagen PNG o JPEG de hasta 8 MiB.');
 const bitmap=await createImageBitmap(file),scale=Math.min(1,1200/bitmap.width,450/bitmap.height),w=Math.max(16,Math.round(bitmap.width*scale)),h=Math.max(16,Math.round(bitmap.height*scale));
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const g=canvas.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,w,h);g.drawImage(bitmap,0,0,w,h);bitmap.close?.();
 for(const quality of [0.9,0.8,0.7,0.6]){const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',quality));const bytes=new Uint8Array(await blob.arrayBuffer());if(bytes.length<=196608)return bytes;}
 throw Error('La imagen sigue siendo demasiado grande. Recortala a la firma y volvé a intentar.');
}
export function mountOwnReceiptSignature(container){
 if(!container||container.querySelector('[data-signature]'))return;
 const host=node('details');host.className='own-receipt-signature';host.dataset.signature='';
 host.innerHTML=`<summary>Firma del recibo oficial</summary>
 <p>Con una firma aprobada y vigente, los recibos de emisiones aprobadas salen como <strong>Recibo oficial</strong> con la firma impresa, la aclaración, el cargo y un sello de control. Sin firma vigente, siguen saliendo como copia para revisión.</p>
 <p>La firma la sube quien prepara recibos y queda vigente sólo cuando <strong>otra persona</strong> que aprueba recibos la revisa y la aprueba.</p>
 <p data-signature-status role="status" aria-live="polite">Abrí esta sección para consultar la firma vigente.</p>
 <div data-signature-current></div>
 <fieldset data-signature-propose hidden><legend>Proponer firmante y firma</legend>
  <label>Aclaración (nombre del firmante)<input data-signature-name maxlength="120" autocomplete="off"></label>
  <label>Cargo<input data-signature-role maxlength="120" autocomplete="off"></label>
  <label>Imagen escaneada de la firma (PNG o JPEG; conviene recortada y sobre fondo blanco)<input type="file" accept="image/png,image/jpeg" data-signature-file></label>
  <label>Fundamento<textarea rows="2" minlength="10" maxlength="1000" data-signature-reason></textarea></label>
  <button type="button" data-signature-prepare>Revisar propuesta</button></fieldset>
 <section data-signature-proposals-box hidden><h4>Propuestas</h4><label>Propuesta<select data-signature-proposals></select></label><button type="button" data-signature-open>Ver propuesta completa</button></section>
 <section data-signature-review hidden><h4>Revisión</h4><p data-signature-review-text></p><img data-signature-image alt="Imagen de la firma propuesta" style="max-width:340px;max-height:130px;border:1px solid #ccd;background:#fff">
  <fieldset data-signature-decide hidden><legend>Decisión independiente</legend><label>Decisión<select data-signature-decision><option value="">Elegir…</option><option value="approve">Aprobar firma</option><option value="reject">Rechazar propuesta</option></select></label><label>Fundamento de la decisión<textarea rows="2" minlength="10" maxlength="1000" data-signature-decision-reason></textarea></label><button type="button" data-signature-review-decision>Revisar decisión</button></fieldset></section>
 <fieldset data-signature-revoke-box hidden><legend>Revocar la firma vigente</legend><label>Fundamento<textarea rows="2" minlength="10" maxlength="1000" data-signature-revoke-reason></textarea></label><button type="button" data-signature-revoke>Revisar revocación</button></fieldset>
 <section data-signature-confirmation hidden><p data-signature-operation></p><label><input type="checkbox" data-signature-confirm>Revisé la imagen, la aclaración, el cargo y el fundamento.</label><button type="button" data-signature-send>Registrar</button><button type="button" data-signature-recover hidden>Consultar el mismo intento</button></section>
 <p class="own-receipt-signature-future">${OWN_RECEIPT_SIGNATURE_KINDS.digital_certificate.label}: paso futuro, todavía no disponible. Esta firma es una imagen impresa en el PDF; no es firma digital.</p>`;
 container.append(host);const $=k=>host.querySelector('[data-signature-'+k+']');
 let busy=false,boot=null,detail=null,prepared=null,attempt=null,access=null,imageUrl=null;
 const status=(m,state='neutral')=>{$('status').textContent=m;$('status').dataset.state=state;};
 async function request(url,options={}){const r=await fetch(url,{cache:'no-store',credentials:'same-origin',...options});const value=await r.json().catch(()=>null);if(!r.ok||value?.ok!==true)throw Object.assign(Error(value?.error??'No se confirmó la operación.'),{status:r.status,code:value?.code});return value.data;}
 async function session(){const r=await fetch('/api/internal-auth',{cache:'no-store',credentials:'same-origin'});const value=await r.json().catch(()=>null);if(!r.ok||value?.ok!==true)throw Object.assign(Error('La sesión venció. Volvé a ingresar.'),{status:r.status});return ownRunWorkspaceAccess(value);}
 const can=caps=>!!access&&caps.every(c=>access.caps.has(c));
 async function perform(work){if(busy)return;busy=true;host.setAttribute('aria-busy','true');try{await work();}catch(e){status(e.message,'error');}finally{busy=false;host.setAttribute('aria-busy','false');}}
 function clearReview(){detail=null;$('review').hidden=true;$('decide').hidden=true;if(imageUrl){URL.revokeObjectURL(imageUrl);imageUrl=null;}$('image').removeAttribute('src');}
 function render(){
  const c=boot.current;$('current').replaceChildren();
  if(c.state==='active'){const s=c.signature;$('current').append(node('p',`Firma vigente (revisión ${c.revision}): ${s.signerName} · ${s.signerRole}. Propuesta por ${s.authorLabel}; aprobada por ${s.approvedBy} el ${when(s.approvedAt)}.`));}
  else $('current').append(node('p',c.revokedAt?`Sin firma vigente: revocada por ${c.revokedBy} el ${when(c.revokedAt)}. Los recibos salen como copia para revisión.`:'Sin firma vigente: los recibos salen como copia para revisión.'));
  $('propose').hidden=!boot.permissions.canPropose;$('revoke-box').hidden=!(boot.permissions.canReview&&c.state==='active');
  $('proposals').replaceChildren();for(const p of boot.proposals){const o=node('option',`${statuses[p.status]} · ${p.signerName} · ${p.signerRole} · ${p.authorLabel} · ${when(p.createdAt)}`);o.value=p.id;$('proposals').append(o);}
  $('proposals-box').hidden=!boot.proposals.length;
 }
 async function load(){access=await session();if(!OWN_RECEIPT_SIGNATURE_ANY.some(c=>access.caps.has(c))){status('La configuración de la firma es para quien prepara o aprueba recibos.');return;}boot=ownSignatureBootstrap(await request(endpoint+'?resource=bootstrap'));clearReview();render();status(boot.current.state==='active'?'Firma vigente verificada.':'No hay firma vigente.');}
 function confirmStep(body,label){prepared=body;$('confirmation').hidden=false;$('operation').textContent=label;$('confirm').checked=false;$('recover').hidden=true;}
 host.addEventListener('toggle',()=>{if(host.open&&!boot)perform(load);});
 $('prepare').addEventListener('click',()=>perform(async()=>{if(!can(OWN_RECEIPT_SIGNATURE_CAPS.propose))throw Error('Tu cuenta no permite proponer la firma.');const jpeg=await toJpeg($('file').files[0]);
  const body=await ownSignatureProposal({signerName:$('name').value,signerRole:$('role').value,jpeg,reason:$('reason').value,baseRevision:boot.current.revision});
  clearReview();$('review').hidden=false;imageUrl=URL.createObjectURL(new Blob([jpeg],{type:'image/jpeg'}));$('image').src=imageUrl;$('review-text').textContent=`Así se imprimirá: ${body.signerName} · ${body.signerRole} (${body.image.width}×${body.image.height} px).`;
  confirmStep(body,`Registrar propuesta de firma de ${body.signerName}. Queda pendiente hasta que otra persona la apruebe.`);}));
 $('open').addEventListener('click',()=>perform(async()=>{const id=$('proposals').value;detail=await ownSignatureDetail(await request(endpoint+'?resource=detail&id='+encodeURIComponent(id)));$('review').hidden=false;
  if(imageUrl)URL.revokeObjectURL(imageUrl);imageUrl=URL.createObjectURL(new Blob([ownFromBase64(detail.body.image.dataBase64)],{type:'image/jpeg'}));$('image').src=imageUrl;
  const p=detail.proposal;$('review-text').textContent=`${statuses[p.status]} · ${p.signerName} · ${p.signerRole} · propuesta por ${p.authorLabel}: ${p.reason}${p.decision?' · decisión: '+p.decision.actorLabel+' · '+p.decision.reason:''}`;
  $('decide').hidden=!(p.status==='pending'&&p.canReview&&can(OWN_RECEIPT_SIGNATURE_CAPS.approve));if(p.status==='pending'&&!p.canReview)status('La decisión la toma otra persona que apruebe recibos (no quien la propuso).');}));
 $('review-decision').addEventListener('click',()=>perform(async()=>{if(!detail)throw Error('Abrí la propuesta completa.');const command=$('decision').value;if(!['approve','reject'].includes(command))throw Error('Elegí aprobar o rechazar.');
  const body=ownSignatureDecision({command,proposal:detail.proposal,reason:$('decision-reason').value,baseRevision:detail.currentRevision});confirmStep(body,command==='approve'?`Aprobar la firma de ${detail.proposal.signerName}: desde ahora los recibos aprobados salen como Recibo oficial.`:'Rechazar la propuesta de firma.');}));
 $('revoke').addEventListener('click',()=>perform(async()=>{const body=ownSignatureRevocation({reason:$('revoke-reason').value,baseRevision:boot.current.revision});confirmStep(body,'Revocar la firma vigente: los recibos vuelven a salir como copia para revisión.');}));
 async function send(){const value=await ownSignatureReceipt(await request(endpoint,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':attempt.key},body:JSON.stringify({operation:'command',payload:attempt.body})}),attempt);return value;}
 function done(value){attempt=null;prepared=null;$('confirmation').hidden=true;status(`Operación registrada: ${({pending:'propuesta pendiente de revisión',approved:'firma aprobada y vigente',rejected:'propuesta rechazada',revoked:'firma revocada'})[value.status]} (revisión ${value.revision}).`,'success');}
 $('send').addEventListener('click',()=>perform(async()=>{if(!attempt){if(!prepared||!$('confirm').checked)throw Error('Confirmá la revisión.');access=await session();attempt=ownSignatureAttempt(crypto.randomUUID(),prepared,access.key);}
  try{done(await send());}catch(e){if(!e.status||e.status>=500)$('recover').hidden=false;throw e;}await load();}));
 $('recover').addEventListener('click',()=>perform(async()=>{if(!attempt)return;try{done(await ownSignatureReceipt(await request(endpoint+'?resource=attempt&key='+encodeURIComponent(attempt.key)),attempt));await load();}catch(e){if(e.status===404){status('No se registró ese intento. Podés reintentar el mismo envío.');return;}throw e;}}));
 document.addEventListener(PAGE_PRIVACY_EVENT,()=>{if(pageWithdrawn()){clearReview();prepared=null;$('confirmation').hidden=true;}});
 return {reload:()=>perform(load)};
}

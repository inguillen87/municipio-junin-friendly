// Firma del recibo oficial (pendiente D1). Contrato compartido por la pantalla, la API y el PDF del recibo.
//
// Qué hay: la configuración municipal del FIRMANTE (aclaración y cargo) y una IMAGEN de su firma ológrafa escaneada
// (JPEG). La sube alguien con permiso de preparar recibos y queda vigente sólo cuando OTRA persona con permiso de
// aprobar recibos la aprueba (migración 309, registro inmutable). Con firma vigente, el recibo de una emisión
// aprobada sale como «Recibo oficial» con la firma impresa y un sello de control; sin firma vigente, sigue saliendo
// como «copia para revisión», igual que antes.
//
// Qué NO hay todavía: firma digital con certificado (Ley 25.506). Queda declarado el lugar (`kind`
// 'digital_certificate', `ownReceiptDigitalSigner`) y documentado en docs/OWN_RECEIPT_SIGNATURE.md; no se implementa.
import {salaryExact,salaryHash,salaryKey,salaryUuid,salarySerialized} from './native-salary-catalog-model.js';
import {OWN_RECEIPT_READ} from './own-payroll-receipt-model.js';

export const OWN_RECEIPT_SIGNATURE_VERSION='own-receipt-signature.v1';
export const OWN_RECEIPT_SIGNATURE_ENDPOINT='/api/internal-own-receipt-signature';
// Leer la configuración: quien prepara o aprueba recibos. Proponer: preparar. Aprobar, rechazar o revocar: aprobar.
export const OWN_RECEIPT_SIGNATURE_ANY=Object.freeze(['payroll.receipt.prepare','payroll.receipt.approve']);
export const OWN_RECEIPT_SIGNATURE_READ=OWN_RECEIPT_READ;
export const OWN_RECEIPT_SIGNATURE_CAPS=Object.freeze({propose:Object.freeze([...OWN_RECEIPT_READ,'payroll.receipt.prepare']),approve:Object.freeze([...OWN_RECEIPT_READ,'payroll.receipt.approve']),reject:Object.freeze([...OWN_RECEIPT_READ,'payroll.receipt.approve']),revoke:Object.freeze([...OWN_RECEIPT_READ,'payroll.receipt.approve'])});
export const OWN_RECEIPT_SIGNATURE_KINDS=Object.freeze({
 scanned_holograph:Object.freeze({label:'Firma ológrafa escaneada (imagen impresa en el recibo)',available:true}),
 digital_certificate:Object.freeze({label:'Firma digital con certificado (Ley 25.506)',available:false})
});
export const OWN_RECEIPT_SIGNATURE_MAX_IMAGE_BYTES=196608;
export const OWN_RECEIPT_SIGNATURE_MAX_BYTES=360000;
const fail=message=>{throw Object.assign(Error(message),{code:'OWN_RECEIPT_SIGNATURE_INPUT_INVALID'});};
const need=(v,message)=>{if(!v)fail(message);};
const text=(v,min,max)=>typeof v==='string'&&v===v.trim()&&v===v.normalize('NFC')&&v.length>=min&&v.length<=max&&!/[<>\u0000-\u001f\u007f-\u009f]/.test(v);
const freeze=v=>{if(v&&typeof v==='object'&&!ArrayBuffer.isView(v)){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};

// Medidas de un JPEG (marcador SOF0/SOF1/SOF2). Sólo escala de grises (1 componente) o color (3): lo que el PDF
// del recibo puede dibujar tal cual, sin decodificar ni recomprimir la imagen.
export function ownSignatureJpegInfo(bytes){
 need(bytes instanceof Uint8Array&&bytes.length>=4&&bytes.length<=OWN_RECEIPT_SIGNATURE_MAX_IMAGE_BYTES,'La imagen de la firma debe ser un JPEG de hasta 192 KiB.');
 need(bytes[0]===0xff&&bytes[1]===0xd8&&bytes[bytes.length-2]===0xff&&bytes[bytes.length-1]===0xd9,'La imagen de la firma no es un JPEG completo.');
 let i=2;
 while(i+4<bytes.length){
  if(bytes[i]!==0xff){i++;continue;}
  const marker=bytes[i+1];if(marker===0xff){i++;continue;}if(marker===0xd8||marker>=0xd0&&marker<=0xd7||marker===0x01){i+=2;continue;}
  const length=bytes[i+2]<<8|bytes[i+3];need(length>=2&&i+2+length<=bytes.length,'La imagen de la firma está dañada.');
  if([0xc0,0xc1,0xc2].includes(marker)){const height=bytes[i+5]<<8|bytes[i+6],width=bytes[i+7]<<8|bytes[i+8],components=bytes[i+9];
   need(bytes[i+4]===8&&[1,3].includes(components),'La imagen de la firma debe ser JPEG de 8 bits en gris o color.');
   need(width>=16&&width<=4000&&height>=16&&height<=4000,'La imagen de la firma debe medir entre 16 y 4000 píxeles por lado.');
   return {width,height,components};}
  if(marker===0xda)break;i+=2+length;
 }
 fail('La imagen de la firma no declara sus medidas (JPEG no admitido).');
}
export const ownBase64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode(...bytes.subarray(i,i+0x8000));return btoa(s);};
export const ownFromBase64=b64=>{const s=atob(b64),out=new Uint8Array(s.length);for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i);return out;};
export const ownSha256Hex=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
// Misma huella que calcula PostgreSQL (own_receipt_signature_hash_v1): SHA-256 del serializado canónico.
export const ownSignatureHash=async body=>ownSha256Hex(new TextEncoder().encode(salarySerialized(body)));

function image(v){
 need(salaryExact(v,['mimeType','dataBase64','sha256','width','height'])&&v.mimeType==='image/jpeg'&&typeof v.dataBase64==='string'&&v.dataBase64.length<=262144&&/^[A-Za-z0-9+/]+={0,2}$/.test(v.dataBase64)&&v.dataBase64.length%4===0&&salaryHash(v.sha256),'La imagen de la firma no es válida.');
 const info=ownSignatureJpegInfo(ownFromBase64(v.dataBase64));need(info.width===v.width&&info.height===v.height,'Las medidas declaradas no coinciden con la imagen.');return info;
}
// Validación estructural del cuerpo de una operación (la misma que exige PostgreSQL).
export function ownSignatureCommand(v){
 need(v&&typeof v==='object'&&!Array.isArray(v)&&v.version===OWN_RECEIPT_SIGNATURE_VERSION&&['propose','approve','reject','revoke'].includes(v.command),'Operación de firma no admitida.');
 const keys={propose:['version','command','kind','signerName','signerRole','image','baseRevision','reason','reviewConfirmed'],approve:['version','command','proposalId','proposalSha256','baseRevision','reason','reviewConfirmed'],revoke:['version','command','baseRevision','reason','reviewConfirmed']}[v.command==='reject'?'approve':v.command];
 need(salaryExact(v,keys)&&text(v.reason,10,1000)&&v.reviewConfirmed===true&&Number.isSafeInteger(v.baseRevision)&&v.baseRevision>=0&&v.baseRevision<=999999,'Revisá el fundamento y confirmá la revisión.');
 if(v.command==='propose'){need(v.kind==='scanned_holograph','Por ahora sólo se admite la firma ológrafa escaneada. La firma digital con certificado es un paso futuro.');need(text(v.signerName,3,120)&&text(v.signerRole,3,120),'Escribí la aclaración y el cargo del firmante (3 a 120 caracteres).');image(v.image);}
 if(['approve','reject'].includes(v.command))need(salaryUuid(v.proposalId)&&salaryHash(v.proposalSha256),'Elegí la propuesta a decidir.');
 need(new TextEncoder().encode(JSON.stringify(v)).length<=OWN_RECEIPT_SIGNATURE_MAX_BYTES,'La propuesta supera su tamaño permitido.');
 return freeze(structuredClone(v));
}
export async function ownSignatureProposal({signerName,signerRole,jpeg,reason,baseRevision}){
 const info=ownSignatureJpegInfo(jpeg);
 return ownSignatureCommand({version:OWN_RECEIPT_SIGNATURE_VERSION,command:'propose',kind:'scanned_holograph',signerName:String(signerName??'').trim(),signerRole:String(signerRole??'').trim(),image:{mimeType:'image/jpeg',dataBase64:ownBase64(jpeg),sha256:await ownSha256Hex(jpeg),width:info.width,height:info.height},baseRevision,reason:String(reason??'').trim(),reviewConfirmed:true});
}
export const ownSignatureDecision=({command,proposal,reason,baseRevision})=>ownSignatureCommand({version:OWN_RECEIPT_SIGNATURE_VERSION,command,proposalId:proposal.id,proposalSha256:proposal.requestSha256,baseRevision,reason:String(reason??'').trim(),reviewConfirmed:true});
export const ownSignatureRevocation=({reason,baseRevision})=>ownSignatureCommand({version:OWN_RECEIPT_SIGNATURE_VERSION,command:'revoke',baseRevision,reason:String(reason??'').trim(),reviewConfirmed:true});

const signatureFields=['proposalId','approvalId','kind','signerName','signerRole','imageSha256','width','height','authorLabel','proposedAt','approvedBy','approvedAt','requestSha256'];
function current(v,withImage){
 need(salaryExact(v,['revision','state','signature','revokedAt','revokedBy'])&&Number.isSafeInteger(v.revision)&&v.revision>=0&&['none','active'].includes(v.state),'No se verificó la firma vigente.');
 if(v.state==='none'){need(v.signature===null,'No se verificó la firma vigente.');return v;}
 const s=v.signature;need(salaryExact(s,withImage?[...signatureFields,'image']:signatureFields)&&salaryUuid(s.proposalId)&&salaryUuid(s.approvalId)&&s.kind==='scanned_holograph'&&text(s.signerName,3,120)&&text(s.signerRole,3,120)&&salaryHash(s.imageSha256)&&salaryHash(s.requestSha256)&&typeof s.approvedBy==='string'&&typeof s.approvedAt==='string','No se verificó la firma vigente.');
 if(withImage){image(s.image);need(s.image.sha256===s.imageSha256&&s.image.width===s.width&&s.image.height===s.height,'La imagen no corresponde a la firma aprobada.');}
 return v;
}
export function ownSignatureSummary(v){
 need(salaryExact(v,['id','requestSha256','kind','signerName','signerRole','imageSha256','width','height','reason','baseRevision','createdAt','authorLabel','canReview','status','decision'])&&salaryUuid(v.id)&&salaryHash(v.requestSha256)&&salaryHash(v.imageSha256)&&['pending','approved','rejected'].includes(v.status)&&typeof v.canReview==='boolean'&&(v.status==='pending')===(v.decision===null),'No se verificó una propuesta de firma.');return v;
}
export function ownSignatureBootstrap(v){
 need(salaryExact(v,['version','current','proposals','permissions','digitalSignature'])&&v.version===OWN_RECEIPT_SIGNATURE_VERSION&&Array.isArray(v.proposals)&&v.proposals.length<=200&&salaryExact(v.permissions,['canPropose','canReview'])&&v.digitalSignature==='not_available','No se verificó la configuración de la firma.');
 current(v.current,false);v.proposals.forEach(ownSignatureSummary);return freeze(v);
}
export async function ownSignatureDetail(v){
 need(salaryExact(v,['version','proposal','body','currentRevision'])&&v.version===OWN_RECEIPT_SIGNATURE_VERSION&&Number.isSafeInteger(v.currentRevision),'No se verificó la propuesta completa.');
 ownSignatureSummary(v.proposal);const body=ownSignatureCommand(v.body);need(body.command==='propose'&&await ownSignatureHash(v.body)===v.proposal.requestSha256&&body.image.sha256===v.proposal.imageSha256&&await ownSha256Hex(ownFromBase64(body.image.dataBase64))===body.image.sha256,'La imagen o el cuerpo no coinciden con la propuesta registrada.');
 return freeze(v);
}
export async function ownSignatureReceipt(v,attempt=null){
 need(salaryExact(v,['version','eventId','proposalId','requestKey','requestSha256','command','status','revision','replayed'])&&v.version===OWN_RECEIPT_SIGNATURE_VERSION&&salaryUuid(v.eventId)&&salaryKey(v.requestKey)&&salaryHash(v.requestSha256)&&['pending','approved','rejected','revoked'].includes(v.status)&&Number.isSafeInteger(v.revision)&&typeof v.replayed==='boolean','No se verificó el comprobante de la firma.');
 if(attempt)need(v.requestKey===attempt.key&&v.command===attempt.body.command&&v.requestSha256===await ownSignatureHash(attempt.body),'El comprobante corresponde a otro intento.');return freeze(v);
}
// Firma vigente con imagen, verificada: la usa el PDF. Devuelve null si no hay firma vigente.
export async function ownSignatureOfficial(v){
 need(salaryExact(v,['version','current'])&&v.version===OWN_RECEIPT_SIGNATURE_VERSION,'No se verificó la firma vigente.');current(v.current,v.current?.state==='active');
 if(v.current.state!=='active')return null;
 const s=v.current.signature,jpeg=ownFromBase64(s.image.dataBase64);need(await ownSha256Hex(jpeg)===s.imageSha256,'La imagen de la firma no coincide con su huella aprobada.');
 return freeze({revision:v.current.revision,signerName:s.signerName,signerRole:s.signerRole,imageSha256:s.imageSha256,approvedBy:s.approvedBy,approvedAt:s.approvedAt,proposalId:s.proposalId,approvalId:s.approvalId,jpeg,...ownSignatureJpegInfo(jpeg)});
}
const day=iso=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));return m?m[3]+'/'+m[2]+'/'+m[1]:String(iso);};
// Presentación del recibo con firma vigente. Sólo para emisiones APROBADAS (las que el agente ve como suyas); una
// previa o una emisión sin aprobar sigue siendo copia para revisión aunque haya firma.
export function ownReceiptOfficialPresentation(official,{state}={}){
 if(!official||state!=='approved')return undefined;
 return {stampText:'RECIBO OFICIAL · FIRMA OLÓGRAFA DIGITALIZADA',subtitle:'Recibo oficial',
  signature:{jpeg:official.jpeg,width:official.width,height:official.height,components:official.components,signerName:official.signerName,signerRole:official.signerRole,
   seal:[`Sello de control · firma vigente revisión ${official.revision}, aprobada por ${official.approvedBy} el ${day(official.approvedAt)}`,`Imagen ${official.imageSha256.slice(0,16)} · no es firma digital (Ley 25.506)`]}};
}
// Paso futuro (Ley 25.506): firmar el PDF ya generado con un certificado de un certificador licenciado (PAdES), con
// sello de tiempo, desde un dispositivo seguro de la persona firmante o un HSM municipal. Interfaz prevista:
//   ownReceiptDigitalSigner.sign({pdfBytes, signerCertificateChain, signingTime}) → {pdfBytes, signatureInfo}
// No está implementado: llamar a esta función corta la descarga en vez de simular una firma digital.
export const ownReceiptDigitalSigner=Object.freeze({kind:'digital_certificate',available:false,law:'Ley 25.506',
 async sign(){throw Object.assign(Error('La firma digital con certificado (Ley 25.506) todavía no está disponible en MuniControl.'),{code:'OWN_RECEIPT_DIGITAL_SIGNATURE_UNAVAILABLE'});}});
export const ownSignatureAttempt=(key,body,accessKey)=>{need(salaryKey(key)&&typeof accessKey==='string'&&accessKey,'No se pudo conservar el intento.');return freeze({key,body:ownSignatureCommand(body),accessKey});};

// Presentación con la que se descarga un recibo: «Recibo oficial» con la firma vigente aprobada, o la copia de siempre.
// Sólo una emisión APROBADA puede salir como oficial. Sale como copia sin aviso únicamente cuando el servidor dice que la
// firma no está instalada (migración 309: OWN_RECEIPT_SIGNATURE_NOT_INSTALLED) o que no hay firma vigente (200 sin firma
// activa). Una falla pasajera (OWN_RECEIPT_SIGNATURE_UNAVAILABLE, red, 5xx) se reintenta una vez; si sigue, NO se descarga.
import {OWN_RECEIPT_SIGNATURE_ENDPOINT,ownSignatureOfficial,ownReceiptOfficialPresentation} from './own-receipt-signature-model.js';
export const OWN_RECEIPT_SIGNATURE_UNVERIFIED_MESSAGE='No se pudo verificar la firma del recibo. Probá de nuevo en un momento.';
export const OWN_RECEIPT_SIGNATURE_RETRY_MS=800;
const unverified=()=>Object.assign(Error(OWN_RECEIPT_SIGNATURE_UNVERIFIED_MESSAGE),{code:'OWN_RECEIPT_SIGNATURE_UNVERIFIED'});
const aborted=signal=>signal?.aborted?(signal.reason instanceof Error?signal.reason:Object.assign(Error('La consulta se interrumpió.'),{name:'AbortError'})):null;
const pause=(ms,signal)=>new Promise((resolve,reject)=>{const a=aborted(signal);if(a)return reject(a);const t=setTimeout(()=>{signal?.removeEventListener?.('abort',stop);resolve();},ms),stop=()=>{clearTimeout(t);reject(aborted(signal));};signal?.addEventListener?.('abort',stop,{once:true});});
// Una lectura: {kind:'copy'} (no instalada o sin acceso a la firma), {kind:'official',data}, {kind:'transient'} o error definitivo.
async function readOfficial(url,signal){
 let r;try{r=await fetch(url,{cache:'no-store',credentials:'same-origin',signal});}catch(e){if(e?.name==='AbortError'||signal?.aborted)throw e;return {kind:'transient'};}
 const value=await r.json().catch(()=>null);
 // Sin la 309 instalada (o sin el punto de acceso), o una cuenta que no puede leer la firma: copia
 // (nunca un recibo oficial sin firma verificada).
 if(r.status===404||r.status===403||value?.code==='OWN_RECEIPT_SIGNATURE_NOT_INSTALLED')return {kind:'copy'};
 if(r.ok&&value?.ok===true)return {kind:'official',data:value.data};
 if(r.status>=500||value?.code==='OWN_RECEIPT_SIGNATURE_UNAVAILABLE')return {kind:'transient'};
 throw Error(value?.error??'No se pudo verificar la firma del recibo oficial. No se descargó el recibo.');
}
export async function ownReceiptPresentationFor({state,mode='read',signal,retryMs=OWN_RECEIPT_SIGNATURE_RETRY_MS}={}){
 if(state!=='approved')return undefined;
 const url=OWN_RECEIPT_SIGNATURE_ENDPOINT+'?resource=official'+(mode==='self'?'&mode=self':'');
 let read=await readOfficial(url,signal);
 if(read.kind==='transient'){await pause(retryMs,signal);read=await readOfficial(url,signal);}
 if(read.kind==='transient')throw unverified();
 if(read.kind==='copy')return undefined;
 // 200 sin firma activa: ownSignatureOfficial devuelve null y el recibo sale como copia.
 return ownReceiptOfficialPresentation(await ownSignatureOfficial(read.data),{state});
}

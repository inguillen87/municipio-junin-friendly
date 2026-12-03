// Presentación con la que se descarga un recibo: «Recibo oficial» con la firma vigente aprobada, o la copia de siempre.
// Sólo una emisión APROBADA puede salir como oficial. Si la firma no está instalada (migración 309) o no hay firma
// vigente, el recibo sale como copia para revisión; cualquier otra falla corta la descarga (no se cambia en silencio).
import {OWN_RECEIPT_SIGNATURE_ENDPOINT,ownSignatureOfficial,ownReceiptOfficialPresentation} from './own-receipt-signature-model.js';
export async function ownReceiptPresentationFor({state,mode='read',signal}={}){
 if(state!=='approved')return undefined;
 const r=await fetch(OWN_RECEIPT_SIGNATURE_ENDPOINT+'?resource=official'+(mode==='self'?'&mode=self':''),{cache:'no-store',credentials:'same-origin',signal});
 const value=await r.json().catch(()=>null);
 // Sin la 309 instalada, o una cuenta que no puede leer la firma: copia (nunca un recibo oficial sin firma verificada).
 if(r.status===404||r.status===403||r.status===503&&value?.code==='OWN_RECEIPT_SIGNATURE_UNAVAILABLE')return undefined;
 if(!r.ok||value?.ok!==true)throw Error(value?.error??'No se pudo verificar la firma del recibo oficial. No se descargó el recibo.');
 return ownReceiptOfficialPresentation(await ownSignatureOfficial(value.data),{state});
}

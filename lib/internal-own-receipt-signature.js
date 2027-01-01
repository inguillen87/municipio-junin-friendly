// Firma del recibo oficial (migración 309): lectura de la oficina, propuesta con imagen, decisión independiente,
// revocación y lectura de la firma vigente con imagen para imprimir recibos (oficina o «mis recibos»).
import {employeeContext} from './internal-native-employees.js';
import {salaryKey,salaryUuid} from '../assets/native-salary-catalog-model.js';
import {ownSignatureBootstrap,ownSignatureDetail,ownSignatureOfficial,ownSignatureReceipt,ownSignatureCommand} from '../assets/own-receipt-signature-model.js';
export class SignatureError extends Error{constructor(code,status,message){super(message);Object.assign(this,{code:code.startsWith('OWN_RECEIPT_SIGNATURE_')?code:'OWN_RECEIPT_SIGNATURE_'+code,status});}}
export const signatureFail=(code,status,message)=>{throw new SignatureError(code,status,message);};
const errors={INPUT_INVALID:[422,'Revisá aclaración, cargo, imagen y fundamento.'],FORBIDDEN:[403,'Tu cuenta no permite esta operación de firma.'],IDENTITY_REQUIRED:[403,'La operación requiere una identidad municipal vinculada.'],NOT_FOUND:[404,'No se encontró la propuesta o el intento dentro de tu acceso.'],STATE_CHANGED:[409,'Cambió la firma vigente o la propuesta. Consultá nuevamente antes de decidir.'],DECIDED:[409,'La propuesta ya tiene una decisión.'],INDEPENDENT_REQUIRED:[403,'La aprobación requiere otra persona: no podés aprobar una firma que propusiste.'],IDEMPOTENCY_REUSE:[409,'La referencia pertenece a otro contenido. Consultá el mismo intento.'],LIMIT:[422,'Se alcanzó la cantidad máxima de propuestas de firma.'],BUSY:[409,'Otra operación de firma está en curso. Reintentá el mismo envío.']};
// Falta una función de la 309: SQLSTATE 42883 (undefined_function) o su mensaje, siempre nombrando una función de firma.
export function signatureNotInstalled(e){
 const m=String(e?.message??''),fn=/\bown_receipt_signature_\w+(\([^)]*\))? does not exist/.test(m);
 return fn||String(e?.code??'')==='42883'&&/own_receipt_signature_/.test(m);
}
export function signatureError(e){
 if(e instanceof SignatureError)return e;
 const m=String(e?.message??'');if(/SESSION_INVALID/.test(m+' '+String(e?.code??'')))return new SignatureError('SESSION_INVALID',401,'La sesión venció. Volvé a ingresar.');
 if(/OWN_RECEIPT_FORBIDDEN|OWN_CLOSE_FORBIDDEN|OWN_RUN_FORBIDDEN|ACTION_TENANT_AUTHORITY_REQUIRED|TENANT_IAM_SOD_CONFLICT/.test(m))return new SignatureError('FORBIDDEN',403,errors.FORBIDDEN[1]);
 // «No instalada» (migración 309 ausente) es distinto de una falla pasajera: el cliente sólo cae a copia con NOT_INSTALLED.
 if(signatureNotInstalled(e))return new SignatureError('NOT_INSTALLED',503,'La firma del recibo oficial todavía no está instalada en este municipio (migración 309).');
 for(const [code,[status,message]]of Object.entries(errors))if(new RegExp('\\bOWN_RECEIPT_SIGNATURE_'+code+'\\b').test(m))return new SignatureError(code,status,message);
 return new SignatureError('UNAVAILABLE',503,'No se confirmó la operación. Consultá el mismo intento antes de iniciar otro.');
}
export async function signatureOperation(sql,principal,session,operation,input={}){
 try{
  const ctx=JSON.stringify(employeeContext(principal,session)),one=async(q,v)=>{const rows=await sql.query(q,v);return(Array.isArray(rows)?rows:rows?.rows)?.[0]?.result;};let result,body;
  if(operation==='bootstrap')return ownSignatureBootstrap(await one('SELECT public.own_receipt_signature_bootstrap_v1($1::jsonb) AS result',[ctx]));
  if(operation==='detail'){if(!salaryUuid(input.id))signatureFail('INPUT_INVALID',400,'Elegí una propuesta válida.');result=await ownSignatureDetail(await one('SELECT public.own_receipt_signature_detail_v1($1::jsonb,$2::uuid) AS result',[ctx,input.id]));if(result.proposal.id!==input.id)signatureFail('CONTRACT_INVALID',503,'La consulta devolvió otra propuesta.');return result;}
  if(operation==='official'){if(!['read','self'].includes(input.mode))signatureFail('INPUT_INVALID',400,'Consulta inválida.');result=await one('SELECT public.own_receipt_signature_official_v1($1::jsonb,$2::text) AS result',[ctx,input.mode]);await ownSignatureOfficial(result);return result;}
  if(!salaryKey(input.key))signatureFail('INPUT_INVALID',428,'La operación requiere una referencia de intento.');
  if(operation==='attempt')result=await one('SELECT public.own_receipt_signature_attempt_v1($1::jsonb,$2::uuid) AS result',[ctx,input.key]);
  else if(operation==='command'){body=ownSignatureCommand(input.body);result=await one('SELECT public.own_receipt_signature_command_v1($1::jsonb,$2::jsonb,$3::uuid) AS result',[ctx,JSON.stringify(body),input.key]);}
  else signatureFail('INPUT_INVALID',400,'Operación no admitida.');
  await ownSignatureReceipt(result,body?{key:input.key,body}:null);if(result.requestKey!==input.key)signatureFail('CONTRACT_INVALID',503,'La consulta cambió la referencia del intento.');return result;
 }catch(e){if(e?.code==='OWN_RECEIPT_SIGNATURE_INPUT_INVALID'&&!(e instanceof SignatureError))throw new SignatureError('INPUT_INVALID',422,e.message);throw signatureError(e);}
}

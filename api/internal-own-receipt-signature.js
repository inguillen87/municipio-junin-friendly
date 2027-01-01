import {requireCompatibleInternalAccess} from '../lib/internal-access-gateway.js';
import {actionMutationSession,getActionCenterSql} from './internal-actions.js';
import {principalHasCapabilities} from '../lib/internal-resource-access.js';
import {schoolCertificateHttp} from './internal-family-certificates.js';
import {schoolCertificateSafeError} from '../lib/internal-family-certificates.js';
import {readRawPrivateJson} from '../lib/private-json-body.js';
import {employeeContext} from '../lib/internal-native-employees.js';
import {salaryExact} from '../assets/native-salary-catalog-model.js';
import {OWN_RECEIPT_SELF} from '../assets/own-payroll-receipt-model.js';
import {ownSignatureCommand,OWN_RECEIPT_SIGNATURE_READ,OWN_RECEIPT_SIGNATURE_ANY,OWN_RECEIPT_SIGNATURE_CAPS,OWN_RECEIPT_SIGNATURE_MAX_BYTES} from '../assets/own-receipt-signature-model.js';
import {signatureFail,signatureError,signatureOperation} from '../lib/internal-own-receipt-signature.js';
export const config={api:{bodyParser:false}};
// GET ?resource=bootstrap | detail&id | attempt&key | official (oficina) | official&mode=self (mis recibos). POST {operation:'command',payload}.
// official responde de tres maneras distintas: 200 (con o sin firma vigente: current.state), 503 OWN_RECEIPT_SIGNATURE_NOT_INSTALLED
// (falta la migración 309: el recibo sale como copia) y 503 OWN_RECEIPT_SIGNATURE_UNAVAILABLE (falla pasajera: el cliente
// reintenta y, si sigue, no descarga).
export function createOwnReceiptSignatureHandler(deps={}){
 const env=deps.env??process.env,authorize=deps.requireAccess??requireCompatibleInternalAccess,getSql=deps.getSql??getActionCenterSql,sessionFor=deps.sessionFor??actionMutationSession;
 return async(req,res)=>{schoolCertificateHttp.headers(res);try{
  const method=req.method||'GET',q=req.query??{};let operation,input;
  if(!['GET','POST'].includes(method)){res.setHeader('Allow','GET, POST');signatureFail('METHOD_INVALID',405,'Método no admitido.');}
  if(!q||typeof q!=='object'||Array.isArray(q)||Object.values(q).some(v=>typeof v!=='string'))signatureFail('QUERY_INVALID',400,'Consulta inválida.');
  if(req.url){const entries=[...new URL(req.url,'http://local.invalid').searchParams];if(entries.length!==Object.keys(q).length||entries.some(([k,v])=>q[k]!==v)||new Set(entries.map(([k])=>k)).size!==entries.length)signatureFail('QUERY_INVALID',400,'Consulta ambigua.');}
  const keys=Object.keys(q).sort().join('|');
  if(method==='POST'){if(keys)signatureFail('QUERY_INVALID',400,'La operación no admite parámetros.');schoolCertificateHttp.assertOrigin(req,env);if(schoolCertificateHttp.header(req,'content-type').split(';')[0].trim().toLowerCase()!=='application/json')signatureFail('CONTENT_TYPE',415,'Se requiere un formulario JSON.');schoolCertificateHttp.checkLength(req,OWN_RECEIPT_SIGNATURE_MAX_BYTES+4096);}
  else if(q.resource==='bootstrap'&&keys==='resource')operation='bootstrap';
  else if(q.resource==='detail'&&keys==='id|resource'){operation='detail';input={id:q.id};}
  else if(q.resource==='attempt'&&keys==='key|resource'){operation='attempt';input={key:q.key};}
  else if(q.resource==='official'&&keys==='resource'){operation='official';input={mode:'read'};}
  else if(q.resource==='official'&&keys==='mode|resource'&&q.mode==='self'){operation='official';input={mode:'self'};}
  else signatureFail('QUERY_INVALID',400,'Consulta inválida.');
  const required=operation==='official'&&input.mode==='self'?OWN_RECEIPT_SELF:OWN_RECEIPT_SIGNATURE_READ;
  const access=await authorize(req,res,{env,requiredCapabilities:required,capabilityMode:'all',requireDataPlaneReady:true,requireCertifiedDataBinding:true,allowLegacy:false});if(!access)return;
  if(access.mode!=='managed'||access.principal?.tenant?.source!=='membership'||!principalHasCapabilities(access.principal,required))signatureFail('FORBIDDEN',403,'La membresía no permite consultar la firma.');
  if(['bootstrap','detail','attempt'].includes(operation)&&!OWN_RECEIPT_SIGNATURE_ANY.some(c=>principalHasCapabilities(access.principal,[c])))signatureFail('FORBIDDEN',403,'La configuración de la firma es para quien prepara o aprueba recibos.');
  const session=sessionFor(access,env);employeeContext(access.principal,session);
  if(method==='POST'){
   const raw=await readRawPrivateJson(req,{maxBytes:OWN_RECEIPT_SIGNATURE_MAX_BYTES+4096,maxDepth:5,timeoutMs:10000,declaredLength:schoolCertificateHttp.header(req,'content-length'),fail:kind=>{if(kind==='large')signatureFail('LIMIT',413,'El envío supera su tamaño permitido.');if(kind==='unavailable')signatureFail('UNAVAILABLE',503,'No se pudo leer el envío. Conservá el mismo intento.');signatureFail('INPUT_INVALID',400,'El formulario contiene datos ambiguos o inválidos.');}});
   if(!salaryExact(raw,['operation','payload'])||raw.operation!=='command')signatureFail('INPUT_INVALID',400,'Operación o formulario no admitidos.');
   let body;try{body=ownSignatureCommand(raw.payload);}catch(e){signatureFail('INPUT_INVALID',422,e.message);}
   if(!principalHasCapabilities(access.principal,OWN_RECEIPT_SIGNATURE_CAPS[body.command]))signatureFail('FORBIDDEN',403,'La membresía no permite esta operación de firma.');operation='command';input={body,key:schoolCertificateHttp.header(req,'idempotency-key')};
  }
  const data=await signatureOperation(await getSql(env),access.principal,session,operation,input);if(data.replayed)res.setHeader('Idempotency-Replayed','true');return res.status(method==='POST'&&!data.replayed?201:200).json({ok:true,data});
 }catch(e){const safe=String(e?.code??'').startsWith('SCHOOL_CERTIFICATE_')?schoolCertificateSafeError(e):signatureError(e);return res.status(safe.status).json({ok:false,code:safe.code,error:safe.message});}};
}
export default createOwnReceiptSignatureHandler();

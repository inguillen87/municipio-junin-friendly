// «Archivo histórico de GRH» (migración 314): estado, inicio de importación, partes, decisión independiente, búsqueda
// y recibo histórico. Toda lectura deja registro de auditoría en la base (grh_archive_read_audit).
import {employeeContext} from './internal-native-employees.js';
export class GrhArchiveError extends Error{constructor(code,status,message){super(message);Object.assign(this,{code:code.startsWith('GRH_ARCHIVE_')?code:'GRH_ARCHIVE_'+code,status});}}
export const grhArchiveFail=(code,status,message)=>{throw new GrhArchiveError(code,status,message);};
const errors={INPUT_INVALID:[422,'Revisá los datos: el envío no tiene la forma esperada.'],FORBIDDEN:[403,'Tu cuenta no permite esta operación del archivo histórico.'],IDENTITY_REQUIRED:[403,'La operación requiere una identidad municipal vinculada.'],
 NOT_FOUND:[404,'No se encontró ese recibo o esa importación dentro de tu acceso.'],NOT_APPROVED:[409,'El archivo histórico todavía no está aprobado. Lo puede consultar quien lo importó o quien lo aprueba.'],
 ALREADY_APPROVED:[409,'Ya hay un archivo histórico de GRH aprobado: la importación es única.'],IN_PROGRESS:[409,'Hay otra importación sin decidir. Terminala o pedí que la rechacen antes de empezar otra.'],
 PART_MISMATCH:[409,'La parte no coincide con la huella del manifiesto. Volvé a elegir el mismo respaldo.'],DUPLICATE_ROW:[409,'El respaldo repite un recibo, legajo o historia ya cargado en esta importación.'],
 DECIDED:[409,'La importación ya tiene una decisión.'],INDEPENDENT_REQUIRED:[403,'La aprobación requiere otra persona: no podés aprobar lo que importaste.'],STATE_CHANGED:[409,'La importación cambió. Consultá de nuevo antes de decidir.'],
 VERIFY_FAILED:[409,'El recuento del servidor no coincide con el manifiesto o faltan partes: no se puede aprobar.'],LIMIT:[422,'Se alcanzó la cantidad máxima de importaciones del archivo histórico.'],BUSY:[409,'Otra operación del archivo histórico está en curso. Reintentá en unos segundos.'],IMMUTABLE:[409,'El archivo histórico no se modifica.']};
export function grhArchiveError(e){
 if(e instanceof GrhArchiveError)return e;
 const m=String(e?.message??''),c=String(e?.code??'');
 if(/SESSION_INVALID/.test(m+' '+c))return new GrhArchiveError('SESSION_INVALID',401,'La sesión venció. Volvé a ingresar.');
 if(/OWN_RECEIPT_FORBIDDEN|OWN_CLOSE_FORBIDDEN|OWN_RUN_FORBIDDEN|OWN_RUN_EMPLOYMENT_REQUIRED|ACTION_TENANT_AUTHORITY_REQUIRED|TENANT_IAM_SOD_CONFLICT/.test(m))return new GrhArchiveError('FORBIDDEN',403,errors.FORBIDDEN[1]);
 if(c==='42883'||/grh_archive_\w+(\(.*\))? does not exist/.test(m))return new GrhArchiveError('UNAVAILABLE',503,'El archivo histórico de GRH todavía no está instalado en este municipio (migración 314).');
 for(const [code,[status,message]]of Object.entries(errors))if(new RegExp('\\bGRH_ARCHIVE_'+code+'\\b').test(m))return new GrhArchiveError(code,status,message);
 return new GrhArchiveError('UNAVAILABLE',503,'No se confirmó la operación. Consultá el estado antes de reintentar.');
}
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export async function grhArchiveOperation(sql,principal,session,operation,input={}){
 try{
  const ctx=JSON.stringify(employeeContext(principal,session)),one=async(q,v)=>{const rows=await sql.query(q,v);return(Array.isArray(rows)?rows:rows?.rows)?.[0]?.result;};
  const iid=input.importId??null;if(iid!==null&&!UUID.test(iid))grhArchiveFail('INPUT_INVALID',400,'Importación inválida.');
  if(operation==='status')return await one('SELECT public.grh_archive_status_v1($1::jsonb) AS result',[ctx]);
  if(operation==='search')return await one('SELECT public.grh_archive_search_v1($1::jsonb,$2::uuid,$3::integer,$4::text,$5::text,$6::integer) AS result',[ctx,iid,input.legajo,input.period,input.type,input.page]);
  if(operation==='receipt')return await one('SELECT public.grh_archive_receipt_v1($1::jsonb,$2::uuid,$3::integer,$4::text,$5::integer,$6::text,$7::date) AS result',[ctx,iid,input.legajo,input.year,input.month,input.type,input.paidOn]);
  if(operation==='start')return await one('SELECT public.grh_archive_start_v1($1::jsonb,$2::jsonb) AS result',[ctx,JSON.stringify(input.body)]);
  if(operation==='part')return await one('SELECT public.grh_archive_part_v1($1::jsonb,$2::uuid,$3::integer,$4::text) AS result',[ctx,iid,input.seq,input.data]);
  if(operation==='decide')return await one('SELECT public.grh_archive_decide_v1($1::jsonb,$2::uuid,$3::text,$4::text) AS result',[ctx,iid,input.command,input.sourceSha256]);
  grhArchiveFail('INPUT_INVALID',400,'Operación no admitida.');
 }catch(e){throw grhArchiveError(e);}
}

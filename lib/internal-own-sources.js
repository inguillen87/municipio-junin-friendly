// Fuentes propias con corte explícito (migración 315): lecturas agregadas de Estructura, Ausentismo, Licencias y
// estados del padrón sin GRH en vivo; los meses anteriores al corte salen del archivo histórico de GRH (314).
import {employeeContext} from './internal-native-employees.js';
export class OwnSourceError extends Error{constructor(code,status,message){super(message);Object.assign(this,{code:code.startsWith('OWN_SOURCE_')?code:'OWN_SOURCE_'+code,status});}}
const errors={INPUT_INVALID:[422,'Revisá la fecha de corte (primer día de un mes) y el motivo (10 a 500 caracteres).'],RANGE_INVALID:[422,'El rango es de 1 a 36 meses, de un mes de inicio a uno de fin.'],
 FORBIDDEN:[403,'Tu cuenta no permite esta consulta o declarar el corte.'],IDENTITY_REQUIRED:[403,'Declarar el corte requiere una identidad municipal vinculada.'],
 IDEMPOTENCY_REUSE:[409,'La referencia corresponde a otra declaración. Volvé a abrir el formulario.'],BUSY:[409,'Otra declaración del corte está en curso. Reintentá en unos segundos.'],
 LIMIT:[422,'Se alcanzó la cantidad máxima de declaraciones del corte.'],IMMUTABLE:[409,'Las declaraciones del corte no se modifican: declará una nueva.']};
export function ownSourceError(e){
 if(e instanceof OwnSourceError)return e;
 const m=String(e?.message??''),c=String(e?.code??'');
 if(c==='OWN_SOURCE_QUERY_INVALID')return new OwnSourceError('QUERY_INVALID',400,'Consulta inválida.');
 if(c==='OWN_SOURCE_INPUT_INVALID'&&e?.status===422)return new OwnSourceError('INPUT_INVALID',422,m);
 if(/SESSION_INVALID/.test(m+' '+c))return new OwnSourceError('SESSION_INVALID',401,'La sesión venció. Volvé a ingresar.');
 if(/NATIVE_EMPLOYEE_FORBIDDEN|NATIVE_EMPLOYMENT_CHANGE_FORBIDDEN|ACTION_TENANT_AUTHORITY_REQUIRED|TENANT_IAM_SOD_CONFLICT/.test(m))return new OwnSourceError('FORBIDDEN',403,errors.FORBIDDEN[1]);
 if(c==='42883'||/own_source_\w+(\(.*\))? does not exist/.test(m))return new OwnSourceError('UNAVAILABLE',503,'Las lecturas propias con corte todavía no están instaladas en este municipio (migración 315).');
 for(const [code,[status,message]] of Object.entries(errors))if(new RegExp('\\bOWN_SOURCE_'+code+'\\b').test(m))return new OwnSourceError(code,status,message);
 // Sólo el código (mayúsculas) y el sqlstate: nunca el texto completo, que podría traer datos.
 console.error('OWN_SOURCE_UNMAPPED '+JSON.stringify({code:c.slice(0,12),token:(m.match(/\b[A-Z][A-Z0-9_]{5,80}\b/)??[''])[0]}));
 return new OwnSourceError('UNAVAILABLE',503,'No se pudo leer la fuente propia. Reintentá; si sigue, avisá a soporte.');
}
const one=async(sql,q,v)=>{const rows=await sql.query(q,v);return(Array.isArray(rows)?rows:rows?.rows)?.[0]?.result??null;};
export async function ownSourceOperation(sql,principal,session,operation,input={}){
 try{
  const ctx=JSON.stringify(employeeContext(principal,session));
  if(operation==='structure')return await one(sql,'SELECT public.own_source_structure_v1($1::jsonb,$2::text,$3::text,$4::integer) AS result',[ctx,input.from,input.to,input.year]);
  if(operation==='absence')return await one(sql,'SELECT public.own_source_absence_v1($1::jsonb,$2::text,$3::text) AS result',[ctx,input.from,input.to]);
  if(operation==='leave')return await one(sql,'SELECT public.own_source_leave_v1($1::jsonb,$2::integer) AS result',[ctx,input.year]);
  if(operation==='roster')return await one(sql,'SELECT public.own_source_roster_status_v1($1::jsonb) AS result',[ctx]);
  if(operation==='cutover')return await one(sql,'SELECT public.own_source_cutover_status_v1($1::jsonb,$2::text) AS result',[ctx,input.screen]);
  if(operation==='declare')return await one(sql,'SELECT public.own_source_cutover_declare_v1($1::jsonb,$2::date,$3::text,$4::uuid) AS result',[ctx,input.cutoverOn,input.reason,input.requestKey]);
  throw new OwnSourceError('QUERY_INVALID',400,'Operación no admitida.');
 }catch(e){throw ownSourceError(e);}
}

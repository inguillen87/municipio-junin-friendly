// Archivo de exportación para Casa de Gobierno / Tribunal de Cuentas desde cierres propios.
// Generador puro: recibe participaciones cerradas con identidad y datos fiscales ya verificados y
// produce los registros de cada alcance (General, Jurisdicción 42, Jurisdicción 55) con el diseño
// elegido del registro de diseños. No es una presentación ante ARCA.
//
// Reglas de población decodificadas de los archivos de GRH de agosto de 2026 (sólo estadísticas):
//  · Un registro por CUIL en cada archivo; ningún CUIL repetido (790 / 742 / 112).
//  · 42 y 55: quienes tienen liquidación en esa jurisdicción, también con remuneración cero.
//  · General: unión de 42 y 55. Quien está en una sola lleva el mismo registro, byte a byte
//    (678 + 48); quien está en las dos (64) lleva un solo registro con los importes sumados.
//  · Orden: por apellido y nombre, sin distinguir acentos ni Ñ de N (789 de 789 pares en orden).
//  · Hijos de quien está en las dos jurisdicciones: cuando los dos valores difieren (31 casos, siempre
//    con uno en cero) General lleva el mayor en 30 y el cero en 1. Se usa el mayor y se avisa en la
//    planilla de control; ese caso suelto no tiene regla conocida. Cónyuge: siempre igual en las dos.
//  · Una persona con actividades distintas en cada jurisdicción (1 caso, con remuneración cero en
//    una): el registro General lleva los datos de la actividad que tiene remuneración.
import {decimal,quantize} from './own-payroll-exact.js';
import {validCuil} from './native-employee-contract.js';
import {salarySerialized} from './native-salary-catalog-model.js';
import {FISCAL_FACT_FIELDS,verifiedFiscalFactsCensus} from './own-fiscal-facts-model.js';
import {verifiedOwnArtSource,ownClosedTotalCode} from './own-art-report-model.js';
import {ownClosedJurisdiction} from './own-payroll-jurisdiction-model.js';
import {trustedOwnF931} from './own-f931-preparation-model.js';
import {f931ExportLayout,formatF931File,cp1252Byte,F931_GRH_MAX_CENTS,F931_GRH_LAYOUT_ID} from './own-f931-export-layout.js';

export const OWN_F931_EXPORT_VERSION='own-f931-export.v1';
// Rótulo del diseño observado en GRH; cada diseño del registro trae el suyo (layout.exportLabel).
export const OWN_F931_EXPORT_LABEL=f931ExportLayout(F931_GRH_LAYOUT_ID).exportLabel;
export const OWN_F931_EXPORT_SCOPES=Object.freeze({general:Object.freeze({label:'General',file:'GENERAL',jurisdictions:Object.freeze(['42','55'])}),jurisdiction_42:Object.freeze({label:'Jurisdicción 42',file:'JUR.42',jurisdictions:Object.freeze(['42'])}),jurisdiction_55:Object.freeze({label:'Jurisdicción 55',file:'JUR.55',jurisdictions:Object.freeze(['55'])})});
// Remuneración total = concepto 993 (total de haberes sujetos) de cada cierre, la misma lectura que usa ART.
// GRH hacía lo mismo: en agosto de 2026 coincide en los 854 legajos, sumando todos los tipos del mes.
export const OWN_F931_TOTAL_CONCEPT='993';
// Aguinaldo dentro de la remuneración: conceptos 3 (aguinaldo) y 203 (SAC retroactivo), como GRH
// (854 de 854 en agosto de 2026; los tres casos con importe eran del 203). En una liquidación propia
// de tipo Aguinaldo, toda su remuneración es SAC.
export const OWN_F931_SAC_RULE=Object.freeze({liquidationTypes:Object.freeze(['sac']),conceptCodes:Object.freeze(['3','203'])});
// Datos por persona que GRH no escribe como constante: salen de Datos fiscales del legajo y período.
export const OWN_F931_REQUIRED_FISCAL=Object.freeze({3:'Cónyuge (1 = sí, 0 = no)',4:'Cantidad de hijos'});
const FISCAL_PLACE='Personas → Datos fiscales (legajo y período)';
const trusted=new WeakSet(),need=(ok,message)=>{if(!ok)throw Error(message);};
const freeze=v=>{if(v&&typeof v==='object'&&!(v instanceof Uint8Array)){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const unaccent=text=>text.normalize('NFD').replace(/[̀-ͯ]/g,'');
const byText=(a,b)=>a<b?-1:a>b?1:0;

function cents(amount){
 let text;try{text=quantize(decimal(amount),{precision:2,mode:'exact'}).amount;}catch{return null;}
 return BigInt(text.replace('.',''));
}
// Dato fiscal literal → texto del campo. Sólo formas inequívocas; cualquier otra cosa queda como «no interpretable».
export function ownF931FiscalValue(number,raw){
 if(raw===null||raw===undefined)return null;
 const text=String(raw).trim();
 if(number===3){const v=unaccent(text).toUpperCase();return ['1','SI','S'].includes(v)?'1':['0','NO','N'].includes(v)?'0':undefined;}
 if(number===4)return /^\d{1,2}$/.test(text)?text.padStart(2,'0'):undefined;
 if(number===7)return /^\d{1,3}$/.test(text)?text.padStart(3,'0'):undefined;
 return undefined;
}
// Apellido y nombre como va en el archivo: mayúsculas, sin blancos en los extremos, cortado a 30.
export function ownF931Name(name){
 if(typeof name!=='string')return null;
 const text=[...name.normalize('NFC').trim().toLocaleUpperCase('es-AR')].slice(0,30).join('').replace(/ +$/,'');
 return text&&[...text].every(c=>cp1252Byte(c)!==null)&&!/[\x00-\x1f\x7f]/.test(text)?text:null;
}

// participations: una fila por contrato y liquidación cerrada →
//   {contractId,personId,employeeNumber,agreementCode,name,cuil,type,jurisdiction:'42'|'55'|null,remuneration,sac}
// fiscal: contractId → {current:boolean,fields:{'3':…,'4':…,'7':…,…}} (ausente = sin datos fiscales).
export function buildOwnF931Export({layoutId,period,types,participations,fiscal,confirmedDecisions=[],globalBlockers=[],imponible1Cap=null}){
 const layout=f931ExportLayout(layoutId);
 // Tope de la imponible 1: sólo en los diseños que lo admiten y sólo si quien descarga lo informa (importe exacto, mayor que cero).
 const asked=imponible1Cap!==null&&imponible1Cap!=='',cap=asked?cents(imponible1Cap):null;
 need(!asked||layout.capsImponible1&&cap!==null&&cap>0n&&cap<=F931_GRH_MAX_CENTS,layout.capsImponible1?'El tope de la imponible 1 debe ser un importe mayor que cero, con dos decimales como máximo.':'Este diseño no lleva tope: en el archivo de GRH la imponible 1 es igual a la remuneración total.');
 need(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(period)&&Array.isArray(types)&&types.length>0&&Array.isArray(participations)&&fiscal instanceof Map,'Faltan el período, los tipos o las fuentes verificadas de la exportación.');
 const blockers=[...globalBlockers.map(message=>({scopes:Object.keys(OWN_F931_EXPORT_SCOPES),employeeNumbers:[],field:null,message,where:null}))];
 const block=(scopes,person,field,message,where=null)=>blockers.push({scopes,employeeNumbers:person?[...person.employeeNumbers].sort():[],field,message,where});
 const all=Object.keys(OWN_F931_EXPORT_SCOPES);
 const pendingDecisions=layout.decisions.filter(n=>!confirmedDecisions.includes(n));
 if(pendingDecisions.length)block(all,null,null,'El diseño elegido agrega '+(pendingDecisions.length===1?'el campo ':'los campos ')+pendingDecisions.join(', ')+', que GRH nunca escribió. Confirmá que van en cero (consultalo con Casa de Gobierno) para poder descargar.');

 // Personas por CUIL. Una identidad incoherente bloquea todo: no se unifica ni se separa por cuenta propia.
 const people=new Map(),cuilByPerson=new Map();
 for(const row of participations){
  const key=typeof row.cuil==='string'&&validCuil(row.cuil)?row.cuil:'sin-cuil:'+row.personId;
  const person=people.get(key)??{key,cuil:key===row.cuil?row.cuil:null,personIds:new Set(),names:new Set(),employeeNumbers:new Set(),contracts:new Map()};people.set(key,person);
  person.personIds.add(row.personId);person.names.add(row.name);person.employeeNumbers.add(row.employeeNumber);
  const seen=cuilByPerson.get(row.personId)??new Set();seen.add(key);cuilByPerson.set(row.personId,seen);
  const contract=person.contracts.get(row.contractId)??{contractId:row.contractId,employeeNumber:row.employeeNumber,agreements:new Set(),jurisdictions:new Set(),byJurisdiction:new Map(),bad:false};person.contracts.set(row.contractId,contract);
  contract.jurisdictions.add(row.jurisdiction);contract.agreements.add(String(row.agreementCode));
  const total=cents(row.remuneration),sac=cents(row.sac);
  if(total===null||sac===null||total<0n||sac<0n||sac>total)contract.bad=true;
  else{const sums=contract.byJurisdiction.get(row.jurisdiction)??{total:0n,sac:0n};sums.total+=total;sums.sac+=sac;contract.byJurisdiction.set(row.jurisdiction,sums);}
 }
 const records={general:[],jurisdiction_42:[],jurisdiction_55:[]},discrepancies=new Map(),childrenMerged={general:0,jurisdiction_42:0,jurisdiction_55:0},capped={general:0,jurisdiction_42:0,jurisdiction_55:0};
 for(const person of people.values()){
  const before=blockers.length,jurisdictions=new Set([...person.contracts.values()].flatMap(c=>[...c.jurisdictions]));
  // Un dato faltante frena los archivos donde esa persona debería estar; sin jurisdicción conocida, todos.
  const mine=jurisdictions.has(null)?all:all.filter(k=>OWN_F931_EXPORT_SCOPES[k].jurisdictions.some(j=>jurisdictions.has(j)));
  if(!person.cuil)block(mine,person,1,'CUIL faltante o inválido en la identidad del legajo.','Personas → Padrón');
  if(person.personIds.size>1||[...person.personIds].some(id=>cuilByPerson.get(id).size>1))block(mine,person,1,'El mismo CUIL figura en más de una persona, o una persona con más de un CUIL. No se unifican automáticamente.','Personas → Padrón');
  const name=person.names.size===1?ownF931Name([...person.names][0]):null;
  if(person.names.size>1)block(mine,person,2,'Los contratos de la persona tienen nombres distintos.','Personas → Padrón');
  else if(name===null)block(mine,person,2,'El apellido y nombre está vacío o tiene caracteres que Windows-1252 no puede escribir.','Personas → Padrón');
  const contracts=[...person.contracts.values()];
  for(const c of contracts){
   if(c.jurisdictions.has(null))block(mine,person,null,'El cierre no conserva la jurisdicción (42 o 55) del legajo '+c.employeeNumber+'. No se toma del padrón actual.','Liquidaciones → Cierres');
   if(c.bad)block(mine,person,13,'El legajo '+c.employeeNumber+' no tiene un total de haberes sujetos (concepto 993) único en cada cierre, o lo tiene negativo, con fracciones de centavo o menor que su aguinaldo. No se redondea ni se ajusta.','Liquidaciones → Cierres');
   const facts=fiscal.get(c.contractId);c.values={};
   const agreement=c.agreements.size===1?[...c.agreements][0]:null,activity=agreement!==null&&Object.hasOwn(layout.activityByAgreement,agreement)?layout.activityByAgreement[agreement]:null;
   if(activity===null)block(mine,person,7,'Legajo '+c.employeeNumber+': '+(agreement===null?'sus cierres del período conservan convenios distintos':'el convenio '+agreement+' no tiene actividad definida en este diseño')+'. No se supone una actividad.','Liquidaciones → Cierres');
   else c.values[7]=activity;
   if(facts?.current&&activity!==null){const documented=ownF931FiscalValue(7,facts.fields[7]);if(documented!==null&&documented!==activity)block(mine,person,7,'Legajo '+c.employeeNumber+': Datos fiscales indica la actividad '+(documented??'«'+String(facts.fields[7])+'»')+' y por su convenio corresponde '+activity+'. Corregí el dato o el convenio antes de exportar.',FISCAL_PLACE);}
   if(!facts)block(mine,person,null,'El legajo '+c.employeeNumber+' no tiene datos fiscales revisados para '+period+': faltan '+Object.values(OWN_F931_REQUIRED_FISCAL).join(' y ')+'.',FISCAL_PLACE);
   else if(!facts.current)block(mine,person,null,'Los datos fiscales del legajo '+c.employeeNumber+' quedaron desactualizados: cambió la fuente o la identidad después de su revisión.',FISCAL_PLACE);
   else for(const [n,label] of Object.entries(OWN_F931_REQUIRED_FISCAL)){
    const value=ownF931FiscalValue(Number(n),facts.fields[n]);
    if(value===null)block(mine,person,Number(n),'Legajo '+c.employeeNumber+': falta '+label+' (campo '+n+'). Un dato sin informar no se completa con cero.',FISCAL_PLACE);
    else if(value===undefined)block(mine,person,Number(n),'Legajo '+c.employeeNumber+': el dato «'+label+'» (campo '+n+') no se puede escribir en el archivo tal como está cargado. Usá sólo números'+(n==='3'?' (1 = sí, 0 = no)':'')+'.',FISCAL_PLACE);
    else c.values[n]=value;
   }
   if(facts?.current)for(const f of layout.fields)if(f.source==='constant'&&FISCAL_FACT_FIELDS.includes(f.number)){ // un dato documentado distinto de la constante de GRH se avisa, no se pisa en silencio
    const raw=facts.fields[f.number];if(raw===null||raw===undefined)continue;
    const flag=f.kind==='flag'?ownF931FiscalValue(3,raw):null,text=flag==='1'?'T':flag==='0'?'F':String(raw).trim(),same=f.kind==='digits'&&/^\d+$/.test(text)&&text.length<=f.width?text.padStart(f.width,'0')===f.constant:text===f.constant;
    if(!same)discrepancies.set(f.number,(discrepancies.get(f.number)??0)+1);
   }
  }
  if(blockers.length>before)continue;
  for(const [scope,{jurisdictions}] of Object.entries(OWN_F931_EXPORT_SCOPES)){
   const members=contracts.map(c=>{let total=0n,sac=0n,inScope=false;for(const j of jurisdictions){const s=c.byJurisdiction.get(j);if(s){inScope=true;total+=s.total;sac+=s.sac;}}return inScope?{c,total,sac}:null;}).filter(Boolean);
   if(!members.length)continue;
   // Actividad: la de los contratos con remuneración; si todos están en cero, deben coincidir.
   const paid=members.filter(m=>m.total>0n),activities=new Set((paid.length?paid:members).map(m=>m.c.values[7]));
   if(activities.size!==1){block([scope],person,7,'La persona tiene actividades distintas ('+[...activities].sort().join(' y ')+') en contratos '+(paid.length?'con remuneración':'sin remuneración')+'. Ese caso no aparece en los archivos de GRH: hay que definir cómo se informa.',FISCAL_PLACE);continue;}
   const activity=[...activities][0],same=members.filter(m=>m.c.values[7]===activity);
   const spouses=new Set(same.map(m=>m.c.values[3])),children=[...new Set(same.map(m=>m.c.values[4]))].filter(v=>v!=='00');
   if(spouses.size!==1){block([scope],person,3,'Los contratos de la persona tienen distinto dato de cónyuge.',FISCAL_PLACE);continue;}
   if(children.length>1){block([scope],person,4,'Los contratos de la persona tienen distinta cantidad de hijos ('+children.sort().join(' y ')+').',FISCAL_PLACE);continue;}
   if(children.length===1&&same.some(m=>m.c.values[4]==='00'))childrenMerged[scope]++;
   const total=members.reduce((n,m)=>n+m.total,0n),sac=members.reduce((n,m)=>n+m.sac,0n);
   if(total>F931_GRH_MAX_CENTS){block([scope],person,13,'La remuneración total no entra en las 12 posiciones del campo.','Liquidaciones → Cierres');continue;}
   const profile=layout.profiles[activity].fields;
   const values=layout.fields.map(f=>{
    if(f.number===1)return {number:1,value:person.cuil};
    if(f.number===2)return {number:2,value:name};
    if(f.number===3)return {number:3,value:f.kind==='flag'?([...spouses][0]==='1'?'T':'F'):[...spouses][0]};
    if(f.number===4)return {number:4,value:children[0]??'00'};
    if(f.number===7)return {number:7,value:activity};
    const amount=layout.amountForm; // 'point' (GRH) o 'comma' (aplicativo): en el segundo el cero también lleva coma
    if(f.number===13)return {number:13,form:amount,cents:total.toString()};
    if(f.number===36)return {number:36,form:amount,cents:(total-sac).toString()};
    if(f.number===37)return {number:37,form:amount,cents:sac.toString()};
    if(f.source==='profile'){const rule=profile[f.number];if(f.number===14&&rule==='total'&&cap!==null&&total>cap){capped[scope]++;return {number:14,form:amount,cents:cap.toString()};}return rule==='total'?{number:f.number,form:amount,cents:total.toString()}:rule==='centavo'?{number:f.number,form:amount,cents:'1'}:{number:f.number,form:amount==='comma'?'comma':'zeros',cents:'0'};}
    if(f.kind==='money')return {number:f.number,form:f.constant,cents:'0'};
    return {number:f.number,value:f.constant};
   });
   records[scope].push({sortKey:unaccent(name.padEnd(30,' ')),cuil:person.cuil,employeeNumbers:[...new Set(members.map(m=>m.c.employeeNumber))].sort(),values});
  }
 }
 const scopes={};
 for(const [scope,meta] of Object.entries(OWN_F931_EXPORT_SCOPES)){
  const rows=records[scope].sort((a,b)=>byText(a.sortKey,b.sortKey)||byText(a.cuil,b.cuil)),own=blockers.filter(b=>b.scopes.includes(scope));
  // Un alcance sin participaciones cerradas no tiene archivo; con algún bloqueo, tampoco: nunca un archivo parcial.
  const expected=new Set(participations.filter(p=>meta.jurisdictions.includes(p.jurisdiction)).map(p=>p.cuil)).size;
  const ready=own.length===0&&rows.length>0;
  scopes[scope]={scope,label:meta.label,fileName:'F.931 '+meta.file+layout.fileSuffix+' '+period.slice(5)+'.'+period.slice(0,4)+'.TXT',expectedRecords:expected,recordCount:ready?rows.length:null,blockerCount:own.length,ready,
   records:ready?rows.map(r=>r.values):null,bytes:ready?formatF931File(rows.map(r=>r.values),layout.id):null,control:ready?controlOf(layout,rows.map(r=>r.values)):null};
 }
 blockers.sort((a,b)=>byText(String(a.employeeNumbers[0]??'').padStart(12,'0'),String(b.employeeNumbers[0]??'').padStart(12,'0'))||(a.field??0)-(b.field??0));
 const result=freeze({version:OWN_F931_EXPORT_VERSION,label:layout.exportLabel,layoutId:layout.id,layoutLabel:layout.label,layoutStatus:layout.status,recordWidth:layout.recordWidth,period,types:[...types],
  confirmedDecisions:layout.decisions.filter(n=>confirmedDecisions.includes(n)),people:people.size,scopes,blockers,
  blockedPeople:new Set(blockers.flatMap(b=>b.employeeNumbers)).size,
  imponible1Cap:cap===null?null:moneyText(cap),cappedRecords:capped,zeroRecords:Object.fromEntries(Object.keys(OWN_F931_EXPORT_SCOPES).map(k=>[k,records[k].filter(r=>r.values[12].cents==='0').length])),childrenMerged,constantDiscrepancies:[...discrepancies].sort((a,b)=>a[0]-b[0]).map(([number,count])=>({number,count})),sacRule:OWN_F931_SAC_RULE});
 trusted.add(result);return result;
}
export function trustedOwnF931Export(value){need(trusted.has(value),'Volvé a preparar los archivos antes de descargarlos.');return value;}

const moneyText=value=>{const digits=value.toString().padStart(3,'0');return digits.slice(0,-2)+','+digits.slice(-2);};
function controlOf(layout,records){
 return layout.fields.map((f,i)=>{
  if(f.kind==='money')return {number:f.number,total:records.reduce((n,r)=>n+BigInt(r[i].cents),0n).toString(),nonZero:records.filter(r=>r[i].cents!=='0').length,values:null};
  if(f.number<=2)return {number:f.number,total:null,nonZero:null,values:null};
  const counts=new Map();for(const r of records)counts.set(r[i].value,(counts.get(r[i].value)??0)+1);
  return {number:f.number,total:null,nonZero:null,values:[...counts].sort((a,b)=>byText(a[0],b[0]))};
 });
}
const ORIGINS=Object.freeze({identity:'Identidad del legajo',fiscal:'Datos fiscales del legajo',agreement:'Convenio conservado en el cierre',constant:'Constante: GRH escribía siempre este valor',close:'Cierres propios del período',profile:'Regla según la actividad, como GRH',decision:'Campo nuevo del manual: en cero por confirmación de quien descarga'});
const cell=value=>'"'+(/^[\s]*[=+\-@\t\r\n]/.test(String(value))?"'":'')+String(value??'').replaceAll('"','""')+'"';
// Planilla de control: cantidades y totales por campo y por alcance, para comparar con el archivo de GRH
// (o con el que acepte Casa de Gobierno) del mismo mes. Sin CUIL, nombres ni importes individuales.
export function ownF931ExportControlCsv(value,hashes={}){
 const v=trustedOwnF931Export(value),layout=f931ExportLayout(v.layoutId),keys=Object.keys(OWN_F931_EXPORT_SCOPES);
 const rows=[['PLANILLA DE CONTROL · '+v.label],
  ['Período',v.period],['Tipos de liquidación incluidos',v.types.join(' · ')],['Diseño',v.layoutLabel],['Identificador del diseño',v.layoutId],
  ['Estado del diseño',v.layoutStatus==='observed'?'Decodificado de archivos reales de GRH':'Sigue el manual oficial; todavía no se comparó con un archivo aceptado por Casa de Gobierno'],
  ['Registro',v.recordWidth+' posiciones + CRLF · Windows-1252 · sin BOM · importes con '+(layout.amountForm==='comma'?'coma':'punto')+' decimal'],
  ...(Object.values(v.zeroRecords).some(n=>n>0)?[['Registros con remuneración cero',Object.keys(OWN_F931_EXPORT_SCOPES).filter(k=>v.scopes[k].ready).map(k=>v.scopes[k].label+': '+v.zeroRecords[k]).join(' · ')+'. En agosto de 2026 esos registros se retocaron a mano en el aplicativo de ARCA antes de enviar (situación 13, sin convenio; uno se quitó). MuniControl no hace esos retoques.']]:[]),
  ...(v.confirmedDecisions.length?[['Campos nuevos en cero por confirmación de quien descarga',v.confirmedDecisions.join(', ')]]:[]),
  ['Remuneración total (campo 13)','Concepto '+OWN_F931_TOTAL_CONCEPT+' (total de haberes sujetos) de cada cierre, sumando todos los tipos elegidos.'],
  ['Aguinaldo (campo 37)','Conceptos '+v.sacRule.conceptCodes.join(' y ')+' más toda la remuneración de las liquidaciones de tipo Aguinaldo. Sueldo (campo 36) = remuneración total menos aguinaldo.'],
  ['Topes',v.imponible1Cap===null?'No se aplican topes: la imponible 1 es igual a la remuneración total, como en el archivo de GRH.'+(layout.capsImponible1?' En los archivos enviados en agosto de 2026 la imponible 1 de los sueldos más altos venía con tope: si corresponde, informalo al preparar los archivos.':''):'Imponible 1 con tope de '+v.imponible1Cap+' informado por quien descargó. Registros alcanzados: '+Object.keys(OWN_F931_EXPORT_SCOPES).filter(k=>v.scopes[k].ready).map(k=>v.scopes[k].label+': '+v.cappedRecords[k]).join(' · ')+'.'],
  [],
  ['Alcance','Archivo','Registros','Personas esperadas','Estado','SHA-256 del archivo'],
  ...keys.map(k=>{const s=v.scopes[k];return [s.label,s.fileName,s.recordCount??'',s.expectedRecords,s.ready?'Listo':s.expectedRecords===0&&!s.blockerCount?'Sin liquidaciones cerradas en este alcance':'Bloqueado: '+s.blockerCount+' datos por resolver',hashes[k]??''];}),
  [],
  ['Campo','Nombre','Desde','Hasta','Largo','Origen','Cómo se completa',...keys.flatMap(k=>[v.scopes[k].label+' · total',v.scopes[k].label+' · registros con importe',v.scopes[k].label+' · valores (cantidad)'])],
  ...layout.fields.map((f,i)=>[f.number,f.label,f.from,f.to,f.width,ORIGINS[f.source],f.note,...keys.flatMap(k=>{const c=v.scopes[k].control?.[i];return !c?['','','']:[c.total===null?'':moneyText(BigInt(c.total)),c.nonZero??'',c.values?c.values.map(([val,count])=>'«'+val+'» × '+count).join(' · '):''];})]),
  [],
  ['Avisos'],
  ...(v.constantDiscrepancies.length?v.constantDiscrepancies.map(d=>['Campo '+d.number,d.count+' contratos tienen en Datos fiscales un valor distinto de la constante que escribía GRH. El archivo lleva la constante.']):[['Sin avisos de constantes.']]),
  ...Object.keys(OWN_F931_EXPORT_SCOPES).filter(k=>v.childrenMerged[k]).map(k=>[v.scopes[k].label,v.childrenMerged[k]+' personas tienen hijos informados en un contrato y cero en otro: el archivo lleva la cantidad mayor (GRH hacía lo mismo en 30 de 31 casos de agosto de 2026).']),
  ['Datos por resolver',v.blockers.length+' (en '+v.blockedPeople+' legajos). El detalle por legajo está en la pantalla; esta planilla no lleva personas.']];
 return '﻿'+rows.map(r=>r.map(cell).join(';')).join('\r\n')+'\r\n';
}

// Fuentes verificadas → entrada del generador. Comprueba que la identidad (misma fuente que ART), los
// cierres y el censo fiscal sean exactamente los de la revisión que está en pantalla.
export async function ownF931ExportInput(preparation,artSource,fiscalCensus){
 const prep=trustedOwnF931(preparation),source=await verifiedOwnArtSource(artSource),content=source.content;
 need(content.params.period===prep.params.period&&salarySerialized([...content.params.types].sort())===salarySerialized([...prep.params.types].sort()),'La identidad consultada corresponde a otro período o a otros tipos de liquidación.');
 need(salarySerialized(content.groups.map(g=>g.snapshotSha256).sort())===salarySerialized([...prep.sourceHashes]),'Los cierres cambiaron respecto de la revisión en pantalla. Consultá de nuevo el período.');
 const census=await verifiedFiscalFactsCensus(fiscalCensus,prep.params.period);
 need(salarySerialized([census.scopeVersion,census.stateVersion])===prep.fiscalProof,'Los datos fiscales cambiaron respecto de la revisión en pantalla. Consultá de nuevo el período.');
 const people=new Map(content.people.map(p=>[p.contractId,p])),participations=[],fiscal=new Map();
 for(const g of content.groups){
  const type=g.snapshot.liquidationType,allSac=OWN_F931_SAC_RULE.liquidationTypes.includes(type);
  for(const e of g.snapshot.employees){
   const p=people.get(e.contractId),j=ownClosedJurisdiction(e,g.snapshot.version);
   // Un 993 monetario único por contrato y cierre; si falta, el importe queda inválido y bloquea el legajo.
   const own=g.snapshot.concepts.filter(r=>r.contractId===e.contractId),saved=ownClosedTotalCode(e,OWN_F931_TOTAL_CONCEPT),totalLines=own.filter(r=>r.conceptCode===saved&&r.unit==='money');
   const remuneration=totalLines.length===1?totalLines[0].amount:'-1';
   let sac=remuneration;
   if(!allSac){let sum=0n,exact=true;for(const r of own)if(r.nature==='remuneration'&&r.unit==='money'&&OWN_F931_SAC_RULE.conceptCodes.includes(r.conceptCode)){const c=cents(r.amount);if(c===null)exact=false;else sum+=c;}sac=exact?moneyText(sum).replace(',','.'):'-1';}
   participations.push({contractId:e.contractId,personId:p.personId,employeeNumber:e.employeeNumber,agreementCode:e.agreementCode,name:p.name,cuil:p.cuil,type,jurisdiction:j.code,remuneration,sac});
  }
 }
 for(const row of census.rows){const p=people.get(row.contractId);if(p)fiscal.set(row.contractId,{current:row.current&&row.configuration.identityToken===p.identityToken,fields:row.configuration.definition.fields});}
 const globalBlockers=prep.issues.filter(i=>['UNCLOSED_PARTICIPATIONS','NO_CLOSED_GROUPS'].includes(i.code)).map(i=>i.code==='UNCLOSED_PARTICIPATIONS'?'Hay '+i.count+' liquidaciones del período sin cerrar ('+i.type+'). El archivo sólo se genera con el período cerrado completo.':'No hay liquidaciones propias cerradas de uno de los tipos elegidos ('+i.type+'). Quitá ese tipo o cerralo antes de exportar.');
 return {period:prep.params.period,types:[...prep.params.types],participations,fiscal,globalBlockers};
}
export async function ownF931ExportSha256(bytes){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');}

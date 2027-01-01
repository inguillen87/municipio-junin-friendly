// «Planilla informativa de liquidación de haberes» para el Gobierno de Mendoza (TOTAL GENERAL CASA DE GOBIERNO).
//
// Tres hojas con el mismo formulario: total general, jurisdicción 42 (agentes municipales) y jurisdicción 55 (jardines
// maternales). Reglas relevadas de la planilla de la oficina (ver specs/casa-gobierno.md):
//   · entran TODAS las liquidaciones cerradas del mes (mensual, suplementarias, bono);
//   · docente = legajo al que se le retuvo el aporte adicional docente (concepto 613 o su retroactivo 679);
//   · haberes remunerativos = 993, separados en docentes y no docentes; no remunerativos = 994 (las asignaciones
//     familiares —995— no se informan en este formulario);
//   · aportes jubilatorios = 600 (+ retroactivo 633), separados igual; «2 % docentes» = 613 + 679;
//   · O.S.E.P. no remunerativo = no remunerativo × 6 % (aporte) y × 7 % (contribución); O.S.E.P. = total retenido o
//     aportado a OSEP menos esa parte;
//   · seguro mutual = 606 + 607 + 612 y sus retroactivos; contribución jubilatoria = 703; contribución OSEP = 701.
//
// A quién va: los totales de esta planilla son los que se tipean como «Anexo» en SIPRESS (web de la Contaduría General de
// la Provincia) al subir cada «Expo» del F.931; la planilla firmada va en la documentación del mes.
//
// Cantidad de agentes (carpeta de agosto de 2026: 742 + 111 = 853): es la cantidad de REGISTROS del «Expo» de cada
// nómina, y el total general es la suma simple de las dos (quien está en las dos se cuenta dos veces). Un registro por
// persona (CUIL) y jurisdicción, con la misma regla de registros sin remuneración del «Expo»: quien no cobró nada en el
// mes se cuenta; quien tiene cero en una jurisdicción pero cobra por la otra no se cuenta en la que tiene cero.
//
// Hoja «CONTROL SIPRESS»: lo declarado en esta planilla contra lo que SIPRESS va a determinar del «Expo»
// (own-f931-sipress.js), con la misma clasificación del archivo (docente = actividad 076 por convenio) y el tope de la
// imponible 1 que se informe. Así la diferencia del acuse se ve antes de subir.
// Puro: sin red ni DOM.
import {ownManualReady,ownManualTotal,ownManualConcept} from './own-manual-source-model.js';
import {manualXlsx,text,number,money,formula} from './own-manual-xlsx.js';
import {F931_GRH_ACTIVITY_BY_AGREEMENT} from './own-f931-export-layout.js';
import {sipressDetermination,sipressComparison,sipressFormulaLines} from './own-f931-sipress.js';

const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_MANUAL_GOBIERNO_INVALID'});};
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export const GOBIERNO_CODES=Object.freeze({teacher:Object.freeze(['613','679']),pension:Object.freeze(['600','633']),osep:Object.freeze(['601','602','603','604','605','608','634','635','682','683','684','685']),
 mutual:Object.freeze(['606','607','612','666','667','668']),pensionEmployer:Object.freeze(['703']),osepEmployer:Object.freeze(['701'])});
export const GOBIERNO_SCOPES=Object.freeze({general:'JURISDICCION 42- 55','42':'JURISDICCION 42','55':'JURISDICCION 55'});
// Porcentaje con hasta 2 decimales → centésimas de punto.
function hundredths(value,label){const match=/^(\d{1,2})(?:[.,](\d{1,2}))?$/.exec(String(value??'').trim());need(match,'El porcentaje de '+label+' no es válido.');return BigInt(Number(match[1])*100+Number((match[2]??'').padEnd(2,'0')));}
const share=(cents,h)=>(cents*h+5000n)/10000n;
const byLegajo=(a,b)=>a.length-b.length||(a<b?-1:a>b?1:0);
function capCents(value){
 if(value===null||value===undefined||String(value).trim()==='')return null;
 const match=/^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(String(value).trim())??/^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value).trim());
 need(match,'El tope de la imponible 1 no es un importe válido (por ejemplo 1234567,89).');
 const cents=BigInt(match[1].replaceAll('.',''))*100n+BigInt((match[2]??'').padEnd(2,'0')||'0');need(cents>0n,'El tope de la imponible 1 debe ser mayor que cero.');return cents;
}

/**
 * `imponible1Cap`: tope oficial de la imponible 1 del mes (el mismo que se carga en Preparación F.931); opcional.
 * `zeroRule`: contar agentes como los registros del «Expo» con la regla de registros sin remuneración (por defecto, sí).
 */
export function gobiernoMonth(source,{osepEmployeeRate='6',osepEmployerRate='7',imponible1Cap=null,zeroRule=true}={}){
 ownManualReady(source);
 const cap=capCents(imponible1Cap);
 const employee=hundredths(osepEmployeeRate,'aporte OSEP'),employer=hundredths(osepEmployerRate,'contribución OSEP');
 const blank=()=>({agents:0,legajos:0,teachers:0,remNonTeacher:0n,remTeacher:0n,nonRem:0n,pensionNonTeacher:0n,pensionTeacher:0n,teacherExtra:0n,osepTotal:0n,mutual:0n,pensionEmployer:0n,osepEmployerTotal:0n});
 const scopes={'42':blank(),'55':blank()};let missing=0;
 for(const person of source.people){
  const s=scopes[person.jurisdiction];if(!s){missing++;continue;}
  const teacher=ownManualConcept(person,GOBIERNO_CODES.teacher)!==0n,rem=ownManualTotal(person,'993'),pension=ownManualConcept(person,GOBIERNO_CODES.pension);
  s.legajos++;if(teacher)s.teachers++;
  if(teacher){s.remTeacher+=rem;s.pensionTeacher+=pension;}else{s.remNonTeacher+=rem;s.pensionNonTeacher+=pension;}
  s.nonRem+=ownManualTotal(person,'994');s.teacherExtra+=ownManualConcept(person,GOBIERNO_CODES.teacher);s.osepTotal+=ownManualConcept(person,GOBIERNO_CODES.osep);
  s.mutual+=ownManualConcept(person,GOBIERNO_CODES.mutual);s.pensionEmployer+=ownManualConcept(person,GOBIERNO_CODES.pensionEmployer);s.osepEmployerTotal+=ownManualConcept(person,GOBIERNO_CODES.osepEmployer);
 }
 need(missing===0,'Hay '+missing+' legajos sin jurisdicción: la planilla no se puede separar en 42 y 55.');
 // Registros del «Expo»: uno por persona (CUIL) y jurisdicción. Sin CUIL en el padrón, cada legajo cuenta como una persona.
 const persons=new Map();
 for(const person of source.people){const key=person.cuil??'legajo:'+person.contractId,entry=persons.get(key)??{'42':[],'55':[]};entry[person.jurisdiction].push(person);persons.set(key,entry);}
 const counting={'42':{records:0,informedZero:[],omitted:[]},'55':{records:0,informedZero:[],omitted:[]}};
 const bases={'42':{imp1:0n,teacher:0n,total:0n,capped:[],unknown:0,mixed:0},'55':{imp1:0n,teacher:0n,total:0n,capped:[],unknown:0,mixed:0}};
 for(const entry of persons.values()){
  const rem=j=>entry[j].reduce((sum,p)=>sum+ownManualTotal(p,'993'),0n),month=rem('42')+rem('55');
  for(const j of ['42','55']){
   if(!entry[j].length)continue;
   const here=rem(j),legajos=entry[j].map(p=>p.legajo).sort(byLegajo);
   if(zeroRule&&here===0n&&month>0n){counting[j].omitted.push(...legajos);continue;}
   counting[j].records++;if(zeroRule&&here===0n)counting[j].informedZero.push(...legajos);
   // Bases de SIPRESS con la clasificación del archivo: actividad por convenio de los legajos con remuneración.
   const paid=entry[j].filter(p=>ownManualTotal(p,'993')>0n),activities=new Set((paid.length?paid:entry[j]).map(p=>Object.hasOwn(F931_GRH_ACTIVITY_BY_AGREEMENT,String(p.agreement))?F931_GRH_ACTIVITY_BY_AGREEMENT[String(p.agreement)]:null)),b=bases[j];
   b.total+=here;
   if(activities.has(null)){b.unknown++;continue;}
   if(activities.size>1){b.mixed++;continue;}
   if(activities.has('076'))b.teacher+=here;else if(cap!==null&&here>cap){b.imp1+=cap;b.capped.push(...legajos);}else b.imp1+=here;
  }
 }
 for(const j of ['42','55']){scopes[j].agents=counting[j].records;for(const key of ['informedZero','omitted'])counting[j][key].sort(byLegajo);bases[j].capped.sort(byLegajo);}
 const finish=s=>{const osepNonRem=share(s.nonRem,employee),osepEmployerNonRem=share(s.nonRem,employer);
  return {...s,osepNonRem,osep:s.osepTotal-osepNonRem,osepEmployerNonRem,osepEmployer:s.osepEmployerTotal-osepEmployerNonRem};};
 const a=finish(scopes['42']),b=finish(scopes['55']),general={};
 for(const key of Object.keys(a))general[key]=a[key]+b[key];
 const problems=[];
 // Control SIPRESS por nómina: declarado (esta planilla) contra determinado (lo que SIPRESS calcula del «Expo»).
 const sipress={};
 for(const [name,s]of [['42',a],['55',b]]){
  const base=bases[name],declared={remunerativo:s.remNonTeacher+s.remTeacher,aportes:s.pensionNonTeacher+s.pensionTeacher+s.teacherExtra,contribuciones:s.pensionEmployer,noRemunerativo:s.nonRem,osepAporte:s.osepNonRem,osepContribucion:s.osepEmployerNonRem};
  const comparable=base.unknown===0&&base.mixed===0,determined=comparable?sipressDetermination({nonTeacherImponible1Cents:base.imp1,teacherRemunerationCents:base.teacher,totalRemunerationCents:base.total,nonRemunerativeCents:s.nonRem}):null;
  sipress[name]={declared,determined,comparison:comparable?sipressComparison(declared,determined):null,nonTeacherImponible1:base.imp1,teacherRemuneration:base.teacher,cappedLegajos:base.capped,
   note:comparable?null:'No se pudo calcular: '+(base.unknown?base.unknown+' personas tienen un convenio sin actividad definida para el F.931':base.mixed+' personas tienen legajos docentes y no docentes con remuneración en la misma jurisdicción')+'.'};
 }
 for(const [name,s]of [['42',a],['55',b]]){if(s.osep<0n)problems.push('En la jurisdicción '+name+' el '+(Number(employee)/100)+' % del no remunerativo supera lo retenido para OSEP: revisá el porcentaje.');if(s.osepEmployer<0n)problems.push('En la jurisdicción '+name+' el '+(Number(employer)/100)+' % del no remunerativo supera la contribución a OSEP: revisá el porcentaje.');}
 return freeze({period:source.period,types:source.types,osepEmployeeHundredths:employee.toString(),osepEmployerHundredths:employer.toString(),scopes:{general,'42':a,'55':b},
  agentRule:{zeroRule,counting},imponible1CapCents:cap,sipress,problems,canExport:problems.length===0});
}

/** `signature`: líneas de texto del pie (nombre y cargo de quien firma), que carga la oficina. */
export function gobiernoWorkbook(month,{signature=[],liquidationLabel='MENSUAL'}={}){
 need(month?.canExport===true,'La planilla informativa no se genera: '+(month?.problems?.[0]??'calculá el mes primero.'));
 need(Array.isArray(signature)&&signature.length<=4&&signature.every(line=>typeof line==='string'&&line.length<=80),'El pie de firma no es válido.');
 const period=month.period;
 function sheet(scope,name){
  const s=month.scopes[scope];
  const line=(indent,textValue,cell,bold=false)=>{const r=[null,null,null,null,null,null,cell??null];r[indent]=text(textValue,bold);return r;};
  const rows=[
   [text('GOBIERNO DE MENDOZA                                      ANEXO',true)],[text('PLANILLA INFORMATIVA DE LIQUIDACIÓN DE HABERES',true)],[text('TIPO DE LIQUIDACIÓN: '+liquidationLabel,true)],[],
   [null,null,null,null,null,text('MES',true),text('AÑO',true)],[null,null,null,null,null,number(Number(period.slice(5))),number(period.slice(0,4))],
   [text('REPARTICIÓN:',true),null,text(GOBIERNO_SCOPES[scope],true)],[],
   line(0,'CANTIDAD DE AGENTES LIQUIDADOS:',{n:String(s.agents),bold:true},true),[],
   [text('HABERES',true)],[],
   line(1,'REMUNERATIVOS (EXCLUIDOS LOS DOCENTES)',money(s.remNonTeacher)),            // 13
   line(1,'REMUNERATIVOS DE DOCENTES',money(s.remTeacher)),                             // 14
   line(4,'Subtotal',formula('G13+G14',s.remNonTeacher+s.remTeacher)),                  // 15
   line(1,'NO REMUNERATIVOS',money(s.nonRem)),                                          // 16
   line(1,'PASANTES'),line(1,'BOMBEROS VOLUNTARIOS'),
   line(3,'TOTAL DE HABERES',formula('G15+G16',s.remNonTeacher+s.remTeacher+s.nonRem,true),true), // 19
   [],[text('APORTES PERSONALES',true)],[],
   line(1,'JUBILATORIOS (NO DOCENTES)',money(s.pensionNonTeacher)),                     // 23
   line(1,'JUBILATORIOS (DOCENTES)',money(s.pensionTeacher)),                           // 24
   line(1,'JUBILATORIOS (2% DOCENTES)',money(s.teacherExtra)),                          // 25
   line(1,'APORTE ADICIONAL (2% EPRE)'),
   line(4,'Subtotal',formula('G23+G24+G25',s.pensionNonTeacher+s.pensionTeacher+s.teacherExtra)), // 27
   line(1,'O.S.E.P.',money(s.osep)),                                                    // 28
   line(1,'O.S.E.P. NO REMUNERATIVO',money(s.osepNonRem)),                              // 29
   line(1,'SEGURO MUTUAL',money(s.mutual)),                                             // 30
   line(3,'TOTAL DE APORTES',formula('G27+G28+G29+G30',s.pensionNonTeacher+s.pensionTeacher+s.teacherExtra+s.osepTotal+s.mutual,true),true), // 31
   [],[text('CONTRIBUCIONES PATRONALES',true)],[],
   line(1,'JUBILATORIAS',money(s.pensionEmployer)),                                     // 35
   line(1,'O.S.E.P.',money(s.osepEmployer)),                                            // 36
   line(1,'O.S.E.P. NO REMUNERATIVO',money(s.osepEmployerNonRem)),                      // 37
   line(1,'A.R.T.'),
   line(3,'TOTAL DE CONTRIBUCIONES',formula('G35+G36+G37',s.pensionEmployer+s.osepEmployerTotal,true),true), // 39
   [],[text('CONTROLES OBLIGATORIOS',true)],
   line(1,'CANTIDAD DE EMPLEADOS',{f:'G9',n:String(s.agents)}),
   line(1,'REMUNERACIONES',formula('G19',s.remNonTeacher+s.remTeacher+s.nonRem)),
   line(1,'CONCEPTOS NO REMUNERATIVOS',formula('G16',s.nonRem)),
   line(1,'APORTES',formula('G31',s.pensionNonTeacher+s.pensionTeacher+s.teacherExtra+s.osepTotal+s.mutual)),
   line(1,'CONTRIBUCIONES',formula('G39',s.pensionEmployer+s.osepEmployerTotal)),
   line(1,'A.R.T.'),[],
   [text('Declaramos bajo juramento que los datos precedentemente consignados son correctos y completos y que han sido confeccionados sin')],
   [text('omitir ni falsear dato alguno que deba contener, siendo fiel expresión de la verdad.')],[],[],[],
   [text('……………………………………………………'),null,null,null,null,text('………………………………………………….')],
   [text('Firma y sello de máxima'),null,null,null,null,text('Firma y sello de máximo responsable')],
   [text('autoridad contable'),null,null,null,null,text('de la entidad')],
   ...signature.map(value=>[text(value)]),
  ];
  return {name,rows,widths:[14,16,14,12,12,10,22]};
 }
 const sheets=[sheet('general','TOTAL GENERAL'),sheet('42','JUR.42 AGENTES MUNICIPALES'),sheet('55','JUR.55 JARDINES MATERNALES'),controlSheet(month)];
 const g=month.scopes.general;
 return {name:'TOTAL GENERAL CASA DE GOBIERNO '+period.slice(5)+'.'+period.slice(0,4)+'.xlsx',bytes:manualXlsx(sheets),agents:g.agents,
  haberesCents:(g.remNonTeacher+g.remTeacher+g.nonRem).toString(),aportesCents:(g.pensionNonTeacher+g.pensionTeacher+g.teacherExtra+g.osepTotal+g.mutual).toString(),contribucionesCents:(g.pensionEmployer+g.osepEmployerTotal).toString()};
}

const STATE=Object.freeze({igual:'Igual',centavos:'Diferencia de centavos (redondeo)',revisar:'REVISAR antes de subir',sin_dato:'Sin dato'});
/** Hoja de control: no se presenta. Muestra, por nómina, la diferencia que SIPRESS va a informar en el acuse. */
function controlSheet(month){
 const legajos=list=>list.length?list.length+' (legajos '+list.join(', ')+')':'ninguno';
 const rows=[[text('CONTROL SIPRESS · lo declarado en esta planilla contra lo que SIPRESS va a determinar del «Expo»',true)],
  [text('Esta hoja no se presenta: es para revisar antes de subir los archivos a SIPRESS (Contaduría General de la Provincia).')],
  ...sipressFormulaLines().map(line=>[text(line)]),
  [text('Tope de la imponible 1 usado: '+(month.imponible1CapCents===null?'NO INFORMADO. La imponible 1 de los no docentes se tomó igual a su remuneración: si algún sueldo supera la base imponible máxima del mes, el aporte «determinado» de esta hoja queda más alto que el que SIPRESS va a calcular con el «Expo» topeado. Cargá el mismo tope que en Preparación F.931.':'$ '+(Number(month.imponible1CapCents)/100).toFixed(2).replace('.',',')+' (dato oficial del mes, el mismo que se carga en Preparación F.931).'))],[]];
 for(const [name,title]of [['42','AGENTES MUNICIPALES · JURISDICCIÓN 42'],['55','JARDINES MATERNALES · JURISDICCIÓN 55']]){
  const c=month.sipress[name],count=month.agentRule.counting[name];
  rows.push([text(title,true)],
   [text('Cantidad de agentes = registros del «Expo»'),number(count.records)],
   [text('Sin haber en todo el mes (van con situación 13)'),text(month.agentRule.zeroRule?legajos(count.informedZero):'regla desactivada')],
   [text('Con cero acá y haber en la otra nómina (no se cuentan acá)'),text(month.agentRule.zeroRule?legajos(count.omitted):'regla desactivada')],
   [text('Legajos alcanzados por el tope de la imponible 1'),text(legajos(c.cappedLegajos))]);
  if(!c.comparison){rows.push([text(c.note)],[]);continue;}
  rows.push(['Renglón del acuse','Qué se declara (de esta planilla)','Declarado','Determinado por SIPRESS','Diferencia','Estado'].map(value=>({s:value,header:true})));
  for(const row of c.comparison.rows){const r=rows.length+1;rows.push([text(row.acuse),text(row.declared),money(row.declaredCents),money(row.determinedCents),formula('C'+r+'-D'+r,row.differenceCents),text(STATE[row.state],row.state==='revisar')]);}
  rows.push([]);
 }
 rows.push([text('Total general de agentes = suma simple de las dos nóminas (quien está en las dos se cuenta dos veces, como en los «Expo»)'),number(month.scopes.general.agents)]);
 rows.push([text('Si la diferencia de aportes es grande: revisá el tope de la imponible 1 y qué legajos son docentes para el archivo (por convenio) y para esta planilla (por el aporte 613). SIPRESS sólo controla el total de aportes; el reparto entre docentes y no docentes no lo valida.')]);
 return {name:'CONTROL SIPRESS',rows,widths:[44,58,20,22,16,34]};
}

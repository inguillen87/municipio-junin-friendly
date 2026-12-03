// SEOS (Servicio Educativo de Origen Social, DGE Mendoza): Jardines Maternales, jurisdicción 55.
//
// La Municipalidad es la «entidad intermedia»: la DGE le gira un aporte estatal para los haberes docentes de los jardines
// y la oficina presenta todos los meses (1) la preliquidación y (2) la rendición (declaración jurada de descargo del
// aporte, declaración de cargos por jardín y nota). Hoy se hacen a mano, tipeando en la planilla de la DGE los importes
// que salen de la liquidación de la jurisdicción 55.
//
// Este módulo arma, desde los cierres propios del mes:
//   · la PLANILLA DE APOYO de la preliquidación: una fila por docente con las mismas columnas que la planilla de la DGE
//     (cada columna es un concepto de la liquidación; ver SEOS_COLUMNS) y el «Resumen de aporte estatal»;
//   · la DECLARACIÓN JURADA de descargo del aporte estatal (aplicaciones del mes) con sus fórmulas;
//   · la NOTA de rendición.
// Lo que NO sale de la liquidación y carga una persona: el número de institución de cada jardín ante la DGE, el aporte
// recibido (boletos de ingreso), el saldo del mes anterior, y la declaración de cargos (planta funcional, secciones y
// matrícula). La categoría SEOS del cargo y los días u horas cátedra tampoco están en los cierres: quedan en blanco.
// Los porcentajes de antigüedad y arraigo se DEDUCEN de los importes (la planilla de la DGE los calcula al revés) y se
// marcan como deducidos. Relevamiento: perf/manuales/specs/seos-jardines.md. Puro: sin red ni DOM.
import {ownManualReady,ownManualConcept,ownManualTotal,ownManualHasType} from './own-manual-source-model.js';
import {manualXlsx,manualColumn,text,number,money,formula} from './own-manual-xlsx.js';
import {manualDocx,manualMonthName,manualPesos} from './own-manual-docx.js';

const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_MANUAL_SEOS_INVALID'});};
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
export const SEOS_JURISDICTION='55';
/**
 * Columnas de importe de la planilla de la DGE y el concepto de la liquidación que va en cada una (relevado contra la
 * preliquidación de la oficina). `dge`: código que la planilla de la DGE pone en el encabezado, si lo tiene.
 */
export const SEOS_COLUMNS=Object.freeze([
 {key:'clase',label:'ASIGNAC. CLASE',dge:'001',codes:['1'],group:'haberes'},
 {key:'estadoDocente',label:'ESTADO DOCENTE',dge:'019',codes:['19'],group:'haberes'},
 {key:'antiguedad',label:'ANTIGÜEDAD',dge:'047',codes:['47'],group:'haberes'},
 {key:'arraigo',label:'ARRAIGO Dto 1678',dge:null,codes:['90'],group:'haberes'},
 {key:'presentismo',label:'PRESENTISMO',dge:'144',codes:['144'],group:'haberes'},
 {key:'directivo',label:'ADIC. DIRECTIVO',dge:'079',codes:['79'],group:'haberes'},
 {key:'maestraEspecial',label:'ADIC. M. ESP.',dge:null,codes:['168'],group:'haberes'},
 {key:'carrera',label:'ADIC INC CARRERA DOCENTE',dge:null,codes:['49'],group:'haberes'},
 {key:'radio',label:'RADIO',dge:'021',codes:['30'],group:'haberes'},
 {key:'itemAula',label:'ÍTEM AULA',dge:null,codes:['70'],group:'remunerativo'},
 {key:'garantiaRem',label:'MINIMO GARANTIZADO REMUNERATIVO',dge:null,codes:['199'],group:'remunerativo'},
 {key:'asignacionHijos',label:'Asig Fliares (hijos)',dge:null,codes:['301'],group:'noRemunerativo'},
 {key:'garantiaProvincial',label:'MINIMO GARANTIZADO PROVINCIAL',dge:null,codes:['195'],group:'noRemunerativo'},
 {key:'jornadaCompleta',label:'ADIC. NO REM. Maestra Jorn. Completa',dge:null,codes:['169'],group:'noRemunerativo'},
].map(column=>Object.freeze({...column,codes:Object.freeze(column.codes)})));
/** Contribuciones patronales de la jurisdicción 55: jubilatorias y obra social. */
export const SEOS_EMPLOYER=Object.freeze({pension:Object.freeze(['703']),health:Object.freeze(['701'])});
const MONTHLY=['monthly'];
// Porcentaje deducido (importe / base × 100) con dos decimales, medio hacia arriba. Sin base no hay porcentaje.
const ratio=(part,base)=>base>0n&&part>0n?(part*10000n+base/2n)/base:null;
const ratioText=value=>value===null?'':(value/100n).toString()+(value%100n?'.'+(value%100n).toString().padStart(2,'0'):'');

/** «17;44;Jardín Inventado» por renglón → {repartición: {number, name}}. Devuelve también los renglones que no se entienden. */
export function seosInstitutions(value){
 const map={},problems=[];
 for(const [i,raw]of String(value??'').split(/\r?\n/).entries()){
  const line=raw.trim();if(!line)continue;
  const [sector,number='',name='']=line.split(';').map(part=>part.trim());
  if(!/^\d{1,9}$/.test(sector)||!/^[\w.\- /]{1,20}$/.test(number)||name.length>120||Object.hasOwn(map,sector)){problems.push('renglón '+(i+1)+': se espera «repartición;número de institución;nombre» y una sola vez cada repartición');continue;}
  map[sector]={number,name};
 }
 return {map,problems};
}

/**
 * Mes SEOS desde la fuente verificada. Filas: legajos de la jurisdicción 55 con remunerativo en la liquidación mensual.
 * Los importes de la preliquidación son de la liquidación MENSUAL; la rendición suma todas las liquidaciones del mes.
 */
export function seosMonth(source,{institutions={}}={}){
 ownManualReady(source);
 const staff=source.people.filter(person=>person.jurisdiction===SEOS_JURISDICTION),rows=[],skipped=[];
 const sum=(codes,types)=>staff.reduce((total,person)=>total+ownManualConcept(person,codes,types),0n),all=code=>staff.reduce((total,person)=>total+ownManualTotal(person,code),0n);
 for(const person of staff){
  if(!ownManualHasType(person,MONTHLY)||ownManualTotal(person,'993',MONTHLY)<=0n){skipped.push(person.legajo);continue;}
  const values={};let mapped=0n,mappedNonRem=0n;
  for(const column of SEOS_COLUMNS){const cents=ownManualConcept(person,column.codes,MONTHLY);values[column.key]=cents;if(column.group==='noRemunerativo')mappedNonRem+=cents;else mapped+=cents;}
  const rem=ownManualTotal(person,'993',MONTHLY),family=ownManualTotal(person,'995',MONTHLY),nonRem=ownManualTotal(person,'994',MONTHLY);
  const base=values.clase+values.estadoDocente;
  rows.push({legajo:person.legajo,name:person.name,cuil:person.cuil,startDate:person.startDate,sector:person.sector,institution:institutions[person.sector]??null,values,
   antiguedadRate:ratio(values.antiguedad,base),arraigoRate:ratio(values.arraigo,base+values.antiguedad),
   // Lo que la liquidación tiene y la planilla de la DGE no trae en una columna propia: nunca se pierde, va en «otros».
   otherRem:rem-mapped,otherFamily:family-values.asignacionHijos,otherNonRem:nonRem-values.garantiaProvincial-values.jornadaCompleta,
   remCents:rem,nonRemCents:nonRem+family,totalCents:rem+nonRem+family});
 }
 rows.sort((a,b)=>Number(a.sector)-Number(b.sector)||(a.name??'').localeCompare(b.name??'','es')||Number(a.legajo)-Number(b.legajo));
 const problems=[],missing=[...new Set(rows.filter(row=>!row.institution).map(row=>row.sector))];
 if(!staff.length)problems.push('No hay legajos de la jurisdicción 55 en los cierres del mes.');
 if(rows.some(row=>!row.name||!row.cuil))problems.push('Faltan nombre o CUIL en el padrón para '+rows.filter(row=>!row.name||!row.cuil).length+' docentes.');
 const total=key=>rows.reduce((n,row)=>n+row[key],0n);
 // Rendición: todas las liquidaciones del mes de la jurisdicción 55 (también quien no entró en la preliquidación).
 const applied={haberes:all('993'),garantiaProvincial:sum(['195']),asignaciones:all('995'),jornadaCompleta:sum(['169'])};
 applied.otrosNoRem=all('994')-applied.garantiaProvincial-applied.jornadaCompleta;
 applied.pension=sum(SEOS_EMPLOYER.pension);applied.health=sum(SEOS_EMPLOYER.health);
 return freeze({period:source.period,rows,skippedLegajos:skipped,staffCount:staff.length,missingInstitutions:missing,problems,
  totals:{rem:total('remCents'),nonRem:total('nonRemCents'),total:total('totalCents')},
  // Resumen de aporte estatal de la preliquidación (liquidación mensual).
  summary:{haberes:total('remCents'),pension:sum(SEOS_EMPLOYER.pension,MONTHLY),health:sum(SEOS_EMPLOYER.health,MONTHLY),family:rows.reduce((n,row)=>n+row.values.asignacionHijos+row.otherFamily,0n),
   garantiaProvincial:rows.reduce((n,row)=>n+row.values.garantiaProvincial,0n),jornadaCompleta:rows.reduce((n,row)=>n+row.values.jornadaCompleta,0n),otrosNoRem:rows.reduce((n,row)=>n+row.otherNonRem,0n)},
  applied,canExport:problems.length===0&&rows.length>0});
}

const day=iso=>typeof iso==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(iso)?iso.slice(8)+'/'+iso.slice(5,7)+'/'+iso.slice(0,4):'';
const title=period=>manualMonthName(period).toUpperCase()+' '+period.slice(0,4);

/** Planilla de apoyo de la preliquidación: mismas columnas que la planilla de la DGE, con valores de la liquidación. */
export function seosPreliquidacionWorkbook(month,{entity='MUNICIPALIDAD DE JUNIN'}={}){
 need(month?.canExport===true,'La planilla SEOS no se genera: '+(month?.problems?.join(' ')||'calculá el mes primero.'));
 const head=['Nº','Nro. Institución','Jardín (repartición)','Legajo','Apellido y Nombre','C.U.I.L.','FECHA INGRESO','CATEGORÍA (la completa la oficina)','DÍAS u HC (los completa la oficina)',
  ...SEOS_COLUMNS.filter(c=>c.group!=='noRemunerativo').flatMap(c=>c.key==='antiguedad'?['% ANTIGÜEDAD (deducido)',c.label]:c.key==='arraigo'?['% ARRAIGO (deducido)',c.label]:[(c.dge?c.dge+' ':'')+c.label]),
  'OTROS REMUNERATIVOS (sin columna en la planilla)','TOTAL REMUN.',...SEOS_COLUMNS.filter(c=>c.group==='noRemunerativo').map(c=>c.label),'RESTO DE ASIG FAMILIARES','OTROS NO REMUNERATIVOS','TOTAL NO REMUN.','TOTAL'];
 const rows=[[text('PRELIQUIDACIÓN SEOS — planilla de apoyo desde la liquidación de la jurisdicción 55',true)],[text('ENTIDAD INTERMEDIA: '+entity),null,null,null,null,null,text('MES: '+title(month.period))],
  [text('Cada importe es el concepto liquidado en MuniControl (liquidación mensual). Copiá estas columnas en la planilla de la DGE o comparalas con lo que calcula.')],[],head.map(value=>text(value,true))];
 const first=rows.length+1,moneyStart=9;
 month.rows.forEach((row,i)=>{
  const cells=[number(i+1),text(row.institution?.number??''),text(row.institution?.name||'Rep. '+row.sector),number(row.legajo),text(row.name),number(BigInt(row.cuil).toString()),text(day(row.startDate)),text(''),text('')];
  for(const column of SEOS_COLUMNS.filter(c=>c.group!=='noRemunerativo')){
   if(column.key==='antiguedad')cells.push(row.antiguedadRate===null?text(''):number(ratioText(row.antiguedadRate)));
   if(column.key==='arraigo')cells.push(row.arraigoRate===null?text(''):number(ratioText(row.arraigoRate)));
   cells.push(money(row.values[column.key]));
  }
  cells.push(money(row.otherRem),money(row.remCents,true));
  for(const column of SEOS_COLUMNS.filter(c=>c.group==='noRemunerativo'))cells.push(money(row.values[column.key]));
  cells.push(money(row.otherFamily),money(row.otherNonRem),money(row.nonRemCents,true),money(row.totalCents,true));
  rows.push(cells);
 });
 const last=rows.length,totals=[text('TOTAL ('+month.rows.length+' docentes)',true)];
 for(let c=1;c<head.length;c++){
  if(c<moneyStart||/^%/.test(head[c])){totals.push(null);continue;}
  const letter=manualColumn(c);let sum=0n;for(let r=first;r<=last;r++)sum+=BigInt(rows[r-1][c].n.replace('.',''));
  totals.push(formula('SUM('+letter+first+':'+letter+last+')',sum,true));
 }
 rows.push(totals,[]);
 const s=month.summary,at=rows.length+1,lines=[['TOTAL HABERES',s.haberes],['CONTRIB. PATR. JUB.',s.pension],['CONTRIB. PATR. OBRA SOC.',s.health],['SALARIO FAMILIAR',s.family],['MINIMO GTIA PROV',s.garantiaProvincial],['ADIC. NO REM. JORNADA COMPLETA',s.jornadaCompleta],['OTROS NO REMUNERATIVOS',s.otrosNoRem]];
 rows.push([text('RESUMEN DE APORTE ESTATAL',true)]);
 for(const [label,cents]of lines)rows.push([text(label),null,null,null,money(cents)]);
 const totalAporte=lines.reduce((n,[,cents])=>n+cents,0n);
 rows.push([text('TOTAL APORTE',true),null,null,null,formula('SUM(E'+(at+1)+':E'+(at+lines.length)+')',totalAporte,true)]);
 if(month.skippedLegajos.length)rows.push([],[text('Legajos de la jurisdicción 55 sin remunerativo en la mensual (no están en la planilla): '+month.skippedLegajos.join(', ')+'.')]);
 return {name:'PRELIQUIDACION SEOS '+title(month.period)+' - planilla de apoyo.xlsx',bytes:manualXlsx([{name:'PRELIQ '+month.period.slice(5)+'.'+month.period.slice(0,4),rows,widths:[5,10,26,8,34,14,12,12,10,...head.slice(9).map(()=>15)],freeze:5}]),
  rowCount:month.rows.length,totalCents:month.totals.total.toString(),aporteCents:totalAporte.toString()};
}

const cents=(value,label)=>{const match=/^(\d{1,13})(?:[.,](\d{1,2}))?$/.exec(String(value??'').trim().replace(/^\$\s*/,''));need(match,'Falta '+label+' (un importe como 1234567,89).');return BigInt(match[1])*100n+BigInt((match[2]??'').padEnd(2,'0'));};
/** Importes que carga la oficina para la declaración jurada. Los vacíos valen cero, salvo el aporte recibido. */
export function seosDeclarationInputs({received,previousBalance='',art='',returned=''}={}){
 const list=String(received??'').split(/[\n;+]/).map(part=>part.trim()).filter(Boolean);
 need(list.length>=1&&list.length<=6,'Cargá el aporte estatal recibido en el mes (uno o más importes, uno por boleto de ingreso).');
 const optional=(value,label)=>String(value??'').trim()===''?0n:cents(value,label);
 return freeze({received:list.map(value=>cents(value,'el aporte recibido')),previousBalance:optional(previousBalance,'el saldo del mes anterior'),art:optional(art,'el importe de ART de Jardines'),returned:optional(returned,'el saldo devuelto')});
}

/**
 * Declaración jurada de descargo de aporte estatal. Mismo orden de renglones que el formulario de la DGE.
 * El renglón «e) ART» se informa pero, como en la planilla relevada, NO entra en el subtotal (B) salvo `artInSubtotal`.
 */
export function seosDeclarationWorkbook(month,inputs,{entity='MUNICIPALIDAD DE JUNIN',institution='JARDINES MATERNALES',address='',department='JUNIN',contact='',percent='',artInSubtotal=false}={}){
 need(month?.canExport===true,'La declaración jurada no se genera: '+(month?.problems?.join(' ')||'calculá el mes primero.'));
 need(inputs&&Array.isArray(inputs.received)&&Object.isFrozen(inputs),'Cargá primero el aporte recibido.');
 const a=month.applied,received=inputs.received.reduce((n,v)=>n+v,0n);
 const line=(label,value)=>[text('          -'),text(label),null,null,text('$'),value];
 const rows=[[text('SERVICIO EDUCATIVO DE ORIGEN SOCIAL',true)],[text('DECLARACION  JURADA',true)],[text('DE  DESCARGO  DE  APORTE  ESTATAL',true)],[],
  [text('NRO',true),text('NOMBRE',true),null,null,null,null,text('% de Aporte',true)],
  [null,text('INTERMEDIA'),null,text(entity),null,null,text(percent)],[null,text('INSTITUCION'),null,text(institution)],
  [text('DOMICILIO'),text('Calle Nro- Barrio- Mza- Casa'),null,text(address)],[null,text('Departamento'),null,text(department)],[null,text('email- Telefono'),null,text(contact)],[],
  [text('PERIODO LIQUIDADO',true),null,null,null,null,null,text('Año',true)],[text(manualMonthName(month.period).toUpperCase()),null,null,null,null,null,number(month.period.slice(0,4))],[],[],
  [text('  1- a) Monto del Aporte Estatal Recibido'),null,null,null,null,null,inputs.received.length>1?{f:inputs.received.map(v=>(v/100n)+'.'+(v%100n).toString().padStart(2,'0')).join('+'),n:(received/100n)+'.'+(received%100n).toString().padStart(2,'0'),money:true}:money(received)], // 16
  [text('      b) Otros ingresos'),null,null,null,null,null,money(0n)],                                                             // 17
  [text('TOTAL RECIBIDO',true),null,null,null,null,null,formula('SUM(G16:G17)',received,true)],                                       // 18
  [text('  2-  Aplicaciones :')],[text('        a)  Haberes :')],
  line('Haberes brutos',money(a.haberes)),                                                                                           // 21
  line('Adicional No Remunerativo Retroactivo',money(0n)),                                                                           // 22
  line('Adicional Garantia Provincial',money(a.garantiaProvincial)),                                                                 // 23
  line('Asignaciones Familiares',money(a.asignaciones)),                                                                             // 24
  line('Ayuda Utiles',money(0n)),line('Licencias Pagas',money(0n)),                                                                  // 25, 26
  line('Adicional MJC No Remunerativo',money(a.jornadaCompleta)),                                                                    // 27
  line('Otros No Remunerativos',money(a.otrosNoRem)),                                                                                // 28
 ];
 const subtotalA=a.haberes+a.garantiaProvincial+a.asignaciones+a.jornadaCompleta+a.otrosNoRem,subtotalB=a.pension+a.health+inputs.previousBalance+(artInSubtotal?inputs.art:0n);
 rows.push([text('         Subtotal haberes pagados con aporte estatal. (A)'),null,null,null,text('$'),formula('SUM(F21:F28)',subtotalA,true)],            // 29
  [text('        b)  Contribuciones Patronales Jubilatorias'),null,null,null,text('$'),money(a.pension)],                                // 30
  [text('        c)  Contribuciones Patronales Obra Social'),null,null,null,text('$'),money(a.health)],                                   // 31
  [text('        d)  Saldo del mes anterior'),null,null,null,text('$'),money(inputs.previousBalance)],                                    // 32
  [text('        e)  ART'+(artInSubtotal?'':' (informativo: no entra en el subtotal B)')),null,null,null,text('$'),money(inputs.art)],   // 33
  [text('         Subtotal contribuciones y saldo anterior (B)'),null,null,null,text('$'),formula(artInSubtotal?'SUM(F30:F33)':'SUM(F30:F32)',subtotalB,true)], // 34
  [text('        TOTAL  DE   APLICACIONES MENSUAL (A+B)',true),null,null,null,text('$'),null,formula('F29+F34',subtotalA+subtotalB,true)],  // 35
  [],[text('SALDO A FAVOR DE LA '+entity+' (1-2)',true),null,null,null,null,text('$'),formula('G18-G35',received-subtotalA-subtotalB,true)], // 37
  [text('SALDO A FAVOR DE SEOS - DEVUELTO'),null,null,null,null,text('$'),money(inputs.returned)],[],
  [text('SE DECLARA BAJO JURAMENTO que los datos consignados en la presente son correctos y corresponden a las aplicaciones')],
  [text('efectuadas por la Institución durante el mes de: '+manualMonthName(month.period).toUpperCase()+' de '+month.period.slice(0,4)+'.')],
  [text('Asimismo se deja constancia de que la documentación probatoria (recibos de haberes e información complementaria) queda a')],
  [text('disposición de las autoridades de la D.G.E. de la Provincia de Mendoza.')],[],[],[],
  [null,null,null,null,text('Firma y sello del Representante Legal')],
  [],[text('Haberes, asignaciones y contribuciones: todas las liquidaciones cerradas del mes de la jurisdicción 55 ('+month.staffCount+' legajos). Fuente: MuniControl.')]);
 return {name:'DDJJ SEOS '+month.period.slice(5)+'.'+month.period.slice(0,4)+'.xlsx',bytes:manualXlsx([{name:'DDJJ',rows,widths:[26,34,6,30,4,18,18]}]),
  receivedCents:received.toString(),appliedCents:(subtotalA+subtotalB).toString(),balanceCents:(received-subtotalA-subtotalB).toString()};
}

/** Nota de rendición a la Dirección de Educación Privada (DGE), con el texto que usa la oficina. */
export function seosNote(month,{date='',place='Ciudad de Junín, Mza',signature=[]}={}){
 need(month?.canExport===true,'La nota no se genera hasta tener la rendición del mes.');
 const when=manualMonthName(month.period).toUpperCase()+' DE '+month.period.slice(0,4);
 const blocks=[{p:place+'; '+(date||'____ de ________ de '+month.period.slice(0,4))+'.-',align:'right'},{p:'RENDICIÓN DE '+when,bold:true},{p:'Dirección de Educación Privada',bold:true,after:0},{p:'Dirección General de Escuelas',bold:true,after:0},{p:'S_______/__________D',bold:true},
  {p:'Nos dirigimos a Usted a los efectos de remitirle la rendición correspondiente al MES DE '+when+' del personal de SEOS de los diferentes Jardines Maternales.',align:'justify',indent:2},
  {p:'Se informa además que los aportes y contribuciones de la seguridad social son descontados de la Coparticipación que le corresponde a la Municipalidad de Junín.',align:'justify',indent:2},
  {p:'Total de aplicaciones del mes (haberes, asignaciones y contribuciones patronales): '+manualPesos(month.applied.haberes+month.applied.garantiaProvincial+month.applied.asignaciones+month.applied.jornadaCompleta+month.applied.otrosNoRem+month.applied.pension+month.applied.health)+'.',align:'justify',indent:2},
  {p:'Sin otro particular, saludamos a Usted atentamente.',align:'justify',indent:2},{p:''},{p:''},...signature.slice(0,4).map(line=>({p:String(line),align:'center',after:0}))];
 return {name:'NOTA RENDICION SEOS '+month.period.slice(5)+'.'+month.period.slice(0,4)+'.docx',bytes:manualDocx({blocks})};
}

/** Plantilla de la declaración de cargos: una hoja por jardín con lo que se sabe (docentes liquidados) y los casilleros a completar. */
export function seosCargosWorkbook(month){
 need(month?.canExport===true,'La planilla de cargos no se genera: '+(month?.problems?.join(' ')||'calculá el mes primero.'));
 const bySector=new Map();for(const row of month.rows){const list=bySector.get(row.sector)??[];list.push(row);bySector.set(row.sector,list);}
 const sheets=[...bySector.entries()].sort((a,b)=>Number(a[0])-Number(b[0])).map(([sector,list])=>{
  const inst=list[0].institution;
  return {name:(sector+'- '+(inst?.name||'JARDIN')).slice(0,31),rows:[[text('DATOS COMPLEMENTARIOS',true)],[text('C.E.P.I. N°: '+(inst?.number??'____')+'     NOMBRE: '+(inst?.name||'________________'))],[text('MES: '+title(month.period))],[],
   [text('A.',true),text('Planta funcional según convenio (completar la cantidad de cada cargo):',true)],
   [null,text('Director Libre'),text(''),text('Director Maestro Jornada Completa'),text(''),text('Director Maestro Jornada Simple'),text(''),text('Maestro Especial'),text('')],
   [null,text('Maestra Nivel Inicial Jornada Completa'),text(''),text('Maestra Nivel Inicial Jornada Simple'),text(''),text('Horas Cátedra'),text('')],[],
   [text('B.',true),text('Docentes con haberes liquidados en el mes: '+list.length,true)],[null,text('Legajo',true),text('Apellido y Nombre',true),text('C.U.I.L.',true),text('Ingreso',true),text('Cargo (completar)',true)],
   ...list.map(row=>[null,number(row.legajo),text(row.name),number(BigInt(row.cuil).toString()),text(day(row.startDate)),text('')]),[],
   [text('C.',true),text('Secciones y matrícula (completar): sala, turno, cantidad de secciones y matrícula.',true)],[],[],[],
   [text('D.',true),text('Aporte mensual:'),text(''),text('Importe $:'),text('')],[text('E.',true),text('Novedades próxima liquidación:')],[],[],[null,null,null,text('Firma y sello del Representante Legal')]],widths:[4,30,30,30,14,30,8,20,8]};
 });
 return {name:'DDJJ DE CARGOS JARDINES '+month.period.slice(5)+'.'+month.period.slice(0,4)+' - para completar.xlsx',bytes:manualXlsx(sheets),sheetCount:sheets.length};
}

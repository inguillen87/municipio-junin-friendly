// ART: planilla resumen de liquidación, nota de pago y planilla nominal («Galeno ART»).
//
// Planilla resumen (la que hoy se arma en Excel con los totales por repartición tipeados):
//   por grupo de personal:  cantidad × suma fija por trabajador  +  masa salarial × alícuota
//   masa salarial = remunerativo sujeto a aportes (993) + asignaciones familiares (995) de todas las liquidaciones del mes
//   (lo no remunerativo —994— no entra: así está en la planilla relevada y en la plantilla extra-SUSS).
// Los grupos se definen por repartición (y jurisdicción 55 = Jardines Maternales). La cantidad es de personas (CUIL). La alícuota y la suma fija son las del
// contrato con la aseguradora: se cargan en la pantalla. La planilla nominal es una fila por legajo de la mensual.
// Puro: sin red ni DOM.
import {ownManualReady,ownManualTotal,ownManualHasType} from './own-manual-source-model.js';
import {manualXlsx,text,number,money,formula,percent} from './own-manual-xlsx.js';
import {manualDocx,manualMonthName,manualPesos,manualAmountInWords} from './own-manual-docx.js';

const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_MANUAL_ART_INVALID'});};
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
/**
 * Grupos de la planilla, como los usa la oficina. `sectors`: reparticiones cuya masa salarial entra en el grupo.
 * La masa se suma por legajo. La CANTIDAD es de personas, no de legajos: la suma fija se paga una vez por trabajador,
 * así que quien tiene dos legajos (por ejemplo docente de jardín con horas cátedra, o el legajo de la repartición 40 de
 * las docentes de jardines) se cuenta una sola vez, en el grupo que primero aparezca en ART_COUNT_PRIORITY entre sus
 * legajos con masa salarial en el mes. Relevado contra la planilla de la oficina (ver perf/manuales/specs/art.md).
 */
export const ART_GROUPS=Object.freeze([
 {key:'ejecutivo_permanente',section:'DPTO. EJECUTIVO',label:'Permanente',jurisdiction:'42',sectors:['1','2','15']},
 {key:'temporario',section:'DPTO. EJECUTIVO',label:'Temporario',jurisdiction:'42',sectors:['4','40']},
 {key:'horas_cultura',section:'DPTO. EJECUTIVO',label:'Horas Cátedra Cultura',jurisdiction:'42',sectors:['13']},
 {key:'horas_deportes',section:'DPTO. EJECUTIVO',label:'Horas Cátedra Deportes',jurisdiction:'42',sectors:['14']},
 {key:'jardines',section:'DPTO. EJECUTIVO',label:'Jardines Maternales',jurisdiction:'55',sectors:null},
 {key:'vivienda',section:'DPTO. EJECUTIVO',label:'Vivienda',jurisdiction:'42',sectors:['3']},
 {key:'hcd_permanente',section:'HCD',label:'Permanente',jurisdiction:'42',sectors:['6','7','16']},
].map(group=>Object.freeze({...group,sectors:group.sectors&&Object.freeze(group.sectors)})));
/** En qué grupo se cuenta una persona con legajos en más de uno: el primero de esta lista. */
export const ART_COUNT_PRIORITY=Object.freeze(['hcd_permanente','ejecutivo_permanente','vivienda','jardines','temporario','horas_deportes','horas_cultura']);
// Alícuota en % con hasta 3 decimales → milésimas de punto. Importes exactos en cienmilésimas de centavo.
function thousandths(value){const match=/^(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(String(value??'').trim());need(match,'Falta la alícuota (por ejemplo 3,9).');return BigInt(Number(match[1])*1000+Number((match[2]??'').padEnd(3,'0')));}
function pesosCents(value,label){const match=/^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(String(value??'').trim());need(match,'Falta '+label+'.');return BigInt(match[1])*100n+BigInt((match[2]??'').padEnd(2,'0'));}
const UNIT=100000n;
const decimal=units=>{const scaled=(BigInt(units)+5n)/10n;return (scaled/1000000n).toString()+'.'+(scaled%1000000n).toString().padStart(6,'0');};
const roundCents=units=>(BigInt(units)+UNIT/2n)/UNIT;

export function artSummary(source,{rate,fixedPerWorker,groups=ART_GROUPS,countPriority=ART_COUNT_PRIORITY}={}){
 ownManualReady(source);
 const alicuota=thousandths(rate),fixed=pesosCents(fixedPerWorker,'la suma fija por trabajador');need(alicuota>0n,'La alícuota debe ser mayor que cero.');
 const rows=groups.map(group=>({key:group.key,section:group.section,label:group.label,count:0,masaCents:0n})),unassigned=new Map(),workers=new Map();
 const rank=index=>{const at=countPriority.indexOf(groups[index].key);return at<0?countPriority.length+index:at;};
 for(const person of source.people){
  const masa=ownManualTotal(person,'993')+ownManualTotal(person,'995'),monthly=ownManualHasType(person,['monthly']);
  const index=groups.findIndex(group=>group.jurisdiction===person.jurisdiction&&(group.sectors===null||group.sectors.includes(person.sector)));
  if(index<0){const key=(person.jurisdiction??'sin jurisdicción')+' / repartición '+person.sector,entry=unassigned.get(key)??{where:key,count:0,masaCents:0n};entry.count++;entry.masaCents+=masa;unassigned.set(key,entry);continue;}
  rows[index].masaCents+=masa;
  if(!monthly)continue;
  // La misma persona (CUIL; si falta, DNI; si falta, el legajo) con varios legajos es un solo trabajador.
  const who=person.cuil?'cuil:'+person.cuil:person.dni?'dni:'+person.dni:'legajo:'+person.legajo,list=workers.get(who)??[];
  list.push({index,paid:masa>0n});workers.set(who,list);
 }
 let sharedCount=0,unpaidCount=0;
 for(const list of workers.values()){
  if(list.length>1)sharedCount++;
  const paid=list.filter(item=>item.paid),pool=paid.length?paid:list;if(!paid.length)unpaidCount++;
  rows[pool.reduce((best,item)=>rank(item.index)<rank(best.index)?item:best).index].count++;
 }
 for(const row of rows){row.fixedCents=BigInt(row.count)*fixed;row.variableUnits=row.masaCents*alicuota;row.totalUnits=row.variableUnits+row.fixedCents*UNIT;}
 const totalUnits=rows.reduce((sum,row)=>sum+row.totalUnits,0n);
 return freeze({period:source.period,rateThousandths:alicuota.toString(),fixedCents:fixed,rows,unassigned:[...unassigned.values()],sharedCount,unpaidCount,
  count:rows.reduce((n,row)=>n+row.count,0),masaCents:rows.reduce((sum,row)=>sum+row.masaCents,0n),totalUnits,totalCents:roundCents(totalUnits),canExport:unassigned.size===0});
}
const nextMonth=period=>{const y=Number(period.slice(0,4)),m=Number(period.slice(5));return m===12?(y+1)+'-01':y+'-'+String(m+1).padStart(2,'0');};
const upper=period=>manualMonthName(period).toUpperCase();
const rateText=thousandthsText=>(Number(thousandthsText)/100000).toFixed(5).replace(/0+$/,'').replace(/\.$/,'');

export function artSummaryWorkbook(summary){
 need(summary?.canExport===true,'La planilla resumen no se genera: '+(summary?.unassigned?.length?'hay personal sin grupo ('+summary.unassigned.map(u=>u.where+': '+u.count).join('; ')+').':'calculá el resumen primero.'));
 const period=summary.period,rate=rateText(summary.rateThousandths);
 const rows=[[],[],[],[null,text('Liquidación A.R.T. MES DE '+upper(nextMonth(period))+'; MASA SALARIAL '+upper(period)+' '+period.slice(0,4),true)],[],[],
  [null,text('PERSONAL',true),text('CANTIDAD',true),money(summary.fixedCents,true),text('MASA SALARIAL',true),text('Alicuota',true),text('Total',true)],
  [null,null,null,null,null,percent(rate)]];
 let section=null;const lines=[];
 for(const row of summary.rows){
  if(row.section!==section){section=row.section;rows.push([null,text(section,true)]);}
  const r=rows.length+1;lines.push(r);
  rows.push([null,text(row.label),number(row.count),formula('C'+r+'*$D$7',row.fixedCents),money(row.masaCents),{f:'E'+r+'*$F$8',n:decimal(row.variableUnits),money:true},{f:'F'+r+'+D'+r,n:decimal(row.totalUnits),money:true}]);
 }
 const pick=col=>lines.map(r=>col+r).join('+');
 rows.push([null,text('Total',true),{f:pick('C'),n:String(summary.count),bold:true},null,formula(pick('E'),summary.masaCents,true),{f:pick('F'),n:decimal(summary.rows.reduce((sum,row)=>sum+row.variableUnits,0n)),money:true,bold:true},{f:pick('G'),n:decimal(summary.totalUnits),money:true,bold:true}]);
 rows.push([]);rows.push([null,text('Total a pagar (redondeado al centavo)',true),null,null,null,null,money(summary.totalCents,true)]);
 rows.push([null,text('Masa salarial = remunerativo sujeto a aportes (993) + asignaciones familiares (995) de todas las liquidaciones cerradas del mes. Fuente: MuniControl.')]);
 return {name:'PLANILLA RESUMEN ART '+upper(nextMonth(period))+' MASA SALARIAL '+upper(period)+' '+period.slice(0,4)+'.xlsx',bytes:manualXlsx([{name:'RESUMEN '+period.slice(5)+'.'+period.slice(0,4),rows,widths:[3,30,12,16,20,18,20]}]),totalCents:summary.totalCents.toString()};
}

export function artNote(summary,{date='',addressee='',insurer='PROVINCIA ART',place='Ciudad de Junín, Mza'}={}){
 need(summary?.canExport===true,'La nota no se genera hasta que la planilla resumen esté completa.');
 const period=summary.period,next=nextMonth(period),blocks=[{p:place+'; '+(date||'____ de '+manualMonthName(period)+' de '+period.slice(0,4))+'.-',align:'right'},{p:'Sr. Intendente',bold:true,after:0},{p:'Municipalidad de Junín',bold:true,after:0}];
 if(addressee)blocks.push({p:addressee,bold:true,after:0});
 blocks.push({p:'S_______/__________D',bold:true},
  {p:'Secretaría de Hacienda informa a Usted que se debe proceder a efectuar el pago a '+insurer+', correspondiente al pago de ART Mes de '+upper(next)+' (Masa Salarial '+upper(period)+' '+period.slice(0,4)+') por un monto de '+manualPesos(summary.totalCents)+' (son pesos: '+manualAmountInWords(summary.totalCents)+' centavos), se adjunta planilla resumen de liquidación de pago, planilla de liquidación de sueldos jurisdicción 42 y 55.-',align:'justify',indent:2},
  {p:'Elevo a sus efectos.-',align:'justify',indent:2});
 return {name:'NOTA de ART '+upper(period)+' '+period.slice(0,4)+'.docx',bytes:manualDocx({blocks}),totalCents:summary.totalCents.toString()};
}

const day=iso=>typeof iso==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(iso)?iso.slice(8)+'/'+iso.slice(5,7)+'/'+iso.slice(0,4):'';
/**
 * Planilla nominal: Nombre, CUIL, DNI, Ingreso, Nacimiento, Domicilio, Imponible (993), No Imponible (994), Asign. Fliares (995).
 * Una fila por legajo con liquidación mensual. El domicilio queda vacío: el padrón propio no lo guarda.
 */
export function artNominalWorkbook(source){
 ownManualReady(source);
 const people=source.people.filter(person=>ownManualHasType(person,['monthly']));need(people.length>0,'No hay liquidación mensual cerrada en ese mes.');
 const missing=people.filter(person=>!person.name||!person.cuil||!person.dni);
 if(missing.length)need(false,'Faltan nombre, CUIL o DNI en el padrón para '+missing.length+' legajos (el primero: '+missing[0].legajo+'). No se arma una planilla incompleta.');
 const rows=[[text('MUNICIPALIDAD DE JUNIN - MENDOZA',true)],[],[text('MuniControl',true)],[],[],[],[text('GALENO ART',true)],[],[],[],
  ['Nombre','CUIL','DNI','Ingreso','Nacimiento','Domicilio','Imponible','No Imponible','Asign Fliares'].map(value=>text(value,true))];
 const totals=[0n,0n,0n];
 for(const person of people){const values=['993','994','995'].map(code=>ownManualTotal(person,code,['monthly']));values.forEach((v,i)=>totals[i]+=v);
  rows.push([text(person.name),number(BigInt(person.cuil).toString()),number(BigInt(person.dni).toString()),text(day(person.startDate)),text(day(person.birthDate)),text(''),...values.map(v=>money(v))]);}
 const first=12,last=rows.length;
 rows.push([text('TOTAL ('+people.length+' legajos)',true),null,null,null,null,null,...totals.map((value,i)=>formula('SUM('+'GHI'[i]+first+':'+'GHI'[i]+last+')',value,true))]);
 return {name:'PLANILLA GALENO ART '+upper(source.period)+' '+source.period.slice(0,4)+'.xlsx',bytes:manualXlsx([{name:'GALENO ART',rows,widths:[40,14,12,12,12,30,16,16,16]}]),rowCount:people.length,
  imponibleCents:totals[0].toString(),noImponibleCents:totals[1].toString(),asignacionesCents:totals[2].toString()};
}

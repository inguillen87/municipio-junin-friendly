// Revisión de descuentos contra el «45 %».
//
// Qué es de verdad (carpeta de agosto de 2026 y respaldo de GRH): una REVISIÓN MANUAL que la oficina hace antes de cerrar
// la mensual, no un tope. GRH no topea (su acumulador de descuentos no tiene conceptos), MuniControl tampoco, y no se
// encontró la norma municipal que fije el 45 %. En agosto dio 39 excedidos y sólo a 4 se les bajó algo, siempre un
// descuento voluntario de mutual; los excedidos por embargo no se tocaron.
//
// La planilla de la oficina tiene una fila por legajo:
//   (1) Remunerativo sin salario familiar (993)
//   (2) Descuentos de ley = (1) × 16,5 %   (aproximación de la oficina; las tasas reales dependen del legajo)
//   (3) Subtotal = (1) − (2)
//   (4) 45 % de (3)
//   (5) Referencia = (2) + (4)
//   (6) Retenciones liquidadas (996)
//   Diferencia = (5) − (6): si es negativa, el legajo supera la referencia en ese importe.
// La planilla ordena de la diferencia más negativa a la más holgada. Los dos porcentajes son parámetros.
// MuniControl agrega dos hojas: «EXCEDIDOS» (cuánto de lo retenido es embargo judicial —609/670—, si seguiría excedido
// sin contarlo y el detalle de cada descuento) y «RECORTE SUGERIDO» (cuánto habría que bajar de los descuentos
// voluntarios para volver a la referencia, sin tocar embargos ni descuentos de ley, con columnas para anotar la decisión).
// No recorta nada por su cuenta ni propone un orden entre descuentos voluntarios: la muestra no lo tiene.
// Puro: sin red ni DOM.
import {ownManualReady,ownManualTotal,ownManualConcept,ownManualConcepts,ownManualHasType} from './own-manual-source-model.js';
import {manualXlsx,text,number,money,formula,percent} from './own-manual-xlsx.js';
import {manualMonthTitle} from './own-manual-docx.js';

export const TOPE_DEFAULTS=Object.freeze({legalRate:'16.5',capRate:'45',types:Object.freeze(['monthly']),judicialCodes:Object.freeze(['609','670']),legalCodes:Object.freeze(['600','601','602','603','604','605','606','607','608','610','612','613','633','634','635','666','667','668','679','682','683','684','685'])});
const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_MANUAL_TOPE_INVALID'});};
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
// Porcentaje con hasta 3 decimales → milésimas de punto (16,5 → 16500).
function thousandths(value,label){const match=/^(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(String(value??'').trim());need(match,'El porcentaje de '+label+' no es válido.');const n=Number(match[1])*1000+Number((match[2]??'').padEnd(3,'0'));need(n>=0&&n<100000,'El porcentaje de '+label+' no es válido.');return BigInt(n);}
// Las cuentas se hacen exactas en billonésimas de centavo (centavo × 10^12): 993 × 16,5 % × 45 % no pierde ningún decimal.
const UNIT=1000000000000n;
/** Billonésimas de centavo → texto decimal en pesos con seis decimales (para la celda), redondeo medio hacia arriba. */
export function topeDecimal(units){const n=BigInt(units),negative=n<0n,abs=negative?-n:n,scaled=(abs+50000000n)/100000000n;return (negative&&scaled!==0n?'-':'')+(scaled/1000000n).toString()+'.'+(scaled%1000000n).toString().padStart(6,'0');}
const calc=(units,expression)=>({f:expression,n:topeDecimal(units),money:true});

export function topeControl(source,options={}){
 ownManualReady(source);
 const legal=thousandths(options.legalRate??TOPE_DEFAULTS.legalRate,'descuentos de ley'),cap=thousandths(options.capRate??TOPE_DEFAULTS.capRate,'tope');
 const types=options.types??[...TOPE_DEFAULTS.types],judicial=options.judicialCodes??[...TOPE_DEFAULTS.judicialCodes],legalCodes=new Set(options.legalCodes??TOPE_DEFAULTS.legalCodes);
 need(cap>0n&&Array.isArray(types)&&types.length>0,'Parámetros del tope inválidos.');
 const rows=[];
 for(const person of source.people){
  if(!ownManualHasType(person,types))continue;
  const gross=ownManualTotal(person,'993',types),retained=ownManualTotal(person,'996',types);
  // (2) = 993 × legal %; (3) = 993 − (2); (4) = (3) × tope %; (5) = (2) + (4). Todo exacto.
  const legalUnits=gross*legal*(UNIT/100000n),subtotalUnits=gross*UNIT-legalUnits,capUnits=subtotalUnits*cap/100000n,maximumUnits=legalUnits+capUnits,differenceUnits=maximumUnits-retained*UNIT;
  const judicialCents=ownManualConcept(person,judicial,types);
  const row={legajo:person.legajo,name:person.name??'',jurisdiction:person.jurisdiction,grossCents:gross,legalUnits,subtotalUnits,capUnits,maximumUnits,retainedCents:retained,differenceUnits,
   exceeded:differenceUnits<0n,judicialCents,exceededWithoutJudicial:maximumUnits-(retained-judicialCents)*UNIT<0n,deductions:[]};
  if(row.exceeded){
   for(const [code,cents]of ownManualConcepts(person,types,'deduction'))row.deductions.push({code,cents,kind:judicial.includes(code)?'judicial':legalCodes.has(code)?'ley':'voluntario'});
   // Recorte sugerido: el exceso (al centavo, hacia arriba) hasta donde alcancen los descuentos voluntarios. Embargos y ley no se tocan.
   const excess=(-differenceUnits+UNIT-1n)/UNIT,sum=kind=>row.deductions.filter(d=>d.kind===kind).reduce((total,d)=>total+d.cents,0n),voluntary=sum('voluntario');
   row.excessCents=excess;row.voluntaryCents=voluntary;row.legalRealCents=sum('ley');row.suggestedCutCents=excess<voluntary?excess:voluntary;row.remainingExcessCents=excess-row.suggestedCutCents;
  }
  rows.push(row);
 }
 need(rows.length>0,'No hay legajos con liquidación cerrada del tipo elegido en ese mes.');
 rows.sort((a,b)=>a.differenceUnits<b.differenceUnits?-1:a.differenceUnits>b.differenceUnits?1:Number(a.legajo)-Number(b.legajo));
 const exceeded=rows.filter(row=>row.exceeded);
 return freeze({period:source.period,types,legalThousandths:legal.toString(),capThousandths:cap.toString(),rows,count:rows.length,exceededCount:exceeded.length,
  exceededWithoutJudicialCount:exceeded.filter(row=>row.exceededWithoutJudicial).length,
  excessUnits:exceeded.reduce((sum,row)=>sum-row.differenceUnits,0n),
  // Para la pantalla: cuántos se podrían llevar a la referencia bajando sólo voluntarios, y cuánto sumaría ese recorte.
  suggestedCutCount:exceeded.filter(row=>row.suggestedCutCents>0n).length,resolvableCount:exceeded.filter(row=>row.remainingExcessCents===0n).length,
  suggestedCutCents:exceeded.reduce((sum,row)=>sum+row.suggestedCutCents,0n),remainingExcessCents:exceeded.reduce((sum,row)=>sum+row.remainingExcessCents,0n),
  derivedTotalCount:source.derivedTotalCount});
}

const rate=thousandthsText=>{const n=Number(thousandthsText);return (n/100000).toFixed(5).replace(/0+$/,'').replace(/\.$/,'');};
const label=thousandthsText=>(Number(thousandthsText)/1000).toString().replace('.',',')+'%';
const KIND=Object.freeze({judicial:'Embargo judicial (no es voluntario)',ley:'Descuento de ley',voluntario:'Voluntario o de terceros'});

/** Excel con las mismas columnas y fórmulas que la planilla de la oficina, más la hoja «EXCEDIDOS». */
export function topeWorkbook(control){
 need(control&&Object.isFrozen(control)&&Array.isArray(control.rows),'Calculá el control antes de descargarlo.');
 const legalRate=rate(control.legalThousandths),capRate=rate(control.capThousandths);
 const header=['','Legajo','Apellido y Nombre','Remunerativo sin Salario (993)\n(1)','Descuentos de \nLey '+label(control.legalThousandths)+'\n(2)','Subtotal\n(1) - (2)\n(3)',label(control.capThousandths)+'\n(4)','MAXIMO A RETENER\n(2) + (4)\n(5)','RETENCIONES \n(996)\n(6)','DIFERENCIA DE RET\n(5) - (6)','EXCEDE'].map(value=>({s:value,header:true}));
 const rows=[header];
 control.rows.forEach((row,i)=>{const r=i+2;rows.push([number(i+1),number(row.legajo),text(row.name),money(row.grossCents),calc(row.legalUnits,'D'+r+'*'+legalRate),calc(row.subtotalUnits,'D'+r+'-E'+r),calc(row.capUnits,'F'+r+'*'+capRate),calc(row.maximumUnits,'E'+r+'+G'+r),money(row.retainedCents),calc(row.differenceUnits,'H'+r+'-I'+r),text(row.exceeded?'SÍ':'')]);});
 const exceeded=[[text('LEGAJOS QUE SUPERAN LA REFERENCIA DEL '+label(control.capThousandths)+' · '+manualMonthTitle(control.period),true)],
  [text('Referencia: descuentos de ley '+label(control.legalThousandths)+' + '+label(control.capThousandths)+' del resto. Legajos controlados: '+control.count+'. Excedidos: '+control.exceededCount+'. Siguen excedidos sin contar embargos judiciales: '+control.exceededWithoutJudicialCount+'.')],
  ['Legajo','Apellido y Nombre','Máximo a retener','Retenido (996)','Exceso','Embargos judiciales (609/670)','¿Excede sin contar embargos?','Concepto','Importe','Clase de descuento'].map(value=>({s:value,header:true}))];
 for(const row of control.rows.filter(item=>item.exceeded)){
  exceeded.push([number(row.legajo),text(row.name,true),{n:topeDecimal(row.maximumUnits),money:true},money(row.retainedCents),{n:topeDecimal(-row.differenceUnits),money:true,bold:true},money(row.judicialCents),text(row.exceededWithoutJudicial?'SÍ':'NO')]);
  for(const deduction of row.deductions)exceeded.push([null,null,null,null,null,null,null,number(deduction.code),money(deduction.cents),text(KIND[deduction.kind])]);
 }
 const parameters=[[text('Parámetros y procedencia',true)],[text('Descuentos de ley (2)'),percent(legalRate)],[text('Tope (4)'),percent(capRate)],[text('Tipos de liquidación'),text(control.types.join(', '))],[text('Fuente'),text('MuniControl · liquidaciones propias cerradas de '+manualMonthTitle(control.period))],
  [text('Totales derivados de conceptos (el cierre no guardó el total oficial)'),number(control.derivedTotalCount)],
  [text('Qué es'),text('Revisión manual de la oficina antes de cerrar la mensual. No es un tope: ni GRH ni MuniControl recortan descuentos.')],
  [text('Norma'),text('No se encontró la ordenanza o decreto municipal que fije el '+label(control.capThousandths)+'. Pedirla a Asesoría Letrada o a Hacienda.')],
  [text('Embargos judiciales (609 y 670)'),text('Cuentan en lo retenido pero no se recortan.')],
  [text('Descuentos de ley'),text('El '+label(control.legalThousandths)+' es una aproximación de la oficina. La hoja «RECORTE SUGERIDO» muestra al lado los descuentos de ley realmente liquidados.')],
  [text('Recorte sugerido'),text('Exceso sobre la referencia, hasta donde alcancen los descuentos voluntarios del legajo. Es una sugerencia: qué descuento se baja lo decide la oficina y se anota en la hoja.')],
  [text('Práctica observada (agosto de 2026)'),text('39 excedidos; se recortó a 4, siempre un descuento voluntario de mutual; el resto se revisó y quedó igual.')]];
 // Recorte sugerido: una fila por excedido, con lugar para anotar la decisión (lo que hoy son los colores de la planilla).
 const cut=[[text('RECORTE SUGERIDO SOBRE DESCUENTOS VOLUNTARIOS · '+manualMonthTitle(control.period),true)],
  [text('Excedidos: '+control.exceededCount+'. Con algún descuento voluntario para bajar: '+control.suggestedCutCount+'. Volverían a la referencia bajando sólo voluntarios: '+control.resolvableCount+'. No se tocan embargos ni descuentos de ley. MuniControl no recorta nada: anotá la decisión en las dos últimas columnas.')],
  ['Legajo','Apellido y Nombre','Exceso sobre la referencia','Embargos judiciales (no se tocan)','Descuentos de ley liquidados','Descuentos de ley según el '+label(control.legalThousandths),'Descuentos voluntarios','Recorte sugerido','Exceso que queda aunque se recorte','Voluntarios del legajo (concepto: importe)','Decisión (recortado: concepto / revisado, queda igual)','Motivo'].map(value=>({s:value,header:true}))];
 for(const row of control.rows.filter(item=>item.exceeded))cut.push([number(row.legajo),text(row.name,true),money(row.excessCents),money(row.judicialCents),money(row.legalRealCents),{n:topeDecimal(row.legalUnits),money:true},money(row.voluntaryCents),money(row.suggestedCutCents,true),money(row.remainingExcessCents),
  text(row.deductions.filter(d=>d.kind==='voluntario').map(d=>d.code+': '+(Number(d.cents)/100).toFixed(2).replace('.',',')).join(' · ')||'sin descuentos voluntarios'),text(''),text('')]);
 const cutRow=cut.length+1;cut.push([text('TOTAL',true),null,null,null,null,null,null,control.exceededCount?formula('SUM(H4:H'+(cutRow-1)+')',control.suggestedCutCents,true):money(0n,true),control.exceededCount?formula('SUM(I4:I'+(cutRow-1)+')',control.remainingExcessCents,true):money(0n,true)]);
 return {name:'TOPE '+label(control.capThousandths).replace('%','')+' '+control.period.slice(5)+'.'+control.period.slice(0,4)+'.xlsx',
  bytes:manualXlsx([{name:'rrhh',rows,widths:[6,9,36,18,18,18,18,18,18,18,8],freeze:1},{name:'EXCEDIDOS',rows:exceeded,widths:[9,36,18,18,16,18,14,10,16,34]},{name:'RECORTE SUGERIDO',rows:cut,widths:[9,36,18,18,18,18,18,18,18,44,40,30]},{name:'PARAMETROS',rows:parameters,widths:[60,110]}]),rowCount:control.count,exceededCount:control.exceededCount,suggestedCutCount:control.suggestedCutCount};
}

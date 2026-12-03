// Archivos de embargos: planilla de cálculo (una hoja por persona), listado de CBU y listados «de familia» y «comercial».
// Mismo armado que hace hoy la oficina a mano; los importes salen de embargoMonth (own-manual-embargos-model.js).
// Para qué es cada uno (carpeta de agosto de 2026 y planilla de Cajas):
//   · planilla de cálculo: en el sistema anterior el embargo se liquida por fuera; el alimentario (670) es un importe
//     informado que se calcula en esta planilla y se carga como novedad;
//   · listado de CBU: para Tesorería, que hace una transferencia por embargo desde Banco Nación;
//   · los dos Word («Embargo sobre remuneración – de familia / comercial»): listados para el expediente de Cajas.
//     No son notas a los juzgados.
import {manualXlsx,manualSheetName,manualSheetRef,text,number,money,formula} from './own-manual-xlsx.js';
import {manualDocx,manualMonthTitle,manualMonthName,manualPesos,manualDots} from './own-manual-docx.js';
import {EMBARGO_KINDS,EMBARGO_BASE_RULES} from './own-manual-embargos-model.js';

const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_MANUAL_EMBARGO_INVALID'});};
const mmYYYY=period=>period.slice(5)+'.'+period.slice(0,4);
const percentLabel=hundredths=>(hundredths%100===0?String(hundredths/100):(hundredths/100).toFixed(2).replace('.',','))+'%';
const personLabel=line=>(line.person.name??'SIN NOMBRE EN EL PADRÓN').toUpperCase();

/**
 * Planilla de cálculo. Hojas: «EMBARGOS DE MONTO FIJO», una por legajo con órdenes por porcentaje (si tiene dos órdenes,
 * van una debajo de la otra con su total), «TOTALES» y «CONTROL» (calculado contra retenido en la liquidación).
 */
export function embargoWorkbook(month){
 need(month?.canCalculate===true,'No hay órdenes vigentes con liquidación cerrada para armar la planilla.');
 const period=month.period,sheets=[],used=new Set(),totalRefs=[],retroRefs=[];
 const fixed=month.lines.filter(line=>line.order.mode==='monto_fijo'),byPerson=new Map();
 for(const line of month.lines)if(line.order.mode==='porcentaje'){const list=byPerson.get(line.person.contractId)??[];list.push(line);byPerson.set(line.person.contractId,list);}
 // 1. Monto fijo
 const fixedRows=[[text('EMBARGOS DE MONTO FIJO · '+manualMonthTitle(period),true)],[text('Legajo',true),text('Apellido y nombre',true),text('Tipo',true),text('Autos',true),text('Monto',true),text('Asignaciones',true),text('Retroactivo',true),text('Total a retener',true)]];
 for(const line of fixed){const r=fixedRows.length+1,extra=line.items.reduce((sum,item)=>sum+item.cents,0n);
  fixedRows.push([number(line.person.legajo),text(personLabel(line)),text(line.kind.label),text(line.order.autos),money(line.order.fixedCents),money(extra),money(line.retroCents),formula('E'+r+'+F'+r+'+G'+r,line.calculatedCents)]);}
 const fixedTotal=fixed.reduce((sum,line)=>sum+line.calculatedCents,0n),fixedTotalRow=fixedRows.length+1;
 fixedRows.push([text('TOTAL',true),null,null,null,null,null,null,fixed.length?formula('SUM(H3:H'+(fixedTotalRow-1)+')',fixedTotal,true):money(0n,true)]);
 const fixedName=manualSheetName('EMBARGOS DE MONTO FIJO');used.add(fixedName.toLowerCase());
 sheets.push({name:fixedName,rows:fixedRows,widths:[10,36,22,18,16,16,16,18]});
 // 2. Una hoja por persona
 for(const list of byPerson.values()){
  const first=list[0],name=manualSheetName(personLabel(first).replace(/,/g,'')+' '+first.person.legajo);
  need(!used.has(name.toLowerCase()),'Dos personas producirían la misma hoja («'+name+'»).');used.add(name.toLowerCase());
  const rows=[],blockTotals=[];
  for(const line of list){
   if(rows.length)rows.push([]);
   // Bloque: a la izquierda (A/B) lo que se retiene; a la derecha (D/E) cómo se llega a la base.
   const start=rows.length+1,block=[
    [text(line.kind.title+' ('+line.person.legajo+') '+personLabel(line),true),null,null,text('Orden '+line.order.id+' · autos '+line.order.autos)],
    [text('CONCEPTOS',true),text(mmYYYY(period),true),null,text('Remunerativo sujeto a aportes (993)'),money(line.grossCents)],
    [text(percentLabel(line.order.hundredths)+' de la base'),formula('ROUND(E'+(start+3)+'*'+line.order.hundredths+'/10000,2)',line.percentCents),null,text('Descuentos que se restan'),money(line.subtractedCents)],
    [null,null,null,text('Base de cálculo',true),formula('E'+(start+1)+'-E'+(start+2),line.baseCents,true)],
   ];
   line.items.forEach((item,i)=>{if(i===0){block[3][0]=text(item.label);block[3][1]=money(item.cents);}else block.push([text(item.label),money(item.cents)]);});
   const totalRow=start+block.length;
   block.push([text('TOTAL A RETENER',true),formula('SUM(B'+(start+2)+':B'+(totalRow-1)+')',line.regularCents,true)]);
   if(line.retroCents!==0n){block.push([text('RETRO'),money(line.retroCents)]);block.push([text('TOTAL CON RETRO',true),formula('B'+totalRow+'+B'+(totalRow+1),line.calculatedCents,true)]);retroRefs.push({ref:manualSheetRef(name,'B'+(totalRow+1)),cents:line.retroCents});}
   block.push([text('Regla: '+EMBARGO_BASE_RULES[month.settings.baseRule]+'.')]);
   rows.push(...block);blockTotals.push({row:totalRow,cents:line.regularCents});
  }
  if(blockTotals.length>1){rows.push([]);const r=rows.length+1,sum=blockTotals.reduce((total,block)=>total+block.cents,0n);rows.push([text('TOTAL A RETENER (todas las órdenes)',true),formula(blockTotals.map(block=>'B'+block.row).join('+'),sum,true)]);totalRefs.push({ref:manualSheetRef(name,'B'+r),cents:sum});}
  else totalRefs.push({ref:manualSheetRef(name,'B'+blockTotals[0].row),cents:blockTotals[0].cents});
  sheets.push({name,rows,widths:[44,18,3,40,18]});
 }
 // 3. Totales (en la planilla de la oficina están al pie de la primera hoja)
 const percentTotal=totalRefs.reduce((sum,item)=>sum+item.cents,0n),retroTotal=retroRefs.reduce((sum,item)=>sum+item.cents,0n),fixedRegular=fixed.reduce((sum,line)=>sum+line.regularCents,0n),fixedRetro=fixed.reduce((sum,line)=>sum+line.retroCents,0n);
 const totals=[[text('TOTALES · '+manualMonthTitle(period),true)],
  [text('Embargos por porcentaje (suma de las hojas)'),totalRefs.length?formula(totalRefs.map(item=>item.ref).join('+'),percentTotal):money(0n)],
  [text('Embargos de monto fijo'),money(fixedRegular)],
  [text('Subtotal',true),formula('B2+B3',percentTotal+fixedRegular,true)],
  [text('Retroactivos'),retroRefs.length?formula(retroRefs.map(item=>item.ref).join('+')+(fixedRetro?'+'+(Number(fixedRetro)/100).toFixed(2):''),retroTotal+fixedRetro):money(fixedRetro)],
  [text('TOTAL CALCULADO',true),formula('B4+B5',month.totals.calculatedCents,true)],
  [text('Retenido en la liquidación (609 + 670)',true),money(month.totals.withheldCents,true)],
  [text('Diferencia (calculado − retenido)',true),formula('B6-B7',month.totals.calculatedCents-month.totals.withheldCents,true)]];
 need(percentTotal+fixedRegular+retroTotal+fixedRetro===month.totals.calculatedCents,'Los totales de la planilla no coinciden con el cálculo. No se generó nada.');
 sheets.push({name:'TOTALES',rows:totals,widths:[48,20]});
 // 4. Control
 const control=[[text('CONTROL · calculado según el registro contra retenido en la liquidación cerrada',true)],[text('Legajo',true),text('Apellido y nombre',true),text('Jurisdicción',true),text('Concepto',true),text('Órdenes',true),text('Calculado',true),text('Retenido',true),text('Diferencia',true)]];
 for(const item of month.controls){const r=control.length+1;control.push([number(item.legajo),text(item.name??''),text(item.jurisdiction??''),number(item.concept),number(item.orders),money(item.calculatedCents),money(item.withheldCents),formula('F'+r+'-G'+r,item.differenceCents)]);}
 for(const line of [...month.blockers.map(t=>'NO SE PUEDE PAGAR: '+t),...month.warnings.map(t=>'REVISAR: '+t)])control.push([text(line)]);
 sheets.push({name:'CONTROL',rows:control,widths:[10,36,12,10,9,18,18,16]});
 return {name:'PLANILLA DE AGENTES CON EMBARGOS '+mmYYYY(period)+'.xlsx',bytes:manualXlsx(sheets),sheetCount:sheets.length,totalCents:month.totals.calculatedCents.toString()};
}

/** Listado de CBU: una hoja por jurisdicción (609 y 670 juntos), total, y control contra lo retenido en el cierre. */
export function embargoCbuWorkbook(month){
 need(month?.canPay===true,'El listado de CBU no se genera con pendientes: '+(month?.blockers?.[0]??'faltan órdenes o cierres.'));
 const period=month.period,jurisdictions=[...new Set(month.lines.map(line=>line.person.jurisdiction))].sort(),sheets=[],sub=[];
 for(const jurisdiction of jurisdictions){
  const lines=month.lines.filter(line=>line.person.jurisdiction===jurisdiction),name='EMBARGOS JUR.'+jurisdiction+' '+mmYYYY(period);
  const rows=[[text('Nº',true),text('SUC',true),text('CUENTA',true),text('CBU',true),text('AUTOS',true),text('IMPORTE',true),text('EMPLEADO',true),text('DNI',true),text('CUIL',true),text('BENEFICIARIO',true),text('CONCEPTO',true)]];
  lines.forEach((line,i)=>rows.push([number(i+1),text(line.order.branch),text(line.order.account),text(line.order.cbu),text(line.order.autos),money(line.payCents),text(personLabel(line)),text(line.person.dni??''),text(line.person.cuil??''),text(line.order.beneficiary.toUpperCase()),number(line.kind.concept)]));
  const total=lines.reduce((sum,line)=>sum+line.payCents,0n),totalRow=rows.length+1;
  rows.push([null,text('TOTAL EMBARGOS (609-670) JUR.'+jurisdiction,true),null,null,null,formula('SUM(F2:F'+(totalRow-1)+')',total,true)]);
  const withheld=month.controls.filter(item=>item.jurisdiction===jurisdiction).reduce((sum,item)=>sum+item.withheldCents,0n);
  rows.push([null,text('RETENIDO EN LA LIQUIDACIÓN (609-670) JUR.'+jurisdiction,true),null,null,null,money(withheld,true)]);
  rows.push([null,text('DIFERENCIA (debe ser cero)',true),null,null,null,formula('F'+totalRow+'-F'+(totalRow+1),total-withheld,true)]);
  need(total===withheld,'El listado de la jurisdicción '+jurisdiction+' no coincide con lo retenido. No se generó nada.');
  sub.push({jurisdiction,ref:manualSheetRef(name,'F'+totalRow),cents:total,count:lines.length});
  sheets.push({name,rows,widths:[5,8,16,26,16,16,34,12,14,34,10],freeze:1});
 }
 const grand=sub.reduce((sum,item)=>sum+item.cents,0n);
 sheets.push({name:'TOTAL GENERAL',rows:[[text('TOTAL EMBARGOS S/ LISTADOS (609-670) · '+manualMonthTitle(period),true)],...sub.map(item=>[text('Jurisdicción '+item.jurisdiction+' ('+item.count+' transferencias)'),formula(item.ref,item.cents)]),[text('TOTAL',true),formula('SUM(B2:B'+(sub.length+1)+')',grand,true)]],widths:[52,20]});
 need(grand===month.totals.payCents&&grand===month.totals.withheldCents,'El total general no coincide con lo retenido. No se generó nada.');
 return {name:'LISTADO DE CBU '+mmYYYY(period)+'.xlsx',bytes:manualXlsx(sheets),transferCount:month.lines.length,totalCents:grand.toString()};
}

/**
 * Listado de un tipo de embargo para el expediente de Cajas (no es una nota a los juzgados): encabezado, renglón por orden
 * (DNI, demandado, demandante, autos, importe, vencimiento, cuota, juzgado) y la tabla de CBU. La columna «cuota N.º»
 * cuenta los meses descontados de cada orden. `place` y `form` vienen de la pantalla.
 */
export function embargoNote(month,kindKey,{place='Ciudad de Junín',form='RH F. 07/01',formValidity='Vigencia: Marzo 2016'}={}){
 need(month?.canPay===true,'El listado para el expediente de Cajas no se genera con pendientes: '+(month?.blockers?.[0]??'faltan órdenes o cierres.'));
 const kind=EMBARGO_KINDS[kindKey];need(kind,'Elegí el tipo de embargo.');
 const lines=month.lines.filter(line=>line.order.kind===kindKey);need(lines.length>0,'No hay embargos de ese tipo en el mes.');
 const period=month.period,month1=manualMonthName(period),title=month1.charAt(0).toUpperCase()+month1.slice(1),total=lines.reduce((sum,line)=>sum+line.payCents,0n);
 const blocks=[
  {table:[[kindKey==='alimentario'?'EMBARGOS ALIMENTARIOS':'EMBARGOS',form],['Municipalidad de Junín · Liquidación de Haberes',formValidity]],widths:[9000,4500],header:false,size:10},
  {p:place+', '+title+' de '+period.slice(0,4)+'.-',align:'right'},
  {p:'M U N I C I P A L I D A D   D E   J U N Í N',align:'center',bold:true,size:12},
  {p:'EMBARGO SOBRE REMUNERACIÓN – '+kind.note+' – '+manualMonthTitle(period)+'.-',align:'center',bold:true},
  {table:[['D.N.I. Nº','DEMANDADO','DEMANDANTE','AUTOS','IMPORTE','VENCIM.','CUOTA Nº','JUZGADO'],
   ...lines.map(line=>[manualDots(line.person.dni),personLabel(line),'“'+line.order.plaintiff+'”',line.order.autos,manualPesos(line.payCents),line.order.due,line.installment===null?'':String(line.installment).padStart(2,'0'),line.order.court])],widths:[1300,2500,3300,1300,1600,900,800,3000]},
  {p:'Total: '+manualPesos(total)+' en '+lines.length+(lines.length===1?' transferencia.':' transferencias.'),bold:true},
  {table:[['DNI','APELLIDO Y NOMBRE','N° CBU','MONTO','N° CUENTA'],...lines.map(line=>[manualDots(line.person.dni),personLabel(line),line.order.cbu,manualPesos(line.payCents),line.order.account])],widths:[1500,4200,3400,2000,2200]},
 ];
 return {name:String(Number(period.slice(5))).padStart(2,'0')+'- '+title+' embargos '+(kindKey==='alimentario'?'de familia':'comerciales')+'.docx',bytes:manualDocx({blocks,landscape:true}),count:lines.length,totalCents:total.toString()};
}

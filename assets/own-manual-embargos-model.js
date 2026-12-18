// Embargos sobre haberes: alimentarios (concepto 670) y comerciales/judiciales (concepto 609).
//
// Hoy la oficina tiene un Excel con una hoja por persona embargada, un listado de CBU para Tesorería y dos notas en Word.
// Este módulo hace las tres cosas desde (a) los cierres propios del mes y (b) el «registro de embargos vigentes»: una
// planilla con una fila por orden judicial (porcentaje o monto fijo, asignaciones que se trasladan, juzgado, autos,
// beneficiario y CBU), cargada por una persona y aprobada por otra.
//
// Regla de cálculo (relevada de la planilla de la oficina; ver perf/manuales/specs/embargos.md):
//   base     = remunerativo sujeto a aportes (993) − descuentos que se restan
//   embargo  = base × porcentaje de la orden (redondeo al centavo) + asignaciones familiares que se trasladan
//              + importe retroactivo del mes, si la orden lo indica
//   monto fijo: el importe de la orden, sin cálculo.
// «Descuentos que se restan» = todas las retenciones del mes menos los propios embargos y menos los descuentos
// voluntarios (mutuales, gremios, club…): es lo que hace la planilla en 16 de las 18 hojas relevadas. La alternativa
// «sólo descuentos de ley» queda disponible; cuál corresponde es una decisión de la oficina con Asesoría Letrada.
// Los límites del Decreto 484/87 (10 % / 20 % sobre lo que excede el salario mínimo) NO se aplican a alimentos (art. 4);
// para el embargo comercial se informa el máximo legal como control, sin recortar nada.
// Puro: sin red ni DOM. Nunca redondea un importe liquidado.
import {trustedOwnManualSource,ownManualConcept,ownManualConcepts,ownManualTotal} from './own-manual-source-model.js';

export const EMBARGO_REGISTER_VERSION='embargos-vigentes.v1';
export const EMBARGO_KINDS=Object.freeze({alimentario:Object.freeze({concept:'670',label:'Embargo alimentario',title:'EMBARGO ALIMENTARIO',note:'DE FAMILIA'}),comercial:Object.freeze({concept:'609',label:'Embargo comercial',title:'EMBARGO COMERCIAL',note:'COMERCIAL'})});
export const EMBARGO_MODES=Object.freeze({porcentaje:'Porcentaje',monto_fijo:'Monto fijo'});
/** Descuentos voluntarios que NO se restan de la base (mutuales, gremios, partido, club, tasas). Editable en la pantalla. */
export const EMBARGO_VOLUNTARY_CODES=Object.freeze(['616','617','619','638','639','640','649','650','651','652','653','654','655','656','665','672','675','676','677','678']);
/** Descuentos de ley (jubilación, OSEP, seguro mutual, ganancias y sus retroactivos) para la regla alternativa. */
export const EMBARGO_LEGAL_CODES=Object.freeze(['600','601','602','603','604','605','606','607','608','610','612','613','633','634','635','666','667','668','679','682','683','684','685']);
export const EMBARGO_BASE_RULES=Object.freeze({todo_menos_voluntarios:'Todas las retenciones menos embargos y descuentos voluntarios (como la planilla actual)',solo_ley:'Sólo descuentos de ley (jubilación, OSEP, seguro mutual, ganancias)'});
export const EMBARGO_COLUMNS=Object.freeze(['id','legajo','tipo','modalidad','porcentaje','monto_fijo','asignaciones','retro_mes','retro_importe','autos','demandante','juzgado','beneficiario','cbu','sucursal','cuenta','vencimiento','cuota_mes_inicial','cuota_numero_inicial','desde','hasta','cargo','aprobo','fecha_aprobacion']);
const MONTH=/^(19|20)\d{2}-(0[1-9]|1[0-2])$/;
const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_MANUAL_EMBARGO_INVALID'});};
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
const fold=value=>clean(value).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();

/** «1234,56» o «1234.56» (sin separador de miles) → centavos. Devuelve null si no es un importe exacto. */
export function embargoCents(value){
 const text=clean(value).replace(/^\$\s*/,'');const match=/^(\d{1,13})(?:[.,](\d{1,2}))?$/.exec(text);
 return match?BigInt(match[1])*100n+BigInt((match[2]??'').padEnd(2,'0')):null;
}
/** Porcentaje con hasta dos decimales → centésimas de punto (30 → 3000). */
function percentHundredths(value){const match=/^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(clean(value).replace(/\s*%$/,''));if(!match)return null;const n=Number(match[1])*100+Number((match[2]??'').padEnd(2,'0'));return n>0&&n<=10000?n:null;}
/** Dígitos verificadores del CBU (22 dígitos: 8 de banco y sucursal + 14 de cuenta). */
export function embargoCbuValid(value){
 if(!/^\d{22}$/.test(value))return false;
 const d=[...value].map(Number),check=(digits,weights)=>(10-digits.reduce((sum,digit,i)=>sum+digit*weights[i],0)%10)%10;
 return check(d.slice(0,7),[7,1,3,9,7,1,3])===d[7]&&check(d.slice(8,21),[3,9,7,1,3,9,7,1,3,9,7,1,3])===d[21];
}
const monthIndex=period=>Number(period.slice(0,4))*12+Number(period.slice(5))-1;
// Centavos × centésimas de punto / 10000, redondeado al centavo (medio hacia arriba, como REDONDEAR de Excel).
const share=(cents,hundredths)=>(cents*BigInt(hundredths)+5000n)/10000n;

/** Lee el CSV del registro (separador ;, comillas dobles, con o sin BOM). Devuelve filas {columna: texto}. */
export function parseEmbargoCsv(text){
 need(typeof text==='string'&&text.length<=2000000,'El archivo del registro no es un texto válido.');
 const rows=[];let row=[],field='',quoted=false;const src=text.replace(/^﻿/,'');
 for(let i=0;i<src.length;i++){const c=src[i];
  if(quoted){if(c==='"'){if(src[i+1]==='"'){field+='"';i++;}else quoted=false;}else field+=c;continue;}
  if(c==='"'&&field==='')quoted=true;else if(c===';'){row.push(field);field='';}
  else if(c==='\n'||c==='\r'){if(c==='\r'&&src[i+1]==='\n')i++;row.push(field);field='';if(row.some(v=>clean(v)!==''))rows.push(row);row=[];}
  else field+=c;
 }
 need(!quoted,'El registro tiene una comilla sin cerrar.');
 row.push(field);if(row.some(v=>clean(v)!==''))rows.push(row);
 need(rows.length>=1,'El registro está vacío.');
 const header=rows[0].map(fold);
 need(EMBARGO_COLUMNS.every(column=>header.includes(column)),'Al registro le faltan columnas ('+EMBARGO_COLUMNS.filter(column=>!header.includes(column)).join(', ')+'). Descargá la plantilla y copiá ahí los datos.');
 need(new Set(header).size===header.length,'El registro tiene una columna repetida.');
 need(rows.length-1<=2000,'El registro supera las 2000 órdenes.');
 return rows.slice(1).map((values,i)=>{const out={fila:i+2};for(const column of EMBARGO_COLUMNS)out[column]=clean(values[header.indexOf(column)]);return out;});
}

// «Hijos=301:100|Familia numerosa=303|Ayuda escolar=35000,00»: etiqueta = conceptos:porcentaje, o etiqueta = importe fijo.
function allowances(text,problems){
 const out=[];if(!text)return out;
 for(const piece of text.split('|').map(clean).filter(Boolean)){
  const at=piece.indexOf('=');if(at<1){problems.push('la asignación «'+piece+'» no tiene la forma etiqueta=valor');continue;}
  const label=clean(piece.slice(0,at)),value=clean(piece.slice(at+1)),byConcept=/^(\d{1,9}(?:\+\d{1,9})*)(?::(\d{1,3}(?:[.,]\d{1,2})?))?$/.exec(value);
  // Un importe fijo siempre lleva decimales («35000,00»); un número solo es un código de concepto.
  if(/^\d{1,13}[.,]\d{1,2}$/.test(value)){out.push({label,amountCents:embargoCents(value)});continue;}
  if(byConcept){const hundredths=byConcept[2]===undefined?10000:percentHundredths(byConcept[2]);if(hundredths===null){problems.push('el porcentaje de la asignación «'+label+'» no es válido');continue;}out.push({label,codes:byConcept[1].split('+'),hundredths});continue;}
  problems.push('la asignación «'+label+'» no es un importe con decimales ni un código de concepto');
 }
 return out;
}

/**
 * Valida el registro. Devuelve {orders, problems}: cada orden queda normalizada; `problems` lista, en castellano y con
 * la fila, todo lo que impide usarla. No se descarta ninguna fila en silencio.
 */
export function embargoRegister(rows){
 need(Array.isArray(rows),'Registro inválido.');
 const orders=[],problems=[],ids=new Set();
 for(const raw of rows){
  const issues=[],kind=fold(raw.tipo),mode=fold(raw.modalidad).replace(' ','_');
  if(!raw.id||raw.id.length>40)issues.push('falta el identificador de la orden');else if(ids.has(fold(raw.id)))issues.push('el identificador «'+raw.id+'» está repetido');
  if(!/^[1-9]\d{0,8}$/.test(raw.legajo))issues.push('el legajo no es un número');
  if(!Object.hasOwn(EMBARGO_KINDS,kind))issues.push('el tipo debe ser «alimentario» o «comercial»');
  if(!Object.hasOwn(EMBARGO_MODES,mode))issues.push('la modalidad debe ser «porcentaje» o «monto_fijo»');
  const hundredths=mode==='porcentaje'?percentHundredths(raw.porcentaje):null,fixed=mode==='monto_fijo'?embargoCents(raw.monto_fijo):null;
  if(mode==='porcentaje'&&hundredths===null)issues.push('falta el porcentaje (entre 0 y 100)');
  if(mode==='porcentaje'&&raw.monto_fijo)issues.push('una orden por porcentaje no lleva monto fijo');
  if(mode==='monto_fijo'&&(fixed===null||fixed===0n))issues.push('falta el monto fijo');
  if(mode==='monto_fijo'&&raw.porcentaje)issues.push('una orden de monto fijo no lleva porcentaje');
  const extras=allowances(raw.asignaciones,issues);
  let retro=null;
  if(raw.retro_mes||raw.retro_importe){const cents=embargoCents(raw.retro_importe);if(!MONTH.test(raw.retro_mes)||cents===null||cents===0n)issues.push('el retroactivo necesita mes (AAAA-MM) e importe');else retro={period:raw.retro_mes,cents};}
  for(const [field,label,max]of[['autos','los autos (número de expediente)',60],['demandante','la carátula o demandante',200],['juzgado','el juzgado',200],['beneficiario','el beneficiario de la cuenta',120]])if(!raw[field]||raw[field].length>max)issues.push('falta '+label);
  const cbu=raw.cbu.replace(/[\s.-]/g,'');
  if(!embargoCbuValid(cbu))issues.push('el CBU no tiene 22 dígitos o no pasa el dígito verificador');
  if(raw.sucursal&&!/^\d{1,5}$/.test(raw.sucursal))issues.push('la sucursal debe ser un número');
  if(raw.cuenta&&!/^\d{1,20}$/.test(raw.cuenta.replace(/[\s./-]/g,'')))issues.push('la cuenta debe ser un número');
  let installment=null;
  if(raw.cuota_mes_inicial||raw.cuota_numero_inicial){if(!MONTH.test(raw.cuota_mes_inicial)||!/^[1-9]\d{0,3}$/.test(raw.cuota_numero_inicial))issues.push('la cuota inicial necesita mes (AAAA-MM) y número');else installment={period:raw.cuota_mes_inicial,number:Number(raw.cuota_numero_inicial)};}
  if(!MONTH.test(raw.desde))issues.push('falta el mes desde el que rige (AAAA-MM)');
  if(raw.hasta&&(!MONTH.test(raw.hasta)||MONTH.test(raw.desde)&&raw.hasta<raw.desde))issues.push('el mes «hasta» no es válido');
  // Doble control: quien carga y quien aprueba tienen que ser dos personas distintas.
  const approved=raw.cargo!==''&&raw.aprobo!==''&&fold(raw.cargo)!==fold(raw.aprobo)&&/^(19|20)\d{2}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(raw.fecha_aprobacion);
  if(issues.length){problems.push({fila:raw.fila,id:raw.id,legajo:raw.legajo,issues});continue;}
  ids.add(fold(raw.id));
  orders.push({id:raw.id,row:raw.fila,legajo:raw.legajo,kind,mode,hundredths,fixedCents:fixed,allowances:extras,retro,autos:raw.autos,plaintiff:raw.demandante,court:raw.juzgado,
   beneficiary:raw.beneficiario,cbu,branch:raw.sucursal,account:raw.cuenta.replace(/[\s./-]/g,''),due:raw.vencimiento,installment,from:raw.desde,to:raw.hasta||null,
   preparedBy:raw.cargo,approvedBy:raw.aprobo,approvedAt:raw.fecha_aprobacion,approved});
 }
 return freeze({version:EMBARGO_REGISTER_VERSION,orders,problems});
}

export function embargoSettings(value={}){
 const rule=value.baseRule??'todo_menos_voluntarios';need(Object.hasOwn(EMBARGO_BASE_RULES,rule),'Elegí cómo se calcula la base.');
 const codes=list=>{need(Array.isArray(list)&&list.length<=200&&list.every(code=>typeof code==='string'&&/^[1-9]\d{0,8}$/.test(code)),'La lista de conceptos no es válida.');return [...new Set(list)].sort((a,b)=>Number(a)-Number(b));};
 const minimumWage=value.minimumWageCents===undefined||value.minimumWageCents===null?null:BigInt(value.minimumWageCents);
 need(minimumWage===null||minimumWage>0n,'El salario mínimo debe ser un importe positivo.');
 return freeze({baseRule:rule,voluntaryCodes:codes(value.voluntaryCodes??[...EMBARGO_VOLUNTARY_CODES]),legalCodes:codes(value.legalCodes??[...EMBARGO_LEGAL_CODES]),
  types:value.types??['monthly'],minimumWageCents:minimumWage===null?null:minimumWage.toString()});
}

/** Máximo embargable comercial según Decreto 484/87 (arts. 1 y 2): sobre el bruto en dinero, lo que excede un SMVM. */
export function embargoDecree484Limit(grossCents,minimumWageCents){
 const gross=BigInt(grossCents),minimum=BigInt(minimumWageCents);
 if(gross<=minimum)return 0n;
 return share(gross-minimum,gross<=2n*minimum?1000:2000);
}

/**
 * Calcula el mes. Devuelve por orden: base, porcentaje, asignaciones, retro, total calculado; y por legajo y concepto el
 * control contra lo que la liquidación retuvo de verdad. `canPay` exige: registro sin problemas, todas las órdenes
 * vigentes aprobadas por una segunda persona, y que lo calculado coincida con lo retenido (o una sola orden por legajo
 * y concepto, en cuyo caso se transfiere lo retenido y la diferencia queda a la vista).
 */
export function embargoMonth(source,register,settingsValue){
 trustedOwnManualSource(source);
 need(register?.version===EMBARGO_REGISTER_VERSION&&Object.isFrozen(register),'Cargá el registro de embargos vigentes.');
 const settings=embargoSettings(settingsValue),types=settings.types,period=source.period;
 const byLegajo=new Map();for(const person of source.people){const list=byLegajo.get(person.legajo)??[];list.push(person);byLegajo.set(person.legajo,list);}
 const active=register.orders.filter(order=>order.from<=period&&(order.to===null||order.to>=period));
 const blockers=[],warnings=[],lines=[];
 for(const problem of register.problems)blockers.push('Fila '+problem.fila+' del registro (legajo '+(problem.legajo||'sin legajo')+'): '+problem.issues.join('; ')+'.');
 for(const order of active){
  const kind=EMBARGO_KINDS[order.kind],matches=byLegajo.get(order.legajo)??[];
  if(!order.approved)blockers.push('La orden '+order.id+' (legajo '+order.legajo+') no tiene aprobación de una segunda persona.');
  if(matches.length!==1){blockers.push(matches.length?'El legajo '+order.legajo+' aparece en más de un contrato cerrado: no se puede asignar la orden '+order.id+'.':'El legajo '+order.legajo+' de la orden '+order.id+' no tiene liquidación cerrada en '+period+'.');continue;}
  const person=matches[0],gross=ownManualTotal(person,'993',types),retentions=ownManualTotal(person,'996',types);
  let subtracted;
  if(settings.baseRule==='solo_ley')subtracted=ownManualConcept(person,settings.legalCodes,types);
  else{
   // Se suman las retenciones concepto por concepto (no el total 996) para que la base no dependa de cómo se redondeó ese total.
   const skip=new Set(['609','670',...settings.voluntaryCodes]);subtracted=0n;
   for(const [code,cents]of ownManualConcepts(person,types,'deduction'))if(!skip.has(code))subtracted+=cents;
  }
  const base=gross-subtracted,items=[];
  let percentCents=0n;
  if(order.mode==='porcentaje'){
   if(base<=0n)blockers.push('La orden '+order.id+' (legajo '+order.legajo+') tiene base cero o negativa: no hay sobre qué calcular el porcentaje.');
   else percentCents=share(base,order.hundredths);
  }
  for(const allowance of order.allowances){
   if(allowance.amountCents!==undefined){items.push({label:allowance.label,cents:allowance.amountCents,origin:'importe fijo del registro'});continue;}
   const paid=ownManualConcept(person,allowance.codes,types);
   if(paid===0n)warnings.push('Orden '+order.id+' (legajo '+order.legajo+'): la asignación «'+allowance.label+'» (concepto '+allowance.codes.join('+')+') no se liquidó este mes.');
   items.push({label:allowance.label,cents:share(paid,allowance.hundredths),origin:(allowance.hundredths/100)+' % de '+allowance.codes.join('+')});
  }
  const retro=order.retro&&order.retro.period===period?order.retro.cents:0n;
  const regular=(order.mode==='monto_fijo'?order.fixedCents:percentCents)+items.reduce((sum,item)=>sum+item.cents,0n);
  const installment=order.installment&&monthIndex(period)>=monthIndex(order.installment.period)?order.installment.number+monthIndex(period)-monthIndex(order.installment.period):null;
  lines.push({order,person,kind,grossCents:gross,retentionsCents:retentions,subtractedCents:subtracted,baseCents:base,percentCents,items,regularCents:regular,retroCents:retro,calculatedCents:regular+retro,installment});
 }
 // Control por legajo y concepto: lo calculado contra lo que el cierre retuvo.
 const controls=[],groups=new Map();
 for(const line of lines){const key=line.person.contractId+':'+line.kind.concept;const group=groups.get(key)??{person:line.person,concept:line.kind.concept,lines:[]};group.lines.push(line);groups.set(key,group);}
 for(const group of groups.values()){
  const calculated=group.lines.reduce((sum,line)=>sum+line.calculatedCents,0n),withheld=ownManualConcept(group.person,group.concept,types),difference=calculated-withheld;
  for(const line of group.lines)line.payCents=line.calculatedCents;
  if(difference!==0n){
   if(group.lines.length===1){group.lines[0].payCents=withheld;warnings.push('Legajo '+group.person.legajo+', concepto '+group.concept+': el registro calcula '+pesos(calculated)+' y la liquidación retuvo '+pesos(withheld)+'. Se transfiere lo retenido; revisá la diferencia de '+pesos(difference<0n?-difference:difference)+'.');}
   else blockers.push('Legajo '+group.person.legajo+', concepto '+group.concept+': las '+group.lines.length+' órdenes suman '+pesos(calculated)+' y la liquidación retuvo '+pesos(withheld)+'. Con más de una orden no se puede repartir lo retenido: corregí el registro o la liquidación.');
  }
  if(withheld===0n)blockers.push('Legajo '+group.person.legajo+': tiene una orden vigente pero la liquidación no le retuvo nada por el concepto '+group.concept+'.');
  controls.push({legajo:group.person.legajo,name:group.person.name,jurisdiction:group.person.jurisdiction,concept:group.concept,orders:group.lines.length,calculatedCents:calculated,withheldCents:withheld,differenceCents:difference});
 }
 // Retenciones del cierre sin orden vigente en el registro: plata retenida que no se sabría a quién transferir.
 for(const person of source.people)for(const kind of Object.values(EMBARGO_KINDS)){
  const withheld=ownManualConcept(person,kind.concept,types);
  if(withheld!==0n&&!groups.has(person.contractId+':'+kind.concept)){
   blockers.push('Legajo '+person.legajo+': la liquidación retuvo '+pesos(withheld)+' por el concepto '+kind.concept+' y no hay una orden vigente en el registro.');
   controls.push({legajo:person.legajo,name:person.name,jurisdiction:person.jurisdiction,concept:kind.concept,orders:0,calculatedCents:0n,withheldCents:withheld,differenceCents:-withheld});
  }
 }
 // Control legal del embargo comercial (Decreto 484/87): informativo, no recorta.
 if(settings.minimumWageCents!==null)for(const line of lines)if(line.order.kind==='comercial'){
  const limit=embargoDecree484Limit(line.grossCents,settings.minimumWageCents);line.legalLimitCents=limit;
  if(line.calculatedCents>limit)warnings.push('Orden '+line.order.id+' (legajo '+line.person.legajo+'): el embargo comercial ('+pesos(line.calculatedCents)+') supera el máximo del Decreto 484/87 para ese sueldo ('+pesos(limit)+'). Verificá el oficio.');
 }
 for(const line of lines)if(line.person.jurisdiction===null)blockers.push('El legajo '+line.person.legajo+' no tiene jurisdicción: no se puede ubicar en el listado de CBU.');
 const order=(a,b)=>fold(a.person.name??'').localeCompare(fold(b.person.name??''),'es')||Number(a.person.legajo)-Number(b.person.legajo)||a.order.row-b.order.row;
 lines.sort(order);controls.sort((a,b)=>Number(a.legajo)-Number(b.legajo)||Number(a.concept)-Number(b.concept));
 const total=key=>lines.reduce((sum,line)=>sum+line[key],0n);
 return freeze({period,settings,sourceIssues:source.issues.length,lines,controls,blockers:[...new Set(blockers)],warnings,
  inactiveOrders:register.orders.length-active.length,
  totals:{calculatedCents:total('calculatedCents'),payCents:lines.every(line=>line.payCents!==undefined)?lines.reduce((sum,line)=>sum+line.payCents,0n):null,
   withheldCents:controls.reduce((sum,control)=>sum+control.withheldCents,0n)},
  canCalculate:source.issues.length===0&&lines.length>0,
  canPay:source.issues.length===0&&lines.length>0&&new Set(blockers).size===0});
}
function pesos(cents){const n=BigInt(cents),abs=n<0n?-n:n;return '$ '+(n<0n?'-':'')+(abs/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+(abs%100n).toString().padStart(2,'0');}

/** Plantilla del registro, con una fila de ejemplo inventada, lista para abrir en Excel (separador ;). */
export function embargoRegisterTemplate(){
 const example={id:'EJEMPLO-1',legajo:'99999',tipo:'alimentario',modalidad:'porcentaje',porcentaje:'25',monto_fijo:'',asignaciones:'Hijos=301:100|Escolaridad=306+307:100',retro_mes:'',retro_importe:'',autos:'00000/2026',demandante:'APELLIDO NOMBRE C/ APELLIDO NOMBRE P/ ALIMENTOS',juzgado:'JUZGADO DE FAMILIA (EJEMPLO)',beneficiario:'APELLIDO NOMBRE',cbu:'0110000600000000000017',sucursal:'0000',cuenta:'0000000001',vencimiento:'10/02',cuota_mes_inicial:'2026-01',cuota_numero_inicial:'1',desde:'2026-01',hasta:'',cargo:'usuario que carga',aprobo:'usuario que aprueba',fecha_aprobacion:'2026-01-15'};
 const cell=value=>/[;"\r\n]/.test(value)||/^[=+\-@]/.test(value)?'"'+(/^[=+\-@]/.test(value)?"'":'')+value.replaceAll('"','""')+'"':value;
 return '﻿'+EMBARGO_COLUMNS.join(';')+'\r\n'+EMBARGO_COLUMNS.map(column=>cell(example[column])).join(';')+'\r\n';
}

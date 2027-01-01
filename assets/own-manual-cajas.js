// Cajas asistenciales (planilla por jurisdicción) y canon a mutuales («detalle de lo retenido» y nota).
//
// La planilla de Cajas resume, por fila, qué se retuvo y aportó en el mes para cada destino (jubilación, OSEP, seguro
// mutual, embargos, gremios, mutuales una por una, compañías de seguro, contribuciones patronales…), separado por
// jurisdicción y por liquidación mensual o suplementaria, y dice cuánto se deposita, por qué banco, y cuánto queda
// retenido en la coparticipación. Hasta ahora MuniControl sólo comparaba el Excel de la oficina; acá lo genera.
//
// El canon: por ordenanza, cada entidad con código de descuento paga al municipio por el procesamiento
//   canon = Σ por código (registros × valor por registro) + monto fijo mensual
//           + «información suministrada» (registros de la entidad × valor por registro) + listados × valor por listado
// (un listado por cada código que tuvo registros). Ese canon se descuenta de lo que se deposita a la entidad.
// Los tres valores salen de la Ordenanza Tarifaria de cada año: se cargan en la pantalla, no están en el programa.
// Puro: sin red ni DOM.
import {ownManualReady,ownManualConcept,ownManualConcepts,ownManualTotal,ownManualHasType} from './own-manual-source-model.js';
import {manualXlsx,text,number,money,formula} from './own-manual-xlsx.js';
import {manualDocx,manualMonthTitle,manualMonthName,manualPesos,manualAmountInWords} from './own-manual-docx.js';

const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_MANUAL_CAJAS_INVALID'});};
const freeze=value=>{if(value&&typeof value==='object'&&!Object.isFrozen(value)){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
const C='copart',D='deposito',N='ninguno';
const row=(key,label,codesLabel,codes,dest42=D,dest55=dest42,extra={})=>({key,label,codesLabel,codes,dest:{'42':dest42,'55':dest55},...extra});
/**
 * Filas de la planilla, en el orden de la hoja de la oficina. `dest`: por jurisdicción, si el importe se deposita, queda
 * retenido en la coparticipación o sólo se informa. `fee`: entidad cuyo canon se descuenta del depósito.
 */
export const CAJAS_ROWS=Object.freeze([
 row('jubilacion','Jubilacion','600-613',['600','613','633','679'],C),
 row('seguro_mutual','Seguro Mutual','606-607-612',['606','607','612','666','667','668'],C,D),
 row('osep_retenciones','Ret. OSEP','601-602-603-604-605-608-682-683-684-685',['601','602','603','604','605','608','634','635','682','683','684','685'],C,D),
 row('la_caja','La Caja','614-615',['614','615'],D,D,{fee:'caja_seguro'}),
 row('ipv','I.P.V.','618',['618']),
 row('embargos','Embargos','609-670',['609','670']),
 row('gremios','Gremios','616-617-619',['616','617','619'],D,D,{fee:'sindicato_municipal'}),
 row('partidos','Partidos Politicos','649',['649'],D,D,{fee:'asociacion_civil'}),
 {key:'mutuales',label:'Mutuales',codesLabel:'620-638-639-642-643-644-650 a 658-665-672-676-677-678',children:[
  row('colegio_farmaceutico','620- COLEGIO FARMACEUTICO','',['620'],D,D,{fee:'colegio_farmaceutico'}),
  row('amaru','638-639- AMARU','',['638','639'],D,D,{fee:'amaru'}),
  row('upcn','642-643-644- UPCN','',['642','643','644'],D,D,{optional:true}),
  row('amsa','650 a 656- AMSA','',['650','651','652','653','654','655','656'],D,D,{fee:'amsa'}),
  row('amtuera','657-658- AMTUERA','',['657','658'],D,D,{optional:true}),
  row('amas','665- AMAS','',['665'],D,D,{fee:'amas'}),
  row('apel','672-676- APEL','',['672','676'],D,D,{fee:'apel'}),
  row('ate','677- A.T.E.','',['677'],D,D,{fee:'ate'}),
  row('club_junin','678- CLUB JUNIN','',['678'],D,D,{fee:'club_junin'}),
 ]},
 {key:'seguros',label:'Compañias de Seguros',codesLabel:'611-623-641-648-675',children:[
  row('tres_provincias','623- TRES PROVINCIAS','',['623'],D,D,{fee:'tres_provincias'}),
  row('sancor','641- SANCOR SEGUROS','',['641'],D,D,{fee:'sancor'}),
  row('mercantil_andina','648- MERCANTIL ANDINA','',['648']),
  row('smsv','611-675- S.M.S.V','',['611','675'],D,D,{fee:'smsv'}),
 ]},
 row('osep_contribuciones','Contribuciones OSEP','701',['701'],C,D),
 row('jubilacion_contribuciones','Contribuciones Jubilación','703',['703'],C),
 row('ganancias','Ganancias','610',['610']),
 row('reintegro','Reintegro Municipal','680',['680'],N),
 row('anticipo','Anticipo de Haberes','681-690',['681','690'],N),
 row('tasas','Tasas Municipales','640',['640'],N),
 row('ingresos','Ingresos','645-646',['645','646'],C),
 row('suspension','Suspensión','647',['647'],C),
 row('mteyss','Aportes MTEySS','669',['669'],C),
]);
/** Entidades que pagan canon y sus códigos de descuento (un listado por código con registros). */
export const CANON_ENTITIES=Object.freeze([
 ['caja_seguro','Caja de Seguro S.A.',['614']],['sindicato_municipal','Sindicato Municipal',['616','617']],['colegio_farmaceutico','Colegio Farmacéutico',['620']],
 ['tres_provincias','Tres Provincias',['623']],['amaru','Asociación Mutual Ayuda Recíproca Unidos (A.M.A.R.U.)',['638','639']],['sancor','Sancor Seguros',['641']],
 ['asociacion_civil','Asociación Civil Comité Junín',['649']],['amsa','Asociación Mutual de Suboficiales y Agentes Policiales de Mendoza (A.M.S.A.)',['650','651']],
 ['amas','Asociación Mutual de Acción Solidaria (A.M.A.S.)',['665']],['smsv','S.M.S.V.',['675']],['apel','Asociación Personal Empleados Legislativos (A.P.E.L.)',['676']],
 ['ate','Asociación Trabajadores del Estado (A.T.E.)',['677']],['club_junin','Club Junín',['678']],
].map(([key,name,codes])=>Object.freeze({key,name,codes:Object.freeze(codes)})));

const cents=(value,label)=>{const match=/^(\d{1,11})(?:[.,](\d{1,2}))?$/.exec(String(value??'').trim());need(match,'Falta '+label+' (un importe en pesos).');return BigInt(match[1])*100n+BigInt((match[2]??'').padEnd(2,'0'));};

/**
 * Canon por entidad. `tariff`: {perRecord, fixedMonthly, perListing} en pesos (texto). Un «registro» es un legajo con
 * importe en ese código en las liquidaciones `types` del mes (por omisión, la mensual).
 */
export function canonMonth(source,tariff,{types=['monthly']}={}){
 ownManualReady(source);
 const perRecord=cents(tariff?.perRecord,'el valor por registro'),fixed=cents(tariff?.fixedMonthly,'el monto fijo mensual'),perListing=cents(tariff?.perListing,'el valor por listado');
 const entities=CANON_ENTITIES.map(entity=>{
  const codes=entity.codes.map(code=>{let records=0,withheld=0n;for(const person of source.people){const amount=ownManualConcept(person,code,types);if(amount!==0n){records++;withheld+=amount;}}return {code,records,withheldCents:withheld,feeCents:BigInt(records)*perRecord};});
  const records=codes.reduce((n,c)=>n+c.records,0),listings=codes.filter(c=>c.records>0).length;
  // Una entidad sin ningún registro en el mes no procesó nada: no paga canon.
  const total=records===0?0n:codes.reduce((sum,c)=>sum+c.feeCents,0n)+fixed+BigInt(records)*perRecord+BigInt(listings)*perListing;
  return {key:entity.key,name:entity.name,codes,records,listings,fixedCents:records===0?0n:fixed,informationCents:BigInt(records)*perRecord,listingCents:BigInt(listings)*perListing,totalCents:total};
 });
 return freeze({period:source.period,types,perRecordCents:perRecord,fixedCents:fixed,perListingCents:perListing,entities,totalCents:entities.reduce((sum,e)=>sum+e.totalCents,0n)});
}
const mm=period=>period.slice(5)+'.'+period.slice(0,4);

export function canonDetailWorkbook(canon){
 need(canon&&Object.isFrozen(canon),'Calculá el canon antes de descargar.');
 const rows=[[text('CODIGO DE DESC.',true),text('MUTUALES',true),text('REGISTROS',true),text('MONTO RETENIDO',true)]];
 for(const entity of canon.entities)rows.push([text(entity.codes.map(c=>c.code).join('-')),text(entity.name.toUpperCase()),number(entity.records),money(entity.totalCents)]);
 rows.push([text('TOTAL RETENIDOS',true),null,null,formula('SUM(D2:D'+rows.length+')',canon.totalCents,true)]);
 return {name:'DETALLE DE LO RETENIDO A MUTUALES '+mm(canon.period)+'.xlsx',bytes:manualXlsx([{name:'DETALLE',rows,widths:[18,70,12,20]}]),totalCents:canon.totalCents.toString()};
}
const two=n=>String(n).padStart(2,'0');
/** Nota al Intendente con el detalle del canon por entidad, con la misma redacción que usa la oficina. */
export function canonNote(canon,{date='',addressee='',legalBasis='la Ordenanza Nº 275/2012 Art. 10 y la Ordenanza Tarifaria vigente (Capítulo 5, Artículo Nº 10)',place='Ciudad de Junín, Mza'}={}){
 need(canon&&Object.isFrozen(canon),'Calculá el canon antes de descargar.');
 const period=canon.period,blocks=[{p:place+'; '+(date||'____ de '+manualMonthName(period)+' de '+period.slice(0,4))+'.-',align:'right'},{p:'Sr. Intendente',bold:true,after:0},{p:'Municipalidad de Junín',bold:true,after:0}];
 if(addressee)blocks.push({p:addressee,bold:true,after:0});
 blocks.push({p:'S_______/__________D',bold:true},
  {p:'Debido a lo resuelto por '+legalBasis+', se procede a notificar a cada una de las Mutuales, Asociaciones, Compañías de Seguro, Sindicatos y Partido Político que abonen el canon correspondiente a los Códigos de Descuento liquidados en el mes de '+manualMonthTitle(period).replace(' DE ',' de ')+', que se detalla a continuación con soporte de planillas adjuntas por cada una de las mencionadas:',align:'justify',indent:2});
 let n=0;
 for(const entity of canon.entities){
  if(entity.records===0)continue;n++;
  blocks.push({p:n+'. '+entity.name+':',bold:true,after:40});
  for(const code of entity.codes)blocks.push({p:'Código '+code.code+': se procesaron '+two(code.records)+' registros a '+manualPesos(canon.perRecordCents)+' cada uno, el monto a ingresar '+manualPesos(code.feeCents)+'.',align:'justify',after:40});
  blocks.push({p:'Monto Fijo Mensual: '+manualPesos(entity.fixedCents)+'.',after:40},
   {p:'Por Información Suministrada: '+two(entity.records)+' registros a '+manualPesos(canon.perRecordCents)+' cada uno, monto a ingresar '+manualPesos(entity.informationCents)+'.',after:40},
   {p:'Por cada listado: '+manualPesos(canon.perListingCents)+(entity.listings>1?', monto a ingresar '+manualPesos(entity.listingCents):'')+'.',after:40},
   {p:'MONTO TOTAL A INGRESAR POR '+(entity.codes.length>1?'LOS COD. '+entity.codes.map(c=>c.code).join(' Y '):'EL COD. '+entity.codes[0].code)+': '+manualPesos(entity.totalCents)+'.',bold:true});
 }
 blocks.push({p:'TOTAL DEL CANON DEL MES: '+manualPesos(canon.totalCents)+' (son pesos '+manualAmountInWords(canon.totalCents)+').',bold:true},{p:'Sin otro particular elevo a sus efectos.',align:'center'});
 return {name:'NOTA '+manualMonthName(period).toUpperCase()+'.docx',bytes:manualDocx({blocks}),entityCount:n,totalCents:canon.totalCents.toString()};
}

const flat=()=>CAJAS_ROWS.flatMap(item=>item.children?item.children:[item]);
/**
 * Importes de la planilla. `canon` (opcional) descuenta el canon del depósito de la jurisdicción 42, como hace la oficina.
 * Control de integridad: todo concepto de retención o contribución con importe tiene que caer en una fila; si alguno
 * queda afuera se informa y no se puede exportar.
 */
export function cajasMonth(source,{canon=null}={}){
 ownManualReady(source);
 need(canon===null||Object.isFrozen(canon)&&canon.period===source.period,'El canon corresponde a otro mes.');
 const mapped=new Set(flat().flatMap(item=>item.codes)),cell=()=>({'42':{monthly:0n,other:0n},'55':{monthly:0n,other:0n}});
 const amounts=new Map(flat().map(item=>[item.key,cell()])),unmapped=new Map(),people={'42':new Set(),'55':new Set()};
 let noJurisdiction=0,total996=0n,total990=0n;
 const byCode=new Map(flat().flatMap(item=>item.codes.map(code=>[code,item.key])));
 const others=source.types.filter(type=>type!=='monthly');
 for(const person of source.people){
  if(!['42','55'].includes(person.jurisdiction)){noJurisdiction++;continue;}
  people[person.jurisdiction].add(person.contractId);
  total996+=ownManualTotal(person,'996');total990+=ownManualTotal(person,'990');
  for(const [bucket,types]of [['monthly',['monthly']],['other',others]]){
   if(!types.length||!ownManualHasType(person,types))continue;
   for(const nature of ['deduction','employer_contribution'])for(const [code,value]of ownManualConcepts(person,types,nature)){
    if(!mapped.has(code)){unmapped.set(code,(unmapped.get(code)??0n)+value);continue;}
    amounts.get(byCode.get(code))[person.jurisdiction][bucket]+=value;
   }
  }
 }
 need(noJurisdiction===0,'Hay '+noJurisdiction+' legajos sin jurisdicción: la planilla de Cajas no se puede repartir.');
 const fees=new Map((canon?.entities??[]).map(entity=>[entity.key,entity.totalCents]));
 const build=item=>{const a=amounts.get(item.key),fee=item.fee?fees.get(item.fee)??0n:0n;
  return {key:item.key,label:item.label,codesLabel:item.codesLabel,dest:item.dest,optional:item.optional===true,j42:a['42'].monthly,j42Other:a['42'].other,j55:a['55'].monthly,j55Other:a['55'].other,total:a['42'].monthly+a['42'].other+a['55'].monthly+a['55'].other,feeCents:fee};};
 const rows=CAJAS_ROWS.map(item=>item.children?{key:item.key,label:item.label,codesLabel:item.codesLabel,children:item.children.map(build).filter(child=>!child.optional||child.total!==0n)}:build(item));
 const leaves=rows.flatMap(item=>item.children??[item]),sum=key=>leaves.reduce((total,item)=>total+item[key],0n);
 const grand=sum('total'),unmappedList=[...unmapped].sort((a,b)=>Number(a[0])-Number(b[0])).map(([code,value])=>({code,cents:value}));
 const problems=unmappedList.map(item=>'El concepto '+item.code+' tiene '+manualPesos(item.cents)+' retenidos o aportados y no está en ninguna fila de la planilla.');
 for(const leaf of leaves)if(leaf.feeCents!==0n&&leaf.feeCents>leaf.j42+leaf.j42Other)problems.push('El canon de «'+leaf.label+'» ('+manualPesos(leaf.feeCents)+') supera lo retenido en la jurisdicción 42 ('+manualPesos(leaf.j42+leaf.j42Other)+'): el depósito quedaría negativo.');
 return freeze({period:source.period,rows,agents:{'42':people['42'].size,'55':people['55'].size},
  totals:{j42:sum('j42'),j42Other:sum('j42Other'),j55:sum('j55'),j55Other:sum('j55Other'),total:grand,fee:sum('feeCents')},
  control:{retentionsCents:total996,contributionsCents:total990,differenceCents:grand+unmappedList.reduce((s,u)=>s+u.cents,0n)-total996-total990},
  unmapped:unmappedList,problems,hasCanon:canon!==null,canExport:problems.length===0});
}

/**
 * Libros de Cajas: «…- JUR.42.xlsx» (hojas GENERAL y JUR.42) y «…- JUR.55.xlsx» (hoja JUR.55).
 * `accounts`: {clave de fila: {account, bank}} con la cuenta contable y el banco o forma de pago, que carga la oficina.
 */
export function cajasWorkbooks(month,accounts={}){
 need(month?.canExport===true,'La planilla de Cajas no se genera: '+(month?.problems?.[0]??'calculá el mes primero.'));
 const title=manualMonthTitle(month.period).replace(' DE ',' '),info=key=>({account:String(accounts[key]?.account??''),bank:String(accounts[key]?.bank??'')});
 const head=value=>({s:value,header:true});
 function sheet(scope){
  // scope: 'general' | '42' | '55'. Columnas de importes según la hoja.
  const general=scope==='general',columns=general?[['JUR. 42','j42'],['SUPLEMENTARIAS JUR. 42','j42Other'],['SUPLEMENTARIAS JUR. 55','j55Other'],['JUR. 55','j55']]:scope==='42'?[['JUR. 42','j42'],['SUPLEMENTARIAS JUR. 42','j42Other']]:[['JUR. 55','j55'],['SUPLEMENTARIAS JUR. 55','j55Other']];
  const first=3,last=first+columns.length-1,L=i=>String.fromCharCode(65+i),totalCol=last+1,feeCol=last+2,depositCol=last+3,bankCol=last+4,copartCol=last+5;
  const rows=[[text('CAJAS ASISTENCIALES'+(general?'':' · JURISDICCIÓN '+scope),true)],[text(title,true)],
   [head('CUENTA \nCONTABLE'),head('CODIGOS'),head('CONCEPTO'),...columns.map(([label])=>head(label)),head('TOTAL'),head('IMPORTE \nA RETENER POR EL PROCESAM.'),head('TOTAL \nA DEPOSITAR'),head('BANCO'),head('RETENIDO EN LA COOPARTICIPACION')]];
  const totals={amount:columns.map(()=>0n),total:0n,fee:0n,deposit:0n,copart:0n},leafRows=[];
  const jurisdictions=general?['42','55']:[scope];
  const line=(item,child)=>{
   const r=rows.length+1,values=columns.map(([,key])=>item[key]),total=values.reduce((a,b)=>a+b,0n);
   // El canon se descuenta sólo en la jurisdicción 42 (y por lo tanto también en la hoja general).
   const fee=scope==='55'?0n:item.feeCents;
   let deposit=0n,copart=0n;
   for(const j of jurisdictions){const amount=j==='42'?item.j42+item.j42Other:item.j55+item.j55Other;if(item.dest[j]===D)deposit+=amount;else if(item.dest[j]===C)copart+=amount;}
   const hasDeposit=jurisdictions.some(j=>item.dest[j]===D),hasCopart=jurisdictions.some(j=>item.dest[j]===C);
   deposit-=fee;
   const meta=info(item.key),cells=[child?null:text(meta.account),text(child?item.label:item.codesLabel),child?null:text(item.label),...values.map(v=>money(v)),formula('SUM('+L(first)+r+':'+L(last)+r+')',total),fee?money(-fee):null,hasDeposit?money(deposit):null,text(meta.bank),hasCopart?money(copart):null];
   rows.push(cells);leafRows.push(r);
   values.forEach((v,i)=>totals.amount[i]+=v);totals.total+=total;totals.fee+=fee;totals.deposit+=hasDeposit?deposit:0n;totals.copart+=copart;
   return {r,values,total,fee,deposit:hasDeposit?deposit:0n,copart};
  };
  for(const item of month.rows){
   if(!item.children){line(item,false);continue;}
   const groupRow=rows.length+1,meta=info(item.key);rows.push(null);
   const parts=item.children.map(child=>line(child,true)),a=groupRow+1,b=groupRow+parts.length,sumOf=key=>parts.reduce((s,p)=>s+p[key],0n);
   rows[groupRow-1]=[text(meta.account),text(item.codesLabel),text(item.label,true),...columns.map((_,i)=>parts.length?formula('SUM('+L(first+i)+a+':'+L(first+i)+b+')',parts.reduce((s,p)=>s+p.values[i],0n),true):money(0n,true)),
    parts.length?formula('SUM('+L(totalCol)+a+':'+L(totalCol)+b+')',sumOf('total'),true):money(0n,true),parts.length?formula('SUM('+L(feeCol)+a+':'+L(feeCol)+b+')',-sumOf('fee'),true):null,parts.length?formula('SUM('+L(depositCol)+a+':'+L(depositCol)+b+')',sumOf('deposit'),true):null,text(meta.bank),null];
  }
  const t=rows.length+1,pick=col=>leafRows.map(r=>L(col)+r).join('+');
  rows.push([text('TOTALES',true),null,null,...columns.map((_,i)=>formula(pick(first+i),totals.amount[i],true)),formula(pick(totalCol),totals.total,true),formula(pick(feeCol),-totals.fee,true),formula(pick(depositCol),totals.deposit,true),null,formula(pick(copartCol),totals.copart,true)]);
  rows.push([text('CONTROL DE DEBITOS (a depositar + canon)',true),null,null,...columns.map(()=>null),null,null,formula(L(depositCol)+t+'-'+L(feeCol)+t,totals.deposit+totals.fee,true)]);
  if(general){
   rows.push([text('CONTROL: retenciones (996) + contribuciones (990) de los cierres',true),null,null,...columns.map(()=>null),money(month.control.retentionsCents+month.control.contributionsCents,true)]);
   rows.push([text('DIFERENCIA (debe ser cero)',true),null,null,...columns.map(()=>null),formula(L(totalCol)+t+'-'+L(totalCol)+(t+2),month.control.differenceCents,true)]);
  }
  if(scope!=='55'&&totals.fee!==0n)rows.push([text('NOTA 1: Por el procesamiento de novedades de Mutuales y Compañías de Seguro del mes '+title+', se deberá hacer un cheque a nombre de Tesorería por: ('+manualPesos(totals.fee)+') '+manualAmountInWords(totals.fee)+'.-')]);
  rows.push([text('Agentes liquidados: '+(general?month.agents['42']+month.agents['55']:month.agents[scope])+'. Fuente: MuniControl, liquidaciones propias cerradas.')]);
  return {name:title+'- '+(general?'GENERAL':'JUR.'+scope),rows,widths:[14,30,28,...columns.map(()=>18),18,18,18,34,20],totals};
 }
 const general=sheet('general'),j42=sheet('42'),j55=sheet('55');
 need(general.totals.total===month.totals.total&&j42.totals.total+j55.totals.total===month.totals.total&&j42.totals.deposit+j55.totals.deposit===general.totals.deposit&&j42.totals.copart+j55.totals.copart===general.totals.copart,'Las hojas de Cajas no cierran entre sí. No se generó nada.');
 const strip=({totals,...rest})=>rest,m=mm(month.period);
 return [{name:'CAJAS ASISTENCIALES '+m+'- JUR.42.xlsx',bytes:manualXlsx([strip(general),strip(j42)]),depositCents:j42.totals.deposit.toString(),copartCents:j42.totals.copart.toString()},
  {name:'CAJAS ASISTENCIALES '+m+'- JUR.55.xlsx',bytes:manualXlsx([strip(j55)]),depositCents:j55.totals.deposit.toString(),copartCents:j55.totals.copart.toString()}];
}

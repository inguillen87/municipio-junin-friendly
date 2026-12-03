// PDF de los documentos del expediente: planilla de liquidación por repartición, informe de liquidación, resumen de
// conceptos liquidados y listado por concepto. Dibuja lo que dice el modelo (`own-office-docs-model.js`) con la misma
// disposición que los documentos que la oficina imprime hoy; no suma, no redondea y no completa nada.
//
// Determinista: el mismo modelo y las mismas opciones dan los mismos bytes (no se usa la hora del equipo; la fecha
// de emisión es una opción). Un texto que la tipografía del PDF no puede dibujar, o una persona que no entra en una
// página, cortan el documento con un mensaje; nunca se recorta ni se reemplaza.
//
// Opciones de presentación (`ownOfficePresentation`), todas optativas y escritas por quien descarga:
//   expediente, folio   → se imprimen en sus casilleros; vacíos, el casillero queda en blanco para completar a mano.
//   character           → «carácter» del informe (hoy «9 MUNICIPAL»); vacío se imprime «sin dato».
//   issueDate           → fecha de emisión AAAA-MM-DD; vacía no se imprime.
//   signers             → hasta 3 firmantes {name, lines:[cargo…]}; cada uno con su renglón para firmar. Sin firmantes
//                         no hay bloque de firma. La firma ológrafa o digital la decide y la pone el municipio.
//   pageSize            → 'oficio' (como el informe actual) o 'a4'; sólo para el informe.
import {OWN_RUN_TYPES,formatOwnRunDecimal} from './own-payroll-run-workspace-model.js';
import {OWN_PDF_MUTED as MUTED,OWN_PDF_STRONG as STRONG,OWN_PDF_TINT as TINT,ownPdfDocument} from './own-payroll-pdf-kit.js';
import {OWN_OFFICE_ABSENT} from './own-office-docs-model.js';

const UNSUPPORTED='El PDF no admite un carácter de un nombre o descripción original. Usá la descarga en Excel; no se reemplazó ni se omitió texto.';
const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_OFFICE_PDF_INVALID'});};
const MONTHS=['ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO','JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'];
export const OWN_OFFICE_PAGES=Object.freeze({a4:[595,842],oficio:[612,1008],a4Landscape:[842,595]});
export const OWN_OFFICE_MAX_PAGES=8000;
/** «AGOSTO - 2026», como lo escriben la planilla y el informe. */
export const ownOfficePeriodText=period=>{const m=/^(\d{4})-(\d{2})$/.exec(period);return m?MONTHS[+m[2]-1]+' - '+m[1]:String(period);};
const dateText=value=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value??'');return m?`${m[3]}/${m[2]}/${m[1]}`:'';};
const money=value=>formatOwnRunDecimal(value,false);
const absent=value=>value??OWN_OFFICE_ABSENT;
const jurisdictionText=code=>code==='all'?'TODAS LAS JURISDICCIONES':'JURISDICCION '+code;
const typesText=types=>types===null?'TODAS':types.map(t=>OWN_RUN_TYPES[t].toUpperCase()).join(', ');

export function ownOfficePresentation(value={}){
 const line=(v,max,what)=>{need(v===undefined||v===null||typeof v==='string'&&v.length<=max&&!/[\u0000-\u001f\u007f-\u009f<>]/.test(v),what+' es inválido o demasiado largo.');return (v??'').trim();};
 const signers=value.signers??[];
 need(Array.isArray(signers)&&signers.length<=3,'Se admiten hasta tres firmantes.');
 const pageSize=value.pageSize??'oficio';need(['oficio','a4'].includes(pageSize),'Elegí hoja oficio o A4.');
 const issueDate=line(value.issueDate,10,'La fecha de emisión');need(issueDate===''||dateText(issueDate)!=='','La fecha de emisión es inválida.');
 return Object.freeze({expediente:line(value.expediente,40,'El número de expediente'),folio:line(value.folio,20,'El folio'),character:line(value.character,60,'El carácter'),issueDate,pageSize,
  signers:Object.freeze(signers.map(s=>{need(s&&Array.isArray(s.lines??[])&&(s.lines??[]).length<=3,'Cada firmante admite hasta tres renglones de cargo.');const name=line(s.name,80,'La aclaración de firma');need(name!=='','Cada firmante necesita su aclaración (nombre).');return Object.freeze({name,lines:Object.freeze((s.lines??[]).map(l=>line(l,80,'El cargo del firmante')).filter(Boolean))});}))});
}

/** Páginas → bytes de un PDF 1.4 con las dos tipografías estándar. Igual al de recibos y planillas, con tamaño de hoja. */
export function encodeOwnOfficePages(pages,[width,height]=OWN_OFFICE_PAGES.a4){
 need(pages.length>0&&pages.length<=OWN_OFFICE_MAX_PAGES,'El documento no tiene páginas o supera la capacidad del PDF. No se descargó una parte.');
 const objects=[null,'<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'],kids=[];
 for(const page of pages){const id=objects.length,stream=page.join('\n');kids.push(id+' 0 R');objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${id+1} 0 R >>`,`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);}
 objects[2]=`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages.length} >>`;
 let out='%PDF-1.4\n';const offsets=[0];
 for(let i=1;i<objects.length;i++){offsets.push(out.length);out+=`${i} 0 obj\n${objects[i]}\nendobj\n`;}
 const start=out.length;out+=`xref\n0 ${objects.length}\n0000000000 65535 f \n`;
 for(const n of offsets.slice(1))out+=String(n).padStart(10,'0')+' 00000 n \n';
 out+=`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
 return new TextEncoder().encode(out);
}

// Casillero con rótulo a la izquierda («NRO. EXPTE», «FOLIO»): con valor lo muestra; vacío queda para completar a mano.
function labelledBox(doc,x,y,label,value,width){
 doc.put(x,y,label,7);const at=x+doc.width(label,7)+6;
 doc.box(at,y-4,width,13,{stroke:'0 0 0',weight:0.7});if(value)doc.put(at+3,y-0.5,value,doc.shrink(value,width-6,8));
}
// Bloque de firmas al pie de la hoja, de derecha a izquierda: renglón para firmar, aclaración y cargo.
const SIGN_HEIGHT=64;
function signatures(doc,presentation,right,base){
 presentation.signers.forEach((signer,index)=>{
  const center=right-78-index*170;doc.line(center-70,base+38,center+70,base+38,'0 0 0',0.5);
  const put=(text,y,size,bold=false)=>{const s=doc.shrink(text,150,size,bold);doc.put(center-doc.width(text,s,bold)/2,y,text,s,bold);};
  put(signer.name,base+29,7.5);signer.lines.forEach((line,i)=>put(line,base+20-i*8.5,7));
 });
}
function footers(doc,model,left,right,note='Documento de MuniControl sobre cierres propios.'){
 for(const i of doc.pages.keys()){doc.select(i);doc.put(left,20,note+' '+model.coverage,6.5,!model.complete,MUTED);doc.right(right,20,'Página '+(i+1)+' de '+doc.pages.length,7);}
}

// ───────────────────────── 1. Planilla de liquidación de sueldos ─────────────────────────
const PL={L:30,R:565,info:[30,166],earn:[169,322],ded:[325,472],totalRight:519,size:6.6,lead:8.4};
/** Páginas de una o varias hojas de la planilla (cada hoja empieza en página nueva). Sólo dibuja. */
export function ownOfficePlanillaPages(model,presentationValue={},sheets=model.sheets){
 need(model?.kind==='planilla'&&sheets.length>0,'No hay liquidaciones en el alcance elegido. No se generó una planilla vacía.');
 const presentation=ownOfficePresentation(presentationValue),{L,R,info,earn,ded,totalRight,size,lead}=PL;
 const bottom=34+(presentation.signers.length?SIGN_HEIGHT:0);let sheet=null;
 const doc=ownPdfDocument({unsupported:UNSUPPORTED,bottom,top:812,header(doc){
  need(doc.pages.length<=OWN_OFFICE_MAX_PAGES,'La planilla supera la capacidad del PDF. No se descargó una parte.');
  doc.put(126,doc.y,'PLANILLA DE LIQUIDACION DE SUELDOS',11,true);doc.put(372,doc.y+1,ownOfficePeriodText(sheet.period),8,true);
  doc.right(R,doc.y+1,'LIQUIDACION '+OWN_RUN_TYPES[sheet.type].toUpperCase(),8,true);doc.y-=22;
  const issuer=model.issuer.name.toUpperCase();doc.put(150,doc.y,issuer,doc.shrink(issuer,215,8.5));
  labelledBox(doc,376,doc.y,'NRO. EXPTE',presentation.expediente,78);labelledBox(doc,505,doc.y,'FOLIO',presentation.folio,37);doc.y-=21;
  doc.put(L,doc.y,'REPARTICION',7.5);const name=sheet.departmentCode.padStart(2,'0')+'   '+(sheet.departmentName?.toUpperCase()??'('+OWN_OFFICE_ABSENT+' de nombre en el catálogo)');
  doc.put(L+62,doc.y,name,doc.shrink(name,290,8,true),true);doc.right(R,doc.y,jurisdictionText(sheet.jurisdiction),8,true);doc.y-=13;
  doc.line(L,doc.y+8,R,doc.y+8,STRONG,0.6);
  doc.put(info[0],doc.y,'Documento',7,true);doc.put(info[0]+62,doc.y,'Nombre',7,true);
  for(const [x0,x1,title]of [[...earn,'HABERES'],[...ded,'DESCUENTOS']]){doc.put((x0+x1)/2-doc.width(title,7,true)/2,doc.y,title,7,true);doc.put(x0,doc.y-9,'COD',6,true);doc.right(x1-2,doc.y-9,'IMPORTE',6,true);}
  doc.right(totalRight,doc.y,'TOTALES',7,true);doc.right(totalRight,doc.y-9,'HAB / DTO',7,true);doc.right(R,doc.y,'NETO A',7,true);doc.right(R,doc.y-9,'COBRAR',7,true);
  doc.y-=13;doc.line(L,doc.y,R,doc.y,STRONG,0.6);doc.y-=11;
 }});
 const bodyHeight=()=>812-22-21-13-13-11-bottom;
 const rows=(list,[x0,x1])=>list.map(c=>{const amount=money(c.amount),label=doc.fit(c.label,x1-x0-22-Math.max(34,doc.width(amount,size)+6),size);return {code:c.code,label,amount,height:label.length*lead};});
 const column=(items,[x0,x1],top)=>{let y=top;for(const row of items){doc.right(x0+16,y,row.code,doc.shrink(row.code,16,size));row.label.forEach((part,i)=>doc.put(x0+20,y-i*lead,part,size));doc.right(x1-2,y,row.amount,size);y-=row.height;}};
 for(sheet of sheets){
  doc.page();
  for(const one of sheet.people)try{
   const width=info[1]-info[0],f=one.facts,left=[
    ...doc.fit('DNI '+one.dni+'   '+one.name,width,size+0.4,true).map(t=>[t,size+0.4,true]),
    ...doc.fit('Legajo '+one.employeeNumber+' · Convenio '+one.agreementCode,width,size-0.6).map(t=>[t,size-0.6,false]),
    ['Días trabajados: '+absent(f.workedDays),size-0.6,false],
    ...doc.fit('Clase: '+absent(f.category),width,size-0.6).map(t=>[t,size-0.6,false]),
    ...doc.fit('Est. presup. cargo: '+absent(f.positionStructure),width,size-0.6).map(t=>[t,size-0.6,false]),
    ...doc.fit('Cuenta: '+absent(f.account),width,size-0.6).map(t=>[t,size-0.6,false])];
   const earnings=rows(one.earnings,earn),deductions=rows(one.deductions,ded),tall=items=>items.reduce((n,r)=>n+r.height,0);
   const differs=one.grossDifference.replace(/[-0.]/g,'')!==''||one.deductionDifference.replace(/[-0.]/g,'')!=='';
   const height=Math.max(left.length*lead,tall(earnings),tall(deductions),(differs?4:2)*lead)+13;
   need(height<=bodyHeight(),'El legajo '+one.employeeNumber+' tiene más conceptos de los que entran en una página de la planilla. No se recortó: usá la descarga en Excel.');
   // La persona va entera en una página: si no entra en lo que queda, pasa a la siguiente.
   doc.ensure(height);const top=doc.y;
   left.forEach(([text,s,bold],i)=>doc.put(info[0],top-i*lead,text,s,bold));
   column(earnings,earn,top);column(deductions,ded,top);
   doc.right(totalRight,top,money(one.gross),size);doc.right(totalRight,top-lead,money(one.deduction),size);doc.right(R,top,money(one.net),size,true);
   // El total es el del cierre; si no coincide con la suma de los renglones impresos, se dice cuánto.
   if(differs){doc.right(R,top-2*lead,'Dif. cierre − renglones:',size-1.2,false,MUTED);doc.right(R,top-3*lead,'hab. '+money(one.grossDifference)+' · dto. '+money(one.deductionDifference),size-1.2,false,MUTED);}
   doc.y=top-height;
  }catch(error){
   // El aviso dice de quién es el texto que el PDF no puede dibujar.
   if(error?.code==='OWN_PDF_UNSUPPORTED_CHARACTER')throw Object.assign(Error('Legajo '+one.employeeNumber+' ('+sheet.title+'): '+error.message),{code:error.code});
   throw error;
  }
  doc.ensure(58);doc.y-=4;doc.line(330,doc.y+9,R,doc.y+9,'0 0 0',0.7);
  for(const [label,value]of [['Total Haberes:',sheet.totals.gross],['Total Descuentos:',sheet.totals.deduction],['Total Neto A Pagar',sheet.totals.net]]){doc.put(380,doc.y,label,8.5);doc.right(R,doc.y,money(value),8.5,true);doc.y-=11.5;}
  doc.put(L,doc.y+23,'Cantidad de liquidaciones: '+sheet.count,7.5);
  doc.put(L,doc.y+13,'Fecha de pago declarada: '+(dateText(model.paymentDate)||OWN_OFFICE_ABSENT)+(presentation.issueDate?' · Emitida el '+dateText(presentation.issueDate):''),7,false,MUTED);
 }
 for(const i of doc.pages.keys()){doc.select(i);signatures(doc,presentation,R,30);}
 footers(doc,model,L,R);
 return doc.pages;
}

// ───────────────────────── 2. Informe de liquidación ─────────────────────────
/** Una hoja por repartición (y, si se pidió, el total de la jurisdicción). Sólo dibuja. */
export function ownOfficeInformePages(model,presentationValue={},sheets=model.sheets){
 need(model?.kind==='informe'&&sheets.length>0,'No hay liquidaciones en el alcance elegido. No se generó un informe vacío.');
 const presentation=ownOfficePresentation(presentationValue),[pageWidth,pageHeight]=OWN_OFFICE_PAGES[presentation.pageSize],L=62,R=pageWidth-62,W=R-L;
 const bottom=40+(presentation.signers.length?SIGN_HEIGHT:0);let sheet=null,continued=false;
 const doc=ownPdfDocument({unsupported:UNSUPPORTED,bottom,top:pageHeight-40,header(doc){
  const issuer=model.issuer.name.toUpperCase();doc.put(L,doc.y,issuer,doc.shrink(issuer,W,8.5));doc.y-=18;
  const title='INFORME DE LIQUIDACION DEL MES';doc.put(L+150,doc.y,title,9,true);doc.put(L+150+doc.width(title,9,true)+24,doc.y,ownOfficePeriodText(sheet.period),9,true);doc.y-=24;
  if(continued){doc.put(L,doc.y,sheet.title+' · continuación',8,false,MUTED);doc.y-=18;return;}
  const top=doc.y,row=14,table=[['TIPO DE LIQUIDACION','',OWN_RUN_TYPES[sheet.type].toUpperCase()],['CARACTER','',presentation.character||OWN_OFFICE_ABSENT],['JURISDICCION',sheet.jurisdiction,issuer],
   ['REPARTICION',sheet.departmentCode??'',sheet.departmentCode===null?'TODAS':(sheet.departmentName?.toUpperCase()??'('+OWN_OFFICE_ABSENT+' de nombre en el catálogo)')],['CONVENIO','','TODOS']];
  table.forEach(([label,code,value],i)=>{const y=top-i*row;doc.put(L,y-9.5,label,7);doc.box(L+118,y-row,34,row,{stroke:'0 0 0',weight:0.5});doc.box(L+152,y-row,W-152-110,row,{stroke:'0 0 0',weight:0.5});
   if(code)doc.put(L+118+17-doc.width(code,7.5)/2,y-9.5,code,7.5);doc.put(L+158,y-9.5,value,doc.shrink(value,W-152-122,7.5));});
  for(const [label,value,y]of [['NRO. EXPTE',presentation.expediente,top-9],['FOLIO',presentation.folio,top-29]]){doc.put(R-98,y,label,6.5);doc.box(R-52,y-4,52,13,{stroke:'0 0 0',weight:0.7});if(value)doc.put(R-49,y-0.5,value,doc.shrink(value,46,8));}
  if(presentation.issueDate)doc.put(R-98,top-52,dateText(presentation.issueDate),9);
  doc.y=top-table.length*row-16;
 }});
 const pair=(label,value,{bold=false,sign=true,indent=10}={})=>{doc.ensure(12);doc.put(L+indent,doc.y,label,doc.shrink(label,W-170,8.5,bold),bold);if(sign)doc.put(R-150,doc.y,'$',8.5,bold);doc.right(R-14,doc.y,value,8.5,bold);doc.y-=12;};
 const section=title=>{doc.ensure(40);doc.y-=14;doc.box(L,doc.y-4,W,14,{stroke:'0 0 0',weight:0.7});doc.put(L+10,doc.y,title,8.5,true);doc.y-=18;};
 const boxed=(label,value)=>{doc.ensure(18);doc.box(L,doc.y-4,W,14,{stroke:'0 0 0',weight:0.7});doc.put(L+10,doc.y,label,8.5,true);doc.right(R-14,doc.y,value,8.5,true);doc.y-=18;};
 for(sheet of sheets){
  continued=false;doc.page();continued=true;
  for(const [label,value]of [['CANTIDAD DE LIQUIDACIONES',sheet.count],['CANTIDAD DE LIQUIDACIONES QUE PERCIBEN SALARIO FAMILIAR',sheet.familyCount]]){doc.put(L,doc.y,label,7);doc.box(R-110,doc.y-4,110,13,{stroke:'0 0 0',weight:0.5});doc.put(R-104,doc.y-0.5,String(value),8);doc.y-=13;}
  section('HABERES');pair('REMUNERATIVOS',money(sheet.remunerative),{indent:0});pair('NO REMUNERATIVOS',money(sheet.nonRemunerative),{indent:0});pair('SALARIO FAMILIAR',money(sheet.family),{indent:0});
  doc.y-=4;boxed('TOTAL DE HABERES LIQUIDADOS',money(sheet.gross));
  section('RETENCIONES');for(const line of sheet.retentions)pair(line.label,money(line.amount));
  if(!sheet.retentions.length)pair('Sin retenciones en esta liquidación','',{sign:false});
  doc.y-=2;boxed('TOTAL RETENCIONES','$  '+money(sheet.deduction));
  section('CONTRIBUCIONES');for(const line of sheet.contributions)pair(line.label,money(line.amount));
  if(!sheet.contributions.length)pair('Sin contribuciones en esta liquidación','',{sign:false});
  doc.y-=2;boxed('TOTAL CONTRIBUCIONES','$  '+money(sheet.employer));
  doc.ensure(64);doc.y-=18;boxed('NETO A PAGAR',money(sheet.net));boxed('COSTO SALARIAL',money(sheet.cost));
  const d=sheet.closeDifferences,nonZero=Object.entries(d).filter(([,v])=>v.replace(/[-0.]/g,'')!=='');
  if(nonZero.length){
   const names={gross:'haberes',deduction:'retenciones',employer:'contribuciones',net:'neto'};
   const text='Los importes de este informe son la suma de los renglones liquidados. Los totales guardados en el cierre difieren en: '+nonZero.map(([k,v])=>names[k]+' '+money(v)).join(' · ')+' (cierre menos renglones).';
   const parts=doc.fit(text,W,7);doc.ensure(parts.length*9+6);doc.y-=4;for(const part of parts){doc.put(L,doc.y,part,7,false,MUTED);doc.y-=9;}
  }
 }
 for(const i of doc.pages.keys()){doc.select(i);signatures(doc,presentation,R,34);}
 footers(doc,model,L,R);
 return doc.pages;
}

// ───────────────────────── Tablas (resumen y listado) ─────────────────────────
// Tabla de renglones con columnas fijas: los textos largos bajan de renglón, los importes van contra el borde derecho,
// y el encabezado se repite en cada página.
function table(doc,columns,cells,{size=7.2,lead=9,bold=false,fill=null}={}){
 const parts=cells.map((value,i)=>value===null||value===undefined||value===''?[]:columns[i].wrap?doc.fit(String(value),columns[i].w-6,size,bold):[String(value)]);
 const height=Math.max(1,...parts.map(p=>p.length))*lead+3;doc.ensure(height);
 if(fill)doc.box(columns[0].x,doc.y-height+lead-1.5,columns.at(-1).x+columns.at(-1).w-columns[0].x,height,{fill,stroke:null});
 parts.forEach((list,i)=>{const c=columns[i];list.forEach((part,j)=>{const s=c.wrap?size:doc.shrink(part,c.w-6,size,bold);if(c.right)doc.right(c.x+c.w-3,doc.y-j*lead,part,s,bold);else doc.put(c.x+3,doc.y-j*lead,part,s,bold);});});
 doc.y-=height;
}
function tableHead(doc,columns,L,R){
 doc.box(L,doc.y-14,R-L,22,{fill:TINT,stroke:null});doc.line(L,doc.y+8,R,doc.y+8,STRONG,0.7);
 for(const c of columns){const lines=c.title.split('\n');lines.forEach((t,i)=>{if(c.right)doc.right(c.x+c.w-3,doc.y-i*8.5,t,6.8,true);else doc.put(c.x+3,doc.y-i*8.5,t,6.8,true);});}
 doc.y-=14;doc.line(L,doc.y,R,doc.y,STRONG,0.7);doc.y-=11;
}
const layout=(L,list)=>{let x=L;return list.map(([title,w,options={}])=>{const c={title,x,w,...options};x+=w;return c;});};

// ───────────────────────── 3a. Resumen de conceptos liquidados ─────────────────────────
export function ownOfficeSummaryPages(model,presentationValue={}){
 need(model?.kind==='resumen'&&model.count>0,'No hay liquidaciones en el alcance elegido. No se generó un resumen vacío.');
 const presentation=ownOfficePresentation(presentationValue),L=30,R=812,period=model.periods.map(ownOfficePeriodText).join(', ');
 const columns=layout(L,[['Repartición',70,{wrap:true}],['Concepto',38,{right:true}],['Descripción',170,{wrap:true}],['Ocurrencia',46,{right:true}],['Cantidad',58,{right:true}],['Haberes\nc/ret.',80,{right:true}],['Haberes\ns/ret.',80,{right:true}],['Asignaciones\nfamiliares',80,{right:true}],['Retenciones',80,{right:true}],['Contribuciones',80,{right:true}]]);
 let first=true;
 const doc=ownPdfDocument({unsupported:UNSUPPORTED,bottom:36+(presentation.signers.length?SIGN_HEIGHT:0),top:560,header(doc){
  const issuer=model.issuer.name.toUpperCase();doc.put(L,doc.y,issuer,doc.shrink(issuer,400,9,true),true);doc.right(R,doc.y,'RESUMEN DE CONCEPTOS LIQUIDADOS',11,true);doc.y-=16;
  if(first){
   const facts=[['Período',period],['Tipo de liquidación',typesText(model.scope.types)],['Jurisdicción',model.scope.jurisdiction==='all'?'TODAS':model.scope.jurisdiction],['Convenio','TODOS'],['Repartición','TODAS'],['Agrupado por',model.groupBy==='department'?'REPARTICION':'CONCEPTO'],['Liquidaciones',String(model.count)]];
   let x=L;for(const [label,value]of facts){doc.put(x,doc.y,label,6.5,false,MUTED);doc.put(x,doc.y-10,value,doc.shrink(value,104,8,true),true);x+=112;}
   doc.y-=14;if(presentation.expediente||presentation.folio||presentation.issueDate){doc.put(L,doc.y-6,[presentation.expediente&&'Expediente '+presentation.expediente,presentation.folio&&'Folio '+presentation.folio,presentation.issueDate&&'Emitido el '+dateText(presentation.issueDate)].filter(Boolean).join(' · '),7.5);doc.y-=10;}
   doc.y-=10;
  }else doc.y-=4;
  first=false;tableHead(doc,columns,L,R);
 }});
 doc.page();
 const cell=row=>[row.department===null?'TODOS':row.department.padStart(2,'0')+(row.departmentName?' '+row.departmentName:''),row.code,row.label,String(row.occurrences),row.quantity??'',...['withRetention','withoutRetention','family','retentions','contributions'].map(k=>row[k]===null?'':money(row[k]))];
 for(const row of model.rows)table(doc,columns,cell(row));
 doc.ensure(52);doc.line(L,doc.y+7,R,doc.y+7,STRONG,0.7);
 table(doc,columns,['','','TOTALES:',String(model.occurrences),'',...['withRetention','withoutRetention','family','retentions','contributions'].map(k=>money(model.totals[k]))],{bold:true});
 doc.y-=4;for(const [label,value]of [['Haberes − Retenciones:',model.earningsMinusRetentions],['Haberes + Contribuciones:',model.earningsPlusContributions]]){doc.put(columns[2].x+3,doc.y,label,8.5,true);doc.right(columns[5].x+columns[5].w-3,doc.y,money(value),8.5,true);doc.y-=12;}
 const nonZero=Object.entries(model.differences).filter(([,v])=>v.replace(/[-0.]/g,'')!=='');
 if(nonZero.length){const names={gross:'haberes',deduction:'retenciones',employer:'contribuciones'};const parts=doc.fit('Este resumen suma los renglones liquidados. Los totales guardados en los cierres difieren en: '+nonZero.map(([k,v])=>names[k]+' '+money(v)).join(' · ')+' (cierre menos renglones).',R-L,7);doc.ensure(parts.length*9+4);for(const part of parts){doc.put(L,doc.y,part,7,false,MUTED);doc.y-=9;}}
 for(const i of doc.pages.keys()){doc.select(i);signatures(doc,presentation,R,30);}
 footers(doc,model,L,R);
 return doc.pages;
}

// ───────────────────────── 3b. Listado por concepto ─────────────────────────
export function ownOfficeListingPages(model,presentationValue={}){
 need(model?.kind==='listado','El listado es inválido.');need(model.count>0,'Nadie tiene '+(model.codes.length===1?'el concepto '+model.codes[0]:'esos conceptos')+' en el alcance elegido. No se generó un listado vacío.');
 const presentation=ownOfficePresentation(presentationValue),L=30,R=565;
 const columns=layout(L,[['Convenio',70,{wrap:true}],['Legajo',36,{right:true}],['Apellido y nombre',128,{wrap:true}],['Documento',50,{right:true}],['Liquidación',50,{wrap:true}],['Concepto',34,{right:true}],['Detalle',82,{wrap:true}],['Cantidad',30,{right:true}],['Importe',55,{right:true}]]);
 let first=true;
 const doc=ownPdfDocument({unsupported:UNSUPPORTED,bottom:36+(presentation.signers.length?SIGN_HEIGHT:0),top:806,header(doc){
  const issuer=model.issuer.name.toUpperCase();doc.put(L,doc.y,issuer,doc.shrink(issuer,330,9,true),true);doc.right(R,doc.y,'LIQUIDACIONES POR CONCEPTO',11,true);doc.y-=16;
  if(first){
   const concepts=model.perCode.map(c=>c.code+(c.label?' '+c.label:'')).join(' · ');
   for(const part of doc.fit('Concepto: '+concepts,R-L,8.5,true)){doc.put(L,doc.y,part,8.5,true);doc.y-=11;}
   doc.put(L,doc.y,['Período '+model.periods.map(ownOfficePeriodText).join(', '),'Tipo de liquidación: '+typesText(model.scope.types),jurisdictionText(model.scope.jurisdiction),presentation.expediente&&'Expediente '+presentation.expediente,presentation.folio&&'Folio '+presentation.folio,presentation.issueDate&&'Emitido el '+dateText(presentation.issueDate)].filter(Boolean).join(' · '),7.5);doc.y-=18;
  }else doc.y-=4;
  first=false;tableHead(doc,columns,L,R);
 }});
 doc.page();
 for(const row of model.rows)table(doc,columns,[row.agreementCode+(row.agreementName?' '+row.agreementName:''),row.employeeNumber,row.name,row.dni,OWN_RUN_TYPES[row.type],row.code,row.label,row.quantity??'',money(row.amount)]);
 doc.ensure(18+model.perCode.length*11);doc.line(L,doc.y+7,R,doc.y+7,STRONG,0.7);
 if(model.perCode.length>1)for(const c of model.perCode)table(doc,columns,['','','Subtotal concepto '+c.code+' ('+c.count+')','','','','','',money(c.total)],{bold:true});
 table(doc,columns,['','','TOTAL ('+model.count+(model.count===1?' fila)':' filas)'),'','','','','',money(model.total)],{bold:true,size:8});
 for(const i of doc.pages.keys()){doc.select(i);signatures(doc,presentation,R,30);}
 footers(doc,model,L,R);
 return doc.pages;
}

/** Bytes del PDF de cada documento. */
export const ownOfficePlanillaPdf=(model,presentation,sheets)=>encodeOwnOfficePages(ownOfficePlanillaPages(model,presentation,sheets),OWN_OFFICE_PAGES.a4);
export const ownOfficeInformePdf=(model,presentation,sheets)=>encodeOwnOfficePages(ownOfficeInformePages(model,presentation,sheets),OWN_OFFICE_PAGES[ownOfficePresentation(presentation).pageSize]);
export const ownOfficeSummaryPdf=(model,presentation)=>encodeOwnOfficePages(ownOfficeSummaryPages(model,presentation),OWN_OFFICE_PAGES.a4Landscape);
export const ownOfficeListingPdf=(model,presentation)=>encodeOwnOfficePages(ownOfficeListingPages(model,presentation),OWN_OFFICE_PAGES.a4);

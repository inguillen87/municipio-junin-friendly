import {encodePayrollPages} from './payroll-detail-export.js';
import {ownReceiptBatch,ownReceiptSelf,ownReceiptSnapshot,ownReceiptType,verifiedOwnReceiptSelf,verifiedOwnReceiptSnapshot,ownReceiptVerifyHash} from './own-payroll-receipt-model.js';
import {OWN_RUN_NATURES,formatOwnRunDecimal} from './own-payroll-run-workspace-model.js';
import {OWN_PDF_INK as INK,OWN_PDF_MUTED as MUTED,OWN_PDF_STRONG as STRONG,OWN_PDF_TINT as TINT,OWN_PDF_QUANTITY_GAP,ownPdfDateText,ownPdfDocument,ownPdfPeriodText,ownPdfTaxIdText,ownPdfText} from './own-payroll-pdf-kit.js';
import {OWN_RECEIPT_DECLARED_ACCOUNT_LABEL,ownReceiptDeclaredAccountText,ownReceiptPrintedQuantities} from './own-payroll-receipt-print-facts.js';
// Presentación del recibo: lo que se puede cambiar sin tocar un solo importe ni dato conservado. POR OMISIÓN NO CAMBIA NADA:
// el recibo sale con su sello «SIN FIRMA DIGITAL · COPIA PARA REVISIÓN», igual byte por byte que antes. Quitar o cambiar
// el sello es una decisión del municipio (firma ológrafa o digital): se hace pasando estas opciones a createOwnReceiptPdf
// desde una configuración aprobada, nunca desde un control suelto de la pantalla. Ver docs/OWN_RECEIPT_PRESENTATION.md.
//   stampText        texto del sello al pie de cada página ('' lo quita).
//   subtitle         renglón bajo «RECIBO DE HABERES» ('' lo quita).
//   paymentPlace     lugar de pago; si se informa, se imprime junto a la fecha de pago declarada.
//   signatureLines   hasta dos rótulos («Firma del empleador», «Firma del agente»): renglones para firmar al final.
//   workedDaysConceptCode  código del concepto básico: si el recibo conservó su cantidad EN DÍAS, se imprime «Días trabajados».
//   signature        firma vigente aprobada {jpeg,width,height,components,signerName,signerRole,seal}: la imprime con el sello
//                    de control. La arma ownReceiptOfficialPresentation (own-receipt-signature-model.js); nunca un control suelto.
export const OWN_RECEIPT_SIGNATURE_IMAGE='Firma';
export const OWN_RECEIPT_STAMP_DEFAULT='SIN FIRMA DIGITAL · COPIA PARA REVISIÓN',OWN_RECEIPT_SUBTITLE_DEFAULT='Recibo propio · copia para revisión';
export function ownReceiptPresentation(value={}){
 const fail=()=>{throw Error('Las opciones de presentación del recibo son inválidas.');};
 if(value===null||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(k=>!['stampText','subtitle','paymentPlace','signatureLines','workedDaysConceptCode','signature'].includes(k)))fail();
 const line=(v,fallback,max)=>{if(v===undefined)return fallback;if(typeof v!=='string'||v.length>max||v!==v.trim()||/[\u0000-\u001f\u007f-\u009f<>]/.test(v))fail();return v;};
 const signatureLines=value.signatureLines??[];
 if(!Array.isArray(signatureLines)||signatureLines.length>2||signatureLines.some(v=>typeof v!=='string'||!v.trim()||v.length>60||/[\u0000-\u001f<>]/.test(v)))fail();
 const days=value.workedDaysConceptCode??null;if(days!==null&&!(typeof days==='string'&&/^\d{1,9}$/.test(days)))fail();
 // Firma vigente aprobada (own-receipt-signature-model.js): imagen JPEG, aclaración, cargo y renglones del sello de control.
 let signature=null;
 if(value.signature!==undefined&&value.signature!==null){const g=value.signature;
  if(typeof g!=='object'||Array.isArray(g)||Object.keys(g).sort().join()!=='components,height,jpeg,seal,signerName,signerRole,width'||!(g.jpeg instanceof Uint8Array)||![1,3].includes(g.components)||![g.width,g.height].every(n=>Number.isInteger(n)&&n>=16&&n<=4000)||!Array.isArray(g.seal)||g.seal.length<1||g.seal.length>3)fail();
  signature=Object.freeze({jpeg:g.jpeg,width:g.width,height:g.height,components:g.components,signerName:line(g.signerName,'',120),signerRole:line(g.signerRole,'',120),seal:Object.freeze(g.seal.map(v=>line(v,'',160)))});
  if(!signature.signerName||!signature.signerRole||signature.seal.some(v=>!v))fail();}
 return Object.freeze({stampText:line(value.stampText,OWN_RECEIPT_STAMP_DEFAULT,80),subtitle:line(value.subtitle,OWN_RECEIPT_SUBTITLE_DEFAULT,80),paymentPlace:line(value.paymentPlace,'',120),signatureLines:Object.freeze([...signatureLines]),workedDaysConceptCode:days,...(signature?{signature}:{})});
}
const UNSUPPORTED='El PDF no admite un carácter de la identidad o etiqueta original. No se reemplazó ni omitió el recibo.';
// Width in points of a text as the receipt draws it; a character the PDF cannot draw is rejected, never replaced.
export const ownReceiptTextWidth=ownPdfText(UNSUPPORTED).width;
// One page for an ordinary receipt, laid out the way payroll staff already read one: employer and period on top, the net in its own
// box, earnings on the left and deductions on the right, each with its total. Employer contributions and technical values go in a
// separate informative block, so nothing is hidden and nothing that is not pay is mixed with pay. Long receipts continue on more
// pages that repeat whose they are. Every amount is the exact one of the closed liquidation; this file adds or rounds nothing.
// `options.presentation`: ver ownReceiptPresentation. Sin ella el recibo es idéntico al de siempre.
export function ownReceiptPages(record,params,source,options={}){
 try{return drawOwnReceiptPages(record,params,source,options);}
 catch(error){
  if(['OWN_PDF_UNSUPPORTED_CHARACTER','OWN_PDF_QUANTITY_OVERFLOW'].includes(error?.code))
   throw Object.assign(Error('Legajo '+record.employeeNumber+': '+error.message),{code:error.code});
  throw error;
 }
}
function drawOwnReceiptPages(record,params,source,{state='prepared',batchId='Previa sin conservar',presentation:presentationValue}={}){
 const presentation=ownReceiptPresentation(presentationValue);
 const L=38,R=557,W=R-L,MID=(L+R)/2,EDGES=[L,MID,R],HALF=MID-L;
 for(const concept of record.concepts)if(!Object.hasOwn(OWN_RUN_NATURES,concept.nature))throw Error('El recibo contiene un concepto de una naturaleza desconocida. No se omitió.');
 const type=ownReceiptType(source.type),money=value=>formatOwnRunDecimal(value),totals=record.totals,net=money(totals.net);
 // Receipt v6: frozen print facts. `printed` is null for every earlier version, whose pages stay exactly as they were.
 const facts=record.printFacts??null,printed=ownReceiptPrintedQuantities(record),ABSENT='Sin dato conservado';
 const daysUnit=presentation.workedDaysConceptCode===null||!facts?null:facts.units[record.concepts.findIndex(concept=>concept.code===presentation.workedDaysConceptCode)]?.quantity??null;
 const workedDays=daysUnit?.unit==='days'?printed.get(presentation.workedDaysConceptCode).replace(/ d$/,''):null;
 let continued=false;
 const doc=ownPdfDocument({unsupported:UNSUPPORTED,professional:!!facts,header(doc){
  // Employer on the left, kind of document on the right.
  const issuer=doc.fit(params.issuer.name,330,12,true),place=doc.fit(`CUIT ${ownPdfTaxIdText(params.issuer.taxId)} · ${params.issuer.address}`,330,8);
  issuer.forEach((part,i)=>doc.put(L,doc.y-i*14,part,12,true));
  doc.right(R,doc.y,'RECIBO DE HABERES',11,true);if(presentation.subtitle)doc.right(R,doc.y-12,presentation.subtitle,7.5,false,MUTED);
  doc.y-=(issuer.length-1)*14+12;place.forEach((part,i)=>doc.put(L,doc.y-i*10,part,8,false,MUTED));doc.y-=(place.length-1)*10+7;
  doc.line(L,doc.y,R,doc.y,STRONG,0.8);
  if(!continued){
   // Period, kind of liquidation, declared payment date and the net, where the eye lands first.
   doc.y-=8;const top=doc.y,h=34,items=[['Período',ownPdfPeriodText(source.period),160],['Liquidación',type,112],['Fecha de pago declarada',ownPdfDateText(params.paymentDate),112]];
   let x=L;for(const [label,value,w]of items){doc.box(x,top-h,w,h);doc.put(x+7,top-11,label,7,false,MUTED);doc.put(x+7,top-26,value,doc.shrink(value,w-14,10.5,true),true);x+=w;}
   doc.box(x,top-h,R-x,h,{fill:TINT,stroke:STRONG,weight:0.8});doc.put(x+7,top-11,'Neto a cobrar',7,true,MUTED);doc.right(R-7,top-27,net,doc.shrink(net,R-x-14,12.5,true),true);
   doc.y=top-h-19;
   const names=doc.fit(record.name,W-160,12,true),number='Legajo '+record.employeeNumber;
   names.forEach((part,i)=>doc.put(L,doc.y-i*15,part,12,true));doc.right(R,doc.y,number,doc.shrink(number,150,11,true),true);
   doc.y-=(names.length-1)*15+17;
   doc.cells([['CUIL',ownPdfTaxIdText(record.cuil)],['DNI',String(record.dni)],['Convenio',String(record.agreementCode)],['Repartición',String(record.departmentCode)],['Versión de la liquidación',String(record.liquidationVersion)]],L,W);
   if(facts){
    // Employment facts as frozen with this liquidation. A fact that was not conserved is said so; it is never completed from today's file.
    const c=facts.classification,category=[c.categoryCode,c.categoryLabel].filter(Boolean).join(' · ')||ABSENT;
    doc.y-=13;
    const wide=[['Categoría',category],['Cargo',c.jobTitle??ABSENT],['Estructura',c.positionStructure??ABSENT]].map(([label,value])=>[label,doc.fit(value,W-70-8,8.5)]);
    doc.put(L,doc.y,'Ingreso',7,false,MUTED);doc.put(L+70,doc.y,facts.employmentStartDate?ownPdfDateText(facts.employmentStartDate):ABSENT,8.5);
    for(const [label,parts]of wide){doc.y-=11;doc.put(L,doc.y,label,7,false,MUTED);parts.forEach((part,i)=>doc.put(L+70,doc.y-i*10.5,part,8.5));doc.y-=(parts.length-1)*10.5;}
    // Sólo a pedido: la cantidad en días del concepto básico, si el cálculo la produjo. Nunca se completa con 30.
    if(workedDays!==null){doc.y-=11;doc.put(L,doc.y,'Días trabajados',7,false,MUTED);doc.put(L+70,doc.y,workedDays,8.5);}
   }
   doc.y-=9;
  }else{
   doc.y-=15;const names=doc.fit(record.name,W-190,10,true),number='Legajo '+record.employeeNumber+' · continuación';
   names.forEach((part,i)=>doc.put(L,doc.y-i*12,part,10,true));doc.right(R,doc.y,number,doc.shrink(number,180,9.5,true),true);
   doc.y-=(names.length-1)*12+11;doc.put(L,doc.y,`${ownPdfPeriodText(source.period)} · ${type}`,8,false,MUTED);doc.y-=9;
  }
  continued=true;
 }});
 // The outer receipt boundary names this record for text or quantity failures in any block, including the header.
 const entry=(concept,options)=>doc.entry(concept,HALF,options);
 const group=(nature,title,options)=>{const rows=record.concepts.filter(concept=>concept.nature===nature).map(concept=>entry(concept,printed?{...options,quantity:printed.get(concept.code)??''}:options));return rows.length&&title?[{heading:title,height:12.5},...rows]:rows;};
 const mainHead=()=>{
  doc.box(L,doc.y-16,W,16,{fill:TINT,stroke:null});doc.line(L,doc.y,R,doc.y,STRONG,0.8);
  doc.put(L+6,doc.y-11.5,'HABERES',8.5,true);doc.put(MID+6,doc.y-11.5,'DESCUENTOS',8.5,true);doc.y-=16;
  for(const [x0,x1]of [[L,MID],[MID,R]]){doc.put(x0+6,doc.y-9.5,'Cód.',7,false,MUTED);doc.put(x0+38,doc.y-9.5,'Concepto',7,false,MUTED);if(printed)doc.right(x1-6-62-OWN_PDF_QUANTITY_GAP,doc.y-9.5,'Cant.',7,false,MUTED);doc.right(x1-6,doc.y-9.5,'Importe ($)',7,false,MUTED);}
  doc.y-=13;doc.line(L,doc.y,R,doc.y);doc.y-=3;
 };
 const infoHead=()=>{
  doc.box(L,doc.y-14,W,14,{fill:TINT,stroke:null});doc.line(L,doc.y,R,doc.y);
  doc.put(L+6,doc.y-10,'APORTES PATRONALES · a cargo del empleador',7.5,true,MUTED);doc.put(MID+6,doc.y-10,'VALORES TÉCNICOS · no suman ni restan',7.5,true,MUTED);doc.y-=17;
 };
 doc.page();
 const earnings=[...group('remuneration','Remunerativos'),...group('non_remuneration','No remunerativos')],deductions=group('deduction',null);
 doc.columns(earnings.length?earnings:[{note:'Sin haberes en esta liquidación.',height:14}],deductions.length?deductions:[{note:'Sin descuentos en esta liquidación.',height:14}],EDGES,{head:mainHead,headHeight:32});
 // Column totals, the exact totals of the closed liquidation and the net stay together on one page.
 doc.ensure(108);
 doc.box(L,doc.y-18,W,18,{fill:TINT});doc.line(MID,doc.y,MID,doc.y-18);
 doc.put(L+6,doc.y-12.5,'Total haberes',9,true);doc.right(MID-6,doc.y-12.5,money(totals.gross),9,true);
 doc.put(MID+6,doc.y-12.5,'Total descuentos',9,true);doc.right(R-6,doc.y-12.5,money(totals.deduction),9,true);
 doc.y-=33;doc.put(L,doc.y,'Totales exactos de la liquidación cerrada',8,true,MUTED);doc.y-=13;
 doc.cells([['Remunerativos',money(totals.remuneration)],['No remunerativos',money(totals.non_remuneration)],['Bruto',money(totals.gross)],['Retenciones',money(totals.deduction)],['Aportes patronales',money(totals.employer_contribution)]],L,W,{bold:true});
 doc.y-=12;
 doc.box(L,doc.y-26,W,26,{fill:TINT,stroke:STRONG,weight:0.8});doc.put(L+8,doc.y-17.5,'Neto',12,true);doc.right(R-8,doc.y-17.5,net,doc.shrink(net,W-90,13,true),true);
 doc.y-=42;const netPage=doc.pages.length;
 // What the employer pays and the technical values of the calculation: shown, apart from pay.
 const employer=group('employer_contribution',null,{size:7.5,withSign:true}),technical=group('auxiliary',null,{size:7.5,withSign:true});
 if(employer.length||technical.length){doc.columns(employer,technical,EDGES,{head:infoHead,headHeight:17});doc.y-=5;}else doc.y+=9;
 // State and origin of the document, kept together so a page never starts with a stray line.
 const notes=[
  ...(record.totalReconciliation?[[`Neto de renglones: ${money(record.lineTotals.net)} · Conciliación: ${money(record.totalReconciliation.netDifferenceFromLines)} · Neto oficial: ${net}`,false,MUTED],['La conciliación conserva la diferencia del cierre; no agrega un haber ni un descuento.',false,MUTED]]:[]),
  ...(facts?.paymentDestination?[[`${OWN_RECEIPT_DECLARED_ACCOUNT_LABEL}: ${ownReceiptDeclaredAccountText(facts.paymentDestination)} · vigente al ${ownPdfDateText(facts.paymentDestination.referenceDate)}`,false,INK],['Cuenta declarada en una revisión aprobada, con vigencia informada para esa fecha; no acredita que el depósito se haya hecho.',false,MUTED]]:[]),
  ...(presentation.paymentPlace?[['Lugar de pago: '+presentation.paymentPlace,false,INK]]:[]),
  ['La fecha declarada no acredita pago. Firma digital pendiente.',false,MUTED],
  [state==='approved'?'Disponibilidad revisada por otra persona.':'Preparación para revisión; aún no disponible para el agente.',true,INK],
  ...(params.legend?[[params.legend,false,MUTED]]:[]),
  [facts
   ? 'Origen: legajo, convenio y repartición cotejados entre el registro municipal y la captura del cálculo; no acredita la identidad de la persona. Conceptos del catálogo conservado en el cálculo.'
   : 'Origen: identidad del registro municipal verificado; conceptos del catálogo conservado en el cálculo.',false,MUTED],
  [`Emisión: ${batchId} · Grupo cerrado: ${source.id}`,false,MUTED],
  ['Huella del cierre: '+source.snapshotSha256,false,MUTED],
  ['No acredita firma digital, imputación ni ejecución de pago.',false,MUTED],
 ].flatMap(([value,bold,color])=>doc.fit(value,W,7.5,bold).map(part=>[part,bold,color]));
 doc.ensure(notes.length*10+9);doc.y-=9;
 // When this block lands on a later page than the totals, the net is repeated so the last page still says what is paid.
 if(doc.pages.length!==netPage)notes.unshift([`Neto: ${net} (totales en la página ${netPage})`,true,INK]);
 for(const [part,bold,color]of notes){doc.put(L,doc.y,part,7.5,bold,color);doc.y-=10;}
 // Renglones para firmar, sólo si la presentación los pide. La firma la pone quien corresponda; el recibo no la acredita.
 if(presentation.signatureLines.length){doc.ensure(46);doc.y-=34;presentation.signatureLines.forEach((label,i)=>{const x0=i===0?L:R-200;doc.line(x0,doc.y+10,x0+200,doc.y+10,INK,0.6);doc.put(x0+100-doc.width(label,7.5)/2,doc.y,label,7.5);});doc.y-=10;}
 // Recibo oficial: firma ológrafa escaneada (aprobada por otra persona) a la derecha y el sello de control a la izquierda.
 if(presentation.signature){const g=presentation.signature,scale=Math.min(170/g.width,56/g.height),w=+(g.width*scale).toFixed(2),h=+(g.height*scale).toFixed(2);
  doc.ensure(h+44);doc.y-=6;const top=doc.y,x=R-100-w/2,yb=top-h;
  doc.raw(`q ${w} 0 0 ${h} ${x} ${+yb.toFixed(2)} cm /${OWN_RECEIPT_SIGNATURE_IMAGE} Do Q`);
  doc.line(R-200,yb-3,R,yb-3,INK,0.6);doc.put(R-100-doc.width(g.signerName,8,true)/2,yb-13,g.signerName,8,true);doc.put(R-100-doc.width(g.signerRole,7.5)/2,yb-23,g.signerRole,7.5);
  const sealWidth=R-200-L-24,sealLines=g.seal.flatMap(v=>doc.fit(v,sealWidth-12,6.5));doc.box(L,top-12-sealLines.length*8.5,sealWidth,sealLines.length*8.5+10,{stroke:STRONG,weight:0.8});
  sealLines.forEach((part,i)=>doc.put(L+6,top-9-i*8.5,part,6.5,i===0,i===0?INK:MUTED));doc.y=Math.min(yb-27,top-14-sealLines.length*8.5);}
 // Immutable V1–V5 receipts retain byte-identical footer and geometry. V6 has a fixed layout without clock-derived fields.
 for(const i of doc.pages.keys()){doc.select(i);doc.line(L,64,R,64);if(presentation.stampText)doc.put(L,52,presentation.stampText,8,true);doc.put(L,41,`Legajo ${record.employeeNumber} · ${source.period} · ${type}`,7.5,false,MUTED);if(facts)doc.right(R,46,'Página '+(i+1)+' de '+doc.pages.length,8);else doc.right(R,46,`${i+1} / ${doc.pages.length}`,8);}
 return doc.pages;
}
export async function createOwnReceiptPdf(value,{signal,preview=false,self=false,index=0,presentation}={}){
 presentation=ownReceiptPresentation(presentation);
 // Verify and render one private copy across every asynchronous boundary.
 value=structuredClone(value);
 const pages=[];let records,params,sources,state,batchId;
 if(self){await verifiedOwnReceiptSelf(value);const item=value.items[index];if(!item)throw Error('Elegí un recibo propio vigente.');records=[item.record];params=item.params;sources=[item.source];state='approved';batchId=item.batchId;}
 else if(preview){await verifiedOwnReceiptSnapshot(value);records=value.records;params=value.params;sources=value.sources;state='prepared';}
 else{ownReceiptBatch(value);if(['own-receipt-snapshot.v4','own-receipt-snapshot.v5','own-receipt-snapshot.v6'].includes(value.snapshot.version))await ownReceiptVerifyHash(value.snapshot,value.snapshotSha256);if(!value.permissions.canDownload)throw Error('La emisión no admite una descarga vigente.');records=value.snapshot.records;params=value.snapshot.params;sources=value.snapshot.sources;state=value.state;batchId=value.id;}
 if(!records.length)throw Error('No hay recibos en este alcance; no se inventó una liquidación en cero.');
 for(const [i,record]of records.entries()){signal?.throwIfAborted();pages.push(...ownReceiptPages(record,params,sources.find(s=>s.id===record.sourceGroupId),{state,batchId,presentation}));if(pages.length>8000)throw Error('El conjunto supera la capacidad de PDF. No se exportó una parte.');if(i%10===0)await new Promise(resolve=>setTimeout(resolve,0));}
 signal?.throwIfAborted();const g=presentation.signature,bytes=g?encodePayrollPages(pages,{images:[{name:OWN_RECEIPT_SIGNATURE_IMAGE,jpeg:g.jpeg,width:g.width,height:g.height,components:g.components}]}):encodePayrollPages(pages);await new Promise(resolve=>setTimeout(resolve,0));if(signal?.aborted){bytes.fill(0);signal.throwIfAborted();}return {bytes,recordCount:records.length,pageCount:pages.length};
}
export function saveOwnReceiptPdf(result,name){
 let url=null;
 try{
  const blob=new Blob([result.bytes],{type:'application/pdf'});
  url=URL.createObjectURL(blob);
  const link=document.createElement('a');
  link.href=url;link.download=name;link.click();
 }finally{
  try{result?.bytes?.fill(0);}
  finally{if(url!==null)setTimeout(()=>URL.revokeObjectURL(url),1000);}
 }
}

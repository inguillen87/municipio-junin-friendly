// Descargas de los documentos del expediente: nombres de archivo como los usa la oficina, el ZIP con un PDF por
// repartición más el completo, y los libros Excel del resumen y del listado por concepto.
//
// Nombres dentro del ZIP (los tipos de liquidación que no son la mensual llevan su carpeta, como en la carpeta del mes):
//   PLANILLAS LIQUIDACION/JURISDICCION 42/REP.01 ADMINISTRATIVO.pdf      una por repartición
//   PLANILLAS LIQUIDACION/JURISDICCION 42/PLANILLA COMPLETA JUR.42.pdf   todas las reparticiones de la jurisdicción
//   INFORMES LIQUIDACION/JURISDICCION 42/REP.01 A REP.40.pdf             una hoja por repartición
// Puro salvo `saveOwnOfficeFile`, que es lo único que toca el navegador.
import {storedZip} from './clock-dashboard-zip.js';
import {OWN_RUN_TYPES,formatOwnRunDecimal} from './own-payroll-run-workspace-model.js';
import {manualXlsx,text,number,MANUAL_XLSX_MIME} from './own-manual-xlsx.js';
import {ownOfficePlanillaPdf,ownOfficeInformePdf,ownOfficePeriodText} from './own-office-docs-pdf.js';

const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_OFFICE_EXPORT_INVALID'});};
// Sólo la mensual de un único mes va sin carpeta de tipo; si hay más tipos o meses, cada uno va en la suya.
const typeFolder=(model,sheet)=>{const kinds=new Set(model.sheets.map(s=>s.period+'|'+s.type)),periods=new Set(model.sheets.map(s=>s.period));return kinds.size===1&&sheet.type==='monthly'?'':OWN_RUN_TYPES[sheet.type].toUpperCase()+(periods.size>1?' '+sheet.period:'')+'/';};
const groupsOf=sheets=>{const map=new Map();for(const sheet of sheets){const key=sheet.period+'|'+sheet.type+'|'+sheet.jurisdiction;if(!map.has(key))map.set(key,[]);map.get(key).push(sheet);}return [...map.values()];};
function unique(entries){const seen=new Set();for(const [name]of entries){need(!seen.has(name.toLowerCase()),'Dos archivos del ZIP tendrían el mismo nombre ('+name+'). No se descargó una parte.');seen.add(name.toLowerCase());}return entries;}

/** Archivos de la planilla: [[nombre, bytes]…]. `progress(hecho, total)` avisa después de cada PDF. */
export async function ownOfficePlanillaFiles(model,presentation,{progress=()=>{},signal=null}={}){
 need(model?.kind==='planilla'&&model.sheets.length>0,'No hay liquidaciones en el alcance elegido. No se generó una planilla vacía.');
 const entries=[],groups=groupsOf(model.sheets),steps=model.sheets.length+groups.length;let done=0;
 const tick=async()=>{progress(++done,steps);await new Promise(resolve=>setTimeout(resolve,0));signal?.throwIfAborted();};
 for(const sheets of groups){
  const folder=typeFolder(model,sheets[0])+'PLANILLAS LIQUIDACION/JURISDICCION '+sheets[0].jurisdiction+'/';
  for(const sheet of sheets){entries.push([folder+sheet.title+'.pdf',ownOfficePlanillaPdf(model,presentation,[sheet])]);await tick();}
  entries.push([folder+'PLANILLA COMPLETA JUR.'+sheets[0].jurisdiction+'.pdf',ownOfficePlanillaPdf(model,presentation,sheets)]);await tick();
 }
 return unique(entries);
}
/** Archivos del informe: un PDF por tipo de liquidación y jurisdicción, con una hoja por repartición. */
export async function ownOfficeInformeFiles(model,presentation,{progress=()=>{},signal=null}={}){
 need(model?.kind==='informe'&&model.sheets.length>0,'No hay liquidaciones en el alcance elegido. No se generó un informe vacío.');
 const entries=[],groups=groupsOf(model.sheets);let done=0;
 for(const sheets of groups){
  const folder=typeFolder(model,sheets[0])+'INFORMES LIQUIDACION/JURISDICCION '+sheets[0].jurisdiction+'/',own=sheets.filter(s=>s.departmentCode!==null);
  const rep=s=>'REP.'+s.departmentCode.padStart(2,'0'),name=own.length>1?rep(own[0])+' A '+rep(own.at(-1)):own[0].title;
  entries.push([folder+name+'.pdf',ownOfficeInformePdf(model,presentation,sheets)]);progress(++done,groups.length);await new Promise(resolve=>setTimeout(resolve,0));signal?.throwIfAborted();
 }
 return unique(entries);
}
export const ownOfficeZip=entries=>{need(Array.isArray(entries)&&entries.length>0,'No hay archivos para descargar.');return storedZip(unique(entries));};

// ── Excel ──
const TITLE=issuer=>[[text(issuer.name.toUpperCase(),true)],[],[text('MuniControl · cierres propios')],[]];
const header=labels=>labels.map(label=>({s:label,header:true}));
// Un importe exacto va como número si Excel puede guardarlo sin perder decimales (hasta 6); si no, como texto, sin redondear.
const amount=(value,bold=false)=>value===null||value===undefined?null:/^-?\d{1,15}(\.\d{1,6})?$/.test(value)?{n:value,money:true,bold}:text(formatOwnRunDecimal(value,false),bold);
const scopeRows=model=>[[text('Período'),text(model.periods.map(ownOfficePeriodText).join(', '))],[text('Tipo de liquidación'),text(model.scope.types===null?'Todas':model.scope.types.map(t=>OWN_RUN_TYPES[t]).join(', '))],
 [text('Jurisdicción'),text(model.scope.jurisdiction==='all'?'Todas':model.scope.jurisdiction)],[text('Cobertura'),text(model.coverage)],[]];

/** Resumen de conceptos liquidados en Excel: mismas columnas que el PDF, importes como números. */
export function ownOfficeSummaryXlsx(model){
 need(model?.kind==='resumen'&&model.count>0,'No hay liquidaciones en el alcance elegido. No se generó un resumen vacío.');
 const COLUMNS=['withRetention','withoutRetention','family','retentions','contributions'];
 const rows=[...TITLE(model.issuer),[text('Resumen de conceptos liquidados',true)],[],...scopeRows(model),
  header(['Repartición','Detalle repartición','Concepto','Descripción','Ocurrencia','Cantidad','Haberes c/ret.','Haberes s/ret.','Asignaciones familiares','Retenciones','Contribuciones']),
  ...model.rows.map(row=>[text(row.department??'TODOS'),text(row.departmentName??''),number(row.code),text(row.label),number(String(row.occurrences)),text(row.quantity??''),...COLUMNS.map(k=>amount(row[k]))]),
  [text(''),text(''),text(''),text('TOTALES',true),number(String(model.occurrences),true),text(''),...COLUMNS.map(k=>amount(model.totals[k],true))],[],
  [text(''),text(''),text(''),text('Haberes − Retenciones',true),null,null,amount(model.earningsMinusRetentions,true)],
  [text(''),text(''),text(''),text('Haberes + Contribuciones',true),null,null,amount(model.earningsPlusContributions,true)],[],
  [text(''),text(''),text(''),text('Control: total del cierre menos suma de renglones')],
  ...[['Haberes','gross'],['Retenciones','deduction'],['Contribuciones','employer']].map(([label,key])=>[text(''),text(''),text(''),text(label),null,null,amount(model.differences[key])])];
 return manualXlsx([{name:'Resumen',rows,widths:[12,26,10,44,12,16,18,18,18,18,18]}]);
}
/** Listado por concepto en Excel, con las columnas del «Liquidaciones por Concepto» que hoy acompaña a cada entidad. */
export function ownOfficeListingXlsx(model){
 need(model?.kind==='listado'&&model.count>0,'Nadie tiene ese concepto en el alcance elegido. No se generó un listado vacío.');
 const numeric=value=>/^(0|[1-9]\d{0,14})$/.test(value)?number(value):text(value);
 const rows=[...TITLE(model.issuer),[text('Liquidaciones por Concepto',true)],[],...scopeRows(model),
  header(['Convenio','Detalle convenio','Legajo','Apellido y nombre','Nro. documento','Liquidación','Concepto','Detalle','Cantidad','Importe']),
  ...model.rows.map(row=>[numeric(row.agreementCode),text(row.agreementName??''),numeric(row.employeeNumber),text(row.name),numeric(row.dni),text(OWN_RUN_TYPES[row.type]),numeric(row.code),text(row.label),text(row.quantity??''),amount(row.amount)]),
  ...(model.perCode.length>1?model.perCode.map(c=>[text(''),text(''),text(''),text('Subtotal concepto '+c.code+' ('+c.count+')',true),null,null,null,null,null,amount(c.total,true)]):[]),
  [text('TOTAL',true),text(''),text(''),text(model.count+(model.count===1?' fila':' filas'),true),null,null,null,null,null,amount(model.total,true)]];
 return manualXlsx([{name:('Concepto '+model.codes.join(' ')).slice(0,31),rows,widths:[10,28,10,40,16,14,10,36,12,18]}]);
}

export const OWN_OFFICE_MIME=Object.freeze({pdf:'application/pdf',zip:'application/zip',xlsx:MANUAL_XLSX_MIME});
/** Nombre de descarga: «RESUMEN GRAL 08.2026- MES.pdf», «LISTADO 601 08.2026.xlsx»… */
export function ownOfficeFileName(kind,model,extension){
 const period=(model.periods??[...new Set(model.sheets.map(s=>s.period))]).map(p=>p.slice(5)+'.'+p.slice(0,4)).join(' '),j=model.scope.jurisdiction;
 const types=model.scope.types===null?'TODAS LIQUIDACIONES':model.scope.types.map(t=>t==='monthly'?'MES':OWN_RUN_TYPES[t].toUpperCase()).join(' ');
 const scope=(j==='all'?'GRAL':'JUR.'+j)+' '+period+'- '+types;
 const base={planilla:'PLANILLAS LIQUIDACION '+scope,informe:'INFORMES LIQUIDACION '+scope,resumen:'RESUMEN '+scope+(model.groupBy==='department'?' POR REPARTICION':''),listado:'LISTADO '+(model.codes??[]).join(' ')+' '+scope}[kind];
 need(base&&Object.hasOwn(OWN_OFFICE_MIME,extension),'Documento o formato inválido.');
 return base.replace(/[\\/:*?"<>|]/g,' ').replace(/\s+/g,' ').trim()+'.'+extension;
}
export function saveOwnOfficeFile(bytes,name){
 const extension=name.split('.').at(-1),url=URL.createObjectURL(new Blob([bytes],{type:OWN_OFFICE_MIME[extension]})),link=document.createElement('a');
 link.href=url;link.download=name;link.rel='noopener';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

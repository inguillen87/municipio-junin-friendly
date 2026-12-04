// «Expo» de Contratos de Locación: la tercera nómina que se sube a SIPRESS.
//
// MuniControl no tiene a los contratados: no son sueldos. La oficina baja del sistema contable municipal la ficha de
// imputación de la partida de locaciones (hoja «fichaImputacion»: N.º, C.U.I.T, DETALLE, PAGOS y una fila «Total») y hasta
// ahora tipeaba cada contratado en el aplicativo SICOSS para exportar el «Expo». Acá esa planilla se pega o se sube como
// texto, se revisa (CUIT, repetidos, total) y sale el «Expo» con los códigos fijos de esa nómina.
//
// Códigos fijos: decodificados campo por campo del «Expo Contratos» con acuse de agosto de 2026 (147 registros):
// actividad 913, tipo de empresa 3, situación 01, condición 01 (146 de 147), modalidad 008 (146 de 147), sin cónyuge
// ni hijos, convencionado «no»; remuneración total = imponibles 1, 2 y 3 = sueldo (147 de 147); imponibles 5 y 9 con
// 0,01 fijo (147 de 147); imponibles 4, 6, 7 y 8, SAC y el resto de los importes en cero. El registro distinto en
// condición y modalidad es un error de tipeo de la carga manual: no se reproduce.
// El acuse de esta nómina sólo controla el remunerativo. El orden del archivo no importa (el real no está ordenado):
// se ordena por nombre, como las otras nóminas. Puro: sin red ni DOM. La planilla no sale del navegador.
import {validCuil} from './native-employee-contract.js';
import {f931ExportLayout,formatF931File,F931_GRH_MAX_CENTS,F931_PRESENTED_LAYOUT_ID} from './own-f931-export-layout.js';
import {ownF931Name} from './own-f931-export-model.js';

export const F931_CONTRATOS_VERSION='own-f931-contratos.v1';
export const F931_CONTRATOS_MAX_ROWS=2000;
/** Valor fijo de cada campo que no es dato de la planilla ni constante común del diseño «Expo». */
export const F931_CONTRATOS_FIXED=Object.freeze({3:'F',4:'00',5:'01',6:'01',7:'913',10:'008',27:'3',43:'F'});
/** Importes: 'total' = el pago del mes; 'centavo' = 0,01 fijo; el resto de los importes va en cero. */
export const F931_CONTRATOS_AMOUNTS=Object.freeze({13:'total',14:'total',21:'total',22:'total',36:'total',42:'centavo',54:'centavo'});
const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_F931_CONTRATOS_INVALID'});};
const freeze=v=>{if(v&&typeof v==='object'&&!(v instanceof Uint8Array)&&!Object.isFrozen(v)){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const unaccent=text=>text.normalize('NFD').replace(/[̀-ͯ]/g,'');
const moneyText=value=>{const digits=value.toString().padStart(3,'0');return digits.slice(0,-2).replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+digits.slice(-2);};
const reviewed=new WeakSet();

/** Importe como lo copia Excel o lo escribe una persona: 1234567 · 1234567,89 · 1.234.567,89 · 1234567.89. Devuelve centavos o null. */
export function contratosAmount(raw){
 const text=String(raw??'').replace(/[$\s ]/g,'');
 let whole,decimals='';
 if(/^\d{1,3}(\.\d{3})*(,\d{1,2})?$/.test(text)||/^\d+(,\d{1,2})?$/.test(text)){[whole,decimals='']=text.replaceAll('.','').split(',');}
 else if(/^\d+\.\d{1,2}$/.test(text)){[whole,decimals]=text.split('.');}
 else return null;
 return BigInt(whole)*100n+BigInt(decimals.padEnd(2,'0')||'0');
}
/**
 * Texto pegado desde Excel (columnas separadas por tabulador) o CSV con punto y coma. Columnas: [N.º], CUIT, nombre, pago.
 * Se saltean las filas de título y encabezado; la fila «Total» se usa para controlar la suma.
 */
export function parseContratosSheet(text){
 need(typeof text==='string'&&text.trim()!=='','Pegá la planilla de contratos (CUIT, nombre y pago del mes).');
 need(text.length<=1000000,'La planilla es demasiado grande.');
 const rows=[],problems=[],seen=new Map();let declaredTotalCents=null,skipped=0;
 const lines=text.replace(/^﻿/,'').split(/\r?\n/);
 for(const [i,line] of lines.entries()){
  if(!line.trim())continue;
  const n=i+1,cells=(line.includes('\t')?line.split('\t'):line.split(';')).map(c=>c.trim().replace(/^"(.*)"$/,'$1').trim()),filled=cells.filter(Boolean);
  if(/^total\b/i.test(unaccent(filled[0]??''))){const total=contratosAmount(filled.at(-1));if(filled.length<2||total===null)problems.push({line:n,message:'La fila «Total» no tiene un importe que se pueda leer.'});else if(declaredTotalCents!==null)problems.push({line:n,message:'Hay más de una fila «Total».'});else declaredTotalCents=total;continue;}
  const at=cells.findIndex(c=>/^\d{2}-?\d{8}-?\d$/.test(c.replace(/[.\s]/g,'')));
  // Sin un CUIT de 11 dígitos es título o encabezado (por ejemplo «C.U.I.T · DETALLE · PAGOS»): se saltea y se cuenta.
  if(at<0){if(filled.some(c=>/\d{6,}/.test(c)))problems.push({line:n,message:'No se encontró un CUIT de 11 dígitos en la fila.'});else skipped++;continue;}
  const cuit=cells[at].replace(/[-.\s]/g,''),rawName=cells[at+1]??'',rawAmount=cells.slice(at+2).filter(Boolean);
  if(!validCuil(cuit)){problems.push({line:n,message:'El CUIT de la fila no pasa el control del dígito verificador. Revisalo contra la ficha.'});continue;}
  const name=ownF931Name(rawName),cents=rawAmount.length===1?contratosAmount(rawAmount[0]):null;
  if(name===null){problems.push({line:n,message:'Falta el nombre, o tiene caracteres que el archivo no puede escribir.'});continue;}
  if(cents===null){problems.push({line:n,message:'El pago de la fila no es un importe que se pueda leer (hasta dos decimales, en una sola columna).'});continue;}
  if(cents<=0n||cents>F931_GRH_MAX_CENTS){problems.push({line:n,message:cents<=0n?'El pago de la fila es cero: un contratado sin pago en el mes no va en la nómina.':'El pago no entra en las 12 posiciones del campo.'});continue;}
  if(seen.has(cuit)){problems.push({line:n,message:'El mismo CUIT ya está en la fila '+seen.get(cuit)+'. El archivo lleva un registro por CUIT: sumá sus pagos en una sola fila.'});continue;}
  seen.set(cuit,n);rows.push({line:n,cuit,name,cents});
 }
 need(rows.length<=F931_CONTRATOS_MAX_ROWS,'La planilla tiene más de '+F931_CONTRATOS_MAX_ROWS+' contratados.');
 const totalCents=rows.reduce((sum,row)=>sum+row.cents,0n);
 if(declaredTotalCents!==null&&declaredTotalCents!==totalCents&&!problems.length)problems.push({line:null,message:'La suma de los pagos leídos ('+moneyText(totalCents)+') no coincide con la fila «Total» de la planilla ('+moneyText(declaredTotalCents)+').'});
 if(!rows.length&&!problems.length)problems.push({line:null,message:'No se encontró ninguna fila con CUIT, nombre y pago.'});
 const review=freeze({version:F931_CONTRATOS_VERSION,rows,count:rows.length,totalCents,totalText:moneyText(totalCents),declaredTotalCents,totalChecked:declaredTotalCents!==null&&declaredTotalCents===totalCents,skippedLines:skipped,problems,canExport:problems.length===0&&rows.length>0});
 reviewed.add(review);return review;
}
/**
 * `review`: resultado de parseContratosSheet sin problemas. `confirmed`: quien descarga cotejó cantidad y total contra la
 * ficha de imputación. Sin las dos cosas no hay archivo.
 */
export function buildContratosExpo({period,review,confirmed=false,layoutId=F931_PRESENTED_LAYOUT_ID}){
 need(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(String(period??'')),'Elegí el período.');
 need(reviewed.has(review),'Revisá la planilla antes de generar el archivo.');
 need(review.canExport,'La planilla tiene '+review.problems.length+' filas por corregir. No se genera un archivo parcial.');
 need(confirmed===true,'Confirmá que cotejaste la cantidad de contratados y el total con la ficha de imputación.');
 const layout=f931ExportLayout(layoutId);need(layout.amountForm==='comma','La nómina de contratos sólo sale con el diseño «Expo» (coma decimal).');
 const records=[...review.rows].sort((a,b)=>{const x=unaccent(a.name),y=unaccent(b.name);return x<y?-1:x>y?1:a.cuit<b.cuit?-1:1;}).map(row=>layout.fields.map(f=>{
  if(f.number===1)return {number:1,value:row.cuit};
  if(f.number===2)return {number:2,value:row.name};
  if(Object.hasOwn(F931_CONTRATOS_FIXED,f.number))return {number:f.number,value:F931_CONTRATOS_FIXED[f.number]};
  if(f.kind==='money'){const rule=F931_CONTRATOS_AMOUNTS[f.number];return {number:f.number,form:'comma',cents:rule==='total'?row.cents.toString():rule==='centavo'?'1':'0'};}
  need(f.source==='constant','El diseño tiene un campo sin valor fijo para contratos: '+f.number+'.');
  return {number:f.number,value:f.constant};
 }));
 return freeze({version:F931_CONTRATOS_VERSION,layoutId:layout.id,period,fileName:'F.931 CONTRATOS DE LOCACION'+layout.fileSuffix+' '+period.slice(5)+'.'+period.slice(0,4)+'.TXT',recordCount:records.length,totalCents:review.totalCents,totalText:review.totalText,
  // SIPRESS sólo controla el remunerativo de esta nómina: es lo que hay que tipear como «Anexo».
  sipressRemunerativoText:review.totalText,bytes:formatF931File(records,layout.id),records});
}

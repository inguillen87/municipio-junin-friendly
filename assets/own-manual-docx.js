// Armador de notas Word (.docx) para las «Entregas de la oficina».
//
// Las notas que acompañan a cada entrega (embargos, mutuales, ART) son siempre la misma carta con las cifras del mes.
// Este armador escribe un documento sencillo y editable: párrafos (alineación, negrita, tamaño) y tablas con borde.
// La oficina puede abrirlo en Word, ajustar el texto y firmarlo. Puro: sin red ni DOM.
import {storedZip} from './clock-dashboard-zip.js';

export const MANUAL_DOCX_MIME='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_MANUAL_DOCX_INVALID'});};
const xml=value=>String(value??'').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
const ALIGN=Object.freeze({left:'left',right:'right',center:'center',justify:'both'});

function run(value,{bold=false,size=11}={}){
 need(Number.isFinite(size)&&size>=6&&size<=48,'Tamaño de letra inválido.');
 const properties='<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>'+(bold?'<w:b/>':'')+'<w:sz w:val="'+Math.round(size*2)+'"/></w:rPr>';
 // Los saltos de línea dentro de un párrafo se conservan como salto de Word.
 return String(value??'').split('\n').map((line,i)=>'<w:r>'+properties+(i?'<w:br/>':'')+'<w:t xml:space="preserve">'+xml(line)+'</w:t></w:r>').join('');
}
function paragraph(block){
 const align=ALIGN[block.align??'left'];need(align,'Alineación inválida.');
 const indent=block.indent?'<w:ind w:firstLine="'+Math.round(block.indent*567)+'"/>':'';
 return '<w:p><w:pPr><w:jc w:val="'+align+'"/>'+indent+'<w:spacing w:after="'+(block.after??120)+'"/></w:pPr>'+run(block.p,block)+'</w:p>';
}
function table(block){
 const rows=block.table;need(Array.isArray(rows)&&rows.length>=1&&rows.every(row=>Array.isArray(row)&&row.length===rows[0].length&&row.length>=1&&row.length<=12),'Tabla inválida: todas las filas deben tener las mismas columnas.');
 const widths=block.widths??rows[0].map(()=>Math.floor(9000/rows[0].length));
 need(widths.length===rows[0].length&&widths.every(w=>Number.isSafeInteger(w)&&w>0),'Anchos de tabla inválidos.');
 const border='<w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(side=>'<w:'+side+' w:val="single" w:sz="4" w:space="0" w:color="000000"/>').join('')+'</w:tblBorders>';
 return '<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>'+border+'</w:tblPr><w:tblGrid>'+widths.map(w=>'<w:gridCol w:w="'+w+'"/>').join('')+'</w:tblGrid>'
  +rows.map((row,i)=>'<w:tr>'+row.map((cell,j)=>'<w:tc><w:tcPr><w:tcW w:w="'+widths[j]+'" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:spacing w:after="0"/></w:pPr>'+run(cell,{bold:i===0&&block.header!==false,size:block.size??9})+'</w:p></w:tc>').join('')+'</w:tr>').join('')
  +'</w:tbl><w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>';
}

/**
 * `blocks`: [{p:'texto', align?, bold?, size?, indent?} | {table:[[…]…], widths?, header?}].
 * `landscape`: hoja apaisada (las notas de embargos son anchas). Devuelve los bytes del .docx.
 */
export function manualDocx({blocks,landscape=false}){
 need(Array.isArray(blocks)&&blocks.length>=1&&blocks.length<=5000,'Una nota necesita contenido.');
 const body=blocks.map(block=>{need(block&&typeof block==='object','Bloque inválido.');return Object.hasOwn(block,'table')?table(block):paragraph(block);}).join('');
 const page=landscape?'<w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/>':'<w:pgSz w:w="11906" w:h="16838"/>';
 const document='<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+body+'<w:sectPr>'+page+'<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1418" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>';
 return storedZip([
  ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
  ['_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
  ['word/document.xml',document],
 ]);
}

const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
export const manualMonthName=period=>{need(typeof period==='string'&&/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(period),'Mes inválido.');return MONTHS[Number(period.slice(5))-1];};
/** «AGOSTO DE 2026», como titulan las notas de la oficina. */
export const manualMonthTitle=period=>manualMonthName(period).toUpperCase()+' DE '+period.slice(0,4);
/** Centavos → «$ 1.234.567,89». */
export function manualPesos(cents){const n=BigInt(cents),abs=n<0n?-n:n;return '$ '+(n<0n?'-':'')+(abs/100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g,'.')+','+(abs%100n).toString().padStart(2,'0');}
/** «20.000.001» */
export const manualDots=value=>String(value??'').replace(/\D/g,'').replace(/\B(?=(\d{3})+(?!\d))/g,'.');

const UNITS=['','uno','dos','tres','cuatro','cinco','seis','siete','ocho','nueve','diez','once','doce','trece','catorce','quince','dieciséis','diecisiete','dieciocho','diecinueve','veinte','veintiuno','veintidós','veintitrés','veinticuatro','veinticinco','veintiséis','veintisiete','veintiocho','veintinueve'];
const TENS=['','','','treinta','cuarenta','cincuenta','sesenta','setenta','ochenta','noventa'];
const HUNDREDS=['','ciento','doscientos','trescientos','cuatrocientos','quinientos','seiscientos','setecientos','ochocientos','novecientos'];
function below1000(n,apocope){
 if(n===0)return '';if(n===100)return 'cien';
 const hundred=HUNDREDS[Math.floor(n/100)],rest=n%100;let words;
 if(rest<30)words=UNITS[rest];else{const unit=rest%10;words=TENS[Math.floor(rest/10)]+(unit?' y '+UNITS[unit]:'');}
 if(apocope)words=words.replace(/veintiuno$/,'veintiún').replace(/uno$/,'un');
 return [hundred,words].filter(Boolean).join(' ');
}
/** Importe en letras, como lo piden las notas: «cuarenta y dos millones … con 16/100». Hasta 999.999.999.999,99. */
export function manualAmountInWords(cents){
 const value=BigInt(cents);need(value>=0n&&value<100000000000000n,'Importe fuera de rango para escribirlo en letras.');
 const whole=value/100n,fraction=value%100n;let n=Number(whole);
 const thousandMillions=Math.floor(n/1e9),millions=Math.floor(n%1e9/1e6),thousands=Math.floor(n%1e6/1e3),units=n%1e3,parts=[];
 const millionGroup=thousandMillions*1000+millions;
 if(millionGroup){const head=[thousandMillions?(thousandMillions===1?'mil':below1000(thousandMillions,true)+' mil'):'',below1000(millions,true)].filter(Boolean).join(' ');parts.push(millionGroup===1?'un millón':head+' millones');}
 if(thousands)parts.push(thousands===1?'mil':below1000(thousands,true)+' mil');
 if(units)parts.push(below1000(units,false));
 const words=parts.join(' ')||'cero';
 return words+' con '+fraction.toString().padStart(2,'0')+'/100';
}

// Armador de libros Excel (.xlsx) para las «Entregas de la oficina».
//
// Las planillas que la oficina hace a mano tienen varias hojas, importes numéricos y totales con fórmula. Este armador
// escribe eso mismo sin dependencias: hojas con nombre, celdas de texto, números exactos (el texto del número va tal
// cual al archivo: nunca pasa por coma flotante) y fórmulas CON su valor ya calculado, así el libro muestra el
// resultado aunque el programa que lo abra no recalcule, y quien lo revisa puede ver de dónde sale cada total.
// Puro: sin red ni DOM. El ZIP es el mismo «storedZip» que usan ART y la salida bancaria.
import {storedZip} from './clock-dashboard-zip.js';

export const MANUAL_XLSX_MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const need=(ok,message)=>{if(!ok)throw Object.assign(Error(message),{code:'OWN_MANUAL_XLSX_INVALID'});};
const xml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
const NUMBER=/^-?(0|[1-9]\d{0,17})(\.\d{1,6})?$/;
/** Letra de columna (0 → A, 26 → AA). */
export const manualColumn=index=>{need(Number.isSafeInteger(index)&&index>=0&&index<16384,'Columna fuera de rango.');let n=index,text='';do{text=String.fromCharCode(65+n%26)+text;n=Math.floor(n/26)-1;}while(n>=0);return text;};
/** Centavos (BigInt o texto entero) → texto decimal exacto con dos decimales («-12.05»). */
export function manualCentsText(value){const n=BigInt(value),abs=n<0n?-n:n;return (n<0n?'-':'')+(abs/100n).toString()+'.'+(abs%100n).toString().padStart(2,'0');}
/** Celdas: texto, número exacto, importe en centavos, y fórmula con valor calculado. `bold` resalta. */
export const text=(value,bold=false)=>({s:String(value??''),bold});
export const number=(value,bold=false)=>({n:String(value),bold});
export const money=(cents,bold=false)=>({n:manualCentsText(cents),money:true,bold});
export const formula=(expression,cents,bold=false)=>({f:String(expression),n:manualCentsText(cents),money:true,bold});
export const percent=(value)=>({n:String(value),percent:true});

// Estilos fijos: 0 normal, 1 negrita, 2 importe, 3 importe en negrita, 4 porcentaje, 5 encabezado (negrita, centrado, con ajuste).
const STYLES='<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
 +'<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="0.00%"/></numFmts>'
 +'<fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts>'
 +'<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
 +'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
 +'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
 +'<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
 +'<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>'
 +'<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>'
 +'<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf></cellXfs>'
 +'</styleSheet>';
const style=cell=>cell.header?5:cell.percent?4:cell.money?(cell.bold?3:2):(cell.bold?1:0);

function cellXml(cell,ref){
 if(cell===null||cell===undefined)return '';
 need(typeof cell==='object','Celda inválida en '+ref+'.');
 const s=style(cell),attr=s?' s="'+s+'"':'';
 if(cell.f!==undefined){
  // Una fórmula nunca empieza con «=» en el archivo y sólo admite referencias, números y funciones simples.
  need(typeof cell.f==='string'&&cell.f.length>0&&cell.f.length<=4000&&!cell.f.startsWith('=')&&!/[<>&"]|\[|\]|!.*!|\bHYPERLINK\b|\bWEBSERVICE\b|\bDDE\b|\bINDIRECT\b/i.test(cell.f.replace(/'[^']*'!/g,'')),'Fórmula no admitida en '+ref+'.');
  need(NUMBER.test(cell.n),'La fórmula de '+ref+' no trae su valor calculado.');
  return '<c r="'+ref+'"'+attr+'><f>'+xml(cell.f)+'</f><v>'+cell.n+'</v></c>';
 }
 if(cell.n!==undefined){need(NUMBER.test(cell.n),'Número inválido en '+ref+'. No se redondea ni se completa.');return '<c r="'+ref+'"'+attr+'><v>'+cell.n+'</v></c>';}
 need(typeof cell.s==='string'&&cell.s.length<=32767,'Texto inválido en '+ref+'.');
 return cell.s===''?'':'<c r="'+ref+'"'+attr+' t="inlineStr"><is><t xml:space="preserve">'+xml(cell.s)+'</t></is></c>';
}

function sheetXml(sheet){
 const rows=sheet.rows.map((row,i)=>{
  need(Array.isArray(row)&&row.length<=256,'Fila inválida en la hoja «'+sheet.name+'».');
  const cells=row.map((cell,j)=>cellXml(cell,manualColumn(j)+(i+1))).join('');
  return cells?'<row r="'+(i+1)+'">'+cells+'</row>':'';
 }).join('');
 const widths=(sheet.widths??[]).map((w,i)=>{need(Number.isFinite(w)&&w>0&&w<=255,'Ancho de columna inválido.');return '<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>';}).join('');
 const merges=(sheet.merges??[]).map(range=>{need(/^[A-Z]{1,3}[1-9]\d{0,6}:[A-Z]{1,3}[1-9]\d{0,6}$/.test(range),'Rango combinado inválido.');return '<mergeCell ref="'+range+'"/>';});
 const freeze=sheet.freeze?'<sheetViews><sheetView workbookViewId="0"><pane ySplit="'+sheet.freeze+'" topLeftCell="A'+(sheet.freeze+1)+'" state="frozen"/></sheetView></sheetViews>':'';
 return '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+freeze+(widths?'<cols>'+widths+'</cols>':'')+'<sheetData>'+rows+'</sheetData>'+(merges.length?'<mergeCells count="'+merges.length+'">'+merges.join('')+'</mergeCells>':'')+'</worksheet>';
}

/** Nombre de hoja válido para Excel: hasta 31 caracteres, sin : \ / ? * [ ] y sin apóstrofo en los extremos. */
export function manualSheetName(value){
 const name=String(value??'').replace(/[:\\/?*\[\]]/g,' ').replace(/\s+/g,' ').trim().slice(0,31).replace(/^'+|'+$/g,'').trim();
 need(name.length>0,'Una hoja necesita nombre.');return name;
}

/**
 * `sheets`: [{name, rows:[[celda…]…], widths?, merges?, freeze?}]. Devuelve los bytes del .xlsx.
 * Los nombres de hoja repetidos se rechazan: una planilla con dos hojas iguales no se puede abrir.
 */
export function manualXlsx(sheets){
 need(Array.isArray(sheets)&&sheets.length>=1&&sheets.length<=200,'Un libro necesita entre 1 y 200 hojas.');
 const names=sheets.map(sheet=>manualSheetName(sheet?.name));
 need(new Set(names.map(name=>name.toLowerCase())).size===names.length,'Dos hojas tienen el mismo nombre.');
 for(const sheet of sheets)need(Array.isArray(sheet.rows)&&sheet.rows.length<=100000,'Hoja sin filas o demasiado grande.');
 const entries=[
  ['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('')+'</Types>'],
  ['_rels/.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
  ['xl/workbook.xml','<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+names.map((name,i)=>'<sheet name="'+xml(name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><calcPr fullCalcOnLoad="1"/></workbook>'],
  ['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join('')+'<Relationship Id="rId'+(sheets.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
  ['xl/styles.xml',STYLES],
  ...sheets.map((sheet,i)=>['xl/worksheets/sheet'+(i+1)+'.xml',sheetXml({...sheet,name:names[i]})]),
 ];
 return storedZip(entries);
}
/** Referencia a una celda de otra hoja, con el nombre entre apóstrofos como la escribe Excel. */
export const manualSheetRef=(sheet,cell)=>"'"+manualSheetName(sheet).replace(/'/g,"''")+"'!"+cell;

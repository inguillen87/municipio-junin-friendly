// Diseños versionados de los archivos del pase al sistema contable GAF (Civitas) que usa la oficina.
//
// Qué se sabe (módulo 4 de la liquidadora «Integración sueldo – GAF contable» y respaldo de GRH del 29/11/2026):
//  · En GRH la integración son tres pantallas del menú «Integración GRH – GAF»: ImsuTaco (cada concepto por
//    repartición con su partida, proveedor, acreedor, cuenta contable, comprobante y movimiento bancario, acreedor
//    neto e «indica neto»), ImsuLega (cada legajo con su institucional = lugar de trabajo y su nomenclador = función,
//    con vigencia) e ImsuArea (vacía en el respaldo).
//  · GAF no recibe un archivo: lee esas tablas de GRH (imsutaco, imsulega) y su proceso INSUARTE imputa el cierre.
//    La carpeta de agosto de 2026 no tiene ningún archivo de imputación.
// Por eso el diseño «municontrol-gaf.v1» es PROPIO y PROVISIONAL: lleva exactamente los campos de las pantallas de
// GRH, con el mismo nombre, para que Hacienda lo cargue o lo homologue. Cuando GAF publique su formato de
// importación, se agrega otra versión acá (campos, separador, codificación) y el generador no cambia.
//
// Cada archivo: texto Windows-1252 sin BOM, renglones terminados en CRLF, campos separados por «;», primera línea
// con los nombres de los campos. Un texto que contenga «;», comillas o un salto de línea se rechaza (no se escapa
// ni se reemplaza): las referencias contables son códigos. Importes con punto decimal y dos decimales, sin
// separador de miles, con signo «-» si son negativos.
import {cp1252Byte} from './own-f931-export-layout.js';

export const GAF_TYPE_CODES=Object.freeze({remuneration:'H',non_remuneration:'H',deduction:'R',employer_contribution:'A'});
export const GAF_TYPE_LABELS=Object.freeze({H:'Haberes',R:'Retenciones',A:'Aportes patronales'});

const f=(key,label)=>Object.freeze({key,label});
// Renglones de imputación (lo que GAF imputa con INSUARTE): uno por destino completo del concepto.
const INSUARTE=Object.freeze([f('period','Periodo'),f('liquidationType','Tipo liquidacion'),f('fiscalYear','Ejercicio'),f('jurisdictionCode','Jurisdiccion'),f('agreementCode','Convenio'),f('departmentCode','Reparticion'),f('conceptCode','Concepto'),f('typeCode','Tipo concepto'),f('budgetItemReference','Partida'),f('supplierReference','Proveedor'),f('creditorReference','Acreedor'),f('accountingAccountReference','Cuenta contable'),f('bankAccountReference','Cuenta bancaria'),f('bankReference','Banco'),f('bankConceptReference','Cpte bancario'),f('bankMovementReference','Mov bancario'),f('netCreditorReference','Acreedor neto'),f('indicatesNet','Indica neto'),f('institutionalReference','Institucional'),f('functionReference','Nomenclador'),f('employeeCount','Legajos'),f('amount','Importe')]);
// Tabla de conceptos por repartición (pantalla ImsuTaco), sólo con los destinos que usa esta liquidación.
const INSUTACO=Object.freeze([f('fiscalYear','Periodo'),f('jurisdictionCode','Jurisdiccion'),f('agreementCode','Convenio'),f('departmentCode','Reparticion'),f('conceptCode','Concepto'),f('typeCode','Tipo concepto'),f('budgetItemReference','Partida'),f('supplierReference','Proveedor'),f('creditorReference','Acreedor'),f('accountingAccountReference','Cuenta contable'),f('bankConceptReference','Cpte bancario'),f('bankMovementReference','Mov bancario'),f('netCreditorReference','Acreedor neto'),f('indicatesNet','Indica neto'),f('validFrom','Vigencia desde'),f('validUntil','Vigencia hasta')]);
// Alta de legajos (pantalla ImsuLega): institucional y nomenclador vigentes de cada legajo de esta liquidación.
const INSULEGA=Object.freeze([f('employeeNumber','Legajo'),f('conceptCode','Concepto'),f('institutionalReference','Institucional'),f('functionReference','Nomenclador'),f('validFrom','Fecha desde'),f('validUntil','Fecha hasta')]);

export const GAF_EXPORT_LAYOUTS=Object.freeze({
 'municontrol-gaf.v1':Object.freeze({
  id:'municontrol-gaf.v1',label:'MuniControl → GAF · versión 1 (diseño propio con los campos de ImsuTaco e ImsuLega; pendiente de homologar con Hacienda)',
  status:'provisional',separator:';',eol:'\r\n',encoding:'windows-1252',header:true,decimal:'.',
  files:Object.freeze({
   insuarte:Object.freeze({id:'insuarte',label:'INSUARTE · renglones de imputación',fields:INSUARTE,name:(p,t)=>`INSUARTE ${p.slice(5,7)}.${p.slice(0,4)} ${t}.txt`}),
   insutaco:Object.freeze({id:'insutaco',label:'INSUTACO · conceptos por repartición',fields:INSUTACO,name:(p,t)=>`INSUTACO ${p.slice(5,7)}.${p.slice(0,4)} ${t}.txt`}),
   insulega:Object.freeze({id:'insulega',label:'INSULEGA · legajos con institucional y nomenclador',fields:INSULEGA,name:(p,t)=>`INSULEGA ${p.slice(5,7)}.${p.slice(0,4)} ${t}.txt`})
  })
 })
});
export const GAF_PRESENTED_LAYOUT_ID='municontrol-gaf.v1';
export function gafExportLayout(id=GAF_PRESENTED_LAYOUT_ID){
 const layout=Object.hasOwn(GAF_EXPORT_LAYOUTS,id)?GAF_EXPORT_LAYOUTS[id]:null;
 if(!layout)throw Error('Elegí un diseño de archivo para GAF que exista.');return layout;
}
// Un campo admite texto Windows-1252 sin separador, comillas ni caracteres de control. Nada se reemplaza.
export function gafCell(value,layout){
 if(value===null||value===undefined)return '';
 const text=String(value);
 if(text.includes(layout.separator)||/["\u0000-\u001f\u007f]/.test(text)||[...text].some(c=>cp1252Byte(c)===null))throw Error('Una referencia contable contiene un carácter que el archivo para GAF no admite. No se reemplazó.');
 return text;
}
export function gafEncode(text){const out=new Uint8Array(text.length);let i=0;for(const c of text){const b=cp1252Byte(c);if(b===null)throw Error('Carácter fuera de Windows-1252.');out[i++]=b;}return out.slice(0,i);}
const DECODE=(()=>{const m=new Map();for(let code=0;code<0x2200;code++){const c=String.fromCodePoint(code),b=cp1252Byte(c);if(b!==null&&!m.has(b))m.set(b,c);}return m;})();
export function gafDecode(bytes){let s='';for(const b of bytes){const c=DECODE.get(b);if(c===undefined)throw Error('El archivo no es Windows-1252.');s+=c;}return s;}
// Arma el texto de un archivo: encabezado (si el diseño lo lleva) y un renglón por registro, cada uno con CRLF.
export function formatGafFile(layout,fileId,records){
 const file=layout.files[fileId];if(!file)throw Error('Archivo para GAF desconocido.');
 const lines=[];if(layout.header)lines.push(file.fields.map(x=>x.label).join(layout.separator));
 for(const r of records)lines.push(file.fields.map(x=>gafCell(r[x.key],layout)).join(layout.separator));
 return lines.map(l=>l+layout.eol).join('');
}
// Lector del mismo diseño (ida y vuelta, y comparación con un archivo de referencia). Exige el encabezado exacto.
export function readGafFile(layout,fileId,bytes){
 const file=layout.files[fileId];if(!file)throw Error('Archivo para GAF desconocido.');
 const text=bytes instanceof Uint8Array?gafDecode(bytes):String(bytes);
 if(text&&!text.endsWith(layout.eol))throw Error('El archivo no termina en un renglón completo.');
 const lines=text?text.slice(0,-layout.eol.length).split(layout.eol):[];
 if(layout.header){if(lines.shift()!==file.fields.map(x=>x.label).join(layout.separator))throw Error('El encabezado no corresponde al diseño '+layout.id+' ('+file.label+').');}
 return lines.map((line,i)=>{const cells=line.split(layout.separator);if(cells.length!==file.fields.length)throw Error(`Renglón ${i+1}: tiene ${cells.length} campos y el diseño lleva ${file.fields.length}.`);return Object.fromEntries(file.fields.map((x,j)=>[x.key,cells[j]===''?null:cells[j]]));});
}

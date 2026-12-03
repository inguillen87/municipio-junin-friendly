// Diseños de registro de los archivos del F.931 que el municipio entrega a la Contaduría General de la
// Provincia por su web SIPRESS (463 posiciones + CRLF, Windows-1252, sin BOM). Son el diseño estándar de
// SICOSS hasta el campo 57 (own-f931-contract.js trae los 60 del manual V47.5) y se decodificaron campo por
// campo sobre los archivos de agosto de 2026. Acá sólo hay estructura y estadísticas de forma: ningún dato
// de personas ni importes.
//
// Circuito real (carpeta de agosto de 2026, acuses de SIPRESS): GRH saca un TXT de 463 con punto decimal →
// se importa en el aplicativo SICOSS de escritorio con un formato de 57 campos definido por el usuario → se
// imprime el F.931 → el mismo aplicativo exporta el «Expo» (463 con coma, marcas T/F) → el «Expo» se sube a
// SIPRESS, que devuelve un acuse por nómina. El municipio no presenta nada ante ARCA.
import {F931_FIELDS} from './own-f931-contract.js';

export const F931_GRH_RECORD_WIDTH=463;
export const F931_GRH_OBSERVED=Object.freeze({period:'2026-08',records:Object.freeze({general:790,jurisdiction_42:742,jurisdiction_55:112})});
// Constante que GRH escribe en el campo 20 (descripción pública de la zona 49 de la tabla de SICOSS).
export const F931_GRH_ZONE_TEXT='MENDOZA    , Resto de la Provincia';

// kind:
//  digits → dígitos, ancho fijo, ceros a la izquierda.
//  text   → Windows-1252, alineado a la izquierda, espacios a la derecha.
//  code   → un carácter literal.
//  flag   → marca del aplicativo SICOSS: T (sí) o F (no).
//  blank  → GRH siempre lo deja en espacios.
//  money  → importe en centavos. Formas de escritura observadas:
//           point: (ancho-3) dígitos + '.' + 2 decimales («000001234.56»)
//           zeros: todo ceros, sin punto decimal (sólo para importe cero)
//           blank: todo espacios (sólo para importe cero)
//           comma: como point pero con coma («000001234,56»); es la única forma del diseño del aplicativo
// source:
//  identity → identidad propia conservada (CUIL, nombre).
//  fiscal   → Datos fiscales del legajo y período (dato variable por persona).
//  agreement→ convenio conservado en el cierre (ver F931_GRH_ACTIVITY_BY_AGREEMENT).
//  constant → GRH escribe siempre el mismo valor en las tres muestras (1.644 registros).
//  close    → importes de los cierres propios del período.
//  profile  → depende del código de actividad (ver F931_GRH_ACTIVITY_PROFILES).
const spec=[
 [1,'digits','identity','CUIL de la persona. 11 dígitos, sin guiones.'],
 [2,'text','identity','Apellido y nombre en mayúsculas, cortado a 30 posiciones.'],
 [3,'digits','fiscal','Cónyuge: 1 = sí, 0 = no. GRH escribía 0 sólo si el estado civil era soltero/a y 1 en cualquier otro caso. Muestra: 1 en 69 % de General.'],
 [4,'digits','fiscal','Cantidad de hijos, dos dígitos. GRH contaba, aproximadamente, los hijos cargados en el legajo sin baja y menores de 18 años (esa regla explica 95 % de los registros de agosto de 2026; la regla exacta de GRH no se conoce). Muestra: de 00 a 05.'],
 [5,'digits','constant','Situación. GRH escribe siempre 01.','01'],
 [6,'digits','constant','Condición. GRH escribe siempre 01.','01'],
 [7,'digits','agreement','Actividad según el convenio conservado en el cierre: 076 para los convenios docentes (5, 12, 13 y 14) y 019 para el resto, como GRH.'],
 [8,'digits','constant','Zona. GRH escribe siempre 49.','49'],
 [9,'digits','constant','Porcentaje de aporte adicional. GRH escribe siempre 00000 (sin separador).','00000'],
 [10,'digits','constant','Modalidad de contratación. GRH escribe siempre 008.','008'],
 [11,'digits','constant','Obra social. GRH escribe siempre 000000.','000000'],
 [12,'digits','constant','Adherentes. GRH escribe siempre 00.','00'],
 [13,'money','close','Remuneración total: concepto 993 (total de haberes sujetos) de todas las liquidaciones elegidas del mes, como GRH.','point'],
 [14,'money','profile','Remuneración imponible 1.'],
 [15,'money','constant','Asignaciones familiares pagadas. GRH escribe siempre ceros.','zeros'],
 [16,'money','constant','Aporte voluntario. GRH escribe siempre ceros.','zeros'],
 [17,'money','constant','Adicional de obra social. GRH escribe siempre ceros.','zeros'],
 [18,'money','constant','Excedentes de aportes de seguridad social. GRH escribe siempre ceros.','zeros'],
 [19,'money','constant','Excedentes de aportes de obra social. GRH escribe siempre ceros.','zeros'],
 [20,'text','constant','Provincia y localidad. GRH escribe siempre el mismo texto de zona.',F931_GRH_ZONE_TEXT],
 [21,'money','profile','Remuneración imponible 2.'],
 [22,'money','profile','Remuneración imponible 3.'],
 [23,'money','profile','Remuneración imponible 4.'],
 [24,'digits','constant','Siniestrado. GRH escribe siempre 00.','00'],
 [25,'digits','constant','Marca de reducción. GRH escribe siempre 0.','0'],
 [26,'money','constant','Capital de recomposición LRT. GRH escribe siempre ceros.','zeros'],
 [27,'code','constant','Tipo de empresa. GRH escribe siempre G.','G'],
 [28,'money','constant','Aporte adicional de obra social. GRH lo deja siempre en blanco.','blank'],
 [29,'digits','constant','Régimen. GRH escribe siempre 1.','1'],
 [30,'digits','constant','Situación de revista 1. GRH escribe siempre 01.','01'],
 [31,'digits','constant','Día de inicio de la situación de revista 1. GRH escribe siempre 01.','01'],
 [32,'blank','constant','Situación de revista 2. GRH la deja siempre en blanco.'],
 [33,'blank','constant','Día de inicio de la situación de revista 2. GRH lo deja siempre en blanco.'],
 [34,'blank','constant','Situación de revista 3. GRH la deja siempre en blanco.'],
 [35,'blank','constant','Día de inicio de la situación de revista 3. GRH lo deja siempre en blanco.'],
 [36,'money','close','Sueldo: remuneración total menos SAC.','point'],
 [37,'money','close','SAC: conceptos 3 (aguinaldo) y 203 (SAC retroactivo) incluidos en la remuneración total.','point'],
 [38,'money','constant','Horas extras. GRH lo deja siempre en blanco.','blank'],
 [39,'money','constant','Zona desfavorable. GRH lo deja siempre en blanco.','blank'],
 [40,'money','constant','Vacaciones. GRH lo deja siempre en blanco.','blank'],
 [41,'digits','constant','Días trabajados. GRH escribe siempre 000000030.','000000030'],
 [42,'money','profile','Remuneración imponible 5.'],
 [43,'digits','constant','Trabajador convencionado. GRH escribe siempre 1.','1'],
 [44,'money','profile','Remuneración imponible 6.'],
 [45,'digits','constant','Tipo de operación. GRH escribe siempre 0.','0'],
 [46,'money','constant','Adicionales. GRH escribe siempre ceros.','zeros'],
 [47,'money','constant','Premios. GRH escribe siempre ceros.','zeros'],
 [48,'money','profile','Remuneración Dto. 788/05 (remuneración 8).'],
 [49,'money','profile','Remuneración imponible 7.'],
 [50,'digits','constant','Cantidad de horas extras. GRH escribe siempre 000.','000'],
 [51,'money','constant','Conceptos no remunerativos. GRH escribe siempre ceros.','zeros'],
 [52,'money','constant','Maternidad. GRH escribe siempre ceros.','zeros'],
 [53,'money','constant','Rectificación de remuneración. GRH escribe siempre ceros.','zeros'],
 [54,'money','profile','Remuneración imponible 9.'],
 [55,'money','constant','Contribución tarea diferencial. GRH escribe siempre ceros.','zeros'],
 [56,'digits','constant','Horas trabajadas. GRH escribe siempre 000.','000'],
 [57,'digits','constant','Seguro colectivo de vida obligatorio. GRH escribe siempre 0.','0'],
];
// Un diseño es sólo datos: identificador, de dónde sale, campos (número del manual, tipo, origen, nota,
// constante o forma) y perfiles por actividad. Las posiciones y los nombres salen del diseño posicional
// público (F931_FIELDS), así que una versión nueva se agrega con una definición más en este archivo y sus
// pruebas: el generador, la planilla de control y la pantalla no cambian.
function defineLayout({id,label,exportLabel,basis,status,spec,profiles,activityByAgreement,amountForm='point',fileSuffix='',capsImponible1=false,zeroRule=false,presented=false}){
 const fields=spec.map(([number,kind,source,note,fixed])=>{
  const ref=F931_FIELDS[number-1];
  return Object.freeze({number,label:ref.label,from:ref.from,to:ref.to,width:ref.width,kind,source,note,
   // Para importes constantes o a confirmar, `constant` es la forma de escribir el cero; para el resto, el texto literal.
   constant:source==='constant'||source==='decision'?(kind==='blank'?'':fixed):null,
   form:kind==='money'&&source==='close'?fixed:null});
 }).map(f=>{if(f.kind==='money'&&amountForm==='comma'&&(f.constant??f.form??'comma')!=='comma')throw Error('El diseño '+id+' escribe todos los importes con coma.');return f;
 });
 if(fields.some((f,i)=>f.number!==i+1||f.from!==(i?fields[i-1].to+1:1)))throw Error('El diseño '+id+' no es contiguo.');
 return Object.freeze({id,label,exportLabel,basis,status,amountForm,fileSuffix,capsImponible1,zeroRule,presented,recordWidth:fields.at(-1).to,fields:Object.freeze(fields),profiles,activityByAgreement,decisions:Object.freeze(fields.filter(f=>f.source==='decision').map(f=>f.number))});
}
// Qué base imponible lleva la remuneración total según la actividad, tal como lo hace GRH:
//  total   → igual a la remuneración total, con punto decimal.
//  zeros   → ceros sin punto decimal.
//  centavo → 0,01 fijo («000000000.01»), aun con remuneración total en cero.
// Observado en los 1.644 registros de las tres muestras, sin excepciones (incluidos los de total cero).
// GRH no aplica topes: la imponible 1 es siempre igual a la remuneración total.
export const F931_GRH_ACTIVITY_PROFILES=Object.freeze({
 '019':Object.freeze({label:'No docentes',fields:Object.freeze({14:'total',21:'total',22:'total',23:'total',42:'total',44:'zeros',48:'total',49:'zeros',54:'total'})}),
 '076':Object.freeze({label:'Docentes',fields:Object.freeze({14:'zeros',21:'total',22:'total',23:'zeros',42:'centavo',44:'total',48:'zeros',49:'total',54:'centavo'})}),
});

// Actividad según el convenio del legajo, como la tiene cargada GRH (tabla de convenios y código de
// actividad de cada legajo; coincide en los 854 legajos liquidados en agosto de 2026 y en todos los
// legajos activos del respaldo del 29/11/2026): convenios docentes → 076; el resto → 019.
// Un convenio que no está en esta tabla bloquea el archivo: no se supone una actividad.
export const F931_GRH_ACTIVITY_BY_AGREEMENT=Object.freeze({1:'019',2:'019',3:'019',4:'019',5:'076',6:'019',7:'019',8:'019',9:'019',10:'019',11:'019',12:'076',13:'076',14:'076'});
// Campos que el manual vigente agrega después de la posición 463. GRH nunca los escribió y no hay un
// archivo aceptado para comparar: van en cero sólo si quien descarga lo confirma (source 'decision').
const specOfficial=[...spec,
 [58,'money','decision','Importe a detraer Ley 27.430. No existe en el archivo de GRH. Se escribe en cero sólo con confirmación expresa.','point'],
 [59,'money','decision','Incremento salarial / asignación no remunerativa Dec. 438/2023. No existe en el archivo de GRH. Se escribe en cero sólo con confirmación expresa.','point'],
 [60,'money','decision','Remuneración imponible 11. No existe en el archivo de GRH. Se escribe en cero sólo con confirmación expresa.','point'],
];
// capsImponible1: la «Remuneración 1» la topea el aplicativo SICOSS (mínimo entre la base imponible máxima del mes y
// el remunerativo); GRH no topea. En los «Expo» de agosto de 2026 la imponible 1 de los cuatro sueldos más altos venía
// con un mismo tope. Es un parámetro oficial que cambia con cada movilidad y MuniControl no lo guarda: en estos diseños
// quien descarga lo informa; si no lo informa, la imponible 1 queda igual al total y la planilla de control lo avisa.
// zeroRule: regla observada en los «Expo» de agosto de 2026 para los registros sin remuneración (ver
// F931_ZERO_RULE): sólo tiene sentido en los diseños «Expo»; el de GRH los escribe como activos, tal cual GRH.
// presented: es el archivo que se sube a SIPRESS (el que tiene acuse).
// Diseño «Expo»: el que exporta el aplicativo SICOSS después de importar el TXT de GRH.
// Son los archivos que el municipio subió a SIPRESS en agosto de 2026 (los que tienen acuse). Mismas 463 posiciones y
// mismos 57 campos; cambia la escritura: todos los importes con coma y dos decimales (nunca en blanco ni en ceros
// sin decimales), marcas T/F en vez de 1/0, porcentaje «00,00», provincia «Mendoza» y las situaciones de revista
// 2 y 3 completas («01» con día «00»). Observado en 853 registros (742 + 111), sin excepciones de forma.
const EXPO_OVERRIDES=Object.freeze({
 3:['flag','fiscal','Cónyuge: T = sí, F = no.'],
 9:['text','constant','Porcentaje de aporte adicional. El aplicativo escribe siempre 00,00.','00,00'],
 20:['text','constant','Provincia y localidad. El aplicativo escribe siempre Mendoza.','Mendoza'],
 25:['flag','constant','Marca de reducción. El aplicativo escribe siempre F.','F'],
 28:['money','constant','Aporte adicional de obra social. El aplicativo escribe siempre 000000,00.','comma'],
 32:['digits','constant','Situación de revista 2. El aplicativo escribe siempre 01.','01'],
 33:['digits','constant','Día de inicio de la situación de revista 2. El aplicativo escribe siempre 00.','00'],
 34:['digits','constant','Situación de revista 3. El aplicativo escribe siempre 01.','01'],
 35:['digits','constant','Día de inicio de la situación de revista 3. El aplicativo escribe siempre 00.','00'],
 43:['flag','constant','Trabajador convencionado. El aplicativo escribe T; con la regla de registros sin remuneración, F en quien no cobró nada en el mes (11 de 11 en agosto de 2026).','T'],
 57:['flag','constant','Seguro colectivo de vida obligatorio. El aplicativo escribe siempre F.','F'],
});
const specExpo=spec.map(row=>{const [number,kind,source,note,fixed]=row,o=EXPO_OVERRIDES[number];if(o)return [number,...o];return kind==='money'?[number,kind,source,note.replace('GRH lo deja siempre en blanco','GRH lo deja en blanco y el aplicativo escribe cero con coma').replace('GRH escribe siempre ceros','El aplicativo escribe cero con coma'),source==='profile'?undefined:'comma']:row;});
export const F931_EXPORT_LAYOUTS=Object.freeze({
 'grh-463.2026-08':defineLayout({id:'grh-463.2026-08',label:'463 posiciones con punto decimal, como lo sacaba GRH (insumo para importar en el aplicativo SICOSS; no es el que se sube a SIPRESS)',
  exportLabel:'Archivo de 463 posiciones con el mismo diseño que GRH. Es el insumo que se importa en el aplicativo SICOSS; el que se sube a SIPRESS es el «Expo» con coma. No es una presentación ante ARCA.',
  basis:'Decodificado campo por campo sobre los tres archivos reales de GRH de agosto de 2026 (1.644 registros). Son los primeros 57 campos del diseño estándar de SICOSS. Sirve para importarlo en el aplicativo SICOSS con el formato de 57 campos que la oficina tiene guardado, o para comparar con GRH.',
  status:'observed',spec,profiles:F931_GRH_ACTIVITY_PROFILES,activityByAgreement:F931_GRH_ACTIVITY_BY_AGREEMENT}),
 'aplicativo-463.2026-08':defineLayout({id:'aplicativo-463.2026-08',label:'«Expo» de 463 posiciones con coma decimal (el que exporta el aplicativo SICOSS y se sube a SIPRESS)',
  exportLabel:'Archivo «Expo» para la Contaduría General de la Provincia (se sube a SIPRESS): 463 posiciones, coma decimal, mismo diseño que los «Expo» con acuse de agosto de 2026. No es una presentación ante ARCA.',
  basis:'Decodificado de los archivos «Expo» de agosto de 2026 (853 registros), que son los que SIPRESS recibió y acusó. Es el diseño estándar de SICOSS hasta el campo 57, con la escritura del aplicativo: coma decimal y marcas T/F. Nada en la evidencia indica que SIPRESS haya dejado de aceptarlo.',
  status:'observed',spec:specExpo,profiles:F931_GRH_ACTIVITY_PROFILES,activityByAgreement:F931_GRH_ACTIVITY_BY_AGREEMENT,amountForm:'comma',fileSuffix:' EXPO',capsImponible1:true,zeroRule:true,presented:true}),
 'sicoss-499.v47-5':defineLayout({id:'sicoss-499.v47-5',label:'499 posiciones con punto decimal (60 campos del manual V47.5; ningún archivo así fue aceptado: sólo si la Contaduría General lo pide)',
  exportLabel:'Archivo de 499 posiciones (manual oficial V47.5: el de GRH más los campos 58, 59 y 60). No hay ningún archivo de 499 aceptado por SIPRESS para comparar: usalo sólo si la Contaduría General de la Provincia lo pide. No es una presentación ante ARCA.',
  basis:'Los 60 campos del manual oficial V47.5. Los primeros 57 se escriben igual que en el archivo de GRH; los campos 58, 59 y 60 son nuevos. No hay evidencia de que SIPRESS lo pida: en agosto de 2026 aceptó el de 463 y GRH seguía sacando sólo ese a fines de noviembre.',
  status:'manual_only',spec:specOfficial,profiles:F931_GRH_ACTIVITY_PROFILES,activityByAgreement:F931_GRH_ACTIVITY_BY_AGREEMENT}),
 'aplicativo-499.v47-5':defineLayout({id:'aplicativo-499.v47-5',label:'«Expo» de 499 posiciones con coma decimal (60 campos del manual V47.5; ningún archivo así fue aceptado: sólo si la Contaduría General lo pide)',
  exportLabel:'Archivo «Expo» de 499 posiciones (manual oficial V47.5 con coma decimal: el «Expo» más los campos 58, 59 y 60). No hay ningún archivo de 499 aceptado por SIPRESS para comparar: usalo sólo si la Contaduría General de la Provincia lo pide. No es una presentación ante ARCA.',
  basis:'Los 60 campos del manual oficial V47.5 escritos como los «Expo» de agosto de 2026 (coma decimal, marcas T/F); los campos 58, 59 y 60 son nuevos. No hay evidencia de que SIPRESS lo pida: en agosto de 2026 aceptó el de 463.',
  status:'manual_only',spec:[...specExpo,...specOfficial.slice(57).map(([n,kind,source,note])=>[n,kind,source,note,'comma'])],profiles:F931_GRH_ACTIVITY_PROFILES,activityByAgreement:F931_GRH_ACTIVITY_BY_AGREEMENT,amountForm:'comma',fileSuffix:' EXPO',capsImponible1:true,zeroRule:true}),
});
export const F931_GRH_LAYOUT_ID='grh-463.2026-08';
export const F931_GRH_FIELDS=F931_EXPORT_LAYOUTS[F931_GRH_LAYOUT_ID].fields;
export function f931ExportLayout(id){const layout=Object.hasOwn(F931_EXPORT_LAYOUTS,id)?F931_EXPORT_LAYOUTS[id]:null;if(!layout)throw Error('Elegí un diseño de archivo disponible.');return layout;}
// Diseño que se presenta: el «Expo» de 463 con coma, para todos los períodos. Hasta el 3/12/2026 la pantalla
// sugería el de 499 desde 2026-12; esa regla no tenía respaldo (el respaldo de GRH del 29/11/2026 seguía con un
// solo reporte de 463 y los acuses de SIPRESS son de archivos de 463). Si SIPRESS cambia, se elige otro a mano.
export const F931_PRESENTED_LAYOUT_ID='aplicativo-463.2026-08';
export function f931DefaultLayoutId(){return F931_PRESENTED_LAYOUT_ID;}
// Regla observada para los registros sin remuneración (cruce de los «Expo» de agosto de 2026 con los TXT de GRH):
//  · sin ningún haber en todo el mes → se informa con situación 13 y situación de revista 1 = 13 (licencia sin goce
//    en la tabla de SICOSS) y trabajador convencionado = no (11 de 11 casos; el aplicativo no admite un activo en cero);
//  · con cero en esta nómina pero con haber en la otra → se quita de la nómina donde tiene cero (1 de 1 caso).
export const F931_ZERO_RULE=Object.freeze({situation:'13',revista1:'13',conventioned:'F',fields:Object.freeze({situation:5,revista1:30,conventioned:43})});
// Diferencias entre dos diseños, campo por campo: agregados, quitados y cambiados (posición, ancho, tipo, origen o constante).
export function f931LayoutDiff(fromId,toId){
 const a=f931ExportLayout(fromId),b=f931ExportLayout(toId),byNumber=new Map(a.fields.map(f=>[f.number,f])),seen=new Set(),added=[],changed=[];
 for(const f of b.fields){const old=byNumber.get(f.number);seen.add(f.number);if(!old){added.push(f);continue;}const keys=['from','width','kind','source','constant','form'].filter(k=>old[k]!==f[k]);if(keys.length)changed.push({number:f.number,label:f.label,keys});}
 return Object.freeze({from:a.id,to:b.id,widthFrom:a.recordWidth,widthTo:b.recordWidth,added,removed:a.fields.filter(f=>!seen.has(f.number)),changed});
}

// ── Windows-1252 ────────────────────────────────────────────────────────────────────────────────
const CP1252_HIGH=Object.freeze({0x80:0x20ac,0x82:0x201a,0x83:0x0192,0x84:0x201e,0x85:0x2026,0x86:0x2020,0x87:0x2021,0x88:0x02c6,0x89:0x2030,0x8a:0x0160,0x8b:0x2039,0x8c:0x0152,0x8e:0x017d,0x91:0x2018,0x92:0x2019,0x93:0x201c,0x94:0x201d,0x95:0x2022,0x96:0x2013,0x97:0x2014,0x98:0x02dc,0x99:0x2122,0x9a:0x0161,0x9b:0x203a,0x9c:0x0153,0x9e:0x017e,0x9f:0x0178});
const CP1252_BY_CODE=new Map(Object.entries(CP1252_HIGH).map(([byte,code])=>[code,Number(byte)]));
export function cp1252Byte(char){
 const code=char.codePointAt(0);
 if(code<0x80||code>=0xa0&&code<=0xff)return code;
 return CP1252_BY_CODE.get(code)??null;
}
// Un carácter por byte. Rechaza lo que Windows-1252 no puede representar: nunca lo reemplaza por «?».
export function encodeCp1252(text){
 const chars=[...text],bytes=new Uint8Array(chars.length);
 for(let i=0;i<chars.length;i++){const byte=cp1252Byte(chars[i]);if(byte===null)throw Error('El carácter «'+chars[i]+'» no existe en Windows-1252.');bytes[i]=byte;}
 return bytes;
}
export function decodeCp1252(bytes){
 let text='';
 for(const byte of bytes){if(byte>=0x80&&byte<0xa0){const code=CP1252_HIGH[byte];if(code===undefined)throw Error('El byte 0x'+byte.toString(16)+' no está definido en Windows-1252.');text+=String.fromCodePoint(code);}else text+=String.fromCharCode(byte);}
 return text;
}

// ── Campos ──────────────────────────────────────────────────────────────────────────────────────
const need=(ok,message)=>{if(!ok)throw Error(message);};
const where=f=>'Campo '+f.number+' ('+f.label+')';
export const F931_GRH_MAX_CENTS=99999999999n; // 999.999.999,99 en 12 posiciones
// Importe en centavos (BigInt, no negativo) escrito en una de las tres formas observadas.
export function f931MoneyText(cents,width,form){
 need(typeof cents==='bigint'&&cents>=0n,'El importe debe ser un entero de centavos no negativo.');
 if(form==='zeros'||form==='blank'){need(cents===0n,'La forma «'+form+'» sólo representa el importe cero.');return (form==='zeros'?'0':' ').repeat(width);}
 need(form==='point'||form==='comma','Forma de importe desconocida.');
 const digits=cents.toString().padStart(3,'0'),whole=digits.slice(0,-2);
 need(whole.length<=width-3,'El importe no entra en '+width+' posiciones.');
 return whole.padStart(width-3,'0')+(form==='point'?'.':',')+digits.slice(-2);
}
function parseMoney(raw,f,amountForm){
 const sign=amountForm==='comma'?',':'.',shaped=raw.length>3&&new RegExp('^\\d{'+(raw.length-3)+'}\\'+sign+'\\d{2}$').test(raw);
 if(amountForm==='comma'){need(shaped,where(f)+': se esperaba un importe con coma y dos decimales.');return {form:'comma',cents:BigInt(raw.replace(',','')).toString()};}
 if(/^ +$/.test(raw))return {form:'blank',cents:'0'};
 if(/^0+$/.test(raw))return {form:'zeros',cents:'0'};
 need(shaped,where(f)+': no tiene una de las formas de importe del diseño.');
 return {form:'point',cents:BigInt(raw.replace('.','')).toString()};
}
// Registro (texto de 463 caracteres ya decodificado) → valores tipados. Estricto: cualquier forma
// que no sea del diseño se rechaza con el número de campo.
export function parseF931Record(line,layoutId=F931_GRH_LAYOUT_ID){
 const layout=f931ExportLayout(layoutId);
 need(typeof line==='string'&&line.length===layout.recordWidth,'El registro debe tener '+layout.recordWidth+' posiciones.');
 return layout.fields.map(f=>{
  const raw=line.slice(f.from-1,f.to);
  if(f.kind==='money')return {number:f.number,...parseMoney(raw,f,layout.amountForm)};
  if(f.kind==='flag'){need(raw==='T'||raw==='F',where(f)+': se esperaba T o F.');return {number:f.number,value:raw};}
  if(f.kind==='digits'){need(/^\d+$/.test(raw),where(f)+': se esperaban dígitos.');return {number:f.number,value:raw};}
  if(f.kind==='blank'){need(/^ +$/.test(raw),where(f)+': se esperaban espacios.');return {number:f.number,value:''};}
  if(f.kind==='code'){need(/^[\x21-\x7e]$/.test(raw),where(f)+': se esperaba un carácter.');return {number:f.number,value:raw};}
  need(!/[\x00-\x1f\x7f]/.test(raw),where(f)+': contiene caracteres de control.');
  return {number:f.number,value:raw.replace(/ +$/,'')};
 });
}
// Valores tipados → registro. Inversa exacta de parseF931Record.
export function formatF931Record(values,layoutId=F931_GRH_LAYOUT_ID){
 const layout=f931ExportLayout(layoutId);
 need(Array.isArray(values)&&values.length===layout.fields.length,'El registro necesita sus '+layout.fields.length+' campos.');
 let line='';
 for(const [i,f] of layout.fields.entries()){
  const v=values[i];need(v&&v.number===f.number,where(f)+': falta o está fuera de orden.');
  let text;
  if(f.kind==='money'){need(layout.amountForm!=='comma'||v.form==='comma',where(f)+': este diseño escribe todos los importes con coma.');need(layout.amountForm==='comma'||v.form!=='comma',where(f)+': este diseño no usa coma decimal.');text=f931MoneyText(BigInt(v.cents),f.width,v.form);}
  else if(f.kind==='flag'){need(v.value==='T'||v.value==='F',where(f)+': debe ser T o F.');text=v.value;}
  else if(f.kind==='digits'){need(typeof v.value==='string'&&/^\d+$/.test(v.value)&&v.value.length===f.width,where(f)+': debe tener exactamente '+f.width+' dígitos.');text=v.value;}
  else if(f.kind==='blank'){need(v.value==='',where(f)+': el diseño lo deja en blanco.');text=' '.repeat(f.width);}
  else if(f.kind==='code'){need(typeof v.value==='string'&&/^[\x21-\x7e]$/.test(v.value),where(f)+': debe ser un carácter.');text=v.value;}
  else{need(typeof v.value==='string'&&[...v.value].length<=f.width&&!/[\x00-\x1f\x7f]/.test(v.value)&&!/ $/.test(v.value)&&[...v.value].every(c=>cp1252Byte(c)!==null),where(f)+': texto inválido o más largo que '+f.width+' posiciones.');text=v.value+' '.repeat(f.width-[...v.value].length);}
  line+=text;
 }
 return line;
}
// Archivo completo: cada registro termina en CRLF, también el último. Sin BOM.
export function parseF931File(bytes,layoutId=F931_GRH_LAYOUT_ID){
 const width=f931ExportLayout(layoutId).recordWidth;
 need(bytes instanceof Uint8Array&&bytes.length>0,'El archivo está vacío o no se recibió como bytes.');
 const size=width+2;need(bytes.length%size===0,'El tamaño del archivo no es múltiplo de '+size+' bytes ('+width+' + CRLF).');
 const records=[];
 for(let offset=0;offset<bytes.length;offset+=size){
  need(bytes[offset+size-2]===0x0d&&bytes[offset+size-1]===0x0a,'El registro '+(offset/size+1)+' no termina en CRLF.');
  try{records.push(parseF931Record(decodeCp1252(bytes.subarray(offset,offset+size-2)),layoutId));}catch(error){throw Error('Registro '+(offset/size+1)+': '+error.message);}
 }
 return records;
}
export function formatF931File(records,layoutId=F931_GRH_LAYOUT_ID){
 const width=f931ExportLayout(layoutId).recordWidth;
 need(Array.isArray(records)&&records.length>0,'El archivo necesita al menos un registro.');
 const size=width+2,bytes=new Uint8Array(records.length*size);
 for(const [i,record] of records.entries()){const encoded=encodeCp1252(formatF931Record(record,layoutId));if(encoded.length!==width)throw Error('Un registro no mide '+width+' bytes.');bytes.set(encoded,i*size);bytes[i*size+size-2]=0x0d;bytes[i*size+size-1]=0x0a;}
 return bytes;
}

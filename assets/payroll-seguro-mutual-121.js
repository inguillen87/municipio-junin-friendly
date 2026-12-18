// Seguro Mutual 121: el archivo que la oficina manda cada mes a la Caja de Seguro Mutual, con el diseño del reporte
// «Exportacion Seguro Mutual» de GRH (14 columnas = 121 posiciones) y de los dos archivos de agosto de 2026.
// MuniControl arma y descarga el archivo; no lo presenta ante nadie: lo manda la oficina.
//
// Este módulo sólo escribe y lee renglones. No calcula importes ni completa datos: recibe cada valor explícito.
// Los retroactivos 666/667/668 NO tienen columna en el diseño (GRH los calcula en la consulta pero no los escribe);
// quien arma el archivo decide qué hacer con ellos y lo muestra en el control (ver own-agency-files-model.js).
import { cp1252Text, fixedWidthBytes, fixedWidthLines } from './fixed-width-1252.js';

export const SEGURO_MUTUAL_121_VERSION = 'payroll-seguro-mutual-121.v1';
export const SEGURO_MUTUAL_121_WIDTH = 121;
export const SEGURO_MUTUAL_121_MAX_CENTS = 9999999n;

// Valores cuyo significado no está documentado: se escriben como en la muestra y en la consulta de GRH, con nombre
// propio para que la planilla de control los muestre y se puedan cambiar si la Caja indica otra cosa.
export const SEGURO_MUTUAL_121_DEFAULTS = Object.freeze({
  // Columna «C3» (pos. 1–8), una por jurisdicción. Qué significa cada mitad no está determinado.
  policyCodes: Object.freeze({ '42': '00010039', '55': '00020008' }),
  // Cinco dígitos con que empieza el nombre del archivo observado en agosto de 2026. La hoja de control de la oficina
  // de la jurisdicción 42 se llama 10039 + fecha (coincide con «C3»), pero el archivo se llama 10003 + fecha.
  fileCodes: Object.freeze({ '42': '10003', '55': '20008' }),
  cahi: '00',            // pos. 106–107, columna «Cahi»
  sede: 'N',             // pos. 108, columna «Sede»
  c600: '000000000',     // pos. 109–117, columna «c600»
  pie: '0000',           // pos. 118–121, columna «Pie»
});
// Tipo de documento de GRH (codi_47) → código del archivo. Distinto del de OSEP.
export const SEGURO_MUTUAL_DOCUMENT_TYPES = Object.freeze({ 1: '1', 2: '2', 3: '3', 4: '5', 5: '4', 6: '6' });
// En la muestra de agosto todos los renglones llevan «1» (DNI).
export const SEGURO_MUTUAL_DNI_CODE = '1';

export const SEGURO_MUTUAL_121_FIELDS = Object.freeze([
  { id: 'policyCode', start: 1, end: 8, grh: 'C3', kind: 'digits', meaning: 'Código por jurisdicción (configurable)' },
  { id: 'date', start: 9, end: 16, grh: 'Peri', kind: 'date', meaning: 'Fecha de la liquidación AAAAMMDD' },
  { id: 'documentTypeCode', start: 17, end: 17, grh: 'TipoDoc', kind: 'documentType', meaning: 'Tipo de documento' },
  { id: 'cuil', start: 18, end: 28, grh: 'CUIL', kind: 'digits', meaning: 'CUIL, 11 dígitos' },
  { id: 'name', start: 29, end: 68, grh: 'Nombre', kind: 'text', meaning: 'Apellido y nombre' },
  { id: 'c606Cents', start: 69, end: 75, grh: 'c606', kind: 'cents', meaning: 'Seguro mutual titular (606), centavos' },
  { id: 'c607Cents', start: 76, end: 82, grh: 'c607', kind: 'cents', meaning: 'Seguro mutual cónyuge (607), centavos' },
  { id: 'c612Cents', start: 83, end: 89, grh: 'c612', kind: 'cents', meaning: 'Seguro mutual hijo (612), centavos' },
  { id: 'birthDate', start: 90, end: 97, grh: 'fecnac', kind: 'optionalDate', meaning: 'Fecha de nacimiento AAAAMMDD (o 8 espacios)' },
  { id: 'entryDate', start: 98, end: 105, grh: 'fecIng', kind: 'optionalDate', meaning: 'Fecha de ingreso AAAAMMDD (o 8 espacios)' },
  { id: 'cahi', start: 106, end: 107, grh: 'Cahi', kind: 'constant', meaning: 'Constante «Cahi» (configurable)' },
  { id: 'sede', start: 108, end: 108, grh: 'Sede', kind: 'constant', meaning: 'Constante «Sede» (configurable)' },
  { id: 'c600', start: 109, end: 117, grh: 'c600', kind: 'constant', meaning: 'Constante «c600» (configurable)' },
  { id: 'pie', start: 118, end: 121, grh: 'Pie', kind: 'constant', meaning: 'Constante «Pie» (configurable)' },
].map(Object.freeze));

export class SeguroMutual121Error extends Error {
  constructor(code, message) { super(message); this.name = 'SeguroMutual121Error'; this.code = code; }
}
const fail = (code, message) => { throw new SeguroMutual121Error(code, message); };
const width = field => field.end - field.start + 1;
const DATE = /^(19|20)\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/;
const realDate = value => DATE.test(value) && (() => { const d = new Date(Date.UTC(+value.slice(0, 4), +value.slice(4, 6) - 1, +value.slice(6))); return d.getUTCMonth() === +value.slice(4, 6) - 1; })();

function fieldText(field, value, at) {
  const size = width(field), where = 'Renglón ' + at + ', ' + field.meaning + ': ';
  if (field.kind === 'digits') {
    if (typeof value !== 'string' || !new RegExp('^\\d{' + size + '}$').test(value)) fail('SEGURO_121_DIGITS', where + 'hacen falta exactamente ' + size + ' dígitos.');
    return value;
  }
  if (field.kind === 'date' || field.kind === 'optionalDate') {
    if (field.kind === 'optionalDate' && value === null) return ' '.repeat(size);
    if (typeof value !== 'string' || !realDate(value)) fail('SEGURO_121_DATE', where + 'hace falta una fecha AAAAMMDD válida.');
    return value;
  }
  if (field.kind === 'documentType') {
    if (typeof value !== 'string' || !/^[1-6]$/.test(value)) fail('SEGURO_121_DOCUMENT_TYPE', where + 'hace falta un código de 1 a 6.');
    return value;
  }
  if (field.kind === 'text') {
    if (typeof value !== 'string' || !value.trim()) fail('SEGURO_121_NAME', where + 'falta.');
    const text = value.replace(/ +$/, '');
    if (!cp1252Text(text)) fail('SEGURO_121_CHARACTER', where + 'tiene un carácter que no existe en Windows-1252.');
    if ([...text].length > size) fail('SEGURO_121_NAME_LONG', where + 'supera las ' + size + ' posiciones; no se recorta.');
    return text.padEnd(size, ' ');
  }
  if (field.kind === 'cents') {
    if (typeof value !== 'string' || !/^(0|[1-9]\d{0,6})$/.test(value)) fail('SEGURO_121_CENTS', where + 'hacen falta centavos enteros, no negativos, de hasta 7 dígitos (no se trunca).');
    return value.padStart(size, '0');
  }
  // Constantes configurables: texto imprimible del ancho exacto.
  if (typeof value !== 'string' || [...value].length !== size || !/^[\x20-\x7e]+$/.test(value)) fail('SEGURO_121_CONSTANT', where + 'debe tener exactamente ' + size + ' caracteres.');
  return value;
}

/** Un renglón de 121 posiciones a partir de valores explícitos (ver SEGURO_MUTUAL_121_FIELDS). */
export function seguroMutual121Line(row, at = 1) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) fail('SEGURO_121_ROW', 'Renglón ' + at + ': no es un registro.');
  const known = new Set(SEGURO_MUTUAL_121_FIELDS.map(f => f.id));
  if (Object.keys(row).some(key => !known.has(key))) fail('SEGURO_121_FIELD_UNKNOWN', 'Renglón ' + at + ': tiene campos que el diseño no conoce.');
  const line = SEGURO_MUTUAL_121_FIELDS.map(field => fieldText(field, Object.hasOwn(row, field.id) ? row[field.id] : undefined, at)).join('');
  if ([...line].length !== SEGURO_MUTUAL_121_WIDTH) fail('SEGURO_121_WIDTH', 'Renglón ' + at + ': no ocupa 121 posiciones.');
  return line;
}

/**
 * Archivo completo: un renglón por CUIL, mismo código y misma fecha en todos, CRLF en cada renglón, Windows-1252.
 * No ordena: escribe los renglones en el orden recibido.
 */
export function renderSeguroMutual121(rows) {
  if (!Array.isArray(rows) || rows.length === 0) fail('SEGURO_121_ROWS', 'Hace falta al menos un renglón.');
  const seen = new Set(), totals = { c606Cents: 0n, c607Cents: 0n, c612Cents: 0n };
  const lines = rows.map((row, index) => {
    const line = seguroMutual121Line(row, index + 1);
    if (row.policyCode !== rows[0].policyCode || row.date !== rows[0].date) fail('SEGURO_121_MIXED', 'Renglón ' + (index + 1) + ': todos los renglones llevan el mismo código y la misma fecha.');
    if (seen.has(row.cuil)) fail('SEGURO_121_DUPLICATE', 'Renglón ' + (index + 1) + ': el CUIL ya está en el archivo (va un renglón por CUIL).');
    seen.add(row.cuil);
    for (const key of Object.keys(totals)) totals[key] += BigInt(row[key]);
    return line;
  });
  return Object.freeze({ version: SEGURO_MUTUAL_121_VERSION, lines: Object.freeze(lines), recordCount: lines.length,
    bytes: fixedWidthBytes(lines, SEGURO_MUTUAL_121_WIDTH),
    totalsCents: Object.freeze(Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, value.toString()]))) });
}

/** Lee un renglón de 121 posiciones y devuelve sus valores tal como están escritos. */
export function parseSeguroMutual121Line(line, at = 1) {
  if (typeof line !== 'string' || [...line].length !== SEGURO_MUTUAL_121_WIDTH) fail('SEGURO_121_WIDTH', 'Renglón ' + at + ': no ocupa 121 posiciones.');
  const chars = [...line], row = {};
  for (const field of SEGURO_MUTUAL_121_FIELDS) {
    const raw = chars.slice(field.start - 1, field.end).join('');
    if (field.kind === 'text') row[field.id] = raw.replace(/ +$/, '');
    else if (field.kind === 'cents') { if (!/^\d+$/.test(raw)) fail('SEGURO_121_CENTS', 'Renglón ' + at + ': ' + field.grh + ' no es numérico.'); row[field.id] = BigInt(raw).toString(); }
    else if (field.kind === 'optionalDate') row[field.id] = raw.trim() === '' ? null : raw;
    else row[field.id] = raw;
  }
  return row;
}

/** Archivo → renglones. Lo leído vuelve a escribirse idéntico con renderSeguroMutual121(rows). */
export function parseSeguroMutual121(bytes) {
  const { lines, finalLineEnding } = fixedWidthLines(bytes);
  if (!finalLineEnding) fail('SEGURO_121_FINAL_CRLF', 'El último renglón no termina en CRLF.');
  const rows = lines.map((line, index) => parseSeguroMutual121Line(line, index + 1));
  return Object.freeze({ version: SEGURO_MUTUAL_121_VERSION, rows, recordCount: rows.length });
}

/** Nombre del archivo: cinco dígitos por jurisdicción + fecha AAAAMMDD + «.txt». */
export function seguroMutual121FileName(fileCode, date) {
  if (typeof fileCode !== 'string' || !/^\d{5}$/.test(fileCode)) fail('SEGURO_121_FILE_CODE', 'El nombre del archivo empieza con cinco dígitos.');
  if (typeof date !== 'string' || !realDate(date)) fail('SEGURO_121_DATE', 'La fecha del nombre del archivo no es válida.');
  return fileCode + date + '.txt';
}

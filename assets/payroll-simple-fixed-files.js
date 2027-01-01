// Dos archivos chicos de ancho fijo que la oficina arma hoy a mano desde planillas Excel:
//
//  · «Legajo e importe», 18 posiciones (formato «RETRO» de GRH): legajo (8, ceros a la izquierda) + importe
//    `9999999.99` (10, punto decimal, ceros a la izquierda). Muestras: Arraigo `97MMAAAA.TXT`, Garantía `195MMAAAA.txt`.
//  · «Mayor dedicación y Full Time», 13 posiciones (formato «MAYOR y FULL» de GRH): DNI (8) + porcentaje con dos
//    decimales implícitos (5). Muestras: `MAYORES44MMAAAA.TXT`, `FULL95MMAAAA.TXT`.
//
// ASCII, CRLF en cada renglón, sin cabecera ni total. El concepto no viaja en el archivo: va en el nombre.
// Sólo escriben y leen renglones; no calculan nada. Puro: sin red ni DOM.
import { fixedWidthBytes, fixedWidthLines } from './fixed-width-1252.js';

export const LEGAJO_IMPORTE_18_WIDTH = 18;
export const DEDICATION_13_WIDTH = 13;
export const LEGAJO_IMPORTE_MAX_CENTS = 999999999n;
export const DEDICATION_MAX_HUNDREDTHS = 99999n;

export class SimpleFixedFileError extends Error {
  constructor(code, message) { super(message); this.name = 'SimpleFixedFileError'; this.code = code; }
}
const fail = (code, message) => { throw new SimpleFixedFileError(code, message); };
const CENTS = /^(0|[1-9]\d*)$/;

/** `legajo` de 1 a 8 dígitos y `cents` como texto de centavos enteros no negativos (hasta 9.999.999,99). */
export function legajoImporte18Line(row, at = 1) {
  if (!row || typeof row.legajo !== 'string' || !/^\d{1,8}$/.test(row.legajo)) fail('LEGAJO_18_LEGAJO', 'Renglón ' + at + ': el legajo debe tener de 1 a 8 dígitos.');
  if (typeof row.cents !== 'string' || !CENTS.test(row.cents) || BigInt(row.cents) > LEGAJO_IMPORTE_MAX_CENTS) fail('LEGAJO_18_AMOUNT', 'Renglón ' + at + ': el importe debe ser no negativo y entrar en 9999999.99 (no se trunca).');
  const cents = BigInt(row.cents);
  return row.legajo.padStart(8, '0') + (cents / 100n).toString().padStart(7, '0') + '.' + (cents % 100n).toString().padStart(2, '0');
}

function render(rows, line, width, key, label) {
  if (!Array.isArray(rows) || rows.length === 0) fail('SIMPLE_FILE_ROWS', 'Hace falta al menos un renglón.');
  const seen = new Set(); let total = 0n;
  const lines = rows.map((row, index) => {
    const text = line(row, index + 1), id = text.slice(0, 8);
    if (seen.has(id)) fail('SIMPLE_FILE_DUPLICATE', 'Renglón ' + (index + 1) + ': el ' + label + ' ya está en el archivo.');
    seen.add(id); total += BigInt(row[key]);
    return text;
  });
  return Object.freeze({ lines: Object.freeze(lines), recordCount: lines.length, total: total.toString(), bytes: fixedWidthBytes(lines, width) });
}

/** Archivo de 18 posiciones. No ordena: respeta el orden recibido. `total` son centavos. */
export const renderLegajoImporte18 = rows => render(rows, legajoImporte18Line, LEGAJO_IMPORTE_18_WIDTH, 'cents', 'legajo');

export function parseLegajoImporte18Line(line, at = 1) {
  if (typeof line !== 'string' || !/^\d{8}\d{7}\.\d{2}$/.test(line)) fail('LEGAJO_18_FORMAT', 'Renglón ' + at + ': no tiene el diseño de 18 posiciones (legajo de 8 e importe 9999999.99).');
  return { legajo: BigInt(line.slice(0, 8)).toString(), cents: BigInt(line.slice(8, 15) + line.slice(16)).toString() };
}

/** `dni` de 1 a 8 dígitos y `hundredths`: el porcentaje por 100 como texto entero (2500 = 25,00 %), hasta 99999. */
export function dedication13Line(row, at = 1) {
  if (!row || typeof row.dni !== 'string' || !/^\d{1,8}$/.test(row.dni) || /^0+$/.test(row.dni)) fail('DEDICATION_13_DNI', 'Renglón ' + at + ': el DNI debe tener de 1 a 8 dígitos.');
  if (typeof row.hundredths !== 'string' || !CENTS.test(row.hundredths) || BigInt(row.hundredths) > DEDICATION_MAX_HUNDREDTHS) fail('DEDICATION_13_PERCENT', 'Renglón ' + at + ': el porcentaje debe ser no negativo y entrar en 999,99 (no se trunca).');
  return row.dni.padStart(8, '0') + row.hundredths.padStart(5, '0');
}

/** Archivo de 13 posiciones. No ordena. `total` es la suma de porcentajes por 100 (sólo para control). */
export const renderDedication13 = rows => render(rows, dedication13Line, DEDICATION_13_WIDTH, 'hundredths', 'DNI');

export function parseDedication13Line(line, at = 1) {
  if (typeof line !== 'string' || !/^\d{13}$/.test(line)) fail('DEDICATION_13_FORMAT', 'Renglón ' + at + ': no tiene el diseño de 13 posiciones (DNI de 8 y porcentaje de 5).');
  return { dni: BigInt(line.slice(0, 8)).toString(), hundredths: BigInt(line.slice(8)).toString() };
}

function parse(bytes, line) {
  const { lines, finalLineEnding } = fixedWidthLines(bytes);
  return Object.freeze({ rows: lines.map((text, index) => line(text, index + 1)), recordCount: lines.length, finalLineEnding });
}
/** Archivo → renglones. `finalLineEnding` dice si el último renglón terminaba en CRLF. */
export const parseLegajoImporte18 = bytes => parse(bytes, parseLegajoImporte18Line);
export const parseDedication13 = bytes => parse(bytes, parseDedication13Line);

const monthYear = period => {
  if (typeof period !== 'string' || !/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(period)) fail('SIMPLE_FILE_PERIOD', 'El período debe ser AAAA-MM.');
  return period.slice(5) + period.slice(0, 4);
};
/** `97082026.TXT`, `195082026.TXT`: concepto + MMAAAA. */
export function legajoImporte18FileName(concept, period) {
  if (typeof concept !== 'string' || !/^[1-9]\d{0,8}$/.test(concept)) fail('SIMPLE_FILE_CONCEPT', 'Concepto inválido.');
  return concept + monthYear(period) + '.TXT';
}
/** `MAYORES44082026.TXT` y `FULL95082026.TXT`. */
export function dedication13FileName(concept, period) {
  if (!['44', '95'].includes(concept)) fail('SIMPLE_FILE_CONCEPT', 'El archivo de 13 posiciones es de Mayor dedicación (44) o Full Time (95).');
  return (concept === '44' ? 'MAYORES44' : 'FULL95') + monthYear(period) + '.TXT';
}

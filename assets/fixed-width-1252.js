// Texto de ancho fijo en Windows-1252 para los archivos que la oficina manda a OSEP y al Seguro Mutual.
// Tabla propia (sin TextEncoder/TextDecoder): un carácter que no existe en Windows-1252 nunca se reemplaza ni se
// recorta; quien llama lo manda a revisión. Puro: sin red ni DOM.
const EXTRA = Object.freeze([
  [0x20ac, 0x80], [0x201a, 0x82], [0x0192, 0x83], [0x201e, 0x84], [0x2026, 0x85], [0x2020, 0x86], [0x2021, 0x87],
  [0x02c6, 0x88], [0x2030, 0x89], [0x0160, 0x8a], [0x2039, 0x8b], [0x0152, 0x8c], [0x017d, 0x8e],
  [0x2018, 0x91], [0x2019, 0x92], [0x201c, 0x93], [0x201d, 0x94], [0x2022, 0x95], [0x2013, 0x96], [0x2014, 0x97],
  [0x02dc, 0x98], [0x2122, 0x99], [0x0161, 0x9a], [0x203a, 0x9b], [0x0153, 0x9c], [0x017e, 0x9e], [0x0178, 0x9f],
]);
const TO_BYTE = new Map(EXTRA), FROM_BYTE = new Map(EXTRA.map(([code, byte]) => [byte, code]));

/** Byte de un carácter imprimible en Windows-1252, o `undefined` si no existe (nunca se sustituye). */
export function cp1252Byte(ch) {
  const code = ch.codePointAt(0);
  return code >= 0x20 && code <= 0x7e || code >= 0xa0 && code <= 0xff ? code : TO_BYTE.get(code);
}
export const cp1252Text = value => typeof value === 'string' && [...value].every(ch => cp1252Byte(ch) !== undefined);

/** Renglones de ancho exacto → bytes con CRLF en cada renglón (también el último), sin BOM. */
export function fixedWidthBytes(lines, width, { finalLineEnding = true } = {}) {
  if (!Array.isArray(lines) || !Number.isSafeInteger(width) || width < 1) throw Error('Archivo de ancho fijo inválido.');
  const bytes = new Uint8Array(Math.max(0, lines.length * (width + 2) - (finalLineEnding || !lines.length ? 0 : 2)));
  let offset = 0;
  lines.forEach((line, index) => {
    if (typeof line !== 'string' || [...line].length !== width) throw Error('Un renglón no tiene ' + width + ' posiciones.');
    for (const ch of line) {
      const byte = cp1252Byte(ch);
      if (byte === undefined) throw Error('Carácter fuera de Windows-1252.');
      bytes[offset++] = byte;
    }
    if (finalLineEnding || index < lines.length - 1) { bytes[offset++] = 13; bytes[offset++] = 10; }
  });
  return bytes;
}

/**
 * Bytes → renglones. Exige CRLF entre renglones, sin BOM ni bytes de control. `finalLineEnding` dice si el último
 * renglón terminaba en CRLF (así el archivo se puede volver a escribir idéntico).
 */
export function fixedWidthLines(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) throw Error('El archivo está vacío o no se recibió como bytes.');
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) throw Error('El archivo trae marca BOM; el diseño no la admite.');
  const lines = []; let current = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i];
    if (byte === 13 && bytes[i + 1] === 10) { lines.push(current); current = ''; i += 1; continue; }
    if (byte < 0x20 || byte === 0x7f || [0x81, 0x8d, 0x8f, 0x90, 0x9d].includes(byte)) throw Error('El archivo contiene un byte de control o sin definición en Windows-1252 (renglón ' + (lines.length + 1) + ').');
    current += String.fromCodePoint(FROM_BYTE.get(byte) ?? byte);
  }
  const finalLineEnding = current === '';
  if (!finalLineEnding) lines.push(current);
  return { lines, finalLineEnding };
}

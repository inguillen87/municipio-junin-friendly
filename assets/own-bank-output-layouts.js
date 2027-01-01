// Diseños de los archivos de acreditación tal como los manda hoy la oficina de liquidaciones.
// Cada diseño tiene un armador y un lector que son inversos: leer un archivo y volver a armarlo
// devuelve los mismos bytes. No hay datos de personas en este archivo: sólo anchos, rellenos y
// constantes observadas en las muestras de agosto de 2026 y en las definiciones de reportes de GRH.
//
// Las constantes cuyo significado no se pudo confirmar con el banco están nombradas y agrupadas
// para que se puedan cambiar en un solo lugar (ver BNA_GT_LAYOUTS, CREDICOOP_OFFICE, HTC_OFFICE).

const need = (value, message) => { if (!value) throw Error(message); };
const digits = (value, width, label) => { const s = String(value); need(/^\d+$/.test(s) && s.length <= width, label + ' no entra en ' + width + ' dígitos. No se recortó.'); return s.padStart(width, '0'); };
const CRLF = '\r\n';

// ───────────────────────── Windows-1252 ─────────────────────────
const W1252_HIGH = new Map([['€',128],['‚',130],['ƒ',131],['„',132],['…',133],['†',134],['‡',135],['ˆ',136],['‰',137],['Š',138],['‹',139],['Œ',140],['Ž',142],['‘',145],['’',146],['“',147],['”',148],['•',149],['–',150],['—',151],['˜',152],['™',153],['š',154],['›',155],['œ',156],['ž',158],['Ÿ',159]]);
const W1252_LOW = new Map([...W1252_HIGH].map(([char, byte]) => [byte, char]));
/** Bytes Windows-1252 de un texto imprimible, o null si algún carácter no existe en esa codificación. */
export function win1252Bytes(text) {
  const out = [];
  for (const char of text) {
    const code = char.codePointAt(0), byte = code >= 32 && code <= 126 || code >= 160 && code <= 255 ? code : W1252_HIGH.get(char);
    if (byte === undefined) return null;
    out.push(byte);
  }
  return out;
}
export function win1252Text(bytes) {
  let out = '';
  for (const byte of bytes) { const char = byte >= 128 && byte <= 159 ? W1252_LOW.get(byte) : String.fromCharCode(byte); need(char !== undefined, 'El archivo tiene un byte que no existe en Windows-1252.'); out += char; }
  return out;
}
/** Une registros de texto en bytes Windows-1252, con CRLF también después del último. */
export function fixedWidthFile(lines, width) {
  const out = new Uint8Array(lines.length * (width + 2)); let offset = 0;
  for (const line of lines) {
    const bytes = win1252Bytes(line);
    need(bytes && bytes.length === width, 'Un registro no mide ' + width + ' posiciones en Windows-1252.');
    out.set(bytes, offset); out[offset + width] = 13; out[offset + width + 1] = 10; offset += width + 2;
  }
  return out;
}
/** Parte un archivo de ancho fijo en registros de texto. Exige CRLF en todos, incluido el último. */
export function fixedWidthLines(bytes, width) {
  need(bytes instanceof Uint8Array && bytes.length > 0 && bytes.length % (width + 2) === 0, 'El archivo no está formado por registros de ' + width + ' posiciones terminados en CRLF.');
  const lines = [];
  for (let offset = 0; offset < bytes.length; offset += width + 2) {
    need(bytes[offset + width] === 13 && bytes[offset + width + 1] === 10, 'Un registro no termina en CRLF.');
    const row = bytes.subarray(offset, offset + width);
    need(!row.includes(13) && !row.includes(10), 'Un registro tiene un fin de línea adentro.');
    lines.push(win1252Text(row));
  }
  return lines;
}
/** Orden de la oficina: legajo numérico ascendente (primero los más cortos). */
export function byEmployeeNumber(a, b) {
  const x = String(a).replace(/^0+(?=\d)/, ''), y = String(b).replace(/^0+(?=\d)/, '');
  return x.length - y.length || (x < y ? -1 : x > y ? 1 : 0);
}
const period = value => { const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value ?? ''); need(m, 'Indicá el período como AAAA-MM.'); return { year: m[1], month: String(Number(m[2])) }; };

// ───────────────────────── Banco Nación · GT_PAGOS (200) ─────────────────────────
// «oficina»: lo que hoy se sube al banco (GT_PAGOS.txt de agosto de 2026, 760 registros de detalle).
// «instructivo»: la variante del instructivo público del banco que MuniControl armaba hasta ahora.
// No se sabe cuál exige el banco; la oficina usa la primera todos los meses.
export const BNA_GT_LAYOUTS = Object.freeze({
  oficina: Object.freeze({
    id: 'bna-gt-pagos.oficina-junin.202608.v1',
    label: 'Igual al que manda hoy la oficina',
    // Pos. 35–49: legajo + mes sin cero + año + letra del tipo, completado con ceros a la derecha.
    reference: 'legajo_periodo_tipo',
    // Pos. 72–74. Constante observada en el 100 % de la muestra. Significado no confirmado
    // (se supone un código de tipo de documento del banco).
    documentType: '296',
    // Pos. 75–85: «000» + los ocho dígitos del medio del CUIL (el DNI), verificado en el 100 % de la muestra.
    documentNumber: 'dni_del_cuil',
    // Pos. 32–39 de la cabecera: en la muestra es el mismo día que la «Fecha de pago» de Santander.
    headerDate: 'creditDate',
    order: 'legajo',
    // M y V están observadas en archivos del banco. Las demás son la letra del tipo de liquidación de GRH
    // (la misma tabla que usa la comparación con GRH) y NO se vieron todavía en un GT_PAGOS.
    typeLetters: Object.freeze({ monthly: 'M', vacation: 'V', sac: 'S', final: 'F', first_fortnight: 'P', other: 'O' }),
    observedTypeLetters: Object.freeze(['M', 'V']),
  }),
  instructivo: Object.freeze({
    id: 'bna-gt-pagos.instructivo-publico.v1',
    label: 'Instructivo público del banco',
    reference: 'envio_orden', documentType: '102', documentNumber: 'cuil', headerDate: 'compensationDate', order: 'origen',
    typeLetters: Object.freeze({}), observedTypeLetters: Object.freeze([]),
  }),
});
const spaces = n => ' '.repeat(n);
/** Referencia de la oficina (pos. 35–49). */
export function bnaGtOfficeReference({ employeeNumber, period: p, letter }) {
  const { year, month } = period(p), legajo = String(employeeNumber);
  need(/^\d+$/.test(legajo), 'El legajo debe ser numérico para la referencia del archivo de Banco Nación.');
  need(/^[A-Z]$/.test(letter ?? ''), 'Falta la letra del tipo de liquidación para la referencia del archivo de Banco Nación.');
  const text = legajo.replace(/^0+(?=\d)/, '') + month + year + letter;
  need(text.length <= 15, 'La referencia (legajo, mes, año y letra) no entra en 15 posiciones. No se recortó.');
  return text.padEnd(15, '0');
}
function bnaGtReadOfficeReference(text, p) {
  const { year, month } = period(p), m = /^(\d+?)([A-Z])(0*)$/.exec(text);
  need(m && m[1].endsWith(month + year) && m[1].length > (month + year).length, 'La referencia de un registro no corresponde al período indicado.');
  return { employeeNumber: m[1].slice(0, -(month + year).length), letter: m[2] };
}
export function bnaGtHeaderLine(h) {
  need(/^\d{11}$/.test(h.taxId) && /^\d{4}$/.test(h.branch) && /^\d{14}$/.test(h.account) && /^[01]$/.test(h.currencyCode) && /^\d{8}$/.test(h.date) && /^[A-Z0-9 ]{0,20}$/.test(h.information), 'La cabecera del archivo de Banco Nación está incompleta.');
  return '1' + h.taxId + h.branch + h.account + h.currencyCode + h.date + h.information.padEnd(20, ' ') + 'SUE1' + digits(h.agreementCode, 10, 'El convenio') + digits(h.sendNumber, 6, 'El número de envío') + spaces(121);
}
export function bnaGtDetailLine(d, layout) {
  need(/^\d{22}$/.test(d.cbu) && /^\d{11}$/.test(d.cuil) && /^\d{4}$/.test(d.loanIdentifier) && /^[A-Z0-9]{15}$/.test(d.reference), 'Un registro de detalle de Banco Nación está incompleto.');
  const document = layout.documentNumber === 'dni_del_cuil' ? '000' + d.cuil.slice(2, 10) : d.cuil;
  return '2' + '0' + d.cbu + digits(d.cents, 10, 'Un importe') + d.reference + d.cuil.padEnd(22, ' ') + layout.documentType + document + '00' + spaces(13) + d.loanIdentifier + spaces(96);
}
export function bnaGtTrailerLine(totalCents, count) {
  return '3' + digits(totalCents, 15, 'El total') + digits(count, 7, 'La cantidad de registros') + '0'.repeat(94) + spaces(83);
}
/** Arma el archivo completo. `details` ya viene con su referencia; el total se calcula acá. */
export function bnaGtFile({ header, details }, layout) {
  need(details.length > 0, 'El archivo de Banco Nación no tiene registros.');
  const lines = [bnaGtHeaderLine(header), ...details.map(d => bnaGtDetailLine(d, layout)), bnaGtTrailerLine(details.reduce((n, d) => n + BigInt(d.cents), 0n), details.length)];
  need(lines.every(line => /^[A-Z0-9 ]{200}$/.test(line)), 'El archivo de Banco Nación no cumple el diseño de 200 posiciones.');
  return fixedWidthFile(lines, 200);
}
/** Lee un GT_PAGOS de la variante indicada. Rechaza cualquier byte que el armador no escribiría. */
export function bnaGtRead(bytes, layout, { period: p } = {}) {
  const lines = fixedWidthLines(bytes, 200);
  need(lines.length >= 3 && lines[0][0] === '1' && lines.at(-1)[0] === '3' && lines.slice(1, -1).every(l => l[0] === '2'), 'El archivo no tiene cabecera, detalle y total.');
  const h = lines[0], t = lines.at(-1);
  need(h.slice(59, 63) === 'SUE1' && h.slice(79) === spaces(121), 'La cabecera no coincide con el diseño.');
  const header = { taxId: h.slice(1, 12), branch: h.slice(12, 16), account: h.slice(16, 30), currencyCode: h[30], date: h.slice(31, 39), information: h.slice(39, 59).trimEnd(), agreementCode: h.slice(63, 73), sendNumber: h.slice(73, 79) };
  const details = lines.slice(1, -1).map(l => {
    need(l[1] === '0' && l.slice(60, 71) === spaces(11) && l.slice(71, 74) === layout.documentType && l.slice(85, 87) === '00' && l.slice(87, 100) === spaces(13) && l.slice(104) === spaces(96), 'Un registro de detalle no coincide con el diseño.');
    const d = { cbu: l.slice(2, 24), cents: BigInt(l.slice(24, 34)).toString(), reference: l.slice(34, 49), cuil: l.slice(49, 60), loanIdentifier: l.slice(100, 104) };
    need(l.slice(49, 60) === d.cuil && /^\d{11}$/.test(d.cuil) && l.slice(74, 85) === (layout.documentNumber === 'dni_del_cuil' ? '000' + d.cuil.slice(2, 10) : d.cuil), 'El documento de un registro no coincide con su CUIL.');
    if (layout.reference === 'legajo_periodo_tipo') Object.assign(d, bnaGtReadOfficeReference(d.reference, p));
    return d;
  });
  need(t.slice(23, 117) === '0'.repeat(94) && t.slice(117) === spaces(83), 'El registro de total no coincide con el diseño.');
  return { header, details, totalCents: BigInt(t.slice(1, 16)).toString(), count: Number(t.slice(16, 23)) };
}

// ───────────────────────── Credicoop · acreditación (30) y control (66) ─────────────────────────
// Reporte «BANCARIZACION» de GRH. 30 = TCta + Banco + Cuenta + Díg + Importe; 66 = CUIL + Nombre + esos 30.
export const CREDICOOP_OFFICE = Object.freeze({
  id: 'credicoop-bancarizacion.oficina-junin.202608.v1',
  bankCode: '191',
  // GRH escribe el código de tipo de cuenta del legajo. Que 1 sea cuenta corriente y 2 caja de ahorro
  // es lo que MuniControl ya asumía para el archivo de 30; no hay un catálogo de GRH que lo confirme.
  accountTypeCodes: Object.freeze({ CC: '1', CA: '2' }),
  // GRH corta el nombre en 25 posiciones (ancho de la columna). El archivo de control hace lo mismo.
  nameWidth: 25,
});
export function credicoop30Line(r) {
  need(/^[12]$/.test(r.typeCode) && /^\d{3}$/.test(r.branch) && /^\d{6}$/.test(r.number) && /^\d$/.test(r.verifier), 'Una cuenta Credicoop está incompleta.');
  return r.typeCode + CREDICOOP_OFFICE.bankCode + r.branch + r.number + r.verifier + r.verifier + digits(r.cents, 15, 'Un importe');
}
function credicoop30Parse(line) {
  need(/^[12]\d{29}$/.test(line) && line.slice(1, 4) === CREDICOOP_OFFICE.bankCode && line[13] === line[14], 'Un registro Credicoop no coincide con el diseño de 30 posiciones.');
  return { typeCode: line[0], branch: line.slice(4, 7), number: line.slice(7, 13), verifier: line[13], cents: BigInt(line.slice(15)).toString() };
}
export const credicoop30File = records => { need(records.length > 0, 'El archivo Credicoop no tiene registros.'); return fixedWidthFile(records.map(credicoop30Line), 30); };
export const credicoop30Read = bytes => fixedWidthLines(bytes, 30).map(credicoop30Parse);
/** Nombre como lo escribe GRH en el control: cortado en 25 posiciones y completado con espacios. */
export function credicoopControlName(name) {
  need(typeof name === 'string' && name.trim() === name && name.length > 0 && win1252Bytes(name), 'Un nombre no se puede escribir en Windows-1252.');
  return name.slice(0, CREDICOOP_OFFICE.nameWidth).padEnd(CREDICOOP_OFFICE.nameWidth, ' ');
}
export function credicoop66Line(r) {
  need(/^\d{11}$/.test(r.cuil), 'Un CUIL del control Credicoop no tiene 11 dígitos.');
  return r.cuil + credicoopControlName(r.name) + credicoop30Line(r);
}
export const credicoop66File = records => { need(records.length > 0, 'El control Credicoop no tiene registros.'); return fixedWidthFile(records.map(credicoop66Line), 66); };
export function credicoop66Read(bytes) {
  return fixedWidthLines(bytes, 66).map(line => {
    need(/^\d{11}$/.test(line.slice(0, 11)) && line[11] !== ' ', 'Un registro del control Credicoop no coincide con el diseño de 66 posiciones.');
    return { cuil: line.slice(0, 11), name: line.slice(11, 36).trimEnd(), ...credicoop30Parse(line.slice(36)) };
  });
}

// ───────────────────────── Transferencias varias (167) ─────────────────────────
// Reporte «CREDICOP OTROS» de GRH: cbu[22] importe[10] cuil[22] nombre[40] legajo[10] observaciones[60] concepto[3].
export const TRANSFERS_VAR_OFFICE = Object.freeze({ id: 'transferencias-varias.oficina-junin.202608.v1', concept: 'VAR', referencePrefix: 'HABERES ' });
export function transfersVarReference(p) { const { year, month } = period(p); return TRANSFERS_VAR_OFFICE.referencePrefix + month + '-' + year; }
export function transfersVar167Line(r) {
  need(/^\d{22}$/.test(r.cbu) && /^\d{11}$/.test(r.cuil) && /^\d{1,10}$/.test(r.employeeNumber), 'Un registro de Transferencias varias está incompleto.');
  const name = win1252Bytes(r.name ?? '');
  need(name && name.length > 0 && name.length <= 40 && r.name[0] !== ' ', 'Un nombre no entra en las 40 posiciones de Transferencias varias. No se recortó.');
  return r.cbu + digits(r.cents, 10, 'Un importe') + r.cuil.padEnd(22, ' ') + r.name.padEnd(40, ' ') + r.employeeNumber.padStart(10, '0') + transfersVarReference(r.period).padEnd(60, ' ') + TRANSFERS_VAR_OFFICE.concept;
}
export const transfersVar167File = records => { need(records.length > 0, 'El archivo de Transferencias varias no tiene registros.'); return fixedWidthFile(records.map(transfersVar167Line), 167); };
export function transfersVar167Read(bytes) {
  return fixedWidthLines(bytes, 167).map(line => {
    const reference = /^HABERES ([1-9]|1[0-2])-(\d{4}) +$/.exec(line.slice(104, 164));
    need(/^\d{32}$/.test(line.slice(0, 32)) && /^\d{11} {11}$/.test(line.slice(32, 54)) && line[54] !== ' ' && /^\d{10}$/.test(line.slice(94, 104)) && reference && line.slice(164) === TRANSFERS_VAR_OFFICE.concept, 'Un registro no coincide con el diseño de 167 posiciones.');
    return { cbu: line.slice(0, 22), cents: BigInt(line.slice(22, 32)).toString(), cuil: line.slice(32, 43), name: line.slice(54, 94).trimEnd(), employeeNumber: line.slice(94, 104), period: reference[2] + '-' + reference[1].padStart(2, '0') };
  });
}

// ───────────────────────── HTC · acreditación bancaria (78, con «|») ─────────────────────────
// Reporte «HTC - Acreditacion Bancaria» de GRH. La columna Jurisdicción (ancho 3) definida en GRH
// no aparece en la muestra; acá tampoco se escribe.
export const HTC_OFFICE = Object.freeze({
  id: 'htc-acreditacion.oficina-junin.202608.v1',
  // Texto fijo de la consulta de GRH (sin tilde, como está allá).
  organism: 'Municipalidad de Junin',
  accountTypeCodes: CREDICOOP_OFFICE.accountTypeCodes,
});
export function htcAmount(cents) {
  const s = String(cents); need(/^\d+$/.test(s), 'Un importe del archivo HTC no es un entero de centavos positivo.');
  const text = (s.length > 2 ? s.slice(0, -2) : '0') + '.' + s.padStart(2, '0').slice(-2);
  need(text.length <= 12, 'Un importe no entra en las 12 posiciones del archivo HTC. No se recortó.');
  return text.padStart(12, ' ');
}
export function htc78Line(r, organism = HTC_OFFICE.organism) {
  need(typeof organism === 'string' && organism.length > 0 && organism.length <= 29 && /^[\x20-\x7e]+$/.test(organism) && !organism.includes('|'), 'El nombre del organismo del archivo HTC debe tener hasta 29 caracteres simples.');
  need(/^[12]$/.test(r.typeCode) && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && /^\d{11}$/.test(r.cuil) && /^\d{1,7}$/.test(r.account), 'Un registro del archivo HTC está incompleto.');
  const [year, month, day] = r.date.split('-');
  return '|' + ('|' + organism).padEnd(30, ' ') + '|' + r.typeCode + '|' + day + '/' + month + '/' + year + '|' + r.cuil + '|' + r.account.padEnd(7, ' ') + '|' + htcAmount(r.cents) + '|';
}
export const htc78File = (records, organism) => { need(records.length > 0, 'El archivo HTC no tiene registros.'); return fixedWidthFile(records.map(r => htc78Line(r, organism)), 78); };
export function htc78Read(bytes) {
  let organism = null;
  const records = fixedWidthLines(bytes, 78).map(line => {
    const m = /^\|\|([^|]{1,29}?) *\|([12])\|(\d{2})\/(\d{2})\/(\d{4})\|(\d{11})\|(\d{1,7}) *\| *(\d+)\.(\d{2})\|$/.exec(line);
    need(m && (organism ??= m[1]) === m[1], 'Un registro no coincide con el diseño HTC de 78 posiciones.');
    const record = { typeCode: m[2], date: m[5] + '-' + m[4] + '-' + m[3], cuil: m[6], account: m[7], cents: BigInt(m[8] + m[9]).toString() };
    need(htc78Line(record, organism) === line, 'Un registro HTC tiene un campo corrido de posición.');
    return record;
  });
  return { organism, records };
}

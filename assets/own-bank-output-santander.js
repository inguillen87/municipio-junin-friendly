// Santander · planilla de pagos (plantilla del banco V2.9, hoja «Pagos»), una por jurisdicción.
// La oficina hoy completa a mano la plantilla Excel del banco. Acá se arma un libro con las mismas
// cinco hojas, los mismos títulos y, en «Pagos», las mismas columnas y tipos de celda que las planillas
// de agosto de 2026: A texto «T», C nombre, D texto «CUIL», E CUIL como número, F fecha como TEXTO
// DD/MM/AAAA, G importe como número, H CBU como texto. No se copian las instrucciones ni los logos del
// banco (hoja «Ayuda»): son material del banco y no hacen al contenido de los pagos.
import {storedZip} from './clock-dashboard-zip.js';
import {salaryExact} from './native-salary-catalog-model.js';
import {isoDay} from './native-employee-contract.js';
import {bankControlTables, bankControlMoney} from './own-bank-output-export.js';
import {BANK_OFFICE_FILES, OFFICE_OUTPUT_ISSUES, officeSelection, verifiedOffice, officePage, sameOfficeOutput} from './own-bank-output-routing.js';

export const SANTANDER_TEMPLATE = Object.freeze({
  id: 'santander-pagos.plantilla-v2.9.oficina-junin.202608.v1',
  version: 'V2.9',
  sheets: Object.freeze(['Ayuda', 'Pagos', 'Beneficiarios', 'Liquidaciónes', 'Retenciones']),
  // Constantes de las planillas de la oficina. «T» es la forma de pago (se supone transferencia).
  paymentForm: 'T', documentType: 'CUIL',
  // La plantilla valida «hasta 30 caracteres» en la razón social (columna opcional).
  nameWidth: 30, firstDataRow: 8,
  sendLabel: 'Numero de Envío:',
  groups: Object.freeze({A6: 'INFORMACIÓN DEL PAGO', K6: 'INFORMACIÓN PROPIA DE LIQUIDACIÓN'}),
  headers: Object.freeze(['Forma de pago', 'Orden de pago\n(Requerido para liquidaciones y retenciones)', 'Razón social del beneficiario (Opcional)', 'Tipo de documento', 'CUIT / CUIL', 'Fecha de pago', 'Importe del pago', 'Número de instrumento del pago', 'Carácter ECHEQ', 'Fecha de emisión\n(Opcional)', 'Observaciones liquidación\n(Opcional para Liquidación)', 'Importe total de liquidación', 'Importe total de retenciones ', 'Importe total del pago']),
  widths: Object.freeze([18.25, 22.75, 30.625, 24.375, 27.625, 24.25, 20.25, 36, 29.75, 26.375, 36.75, 27.375, 27.375, 27.25]),
  otherSheets: Object.freeze({
    Beneficiarios: Object.freeze({title: 'DATOS DEL BENEFICIARIO DEL PAGO', merge: 'A6:G6', headers: Object.freeze(['CUIT', 'Domicilio', 'Código postal', 'Localidad', 'Provincia', 'Email del beneficiario', 'Teléfono celular'])}),
    'Liquidaciónes': Object.freeze({title: 'INFORMACIÓN DEL DOCUMENTO', merge: 'A6:F6', headers: Object.freeze(['Orden de pago', 'Tipo de comprobante', 'Número de comprobante', 'Fecha de comprobante', 'Número de cuota\n(opcional)', 'Importe total comprobante'])}),
    Retenciones: Object.freeze({title: 'DATOS DE LA RETENCIÓN', merge: 'A6:I6', extra: Object.freeze({J6: 'PROPIO GANANCIAS (GA)'}), extraMerge: 'J6:K6', headers: Object.freeze(['Tipo de retención', 'Orden de pago', 'Número de retención', 'Alicuota', 'Importe sujeto a la retención', 'Importe retenido', 'Concepto de la retención', 'Observaciones\n(Opcional)', 'Propios retención \n(Opcional)', 'Total facturado', 'Total retenido'])}),
  }),
  note: 'Planilla generada por MuniControl con el diseño de la plantilla de pagos del banco. Las instrucciones de uso están en la plantilla original del banco.',
});
export const SANTANDER_NOTICE = 'Mismas columnas y tipos que la planilla que completa hoy la oficina. Antes del primer uso confirmá con el banco que acepta un libro generado (sin las instrucciones ni los logos de su plantilla).';
export const SANTANDER_ISSUES = Object.freeze({...OFFICE_OUTPUT_ISSUES,
  EMPTY_SELECTION: 'No hay recibos con cuenta Santander aprobada en la jurisdicción elegida.',
});
const need = (value, message) => { if (!value) throw Error(message); };
const xml = v => String(v ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
// Como cualquier lector XML: un fin de línea CRLF o CR escrito en el archivo se lee como LF.
const unxml = v => v.replace(/\r\n?/g, '\n').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&apos;', "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16))).replaceAll('_x000D_', '').replaceAll('&amp;', '&');
const column = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };

/** Importe como lo guarda Excel: número decimal exacto, sin ceros de más («1234.5», «1234»). */
export function santanderAmount(cents) {
  const s = String(cents); need(/^\d+$/.test(s) && BigInt(s) > 0n, 'Un importe de la planilla Santander no es un entero de centavos positivo.');
  const whole = s.length > 2 ? s.slice(0, -2) : '0', fraction = s.padStart(2, '0').slice(-2).replace(/0+$/, '');
  need(whole.length <= 13, 'Un importe supera lo que Excel guarda con exactitud. No se redondeó.');
  return fraction ? whole + '.' + fraction : whole;
}
export const santanderDate = iso => { need(isoDay(iso), 'La fecha de pago de la planilla Santander no es válida.'); return iso.slice(8) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4); };
export const santanderName = name => String(name).slice(0, SANTANDER_TEMPLATE.nameWidth).trimEnd();
/** Orden de la oficina: alfabético por nombre (comparación simple de caracteres). */
export const bySantanderName = (a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

/** Libro completo a partir de registros {name, cuil, date:'DD/MM/AAAA', cents, cbu}. */
export function santanderWorkbook(records) {
  const T = SANTANDER_TEMPLATE; need(records.length > 0, 'La planilla Santander no tiene pagos.');
  const strings = [], index = new Map(), shared = text => { if (!index.has(text)) { index.set(text, strings.length); strings.push(text); } return index.get(text); };
  const s = (ref, text, style = 0) => '<c r="' + ref + '" t="s"' + (style ? ' s="' + style + '"' : '') + '><v>' + shared(text) + '</v></c>';
  const n = (ref, value, style) => '<c r="' + ref + '" s="' + style + '"><v>' + value + '</v></c>';
  const head = (dimension, widths, selected) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><dimension ref="' + dimension + '"/><sheetViews><sheetView' + (selected ? ' tabSelected="1"' : '') + ' workbookViewId="0"/></sheetViews><sheetFormatPr baseColWidth="10" defaultRowHeight="15.75"/><cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols><sheetData>';
  const tail = merges => '</sheetData>' + (merges.length ? '<mergeCells count="' + merges.length + '">' + merges.map(m => '<mergeCell ref="' + m + '"/>').join('') + '</mergeCells>' : '') + '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.5" footer="0.5"/></worksheet>';
  const titles = (headers, style = 1) => '<row r="7" ht="58.5" customHeight="1">' + headers.map((h, i) => s(column(i) + '7', h, style)).join('') + '</row>';
  for (const r of records) need(/^\d{11}$/.test(r.cuil) && /^\d{22}$/.test(r.cbu) && /^\d{2}\/\d{2}\/\d{4}$/.test(r.date) && typeof r.name === 'string' && r.name.length <= T.nameWidth, 'Un pago de la planilla Santander está incompleto.');
  const pagos = head('A1:N' + (T.firstDataRow + records.length - 1), T.widths, true)
    + '<row r="2">' + s('F2', T.sendLabel, 1) + '</row>'
    + '<row r="6" ht="19.5" customHeight="1">' + s('A6', T.groups.A6, 1) + s('K6', T.groups.K6, 1) + '</row>' + titles(T.headers)
    + records.map((r, i) => { const row = T.firstDataRow + i; return '<row r="' + row + '">' + s('A' + row, T.paymentForm) + (r.name ? s('C' + row, r.name) : '') + s('D' + row, T.documentType) + n('E' + row, r.cuil, 2) + s('F' + row, r.date, 4) + n('G' + row, santanderAmount(r.cents), 3) + s('H' + row, r.cbu, 4) + '</row>'; }).join('')
    + tail(['A6:J6', 'K6:N6']);
  const ayuda = head('A1:D3', [11, 69.75, 11, 63.25], false) + '<row r="1">' + s('D1', T.version) + '</row><row r="3">' + s('B3', T.note) + '</row>' + tail([]);
  const other = name => { const o = T.otherSheets[name]; return head('A1:' + column(o.headers.length - 1) + '7', o.headers.map(() => 30.75), false) + '<row r="6" ht="19.5" customHeight="1">' + s('A6', o.title, 1) + Object.entries(o.extra ?? {}).map(([ref, text]) => s(ref, text, 1)).join('') + '</row>' + titles(o.headers) + tail([o.merge, ...(o.extraMerge ? [o.extraMerge] : [])]); };
  const sheets = [ayuda, pagos, other('Beneficiarios'), other('Liquidaciónes'), other('Retenciones')];
  const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="12"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', pkg = 'http://schemas.openxmlformats.org/package/2006';
  const bytes = storedZip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="' + pkg + '/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' + sheets.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="' + pkg + '/relationships"><Relationship Id="rId1" Type="' + rel + '/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="' + main + '" xmlns:r="' + rel + '"><bookViews><workbookView activeTab="1"/></bookViews><sheets>' + T.sheets.map((name, i) => '<sheet name="' + xml(name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="' + pkg + '/relationships">' + sheets.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="rId6" Type="' + rel + '/styles" Target="styles.xml"/><Relationship Id="rId7" Type="' + rel + '/sharedStrings" Target="sharedStrings.xml"/></Relationships>'],
    ['xl/styles.xml', styles],
    ...sheets.map((sheet, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', sheet]),
    // Va al final porque las hojas son las que van numerando los textos.
    ['xl/sharedStrings.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst xmlns="' + main + '" count="' + strings.length + '" uniqueCount="' + strings.length + '">' + strings.map(t => '<si><t xml:space="preserve">' + xml(t) + '</t></si>').join('') + '</sst>'],
  ]);
  need(bytes.byteLength <= 32 * 1024 * 1024, 'La planilla completa supera 32 MiB. No se recortó ni dividió.');
  return bytes;
}

/** Textos compartidos de un libro (admite texto simple y con formato). */
export function xlsxSharedStrings(text) {
  return [...text.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(m => [...(m[1] ?? '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(t => unxml(t[1])).join(''));
}
/** Celdas con valor de una hoja: Map «A1» → {type, value}. Las fórmulas se leen por su valor guardado. */
export function xlsxCells(sheetXml, strings) {
  const cells = new Map();
  for (const m of sheetXml.matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const ref = /\br="([A-Z]+\d+)"/.exec(m[1])?.[1], type = /\bt="([^"]+)"/.exec(m[1])?.[1] ?? 'n', value = /<v>([\s\S]*?)<\/v>/.exec(m[2] ?? '')?.[1];
    if (!ref || value === undefined) continue;
    cells.set(ref, type === 's' ? {type, value: strings[Number(value)]} : {type, value: unxml(value)});
  }
  return cells;
}
/** Lee la hoja «Pagos»: títulos y pagos. Un importe con más de dos decimales (cuenta hecha en Excel) se lleva al centavo y se cuenta aparte. */
export function santanderPagosRead(sheetXml, sharedStringsXml) {
  const T = SANTANDER_TEMPLATE, cells = xlsxCells(sheetXml, xlsxSharedStrings(sharedStringsXml)), text = ref => cells.get(ref)?.value ?? null;
  const layout = {F2: text('F2'), A6: text('A6'), K6: text('K6'), headers: T.headers.map((_, i) => text(column(i) + '7'))}, records = []; let roundedAmounts = 0;
  for (let row = T.firstDataRow; cells.has('A' + row) || cells.has('E' + row); row++) {
    const cell = c => cells.get(c + row), amount = cell('G')?.value ?? '', exact = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount);
    need(cell('A')?.type === 's' && cell('A').value === T.paymentForm && cell('D')?.type === 's' && cell('D').value === T.documentType && cell('E')?.type === 'n' && /^\d{11}$/.test(cell('E').value) && cell('F')?.type === 's' && /^\d{2}\/\d{2}\/\d{4}$/.test(cell('F').value) && cell('G')?.type === 'n' && /^\d+(\.\d+)?$/.test(amount) && cell('H')?.type === 's' && /^\d{22}$/.test(cell('H').value) && (!cell('C') || cell('C').type === 's') && ['B', 'I', 'J', 'K', 'L', 'M', 'N'].every(c => !cell(c)), 'La fila ' + row + ' de «Pagos» no coincide con el diseño de la planilla.');
    if (!exact) roundedAmounts++;
    records.push({name: cell('C')?.value ?? '', cuil: cell('E').value, date: cell('F').value, cents: exact ? (BigInt(exact[1]) * 100n + BigInt((exact[2] ?? '').padEnd(2, '0'))).toString() : String(Math.round(Number(amount) * 100)), cbu: cell('H').value});
  }
  return {layout, records, roundedAmounts};
}

// ───────── Desde la emisión aprobada ─────────
export function santanderProfile(value) {
  need(salaryExact(value, ['jurisdictionCode', 'currency', 'creditDate', 'profileConfirmed', 'allowRepeatedDestinations']) && ['42', '55'].includes(value.jurisdictionCode) && ['ARS', 'USD'].includes(value.currency) && isoDay(value.creditDate) && value.profileConfirmed === true && typeof value.allowRepeatedDestinations === 'boolean', 'Elegí jurisdicción, moneda y fecha de pago, y confirmá que revisaste a quiénes incluye la planilla.');
  return {...value};
}
export function prepareSantanderOutput(batch, accounts, value, closes) {
  const profile = santanderProfile(value);
  return officeSelection({kind: 'santander', version: 'own-santander-output.v1', batch, accounts, profile, closes, jurisdictionRequired: true, payment: true, select: (r, route) => {
    const own = r.jurisdiction.code === profile.jurisdictionCode, selected = route.file === 'santander' && own;
    return {selected, reason: selected ? 'Incluido · ' + route.reason : route.file !== 'santander' ? (route.file === 'none' ? route.reason : 'Va en otro archivo · ' + BANK_OFFICE_FILES[route.file]) : r.jurisdiction.code === null ? 'Jurisdicción no informada' : 'Otra jurisdicción', issues: []};
  }});
}
export const santanderPage = (review, search, page) => officePage(review, search, page, SANTANDER_ISSUES);
export const sameSantanderOutput = sameOfficeOutput;
export function createSantanderXlsx(review) {
  verifiedOffice(review, 'santander'); need(review.ready, 'No se generó una planilla Santander parcial. Corregí todas las observaciones y revisá nuevamente.');
  const date = santanderDate(review.profile.creditDate), selected = review.rows.filter(r => r.selected);
  const records = selected.map(r => ({name: santanderName(r.name), cuil: r.cuil, date, cents: r.cents, cbu: r.account.cbu, employeeNumber: r.employeeNumber})).sort((a, b) => bySantanderName(a, b) || (a.employeeNumber < b.employeeNumber ? -1 : 1));
  return {bytes: santanderWorkbook(records), filename: 'ACREDITACION SANTANDER ' + review.period.slice(5) + '.' + review.period.slice(0, 4) + '- JUR.' + review.profile.jurisdictionCode + '.xlsx', recordCount: review.selectedCount, totalCents: review.totalCents, layoutId: SANTANDER_TEMPLATE.id, truncatedNameCount: selected.filter(r => r.name.length > SANTANDER_TEMPLATE.nameWidth).length, notice: SANTANDER_NOTICE};
}
/** Control completo de la emisión (todas las filas, con el motivo de cada una) para revisar la planilla. */
export function createSantanderCsv(review) {
  verifiedOffice(review, 'santander');
  const t = bankControlTables(review.source), literal = new Set([1, 4, 5, 7, 8, 9, 12, 14, 21]);
  t.detail[0].push('Incluido en planilla Santander', 'Motivo de selección', 'Observaciones Santander');
  for (const [i, r] of review.rows.entries()) t.detail[i + 1].push(r.selected ? 'Sí' : 'No', r.selectionReason, r.issues.map(c => SANTANDER_ISSUES[c]).join(' | ') || 'Sin observaciones de fila');
  const cell = v => { let s = String(v ?? ''); if (/^[\s\u0000-\u001f]*[=+\-@]/.test(s) || /^[\t\r\n]/.test(s)) s = "'" + s; return '"' + s.replaceAll('"', '""') + '"'; };
  return {bytes: new TextEncoder().encode('﻿' + t.detail.map((row, i) => row.map((v, j) => cell(i && literal.has(j) ? "'" + v : v)).join(';')).join('\r\n') + '\r\n'), filename: 'control-santander-propio-' + review.period + '-j' + review.profile.jurisdictionCode + '.csv', recordCount: review.recordCount};
}
export const santanderSummary = review => review.ready ? `${review.selectedCount} pagos Santander · J${review.profile.jurisdictionCode} · ${review.profile.currency} ${bankControlMoney(review.totalCents)} · fecha de pago ${santanderDate(review.profile.creditDate)}.` : `${review.recordCount} recibos revisados. Hay observaciones; no se generará una planilla parcial.`;

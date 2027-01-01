// Planilla Excel de control que acompaña a cada archivo de «OSEP y Seguro Mutual»: los mismos renglones del TXT,
// con los importes como números y una fila de totales ya calculada (sin fórmulas ni macros), más una hoja «Datos del
// archivo» con el origen y cada valor configurable que se escribió. Puro: sin red ni DOM.
import { storedZip } from './clock-dashboard-zip.js';

const xml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[ch]));
const column = index => { let name = ''; for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name; return name; };
// Centavos (texto entero) → número decimal exacto para la celda: nunca pasa por coma flotante.
const decimal = cents => { const n = BigInt(cents), abs = n < 0n ? -n : n; return (n < 0n ? '-' : '') + (abs / 100n).toString() + '.' + (abs % 100n).toString().padStart(2, '0'); };
function cell(value, ref, bold) {
  if (value && typeof value === 'object' && typeof value.cents === 'string' && /^-?\d+$/.test(value.cents)) return '<c r="' + ref + '" s="' + (bold ? 3 : 1) + '"><v>' + decimal(value.cents) + '</v></c>';
  return '<c r="' + ref + '" t="inlineStr"' + (bold ? ' s="2"' : '') + '><is><t xml:space="preserve">' + xml(value) + '</t></is></c>';
}
function sheet(rows, boldRows, widths) {
  return '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" state="frozen"/></sheetView></sheetViews><cols>'
    + widths.map((width, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + width + '" customWidth="1"/>').join('') + '</cols><sheetData>'
    + rows.map((row, i) => '<row r="' + (i + 1) + '">' + row.map((value, j) => cell(value, column(j) + (i + 1), boldRows.has(i))).join('') + '</row>').join('') + '</sheetData></worksheet>';
}
const sheetName = value => String(value).replace(/[\[\]:*?\/\\]/g, ' ').slice(0, 31) || 'Control';

/** `control` es el que devuelven los armadores de own-agency-files-model.js (title, sheet, header, rows, totals, notes). */
export function ownAgencyControlRows(control) {
  if (!control || !Array.isArray(control.header) || !Array.isArray(control.rows) || !Array.isArray(control.notes)) throw Error('Control del archivo inválido.');
  return [control.header, ...control.rows, ...(control.totals ? [control.totals] : [])];
}
export function ownAgencyControlXlsx(control) {
  const rows = ownAgencyControlRows(control), bold = new Set([0, ...(control.totals ? [rows.length - 1] : [])]);
  const widths = control.header.map((title, i) => Math.min(48, Math.max(12, String(title).length + 2, ...control.rows.slice(0, 200).map(row => typeof row[i] === 'string' ? row[i].length + 2 : 16))));
  const notes = [['Dato', 'Valor'], ['Planilla', control.title], ...control.notes];
  const entries = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="' + xml(sheetName(control.sheet)) + '" sheetId="1" r:id="rId1"/><sheet name="Datos del archivo" sheetId="2" r:id="rId2"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="4" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs></styleSheet>',
    'xl/worksheets/sheet1.xml': sheet(rows, bold, widths),
    'xl/worksheets/sheet2.xml': sheet(notes, new Set([0]), [70, 90]),
  };
  return storedZip(Object.entries(entries));
}
export const ownAgencyControlFileName = fileName => 'CONTROL ' + String(fileName).replace(/\.txt$/i, '') + '.xlsx';

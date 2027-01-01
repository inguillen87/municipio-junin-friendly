// Planilla de control general de la acreditación: cuántos recibos y cuánta plata va en cada archivo
// (banco × jurisdicción), para conciliar contra el neto del mes ANTES de mandar nada. Es el equivalente
// de la «PLANILLA CONTROL GENERAL» que la oficina arma a mano: una hoja por banco y jurisdicción con
// subtotales por repartición, y un resumen con el total general y la diferencia.
//
// La diferencia se calcula contra un número que no sale de esta planilla: el neto total de los cierres
// originales de la emisión. Si la emisión no cubre los cierres completos, o hay recibos sin archivo,
// la planilla lo muestra en vez de esconderlo.
import {storedZip} from './clock-dashboard-zip.js';
import {salaryExact} from './native-salary-catalog-model.js';
import {isoDay} from './native-employee-contract.js';
import {bankOutputCents} from './own-bank-output-model.js';
import {bankControlMoney} from './own-bank-output-export.js';
import {byEmployeeNumber} from './own-bank-output-layouts.js';
import {BANK_OFFICE_FILES, OFFICE_OUTPUT_ISSUES, officeSelection, verifiedOffice, officePage, sameOfficeOutput} from './own-bank-output-routing.js';

export const GENERAL_CONTROL_VERSION = 'own-bank-general-control.v1';
// Mismo orden de hojas que la planilla de la oficina.
const GROUPS = Object.freeze([['credicoop', '42', 'CRED J42'], ['credicoop', '55', 'CRED J55'], ['santander', '42', 'SANT J42'], ['santander', '55', 'SANT J55'], ['transfers', null, 'TRANSF VARIAS'], ['bna', '42', 'NAC J42'], ['bna', '55', 'NAC J55']]);
const need = (value, message) => { if (!value) throw Error(message); };
const closeTotals = new WeakMap();

export function generalControlProfile(value) {
  need(salaryExact(value, ['currency', 'creditDate']) && ['ARS', 'USD'].includes(value.currency) && isoDay(value.creditDate), 'Elegí la moneda y la fecha de acreditación. No se deducen ni convierten.');
  return {...value};
}
export async function prepareGeneralControl(batch, accounts, value, closes) {
  const profile = generalControlProfile(value);
  // El neto independiente sale de los cierres tal como llegan, antes de cualquier espera: el total del cierre o, si el
  // cierre llega resumido (un mes emitido en partes conserva sólo el padrón de cada cierre), la suma de su padrón.
  let cents = 0n, exact = true, employees = 0;
  for (const c of Array.isArray(closes) ? closes : []) {
    const s = c?.snapshot, nets = s?.totals ? [s.totals.net] : Array.isArray(s?.employees) ? s.employees.map(e => e.totals?.net) : [undefined];
    for (const text of nets) { let n = null; try { n = bankOutputCents(text); } catch { n = null; } if (n === null) exact = false; else cents += n; }
    employees += Number.isSafeInteger(s?.employeeCount) ? s.employeeCount : 0;
  }
  const closeCount = Array.isArray(closes) ? closes.length : 0;
  // No frena por observaciones: su trabajo es mostrarlas. Cada fila queda en un archivo o en «Sin archivo».
  // La revisión verifica cada cierre contra la emisión (y rechaza los que no correspondan).
  const review = await officeSelection({kind: 'general', version: GENERAL_CONTROL_VERSION, batch, accounts, profile, closes, strict: false, select: (r, route) => ({selected: route.file !== 'none', reason: route.file === 'none' ? 'Sin archivo · ' + route.reason : BANK_OFFICE_FILES[route.file] + (route.file === 'transfers' ? '' : r.jurisdiction.code ? ' · J' + r.jurisdiction.code : ' · jurisdicción no informada'), issues: []})});
  closeTotals.set(review, Object.freeze({closeCount, employeeCount: employees, netCents: exact ? cents.toString() : null}));
  return review;
}
export const generalControlPage = (review, search, page) => officePage(review, search, page, OFFICE_OUTPUT_ISSUES);
export const sameGeneralControl = sameOfficeOutput;

/** Cuentas de la planilla. Acepta una revisión o varias (un mes emitido en partes), sin recibos repetidos. */
export function generalControlModel(value) {
  const reviews = Array.isArray(value) ? value : [value]; need(reviews.length > 0, 'Revisá la emisión completa antes de armar la planilla.');
  for (const r of reviews) verifiedOffice(r, 'general');
  const first = reviews[0]; need(reviews.every(r => r.period === first.period && r.profile.currency === first.profile.currency && r.profile.creditDate === first.profile.creditDate), 'Las partes del mes deben ser del mismo período, moneda y fecha.');
  const seen = new Set(), rows = [];
  for (const review of reviews) for (const r of review.rows) { const key = r.sourceGroupId.toLowerCase() + ':' + r.contractId.toLowerCase(); need(!seen.has(key), 'Un mismo recibo figura en dos partes del mes. No se sumó dos veces.'); seen.add(key); rows.push(r); }
  const sum = list => { let cents = 0n, unresolved = 0; for (const r of list) { if (r.cents === null) unresolved++; else cents += BigInt(r.cents); } return {count: list.length, observed: list.filter(r => r.issues.length).length, unresolved, knownCents: cents.toString(), cents: unresolved ? null : cents.toString()}; };
  const order = (a, b) => (a.departmentCode < b.departmentCode ? -1 : a.departmentCode > b.departmentCode ? 1 : 0) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || byEmployeeNumber(a.employeeNumber, b.employeeNumber);
  const groups = GROUPS.map(([file, jurisdiction, sheet]) => { const list = rows.filter(r => r.route.file === file && (jurisdiction === null || r.jurisdiction.code === jurisdiction)).sort(order); return {file, jurisdiction, sheet, label: BANK_OFFICE_FILES[file] + (jurisdiction ? ' · J' + jurisdiction : ' · las dos jurisdicciones'), rows: list, ...sum(list)}; });
  const placed = new Set(groups.flatMap(g => g.rows)), pending = rows.filter(r => !placed.has(r)).sort(order);
  const unassigned = {file: 'none', jurisdiction: null, sheet: 'SIN ARCHIVO', label: 'Sin archivo (cuenta faltante, canal pendiente o jurisdicción no informada)', rows: pending, ...sum(pending)};
  const inFiles = sum(groups.flatMap(g => g.rows)), emission = sum(rows);
  // Las partes de un mes pueden compartir cierres: cada cierre se cuenta una sola vez por su huella.
  const closes = reviews.map(r => closeTotals.get(r)); need(closes.every(Boolean), 'No se conservó el neto de los cierres originales. Revisá nuevamente.');
  const single = reviews.length === 1, close = single ? closes[0] : null;
  const difference = (a, b) => a === null || b === null ? null : (BigInt(a) - BigInt(b)).toString();
  return {version: GENERAL_CONTROL_VERSION, period: first.period, types: [...new Set(reviews.flatMap(r => r.types))], profile: first.profile, parts: reviews.length, fingerprints: reviews.map(r => r.fingerprint), groups, unassigned, inFiles, emission, close,
    differenceFilesEmission: difference(inFiles.cents, emission.cents), differenceEmissionClose: close ? difference(emission.cents, close.netCents) : null,
    reconciled: unassigned.count === 0 && emission.unresolved === 0 && emission.observed === 0 && (!close || close.netCents === emission.cents && close.employeeCount === emission.count)};
}

const xml = v => String(v ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const column = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
// Celdas: texto por defecto; {n:'123.45'} número exacto ya formateado; {n, int:true} entero; {b:'texto'} negrita.
function sheetXml(rows, widths) {
  const cell = (v, ref) => v === null || v === undefined || v === '' ? '' : typeof v === 'object' && 'n' in v ? '<c r="' + ref + '" s="' + (v.int ? (v.bold ? 5 : 4) : (v.bold ? 3 : 2)) + '"><v>' + v.n + '</v></c>' : '<c r="' + ref + '" t="inlineStr"' + (typeof v === 'object' ? ' s="1"' : '') + '><is><t xml:space="preserve">' + xml(typeof v === 'object' ? v.b : v) + '</t></is></c>';
  return '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols><sheetData>' + rows.map((r, i) => '<row r="' + (i + 1) + '">' + r.map((v, j) => cell(v, column(j) + (i + 1))).join('') + '</row>').join('') + '</sheetData><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
}
const money = (cents, bold = false) => cents === null ? 'No evaluable en centavos' : {n: bankControlMoney(cents), bold};
const count = (n, bold = false) => ({n: String(n), int: true, bold});
const mmyyyy = p => p.slice(5) + '.' + p.slice(0, 4);

/** Tablas de la planilla (también sirven para mostrarla en pantalla o probarla sin abrir el Excel). */
export function generalControlTables(value) {
  const m = generalControlModel(value), b = text => ({b: text});
  const summary = [[b('PLANILLA DE CONTROL GENERAL DE ACREDITACIÓN ' + mmyyyy(m.period))], ['Moneda ' + m.profile.currency + ' · acreditación ' + m.profile.creditDate + ' · liquidación: ' + m.types.join(' / ') + (m.parts > 1 ? ' · mes emitido en ' + m.parts + ' partes' : '')], [],
    [b('Archivo'), b('Jurisdicción'), b('Recibos'), b('Neto a acreditar'), b('Con observaciones'), b('Hoja')],
    ...m.groups.map(g => [BANK_OFFICE_FILES[g.file], g.jurisdiction ?? '42 y 55', count(g.count), money(g.cents), count(g.observed), g.count ? g.sheet : 'sin recibos']),
    [b('TOTAL EN ARCHIVOS'), '', count(m.inFiles.count, true), money(m.inFiles.cents, true), count(m.inFiles.observed, true), ''],
    ['Sin archivo', '', count(m.unassigned.count), money(m.unassigned.cents), count(m.unassigned.observed), m.unassigned.count ? m.unassigned.sheet : 'ninguno'],
    [b('TOTAL DE RECIBOS DE LA EMISIÓN'), '', count(m.emission.count, true), money(m.emission.cents, true), count(m.emission.observed, true), ''],
    ['DIFERENCIA (emisión − archivos)', '', count(m.emission.count - m.inFiles.count), money(m.differenceFilesEmission), '', 'debe dar 0'],
    [],
    ...(m.close ? [[b('NETO DE LOS CIERRES ORIGINALES (' + m.close.closeCount + ')'), '', count(m.close.employeeCount, true), money(m.close.netCents, true), '', 'número independiente de esta planilla'], ['DIFERENCIA (emisión − cierres)', '', count(m.emission.count - m.close.employeeCount), money(m.differenceEmissionClose), '', 'debe dar 0; si no, la emisión no cubre los cierres completos']] : [['Neto de los cierres originales', '', '', '', '', 'Con el mes emitido en partes, conciliá el total de recibos contra el informe de liquidación del mes.']]),
    [],
    [b(m.reconciled ? 'CONCILIA: todos los recibos tienen archivo, sin observaciones y sin diferencias.' : 'NO CONCILIA TODAVÍA: revisá los renglones «Sin archivo», las observaciones y las diferencias antes de mandar los archivos.')],
    [],
    ['Qué archivo le toca a cada recibo', 'CBU de la cuenta aprobada: 011 Banco Nación (caja de ahorro) → GT_PAGOS · 191 Credicoop → archivo de 30 · 072 Santander → planilla del banco · otro banco, o canal Transferencias varias declarado → Transferencias varias.'],
    ['Lo que esta planilla no ve', 'No lee los archivos descargados: muestra lo que DEBE ir en cada uno. Compará cantidad y total de cada archivo con su renglón. Banco Nación con «Todos los destinos» no corresponde a esta regla.'],
    ['Huella de la revisión', m.fingerprints.join(' · ')]];
  const detail = g => {
    const account = g.file === 'bna' || g.file === 'transfers' || g.file === 'none', rows = [[b(g.label.toUpperCase())], [b(mmyyyy(m.period))], [b('N.º'), b('C.U.I.L.'), b('APELLIDO Y NOMBRE'), b(account ? 'C.B.U.' : 'CTA BANCARIA'), b('NETO A COBRAR'), b('REPARTICIÓN'), b('LEGAJO'), b('JURISDICCIÓN'), b('OBSERVACIONES')]];
    let n = 0, i = 0;
    while (i < g.rows.length) {
      const department = g.rows[i].departmentCode; let cents = 0n, unresolved = false, j = i;
      for (; j < g.rows.length && g.rows[j].departmentCode === department; j++) { const r = g.rows[j]; if (r.cents === null) unresolved = true; else cents += BigInt(r.cents); rows.push([count(++n), r.cuil, r.name, account ? r.account?.cbu ?? 'Sin cuenta' : r.account.accountNumber ?? r.account.cbu, r.cents === null ? r.net : money(r.cents), r.departmentCode, r.employeeNumber, r.jurisdiction.code ?? 'No informada', [g.file === 'none' ? r.route.reason : '', ...r.issues.map(c => OFFICE_OUTPUT_ISSUES[c])].filter(Boolean).join(' | ')]); }
      rows.push(['', b('SUBTOTAL REPARTICIÓN ' + department), '', '', money(unresolved ? null : cents.toString(), true), department, '', '', '']);
      i = j;
    }
    rows.push([], [count(g.count, true), b('TOTAL ' + g.label.toUpperCase()), '', '', money(g.cents, true)]);
    return rows;
  };
  const sheets = [{name: 'Resumen', rows: summary, widths: [46, 16, 12, 22, 20, 60]}, ...[...m.groups, m.unassigned].filter(g => g.count).map(g => ({name: g.sheet, rows: detail(g), widths: [8, 16, 40, 28, 18, 16, 12, 14, 60]}))];
  return {model: m, sheets};
}
export function createGeneralControlXlsx(value) {
  const {model, sheets} = generalControlTables(value), names = sheets.map(s => s.name);
  const styles = '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="6"><xf fontId="0" fillId="0" borderId="0" xfId="0"/><xf fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="1" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  const bytes = storedZip([['[Content_Types].xml', '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + names.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join('') + '</Types>'], ['_rels/.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="office" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'], ['xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map((n, i) => '<sheet name="' + xml(n) + '" sheetId="' + (i + 1) + '" r:id="sheet' + (i + 1) + '"/>').join('') + '</sheets></workbook>'], ['xl/_rels/workbook.xml.rels', '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + names.map((_, i) => '<Relationship Id="sheet' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '<Relationship Id="styles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'], ['xl/styles.xml', styles], ...sheets.map((s, i) => ['xl/worksheets/sheet' + (i + 1) + '.xml', sheetXml(s.rows, s.widths)])]);
  need(bytes.byteLength <= 32 * 1024 * 1024, 'La planilla completa supera 32 MiB. No se recortó ni dividió.');
  return {bytes, filename: 'PLANILLA CONTROL GENERAL ' + mmyyyy(model.period) + '.xlsx', recordCount: model.emission.count, totalCents: model.emission.cents, reconciled: model.reconciled};
}
export function generalControlSummary(review) {
  const m = generalControlModel(review);
  const c = BigInt(m.emission.cents ?? 0), money = (m.profile.currency === 'ARS' ? '$ ' : m.profile.currency + ' ') + (c / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + (c % 100n).toString().padStart(2, '0');
  const left = m.unassigned.count, obs = m.emission.observed;
  return `${m.emission.count} recibos por ${money}. ${m.inFiles.count} ya tienen su archivo del banco${left ? `; a ${left} todavía les falta (abajo dice por qué)` : ''}.${obs ? ` ${obs} con observaciones.` : ''} ${m.reconciled ? 'El total coincide con lo cerrado del mes.' : left ? 'Cuando estén todos, la planilla de control va a cerrar con el total del mes.' : 'No concilia: mirá la hoja Resumen de la planilla antes de mandar los archivos.'}`;
}

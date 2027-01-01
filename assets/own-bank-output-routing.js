// A qué archivo de la acreditación va cada recibo, con la misma regla que usa hoy la oficina:
// Banco Nación → GT_PAGOS · Credicoop → archivo de 30 · Santander → planilla del banco ·
// cualquier otro banco → Transferencias varias. La entidad sale de los tres primeros dígitos del CBU
// de la cuenta APROBADA y vigente; un canal declarado y aprobado en la cuenta manda sobre la regla.
// Sin cuenta aprobada no hay archivo: MuniControl no paga a una cuenta que nadie revisó.
import {salarySerialized} from './native-salary-catalog-model.js';
import {BANK_PAYMENT_CHANNEL_VERSION, bankAccountsHash} from './own-bank-accounts-model.js';
import {prepareBankControl, verifiedBankControl, BANK_OUTPUT_ISSUES} from './own-bank-output-model.js';

export const BANK_OFFICE_ENTITIES = Object.freeze({nacion: '011', santander: '072', credicoop: '191'});
export const BANK_OFFICE_FILES = Object.freeze({
  bna: 'Banco Nación · GT_PAGOS',
  credicoop: 'Credicoop · acreditación',
  santander: 'Santander · planilla de pagos',
  transfers: 'Transferencias varias',
  none: 'Sin archivo',
});
/** @returns {{file:'bna'|'credicoop'|'santander'|'transfers'|'none',reason:string}} */
export function bankOfficeRoute(row) {
  const a = row.account;
  if (!a) return {file: 'none', reason: 'Sin cuenta aprobada vigente'};
  const declared = a.paymentChannelVersion === BANK_PAYMENT_CHANNEL_VERSION, entity = a.cbu.slice(0, 3);
  if (a.paymentChannelVersion && !declared || declared && a.paymentChannel === null) return {file: 'none', reason: 'Canal de acreditación pendiente en la cuenta'};
  if (declared && a.paymentChannel === 'credicoop_transfers') return {file: 'transfers', reason: 'Canal Transferencias varias declarado en la cuenta'};
  if (entity === BANK_OFFICE_ENTITIES.nacion) return a.accountType === 'CA' ? {file: 'bna', reason: 'CBU de Banco Nación, caja de ahorro'} : {file: 'none', reason: 'Cuenta de Banco Nación que no figura como caja de ahorro'};
  if (entity === BANK_OFFICE_ENTITIES.santander) return {file: 'santander', reason: 'CBU de Santander'};
  if (entity === BANK_OFFICE_ENTITIES.credicoop) return {file: 'credicoop', reason: 'CBU de Credicoop'};
  if (declared && a.paymentChannel === 'bank_payroll') return {file: 'none', reason: 'Acreditación de haberes declarada en un banco sin archivo propio (sólo entra en «Todos los destinos» del convenio GT)'};
  return {file: 'transfers', reason: 'CBU de otro banco'};
}

// ───────── Base común de las salidas «de la oficina» (Santander, HTC, planilla general) ─────────
// Todas parten del mismo control verificado de la emisión completa (prepareBankControl): emisión
// aprobada, cierres originales y cuentas aprobadas vigentes en la fecha declarada.

export const OFFICE_OUTPUT_ISSUES = Object.freeze({...BANK_OUTPUT_ISSUES,
  ACCOUNT_DESTINATION_UNKNOWN: 'Hay un recibo sin cuenta aprobada vigente. No se puede asegurar un archivo completo sin saber a qué banco va.',
  PAYMENT_CHANNEL_UNKNOWN: 'Hay una cuenta con el canal de acreditación marcado como pendiente. Definilo y aprobalo antes de generar el archivo.',
  EMPTY_SELECTION: 'No hay recibos para esta salida con los datos elegidos.',
});
const need = (value, message) => { if (!value) throw Error(message); };
const freeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
const officeReviews = new WeakSet();

/**
 * Revisa la emisión completa y marca qué recibos entran en una salida.
 * `select(row, route)` devuelve {selected, reason, issues[]}; nunca se descarta una fila.
 */
export async function officeSelection({kind, version, batch, accounts, profile, closes, select, jurisdictionRequired = false, payment = false, strict = true}) {
  const source = await prepareBankControl(batch, accounts, {currency: profile.currency, creditDate: profile.creditDate}, closes), issues = [...source.issues];
  if (source.rows.some(r => r.issues.includes('IDENTITY_CHANGED'))) issues.push('IDENTITY_CHANGED');
  if (strict) {
    if (jurisdictionRequired && source.rows.some(r => r.jurisdiction.code === null)) issues.push('JURISDICTION_MISSING');
    if (source.rows.some(r => !r.account)) issues.push('ACCOUNT_DESTINATION_UNKNOWN');
    if (source.rows.some(r => r.account?.paymentChannelVersion && r.account.paymentChannel === null)) issues.push('PAYMENT_CHANNEL_UNKNOWN');
  }
  const rows = source.rows.map(r => {
    const route = bankOfficeRoute(r), choice = select(r, route);
    return {...r, route, selected: choice.selected, selectionReason: choice.reason, issues: [...r.issues.filter(c => c !== 'REPEATED_DESTINATION'), ...(choice.selected ? choice.issues ?? [] : [])]};
  });
  const destinations = new Map();
  for (const r of rows) { if (!r.account) continue; const list = destinations.get(r.account.cbu) ?? []; list.push(r); destinations.set(r.account.cbu, list); }
  const repeated = [...destinations.values()].filter(list => list.length > 1 && list.some(r => r.selected));
  if (payment && !profile.allowRepeatedDestinations) for (const list of repeated) for (const r of list) r.issues.push('REPEATED_DESTINATION');
  const selected = rows.filter(r => r.selected);
  if (strict && !selected.length) issues.push('EMPTY_SELECTION');
  const ready = issues.length === 0 && selected.every(r => r.issues.length === 0);
  const review = {version, kind, source, profile, rows, period: source.period, types: source.types, selection: source.selection, receiptId: source.receiptId, receiptSha256: source.receiptSha256, receiptReviewId: source.receiptReviewId, ...(source.receiptParts ? {receiptParts: structuredClone(source.receiptParts)} : {}),
    recordCount: rows.length, selectedCount: selected.length, repeatedDestinationCount: payment ? repeated.length : 0, issues: [...new Set(issues)], ready,
    totalCents: ready ? selected.reduce((n, r) => n + BigInt(r.cents), 0n).toString() : null, bankSubmitted: false, paymentExecuted: false};
  review.fingerprint = await bankAccountsHash(review); freeze(review); officeReviews.add(review); return review;
}
export function verifiedOffice(review, kind) { need(officeReviews.has(review) && review.kind === kind, 'Revisá la emisión completa antes de descargar.'); verifiedBankControl(review.source); return review; }
export const sameOfficeOutput = (a, b) => officeReviews.has(a) && officeReviews.has(b) && a.kind === b.kind && a.fingerprint === b.fingerprint && salarySerialized(a.profile) === salarySerialized(b.profile);
export function officePage(review, search = '', page = 1, labels = OFFICE_OUTPUT_ISSUES) {
  need(officeReviews.has(review) && Number.isSafeInteger(page) && page > 0, 'Revisá la emisión completa.');
  const term = String(search).trim().toLocaleLowerCase('es'), rows = review.rows.filter(r => !term || [r.employeeNumber, r.name, r.departmentCode, r.account?.bankLabel ?? '', r.selectionReason, ...r.issues.map(c => labels[c])].some(v => v.toLocaleLowerCase('es').includes(term)));
  const pages = Math.max(1, Math.ceil(rows.length / 25)), current = Math.min(page, pages);
  return {rows: rows.slice((current - 1) * 25, current * 25), page: current, pages, total: review.recordCount, filtered: rows.length};
}

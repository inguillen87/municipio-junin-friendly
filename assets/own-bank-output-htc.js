// HTC (Honorable Tribunal de Cuentas) · acreditación bancaria, 78 posiciones con «|».
// Mismo diseño que el reporte «HTC - Acreditacion Bancaria» de GRH: un renglón por recibo que se
// acredita en una cuenta con número (Credicoop o Santander). Quedan afuera, como en GRH, los que
// cobran por CBU (Banco Nación y Transferencias varias).
//
// GRH define otros dos reportes para el Tribunal que todavía NO están hechos acá:
//   · «HTC - Total Haberes»: un renglón por tipo de personal con doce totales (haberes remunerativos,
//     no remunerativos, salario familiar, contribuciones, aportes, ganancias, descuentos, neto).
//   · «HTC - Personal»: un renglón por recibo y concepto (fecha, tipo, CUIL, organismo, concepto, importe).
// La carpeta de agosto de 2026 sólo trae el de acreditación, así que no hay muestra de esos dos.
import {salaryExact} from './native-salary-catalog-model.js';
import {isoDay} from './native-employee-contract.js';
import {bankControlMoney} from './own-bank-output-export.js';
import {HTC_OFFICE, htc78File, htcAmount, byEmployeeNumber} from './own-bank-output-layouts.js';
import {BANK_OFFICE_FILES, OFFICE_OUTPUT_ISSUES, officeSelection, verifiedOffice, officePage, sameOfficeOutput} from './own-bank-output-routing.js';

export const HTC_PENDING_REPORTS = Object.freeze(['HTC - Total Haberes', 'HTC - Personal']);
export const HTC_NOTICE = 'Mismo diseño que el reporte de GRH para el Tribunal de Cuentas. La primera vez comparalo con el último que se presentó.';
export const HTC_ISSUES = Object.freeze({...OFFICE_OUTPUT_ISSUES,
  EMPTY_SELECTION: 'No hay recibos acreditados en cuentas Credicoop o Santander con los datos elegidos.',
  HTC_ACCOUNT_TYPE: 'Falta el tipo de la cuenta aprobada (caja de ahorro o cuenta corriente).',
  HTC_ACCOUNT_NUMBER: 'Falta el número de cuenta para el Tribunal: Credicoop como SSS-NNNNNN-V; Santander, hasta 7 dígitos. No se deduce del CBU.',
  HTC_AMOUNT_OVERFLOW: 'El neto no entra en las 12 posiciones del importe.',
});
const need = (value, message) => { if (!value) throw Error(message); };
/**
 * Número de cuenta para el Tribunal (hasta 7 dígitos).
 * Credicoop: los seis dígitos de la cuenta más el verificador de «SSS-NNNNNN-V», sin los ceros de la
 * izquierda (así los escribe GRH en la mayoría de los renglones de la muestra; ver HTC_OFFICE en el informe).
 * Santander: el número aprobado tal cual, si son hasta 7 dígitos (no se le quitan ni agregan ceros).
 * En cualquier otro caso, null: no se deduce del CBU.
 */
export function htcAccountNumber(account, file) {
  const text = account?.accountNumber ?? '';
  if (file === 'santander') return /^\d{1,7}$/.test(text) && /[1-9]/.test(text) ? text : null;
  const m = file === 'credicoop' ? /^\d{3}-(\d{6})-(\d)$/.exec(text) : null;
  return m ? (m[1] + m[2]).replace(/^0+/, '') || null : null;
}
export function htcProfile(value) {
  need(salaryExact(value, ['jurisdictionCode', 'liquidationDate', 'currency', 'creditDate', 'profileConfirmed']) && ['all', '42', '55'].includes(value.jurisdictionCode) && isoDay(value.liquidationDate) && ['ARS', 'USD'].includes(value.currency) && isoDay(value.creditDate) && value.profileConfirmed === true, 'Elegí jurisdicción, la fecha de la liquidación que va en el archivo, moneda y fecha de acreditación, y confirmá la revisión.');
  return {...value};
}
export function prepareHtcOutput(batch, accounts, value, closes) {
  const profile = htcProfile(value), all = profile.jurisdictionCode === 'all';
  return officeSelection({kind: 'htc', version: 'own-htc-acreditacion.v1', batch, accounts, profile, closes, jurisdictionRequired: !all, select: (r, route) => {
    const withNumber = route.file === 'credicoop' || route.file === 'santander', own = all || r.jurisdiction.code === profile.jurisdictionCode, selected = withNumber && own, issues = [];
    if (selected) {
      if (!HTC_OFFICE.accountTypeCodes[r.account.accountType]) issues.push('HTC_ACCOUNT_TYPE');
      if (!htcAccountNumber(r.account, route.file)) issues.push('HTC_ACCOUNT_NUMBER');
      if (r.cents !== null && BigInt(r.cents) > 0n) { try { htcAmount(r.cents); } catch { issues.push('HTC_AMOUNT_OVERFLOW'); } }
    }
    return {selected, issues, reason: selected ? 'Incluido · ' + BANK_OFFICE_FILES[route.file] : !withNumber ? (route.file === 'none' ? route.reason : 'No va al Tribunal en este archivo · ' + BANK_OFFICE_FILES[route.file] + ' (cobra por CBU)') : r.jurisdiction.code === null ? 'Jurisdicción no informada' : 'Otra jurisdicción'};
  }});
}
export const htcPage = (review, search, page) => officePage(review, search, page, HTC_ISSUES);
export const sameHtcOutput = sameOfficeOutput;
export function createHtcTxt(review, organism = HTC_OFFICE.organism) {
  verifiedOffice(review, 'htc'); need(review.ready, 'No se generó un archivo HTC parcial. Corregí todas las observaciones y revisá nuevamente.');
  const selected = review.rows.filter(r => r.selected).sort((a, b) => byEmployeeNumber(a.employeeNumber, b.employeeNumber) || a.ordinal - b.ordinal);
  const bytes = htc78File(selected.map(r => ({typeCode: HTC_OFFICE.accountTypeCodes[r.account.accountType], date: review.profile.liquidationDate, cuil: r.cuil, account: htcAccountNumber(r.account, r.route.file), cents: r.cents})), organism);
  const p = review.period, scope = review.profile.jurisdictionCode === 'all' ? '' : ' JUR.' + review.profile.jurisdictionCode;
  return {bytes, filename: 'HTC ' + p.slice(5) + '.' + p.slice(0, 4) + '- ACREDITACION' + scope + '.txt', recordCount: review.selectedCount, totalCents: review.totalCents, layoutId: HTC_OFFICE.id, notice: HTC_NOTICE};
}
export const htcSummary = review => review.ready ? `${review.selectedCount} renglones para el Tribunal de Cuentas · ${review.profile.jurisdictionCode === 'all' ? 'las dos jurisdicciones' : 'J' + review.profile.jurisdictionCode} · ${review.profile.currency} ${bankControlMoney(review.totalCents)}.` : `${review.recordCount} recibos revisados. Hay observaciones; no se generará un archivo parcial.`;

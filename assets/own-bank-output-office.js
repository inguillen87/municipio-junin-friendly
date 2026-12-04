// Salidas que la oficina arma hoy fuera de MuniControl y que el panel «Salida bancaria» ofrece con una
// sola forma de uso: cada entrada dice qué pedir en pantalla, cómo revisar la emisión y qué descargar.
// El panel no conoce los diseños: sólo recorre este registro.
import {SANTANDER_ISSUES, SANTANDER_NOTICE, prepareSantanderOutput, santanderProfile, santanderPage, sameSantanderOutput, createSantanderXlsx, createSantanderCsv, santanderSummary} from './own-bank-output-santander.js';
import {HTC_ISSUES, HTC_NOTICE, prepareHtcOutput, htcProfile, htcPage, sameHtcOutput, createHtcTxt, htcSummary} from './own-bank-output-htc.js';
import {prepareGeneralControl, generalControlProfile, generalControlPage, sameGeneralControl, createGeneralControlXlsx, generalControlSummary} from './own-bank-output-general.js';
import {OFFICE_OUTPUT_ISSUES} from './own-bank-output-routing.js';

const scope = r => `Emisión completa: ${r.recordCount} recibos · incluidos: ${r.selectedCount} · no incluidos: ${r.recordCount - r.selectedCount} (cada fila dice por qué). Período ${r.period}.`;
export const OFFICE_BANK_OUTPUTS = Object.freeze({
  santander: Object.freeze({
    option: 'Santander · planilla de pagos del banco (Excel)',
    help: 'Arma la planilla de pagos de Santander (hoja «Pagos» de la plantilla V2.9) con las cuentas Santander aprobadas y el neto de cada recibo, una por jurisdicción. La fecha de pago es la de acreditación que declarás arriba. ' + SANTANDER_NOTICE,
    jurisdictions: Object.freeze([['42', 'Jurisdicción 42'], ['55', 'Jurisdicción 55']]), date: null, repeated: true,
    confirm: 'Revisé a quiénes incluye la planilla Santander, sus cuentas y los netos.',
    profile: v => santanderProfile({jurisdictionCode: v.jurisdictionCode, currency: v.currency, creditDate: v.creditDate, profileConfirmed: v.confirmed, allowRepeatedDestinations: v.repeated}),
    prepare: prepareSantanderOutput, page: santanderPage, same: sameSantanderOutput, issues: SANTANDER_ISSUES,
    files: Object.freeze({xlsx: createSantanderXlsx, csv: createSantanderCsv}),
    buttons: r => ({xlsx: `Descargar planilla Santander J${r.profile.jurisdictionCode} (${r.selectedCount})`, csv: 'Descargar CSV de control completo'}),
    summary: santanderSummary, scope,
    done: (file, kind, r) => kind === 'xlsx' ? `${file.recordCount} pagos en la planilla Santander de J${r.profile.jurisdictionCode}${file.truncatedNameCount ? ' (' + file.truncatedNameCount + ' nombres cortados a 30 caracteres, el máximo de la plantilla)' : ''}.` : `${file.recordCount} filas de control descargadas.`,
  }),
  htc: Object.freeze({
    option: 'Tribunal de Cuentas (HTC) · acreditación bancaria, TXT de 78 posiciones',
    help: 'Arma el archivo de acreditación para el Tribunal de Cuentas: un renglón por recibo acreditado en cuentas Credicoop o Santander (los que cobran por CBU no van, igual que en GRH). Indicá la fecha de la liquidación que va en el archivo (GRH escribe la fecha de la liquidación, no la de pago). ' + HTC_NOTICE + ' Los otros dos archivos del Tribunal (total de haberes y personal por concepto) todavía no están en MuniControl.',
    jurisdictions: Object.freeze([['all', 'Las dos jurisdicciones'], ['42', 'Jurisdicción 42'], ['55', 'Jurisdicción 55']]), date: 'Fecha de la liquidación que va en el archivo', repeated: false,
    confirm: 'Revisé a quiénes incluye el archivo para el Tribunal, sus cuentas y los netos.',
    profile: v => htcProfile({jurisdictionCode: v.jurisdictionCode, liquidationDate: v.date, currency: v.currency, creditDate: v.creditDate, profileConfirmed: v.confirmed}),
    prepare: prepareHtcOutput, page: htcPage, same: sameHtcOutput, issues: HTC_ISSUES,
    files: Object.freeze({txt: createHtcTxt}),
    buttons: r => ({txt: `Descargar TXT para el Tribunal (${r.selectedCount})`}),
    summary: htcSummary, scope,
    done: file => `${file.recordCount} renglones en el archivo para el Tribunal de Cuentas.`,
  }),
  general: Object.freeze({
    option: 'Planilla de control general · todos los bancos y jurisdicciones (Excel)',
    help: 'Antes de mandar nada: una planilla con cuántos recibos y cuánta plata va en cada archivo (Banco Nación, Credicoop, Santander y Transferencias varias, por jurisdicción), subtotales por repartición y la diferencia contra el neto de los cierres del mes. Si un recibo no tiene archivo, aparece en «Sin archivo».',
    jurisdictions: null, date: null, repeated: false,
    confirm: 'Revisé el resumen y los recibos sin archivo o con observaciones.',
    profile: v => generalControlProfile({currency: v.currency, creditDate: v.creditDate}),
    prepare: prepareGeneralControl, page: generalControlPage, same: sameGeneralControl, issues: OFFICE_OUTPUT_ISSUES,
    files: Object.freeze({xlsx: createGeneralControlXlsx}),
    buttons: () => ({xlsx: 'Descargar planilla de control general'}),
    summary: generalControlSummary, scope: r => `Período ${r.period}. La planilla incluye todos los recibos de la emisión; la búsqueda no la recorta.`,
    done: file => `Planilla de control general con ${file.recordCount} recibos. ${file.reconciled ? 'Concilia.' : 'No concilia todavía: mirá la hoja Resumen.'}`,
    // Es una herramienta de control: se puede descargar aunque haya observaciones.
    downloadWithIssues: true,
  }),
});
export const officeBankOutput = kind => Object.hasOwn(OFFICE_BANK_OUTPUTS, kind ?? '') ? OFFICE_BANK_OUTPUTS[kind] : null;

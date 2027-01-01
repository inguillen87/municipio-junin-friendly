// «Todos los archivos del banco» de un mes, de una sola vez.
//
// La oficina arma cada mes: GT_PAGOS de Banco Nación (uno por jurisdicción), Credicoop (acreditación de 30 y control
// de 66, por jurisdicción), Transferencias varias, la planilla de pagos de Santander (por jurisdicción), el archivo del
// Tribunal de Cuentas y la planilla de control general. Cada salida ya existe y se prueba por separado; acá sólo se
// recorren todas con los mismos datos del mes (se leen una sola vez) y se juntan en un ZIP con los nombres de siempre.
// Una salida con observaciones no se arma a medias: se informa por qué, y las demás salen igual.
import {prepareBankOutput, createBankOutputTxt, BANK_OUTPUT_ISSUES} from './own-bank-output-model.js';
import {prepareCredicoopOutput, createCredicoopTxt, createCredicoopControlTxt, CREDICOOP_ISSUES} from './own-bank-output-credicoop.js';
import {prepareTransfersVarOutput, createTransfersVarTxt, TRANSFERS_VAR_ISSUES} from './own-bank-output-transfers-var.js';
import {prepareSantanderOutput, createSantanderXlsx, SANTANDER_ISSUES} from './own-bank-output-santander.js';
import {prepareHtcOutput, createHtcTxt, HTC_ISSUES} from './own-bank-output-htc.js';
import {prepareGeneralControl, createGeneralControlXlsx, generalControlSummary} from './own-bank-output-general.js';
import {OFFICE_OUTPUT_ISSUES} from './own-bank-output-routing.js';
import {win1252Text} from './own-bank-output-layouts.js';
import {storedZip} from './clock-dashboard-zip.js';

const need = (ok, message) => { if (!ok) throw Error(message); };
const isoDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));
const mmyyyy = p => p.slice(5) + '.' + p.slice(0, 4);

/** Último día del mes (la fecha de la liquidación que GRH escribe en el archivo del Tribunal). */
export function bankPackLiquidationDate(period) {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
/** Día hábil anterior (lunes a viernes; los feriados los confirma la persona). */
export function bankPackPreviousWeekday(day) {
  need(isoDay(day), 'Fecha inválida.');
  const d = new Date(day + 'T12:00:00Z');
  do d.setUTCDate(d.getUTCDate() - 1); while ([0, 6].includes(d.getUTCDay()));
  return d.toISOString().slice(0, 10);
}

/** Valida los datos del mes y devuelve la lista de salidas a armar. */
export function bankPackPlan(v) {
  need(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(v?.period ?? ''), 'Elegí el mes.');
  need(isoDay(v.creditDate), 'Poné la fecha en que se acredita el sueldo.');
  need(isoDay(v.compensationDate) && v.compensationDate < v.creditDate, 'La fecha de compensación de Banco Nación tiene que ser anterior a la de acreditación.');
  need(v.calendarConfirmed === true, 'Confirmá que las fechas son días hábiles para el banco.');
  need(/^011\d{19}$/.test(v.payerCbu ?? ''), 'El CBU de la cuenta municipal de Banco Nación tiene 22 números y empieza con 011.');
  need(/^\d{1,10}$/.test(v.agreementCode ?? '') && BigInt(v.agreementCode) > 0n, 'Poné el convenio de Banco Nación (hasta 10 números).');
  const firstSend = Number(v.firstSendNumber ?? 1);
  need(Number.isInteger(firstSend) && firstSend >= 1 && firstSend < 999999, 'El primer número de envío tiene que ser 1 o más.');
  const base = {currency: 'ARS', creditDate: v.creditDate}, p = v.period, month = mmyyyy(p);
  const bna = (j, send) => ({key: 'bna' + j, label: 'Banco Nación · GT_PAGOS J' + j, issues: BANK_OUTPUT_ISSUES, prepare: prepareBankOutput,
    profile: {...base, jurisdictionCode: j, destinationScope: 'nacion_ca', payerCbu: v.payerCbu, compensationDate: v.compensationDate, calendarConfirmed: true, agreementCode: v.agreementCode.padStart(10, '0'), sendNumber: String(send), information: '', loanIdentifier: '0000', allowRepeatedDestinations: false, detailLayout: 'oficina'},
    files: [[createBankOutputTxt, 'GT_PAGOS ' + month + '- JUR.' + j + '.txt']]});
  const credicoop = j => ({key: 'credicoop' + j, label: 'Credicoop · J' + j, issues: CREDICOOP_ISSUES, prepare: prepareCredicoopOutput,
    profile: {...base, jurisdictionCode: j, accountType: 'all', profileConfirmed: true, allowRepeatedDestinations: false},
    files: [[createCredicoopTxt, null], [createCredicoopControlTxt, null]]});
  const santander = j => ({key: 'santander' + j, label: 'Santander · J' + j, issues: SANTANDER_ISSUES, prepare: prepareSantanderOutput,
    profile: {...base, jurisdictionCode: j, profileConfirmed: true, allowRepeatedDestinations: false}, files: [[createSantanderXlsx, null]]});
  return Object.freeze([
    {key: 'general', label: 'Planilla de control general', issues: OFFICE_OUTPUT_ISSUES, prepare: prepareGeneralControl, profile: {...base}, files: [[createGeneralControlXlsx, null]], always: true, summary: generalControlSummary},
    bna('42', firstSend), bna('55', firstSend + 1),
    credicoop('42'), credicoop('55'),
    {key: 'transfers', label: 'Transferencias varias', issues: TRANSFERS_VAR_ISSUES, prepare: prepareTransfersVarOutput, profile: {...base, reviewConfirmed: true, allowRepeatedDestinations: false}, files: [[createTransfersVarTxt, 'TRANSFERENCIAS VARIAS ' + month + '.TXT']]},
    santander('42'), santander('55'),
    {key: 'htc', label: 'Tribunal de Cuentas · acreditación', issues: HTC_ISSUES, prepare: prepareHtcOutput, profile: {...base, jurisdictionCode: 'all', liquidationDate: bankPackLiquidationDate(p), profileConfirmed: true}, files: [[createHtcTxt, null]]},
  ].map(Object.freeze));
}

/** CBU repetidos: ¿son todos de la misma persona? {ok, groups} (groups = cuentas con más de un recibo). */
export function bankPackRepeatsSamePerson(rows = []) {
  const by = new Map();
  for (const r of rows) { const cbu = r.account?.cbu; if (!cbu || !(r.issues ?? []).includes('REPEATED_DESTINATION')) continue; const l = by.get(cbu) ?? []; l.push(String(r.cuil ?? '').replace(/\D/g, '')); by.set(cbu, l); }
  let ok = true; for (const l of by.values()) if (!l[0] || l.some(c => c !== l[0])) ok = false;
  // Para el aviso se cuentan solo las cuentas que entran en ESTE archivo.
  const mine = new Set(rows.filter(r => r.selected !== false && r.account?.cbu && by.has(r.account.cbu)).map(r => r.account.cbu));
  return {ok, groups: by.size, inFile: mine.size};
}
const OTHER_PERSON = 'Hay una cuenta (CBU) cargada en recibos de personas distintas. Revisá esas cuentas antes de mandar el archivo.';
// Las observaciones de una salida, contadas y en castellano («3 recibos: sin cuenta aprobada»).
function problems(review, texts) {
  const counts = new Map();
  for (const r of review.rows ?? []) for (const c of r.issues ?? []) counts.set(c, (counts.get(c) ?? 0) + 1);
  for (const c of review.issues ?? []) if (!counts.has(c)) counts.set(c, 0);
  return [...counts].map(([c, n]) => (n ? n + (n === 1 ? ' recibo: ' : ' recibos: ') : '') + (c === 'REPEATED_OTHER_PERSON' ? OTHER_PERSON : texts[c] ?? c) + whoText(review.rows ?? [], c));
}
// A quiénes afecta: hasta 6 legajos con su nombre, para saber qué corregir sin buscar.
function whoText(rows, code) {
  const hit = code === 'PAYMENT_CHANNEL_UNKNOWN' ? r => r.account?.paymentChannelVersion && r.account.paymentChannel === null : r => (r.issues ?? []).includes(code);
  const seen = new Set(), who = [];
  for (const r of rows) { if (!hit(r) || !r.employeeNumber || seen.has(r.employeeNumber)) continue; seen.add(r.employeeNumber); who.push('legajo ' + r.employeeNumber + (r.name ? ' (' + r.name + ')' : '')); }
  if (!who.length) return '';
  return ' Son: ' + who.slice(0, 6).join(', ') + (who.length > 6 ? ' y ' + (who.length - 6) + ' más (están en la planilla de control)' : '') + '.';
}

/**
 * Arma todas las salidas con los datos ya leídos y verificados del mes (partes de la emisión, cuentas y cierres).
 * @returns {{files:{name:string,bytes:Uint8Array,label:string,count:number,totalCents:string|null}[], blocked:{label:string,problems:string[]}[], empty:string[], summary:string, zip:{name:string,bytes:Uint8Array}|null}}
 */
export async function buildBankPack(parts, accounts, closes, plan, {period, onStep = () => {}} = {}) {
  const files = [], blocked = [], empty = [], notes = [];let summary = '';
  for (const [index, job] of plan.entries()) {
    onStep(index, plan.length, job.label);
    let review;
    try { review = await job.prepare(parts, accounts, job.profile, closes); }
    catch (e) { blocked.push({label: job.label, problems: [e.message]}); continue; }
    // Una persona con dos legajos cobra cada recibo por separado en su misma cuenta: así lo manda hoy la oficina
    // (GT_PAGOS de agosto: 46 DNI con más de un pago a la misma cuenta). Se acepta SOLO si todos los recibos de ese
    // CBU son de la misma persona (mismo CUIL); si una cuenta aparece en recibos de personas distintas, sigue bloqueado.
    if (!review.ready && job.profile.allowRepeatedDestinations === false) {
      const same = bankPackRepeatsSamePerson(review.rows);
      if (same.ok && same.groups) {const n = same.inFile;
        try { review = await job.prepare(parts, accounts, {...job.profile, allowRepeatedDestinations: true}, closes); if (n) notes.push(job.label + ': ' + n + (n === 1 ? ' persona con más de un legajo cobra' : ' personas con más de un legajo cobran') + ' cada recibo por separado en su misma cuenta, como hace hoy la oficina.'); }
        catch (e) { blocked.push({label: job.label, problems: [e.message]}); continue; }
      } else if (!same.ok) review = {...review, issues: [...(review.issues ?? []), 'REPEATED_OTHER_PERSON']};
    }
    if (job.summary) summary = job.summary(review);
    if (!job.always && !review.ready) { blocked.push({label: job.label, problems: problems(review, job.issues)}); continue; }
    if (!job.always && !review.selectedCount) { empty.push(job.label); continue; }
    for (const [create, name] of job.files) {
      const file = await create(review);
      files.push({name: name ?? file.filename, bytes: file.bytes, label: job.label, count: file.recordCount, totalCents: file.totalCents ?? null});
    }
  }
  const names = new Set();for (const f of files) { need(!names.has(f.name), 'Dos archivos con el mismo nombre: ' + f.name); names.add(f.name); }
  const zip = files.length ? {name: 'ARCHIVOS BANCO ' + mmyyyy(period) + '.zip', bytes: storedZip(files.map(f => [f.name, f.bytes]))} : null;
  return {files, blocked, empty, notes, summary, zip};
}

const cbuDigit = (text, w) => String((10 - [...text].reduce((t, d, i) => t + Number(d) * w[i], 0) % 10) % 10);
/**
 * Lee la primera línea de un GT_PAGOS que la oficina ya mandó a Banco Nación y devuelve el CBU de la cuenta municipal,
 * el convenio y el último envío. El CBU se arma con la sucursal y la cuenta del encabezado (las dos partes del CBU) y
 * se verifica con sus dígitos de control: nadie tiene que tipearlo.
 */
export function bankPackPayerFromGt(bytes) {
  const first = win1252Text(bytes).split(/\r?\n/)[0] ?? '';
  need(first.length === 200 && first[0] === '1' && first.slice(59, 63) === 'SUE1', 'Ese archivo no es un GT_PAGOS de Banco Nación.');
  const h = {branch: first.slice(12, 16), account: first.slice(16, 30), agreementCode: first.slice(63, 73), sendNumber: first.slice(73, 79)};
  need(/^\d{4}$/.test(h.branch) && /^\d{14}$/.test(h.account) && /^\d{10}$/.test(h.agreementCode), 'El encabezado del GT_PAGOS no trae una cuenta válida.');
  const block1 = '011' + h.branch, cbu = block1 + cbuDigit(block1, [7, 1, 3, 9, 7, 1, 3]) + h.account;
  need(/^\d{22}$/.test(cbu) && cbuDigit(h.account.slice(0, 13), [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]) === h.account[13], 'El encabezado del GT_PAGOS no trae una cuenta válida.');
  return {payerCbu: cbu, agreementCode: String(Number(h.agreementCode)), sendNumber: Number(h.sendNumber)};
}

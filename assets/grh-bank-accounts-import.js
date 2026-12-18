// «Cargar desde el respaldo de GRH» (Cuentas bancarias): lee el respaldo de GRH EN ESTA COMPUTADORA y arma el borrador de
// cuentas sueldo de los contratos propios: banco, CBU, número y tipo de cuenta, tomados del legajo de GRH (LEGA_12,
// CODI_61, TCTA_12, NCTA_12, cbu_12/CBU) y del catálogo de bancos (banco.DETA_61). Sólo entra un CBU que pasa los dígitos
// de control del BCRA. Nada se guarda hasta que una persona revisa el conjunto y lo propone, y otra lo aprueba.
import { bankAccountCbu, BANK_PAYMENT_CHANNEL_VERSION } from './own-bank-accounts-model.js';

const WANT = { legajo: ['CODI_01', 'LEGA_12', 'CODI_61', 'TCTA_12', 'NCTA_12', 'cbu_12', 'CBU', 'IDPERSONA'], banco: ['CODI_61', 'DETA_61'], persona: ['IDPERSONA', 'CUIL_12'] };
const clean = v => typeof v === 'string' ? v.normalize('NFC').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim() : '';
const legajoKey = v => { const s = String(v ?? '').trim(); return /^[0-9]{1,12}$/.test(s) ? String(Number(s)) : ''; };

/** Lector incremental del volcado: guarda sólo las columnas de cuentas del legajo y el nombre de cada banco. */
export class GrhBankReader {
  constructor() { this.columns = { legajo: [], banco: [], persona: [] }; this.table = null; this.rest = ''; this.rows = []; this.banks = new Map(); this.cuils = new Map(); this.completedOn = null; }
  push(text) {
    let start = 0;
    for (;;) {
      const nl = text.indexOf('\n', start);
      this.rest += nl < 0 ? text.slice(start) : text.slice(start, nl);
      if (nl < 0) break;
      this.line(this.rest); this.rest = ''; start = nl + 1;
    }
  }
  finish() {
    if (this.rest) this.line(this.rest); this.rest = '';
    if (!this.rows.length) throw new Error('El archivo no tiene legajos de GRH. Elegí el respaldo completo de GRH (.sql o .sql.gz).');
    // CUIL de cada legajo (tabla persona): sirve para buscar la cuenta en los archivos que ya mandó la oficina.
    const cuilByLegajo = new Map();
    for (const r of this.rows) { const c = this.cuils.get(String(r.personId ?? '')); if (r.legajo && c && r.company) cuilByLegajo.set(r.company + ':' + r.legajo, c); }
    return { rows: this.rows, banks: this.banks, completedOn: this.completedOn, cuilByLegajo };
  }
  line(line) {
    if (line.startsWith('-- Dump completed on ')) { const m = /(\d{4}-\d{2}-\d{2})/.exec(line); if (m) this.completedOn = m[1]; return; }
    const m = /^CREATE TABLE `(legajo|banco|persona)`/.exec(line); if (m) { this.table = m[1]; this.columns[this.table] = []; return; }
    if (this.table && line.startsWith('  `')) { this.columns[this.table].push(line.slice(3, line.indexOf('`', 3))); return; }
    if (this.table && line.startsWith(')')) { this.table = null; return; }
    if (line.startsWith('INSERT INTO `legajo` VALUES')) this.tuples(line, 'legajo');
    else if (line.startsWith('INSERT INTO `banco` VALUES')) this.tuples(line, 'banco');
    else if (line.startsWith('INSERT INTO `persona` VALUES')) this.tuples(line, 'persona');
  }
  tuples(line, table) {
    const cols = this.columns[table], idx = WANT[table].map(c => cols.indexOf(c));
    if (idx[0] < 0 || idx[1] < 0) throw new Error('El archivo no tiene la tabla «' + table + '» de GRH con sus columnas.');
    const n = line.length; let i = line.indexOf('VALUES ') + 7;
    while (i < n && line[i] === '(') {
      i++; const values = [];
      for (;;) {
        let v;
        if (line[i] === "'") {
          let j = i + 1, s = '';
          for (;;) { const c = line[j]; if (j >= n) throw new Error('El archivo de GRH está cortado.'); if (c === '\\') { s += line[j + 1]; j += 2; } else if (c === "'") { if (line[j + 1] === "'") { s += "'"; j += 2; } else break; } else { s += c; j++; } }
          v = s; i = j + 1;
        } else { let j = i; while (j < n && line[j] !== ',' && line[j] !== ')') j++; v = line.slice(i, j); if (v === 'NULL') v = null; i = j; }
        values.push(v);
        if (line[i] === ',') { i++; continue; }
        if (line[i] === ')') { i++; break; }
        throw new Error('El archivo de GRH tiene un formato desconocido.');
      }
      const pick = idx.map(k => (k < 0 ? null : values[k]));
      if (table === 'banco') this.banks.set(String(pick[0]), clean(pick[1]));
      else if (table === 'persona') { const c = String(pick[1] ?? '').replace(/[^0-9]/g, ''); if (/^\d{11}$/.test(c)) this.cuils.set(String(pick[0]), c); }
      else this.rows.push({ company: String(pick[0] ?? ''), legajo: legajoKey(pick[1]), bankCode: pick[2] === null ? null : String(pick[2]), typeCode: pick[3], accountNumber: pick[4], cbu12: pick[5], cbu: pick[6], personId: pick[7] });
      if (line[i] === ',') i++; else break;
    }
  }
}

/** Lee el File elegido (.sql.gz descomprime en el navegador, o .sql). */
export async function readGrhBankFile(file, { onProgress } = {}) {
  const name = String(file?.name ?? '').toLowerCase();
  if (!/\.(sql|gz)$/.test(name)) throw new Error('Elegí el respaldo de GRH (.sql.gz o .sql).');
  let stream = file.stream(); if (name.endsWith('.gz')) stream = stream.pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.pipeThrough(new TextDecoderStream('latin1')).getReader(), dump = new GrhBankReader();
  let read = 0;
  for (;;) { const { value, done } = await reader.read(); if (done) break; dump.push(value); read += value.length; onProgress?.(read); }
  const out = dump.finish();
  if (!out.completedOn) { const m = /(\d{4})(\d{2})(\d{2})/.exec(name); if (m) out.completedOn = m[1] + '-' + m[2] + '-' + m[3]; }
  return out;
}

const digits = v => String(v ?? '').replace(/[^0-9]/g, '');
// GRH guarda algunos CBU de Banco Nación con 21 dígitos: perdió el cero inicial (011… quedó 11…). Se repone sólo si, con
// el cero adelante, los dos dígitos de control del BCRA dan bien; si no, el dato queda como está y no entra.
export const grhCbu = v => { const d = digits(v); return d.length === 21 && bankAccountCbu('0' + d) ? '0' + d : d; };
/**
 * Arma las cuentas para los contratos propios que todavía no tienen una cuenta habilitada en el borrador.
 * sources: bootstrap.sources ({contracts:[{contractId, employeeNumber,…}]}); existing: cuentas del borrador.
 * Banco Nación (CBU 011…): caja de ahorro (las cuentas sueldo de GRH son todas TCTA 4).
 * Credicoop (CBU 191…): tipo según TCTA de GRH (1 cuenta corriente, 2 caja de ahorro: así lo escribe GRH en su archivo de
 * acreditación de 30 posiciones) y número SSS-NNNNNN-V. El número sale del legajo (NCTA = número y dígito) y se acepta sólo
 * si coincide con el CBU (posiciones 15 a 21; sucursal en 5 a 7). Con NCTA vacío se toma del CBU: esa correspondencia se
 * comprobó contra el archivo real de acreditación Credicoop de GRH (agosto 2026), sin excepciones.
 * Banco Credicoop en GRH con CBU de otra entidad: GRH le paga por «Transferencias varias» de Credicoop, y así se declara
 * el canal; el banco de la cuenta es el del CBU y el tipo sale del TCTA (4 y 2 caja de ahorro, 1 cuenta corriente). Transferencias varias exige caja de ahorro: sin
 * ella el canal queda pendiente de declarar.
 */
const CBU_ENTITIES = { '007': 'Banco de Galicia', '011': 'Banco de la Nación Argentina', '014': 'Banco de la Provincia de Buenos Aires', '015': 'ICBC', '017': 'BBVA', '027': 'Banco Supervielle', '034': 'Banco Patagonia', '044': 'Banco Hipotecario', '072': 'Banco Santander', '143': 'Brubank', '150': 'HSBC', '191': 'Banco Credicoop', '285': 'Banco Macro', '322': 'Banco Industrial', '384': 'Wilobank', '389': 'Banco de Comercio' };
export function grhCredicoopAccount(cbu, ncta) {
  if (!cbu.startsWith('191')) return null;
  const fromCbu = cbu.slice(4, 7) + '-' + cbu.slice(14, 20) + '-' + cbu[20], n = digits(ncta);
  if (!n) return /^0+$/.test(cbu.slice(14, 20)) ? null : fromCbu;
  return n.padStart(7, '0').slice(-7) === cbu.slice(14, 21) && n.length <= 7 ? fromCbu : null;
}
// Cuenta sueldo de Credicoop sucursal Junín (319) que GRH tiene sólo por NÚMERO (legajos anteriores a 2018, sin CBU):
// GRH les paga con su archivo «BANCARIZACION» ('191319' + cuenta de 7 dígitos + tipo), que no usa CBU. El CBU de esas
// cuentas se arma con la regla del banco —191 0319 2 · 55 + tipo (1 caja de ahorro, 0 cuenta corriente) + 319 + cuenta—,
// que coincide con el CBU real en las 119 cajas de ahorro de Junín que sí lo tienen. Sirve para identificar el banco; el
// archivo de acreditación de Credicoop sale con el número de cuenta, igual que en GRH.
const cbuDigit = (text, weights) => String((10 - [...text].reduce((sum, d, i) => sum + Number(d) * weights[i], 0) % 10) % 10);
export function grhCredicoopCbuFromNumber(ncta, tcta) {
  const n = digits(ncta), t = digits(tcta);
  if (n.length < 2 || n.length > 7 || /^0+$/.test(n) || !['1', '2'].includes(t)) return null;
  const first = '1910319', second = '55' + (t === '2' ? '1' : '0') + '319' + n.padStart(7, '0');
  const cbu = first + cbuDigit(first, [7, 1, 3, 9, 7, 1, 3]) + second + cbuDigit(second, [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]);
  return bankAccountCbu(cbu) ? cbu : null;
}
export function grhBankDraft(sources, grh, existing, { validFrom, documentReference, newId = () => crypto.randomUUID(), office = null }) {
  const byLegajo = new Map();
  for (const r of grh.rows) { if (!r.legajo) continue; const list = byLegajo.get(r.legajo) ?? []; list.push(r); byLegajo.set(r.legajo, list); }
  const covered = new Set(existing.filter(a => a.status === 'enabled' && a.contractId).map(a => a.contractId.toLowerCase()));
  const accounts = [], summary = { loaded: 0, alreadyHad: 0, noLegajo: 0, noCbu: 0, conflict: 0, byBank: {} };
  for (const c of sources.contracts) {
    if (covered.has(c.contractId.toLowerCase())) { summary.alreadyHad++; continue; }
    const rows = byLegajo.get(legajoKey(c.employeeNumber)) ?? [];
    if (!rows.length) { summary.noLegajo++; continue; }
    const valid = [...new Map(rows.map(r => [grhCbu(r.cbu12) || grhCbu(r.cbu), r])).entries()].filter(([cbu]) => bankAccountCbu(cbu));
    if (!valid.length) {
      // Sin CBU: sólo Credicoop Junín por número de cuenta, y sólo si el legajo tiene un único número.
      // Un CBU con dígitos de control que no dan (mal cargado en GRH) no impide pagar por número: GRH acredita por número.
      const byNumber = [...new Map(rows.filter(r => /CREDICOOP/i.test(grh.banks.get(String(r.bankCode)) || '')).map(r => [grhCredicoopCbuFromNumber(r.accountNumber, r.typeCode), r])).entries()].filter(([cbu]) => cbu);
      if (byNumber.length !== 1 || rows.length !== 1) {
        // Último recurso: la cuenta con la que la oficina ya le pagó, en los archivos de acreditación que se eligieron.
        const cuil = grh.cuilByLegajo?.get(String(rows[0].company) + ':' + legajoKey(c.employeeNumber)), found = cuil && office?.get(cuil);
        if (rows.length === 1 && found && bankAccountCbu(found.cbu)) {
          const entity = CBU_ENTITIES[found.cbu.slice(0, 3)] || 'Entidad ' + found.cbu.slice(0, 3), transfers = found.channel === 'credicoop_transfers';
          const bankLabel = (transfers ? entity + ' (transferencias varias por Credicoop)' : found.bank || entity).slice(0, 160);
          accounts.push({ id: newId(), contractId: c.contractId, bankLabel, cbu: found.cbu, accountType: found.accountType ?? null, accountNumber: found.accountNumber ?? null,
            currency: 'ARS', validFrom, validUntil: null, status: 'enabled', documentReference: ('Sin CBU en GRH. Tomado del archivo que ya mandó la oficina: ' + found.source).slice(0, 180), paymentChannelVersion: BANK_PAYMENT_CHANNEL_VERSION, paymentChannel: transfers ? 'credicoop_transfers' : 'bank_payroll' });
          summary.loaded++; summary.fromOffice = (summary.fromOffice ?? 0) + 1; summary.byBank[bankLabel] = (summary.byBank[bankLabel] ?? 0) + 1; continue;
        }
        summary.noCbu++; continue;
      }
      const [cbu, r] = byNumber[0], bankLabel = (grh.banks.get(String(r.bankCode)) || 'Banco Credicoop').slice(0, 160);
      accounts.push({ id: newId(), contractId: c.contractId, bankLabel, cbu, accountType: digits(r.typeCode) === '1' ? 'CC' : 'CA', accountNumber: grhCredicoopAccount(cbu, r.accountNumber),
        currency: 'ARS', validFrom, validUntil: null, status: 'enabled', documentReference: 'GRH: cuenta Credicoop Junín por número, sin CBU válido. CBU armado con sucursal 319 y número de cuenta; se acredita por número.', paymentChannelVersion: BANK_PAYMENT_CHANNEL_VERSION, paymentChannel: 'bank_payroll' });
      summary.loaded++; summary.byNumber = (summary.byNumber ?? 0) + 1; summary.byBank[bankLabel] = (summary.byBank[bankLabel] ?? 0) + 1; continue;
    }
    if (valid.length > 1) { summary.conflict++; continue; }
    const [cbu, r] = valid[0];
    const grhBank = grh.banks.get(String(r.bankCode)) || '', entity = CBU_ENTITIES[cbu.slice(0, 3)] || 'Entidad ' + cbu.slice(0, 3);
    const viaCredicoop = /CREDICOOP/i.test(grhBank) && !cbu.startsWith('191');
    const bankLabel = (viaCredicoop ? entity + ' (transferencias varias por Credicoop)' : grhBank || entity).slice(0, 160);
    const credicoop = cbu.startsWith('191'), tcta = digits(r.typeCode);
    const accountType = cbu.startsWith('011') ? 'CA' : credicoop || viaCredicoop ? (tcta === '1' ? 'CC' : tcta === '2' || tcta === '4' ? 'CA' : null) : null;
    const number = credicoop ? grhCredicoopAccount(cbu, r.accountNumber) : clean(r.accountNumber).slice(0, 40) || null;
    accounts.push({ id: newId(), contractId: c.contractId, bankLabel, cbu, accountType, accountNumber: number,
      currency: 'ARS', validFrom, validUntil: null, status: 'enabled', documentReference, paymentChannelVersion: BANK_PAYMENT_CHANNEL_VERSION, paymentChannel: viaCredicoop ? (accountType === 'CA' ? 'credicoop_transfers' : null) : 'bank_payroll' });
    summary.loaded++; summary.byBank[bankLabel] = (summary.byBank[bankLabel] ?? 0) + 1;
  }
  return { accounts, summary };
}

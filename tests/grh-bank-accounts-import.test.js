import test from 'node:test';
import assert from 'node:assert/strict';
import { GrhBankReader, grhBankDraft } from '../assets/grh-bank-accounts-import.js';
import { bankAccountsDefinition } from '../assets/own-bank-accounts-model.js';

// CBU de ejemplo con dígitos de control correctos (no son cuentas reales).
const cbu = (bank7, acc13) => { const c = (d, w) => (10 - [...d].reduce((s, x, i) => s + Number(x) * w[i], 0) % 10) % 10; return bank7 + c(bank7, [7, 1, 3, 9, 7, 1, 3]) + acc13 + c(acc13, [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]); };
const NAC = cbu('0110000', '0000000000001'), SAN = cbu('0720000', '0000000000002');
const dump = [
  'CREATE TABLE `banco` (', '  `CODI_61` int,', '  `DETA_61` varchar(40),', ') ENGINE=InnoDB;',
  "INSERT INTO `banco` VALUES (105,'BCO NACION'),(102,'BANCO SANTANDER RIO');",
  'CREATE TABLE `legajo` (', '  `CODI_01` int,', '  `LEGA_12` int,', '  `CODI_61` int,', '  `TCTA_12` varchar(1),', '  `NCTA_12` varchar(16),', '  `cbu_12` varchar(23),', '  `CBU` varchar(255),', ') ENGINE=InnoDB;',
  `INSERT INTO \`legajo\` VALUES (1,10,105,'4','123',NULL,'${NAC}'),(1,11,102,'2',' 9 ','${SAN}',NULL),(1,12,101,'1','555',NULL,NULL),(1,13,102,'2','7','${SAN.slice(0, 21)}9',NULL);`,
  '-- Dump completed on 2026-11-29 15:00:00', ''].join('\n');

test('cuentas desde el respaldo de GRH: sólo CBU válidos, Nación como caja de ahorro, sin duplicar contratos con cuenta', () => {
  const r = new GrhBankReader(); r.push(dump.slice(0, 200)); r.push(dump.slice(200)); const grh = r.finish();
  assert.equal(grh.completedOn, '2026-11-29'); assert.equal(grh.banks.get('105'), 'BCO NACION');
  const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const sources = { contracts: [10, 11, 12, 13, 14, 15].map(n => ({ contractId: id(n), registrationId: id(100 + n), employeeNumber: String(n), name: 'x' })) };
  let k = 0; const existing = [{ contractId: id(15), status: 'enabled' }];
  const { accounts, summary } = grhBankDraft(sources, grh, existing, { validFrom: '2026-11-01', documentReference: 'Respaldo de GRH', newId: () => id(900 + ++k) });
  assert.deepEqual(summary, { loaded: 2, alreadyHad: 1, noLegajo: 1, noCbu: 2, conflict: 0, byBank: { 'BCO NACION': 1, 'BANCO SANTANDER RIO': 1 } });
  assert.deepEqual(accounts.map(a => [a.contractId, a.cbu, a.accountType, a.accountNumber, a.paymentChannel]), [[id(10), NAC, 'CA', '123', 'bank_payroll'], [id(11), SAN, null, '9', 'bank_payroll']]);
  assert.doesNotThrow(() => bankAccountsDefinition({ accounts }));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {bankPackPlan, buildBankPack, bankPackPreviousWeekday, bankPackLiquidationDate} from '../assets/own-bank-output-month-pack.js';

const ok = {period: '2026-12', creditDate: '2026-12-30', compensationDate: '2026-12-29', calendarConfirmed: true, payerCbu: '0110000000000000000000', agreementCode: '65180000', firstSendNumber: '1'};

test('fechas: día hábil anterior y último día del mes', () => {
  assert.equal(bankPackPreviousWeekday('2026-12-28'), '2026-12-25'); // lunes → viernes
  assert.equal(bankPackPreviousWeekday('2026-12-30'), '2026-12-29');
  assert.equal(bankPackLiquidationDate('2026-12'), '2026-12-31');
  assert.equal(bankPackLiquidationDate('2028-02'), '2028-02-29');
});

test('el plan arma todas las salidas de la oficina con los envíos de Nación en orden', () => {
  const plan = bankPackPlan(ok);
  assert.deepEqual(plan.map(j => j.key), ['general', 'bna42', 'bna55', 'credicoop42', 'credicoop55', 'transfers', 'santander42', 'santander55', 'htc']);
  assert.equal(plan[1].profile.sendNumber, '1'); assert.equal(plan[2].profile.sendNumber, '2');
  assert.equal(plan[1].profile.agreementCode, '0065180000'); assert.equal(plan[1].profile.detailLayout, 'oficina');
  assert.equal(plan.at(-1).profile.liquidationDate, '2026-12-31');
});

test('el plan rechaza datos incompletos con mensajes claros', () => {
  assert.throws(() => bankPackPlan({...ok, payerCbu: '0720000000000000000000'}), /empieza con 011/);
  assert.throws(() => bankPackPlan({...ok, compensationDate: '2026-12-30'}), /anterior/);
  assert.throws(() => bankPackPlan({...ok, calendarConfirmed: false}), /días hábiles/);
});

test('una salida con observaciones no se arma y las demás sí; todo va en un ZIP', async () => {
  const file = name => () => ({bytes: new TextEncoder().encode(name), filename: name, recordCount: 2, totalCents: '100'});
  const plan = [
    {key: 'general', label: 'Control', always: true, issues: {}, prepare: async () => ({ready: false, rows: []}), profile: {}, files: [[file('CONTROL.xlsx'), null]]},
    {key: 'a', label: 'Banco A', issues: {NO_ACCOUNT: 'sin cuenta aprobada'}, prepare: async () => ({ready: false, rows: [{issues: ['NO_ACCOUNT']}, {issues: ['NO_ACCOUNT']}], issues: ['NO_ACCOUNT']}), profile: {}, files: [[file('A.txt'), null]]},
    {key: 'b', label: 'Banco B', issues: {}, prepare: async () => ({ready: true, selectedCount: 3, rows: []}), profile: {}, files: [[file('B.txt'), 'B FINAL.TXT']]},
    {key: 'c', label: 'Banco C', issues: {}, prepare: async () => ({ready: true, selectedCount: 0, rows: []}), profile: {}, files: [[file('C.txt'), null]]},
  ];
  const out = await buildBankPack([], {}, [], plan, {period: '2026-12'});
  assert.deepEqual(out.files.map(f => f.name), ['CONTROL.xlsx', 'B FINAL.TXT']);
  assert.deepEqual(out.blocked, [{label: 'Banco A', problems: ['2 recibos: sin cuenta aprobada']}]);
  assert.deepEqual(out.empty, ['Banco C']);
  assert.equal(out.zip.name, 'ARCHIVOS BANCO 12.2026.zip');
  assert.equal(String.fromCharCode(...out.zip.bytes.slice(0, 2)), 'PK');
});

test('el CBU y el convenio salen del encabezado de un GT_PAGOS anterior', async () => {
  const {bankPackPayerFromGt} = await import('../assets/own-bank-output-month-pack.js');
  const {bnaGtFile, BNA_GT_LAYOUTS} = await import('../assets/own-bank-output-layouts.js');
  const {bankAccountCbu} = await import('../assets/own-bank-accounts-model.js');
  const gt = bnaGtFile({header: {taxId: '30000000007', branch: '0911', account: '00000000123459', currencyCode: '0', date: '20260827', information: '', agreementCode: '0065180000', sendNumber: '000002'}, details: [{cbu: '0110911930091100000013', cents: '100', cuil: '27333333334', loanIdentifier: '0000', reference: '12382026M000000'}]}, BNA_GT_LAYOUTS.oficina);
  const r = bankPackPayerFromGt(gt);
  assert.equal(r.payerCbu.slice(0, 7), '0110911'); assert.equal(r.payerCbu.slice(8), '00000000123459'); assert.ok(bankAccountCbu(r.payerCbu));
  assert.equal(r.agreementCode, '65180000');
  assert.throws(() => bankPackPayerFromGt(new TextEncoder().encode('hola\r\n')), /no es un GT_PAGOS/);
});

test('CBU repetido: se acepta solo si es la misma persona', async () => {
  const {bankPackRepeatsSamePerson} = await import('../assets/own-bank-output-month-pack.js');
  const row = (cbu, cuil, rep = true) => ({account: {cbu}, cuil, issues: rep ? ['REPEATED_DESTINATION'] : []});
  assert.deepEqual(bankPackRepeatsSamePerson([row('1', '20-1-3'), row('1', '2013'), row('2', '5', false)]), {ok: true, groups: 1, inFile: 1});
  assert.equal(bankPackRepeatsSamePerson([row('1', '201'), row('1', '202')]).ok, false);
  assert.deepEqual(bankPackRepeatsSamePerson([]), {ok: true, groups: 0, inFile: 0});
});

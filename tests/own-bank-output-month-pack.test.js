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

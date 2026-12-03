// Tablero del Intendente: bloques armados con totales inventados (ninguna persona ni importe real).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {payrollFixture} from './fixtures/mayor-dashboard-synthetic.js';
import {spendBlock, staffBlock, absenceBlock, clocksBlock, budgetBlock, topAlerts, monthText, pesos, signedPercent, yearMovements} from '../assets/mayor-dashboard-model.js';


test('gasto en personal: último mes completo, variación, acumulado del año y meses en curso fuera', () => {
  const s = spendBlock(payrollFixture());
  assert.equal(s.period, '2026-10'); assert.deepEqual(s.partial, ['2026-11']);
  // Octubre (i = 12): bruto 112 M + 30 M, contribuciones 18 M + 5 M.
  assert.equal(s.cost, 112000000 + 30000000 + 18000000 + 5000000); assert.equal(s.people, 700);
  assert.equal(s.costChange, (165000000) / (164000000) - 1); assert.equal(s.yearChange, 165000000 / 153000000 - 1);
  assert.equal(s.trend.length, 13); assert.equal(s.trend.at(-1).period, '2026-10');
  assert.equal(s.ytd.year, '2026'); assert.equal(s.ytd.months, 10);
  assert.equal(s.ytd.cost, Array.from({length: 10}, (_, k) => 100000000 + (k + 3) * 1000000 + 30000000 + 23000000).reduce((a, b) => a + b, 0));
  assert.deepEqual(s.agreements.map(a => a.name), ['Planta Permanente', 'Personal Temporario']);
  assert.equal(spendBlock(null), null); assert.equal(spendBlock({payroll: []}), null);
});

test('plantel, ausentismo, relojes y presupuesto', () => {
  const staff = staffBlock({active: 1100, today: '2026-12-03', movements: Array.from({length: 14}, (_, i) => ({period: '2025-' + String(i % 12 + 1).padStart(2, '0'), hires: i, exits: 1})), byAgreement: []});
  assert.equal(staff.active, 1100); assert.deepEqual(staff.year, yearMovements(Array.from({length: 14}, (_, i) => ({hires: i, exits: 1})))); assert.equal(staff.year.hires, 2 + 3 + 4 + 5 + 6 + 7 + 8 + 9 + 10 + 11 + 12 + 13);
  assert.equal(staffBlock({}), null);
  const abs = absenceBlock({series: [{period: '2026-08-01', events: 120, affectedPeople: 90, sourceDeclaredDays: 300}, {period: '2026-09-01', events: 150, affectedPeople: 110, sourceDeclaredDays: 340}, {period: '2026-10-01', events: 10, affectedPeople: 9, partial: true}]}, {maxDate: '2026-10-05'}, 1100);
  assert.equal(abs.period, '2026-09'); assert.equal(abs.people, 110); assert.equal(abs.change, 150 / 120 - 1); assert.equal(abs.share, 0.1); assert.equal(abs.cutoff, '2026-10-05');
  assert.equal(absenceBlock({series: []}), null);
  const clocks = clocksBlock(payrollFixture());
  assert.deepEqual([clocks.total, clocks.ok, clocks.late, clocks.down], [3, 1, 1, 1]);
  const spend = spendBlock(payrollFixture());
  const budget = budgetBlock({fiscalYear: 2026, approved: {expenditures: '31854092000.00', staffingEstablishment: {departmentExecutive: [{unit: 'position', quantity: 25}, {unit: 'teaching_hour', quantity: 435}], deliberativeCouncil: [{unit: 'position', quantity: 12}]}},
    source: {legalInstrument: {number: '1021/2025'}}, execution: {available: false}}, spend);
  assert.equal(budget.total, 31854092000); assert.equal(budget.positions, 37); assert.equal(budget.spent, spend.ytd.cost); assert.equal(budget.share, spend.ytd.cost / 31854092000); assert.equal(budget.pace, 10 / 13);
  assert.equal(budgetBlock({fiscalYear: 2027, approved: {expenditures: '10.00'}}, spend).share, null);
  assert.equal(budgetBlock({}, spend), null);
  assert.equal(topAlerts([1, 2, 3, 4, 5, 6, 7]).length, 6);
});

test('formatos y privacidad del tablero', () => {
  assert.equal(monthText('2026-10'), 'octubre de 2026'); assert.equal(pesos(165000000, true), '$ 165,0 M'); assert.equal(pesos(1234.4), '$ 1.234');
  assert.equal(signedPercent(0.0612), '+6,1 %'); assert.equal(signedPercent(-0.02), '−2 %'); assert.equal(signedPercent(null), '—');
  // La página sólo llama a lecturas agregadas y nunca a cierres, padrón nominal ni escrituras.
  const page = fs.readFileSync('assets/mayor-dashboard-page.js', 'utf8');
  assert.ok(!/internal-own-payroll-close|method:\s*'(POST|PUT|DELETE)'|innerHTML/.test(page));
  const html = fs.readFileSync('tablero-intendente.html', 'utf8');
  assert.match(html, /<div class="top-actions">/, 'la campanita tiene dónde montarse');
  assert.match(html, /id="alertas"/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlySeries, headline, byAgreement, clockStatus } from '../assets/payroll-analytics-model.js';
import { assertPayrollAnalytics } from '../lib/payroll-analytics.js';

const row = (period, agreement, net, people = 10, kind = 'M', origin = 'GRH') => ({ period, kind, agreement, people, gross: String(net * 1.5), deduction: String(net * 0.5), net: String(net), employer: String(net * 0.3), origin });
const rows = [row('2026-09', '1', 1000), row('2026-09', '4', 500, 5), row('2026-10', '1', 1100), row('2026-10', '4', 600, 6), row('2026-10', '1', 300, 10, 'V'), row('2026-11', '1', 1200, 10, 'M', 'MuniControl')];

test('serie mensual, indicadores y convenios', () => {
  const s = monthlySeries(rows);
  assert.deepEqual(s.map(x => [x.period, x.net, x.people]), [['2026-09', 1500, 15], ['2026-10', 1700, 16], ['2026-11', 1200, 10]]);
  const h = headline(s);
  assert.equal(h.period, '2026-10'); assert.deepEqual(h.partial, ['2026-11']); assert.ok(Math.abs(h.netChange - (1700 - 1500) / 1500) < 1e-9); assert.equal(h.peopleChange, 1);
  assert.deepEqual(byAgreement(rows, '2026-10').map(a => [a.name, a.net]), [['Planta Permanente', 1100], ['Personal Temporario', 600]]);
});

test('estado de relojes por su última marca', () => {
  const now = Date.parse('2026-11-30T12:00:00Z');
  const s = clockStatus([{ site: 'A', lastMark: '2026-11-29T12:00:00Z' }, { site: 'B', lastMark: '2026-11-25T12:00:00Z' }, { site: 'C', lastMark: '2026-10-06T12:00:00Z' }, { site: 'D', lastMark: null }], now);
  assert.deepEqual(s.map(c => [c.site, c.state]), [['A', 'al-dia'], ['B', 'atrasado'], ['C', 'caido'], ['D', 'sin-datos']]);
});

test('el lector acepta sólo agregados', () => {
  const ok = { version: 'payroll-analytics.v1', payroll: rows, attendance: [{ period: '2026-11', site: 'X', marks: 3, people: 2 }], clocks: [{ site: 'X', lastMark: null }] };
  assert.doesNotThrow(() => assertPayrollAnalytics(ok));
  assert.throws(() => assertPayrollAnalytics({ ...ok, payroll: [{ ...rows[0], legajo: '123' }] }));
  assert.throws(() => assertPayrollAnalytics({ ...ok, payroll: [{ ...rows[0], net: 'abc' }] }));
});

test('un mes con pocos convenios cargados no es «el último mes»', async () => {
  const { monthlySeries, headline } = await import('../assets/payroll-analytics-model.js');
  const r = (period, people, net) => ({ period, kind: 'M', agreement: '1', people, gross: '0', deduction: '0', net: String(net), employer: '0', origin: 'GRH' });
  const h = headline(monthlySeries([r('2026-06', 850, 900), r('2026-07', 855, 950), r('2026-08', 854, 960), r('2026-11', 523, 600)]));
  assert.equal(h.period, '2026-08'); assert.deepEqual(h.partial, ['2026-11']);
});

test('el mes en curso dice qué convenios faltan contra el último mes completo', async () => {
  const { monthsInProgress } = await import('../assets/payroll-analytics-model.js');
  const r = (period, agreement, people, net) => ({ period, kind: 'M', agreement, people, net: String(net), gross: '0', employer: '0', origin: 'GRH' });
  const rows = [r('2026-09', '1', 80, 100), r('2026-09', '4', 160, 100), r('2026-09', '6', 290, 100), r('2026-09', '2', 23, 50),
    r('2026-10', '1', 80, 100), r('2026-10', '4', 160, 100), r('2026-10', '6', 290, 100), r('2026-10', '2', 23, 50),
    { ...r('2026-11', '1', 75, 90), origin: 'MuniControl' }];
  const [m] = monthsInProgress(rows);
  assert.equal(m.period, '2026-11'); assert.deepEqual(m.done, ['Planta Permanente']);
  assert.deepEqual(m.missing, ['Funcionarios', 'Personal Interino', 'Personal Temporario']);
});

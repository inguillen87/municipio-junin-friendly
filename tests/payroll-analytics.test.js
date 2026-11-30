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
  assert.equal(h.period, '2026-11'); assert.equal(h.origin, 'MuniControl'); assert.ok(Math.abs(h.netChange - (1200 - 1700) / 1700) < 1e-9); assert.equal(h.peopleChange, -6);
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

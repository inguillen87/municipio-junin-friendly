import test from 'node:test';
import assert from 'node:assert/strict';
import {seniorityMonthsAtYearEnd, seniorityYearsFromMonths, seniorityYearsAtYearEnd, januarySeniority} from '../assets/own-seniority-year-end.js';

// Fechas sintéticas.
test('meses al 31/12 como GRH: desde el mes siguiente al de ingreso, más la antigüedad reconocida', () => {
  assert.equal(seniorityMonthsAtYearEnd({startDate: '2020-03-15', year: 2026}), 6 * 12 + 9);
  assert.equal(seniorityMonthsAtYearEnd({startDate: '2026-12-01', year: 2026}), 0);
  assert.equal(seniorityMonthsAtYearEnd({startDate: '2027-01-02', year: 2026}), 0);
  assert.equal(seniorityMonthsAtYearEnd({startDate: '2026-06-10', year: 2026, recognizedYears: '2', recognizedMonths: '3'}), 6 + 27);
});

test('fracción de seis meses: «ge» (GRH) suma un año con 6 meses justos; «gt» (texto de la ley) no', () => {
  assert.equal(seniorityYearsFromMonths(5 * 12 + 6, 'ge'), 6);
  assert.equal(seniorityYearsFromMonths(5 * 12 + 6, 'gt'), 5);
  assert.equal(seniorityYearsFromMonths(5 * 12 + 7, 'gt'), 6);
  assert.equal(seniorityYearsFromMonths(5 * 12 + 5, 'ge'), 5);
  assert.equal(seniorityYearsAtYearEnd({startDate: '2021-07-01', year: 2026}), 5, 'julio 2021 → 65 meses → 5 años y 5 meses → 5');
  assert.equal(seniorityYearsAtYearEnd({startDate: '2021-06-01', year: 2026}), 6, 'junio 2021 → 66 meses → fracción de 6 → 6');
  assert.throws(() => seniorityYearsFromMonths(10, 'eq'));
});

test('enero: lo aprobado en diciembre + 1 para quien ingresó antes del año; altas del año desde el ingreso', () => {
  const r = januarySeniority({previous: {years: '7', months: null}, startDate: '2018-02-01', year: 2026});
  assert.deepEqual([r.ok, r.definition.years, r.definition.months, r.definition.asOfDate], [true, '8', null, '2026-12-31']);
  const alta = januarySeniority({previous: null, startDate: '2026-04-20', year: 2026});
  assert.deepEqual([alta.definition.years, alta.definition.months], ['1', '8'], 'abril → 8 meses → fracción ≥ 6 → 1 año');
  assert.equal(januarySeniority({previous: null, startDate: '2026-04-20', year: 2026, frontier: 'gt'}).definition.years, '1');
  assert.equal(januarySeniority({previous: null, startDate: '2026-07-20', year: 2026, frontier: 'gt'}).definition.years, '0');
  assert.deepEqual(januarySeniority({previous: {years: '3', months: null}, startDate: null, year: 2026}), {ok: false, reason: 'sin fecha de ingreso'});
  assert.equal(januarySeniority({previous: null, startDate: '2019-01-01', year: 2026}).ok, false);
});

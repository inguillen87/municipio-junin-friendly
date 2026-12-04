import test from 'node:test';
import assert from 'node:assert/strict';
import { dedicationPercentForSeconds, proposeDedication, dedicationRows, dedicationSummary, dedicationNoveltyRows } from '../assets/attendance-dedication-model.js';
import { assertDedicationHistory, normalizeDedicationQuery } from '../lib/attendance-dedication.js';

const H = h => Math.round(h * 3600);
const person = (id, above, previous = null, completeDays = 20) => ({ contractId: '00000000-0000-4000-8000-' + String(id).padStart(12, '0'), legajo: String(id), agreementCode: '1', days: completeDays, completeDays, spanSeconds: above + completeDays * H(6), aboveSeconds: above, previous });
const history = people => ({ version: 'attendance-dedication.v1', period: '2026-12', basisMonth: '2026-11', payrollCalculated: false, payrollPosted: false,
  rule: { baseHoursPerDay: 6, hoursPerStep: 6, percentPerStep: 5, maxPercent: 100, fullTimeFromHours: 40, lagMonths: 1 }, people });

test('escala del Acta 20: 6 h = 5 %, al paso más cercano, tope 100', () => {
  assert.equal(dedicationPercentForSeconds(0), 0);
  assert.equal(dedicationPercentForSeconds(H(2.99)), 0);
  assert.equal(dedicationPercentForSeconds(H(3)), 5);
  assert.equal(dedicationPercentForSeconds(H(17)), 15);
  assert.equal(dedicationPercentForSeconds(H(53)), 45);
  assert.equal(dedicationPercentForSeconds(H(500)), 100);
  assert.equal(dedicationPercentForSeconds(-1), null);
});

test('propuesta: Full Time desde 40 h; sin marcas no propone nada', () => {
  assert.deepEqual(proposeDedication(person(1, H(40))), { concept: '95', percent: 100, reason: 'full_time' });
  assert.deepEqual(proposeDedication(person(2, H(24))), { concept: '44', percent: 20, reason: 'horas' });
  assert.deepEqual(proposeDedication(person(3, H(1))), { concept: null, percent: 0, reason: 'sin_horas' });
  assert.deepEqual(proposeDedication(person(4, 0, null, 0)), { concept: null, percent: 0, reason: 'sin_marcas' });
});

test('decisiones de Hugo: aceptar, igual al mes anterior, otro porcentaje, Full Time, no corresponde', () => {
  const ppl = [person(1, H(24), { concept: '44', percent: 50 }), person(2, H(24)), person(3, H(24)), person(4, H(24)), person(5, H(24))];
  const d = new Map([[ppl[0].contractId, { kind: 'previous' }], [ppl[2].contractId, { kind: 'custom', percent: 35 }], [ppl[3].contractId, { kind: 'custom', fullTime: true }], [ppl[4].contractId, { kind: 'none' }]]);
  const rows = dedicationRows(history(ppl), d);
  assert.deepEqual(rows.map(r => r.final), [{ concept: '44', percent: 50 }, { concept: '44', percent: 20 }, { concept: '44', percent: 35 }, { concept: '95', percent: 100 }, { concept: null, percent: 0 }]);
  assert.equal(rows[0].changesFromPrevious, false);
  const s = dedicationSummary(rows);
  assert.deepEqual([s.people, s.fullTime, s.dedication, s.none], [5, 1, 3, 1]);
  const out = dedicationNoveltyRows(rows, '2026-12');
  assert.equal(out.length, 4);
  assert.deepEqual(out.map(r => [r.conceptSourceId, r.quantityDecimal]), [['44', '50'], ['44', '20'], ['44', '35'], ['95', '100']]);
  assert.match(out[0].observation, /igual al mes anterior/);
  assert.ok(out.every(r => r.observation.length <= 200));
});

test('el lector rechaza formas inesperadas y meses inválidos', () => {
  assert.doesNotThrow(() => assertDedicationHistory(history([person(1, H(3))]), '2026-12'));
  assert.throws(() => assertDedicationHistory({ ...history([]), payrollPosted: true }, '2026-12'));
  assert.throws(() => assertDedicationHistory(history([{ ...person(1, H(3)), aboveSeconds: H(999) }]), '2026-12'));
  assert.throws(() => assertDedicationHistory(history([person(1, 0), person(1, 0)]), '2026-12'));
  assert.throws(() => normalizeDedicationQuery({ period: '2026-13' }));
  assert.deepEqual(normalizeDedicationQuery({ period: '2026-12' }), { period: '2026-12' });
});

test('lo pagado por GRH completa el mes anterior, suma a quien no tiene marcas y lo fijo se propone solo', async () => {
  const { mergeDedicationState, dedicationRows, dedicationDecisionRows, currentBatch } = await import('../assets/attendance-dedication-model.js');
  const c = n => '00000000-0000-0000-0000-00000000000' + n;
  const history = { period: '2026-11', people: [{ contractId: c(1), legajo: '10', days: 20, completeDays: 20, spanSeconds: 0, aboveSeconds: 30 * 3600, previous: null }] };
  const state = { grhPrevious: [{ contractId: c(1), legajo: '10', concept: '44', percent: 25 }, { contractId: c(2), legajo: '20', concept: '95', percent: 100 }],
    grhMonth: '2026-10', fixed: [{ contractId: c(3), legajo: '30', concept: '44', percent: 40 }], batches: [{ batchId: c(9), state: 'returned', events: [] }] };
  const { history: h, decisions } = mergeDedicationState(history, state);
  assert.deepEqual(h.people.map(p => p.legajo), ['10', '20', '30']);
  assert.equal(h.people[0].previous.percent, 25); assert.equal(h.people[0].previous.month, '2026-10'); assert.equal(h.people[1].previous.concept, '95');
  const rows = dedicationRows(h, decisions);
  assert.deepEqual(rows[2].final, { concept: '44', percent: 40 });
  const out = dedicationDecisionRows(rows, decisions);
  assert.equal(out[2].fixed, true); assert.equal(out[0].fixed, false); assert.equal(out[1].concept, '95'); assert.equal(out[1].decision, 'previous');
  assert.equal(currentBatch(state).returned.batchId, c(9)); assert.equal(currentBatch(state).live, null);
});

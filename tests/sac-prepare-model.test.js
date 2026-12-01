import test from 'node:test';
import assert from 'node:assert/strict';
import {sacPrepare, sacNoveltyRows, sacSemesterMonths} from '../assets/sac-prepare-model.js';

const st = (legajo, total, days, extra = []) => ({legajo, agreementCode: null, lines: [{code: '1', amount: '100.00', quantity: String(days)}, {code: '993', amount: total, quantity: null}, ...extra]});
const months = list => list.map(([period, statements]) => ({period, statements}));

test('semester months for June and December only', () => {
  assert.deepEqual(sacSemesterMonths('2026-12'), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(sacSemesterMonths('2026-06')[0], '2026-01');
  assert.throws(() => sacSemesterMonths('2026-11'));
});

test('base is the best monthly 993 and days are the basic days, capped at 180, as GRH', () => {
  const m = [['2026-07', [st('10', '1000.00', 30)]], ['2026-08', [st('10', '1500.50', 30)]], ['2026-09', [st('10', '1200.00', 28)]],
    ['2026-10', [st('10', '1300.00', 30)]], ['2026-11', [st('10', '1400.00', 30)]], ['2026-12', [st('10', '1450.00', 30)]]];
  const r = sacPrepare({period: '2026-12', months: months(m)});
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].bestCents, '150050'); assert.equal(r.rows[0].bestMonth, '2026-08'); assert.equal(r.rows[0].days, '178');
  assert.equal(r.rows[0].sacCents, String(Math.round(150050 * 178 / 360)));
  assert.deepEqual(r.missingMonths, []);
});

test('missing months are reported, teachers (613) and people without pay are left out', () => {
  const m = [['2026-07', [st('1', '1000.00', 30), st('2', '900.00', 30, [{code: '613', amount: '10.00', quantity: null}]), st('3', '0.00', 0)]]];
  const r = sacPrepare({period: '2026-12', months: months(m)});
  assert.deepEqual(r.missingMonths, ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(r.rows.map(x => x.legajo), ['1']);
  assert.deepEqual(r.excluded.map(x => x.legajo).sort(), ['2', '3']);
});

test('the additional health percentage (682) is copied from the last month and rows map to registered subjects', () => {
  const m = [['2026-11', [st('7', '1000.00', 30, [{code: '682', amount: '15.00', quantity: '1'}])]], ['2026-12', [st('7', '1000.00', 30, [{code: '682', amount: '20.00', quantity: '1'}])]]];
  const r = sacPrepare({period: '2026-12', months: months(m)});
  assert.equal(r.rows[0].percent682, '200');
  const subj = [{legajo: '7', contractId: 'AAAAAAAA-1111-4111-8111-111111111111', identityToken: 'a'.repeat(64)}];
  const {rows, missing} = sacNoveltyRows(r, subj);
  assert.deepEqual(missing, []);
  assert.deepEqual(rows.map(x => [x.conceptSourceId, x.amountCents, x.quantityDecimal]), [['3', '100000', '60'], ['682', '200', '1']]);
  assert.equal(rows[0].contractId, 'aaaaaaaa-1111-4111-8111-111111111111');
  assert.deepEqual(sacNoveltyRows(r, []).missing, ['7']);
});

test('repeated months or receipts are rejected instead of double counting', () => {
  assert.throws(() => sacPrepare({period: '2026-12', months: months([['2026-07', [st('1', '1.00', 30)]], ['2026-07', [st('1', '1.00', 30)]]])}));
  assert.throws(() => sacPrepare({period: '2026-12', months: months([['2026-07', [st('1', '1.00', 30), st('1', '2.00', 30)]]])}));
});

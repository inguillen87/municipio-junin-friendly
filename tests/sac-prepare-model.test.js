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

test('missing months are reported and people without pay are left out', () => {
  const m = [['2026-07', [st('1', '1000.00', 30), st('3', '0.00', 0)]]];
  const r = sacPrepare({period: '2026-12', months: months(m)});
  assert.deepEqual(r.missingMonths, ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(r.rows.map(x => x.legajo), ['1']);
  assert.deepEqual(r.excluded.map(x => x.legajo).sort(), ['3']);
});

test('docentes: base con 195 y 169, 30 días por mes cobrado (en el 5, los días del básico)', () => {
  const t = (legajo, agreementCode, lines) => ({legajo, agreementCode, lines});
  const m = [['2026-07', [t('10', '12', [{code: '1', amount: '500.00', quantity: '48'}, {code: '993', amount: '600.00', quantity: null}, {code: '195', amount: '400.00', quantity: null}]),
                          t('11', '5', [{code: '1', amount: '500.00', quantity: '20'}, {code: '993', amount: '700.00', quantity: null}, {code: '169', amount: '100.00', quantity: null}])]],
             ['2026-08', [t('10', '12', [{code: '993', amount: '600.00', quantity: null}]), t('11', '5', [{code: '993', amount: '50.00', quantity: null}, {code: '97', amount: '50.00', quantity: null}])]]];
  const r = sacPrepare({period: '2026-12', months: months(m)});
  const by = Object.fromEntries(r.rows.map(x => [x.legajo, x]));
  assert.equal(by['10'].bestCents, '100000'); assert.equal(by['10'].days, '60');
  assert.equal(by['11'].bestCents, '80000'); assert.equal(by['11'].days, '50');
  // horas cátedra en junio: un docente que entró en mayo cobra 60 días de aguinaldo, como GRH
  const teacher = [['2026-11', [t('12', null, [{code: '993', amount: '300.00', quantity: null}, {code: '613', amount: '6.00', quantity: null}])]]];
  assert.equal(sacPrepare({period: '2026-12', months: months(teacher)}).rows[0].days, '30');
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
  const src = (s, source) => ({...s, source});
  assert.throws(() => sacPrepare({period: '2026-12', months: months([['2026-07', [src(st('1', '1.00', 30), 'GRH M'), src(st('1', '2.00', 30), 'GRH M')]]])}), /dos recibos de GRH M/);
  assert.throws(() => sacPrepare({period: '2026-12', months: months([['2026-07', [st('1', '1.00', 30), src(st('1', '2.00', 30), 'GRH O')]]])}), /dos recibos/);
});

test('D1: base = 993 + 169 + 195 − retroactivos del acumulador 2 de GRH, para todos los convenios', () => {
  const lines = [{code: '1', amount: '900.00', quantity: '30'}, {code: '993', amount: '1300.00', quantity: null}, {code: '200', amount: '100.00', quantity: null},
    {code: '647', amount: '50.00', quantity: null}, {code: '2', amount: '20.00', quantity: null}, {code: '115', amount: '30.00', quantity: null},
    {code: '195', amount: '40.00', quantity: null}, {code: '169', amount: '10.00', quantity: null}, {code: '245', amount: '999.00', quantity: null}, {code: '212', amount: '7.00', quantity: null}];
  const r = sacPrepare({period: '2026-12', months: [{period: '2026-08', statements: [{legajo: '5', agreementCode: '1', lines}]}]});
  // 1300 + 10 + 40 − 100 − 50 − 20 − 30 = 1150 (245 y 212 no están en el acumulador 2)
  assert.equal(r.rows[0].bestCents, '115000');
});

test('D1: el mes suma todas sus liquidaciones (mensual + suplementaria) y no usa la del bono', () => {
  const m = [{period: '2026-09', statements: [{...st('8', '1000.00', 30), source: 'GRH M'}, {legajo: '8', agreementCode: null, source: 'GRH O', lines: [{code: '993', amount: '300.00', quantity: null}]}]},
    {period: '2026-10', statements: [{...st('8', '1200.00', 30), source: 'GRH M'}]}];
  const r = sacPrepare({period: '2026-12', months: m});
  assert.equal(r.rows[0].bestCents, '130000'); assert.equal(r.rows[0].bestMonth, '2026-09'); assert.equal(r.rows[0].days, '60');
});

test('D2: días = básico − 100 − 101 − 108 (acumulador 6 de GRH), hasta 180', () => {
  const s = (legajo, extra) => ({legajo, agreementCode: '1', lines: [{code: '1', amount: '100.00', quantity: '30'}, {code: '993', amount: '1000.00', quantity: null}, ...extra]});
  const m = [{period: '2026-07', statements: [s('9', [{code: '100', amount: '-10.00', quantity: '2'}, {code: '108', amount: '0.00', quantity: '3'}])]},
    {period: '2026-08', statements: [s('9', [{code: '101', amount: '0.00', quantity: '1'}])]}];
  assert.equal(sacPrepare({period: '2026-12', months: m}).rows[0].days, '54');
  const c7 = {legajo: '70', agreementCode: '7', lines: [{code: '10', amount: '100.00', quantity: '30'}, {code: '993', amount: '1000.00', quantity: null}]};
  assert.equal(sacPrepare({period: '2026-12', months: [{period: '2026-07', statements: [c7]}]}).rows[0].days, '30');
});

test('aguinaldo: un mes sin recibos de GRH se toma de los cierres propios', async () => {
  const {sacStatementsFromOwnClose, sacPrepare} = await import('../assets/sac-prepare-model.js');
  const e = {contractId: 'c1', employeeNumber: '200', agreementCode: '1', totals: {remuneration: '1000.00', non_remuneration: '0.00'}, quantities: [{conceptCode: '1', exactValue: {numerator: '30', denominator: '1'}}]};
  const snapshot = {employees: [e], concepts: [{contractId: 'c1', conceptCode: '1', nature: 'remuneration', amount: '800.00'}, {contractId: 'c1', conceptCode: '18', nature: 'auxiliary', amount: '100.00'}, {contractId: 'c1', conceptCode: '144', nature: 'remuneration', amount: '200.00'}]};
  const st = sacStatementsFromOwnClose([{snapshot}]);
  assert.equal(st.length, 1);
  assert.deepEqual(st[0].lines.find(l => l.code === '1'), {code: '1', amount: '800.00', quantity: '30'});
  assert.ok(!st[0].lines.some(l => l.code === '18'));
  const p = sacPrepare({period: '2026-12', months: [{period: '2026-12', statements: st}]});
  assert.equal(p.rows[0].bestCents, '100000'); assert.equal(p.rows[0].days, '30');
  assert.throws(() => sacStatementsFromOwnClose([{snapshot}, {snapshot}]), /mismo cierre/);
});

test('D3: una persona en dos cierres propios del mismo mes se suma, no se rechaza', async () => {
  const {sacStatementsFromOwnClose, sacPrepare} = await import('../assets/sac-prepare-model.js');
  const e = (rem, days) => ({contractId: 'c1', employeeNumber: '300', agreementCode: '1', totals: {remuneration: rem, non_remuneration: '0.00'}, quantities: [{conceptCode: '1', exactValue: {numerator: days, denominator: '1'}}, {conceptCode: '101', exactValue: {numerator: '2', denominator: '1'}}]});
  const a = {snapshotSha256: 'a'.repeat(64), liquidationType: 'monthly', snapshot: {employees: [e('1000.00', '30')], concepts: [{contractId: 'c1', conceptCode: '1', nature: 'remuneration', amount: '1000.00'}]}};
  const b = {snapshotSha256: 'b'.repeat(64), liquidationType: 'supplementary', snapshot: {employees: [e('250.00', '0')], concepts: [{contractId: 'c1', conceptCode: '201', nature: 'remuneration', amount: '50.00'}]}};
  const st = sacStatementsFromOwnClose([a, b]);
  assert.equal(st.length, 2);
  const p = sacPrepare({period: '2026-12', months: [{period: '2026-11', statements: st}]});
  // 1000 + 250 − 50 (retroactivo 201); días 30 − 2 (101) − 2 (101 del otro cierre) = 26
  assert.equal(p.rows[0].bestCents, '120000'); assert.equal(p.rows[0].days, '26');
  assert.throws(() => sacStatementsFromOwnClose([a, {...b, snapshotSha256: a.snapshotSha256}]), /mismo cierre/);
  assert.throws(() => sacStatementsFromOwnClose([{...a, snapshot: {...a.snapshot, employees: [e('1.00', '1'), e('1.00', '1')]}}]), /dos veces en el mismo cierre/);
});

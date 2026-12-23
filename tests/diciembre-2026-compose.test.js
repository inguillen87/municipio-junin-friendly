import test from 'node:test';
import assert from 'node:assert/strict';
import {DEC_SCALE, decemberScaleCheck, decemberSalaryItems, decemberProgram, decemberNeeds, bonusNoveltyRows, GUARANTEE_CODE, BONUS_PARAMETER_CODE} from '../assets/diciembre-2026-compose.js';
import {calculateOwnPayroll} from '../assets/own-payroll-engine.js';
import {salaryItems} from '../assets/native-salary-catalog-model.js';

// Datos sintéticos: ninguna persona real. Los importes de escala, garantía y bono son los del acta (norma pública).
const NS = 'own-payroll-namespaces.v2';
const lit = (unit, value) => ({op: 'literal', unit, value});
const con = code => ({op: 'concept', code, stage: 'exact'});
const aux = code => ({op: 'auxiliary', code, stage: 'exact'});
const add = (...n) => n.reduce((a, b) => ({op: 'add', left: a, right: b}));
const pct = (node, coef) => ({op: 'divide', left: {op: 'multiply', left: node, right: lit('coefficient', coef)}, right: lit('coefficient', '100')});
const rule = (agreementCode, code, nature, expression, validFrom = '2026-10') => ({code, unit: 'money', nature, rounding: {mode: 'half_up', precision: 2}, validFrom, expression, validUntil: null, agreementCode, ruleReference: 'Regla sintética de prueba ' + code, liquidationTypes: ['monthly']});
const bind = (agreementCode, key, sourceKind, extra) => ({key, unit: 'money', combine: 'single', onMissing: 'error', sourceKind, agreementCode, ruleReference: 'Entrada sintética ' + key, ...extra});
function monthly(a) {
  const base993 = add(aux('800000993'), aux('800000994'));
  return [
    rule(a, '1', 'remuneration', {op: 'input', key: 'sueldo', unit: 'money'}),
    rule(a, '800196001', 'auxiliary', con('1')),
    rule(a, '196', 'remuneration', {op: 'max', left: {op: 'subtract', left: lit('money', '255000.00'), right: aux('800196001')}, right: lit('money', '0')}),
    rule(a, '800000993', 'auxiliary', add(con('1'), con('196'))),
    rule(a, '800000994', 'auxiliary', lit('money', '0')), rule(a, '800000995', 'auxiliary', lit('money', '0')), rule(a, '800000888', 'auxiliary', lit('money', '0')),
    rule(a, '600', 'deduction', pct(aux('800000993'), '11')), rule(a, '601', 'deduction', pct(base993, '5')),
    rule(a, '604', 'deduction', {op: 'multiply', left: base993, right: lit('coefficient', '0.0025')}), rule(a, '685', 'deduction', {op: 'multiply', left: base993, right: lit('coefficient', '0.0075')}),
    rule(a, '682', 'deduction', {op: 'divide', left: {op: 'multiply', left: base993, right: {op: 'divide', left: {op: 'input', key: 'c1r7I682', unit: 'money'}, right: lit('money', '1')}}, right: lit('coefficient', '100')}),
    rule(a, '701', 'employer_contribution', pct(base993, '7')), rule(a, '703', 'employer_contribution', pct(aux('800000993'), '10.753')),
    rule(a, '800000996', 'auxiliary', add(con('600'), con('601'), con('604'), con('682'), con('685'))),
    rule(a, '800000990', 'auxiliary', add(con('701'), con('703'))),
    rule(a, '800000998', 'auxiliary', {op: 'subtract', left: add(aux('800000993'), aux('800000994'), aux('800000995')), right: aux('800000996')}),
    rule(a, '800000999', 'auxiliary', aux('800000998'))
  ];
}
const definition = () => ({
  namespaceVersion: NS, rules: [...monthly('1'), ...monthly('8'), {...rule('1', '245', 'non_remuneration', lit('money', '50000'), '2025-12'), liquidationTypes: ['first_fortnight']}],
  bindings: ['1', '8'].flatMap(a => [bind(a, 'c1r7Clase', 'classification_fact', {unit: 'code', sourceField: 'categoryCode'}), bind(a, 'sueldo', 'scale', {sourceCode: '1'}),
    bind(a, 'c1r7I682', 'monthly_amount', {sourceCode: '682', combine: 'sum', onMissing: 'zero'}), bind(a, 'cantidad', 'monthly_quantity', {sourceCode: '1', unit: 'days', combine: 'sum', onMissing: 'zero'})]),
  periodParticipation: {version: 'own-period-participation.v1', fullPeriod: 'neutral_fraction', treatments: [], fixedValidity: 'reject'}
});
const employee = (n, agreementCode, cls, sueldo, extra = []) => ({contractId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, employeeNumber: String(n), agreementCode, departmentCode: '1', inputs: [
  {key: 'c1r7Clase', unit: 'money', value: null, sourceReference: 'sintético'}, {key: 'sueldo', unit: 'money', value: sueldo, sourceReference: 'sintético'},
  {key: 'c1r7I682', unit: 'money', value: '0', sourceReference: 'sintético'}, {key: 'garantia196Minimo', unit: 'money', value: '535000.00', sourceReference: 'sintético'},
  {key: 'bono550Mensual', unit: 'money', value: '240000.00', sourceReference: 'sintético'}, ...extra].map(i => i.key === 'c1r7Clase' ? {...i, unit: 'code', value: cls} : i)});
const run = (rules, liquidationType, employees, period = '2026-12') => calculateOwnPayroll({version: 'own-payroll-input.v2', salaryConditionsVersion: 'own-contract-salary-conditions.v2', period, liquidationType, selection: {kind: 'all', values: []}, sourceVersions: {population: 'a'.repeat(64), rules: 'b'.repeat(64), novelties: 'c'.repeat(64)}, populationComplete: true, totalsPrecision: 2, employees, rules});
const amounts = (r, n) => Object.fromEntries(r.rows.filter(x => x.contractId.endsWith(String(n).padStart(12, '0'))).map(x => [x.conceptCode, x.amount]));
const live = (r, p) => r.validFrom <= p && (r.validUntil == null || r.validUntil >= p);

test('escala de diciembre: 3-A 402.642,71 y cada clase = 3-A × coeficiente del Acta Provincial 20, igual a la planilla', () => {
  assert.equal(DEC_SCALE[3][2], '402642.71');
  const check = decemberScaleCheck();
  assert.equal(check.length, 9);
  assert.deepEqual(check.filter(x => !x.equal), []);
  // Noviembre + 10.000 × coeficiente = diciembre (el acta sube 10.000 la clase 3-A).
  for (const [coef, nov, dec] of Object.values(DEC_SCALE)) assert.equal(Math.round((Number(nov) + 10000 * Number(coef)) * 100), Math.round(Number(dec) * 100));
});

test('maestro: cierra la escala de noviembre, agrega la de diciembre, los parámetros y las definiciones que faltan', () => {
  const item = (agreementCode, kind, code, categoryCode, value, extra = {}) => ({code, kind, unit: 'money', label: 'Escala sintética', value, active: true, nature: kind === 'scale' ? null : kind === 'concept' ? 'remuneration' : 'auxiliary', precision: 5, validFrom: '2026-11', validUntil: null, categoryCode, dependencies: [], agreementCode, ruleReference: 'Prueba sintética', ...extra});
  const items = [item('1', 'scale', '1', '3', '392642.71000'), item('1', 'scale', '1', '12', '616449.05000'), item('1', 'scale', '1', '18', '934.20000'),
    item('5', 'scale', '1', '5', '162106.40000'), item('4', 'scale', '1', '9', '1.00000'), item('1', 'concept', '1', null, null, {precision: 2}), item('4', 'concept', '1', null, null, {precision: 2})];
  const {items: out, report} = decemberSalaryItems(items, {agreementsWith196: ['1'], bonusAgreements: ['1', '4'], sacAgreements: ['4']});
  assert.equal(report.scalesClosed, 2); assert.equal(report.scalesAdded, 2);
  assert.deepEqual(report.skipped, ['4/1/9'], 'un valor que no es el de noviembre del acta no se toca');
  const c3 = out.filter(x => x.kind === 'scale' && x.agreementCode === '1' && x.categoryCode === '3');
  assert.deepEqual(c3.map(x => [x.validFrom, x.validUntil, x.value]), [['2026-11', '2026-11', '392642.71000'], ['2026-12', null, '402642.71000']]);
  assert.ok(out.some(x => x.agreementCode === '5' && x.value === '162106.40000' && x.validUntil === null), 'la escala docente no cambia');
  const params = out.filter(x => [GUARANTEE_CODE, BONUS_PARAMETER_CODE].includes(x.code));
  assert.deepEqual(params.map(x => [x.agreementCode, x.code, x.value, x.validFrom]), [['1', GUARANTEE_CODE, '535000.00', '2026-12'], ['1', BONUS_PARAMETER_CODE, '240000.00', '2026-12']]);
  assert.ok(params.every(x => !/confirmar/i.test(x.ruleReference)));
  assert.deepEqual(report.conceptsAdded, ['C1/550', 'C4/550', 'C4/3']);
  salaryItems(out.map(x => x.kind === 'scale' ? x : x.code === '1' ? x : x)); // el maestro resultante sigue siendo válido
  // Idempotente para los parámetros: una segunda pasada no los duplica.
  assert.equal(decemberSalaryItems(out, {agreementsWith196: ['1']}).report.parametersAdded, 0);
  // Una definición vigente que depende de una escala que se cierra detiene la propuesta.
  const dep = [...items, item('1', 'auxiliary', '88', null, '1.00000', {dependencies: ['scale:1:3:1:2026-11']})];
  assert.throws(() => decemberSalaryItems(dep), /dependen de una escala/);
});

test('programa: garantía con parámetros que resta el bono sólo a quien lo cobra, premios sin norma cerrados', () => {
  const {definition: d, report} = decemberProgram(definition());
  assert.deepEqual(report.guarantee, ['C1 (535.000 − 240.000 a quien cobra el bono)', 'C8 (535.000: no cobra el bono)']);
  assert.deepEqual(report.notes.filter(n => /jornada normal/.test(n)), ['C1: sin horas de contrato y de convenio en el programa; la garantía no puede exigir la jornada normal', 'C8: sin horas de contrato y de convenio en el programa; la garantía no puede exigir la jornada normal']);
  assert.deepEqual(report.blocked, ['C1/245 first_fortnight']);
  assert.equal(d.rules.find(r => r.code === '245').validUntil, '2026-11');
  const g = d.rules.filter(r => r.agreementCode === '1' && r.code === '196');
  assert.deepEqual(g.map(r => [r.validFrom, r.validUntil]), [['2026-10', '2026-11'], ['2026-12', null]]);
  assert.ok(!JSON.stringify(g[1].expression).includes('255000'), 'la constante sale de la regla');
  const rules = d.rules.filter(r => r.liquidationTypes.includes('monthly') && live(r, '2026-12'));
  const r = run(rules, 'monthly', [employee(1, '1', '3', '200000.00'), employee(2, '1', '18', '200000.00'), employee(3, '8', '3', '200000.00'), employee(4, '1', '3', '402642.71')]);
  assert.equal(amounts(r, 1)['196'], '95000.00', 'clase 3-A con bono: 535.000 − 240.000 − 200.000');
  assert.equal(amounts(r, 2)['196'] ?? '0.00', '0.00', 'clase 18: fuera de 3-A..13-I no hay garantía (Acta 007 punto 1)');
  assert.equal(amounts(r, 3)['196'], '335000.00', 'convenio 8 sin bono en diciembre');
  assert.equal(amounts(r, 4)['196'] ?? '0.00', '0.00', 'el básico de diciembre supera 295.000');
  // Noviembre sigue igual (255.000 de la regla anterior).
  const nov = run(d.rules.filter(x => x.liquidationTypes.includes('monthly') && live(x, '2026-11')).map(x => x), 'monthly', [employee(1, '1', '3', '200000.00')], '2026-11');
  assert.equal(amounts(nov, 1)['196'], '55000.00');
  // Una regla de premio nueva desde diciembre no se acepta.
  const bad = definition(); bad.rules.push({...rule('1', '250', 'non_remuneration', lit('money', '150000'), '2026-12'), liquidationTypes: ['first_fortnight']});
  assert.throws(() => decemberProgram(bad), /sin acta o decreto/);
});

test('garantía de diciembre: sólo con la jornada normal del convenio (Ley 5892 art. 53), sin proporcional por horas', () => {
  const def = definition();
  for (const a of ['1', '8']) def.bindings.push(bind(a, 'c1r7HorasContrato', 'working_time_fact', {unit: 'hours', sourceField: 'monthlyHours'}), bind(a, 'c1r7HorasConvenio', 'agreement_time_fact', {unit: 'hours', sourceField: 'monthlyHours'}));
  const {definition: d, report} = decemberProgram(def);
  assert.equal(report.notes.filter(n => /jornada normal/.test(n)).length, 0);
  const rules = d.rules.filter(r => r.liquidationTypes.includes('monthly') && live(r, '2026-12'));
  const h = (contrato, convenio) => [{key: 'c1r7HorasContrato', unit: 'hours', value: contrato, sourceReference: 'sintético'}, {key: 'c1r7HorasConvenio', unit: 'hours', value: convenio, sourceReference: 'sintético'}];
  const r = run(rules, 'monthly', [employee(1, '1', '3', '200000.00', h('180', '180')), employee(2, '1', '3', '120000.00', h('120', '180')), employee(3, '8', '13', '200000.00', h('200', '180')), employee(4, '1', '18', '200000.00', h('180', '180'))]);
  assert.equal(amounts(r, 1)['196'], '95000.00', 'jornada completa: 295.000 − 200.000');
  assert.equal(amounts(r, 2)['196'] ?? '0.00', '0.00', 'jornada reducida: sin garantía');
  assert.equal(amounts(r, 3)['196'], '335000.00', 'más horas que el convenio también es jornada normal');
  assert.equal(amounts(r, 4)['196'] ?? '0.00', '0.00', 'clase fuera de 3-A..13-I');
});

test('bono 550 de diciembre en la 2.ª liquidación: 240.000 a clases 3-A..13-I, con OSEP y 701, sin 600 ni 703', () => {
  const {definition: d, report} = decemberProgram(definition());
  assert.deepEqual(report.bonus, ['C1: 14 reglas (550, OSEP 601/604/682/685, 701; sin 600 ni 703)']);
  const v = d.rules.filter(r => r.agreementCode === '1' && r.liquidationTypes.includes('vacation'));
  assert.ok(v.every(r => r.validFrom === '2026-12' && r.validUntil === '2026-12'), 'sólo diciembre: el acta cubre noviembre y diciembre');
  assert.ok(!v.some(r => ['600', '703', '260'].includes(r.code)));
  assert.ok(!d.rules.some(r => r.agreementCode === '8' && r.liquidationTypes.includes('vacation')), 'el convenio 8 no cobra el bono');
  const r = run(v, 'vacation', [employee(1, '1', '3', '1.00'), employee(2, '1', '13', '1.00', []), employee(3, '1', '18', '1.00'),
    {...employee(4, '1', '8', '1.00'), inputs: employee(4, '1', '8', '1.00').inputs.map(i => i.key === 'c1r7I682' ? {...i, value: '1.50'} : i)}]);
  const a1 = amounts(r, 1);
  assert.equal(a1['550'], '240000.00'); assert.equal(a1['601'], '12000.00'); assert.equal(a1['604'], '600.00'); assert.equal(a1['685'], '1800.00'); assert.equal(a1['701'], '16800.00');
  assert.equal(a1['600'], undefined); assert.equal(a1['703'], undefined); assert.equal(a1['1'], undefined, 'no se liquida el básico en la 2.ª liquidación');
  assert.equal(amounts(r, 2)['550'], '240000.00');
  assert.equal(amounts(r, 3)['550'] ?? '0.00', '0.00', 'clase 18: fuera del acta');
  // Un contrato sin 550 no produce pago en la 2.ª liquidación: neto 0 (la corrida oficial rechaza netos ≤ 0, así que ese
  // contrato se deja fuera de la selección, como los 16 legajos de la V de noviembre que sólo tenían totalizadores).
  for (const c of ['550', '601', '604', '682', '685', '701', '800000994', '800000998', '800000999']) assert.equal(amounts(r, 3)[c] ?? '0.00', '0.00', c);
  assert.equal(amounts(r, 4)['682'], '3600.00', 'OSEP indirectos 1,5 % del bono');
  const tot = r.rows.filter(x => x.contractId.endsWith('000000000001') && x.conceptCode === '800000998');
  assert.equal(tot[0]?.amount ?? null, String((240000 - 12000 - 600 - 1800).toFixed(2)));
});

test('aguinaldo y necesidades: convenios con mensual sin «sac» reciben sus reglas', () => {
  const def = definition();
  def.bindings.push(bind('1', 'x', 'monthly_amount', {sourceCode: '1'}));
  assert.deepEqual(decemberNeeds(def), {agreementsWith196: ['1', '8'], bonusAgreements: ['1'], sacAgreements: ['1', '8']});
  const {definition: d, report} = decemberProgram(def);
  assert.equal(report.sac.length, 2);
  assert.ok(['1', '8'].every(a => d.rules.some(r => r.agreementCode === a && r.code === '3' && r.liquidationTypes.includes('sac'))));
  assert.ok(!d.rules.some(r => r.liquidationTypes.includes('sac') && r.code === '550'));
  // Segunda pasada: nada nuevo.
  const again = decemberProgram(d);
  assert.equal(again.definition.rules.length, d.rules.length);
});

test('novedades del bono: porcentaje de OSEP indirectos (682) y 601 distinto del 5 %, desde el recibo mensual', () => {
  const st = [{legajo: '1', lines: [{code: '993', amount: '400000.00'}, {code: '994', amount: '0.00'}, {code: '682', amount: '6000.00'}, {code: '601', amount: '20000.00'}]},
    {legajo: '2', lines: [{code: '993', amount: '400000.00'}, {code: '601', amount: '24000.00'}]}, {legajo: '3', lines: [{code: '993', amount: '400000.00'}, {code: '601', amount: '20000.00'}]}];
  const subjects = [{legajo: '1', contractId: 'AAAAAAAA-1111-4111-8111-111111111111', identityToken: 'a'.repeat(64)}, {legajo: '2', contractId: 'bbbbbbbb-1111-4111-8111-111111111111', identityToken: 'b'.repeat(64)}];
  const {rows, missing} = bonusNoveltyRows(st, subjects);
  assert.deepEqual(rows.map(r => [r.legajo, r.conceptSourceId, r.amountCents, r.quantityDecimal]), [['1', '682', '150', '1'], ['2', '601', null, '6.00']]);
  assert.equal(rows[0].contractId, 'aaaaaaaa-1111-4111-8111-111111111111');
  assert.deepEqual(missing, []);
});

test('703 con el corte de abril 2027 del convenio 1 y cita del 48 corregida', async () => {
  const {fixSeniorityCitation} = await import('../assets/diciembre-2026-compose.js');
  const a = (agreementCode, value, validFrom, validUntil) => ({code: '900000703', kind: 'auxiliary', unit: 'percent', label: 'Aporte patronal 703', value, active: true, nature: 'auxiliary', precision: 8, validFrom, validUntil, categoryCode: null, dependencies: [], agreementCode, ruleReference: 'Prueba sintética 703'});
  const items = [a('1', '10.75300000', '2026-05', '2027-04'), a('1', '11.33600000', '2027-05', null), a('4', '10.75300000', '2026-11', null)];
  const {items: out, report} = decemberSalaryItems(items);
  assert.deepEqual(report.contribution703, ['C4']);
  assert.deepEqual(out.filter(x => x.agreementCode === '4').map(x => [x.value, x.validFrom, x.validUntil]), [['10.75300000', '2026-11', '2027-04'], ['11.33600000', '2027-05', null]]);
  assert.deepEqual(decemberSalaryItems(out).report.contribution703, []);
  const c = fixSeniorityCitation([{ruleReference: 'GRH concepto 48: L[27]; Ley 5892 art. 38 2 % por año. Nuevo.'}, {ruleReference: 'otra'}]);
  assert.equal(c.fixed, 1); assert.match(c.list[0].ruleReference, /Ley 5465 art\. 34/); assert.ok(!/5892 art\. 38 2 %/.test(c.list[0].ruleReference));
});

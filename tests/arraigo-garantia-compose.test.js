import test from 'node:test';
import assert from 'node:assert/strict';
import docentes from '../assets/docentes-2026-11-data.js';
import {garantiaSalaryItems, garantiaProgram, garantiaGuard, garantiaUpgrade, GARANTIA_POLICY_AGOSTO_2026, GARANTIA_NOVIEMBRE_2026, garantiaParameters, arraigoPercent, arraigoNoveltyRows, arraigoPeople, impliedArraigoPercent, completedYears, previousMonth,
  GARANTIA_AGOSTO_2026, GARANTIA_PARAMETER, GARANTIA_AUX, GARANTIA_POLICY} from '../assets/arraigo-garantia-compose.js';
import {salaryItems} from '../assets/native-salary-catalog-model.js';
import {validateOwnPayrollRulePeriods} from '../assets/own-payroll-engine.js';
import {applyRuleFixes} from '../assets/program-rule-fixes.js';
import {ownProgramRuleKey} from '../assets/own-payroll-program-model.js';
import {baseDefinition, composed, evaluateRule, teacherInputs, PERIOD} from './fixtures/arraigo-garantia-synthetic.js';

// Todos los importes de personas son sintéticos (números redondos). Los mínimos son los de agosto de 2026 (DGE).
const AUG = {period: PERIOD, minimums: GARANTIA_AGOSTO_2026.minimums, coefficient: GARANTIA_AGOSTO_2026.coefficient};
const inputsOf = n => { const s = new Set(); const w = x => { if (x && typeof x === 'object') { if (x.op === 'input') s.add(x.key); Object.values(x).forEach(w); } }; w(n); return s; };

test('garantía: el programa compuesto es válido en todas sus vigencias, sin ciclos, y noviembre no cambia', () => {
  const {definition, report} = composed();
  assert.deepEqual(report.agreements, ['C5 (195 y 199)', 'C12 (195)', 'C13 (195)', 'C14 (195)']);
  const withFixes = applyRuleFixes(structuredClone(definition), docentes.fixes).def;
  assert.doesNotThrow(() => validateOwnPayrollRulePeriods(withFixes.rules, {namespaced: true, typedConditions: true}));
  for (const a of ['5', '12', '13', '14']) {
    const old = definition.rules.filter(r => r.agreementCode === a && r.code === '195' && r.validFrom === '2026-11');
    assert.equal(old.length, 1); assert.equal(old[0].validUntil, '2026-11', 'la regla de novedad de noviembre se cierra en noviembre');
    assert.deepEqual(old[0].expression, docentes.collections.rules.find(r => r.agreementCode === a && r.code === '195').expression, 'noviembre conserva la fórmula');
    for (const code of ['195', GARANTIA_AUX.base, GARANTIA_AUX.minimum, GARANTIA_AUX.difference]) {
      const r = definition.rules.filter(x => x.agreementCode === a && x.code === code && x.validFrom === PERIOD);
      assert.equal(r.length, 1, `C${a}/${code}`); assert.equal(r[0].validUntil, null);
      assert.ok(definition.periodParticipation.treatments.some(t => t.ruleKey === ownProgramRuleKey(r[0], definition.namespaceVersion)), 'cada regla nueva tiene tratamiento');
      for (const key of inputsOf(r[0].expression)) assert.ok(definition.bindings.some(b => b.agreementCode === a && b.key === key), `C${a}: falta la entrada ${key}`);
    }
    assert.ok(!JSON.stringify(definition.rules.filter(x => x.agreementCode === a && x.validFrom === PERIOD)).match(/1030965|0\.81/), 'los mínimos y el coeficiente no quedan escritos en la regla');
  }
  assert.equal(definition.rules.filter(r => r.agreementCode === '5' && r.code === '199' && r.validFrom === PERIOD).length, 1, 'C5 calcula la cláusula 199');
  for (const a of ['12', '13', '14']) assert.ok(!definition.rules.some(r => r.agreementCode === a && r.code === '199' && r.validFrom === PERIOD), `C${a} conserva su 199`);
  assert.deepEqual(report.excludedFromBase, ['C5: 129 (dependen de la garantía o del total)']);
  // Volver a componer no duplica.
  const again = garantiaProgram(definition, {period: PERIOD});
  assert.equal(again.definition.rules.length, definition.rules.length);
  assert.equal(again.report.notes.length, 4);
});

test('garantía: cada entrada nueva es un parámetro del maestro con vigencia, y el maestro propuesto es válido', () => {
  const {items, report} = garantiaSalaryItems(docentes.catalog, AUG);
  assert.doesNotThrow(() => salaryItems(items));
  assert.deepEqual(report, {parametersAdded: 12, parametersClosed: 0, definitionsAdded: 12, unchanged: 0}, 'C5: 5 tramos + coeficiente; C12/13/14: mínimo único + coeficiente; 3 auxiliares por convenio');
  const {definition} = composed();
  for (const b of definition.bindings.filter(x => x.sourceKind === 'auxiliary_parameter' && x.sourceCode.startsWith('900195'))) {
    assert.equal(b.onMissing, 'error', 'sin mínimo aprobado para el mes no se supone ninguno');
    assert.ok(items.some(i => i.kind === 'auxiliary' && i.agreementCode === b.agreementCode && i.code === b.sourceCode && i.validFrom === PERIOD && i.validUntil === null), `C${b.agreementCode}: ${b.sourceCode} en el maestro`);
  }
  for (const a of ['5', '12', '13', '14']) for (const code of Object.values(GARANTIA_AUX)) assert.ok(items.some(i => i.agreementCode === a && i.code === code && i.kind === 'auxiliary'), `definición ${code} del C${a}`);
  // Mismo valor: nada que proponer. Valor nuevo desde enero: cierra diciembre y abre enero.
  assert.equal(garantiaSalaryItems(items, AUG).report.parametersAdded, 0);
  const jan = garantiaSalaryItems(items, {...AUG, period: '2027-01', minimums: {...AUG.minimums, 1: '1100000.00'}});
  assert.deepEqual([jan.report.parametersAdded, jan.report.parametersClosed], [4, 4], 'el tramo 1 cambia en los cuatro convenios');
  assert.doesNotThrow(() => salaryItems(jan.items));
  assert.equal(garantiaParameters(jan.items, '2026-12').minimums['1'].value, '1030965.43');
  assert.equal(garantiaParameters(jan.items, '2027-01').minimums['1'].value, '1100000.00');
  assert.throws(() => garantiaSalaryItems(items, {...AUG, minimums: {...AUG.minimums, 3: ''}}), /tramo 17 a 19/);
  assert.throws(() => garantiaSalaryItems(items, {...AUG, coefficient: '81'}), /coeficiente/);
});

test('garantía C5 (Jardines): mínimo del tramo × días trabajados / 30 − bruto sin ítem aula, 90, 199 ni retroactivos, × 0,81', () => {
  const {definition} = composed();
  const c = {1: '600000.00', 19: '100000.00', 47: '50000.00', 70: '75000.00', 90: '60000.00', 199: '50000.00', 203: '100000.00', 49: '0', 168: '0'};
  assert.equal(evaluateRule(definition, '5', GARANTIA_AUX.base, {auxiliary: true, inputs: teacherInputs('5'), concepts: c}), '750000.00', 'base = 1 + 19 + 47');
  assert.equal(evaluateRule(definition, '5', '195', {inputs: teacherInputs('5'), concepts: c}), '227582.00', '(1.030.965,43 − 750.000) × 0,81');
  assert.equal(evaluateRule(definition, '5', '199', {inputs: teacherInputs('5'), concepts: c}), '0.00');
  assert.equal(evaluateRule(definition, '5', '195', {inputs: teacherInputs('5', {absences: 8}), concepts: c}), '4893.47', '22 días: 1.030.965,43 × 22/30 − 750.000, × 0,81');
  assert.equal(evaluateRule(definition, '5', '195', {inputs: teacherInputs('5'), concepts: {...c, 1: '1000000.00'}}), '0.00', 'bruto sobre el mínimo: sin garantía');
  assert.equal(evaluateRule(definition, '5', '195', {inputs: teacherInputs('5', {novelty195: '12345.67'}), concepts: c}), '12345.67', 'la novedad del mes manda');
  // 20 años o más: la diferencia va entera al 199 (remunerativo) y el 195 queda en cero.
  assert.equal(evaluateRule(definition, '5', '195', {inputs: teacherInputs('5', {years: 22}), concepts: c}), '0.00');
  assert.equal(evaluateRule(definition, '5', '199', {inputs: teacherInputs('5', {years: 22}), concepts: c}), '296644.44', '1.046.644,44 − 750.000');
  assert.equal(evaluateRule(definition, '5', '199', {inputs: teacherInputs('5', {years: 22, novelty199: '1.00'}), concepts: c}), '1.00');
});

test('garantía C5: el tramo de antigüedad elige el mínimo (11→1, 12→2, 17→3, 20→4, 24 y 31→5)', () => {
  const {definition} = composed();
  const concepts = {1: '1000.00'};
  const at = years => [evaluateRule(definition, '5', '195', {inputs: teacherInputs('5', {years}), concepts}), evaluateRule(definition, '5', '199', {inputs: teacherInputs('5', {years}), concepts})];
  assert.deepEqual(at(0), ['834272.00', '0.00']);
  assert.deepEqual(at(11), ['834272.00', '0.00']);
  assert.deepEqual(at(12), ['840672.00', '0.00']);
  assert.deepEqual(at(16), ['840672.00', '0.00']);
  assert.deepEqual(at(17), ['846972.00', '0.00']);
  assert.deepEqual(at(20), ['0.00', '1045644.44']);
  assert.deepEqual(at(24), ['0.00', '1053298.77']);
  assert.deepEqual(at(31), ['0.00', '1053298.77']);
});

test('garantía horas cátedra: mínimo único × horas semanales / 18; la J42 suma el ítem aula como su planilla, la repartición 35 lo resta', () => {
  const {definition} = composed();
  const c = {1: '60000.00', 47: '6000.00', 70: '6600.00', 199: '-500.00', 209: '9000.00'};
  // Desde noviembre de 2026 ningún convenio suma el ítem aula (así pagó GRH): J42 y repartición 35 dan lo mismo.
  for (const a of ['12', '13']) {
    assert.equal(evaluateRule(definition, a, GARANTIA_AUX.base, {auxiliary: true, inputs: teacherInputs(a, {hours: 8}), concepts: c}), '66000.00', 'C' + a + ': 1 + 47');
    assert.equal(evaluateRule(definition, a, '195', {inputs: teacherInputs(a, {hours: 8, years: 25}), concepts: c}), '39326.89', 'C' + a + ': sin tramos; (1.030.965,43 × 8/72 − 66.000) × 0,81');
  }
  // Las planillas de agosto a octubre sumaban el ítem aula en la J42: se puede reproducir con la política de agosto.
  const august = composed({policy: GARANTIA_POLICY_AGOSTO_2026}).definition;
  assert.equal(evaluateRule(august, '12', GARANTIA_AUX.base, {auxiliary: true, inputs: teacherInputs('12', {hours: 8}), concepts: c}), '79200.00', '1 + 47 + 70 + 70');
  assert.equal(evaluateRule(august, '12', '195', {inputs: teacherInputs('12', {hours: 8, years: 25}), concepts: c}), '28634.89');
  assert.equal(evaluateRule(definition, '14', '195', {inputs: teacherInputs('14', {hours: 8}), concepts: c}), '39326.89', 'C14: (1.030.965,43 × 8/72 − 66.000) × 0,81');
  // Con la regla escrita (restar el ítem aula) la J42 da lo mismo que la repartición 35.
  const policy = Object.fromEntries(Object.entries(GARANTIA_POLICY).map(([k, v]) => [k, {...v, itemAula: 'resta'}]));
  const rule = garantiaProgram(baseDefinition(), {period: PERIOD, policy}).definition;
  assert.equal(evaluateRule(rule, '12', '195', {inputs: teacherInputs('12', {hours: 8}), concepts: c}), '39326.89');
});

test('garantía: sin mínimo aprobado para el mes la regla no supone cero', () => {
  const {definition} = composed();
  const inputs = teacherInputs('5'); delete inputs.garantia195Minimo1;
  assert.throws(() => evaluateRule(definition, '5', '195', {inputs, concepts: {1: '1000.00'}}), e => /entrada/i.test(e.message));
  assert.throws(() => garantiaProgram(baseDefinition(), {period: '2026-11'}), /empieza en 2026-11/);
  assert.throws(() => garantiaProgram(baseDefinition(), {period: '12-2026'}), /mes/);
});

test('arraigo: escala de la Ley 9598 (2 años 20 %, +5 % por año, 60 % desde los 10)', () => {
  assert.deepEqual([0, 1, 2, 3, 5, 9, 10, 14, 40].map(arraigoPercent), [0, 0, 20, 25, 35, 55, 60, 60, 60]);
  assert.throws(() => arraigoPercent(-1)); assert.throws(() => arraigoPercent(2.5));
  assert.equal(completedYears('2016-07-01', '2026-06-30'), 9); assert.equal(completedYears('2016-06-30', '2026-06-30'), 10); assert.equal(completedYears(null, '2026-06-30'), null);
  assert.equal(previousMonth('2027-01'), '2026-12'); assert.equal(previousMonth('2026-08'), '2026-07');
});

const subject = n => ({legajo: 'T' + n, contractId: '00000000-0000-4000-8000-' + String(n).padStart(12, '0'), identityToken: 'a'.repeat(64)});
const lines = (b1, b19, b47, b90) => [{code: '1', amount: b1}, {code: '19', amount: b19}, {code: '47', amount: b47}, {code: '90', amount: b90}];
test('arraigo: (1 + 19 + 47) × % − 90 al centavo; el % del mes anterior manda y se avisa si la escala dice otro', () => {
  const people = [
    {sourceLegajo: 'A', lines: lines('400000.00', '100000.00', '33333.33', '106666.67'), target: subject(1), targets: 1, years: 10, previousPercent: 60},
    {sourceLegajo: 'B', lines: lines('400000.00', '100000.00', '0', '100000.00'), target: subject(2), targets: 1, years: 3, previousPercent: 40},
    {sourceLegajo: 'C', lines: lines('400000.00', '100000.00', '0', '0'), target: subject(3), targets: 1, years: 2, previousPercent: null},
    {sourceLegajo: 'D', lines: lines('400000.00', '100000.00', '0', '300000.00'), target: subject(4), targets: 1, years: 10, previousPercent: 60},
    {sourceLegajo: 'E', lines: lines('400000.00', '0', '0', '0'), target: null, targets: 0, years: null, previousPercent: null},
    {sourceLegajo: 'F', lines: lines('400000.00', '0', '0', '0'), target: null, targets: 2, years: 12, previousPercent: null}];
  const {rows, review} = arraigoNoveltyRows(people, {period: '2026-12'});
  assert.deepEqual(rows.map(r => [r.legajo, r.conceptSourceId, r.amountCents]), [['T1', '97', '21333333'], ['T2', '97', '10000000'], ['T3', '97', '10000000']]);
  // A: 533.333,33 × 60 % = 319.999,998 → 320.000,00 − 106.666,67 = 213.333,33. B: 500.000 × 40 % − 100.000. C: 500.000 × 20 %.
  assert.match(rows[1].observation, /40 % \(mes anterior\)/);
  assert.deepEqual(review.map(x => x.legajo + ': ' + x.reason), ['B: se usa 40 % (mes anterior); con 3 años del padrón la escala da 25 %', 'E: sin mes anterior ni fecha de ingreso municipal en el segundo legajo: no se calcula', 'F: tiene más de un segundo legajo activo en la J42']);
  const chosen = arraigoNoveltyRows(people.map(p => p.sourceLegajo === 'B' ? {...p, percentOverride: 25} : p), {period: '2026-12'});
  assert.equal(chosen.rows[1].amountCents, '2500000', 'la oficina elige la escala: 500.000 × 25 % − 100.000');
  assert.throws(() => arraigoNoveltyRows([{...people[0], percentOverride: 33}], {period: '2026-12'}), /escala/);
});

test('arraigo: une el legajo de Jardines con el segundo legajo J42 de la misma persona y toma el % del mes anterior', () => {
  const roster = [
    {legajo: '10', contractId: 'c-10', cuil: 'P1', status: 'active', jurisdictionCode: '55', agreement: 'X', startDate: '2010-03-01'},
    {legajo: '20', contractId: subject(20).contractId, cuil: 'P1', status: 'active', jurisdictionCode: '42', agreement: 'X', startDate: '2018-03-01'},
    {legajo: '11', contractId: 'c-11', cuil: 'P2', status: 'active', jurisdictionCode: '55', agreement: 'X', startDate: '2020-03-01'},
    {legajo: '12', contractId: 'c-12', cuil: 'P3', status: 'active', jurisdictionCode: '42', agreement: 'X', startDate: '2020-03-01'}];
  const subjects = [{...subject(20), legajo: '20'}];
  const statements = [{legajo: '10', lines: lines('100000.00', '0', '0', '0')}, {legajo: '11', lines: lines('100000.00', '0', '0', '0')}, {legajo: '12', lines: lines('100000.00', '0', '0', '0')}];
  const previous = [{legajo: '10', lines: lines('100000.00', '0', '0', '20000.00')}, {legajo: '20', lines: [{code: '97', amount: '25000.00'}]}];
  const people = arraigoPeople(statements, roster, subjects, {referenceDate: '2026-06-30', previous, agreementOf: () => '5'});
  assert.deepEqual(people.map(p => [p.sourceLegajo, p.target?.legajo ?? null, p.targets, p.years, p.previousPercent]), [['10', '20', 1, 8, 45], ['11', null, 0, null, null]], 'el legajo 12 es J42: no es de Jardines');
  assert.equal(impliedArraigoPercent(lines('100000.00', '0', '0', '20000.00'), [{code: '97', amount: '25000.00'}]), 45);
  assert.equal(impliedArraigoPercent(lines('100000.00', '0', '0', '0'), []), null);
});

test('garantía: sin bruto sujeto a garantía no se paga (segundo legajo que sólo cobra arraigo); las reglas viejas se corrigen', () => {
  const {definition} = composed();
  for (const years of [0, 22]) for (const code of ['195', '199']) assert.equal(evaluateRule(definition, '5', code, {inputs: teacherInputs('5', {years})}), '0.00');
  assert.equal(evaluateRule(definition, '5', '195', {inputs: teacherInputs('5', {novelty195: '500.00'})}), '500.00', 'la novedad del mes sigue mandando');
  assert.deepEqual(garantiaGuard(definition).changed, [], 'un programa nuevo ya trae la condición');
  // Programa aprobado antes de las correcciones: 195/199 sin la condición ni la novedad fija, y la J42 sumando el ítem aula.
  const old = composed({policy: GARANTIA_POLICY_AGOSTO_2026}).definition;
  for (const r of old.rules) if (['195', '199'].includes(r.code) && r.validUntil == null && r.expression.else?.else?.then) r.expression.else = r.expression.else.else.then;
  old.bindings = old.bindings.filter(b => !/^garantia19[59]Fija/.test(b.key));
  assert.equal(evaluateRule(old, '5', '195', {inputs: teacherInputs('5')}), '835082.00', 'antes pagaba el mínimo entero');
  const fixed = garantiaUpgrade(old);
  assert.equal(fixed.changed.length, 12, fixed.changed.join(' | '));
  const sort = d => ({...d, bindings: [...d.bindings].sort((x, y) => (x.agreementCode + x.key < y.agreementCode + y.key ? -1 : 1))});
  assert.deepEqual(sort(fixed.definition), sort(definition), 'queda igual que un programa compuesto hoy');
  assert.deepEqual(garantiaUpgrade(fixed.definition).changed, [], 'no se repite');
  // La base devuelve el JSON con las claves en otro orden: lo ya aplicado se reconoce igual.
  const reorder = v => Array.isArray(v) ? v.map(reorder) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((x, y) => x.length - y.length || (x < y ? -1 : 1)).map(k => [k, reorder(v[k])])) : v;
  assert.deepEqual(garantiaUpgrade(reorder(definition)).changed, []);
  // Novedad fija de la persona: cero = no le corresponde; importe = valor fijo; la novedad del mes manda sobre las dos.
  const c = {1: '1000.00'};
  assert.equal(evaluateRule(definition, '12', '195', {inputs: teacherInputs('12', {hours: 8, fixed: {195: '0.00'}}), concepts: c}), '0.00');
  assert.equal(evaluateRule(definition, '12', '195', {inputs: teacherInputs('12', {hours: 8, fixed: {195: '1234.50'}}), concepts: c}), '1234.50');
  assert.equal(evaluateRule(definition, '12', '195', {inputs: teacherInputs('12', {hours: 8, fixed: {195: '0.00'}, novelty195: '77.00'}), concepts: c}), '77.00');
  assert.equal(evaluateRule(definition, '5', '199', {inputs: teacherInputs('5', {years: 22, fixed: {199: '0.00'}}), concepts: c}), '0.00');
  // Ítem aula y presentismo de Jardines: con novedad fija cero no se pagan (quien no está frente a sala); sin ella, el cálculo.
  assert.equal(evaluateRule(definition, '5', '144', {inputs: teacherInputs('5', {fixed: {144: '5000.00'}}), concepts: c}), '5000.00');
  assert.equal(evaluateRule(definition, '5', '144', {inputs: teacherInputs('5', {fixed: {144: '0.00'}}), concepts: c}), '0.00');
  assert.equal(evaluateRule(definition, '5', '70', {inputs: teacherInputs('5', {fixed: {70: '0.00'}}), concepts: c}), '0.00');
  // Mínimos de noviembre de 2026: netos de la DGE ÷ 0,81.
  for (const t of ['1', '2', '3', '4', '5']) assert.equal((Number(GARANTIA_NOVIEMBRE_2026.net[t]) / 0.81).toFixed(2), GARANTIA_NOVIEMBRE_2026.minimums[t]);
});

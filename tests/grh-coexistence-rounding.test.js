// Modo de convivencia con GRH (redondeo «grh_single_precision»). Casos sintéticos: los importes son números inventados o
// los dos ejemplos de antigüedad del pedido (547.877,93 → 547.877,94 y 287.635,91 → 287.635,90), que no identifican a nadie.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {quantize, decimal, roundingPolicy} from '../assets/own-payroll-exact.js';
import {calculateOwnPayroll, validateOwnPayrollRulePeriods} from '../assets/own-payroll-engine.js';
import {requireExactProgramChanges} from '../assets/own-payroll-program-precision.js';
import {grhCoexistenceProgram, grhCoexistenceState, GRH_COEXISTENCE_AGREEMENTS} from '../assets/grh-coexistence-compose.js';
import {rule, lit, fact, ref, binary, policy, payrollInput, employee} from './fixtures/own-payroll-synthetic.js';
import docentes from '../assets/docentes-2026-11-data.js';

const GRH = policy('grh_single_precision', 2);
const q = (v, p) => quantize(decimal(v), p).amount;

test('grh_single_precision: centavos y después precisión simple, como GRH (.93 → .94 y .91 → .90)', () => {
  assert.equal(q('547877.92848', GRH), '547877.94'); assert.equal(q('547877.92848', policy()), '547877.93');
  assert.equal(q('287635.91245', GRH), '287635.90'); assert.equal(q('287635.91245', policy()), '287635.91');
  assert.equal(q('-547877.92848', GRH), '-547877.94');
  for (const v of ['100.005', '131071.99', '0.00', '15000.00']) assert.equal(q(v, GRH), q(v, policy()), 'por debajo de 131.072 pesos no cambia nada: ' + v);
  assert.equal(q(q('547877.92848', GRH), GRH), '547877.94', 'guardar dos veces no cambia');
  assert.throws(() => roundingPolicy({mode: 'grh_single_precision', precision: 4}), e => e.code === 'ROUNDING_REQUIRED', 'sólo a centavos');
});

// Antigüedad sintética: base × 2 % × años; 600 = 993 × 11 %; 993 = 48 + 10.
const program = rounding => payrollInput({rules: [
  rule('10', fact('base')),
  rule('48', binary('multiply', binary('multiply', fact('baseAntiguedad'), lit('0.02')), fact('years', 'coefficient')), {rounding}),
  rule('993', binary('add', ref('10', 'exact'), ref('48', 'exact')), {nature: 'auxiliary', rounding: policy()}),
  rule('600', binary('divide', binary('multiply', ref('993', 'exact'), lit('11')), lit('100')), {nature: 'deduction', rounding})]});
const person = (n, years) => employee(n, {inputs: [{key: 'base', unit: 'money', value: '1000000.00', sourceReference: 'Sintético'}, {key: 'baseAntiguedad', unit: 'money', value: '684847.4106', sourceReference: 'Sintético'}, {key: 'years', unit: 'coefficient', value: String(years), sourceReference: 'Sintético'}]});
const amounts = (result, n) => Object.fromEntries(result.rows.filter(r => r.contractId.endsWith(String(n).padStart(12, '0'))).map(r => [r.conceptCode, r.amount]));

test('motor: con el modo, el concepto vale lo guardado y los que dependen de él lo usan; apagado, nada cambia', () => {
  const people = [person(1, 40), person(2, 21)];
  const a = calculateOwnPayroll({...program(GRH), employees: people}), b = calculateOwnPayroll({...program(policy()), employees: people});
  assert.deepEqual([amounts(a, 1)['48'], amounts(a, 2)['48']], ['547877.94', '287635.90']);
  assert.deepEqual([amounts(b, 1)['48'], amounts(b, 2)['48']], ['547877.93', '287635.91']);
  // 993 suma el importe guardado (exacto, sin otro redondeo) y el 600 se calcula sobre ese 993.
  assert.equal(amounts(a, 1)['993'], '1547877.94'); assert.equal(amounts(a, 1)['600'], '170266.56', '1.547.877,94 × 11 % = 170.266,57, guardado 170.266,56');
  assert.equal(amounts(b, 1)['993'], '1547877.93'); assert.equal(amounts(b, 1)['600'], '170266.57');
  const row = a.rows.find(r => r.conceptCode === '48' && r.contractId.endsWith('000000000001'));
  assert.deepEqual(row.rounding, GRH); assert.deepEqual(row.exactValue, {numerator: '27393897', denominator: '50'}, 'la evidencia es el importe guardado');
  // Regresión: con el redondeo de siempre el resultado es idéntico al de la definición sin el modo.
  assert.deepEqual(b, calculateOwnPayroll({...program(policy()), employees: people}));
  assert.deepEqual(a.rows.map(r => r.conceptCode), b.rows.map(r => r.conceptCode));
});

test('política del programa: el modo vale para el resultado de una regla, no para un redondeo dentro de la fórmula', () => {
  const base = {namespaceVersion: null, rules: [], bindings: []};
  const ok = {...base, rules: [rule('48', fact('base'), {rounding: GRH})]};
  assert.doesNotThrow(() => requireExactProgramChanges(base, ok));
  const inside = {...base, rules: [rule('48', {op: 'round', value: fact('base'), rounding: GRH}, {rounding: policy()})]};
  assert.throws(() => requireExactProgramChanges(base, inside), e => e.code === 'PROGRAM_PRECISION_REQUIRED');
});

const def0 = () => ({namespaceVersion: 'own-payroll-namespaces.v2', rules: structuredClone(docentes.collections.rules), bindings: structuredClone(docentes.collections.bindings), periodParticipation: {treatments: structuredClone(docentes.treatments)}});
test('encender desde 2026-11 en los convenios liquidados y apagar al dejar GRH: sólo cambia el redondeo de los conceptos', () => {
  assert.deepEqual([...GRH_COEXISTENCE_AGREEMENTS], ['1', '2', '4', '5', '6', '7', '11', '12', '13', '14']);
  const {definition: on, report} = grhCoexistenceProgram(def0(), {from: '2026-11'});
  assert.ok(report.changed > 100 && report.split === 0, 'las reglas docentes empiezan en 2026-11: cambian en el lugar');
  assert.deepEqual(Object.keys(report.byAgreement).sort(), ['12', '13', '14', '5']);
  assert.doesNotThrow(() => validateOwnPayrollRulePeriods(on.rules, {namespaced: true, typedConditions: true}));
  for (const r of on.rules) {
    const before = docentes.collections.rules.find(x => x.agreementCode === r.agreementCode && x.code === r.code && x.nature === r.nature && x.validFrom === r.validFrom && x.liquidationTypes.join() === r.liquidationTypes.join());
    assert.deepEqual(r.expression, before.expression, 'la fórmula no cambia');
    if (r.nature === 'auxiliary') assert.deepEqual(r.rounding, before.rounding, 'los auxiliares (totales) siguen exactos');
  }
  const s = grhCoexistenceState(on, '2026-12'); assert.ok(Object.values(s).every(o => o.grh > 0));
  assert.equal(grhCoexistenceProgram(on, {from: '2026-11'}).report.changed, 0, 'encender dos veces no cambia nada');
  // Apagar desde marzo de 2027: las reglas de 2026-11 se cierran en febrero y siguen desde marzo con half_up.
  const {definition: off, report: r2} = grhCoexistenceProgram(on, {from: '2027-03', on: false});
  assert.equal(r2.split, report.changed);
  assert.doesNotThrow(() => validateOwnPayrollRulePeriods(off.rules, {namespaced: true, typedConditions: true}));
  const s2 = grhCoexistenceState(off, '2027-03'), s1 = grhCoexistenceState(off, '2027-02');
  assert.ok(Object.values(s2).every(o => o.grh === 0)); assert.ok(Object.values(s1).every(o => o.grh > 0));
  assert.ok(off.rules.filter(r => r.validFrom === '2027-03').every(r => off.periodParticipation.treatments.some(t => t.ruleKey.endsWith(':2027-03:' + r.liquidationTypes.join(',')) && t.ruleKey.startsWith(r.agreementCode + ':'))));
});

test('la pantalla está en Novedades, en el armado publicado y en el buscador; la documentación dice que se apaga al dejar GRH', async () => {
  const build = fs.readFileSync('scripts/build-friendly.mjs', 'utf8'), wb = fs.readFileSync('assets/payroll-novelty-workbench.js', 'utf8');
  for (const f of ['grh-coexistence-compose.js', 'grh-coexistence-panel.js', 'grh-single-precision.js']) assert.ok(build.includes("'assets/" + f + "'"), f);
  assert.match(wb, /mountGrhCoexistence\(grh\)/);
  const {menuShortcuts} = await import('../assets/work-area-model.js');
  assert.equal(menuShortcuts('convivencia grh')[0].href, '/novedades-nomina.html#convivencia-grh');
  assert.match(fs.readFileSync('docs/GRH_CONVIVENCIA_REDONDEO.md', 'utf8'), /modo de convivencia con GRH; se apaga al dejar GRH/i);
  assert.match(fs.readFileSync('assets/own-program-proposal-parts.js', 'utf8'), /por partes/);
  assert.match(fs.readFileSync('assets/grh-coexistence-panel.js', 'utf8'), /postOwnProgramCommand/);
});

test('convivencia con GRH: no toca las reglas de importe declarado que pasan tal cual (sus políticas exigen half_up)', async () => {
  const {grhCoexistenceProgram} = await import('../assets/grh-coexistence-compose.js');
  const rule = (code, expression) => ({agreementCode: '1', code, nature: 'remuneration', unit: 'money', validFrom: '2026-11', validUntil: null, liquidationTypes: ['monthly'], rounding: {precision: 2, mode: 'half_up'}, ruleReference: 'x', expression});
  const def = {namespaceVersion: null, rules: [rule('662', {op: 'input', key: 'ownDeclaredAmount662', unit: 'money'}), rule('1', {op: 'multiply', left: {op: 'input', key: 'a', unit: 'money'}, right: {op: 'literal', unit: 'coefficient', value: '1'}})]};
  const {definition} = grhCoexistenceProgram(def, {from: '2026-11', on: true, agreements: ['1']});
  const by = c => definition.rules.find(r => r.code === c).rounding.mode;
  assert.equal(by('662'), 'half_up'); assert.equal(by('1'), 'grh_single_precision');
});

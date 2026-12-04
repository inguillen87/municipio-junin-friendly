// Aceptación municipal: reglas de la oficina de Liquidación de Haberes (Junín) sobre el programa y el motor reales.
// Cada prueba lleva el ID del catálogo docs/REQUISITOS_OFICINA_LIQUIDACIONES.md. Todos los importes son sintéticos:
// ninguno corresponde a una persona. Las tasas y escalones son los normativos que dicta la oficina.
import test from 'node:test';
import assert from 'node:assert/strict';
import docentes from '../assets/docentes-2026-11-data.js';
import { REQUESTED_AGREEMENTS } from '../scripts/inventory-payroll-formulas.mjs';
import { evaluatePayrollExpression } from '../assets/own-payroll-expression.js';
import { decimal, exactCompare, quantize } from '../assets/own-payroll-exact.js';
import { rule, lit, binary, payrollInput, employee } from './fixtures/own-payroll-synthetic.js';
import { ownProgramStructure } from '../assets/own-payroll-program-model.js';
import { captureOfficialTotalsPolicy } from '../assets/own-payroll-official-program.js';
import { normalizeOwnPayrollOfficialInput, calculateOwnPayrollWithOfficialTotals } from '../assets/own-payroll-official-totals.js';
import { quantityInputPhases } from '../assets/own-payroll-quantity-program.js';
import { BATCH_CALC_TYPES } from '../assets/payroll-batch-calc-model.js';

const RULES = docentes.collections.rules, BINDINGS = docentes.collections.bindings;
const TEACHER_AGREEMENTS = ['5', '12', '13', '14'];

// Regla vigente de un convenio para un período: la de inicio más reciente que cubre el mes.
function activeRule(agreementCode, code, period, auxiliary) {
  const found = RULES.filter(r => r.agreementCode === agreementCode && r.code === code && (r.nature === 'auxiliary') === auxiliary
    && r.validFrom <= period && (r.validUntil === null || r.validUntil >= period)).sort((a, b) => b.validFrom.localeCompare(a.validFrom));
  assert.ok(found.length, `falta la regla ${auxiliary ? 'auxiliar' : 'concepto'} ${code} del convenio ${agreementCode} en ${period}`);
  return found[0];
}

// Evalúa una regla real con entradas y referencias sintéticas; los auxiliares no provistos se calculan con su propia regla.
function evaluate(agreementCode, code, period, { inputs = {}, concepts = {}, auxiliaries = {}, auxiliary = false } = {}) {
  const map = new Map(Object.entries(inputs).map(([key, [unit, value]]) => [key, { unit, value }]));
  const cache = new Map();
  const ref = (n) => {
    const given = n.op === 'auxiliary' ? auxiliaries[n.code] : concepts[n.code];
    if (given !== undefined) { const v = decimal(given); return { exact: v, value: v }; }
    assert.equal(n.op, 'auxiliary', `la prueba no provee el concepto ${n.code}`);
    const key = 'a' + n.code;
    if (!cache.has(key)) { const v = run(activeRule(agreementCode, n.code, period, true)); cache.set(key, { exact: v, value: quantize(v, { mode: 'half_up', precision: 2 }).value }); }
    return cache.get(key);
  };
  const run = r => evaluatePayrollExpression(r.expression, { consume() {}, inputs: map, reference: ref, quantity() { throw new Error('sin cantidades'); }, referenceName: n => n.code, trace: [] });
  return run(activeRule(agreementCode, code, period, auxiliary));
}
const same = (value, expected, message) => assert.equal(exactCompare(value, decimal(expected)), 0, message);

test('REQ-001 convenios que se liquidan: 1, 2, 4, 5, 6, 7, 11, 12, 13 y 14; nunca 3, 8, 9 ni 10', () => {
  assert.deepEqual([...REQUESTED_AGREEMENTS], ['1', '2', '4', '5', '6', '7', '11', '12', '13', '14']);
  for (const excluded of ['3', '8', '9', '10']) assert.ok(!REQUESTED_AGREEMENTS.includes(excluded), `el convenio ${excluded} no se liquida`);
  // El paquete docente cubre exactamente los convenios docentes de la lista.
  assert.deepEqual([...new Set(RULES.map(r => r.agreementCode))].sort((a, b) => a - b), TEACHER_AGREEMENTS);
  assert.ok(TEACHER_AGREEMENTS.every(a => REQUESTED_AGREEMENTS.includes(a)));
});

test('REQ-007 OSEP 601: 5 % de (993 + 994) cuando no hay porcentaje informado, en los cuatro convenios docentes', () => {
  for (const period of ['2026-11', '2026-12']) for (const a of TEACHER_AGREEMENTS) {
    const v = evaluate(a, '601', period, { inputs: { c1r7N601: ['percent', '0'] }, auxiliaries: { 800000993: '400000.10', 800000994: '1000.00' } });
    same(v, '20050.005', `601 del convenio ${a} en ${period}`); // (400000,10 + 1000) × 5 % = 20050,005 exacto, sin redondear antes del renglón
    const informed = evaluate(a, '601', period, { inputs: { c1r7N601: ['percent', '6'] }, auxiliaries: { 800000993: '100000.00', 800000994: '0' } });
    same(informed, '6000', `601 con porcentaje informado del convenio ${a}`);
  }
});

test('REQ-008 OSEP 604 (0,25 %) y 685 (0,75 %) son fórmula automática sobre 993 + 994, igual para todos los convenios', () => {
  for (const a of TEACHER_AGREEMENTS) {
    const refs = { auxiliaries: { 800000993: '200000.00', 800000994: '40000.00' } };
    same(evaluate(a, '604', '2026-11', refs), '600', `604 del convenio ${a}`);
    same(evaluate(a, '685', '2026-11', refs), '1800', `685 del convenio ${a}`);
    for (const code of ['604', '685']) assert.ok(!BINDINGS.some(b => b.agreementCode === a && b.sourceCode === code && /^monthly_/.test(b.sourceKind)), `${code} no se importa como novedad`);
  }
});

test('REQ-005 contribución patronal 703: la tasa es un parámetro por período (no un número fijo) y se aplica exacta sobre el 993', () => {
  for (const a of TEACHER_AGREEMENTS) {
    const r = activeRule(a, '703', '2026-11', false);
    assert.equal(r.nature, 'employer_contribution');
    assert.doesNotMatch(JSON.stringify(r.expression), /10\.17|10\.753|11\.336/, 'la tasa no puede quedar escrita en la fórmula');
    const key = JSON.stringify(r.expression).match(/"op":"input","key":"([A-Za-z0-9_]+)","unit":"percent"/)?.[1];
    const binding = BINDINGS.find(b => b.agreementCode === a && b.key === key);
    assert.ok(binding, `el 703 del convenio ${a} lee su tasa de un parámetro`);
    assert.equal(binding.sourceKind, 'auxiliary_parameter');
    assert.equal(binding.onMissing, 'error', 'sin tasa aprobada para el mes no se supone ninguna');
    // Tramos que comunicó Previsión: 10,17 % hasta abril de 2026 y 10,753 % de mayo de 2026 a abril de 2027.
    for (const [rate, expected] of [['10.17', '101700'], ['10.753', '107530']]) {
      same(evaluate(a, '703', '2026-11', { inputs: { [binding.key]: ['percent', rate] }, auxiliaries: { 800000993: '1000000.00' } }), expected, `703 con ${rate} %`);
    }
  }
});

test('REQ-009 presentismo: 0 faltas cobra 100 %, 1 falta pierde 33 %, 2 faltas pierden 50 %, 3 o más pierden todo', () => {
  for (const a of TEACHER_AGREEMENTS) {
    for (const [absences, paid] of [['0', '100'], ['1', '67'], ['2', '50'], ['3', '0'], ['7', '0']]) {
      same(evaluate(a, '18', '2026-11', { auxiliary: true, auxiliaries: { 379: absences } }), paid, `convenio ${a}, ${absences} faltas`);
    }
  }
});

test('REQ-010 sin redondeo del neto: el ajuste 888 es cero exacto en todos los convenios y meses del programa', () => {
  const adjustments = RULES.filter(r => r.code === '800000888');
  assert.deepEqual([...new Set(adjustments.map(r => r.agreementCode))].sort((a, b) => a - b), TEACHER_AGREEMENTS);
  for (const r of adjustments) {
    assert.equal(r.expression.op, 'literal', `888 del convenio ${r.agreementCode} no se calcula`);
    same(decimal(r.expression.value), '0', `888 del convenio ${r.agreementCode} desde ${r.validFrom}`);
  }
});

// Segunda liquidación (tipo V de GRH, «vacation» en MuniControl) con totales oficiales; reglas inventadas para la prueba.
const totalCodes = Object.fromEntries(['990', '993', '994', '995', '996', '888', '998', '999'].map(c => [c, '800000' + c]));
function secondLiquidation(bonusAmount) {
  const lt = 'vacation', money = v => lit(v, 'money'), ref = (code, op = 'auxiliary') => ({ op, code, stage: 'exact' });
  const aux = (code, e) => rule(code, e, { nature: 'auxiliary', rounding: { precision: 2, mode: 'half_up' }, liquidationTypes: [lt] });
  const rules = [
    rule('550', { op: 'input', key: 'bonoSintetico', unit: 'money' }, { nature: 'non_remuneration', liquidationTypes: [lt] }),
    rule('601', binary('multiply', ref('550', 'concept'), lit('0.05')), { nature: 'deduction', liquidationTypes: [lt] }),
    aux(totalCodes['990'], money('0')), aux(totalCodes['993'], money('0')), aux(totalCodes['995'], money('0')), aux(totalCodes['888'], money('0')),
    aux(totalCodes['994'], ref('550', 'concept')), aux(totalCodes['996'], ref('601', 'concept')),
    aux(totalCodes['998'], binary('subtract', ref(totalCodes['994']), ref(totalCodes['996']))), aux(totalCodes['999'], ref(totalCodes['998'])),
  ];
  const official = { version: 'own-payroll-official-totals.v2', policyId: 'aceptacion-v', supersedes: null, validFrom: '2026-10', validUntil: null, agreementCode: '1', liquidationType: lt, totalCodes,
    contributions: { 990: [], 993: [], 994: ['550'], 995: [], 996: ['601'] }, rounding: { precision: 2, mode: 'half_up' }, nonPositiveNet: 'reject', sourceReference: 'Política sintética de aceptación', sourceSha256: 'c'.repeat(64) };
  const phase = { code: '550', agreementCode: '1', unit: 'units', validFrom: '2026-10', validUntil: null, liquidationTypes: [lt], sourceReference: 'Fase sintética de aceptación', sourceSha256: 'd'.repeat(64),
    stage: 'exact', rounding: null, amountUse: { kind: 'independent' }, periodTreatment: { kind: 'none', reference: 'Cantidad sintética independiente' }, expression: lit('1', 'units') };
  const programme = ownProgramStructure({ namespaceVersion: 'own-payroll-namespaces.v2', quantityPhasesVersion: 'own-payroll-quantity-phases.v1', quantityPhases: [phase],
    officialTotalsVersion: 'own-payroll-official-totals.v2', officialTotalsPolicies: [official], totalsPrecision: 2, rules, bindings: [] });
  const people = [employee(1, { inputs: [{ key: 'bonoSintetico', unit: 'money', value: bonusAmount, sourceReference: 'Importe sintético de aceptación' }] })];
  const evidence = captureOfficialTotalsPolicy(programme, '2026-10', lt, people);
  return calculateOwnPayrollWithOfficialTotals(normalizeOwnPayrollOfficialInput({ ...payrollInput({ period: '2026-10', liquidationType: lt, employees: people, rules: programme.rules }),
    namespaceVersion: programme.namespaceVersion, version: 'own-payroll-input.v4', quantityPhasesVersion: programme.quantityPhasesVersion, quantityPhases: quantityInputPhases(programme), ...evidence }));
}

test('REQ-003 legajo de la segunda liquidación sin bono (sólo totalizadores 991–999 en cero) no produce recibo con pago', () => {
  const paid = secondLiquidation('240000.00').employeeTotals[0];
  assert.deepEqual([paid.non_remuneration, paid.deduction, paid.net], ['240000.00', '12000.00', '228000.00']);
  assert.throws(() => secondLiquidation('0.00'), e => e.code === 'OFFICIAL_NONPOSITIVE_NET_REVIEW_REQUIRED');
});

test('REQ-010 el neto conserva sus centavos: no se lleva al peso ni aparece un ajuste de redondeo', () => {
  const t = secondLiquidation('1000.37').employeeTotals[0]; // 601 = 50,0185 → 50,02 en el renglón; neto exacto 950,3515
  assert.equal(t.deduction, '50.02');
  assert.equal(t.net, '950.35');
  assert.notEqual(t.net, '950.00');
});

test('REQ-026 la segunda liquidación (bono no remunerativo, tipo V de GRH) tiene nombre propio y no se confunde con vacaciones', () => {
  const v = BATCH_CALC_TYPES.find(t => t.value === 'vacation');
  assert.ok(v, 'existe el tipo de la segunda liquidación');
  assert.match(v.label, /Segunda liquidación/);
  assert.match(v.label, /bono/);
  assert.doesNotMatch(v.label, /vacaciones/i);
});

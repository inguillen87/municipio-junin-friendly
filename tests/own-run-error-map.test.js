// runError: los códigos de la base y de los adaptadores que caían al genérico OWN_RUN_UNAVAILABLE ahora dicen qué pasó.
import test from 'node:test';
import assert from 'node:assert/strict';
import {runError} from '../lib/internal-own-payroll-run.js';
import {OWN_RUN_SOURCE_ERRORS} from '../lib/own-run-error-map.js';
import {SalaryInputError} from '../assets/native-salary-catalog-model.js';
import {OwnPayrollError} from '../assets/own-payroll-exact.js';

const pg = code => Object.assign(new Error(code), {code: 'P0001'});
const quiet = f => { const original = console.error, calls = []; console.error = (...a) => calls.push(a); try { return [f(), calls]; } finally { console.error = original; } };

test('el rechazo de la captura docente (lista de políticas vacía) es 422 y dice dónde se completa', () => {
  for (const code of ['POLICY_SUCCESSION_INVALID', 'OWN_RUN_ROW_EMISSION_CAPTURE_SCOPE_INVALID']) {
    const [e, logged] = quiet(() => runError(pg(code)));
    assert.equal(e.code, 'OWN_RUN_POLICY_REQUIRED'); assert.equal(e.status, 422);
    assert.match(e.message, /Habilitar docentes y aguinaldo/); assert.match(e.message, /Reglas de cálculo/);
    assert.equal(logged.length, 0, 'un código mapeado no se registra como desconocido');
  }
  const js = runError(new OwnPayrollError('ROW_EMISSION_POLICY_REQUIRED', 'Falta una política de emisión declarada para el período; no se prolonga la anterior.'));
  assert.equal(js.code, 'OWN_RUN_ROW_EMISSION_POLICY_REQUIRED'); assert.equal(js.status, 422); assert.match(js.message, /Habilitar docentes y aguinaldo/);
});

test('códigos de la base por familia: estado y código', () => {
  const cases = {
    AGREEMENT_WORKING_TIME_SOURCE_REQUIRED: ['AGREEMENT_SOURCE_REQUIRED', 422], POLICY_VALIDITY_OVERLAP: ['POLICY_INVALID', 422], POLICY_PREDECESSOR_MISSING: ['POLICY_INVALID', 422],
    OWN_PROGRAM_ROW_EMISSION_RULE_REQUIRED: ['ROW_EMISSION_POLICY_INVALID', 422], OWN_PROGRAM_OFFICIAL_SCOPE_INVALID: ['OFFICIAL_POLICY_INVALID', 422],
    OWN_TARIFF_PRE_EMISSION_V4_REQUIRED: ['FAMILY_TARIFF_INVALID', 422], OWN_PROGRAM_SOURCE_COVERAGE_RULE_REQUIRED: ['SOURCE_COVERAGE_POLICY_INVALID', 422],
    OWN_PROGRAM_BINDING_MISSING: ['PROGRAM_INVALID', 422], CAPPED_POLICY_REQUIRED: ['CAPPED_INVALID', 422], DECLARED_ADJUSTMENT_REVIEW_REQUIRED: ['DECLARED_ADJUSTMENT_INVALID', 422],
    NATIVE_SALARY_OVERLAP: ['SALARY_CATALOG_INVALID', 422], MONTHLY_DAY_DECLARATION_APPROVAL_REQUIRED: ['MONTHLY_DAYS_REQUIRED', 422],
    PARTICIPATION_SOURCE_REQUIRED: ['PARTICIPATION_REQUIRED', 422], PERIOD_CLASSIFICATION_INCOMPLETE: ['CLASSIFICATION_REQUIRED', 422],
    SENIORITY_IDENTITY_CHANGED: ['SOURCE_IDENTITY_CHANGED', 409], WORKING_TIME_IDENTITY_CHANGED: ['SOURCE_IDENTITY_CHANGED', 409], SALARY_CONDITIONS_IDENTITY_CHANGED: ['SOURCE_IDENTITY_CHANGED', 409],
    OWN_NOVELTY_IDENTITY_CHANGED: ['SOURCE_IDENTITY_CHANGED', 409], NATIVE_EMPLOYMENT_LIFECYCLE_NOT_FOUND: ['SOURCE_IDENTITY_CHANGED', 409], OWN_RUN_FAMILY_ATTESTER_CHANGED: ['SOURCE_IDENTITY_CHANGED', 409],
    SALARY_CONDITIONS_LIMIT: ['LIMIT', 422], OWN_NOVELTY_LIMIT: ['LIMIT', 422], AGREEMENT_WORKING_TIME_LIMIT: ['LIMIT', 422],
    OWN_RUN_MONTHLY_FORCED_REVIEW_REQUIRED: ['FORCED_SOURCE_INVALID', 422], OWN_RUN_FORCED_SOURCE_CHANGED: ['SOURCE_IDENTITY_CHANGED', 409], OWN_RUN_SOURCE_UNUSED: ['SOURCE_UNUSED', 422],
    PAYROLL_NOVELTY_NOT_EXPORTABLE: ['NOVELTY_SOURCE_INVALID', 422], PAYROLL_NOVELTY_AUTHORITY_REQUIRED: ['FORBIDDEN', 403],
    FAMILY_PAYROLL_FACTS_CAPTURE_INVALID: ['CONTRACT_INVALID', 503], AGREEMENT_WORKING_TIME_CAPTURE_INVALID: ['CONTRACT_INVALID', 503], PAYROLL_FIXED_INVALID_PAYLOAD: ['CONTRACT_INVALID', 503],
  };
  for (const [code, [expected, status]] of Object.entries(cases)) {
    const [e, logged] = quiet(() => runError(pg(code)));
    assert.equal(e.code, 'OWN_RUN_' + expected, code); assert.equal(e.status, status, code); assert.equal(logged.length, 0, code);
    assert.ok(e.message.length > 20 && !/[A-Z]{3,}_[A-Z]/.test(e.message), 'mensaje en castellano, sin códigos: ' + code);
  }
});

test('adaptadores de JS con e.code (SalaryInputError y novedades) también se traducen', () => {
  assert.equal(runError(new SalaryInputError('PARTICIPATION_SOURCE_REQUIRED', 'texto')).code, 'OWN_RUN_PARTICIPATION_REQUIRED');
  assert.equal(runError(new SalaryInputError('AGREEMENT_WORKING_TIME_IDENTITY_CHANGED', 'texto')).status, 409);
  assert.equal(runError(new SalaryInputError('SALARY_CONDITIONS_CAPTURE_INVALID', 'texto')).status, 503);
  assert.equal(runError(Object.assign(new Error('Revisá el lote.'), {code: 'OWN_NOVELTY_INPUT_INVALID', status: 422})).code, 'OWN_RUN_CONTRACT_INVALID');
});

test('lo que ya estaba mapeado no cambia', () => {
  const same = {OWN_RUN_OFFICIAL_POLICY_REQUIRED: ['OWN_RUN_OFFICIAL_POLICY_REQUIRED', 422], OWN_RUN_PROGRAM_REQUIRED: ['OWN_RUN_PROGRAM_REQUIRED', 422], OWN_RUN_SALARY_NATIVE_APPROVAL_REQUIRED: ['OWN_RUN_SALARY_NATIVE_APPROVAL_REQUIRED', 422],
    OWN_RUN_OFFICIAL_MULTIPLE_AGREEMENTS_UNSUPPORTED: ['OWN_RUN_SINGLE_AGREEMENT_REQUIRED', 422], OWN_RUN_ROW_EMISSION_CAPTURE_INVALID: ['OWN_RUN_CONTRACT_INVALID', 503],
    PARTICIPATION_SOURCE_CHANGED: ['OWN_RUN_SOURCE_IDENTITY_CHANGED', 409], OWN_RUN_BUSY: ['OWN_RUN_BUSY', 409], NATIVE_SALARY_LIMIT: ['OWN_RUN_LIMIT', 422]};
  for (const [code, [expected, status]] of Object.entries(same)) { const e = runError(pg(code)); assert.equal(e.code, expected, code); assert.equal(e.status, status, code); }
  const own = runError(new OwnPayrollError('SOURCE_VALUE_MISSING', 'Falta un dato.')); assert.equal(own.code, 'OWN_RUN_SOURCE_VALUE_MISSING'); assert.equal(own.status, 422);
});

test('un código desconocido sigue en UNAVAILABLE y se registra sólo con códigos', () => {
  const [e, logged] = quiet(() => runError(pg('ALGO_NUEVO_DESCONOCIDO con texto libre')));
  assert.equal(e.code, 'OWN_RUN_UNAVAILABLE'); assert.equal(e.status, 503);
  assert.equal(logged.length, 1); assert.equal(logged[0][0], 'OWN_RUN_UNMAPPED');
  const detail = JSON.parse(logged[0][1]);
  assert.deepEqual(detail.tokens, ['ALGO_NUEVO_DESCONOCIDO']); assert.equal(detail.sqlstate, 'P0001');
  const [t, typeLogged] = quiet(() => runError(new TypeError("Cannot read properties of undefined (reading 'records')")));
  assert.equal(t.code, 'OWN_RUN_UNAVAILABLE'); assert.equal(JSON.parse(typeLogged[0][1]).name, 'TypeError');
});

test('cada familia tiene mensaje en castellano y estado conocido', () => {
  assert.ok(OWN_RUN_SOURCE_ERRORS.length >= 20);
  for (const [pattern, code, status, message] of OWN_RUN_SOURCE_ERRORS) {
    assert.ok(pattern instanceof RegExp); assert.match(code, /^[A-Z_]+$/); assert.ok([403, 409, 422, 503].includes(status)); assert.ok(message.length > 20);
  }
});

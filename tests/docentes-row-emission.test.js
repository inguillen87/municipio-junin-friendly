// Convenios docentes: sin política de emisión de renglones vigente para el convenio, la base rechazaba la captura entera
// (POLICY_SUCCESSION_INVALID con la lista vacía) y la pantalla mostraba OWN_RUN_UNAVAILABLE. Sólo el paquete docente
// del repositorio y datos de forma; ninguna persona.
import test from 'node:test';
import assert from 'node:assert/strict';
import delta from '../assets/docentes-2026-11-data.js';
import {docentesRowEmissionMissing, withDocentesRowEmission} from '../assets/docentes-row-emission.js';
import {selectRowEmissionPolicies, validateRowEmissionContext, normalizeRowEmissionPolicies, OWN_PAYROLL_ROW_EMISSION_V2_VERSION} from '../assets/own-payroll-row-emission.js';
import {participationRules} from '../assets/own-period-participation-program.js';
import {OwnPayrollError} from '../assets/own-payroll-exact.js';

const definition = () => ({namespaceVersion: 'own-payroll-namespaces.v2', rules: structuredClone(delta.collections.rules), bindings: structuredClone(delta.collections.bindings),
  quantityPhasesVersion: 'own-payroll-quantity-phases.v1', quantityPhases: structuredClone(delta.collections.quantityPhases),
  officialTotalsVersion: 'own-payroll-official-totals.v2', officialTotalsPolicies: structuredClone(delta.collections.officialTotalsPolicies.filter(p => p.liquidationType === 'monthly')),
  rowEmissionVersion: OWN_PAYROLL_ROW_EMISSION_V2_VERSION, rowEmissionPolicies: structuredClone(delta.collections.rowEmissionPolicies),
  periodParticipation: {version: 'own-period-participation.v1', fullPeriod: 'neutral_fraction', treatments: structuredClone(delta.treatments), fixedValidity: 'reject'}});

test('paquete docente original: 12, 13 y 14 sin política de emisión vigente; la entrada se rechaza', () => {
  const def = definition();
  assert.equal(def.rowEmissionPolicies.length, 1);
  assert.equal(selectRowEmissionPolicies(def, '2026-11', 'monthly', '5').length, 1);
  for (const a of ['12', '13', '14']) assert.throws(() => selectRowEmissionPolicies(def, '2026-11', 'monthly', a), e => e instanceof OwnPayrollError && e.code === 'ROW_EMISSION_POLICY_REQUIRED');
  assert.deepEqual(docentesRowEmissionMissing(def).map(p => p.agreementCode + '/' + p.conceptCode), ['5/302', '12/302', '12/306', '13/302', '13/306', '14/302', '14/306']);
});

test('con las políticas que faltan: 302 y 306 en los cuatro convenios, válidas contra reglas, cantidades y total 995', () => {
  const before = definition(), {def, added} = withDocentesRowEmission(before);
  assert.equal(added.length, 7);
  assert.equal(before.rowEmissionPolicies.length, 1, 'no modifica el programa recibido');
  assert.equal(def.rowEmissionPolicies.length, 8);
  for (const a of ['5', '12', '13', '14']) assert.deepEqual(selectRowEmissionPolicies(def, '2026-11', 'monthly', a).map(p => p.conceptCode).sort(), ['302', '306']);
  normalizeRowEmissionPolicies(def.rowEmissionPolicies, def.rowEmissionVersion);
  validateRowEmissionContext(participationRules(def), def.quantityPhases, def.rowEmissionPolicies, def.officialTotalsPolicies, {officialTotalsVersion: def.officialTotalsVersion});
  // La política original del 306 del convenio 5 se conserva tal cual; las nuevas copian su decisión y evidencia.
  assert.ok(def.rowEmissionPolicies.some(p => p.policyId === before.rowEmissionPolicies[0].policyId));
  for (const p of def.rowEmissionPolicies) {
    assert.equal(p.whenFalse, 'omit_receipt_row'); assert.equal(p.nonzeroAction, 'error'); assert.equal(p.sourceSha256, before.rowEmissionPolicies[0].sourceSha256);
    assert.deepEqual(p.conditions.map(c => c.quantityCode), ['1', p.conceptCode]);
  }
  assert.equal(docentesRowEmissionMissing(def).length, 0);
  assert.equal(withDocentesRowEmission(def).added.length, 0, 'idempotente');
});

test('no agrega nada a programas sin convenios docentes ni sin emisión de renglones', () => {
  const def = definition();
  assert.equal(docentesRowEmissionMissing({...def, rules: def.rules.filter(r => !['5', '12', '13', '14'].includes(r.agreementCode))}).length, 0);
  assert.equal(docentesRowEmissionMissing({...def, rowEmissionVersion: undefined}).length, 0);
});

test('319: 2.ª liquidación y aguinaldo sin políticas propias emiten todo; la mensual sigue exigiendo', () => {
  const def = definition();
  for (const t of ['vacation', 'sac']) assert.deepEqual(selectRowEmissionPolicies(def, '2026-12', t, '12'), []);
  assert.throws(() => selectRowEmissionPolicies(def, '2026-12', 'monthly', '12'), e => e.code === 'ROW_EMISSION_POLICY_REQUIRED');
});

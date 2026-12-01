import test from 'node:test';
import assert from 'node:assert/strict';
import delta from '../assets/docentes-2026-11-data.js';
import {salaryItems} from '../assets/native-salary-catalog-model.js';
import {ownProgramRuleKey} from '../assets/own-payroll-program-model.js';

test('paquete docente: sólo convenios 5, 12, 13 y 14, con tratamiento para cada regla', () => {
  assert.equal(delta.version, 'municontrol-docentes-delta.v1');
  assert.deepEqual(delta.agreements, ['5', '12', '13', '14']);
  for (const rows of Object.values(delta.collections)) for (const r of rows) assert.ok(delta.agreements.includes(r.agreementCode));
  const keys = new Set(delta.collections.rules.map(r => ownProgramRuleKey(r, 'own-payroll-namespaces.v2')));
  assert.equal(delta.treatments.length, delta.collections.rules.length);
  for (const t of delta.treatments) assert.ok(keys.has(t.ruleKey), t.ruleKey);
  assert.match(delta.templateSha256, /^[a-f0-9]{64}$/);
});

test('paquete docente: el maestro propuesto es válido y no repite claves', () => {
  const items = salaryItems(delta.catalog);
  assert.equal(items.length, delta.catalog.length);
  for (const a of delta.agreements) assert.ok(delta.catalog.some(x => x.agreementCode === a && x.kind === 'scale' && x.code === '2'), 'escala 2 en ' + a);
});

test('paquete docente: fórmulas clave del convenio 5', () => {
  const r = code => delta.collections.rules.find(x => x.agreementCode === '5' && x.code === code && x.nature !== 'auxiliary');
  for (const c of ['1', '19', '30', '47', '49', '70', '79', '144', '168', '169', '195', '301', '302', '600', '606', '613']) assert.ok(r(c), 'falta ' + c);
  assert.equal(r('169').nature, 'non_remuneration');
  assert.ok(JSON.stringify(r('19').expression).includes('teacherPayEnabled'));
});

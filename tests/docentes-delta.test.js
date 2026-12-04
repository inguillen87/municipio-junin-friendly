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

test('correcciones docentes desde diciembre: cierran la regla de noviembre y no tocan noviembre', async () => {
  const {applyRuleFixes, pendingRuleFixes} = await import('../assets/program-rule-fixes.js');
  const {participationRuleKey} = await import('../assets/own-period-participation-program.js');
  assert.deepEqual(delta.fixes.map(f => f.agreementCode + '/' + f.code).sort(), ['13/144', '14/47', '14/606']);
  for (const f of delta.fixes) assert.equal(f.validFrom, '2026-12');
  const live = {rules: structuredClone(delta.collections.rules), periodParticipation: {treatments: structuredClone(delta.treatments)}};
  assert.equal(pendingRuleFixes(live, delta.fixes).length, 3);
  const {def, applied} = applyRuleFixes(live, delta.fixes);
  assert.deepEqual(applied.sort(), ['13/144', '14/47', '14/606']);
  for (const f of delta.fixes) {
    const old = def.rules.find(r => r.agreementCode === f.agreementCode && r.code === f.code && r.nature === f.nature && r.validFrom === '2026-11' && r.liquidationTypes.join() === f.liquidationTypes.join());
    assert.equal(old.validUntil, '2026-11');
    assert.ok(def.periodParticipation.treatments.some(t => t.ruleKey === participationRuleKey(f)));
  }
  assert.equal(pendingRuleFixes(def, delta.fixes).length, 0);
  assert.equal(applyRuleFixes(def, delta.fixes).applied.length, 0);
});

test('C14 antigüedad: la tabla se lee «hasta N años» (6 años = 45 %)', () => {
  const f = delta.fixes.find(x => x.agreementCode === '14' && x.code === '47');
  const s = JSON.stringify(f.expression);
  assert.ok(s.includes('"45.00"'));
  const c13 = delta.fixes.find(x => x.agreementCode === '13' && x.code === '144');
  assert.ok(JSON.stringify(c13.expression).includes('"code":"18"'));
});

test('seguro mutual: marca el contrato del 14 de quien tiene otro contrato docente activo', async () => {
  const {mutualCandidates} = await import('../assets/docentes-enable-panel.js');
  const rows = [
    {status: 'active', cuil: '1', agreement: 'HS CATEDRAS CULT', contractId: 'A', legajo: '10'},
    {status: 'active', cuil: '1', agreement: 'ORQUESTAS INFANTILES', contractId: 'B', legajo: '11'},
    {status: 'active', cuil: '2', agreement: 'ORQUESTAS INFANTILES', contractId: 'C', legajo: '12'},
    {status: 'inactive', cuil: '3', agreement: 'HS CATEDRAS CULT', contractId: 'D', legajo: '13'},
    {status: 'active', cuil: '3', agreement: 'ORQUESTAS INFANTILES', contractId: 'E', legajo: '14'},
  ];
  assert.deepEqual(mutualCandidates(rows), [{contractId: 'b', legajo: '11'}]);
  assert.equal(delta.fixes.find(f => f.agreementCode === '14' && f.code === '606').validFrom, '2026-12');
  assert.equal(delta.fixBindings[0].sourceCode, '901000606');
  assert.ok(delta.catalog.some(x => x.code === '901000606' && x.agreementCode === '14'));
});

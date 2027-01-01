import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BATCH_CALC_SIZE, batchCalcAgreements, batchCalcLegajos, batchCalcLiquidationDate, batchCalcMoney, batchCalcPlan, batchCalcSum, batchCalcTotals, batchCalcType, batchCalcUndoRuns, batchCalcUndoScan } from '../assets/payroll-batch-calc-model.js';

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const roster = (n, extra = {}) => Array.from({ length: n }, (_, i) => ({ contractId: id(i + 1), legajo: String(1000 + i), agreement: 'PERSONAL INTERINO', status: 'active', startDate: '2020-01-01', ...extra }));

test('reads typed or pasted legajos and reports what is not a legajo', () => {
  assert.deepEqual(batchCalcLegajos(' 1177, 1188;1256\n1335  01177 x12 '), { valid: ['1177', '1188', '1256', '1335'], invalid: ['x12'] });
  assert.deepEqual(batchCalcLegajos(''), { valid: [], invalid: [] });
});

test('lists agreements with their active contracts only', () => {
  const rows = [...roster(3), { contractId: id(90), legajo: '9', agreement: 'JARDINES', status: 'active' }, { contractId: id(91), legajo: '8', agreement: 'JARDINES', status: 'inactive' }, { contractId: null, legajo: '7', agreement: 'JARDINES', status: 'active' }];
  assert.deepEqual(batchCalcAgreements(rows), [{ agreement: 'JARDINES', people: 1 }, { agreement: 'PERSONAL INTERINO', people: 3 }]);
});

test('a large agreement is split into even batches that fit one run', () => {
  const plan = batchCalcPlan(roster(292), { agreement: 'PERSONAL INTERINO', period: '2026-11' });
  assert.equal(plan.people, 292);
  assert.deepEqual(plan.batches.map(b => b.people), [73, 73, 73, 73]);
  assert.ok(plan.batches.every(b => b.people <= BATCH_CALC_SIZE));
  assert.equal(new Set(plan.batches.flatMap(b => b.contractIds)).size, 292);
  assert.equal(plan.batches[0].firstLegajo, '1000');
  assert.equal(plan.batches.at(-1).lastLegajo, '1291');
  assert.equal(plan.liquidationDate, '2026-11-30');
  assert.equal(batchCalcLiquidationDate('2028-02'), '2028-02-29');
});

test('people left out this month never enter a batch, and unknown legajos are reported', () => {
  const plan = batchCalcPlan(roster(100), { agreement: 'PERSONAL INTERINO', period: '2026-11', excluded: ['1001', '01005', '7777'] });
  assert.equal(plan.people, 98);
  assert.deepEqual(plan.excluded, ['1001', '1005']);
  assert.deepEqual(plan.excludedNotFound, ['7777']);
  assert.ok(!plan.batches.flatMap(b => b.contractIds).includes(id(2)));
});

test('contracts of another agreement, inactive or starting after the month are not calculated', () => {
  const rows = [...roster(2), { contractId: id(50), legajo: '2500', agreement: 'PERSONAL INTERINO', status: 'active', startDate: '2026-12-01' }, { contractId: id(51), legajo: '1957', agreement: 'PERSONAL INTERINO', status: 'inactive' }, { contractId: id(52), legajo: '3', agreement: 'OTRO', status: 'active' }];
  const plan = batchCalcPlan(rows, { agreement: 'PERSONAL INTERINO', period: '2026-11' });
  assert.equal(plan.people, 2);
  assert.deepEqual(plan.notStarted, ['2500']);
  assert.equal(batchCalcPlan(rows, { agreement: 'SIN GENTE', period: '2026-11' }).batches.length, 0);
});

test('requires month and agreement', () => {
  assert.throws(() => batchCalcPlan(roster(1), { agreement: 'PERSONAL INTERINO', period: '2026-13' }), /mes/);
  assert.throws(() => batchCalcPlan(roster(1), { agreement: '', period: '2026-11' }), /convenio/);
});

test('totals add exactly in cents', () => {
  const a = batchCalcTotals([{ gross: '863813.96', deduction: '149975.68', net: '713838.28' }, { gross: '0.10', deduction: '0.2', net: '-0.10' }]);
  assert.deepEqual(a, { people: 2, gross: '863814.06', deduction: '149975.88', net: '713838.18' });
  assert.deepEqual(batchCalcSum([a, { people: 1, gross: '0.94', deduction: '0.12', net: '0.82' }]), { people: 3, gross: '863815.00', deduction: '149976.00', net: '713839.00' });
  assert.equal(batchCalcMoney('1234567.80'), '$\u00a01.234.567,80');
  assert.throws(() => batchCalcTotals([{ gross: 'x', deduction: '0', net: '0' }]), /importe/);
});

test('batch calculation files are part of the published build', () => {
  const build = fs.readFileSync('scripts/build-friendly.mjs', 'utf8');
  for (const file of ['assets/payroll-batch-calc-model.js', 'assets/payroll-batch-calc.js', 'assets/payroll-batch-calc.css']) assert.ok(build.includes("'" + file + "'"), file);
});

test('only the listed legajos are planned when a short list is given', () => {
  const plan = batchCalcPlan(roster(200), { agreement: 'PERSONAL INTERINO', period: '2026-11', only: ['1003', '1001', '9999'], excluded: ['1001'] });
  assert.equal(plan.people, 1); assert.deepEqual(plan.only, ['1001', '1003']); assert.deepEqual(plan.onlyNotFound, ['9999']);
  assert.deepEqual(plan.excluded, ['1001']); assert.deepEqual(plan.excludedNotFound, []); assert.deepEqual(plan.batches[0].contractIds, [id(4)]);
  assert.equal(batchCalcPlan(roster(200), { agreement: 'PERSONAL INTERINO', period: '2026-11' }).people, 200);
});

test('the newest run that holds a person decides what can be done with them', () => {
  const runs = batchCalcUndoRuns([
    { id: 'a', period: '2026-11', liquidationType: 'monthly', createdAt: '2026-11-27T10:00:00Z' },
    { id: 'b', period: '2026-11', liquidationType: 'monthly', createdAt: '2026-11-27T12:00:00Z' },
    { id: 'c', period: '2026-10', liquidationType: 'monthly', createdAt: '2026-11-27T13:00:00Z' },
    { id: 'd', period: '2026-11', liquidationType: 'sac', createdAt: '2026-11-27T14:00:00Z' },
  ], '2026-11');
  assert.deepEqual(runs.map(r => r.id), ['b', 'a']);
  const wanted = new Set([id(1), id(2), id(3), id(4), id(5)]), seen = new Set();
  const newest = batchCalcUndoScan([
    { contractId: id(1), state: 'confirmed', allowedCommands: ['annul'] },
    { contractId: id(2), state: 'calculated', allowedCommands: ['confirm'] },
    { contractId: id(3), state: 'calculated', allowedCommands: ['cancel'] },
    { contractId: id(4), state: 'annulled', allowedCommands: [] },
    { contractId: id(9), state: 'confirmed', allowedCommands: ['annul'] },
  ], wanted, seen);
  assert.deepEqual(newest, { confirm: [id(2)], annul: [id(1)], cancel: [id(3)], blocked: [], confirmed: 1, calculated: 2 });
  const older = batchCalcUndoScan([
    { contractId: id(1), state: 'calculated', allowedCommands: ['confirm'] },
    { contractId: id(4), state: 'calculated', allowedCommands: ['confirm'] },
    { contractId: id(5), state: 'confirmed', allowedCommands: [] },
  ], wanted, seen);
  assert.deepEqual(older, { confirm: [], annul: [], cancel: [], blocked: [id(5)], confirmed: 1, calculated: 0 });
  assert.equal(seen.size, 5);
});

test('the liquidation type travels with the plan and only known types are offered', () => {
  assert.equal(batchCalcPlan(roster(5), { agreement: 'PERSONAL INTERINO', period: '2026-11' }).liquidationType, 'monthly');
  assert.equal(batchCalcPlan(roster(5), { agreement: 'PERSONAL INTERINO', period: '2026-11', liquidationType: 'vacation' }).liquidationType, 'vacation');
  assert.throws(() => batchCalcPlan(roster(5), { agreement: 'PERSONAL INTERINO', period: '2026-11', liquidationType: 'bonus' }), /tipo de liquidación/);
  assert.equal(batchCalcType('vacation').reason, 'Bono no remunerativo'); assert.equal(batchCalcType('x').value, 'monthly');
  const runs = [{ id: 'm', period: '2026-11', liquidationType: 'monthly', createdAt: '2026-11-27T10:00:00Z' }, { id: 'v', period: '2026-11', liquidationType: 'vacation', createdAt: '2026-11-27T11:00:00Z' }];
  assert.deepEqual(batchCalcUndoRuns(runs, '2026-11', 'vacation').map(r => r.id), ['v']); assert.deepEqual(batchCalcUndoRuns(runs, '2026-11').map(r => r.id), ['m']);
});

test('the legajo finder lists the active people of the agreement and searches by legajo or name without accents', async () => {
  const { batchCalcPeople, batchCalcSearch } = await import('../assets/payroll-batch-calc-model.js');
  const rows = [
    { contractId: 'a', legajo: '1344', name: 'PÉREZ JUAN', agreement: 'PERSONAL TEMPORARIO', status: 'active' },
    { contractId: 'b', legajo: '134', name: 'GÓMEZ ANA MARÍA', agreement: 'PERSONAL TEMPORARIO', status: 'active' },
    { contractId: 'c', legajo: '200', name: 'BAJA', agreement: 'PERSONAL TEMPORARIO', status: 'inactive' },
    { contractId: 'd', legajo: '1', name: 'OTRO', agreement: 'OTRO CONVENIO', status: 'active' },
  ];
  const people = batchCalcPeople(rows, 'PERSONAL TEMPORARIO');
  assert.deepEqual(people, [{ legajo: '134', name: 'GÓMEZ ANA MARÍA' }, { legajo: '1344', name: 'PÉREZ JUAN' }]);
  assert.deepEqual(batchCalcSearch(people, '134').map(p => p.legajo), ['134', '1344']);
  assert.deepEqual(batchCalcSearch(people, 'perez').map(p => p.legajo), ['1344']);
  assert.deepEqual(batchCalcSearch(people, 'maria gom').map(p => p.legajo), ['134']);
  assert.deepEqual(batchCalcSearch(people, '134', { skip: ['134'] }).map(p => p.legajo), ['1344']);
  assert.deepEqual(batchCalcSearch(people, ''), []);
  assert.equal(batchCalcSearch(people, 'zz').length, 0);
});

test('the light run states read keeps only states and commands, and rejects an inconsistent command', async () => {
  const { ownLiquidationStates } = await import('../assets/own-payroll-liquidation-model.js');
  const base = { version: 'own-liquidation-states.v1', id: id(1), scopeVersion: 'c'.repeat(64), stateVersion: 'd'.repeat(64), reviewAccessRequired: false, effects: { paymentExecuted: false, accountingPosted: false, periodClosed: false },
    employees: [{ contractId: id(2), state: 'calculated', version: 0, liquidationVersion: null, blockedBy: null, allowedCommands: ['confirm'], events: [] }] };
  assert.equal(ownLiquidationStates(structuredClone(base)).employees.length, 1);
  assert.throws(() => ownLiquidationStates({ ...base, capture: {} }));
  assert.throws(() => ownLiquidationStates({ ...base, employees: [{ ...base.employees[0], allowedCommands: ['annul'] }] }));
  assert.throws(() => ownLiquidationStates({ ...base, effects: { ...base.effects, periodClosed: true } }));
});

test('«No liquidar este mes» se recalcula al cambiar de convenio: no arrastra lo sugerido del anterior', async () => {
  const { batchCalcExcludedSuggestion, batchCalcPeople } = await import('../assets/payroll-batch-calc-model.js');
  const rows = [
    { contractId: id(1), legajo: '501', agreement: 'ORQUESTAS INFANTILES', status: 'active' },
    { contractId: id(2), legajo: '502', agreement: 'ORQUESTAS INFANTILES', status: 'active' },
    { contractId: id(3), legajo: '601', agreement: 'HORAS CATEDRAS DEP', status: 'active' },
    { contractId: id(4), legajo: '602', agreement: 'HORAS CATEDRAS DEP', status: 'active' },
    { contractId: id(5), legajo: '603', agreement: 'HORAS CATEDRAS DEP', status: 'active' },
  ];
  // Orquestas: se sugirió 501 (la última vez no se liquidó) y la persona agregó a mano 502.
  const orq = batchCalcExcludedSuggestion({ current: [], suggested: [], saved: { legajos: ['501'], period: '2026-10' }, people: batchCalcPeople(rows, 'ORQUESTAS INFANTILES') });
  assert.deepEqual(orq, { legajos: ['501'], suggested: ['501'], period: '2026-10' });
  // Cambia a Horas Cátedra DEP: 501 (sugerido de Orquestas) y 502 (manual, no activo en DEP) se van; entran los sugeridos de DEP.
  const dep = batchCalcExcludedSuggestion({ current: ['501', '502'], suggested: orq.suggested, saved: { legajos: ['601', '603', '999'], period: '2026-11' }, people: batchCalcPeople(rows, 'HORAS CATEDRAS DEP') });
  assert.deepEqual(dep, { legajos: ['601', '603'], suggested: ['601', '603'], period: '2026-11' });
  // Lo agregado a mano que sigue activo en el convenio nuevo se conserva, sin duplicar con la sugerencia.
  const back = batchCalcExcludedSuggestion({ current: ['601', '602'], suggested: ['601'], saved: { legajos: ['602'], period: '2026-11' }, people: batchCalcPeople(rows, 'HORAS CATEDRAS DEP') });
  assert.deepEqual(back, { legajos: ['602'], suggested: [], period: null });
  // Sin nada recordado para el convenio nuevo: no queda nada del anterior.
  assert.deepEqual(batchCalcExcludedSuggestion({ current: ['501'], suggested: ['501'], saved: null, people: batchCalcPeople(rows, 'HORAS CATEDRAS DEP') }), { legajos: [], suggested: [], period: null });
  // La tarjeta recalcula al cambiar convenio y mes (ya no se saltea cuando la lista tiene algo).
  const src = fs.readFileSync('assets/payroll-batch-calc.js', 'utf8');
  assert.match(src, /\$\('agreement'\)\.addEventListener\('change', \(\) => \{ offerExcluded\(\);/);
  assert.match(src, /\$\('period'\)\.addEventListener\('change', \(\) => \{ offerExcluded\(\);/);
  assert.doesNotMatch(src, /\|\| \$\('excluded'\)\.value\.trim\(\)\) return;/);
});

test('una corrida nueva cancelada no esconde la confirmada anterior: se puede anular', () => {
  const wanted = new Set([id(1)]), seen = new Set();
  const newest = batchCalcUndoScan([{ contractId: id(1), state: 'cancelled', allowedCommands: [] }], wanted, seen);
  assert.equal(newest.confirmed + newest.calculated, 0);
  const older = batchCalcUndoScan([{ contractId: id(1), state: 'confirmed', allowedCommands: ['annul'] }], wanted, seen);
  assert.deepEqual(older.annul, [id(1)]); assert.equal(older.confirmed, 1);
});

test('Anular: una corrida confirmada y otra más nueva sólo calculada aparecen por separado, sin mezclarse', async () => {
  const { batchCalcAnnulGroups } = await import('../assets/payroll-batch-calc-model.js');
  const id = n => 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(n).padStart(12, '0');
  const wanted = new Set(Array.from({ length: 43 }, (_, i) => id(i + 1)));
  const people = state => [...wanted].map(contractId => ({ contractId, state, allowedCommands: state === 'confirmed' ? ['annul'] : ['confirm', 'cancel'] }));
  const newest = { run: { id: 'nueva', createdAt: '2026-12-02T10:00:00Z' }, employees: people('calculated') };
  const older = { run: { id: 'vieja', createdAt: '2026-11-28T10:00:00Z' }, employees: people('confirmed') };
  const found = batchCalcAnnulGroups([newest, older], wanted);
  // Antes: «0 confirmadas y 43 calculadas» (la más nueva tapaba a la confirmada). Ahora: dos grupos, cada uno con su estado.
  assert.deepEqual(found.groups.map(g => [g.run.id, g.command, g.state, g.contractIds.length, g.who]), [['nueva', 'cancel', 'calculated', 43, 'otra'], ['vieja', 'annul', 'confirmed', 43, null]]);
  assert.equal(found.confirmed, 43); assert.equal(found.calculated, 43); assert.equal(found.both, 43);
  for (const g of found.groups) assert.ok(g.command === (g.state === 'confirmed' ? 'annul' : 'cancel'), 'un grupo nunca mezcla confirmadas y calculadas');
  // Lo calculado por quien consulta (sólo «cancel») se marca como propio; lo que no admite cambios no entra en ningún grupo.
  const mine = batchCalcAnnulGroups([{ run: { id: 'r' }, employees: [{ contractId: id(1), state: 'calculated', allowedCommands: ['cancel'] }, { contractId: id(2), state: 'confirmed', allowedCommands: [] }, { contractId: id(99), state: 'confirmed', allowedCommands: ['annul'] }] }], wanted);
  assert.deepEqual(mine.groups.map(g => [g.command, g.contractIds, g.who]), [['cancel', [id(1)], 'vos']]);
  assert.equal(mine.blocked, 1); assert.equal(mine.both, 0);
});

test('paso a paso: al elegir el convenio avanza sola y al terminar muestra «¿Qué sigue?»', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../assets/payroll-batch-calc.js', import.meta.url), 'utf8');
  assert.match(src, /const advance = \(\) => \{/);
  assert.match(src, /\$\('agreement'\)\.addEventListener\('change', \(\) => \{ offerExcluded\(\); saveForm\(\); advanceSoon\(\); \}\)/);
  assert.match(src, /status\(''\); controls\(\); saveForm\(\); advanceSoon\(\);/);
  assert.match(src, /Confirmar otro convenio/);
  assert.match(src, /Copiar el enlace para quien confirma/);
  // Lo que cambia datos (calcular, confirmar, anular, cerrar) sigue pidiendo el toque de la persona.
  assert.doesNotMatch(src.slice(src.indexOf('const advance'), src.indexOf('let advanceTimer')), /run\(|undoAll|closeAll|confirmAll/);
});

test('confirmar lo que calculó otra persona: los totales vienen del servidor sin bajar el resultado completo', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../assets/payroll-batch-calc.js', import.meta.url), 'utf8');
  assert.match(src, /resource: 'totals', id/);
  const api = await readFile(new URL('../api/internal-own-payroll-liquidation.js', import.meta.url), 'utf8');
  assert.match(api, /q\.resource==='totals'/);
  assert.match(api, /employeeTotals:saved\.result\.employeeTotals/);
});

test('Confirmar y Cerrar ofrecen «Todos los convenios»: el mes entero con un tilde y un toque', async () => {
  const { readFile } = await import('node:fs/promises');
  const src = await readFile(new URL('../assets/payroll-batch-calc.js', import.meta.url), 'utf8');
  assert.match(src, /const ALL = '\*';/);
  assert.match(src, /Todos los convenios \(el mes entero de una vez\)/);
  // En Calcular y Anular no existe: se trabaja convenio por convenio.
  assert.match(src, /const want = !!rows && \(mode === 'confirm' \|\| mode === 'close'\);/);
  assert.match(src, /\$\('agreement'\)\.value === ALL \? planAll\(\)/);
});

test('convenio real del mes: la clasificación aprobada del período mueve a la persona de convenio', async () => {
  const { batchCalcApplyPeriodAgreements, batchCalcPlan } = await import('../assets/payroll-batch-calc-model.js');
  const roster = [
    { contractId: 'A1', legajo: '10', agreement: 'PLANTA PERMANENTE', status: 'active' },
    { contractId: 'B2', legajo: '11', agreement: 'PLANTA PERMANENTE', status: 'active' },
    { contractId: 'C3', legajo: '12', agreement: 'FUNCIONARIOS', status: 'active' },
  ];
  const { rows, moved } = batchCalcApplyPeriodAgreements(roster, [{ contractId: 'b2', agreementCode: '2', agreement: 'FUNCIONARIOS' }, { contractId: 'C3', agreement: 'FUNCIONARIOS' }]);
  assert.deepEqual(moved, [{ legajo: '11', from: 'PLANTA PERMANENTE', to: 'FUNCIONARIOS' }]);
  assert.equal(roster[1].agreement, 'PLANTA PERMANENTE', 'no modifica el padrón recibido');
  assert.equal(batchCalcPlan(rows, { agreement: 'PLANTA PERMANENTE', period: '2026-12' }).people, 1);
  assert.equal(batchCalcPlan(rows, { agreement: 'FUNCIONARIOS', period: '2026-12' }).people, 2);
  assert.deepEqual(batchCalcApplyPeriodAgreements(roster, null).moved, []);
});

test('lectura de la clasificación del mes: solo filas válidas, contexto y período como parámetros', async () => {
  const { ownPeriodAgreements } = await import('../api/internal-own-payroll-liquidation.js');
  let seen = null;
  const sql = { query: async (q, v) => { seen = { q, v }; return [{ result: { version: 'own-period-agreements.v1', period: '2026-12', rows: [{ contractId: 'x', agreementCode: '2', agreement: 'FUNCIONARIOS' }, { contractId: 5 }] } }]; } };
  const out = await ownPeriodAgreements(sql, { tenantId: 't', sourceBindingId: 's' }, '2026-12');
  assert.deepEqual(out, { period: '2026-12', rows: [{ contractId: 'x', agreementCode: '2', agreement: 'FUNCIONARIOS' }] });
  assert.deepEqual(seen.v, ['{"tenantId":"t","sourceBindingId":"s"}', '2026-12']);
  assert.match(seen.q, /own_period_agreements_v1/);
  await assert.rejects(ownPeriodAgreements({ query: async () => [{ result: { version: 'own-period-agreements.v1', period: '2026-11', rows: [] } }] }, {}, '2026-12'), 'otro período: se rechaza');
});

test('mes con el que abre: día 20, o el mes más nuevo con cálculos sin pasar del actual', async () => {
  const { batchCalcDefaultPeriod } = await import('../assets/payroll-batch-calc-model.js');
  const at = s => new Date(s + 'T12:00:00');
  assert.equal(batchCalcDefaultPeriod(at('2026-12-09')), '2026-11');
  assert.equal(batchCalcDefaultPeriod(at('2026-12-09'), [{ period: '2026-11' }, { period: '2026-12' }]), '2026-12');
  assert.equal(batchCalcDefaultPeriod(at('2026-12-09'), [{ period: '2027-03' }]), '2026-11', 'un mes futuro no cuenta');
  assert.equal(batchCalcDefaultPeriod(at('2026-12-25')), '2026-12');
  assert.equal(batchCalcDefaultPeriod(at('2027-01-05'), [{ period: '2026-12' }]), '2026-12');
  assert.equal(batchCalcDefaultPeriod(at('2027-01-05')), '2026-12');
});

test('el mes que trae un enlace no lo pisa el mes sugerido, aunque la lista de corridas llegue antes que el padrón', () => {
  const source = fs.readFileSync(new URL('../assets/payroll-batch-calc.js', import.meta.url), 'utf8');
  const open = source.slice(source.indexOf('const openTask ='), source.indexOf("host.addEventListener('mc:open-task'"));
  assert.match(open, /periodTouched = true;\n\s+setPeriod\(period\)/, 'abrir una tarea deja marcado que el mes ya está elegido');
  assert.match(source, /if \(!\(saved && validPeriod\(saved\.period\)\) && !periodTouched\)/, 'la sugerencia sólo corre si nadie eligió mes');
  assert.doesNotMatch(source, /location\.search\)\.get\('periodo'\)\)/, 'no se vuelve a mirar la dirección: a esa altura ya se limpió');
});

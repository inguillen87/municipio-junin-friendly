import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { APPROVAL_SOURCES, APPROVAL_ELSEWHERE, visibleApprovalSources, approvalTotals, lastClosedMonth, periodLabel } from '../assets/approvals-inbox-model.js';

const byKey = Object.fromEntries(APPROVAL_SOURCES.map(s => [s.key, s]));

test('every source is a read-only GET to an existing API and links to its own review screen', () => {
  for (const s of APPROVAL_SOURCES) {
    const url = s.url({ period: '2026-10' });
    // El aviso de relojes lee la flota completa, que no lleva parámetros.
    assert.match(url, s.key === 'clock-silence' ? /^\/api\/internal-clock-fleet$/ : /^\/api\/internal-[a-z-]+\?resource=(bootstrap|list|queue|pending|history)/, s.key);
    assert.ok(fs.existsSync(new URL('../api/' + url.split('?')[0].slice(5) + '.js', import.meta.url)), 'api exists for ' + s.key);
    assert.match(s.href, /^\/(nomina|novedades|personal|acciones|relojes)/, s.key);
    assert.ok(s.caps.length > 0, s.key);
  }
  assert.equal(new Set(APPROVAL_SOURCES.map(s => s.key)).size, APPROVAL_SOURCES.length);
  assert.ok(APPROVAL_ELSEWHERE.some(x => /Bajas/.test(x.title)));
});

test('only sources whose capabilities the account holds are queried', () => {
  assert.deepEqual(visibleApprovalSources(['payroll.parameter.read']).map(s => s.key), ['parameters']);
  assert.deepEqual(visibleApprovalSources(new Set(['actions.read'])).map(s => s.key), ['leave']);
  assert.ok(!visibleApprovalSources(['workforce.employee.read']).some(s => s.key === 'adoption'));
});

test('parsers count pending items, reviewable ones and summarize three lines', () => {
  const program = byKey.program.pick({ data: { proposals: [
    { status: 'pending', canReview: true, authorLabel: 'Noelia', createdAt: '2026-11-06T10:00:00Z', reason: 'Programa de octubre convenio 1' },
    { status: 'pending', canReview: false, authorLabel: 'Hugo', createdAt: '2026-11-05T10:00:00Z', reason: 'Otra' },
    { status: 'approved', canReview: false, authorLabel: 'X', createdAt: '2026-11-01T10:00:00Z', reason: 'Vieja' },
  ] } });
  assert.equal(program.count, 2); assert.equal(program.reviewable, 1);
  assert.deepEqual(program.items[0], { who: 'Noelia', when: '06/11', what: 'Programa de octubre convenio 1' });
  const params = byKey.parameters.pick({ ok: true, proposals: [{ status: 'submitted', draft: { ruleId: 'SAC', validFrom: '2026-10-01' }, submittedAt: '2026-11-02T15:00:00Z' }], total: 4 });
  assert.equal(params.count, 4); assert.equal(params.reviewable, null); assert.equal(params.items[0].what, 'SAC · desde octubre 2026');
  const fixed = byKey['fixed-novelties'].pick({ data: { rows: [{ subject: { legajo: '571' }, pending: { operation: 'set', canReview: true, proposedAt: '2026-11-03T15:00:00Z', values: { conceptSourceId: '638' } } }, { subject: { legajo: '9' }, pending: null }] } });
  assert.equal(fixed.count, 1); assert.equal(fixed.reviewable, 1); assert.equal(fixed.items[0].what, 'Legajo 571 · alta o cambio · concepto 638');
  const batches = byKey['monthly-batches'].pick({ ok: true, batches: [{ status: 'submitted', periodMonth: '2026-10-01', payrollType: 'monthly', rowCount: 12, allowedCommands: ['approve', 'reject'] }, { status: 'draft' }] });
  assert.equal(batches.count, 1); assert.equal(batches.reviewable, 1); assert.equal(batches.items[0].what, 'octubre 2026 · mensual · 12 filas');
  const own = byKey['own-novelties'].pick({ data: { permissions: { canApprove: false }, batches: [{ status: 'submitted', periodMonth: '2026-10-01', payrollType: 'monthly', rowCount: 1 }] } });
  assert.equal(own.count, 1); assert.equal(own.reviewable, 0); assert.equal(own.items[0].what, 'octubre 2026 · mensual · 1 fila');
  const adoption = byKey.adoption.pick({ data: { rows: [{ independent: true, proposal: { status: 'pending', total: 3 } }] } });
  assert.deepEqual([adoption.count, adoption.reviewable, adoption.items[0].what], [1, 1, '3 legajos']);
  const leave = byKey.leave.pick({ ok: true, data: [{ subject: { displayName: 'Pérez, Ana', legajo: '12' }, updatedAt: '2026-11-04T15:00:00Z', payload: { startsOn: '2026-11-10' } }], pagination: { total: 7 } });
  assert.equal(leave.count, 7); assert.deepEqual(leave.items[0], { who: 'Pérez, Ana', when: '04/11', what: 'Legajo 12 · desde 10/11/2026' });
  assert.deepEqual(byKey.program.pick(null), { count: 0, reviewable: 0, items: [] });
});

test('totals exclude failed reads and unknown reviewable counts', () => {
  assert.deepEqual(approvalTotals([{ count: 2, reviewable: 1 }, { count: 4, reviewable: null }, { error: true }, { count: 0, reviewable: 0 }]), { waiting: 6, reviewable: 1, unknown: 4 });
  assert.equal(lastClosedMonth(new Date(2026, 10, 6)), '2026-10');
  assert.equal(lastClosedMonth(new Date(2027, 0, 3)), '2026-12');
  assert.equal(periodLabel('2026-10-01'), 'octubre 2026');
});

test('bandeja sits right under the monthly cycle in Resumen and never posts', () => {
  const nav = fs.readFileSync(new URL('../assets/payroll-navigation.js', import.meta.url), 'utf8');
  assert.match(nav, /label:'Resumen',nodes:\[summary,/);
  assert.match(nav, /summary\.querySelector\('\[data-own-summary-slot\]'\)\?\.append\(approvals\);/);
  const panel = fs.readFileSync(new URL('../assets/own-payroll-summary-panel.js', import.meta.url), 'utf8');
  assert.ok(panel.indexOf('own-summary-cycle') < panel.indexOf('data-own-summary-slot') && panel.indexOf('data-own-summary-slot') < panel.indexOf('ownSummaryRuns'), 'cycle, then bandeja, then calculated runs');
  const ui = fs.readFileSync(new URL('../assets/approvals-inbox.js', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /method:\s*'POST'|method:\s*"POST"/);
  assert.match(ui, /const worker = async/); assert.match(ui, /Promise\.all\(\[worker\(\), worker\(\)\]\)/);
});

test('section tabs follow deep links from the bandeja: reveal the tab and open the details', () => {
  const tabs = fs.readFileSync(new URL('../assets/section-tabs.js', import.meta.url), 'utf8');
  assert.match(tabs, /addEventListener\('hashchange', followHash\); followHash\(\);/);
  assert.match(tabs, /if \(d\.tagName === 'DETAILS'\) d\.open = true;/);
});

test('monthly batches explain own batches and an account not linked to a legajo, and link each batch', async () => {
  const { monthlyBatches } = await import('../assets/approvals-inbox-model.js');
  const id = '537d0cc7-2db6-413f-a1bc-af1553cda622';
  const r = monthlyBatches({ principal: { capabilities: ['payroll.novelty.approve'], employmentLinked: false }, batches: [
    { id, status: 'submitted', periodMonth: '2026-08-01', payrollType: 'monthly', rowCount: 1, allowedCommands: [], submittedAt: '2026-09-15T12:50:16Z', rows: [{ legajo: '1339', conceptSourceId: '44', quantityDecimal: '95' }] },
    { id: 'da8572b5-c76a-43d6-8ba3-5be88b08d302', status: 'submitted', periodMonth: '2026-08-01', payrollType: 'monthly', rowCount: 1, allowedCommands: ['cancel'], rows: [{ legajo: '1339', conceptSourceId: '144', quantityDecimal: '0' }] },
  ] });
  assert.equal(r.count, 2); assert.equal(r.reviewable, 0);
  assert.equal(r.items[0].what, 'agosto 2026 · mensual · legajo 1339 · concepto 44 · cant. 95');
  assert.equal(r.items[0].href, '/novedades?batchId=' + id + '#lotes');
  assert.equal(r.items[1].who, 'preparado por vos');
  assert.match(r.note, /1 lo preparaste vos: podés cancelarlo/);
  assert.match(r.note, /no está vinculada a un legajo/);
  assert.equal(monthlyBatches({ batches: [{ status: 'submitted', rowCount: 1, allowedCommands: ['approve'] }] }).note, 'Podés aprobarlo o rechazarlo.');
});


test('maestro salarial: pending versions on the catalog in force are counted; older ones are named apart and never counted', async () => {
  const { salaryMaster } = await import('../assets/approvals-inbox-model.js');
  const p = (status, baseVersion, extra = {}) => ({ status, baseVersion, authorLabel: 'Autor', createdAt: '2026-11-09T21:45:00-03:00', reason: 'Maestro parcial de octubre', items: Array(409).fill({}), canReview: false, ...extra });
  const data = { ok: true, data: { catalog: { version: 'now' }, proposals: [p('pending', 'now', { canReview: true }), p('pending', 'old'), p('pending', 'old'), p('approved', 'old')] } };
  const r = salaryMaster(data);
  assert.equal(r.count, 1); assert.equal(r.reviewable, 1);
  assert.equal(r.items[0].what, '409 definiciones · Maestro parcial de octubre');
  assert.equal(r.note, 'Podés revisarla vos. 2 propuestas viejas quedaron sobre una versión anterior: no se pueden aprobar; se rechazan desde Parámetros.');
  const own = salaryMaster({ data: { catalog: { version: 'now' }, proposals: [p('pending', 'now')] } });
  assert.equal(own.count, 1); assert.equal(own.reviewable, 0); assert.equal(own.note, undefined);
  assert.equal(salaryMaster({ data: { catalog: { version: 'now' }, proposals: [p('pending', 'old')] } }).count, 0);
  assert.equal(salaryMaster(null).count, 0);
  // Lectura liviana: sin catálogo, toda pendiente cuenta (igual que «Aprobar todo»; el comando rechaza una vieja).
  const light = salaryMaster({ ok: true, data: { complete: true, proposals: [p('pending', 'old', { canReview: true }), p('pending', 'old')] } });
  assert.equal(light.count, 2); assert.equal(light.reviewable, 1); assert.equal(light.note, undefined);
  assert.ok(byKey['salary-master'] && byKey['salary-master'].url({}) === '/api/internal-native-salary?resource=pending');
  assert.ok(!APPROVAL_ELSEWHERE.some(x => x.title === 'Maestro salarial'));
});

test('when nothing waits for this account, pending items decided by others fold under one line', () => {
  const ui = fs.readFileSync(new URL('../assets/approvals-inbox.js', import.meta.url), 'utf8');
  assert.match(ui, /const quiet = t\.waiting > 0 && t\.reviewable === 0 && t\.unknown === 0;/);
  assert.match(ui, /\$\('others-grid'\)\.replaceChildren\(\.\.\.others\.map/);
  assert.match(ui, /'Ver ' \+ \(t\.waiting === 1 \? 'el pendiente que decide otra persona' : 'los ' \+ t\.waiting \+ ' pendientes que decide otra persona'\)/);
  // Errors and anything this account can decide stay in the main grid.
  assert.match(ui, /\$\('grid'\)\.replaceChildren\(\.\.\.shown\.filter\(s => !others\.includes\(s\)\)/);
});

test('a program proposal made on an older program is mentioned but not counted as waiting', async () => {
  const { programProposals } = await import('../assets/approvals-inbox-model.js');
  const data = { program: { version: 'v2' }, salaryCatalog: { version: 's2' }, proposals: [
    { status: 'pending', baseVersion: 'v1', salaryVersion: 's1', canReview: true, reason: 'Vieja', createdAt: '2026-11-26T23:37:00Z' },
    { status: 'pending', baseVersion: 'v2', salaryVersion: 's2', canReview: true, reason: 'Vigente', createdAt: '2026-11-27T10:00:00Z' },
    { status: 'approved', baseVersion: 'v1', salaryVersion: 's1' }] };
  const card = programProposals({ data });
  assert.equal(card.count, 1); assert.equal(card.reviewable, 1); assert.equal(card.items[0].what, 'Vigente'); assert.match(card.note, /1 propuesta vieja quedó/);
  assert.equal(programProposals({ data: { ...data, proposals: data.proposals.slice(1) } }).note, undefined);
});

test('bajas y reingresos: cuenta las pendientes, dice de quién y desde cuándo, y enlaza al legajo', async () => {
  const { lifecycleMovements, APPROVAL_SOURCES } = await import('../assets/approvals-inbox-model.js');
  const row = (patch = {}) => ({ status: 'pending', movement: 'terminate', date: '2026-10-01', createdAt: '2026-11-06T12:00:00Z', canReview: true, employeeName: 'PERSONA SINTÉTICA', legajo: '77', contractId: '00000000-0000-4000-8000-000000000001', ...patch });
  const r = lifecycleMovements({ ok: true, data: { proposals: [row(), row({ canReview: false, movement: 'reenter', date: '2026-11-01' }), row({ status: 'approved' })] } });
  assert.equal(r.count, 2); assert.equal(r.reviewable, 1);
  assert.deepEqual(r.items[0], { who: 'PERSONA SINTÉTICA · Legajo 77', when: '06/11', what: 'Baja desde 01/10/2026', href: '/personal?contractId=00000000-0000-4000-8000-000000000001' });
  assert.equal(r.items[1].what, 'Reingreso desde 01/11/2026');
  assert.equal(lifecycleMovements(null).count, 0);
  const source = APPROVAL_SOURCES.find(s => s.key === 'employment-lifecycle');
  assert.equal(source.url({}), '/api/internal-employment-lifecycle?resource=pending'); assert.deepEqual(source.caps, ['workforce.employee.read', 'employee.record.approve']);
});

test('relojes sin datos: avisa los que pasaron más de un día sin mandar marcas, del más viejo al más nuevo', async () => {
  const { silentClocks, APPROVAL_SOURCES } = await import('../assets/approvals-inbox-model.js');
  const dev = (label, last, patch = {}) => ({ label, enrolled: true, connectorState: 'active', deviceState: 'active', receipts: 10, lastReceivedAt: last, ...patch });
  const r = silentClocks({ ok: true, checkedAt: '2026-11-30T18:00:00Z', devices: [
    dev('Reloj al día', '2026-11-30T17:50:00Z'), dev('Reloj B', '2026-11-11T23:57:00Z'), dev('Reloj A', '2026-11-05T20:44:00Z'),
    dev('Suspendido', '2026-10-01T00:00:00Z', { connectorState: 'suspended' }), dev('Nunca envió', null, { receipts: 0 }), dev('Borrador', '2026-10-01T00:00:00Z', { deviceState: 'draft' }),
    dev('Justo un día', '2026-11-29T18:00:00Z')] });
  assert.equal(r.count, 2); assert.equal(r.reviewable, 2);
  assert.deepEqual(r.items.map(i => i.who), ['Reloj A', 'Reloj B']); assert.match(r.items[0].what, /^Sin datos desde el 05\/11 /); assert.equal(r.items[0].href, '/relojes');
  assert.equal(silentClocks(null).count, 0); assert.equal(silentClocks({ devices: [dev('X', '2020-01-01T00:00:00Z')] }).count, 0, 'sin hora de consulta no se acusa');
  const source = APPROVAL_SOURCES.find(s => s.key === 'clock-silence');
  assert.equal(source.url({}), '/api/internal-clock-fleet'); assert.deepEqual(source.caps, ['attendance.read', 'attendance.review']);
});

test('asociaciones contables: la bandeja usa la lectura liviana y «sin preparar» no deja nada pendiente', async () => {
  const { APPROVAL_SOURCES } = await import('../assets/approvals-inbox-model.js');
  const s = APPROVAL_SOURCES.find(x => x.key === 'accounting');
  assert.equal(s.url({ period: '2026-11' }), '/api/internal-own-payroll-accounting?resource=pending');
  assert.deepEqual(s.pick({ ok: true, data: { version: 'own-payroll-accounting-pending.v1', ready: false, proposals: [] } }), { count: 0, reviewable: 0, items: [] });
  assert.equal(s.pick({ ok: true, data: { ready: true, proposals: [{ status: 'pending', canReview: true, authorLabel: 'QA', createdAt: '2026-11-02T10:00:00Z', reason: 'Prueba' }, { status: 'approved' }] } }).count, 1);
});

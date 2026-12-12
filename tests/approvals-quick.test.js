// «Aprobar todo»: lista unificada del mes y aprobación una por una con el control independiente del servidor.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {participationPending, PARTICIPATION_PENDING_VERSION} from '../assets/own-period-participation-model.js';

const pending = (proposals, period = '2026-10') => ({version: PARTICIPATION_PENDING_VERSION, period, complete: true, proposals});
const item = (o = {}) => ({proposalId: '11111111-1111-4111-8111-111111111111', contractId: '22222222-2222-4222-8222-222222222222', legajo: '219', createdAt: '2026-11-24T21:00:00Z', authorLabel: 'Marcelo', canReview: true, ...o});

test('la lista de pendientes de participación se verifica completa', () => {
  assert.equal(participationPending(pending([item()]), '2026-10').proposals.length, 1);
  assert.throws(() => participationPending(pending([item()]), '2026-11'), /lista completa/);
  assert.throws(() => participationPending({...pending([]), complete: false}, '2026-10'));
  assert.throws(() => participationPending(pending([item(), item()]), '2026-10'), /formato/);
  assert.throws(() => participationPending(pending([item({canReview: 'si'})]), '2026-10'));
  assert.throws(() => participationPending(pending([item({extra: 1})]), '2026-10'));
});

test('el panel aprueba sólo lo que esta cuenta puede decidir y usa los mismos comandos de cada circuito', () => {
  const ui = readFileSync('assets/approvals-quick.js', 'utf8');
  assert.match(ui, /x\.canApprove&&x\.state!=='ok'/);
  // Aprobar o rechazar: la decisión sale de item.decision; sin ella, siempre «approve». Cancelar nunca.
  assert.match(ui, /rejecting=item\.decision==='reject',decision=rejecting\?'reject':'approve'/);
  assert.match(ui, /command:decision,batchId:item\.id,expectedRevision:item\.revision,reasonReference:rejecting\?'ref:'\+key\(\):null,reviewConfirmed:true/);
  assert.match(ui, /decideParticipation\(boot,detail,decision,reason\)/);
  assert.match(ui, /resource=pending&period=/);
  assert.doesNotMatch(ui, /command:'reject'|command:'cancel'/);
  assert.match(ui, /salaryCommand\(\{command:decision/);
  assert.match(ui, /decideFamilySelected\(detail,decision,reason\)/);
  assert.match(ui, /decideSalaryNative\(detail,decision,reason\)/);
  assert.match(ui, /ownProgramCommand\(\{command:decision/);
  assert.match(ui, /const order=\{fixed:0,novelty:0,classification:1,participation:1,family:2,conditions:3,seniority:3,seniorityYears:3,workingTime:3,agreementTime:3,lifecycle:3,salary:4,program:5\}/);
  assert.match(ui, /internal-own-period-classification\?resource=pending/);
  assert.ok(ui.includes("decidePeriodClassification(boot,detail,'approve',reason)"));
  assert.match(ui, /internal-payroll-fixed-novelties',{command:'review',payload:{recordId:item.id,proposalId:item.proposalId,expectedVersion:item.version,decision,reason}}/);
});

test('la API admite la consulta de pendientes por período y la base la expone sólo al rol de la aplicación', () => {
  const api = readFileSync('api/internal-own-period-participation.js', 'utf8');
  assert.match(api, /q\.resource === 'pending' && Object\.keys\(q\)\.sort\(\)\.join\('\|'\) === 'period\|resource'/);
  const lib = readFileSync('lib/internal-own-period-participation.js', 'utf8');
  assert.match(lib, /own_participation_pending_v1\(\$1::jsonb,\$2::text\)/);
  const sql = readFileSync('scripts/migrations/250-own-participation-pending.sql', 'utf8');
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.own_participation_pending_v1\(jsonb,text\) FROM PUBLIC;/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.own_participation_pending_v1\(jsonb,text\) TO municontrol_actions_runtime_app;/);
  assert.match(sql, /own_participation_summary_v1\(ctx,e\)->'canReview'/);
  assert.doesNotMatch(sql.replace(/--[^\n]*/g, ''), /\b(INSERT|UPDATE|DELETE|DROP|ALTER)\b/);
  assert.match(readFileSync('.vercelignore', 'utf8'), /^!scripts\/migrations\/250-own-participation-pending\.sql$/m);
});

test('la lectura de pendientes de participación se recupera como las demás lecturas del período', async () => {
  const {recoverOwnPeriodRead} = await import('../lib/own-period-read-recovery.js');
  assert.equal(await recoverOwnPeriodRead({method: 'GET', operation: 'pending', busyCode: 'PARTICIPATION_BUSY', read: async () => 'ok', reauthorize: async () => true}), 'ok');
});

test('el maestro salarial se consulta con la lectura liviana de pendientes', () => {
  const ui = readFileSync('assets/approvals-quick.js', 'utf8');
  assert.match(ui, /internal-native-salary\?resource=pending/);
  const sql = readFileSync('scripts/migrations/251-native-salary-pending.sql', 'utf8');
  assert.match(sql, /native_salary_proposal_v1\(ctx,e\)-'items'-'baseItems'/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.native_salary_pending_v1\(jsonb\) TO municontrol_actions_runtime_app;/);
  assert.match(readFileSync('api/internal-native-salary.js', 'utf8'), /q\.resource==='pending'/);
  assert.match(readFileSync('.vercelignore', 'utf8'), /^!scripts\/migrations\/251-native-salary-pending\.sql$/m);
});

test('bajas y reingresos entran en «Aprobar todo» y se aprueban con las mismas comprobaciones del legajo', async () => {
  const {LIFECYCLE_VERSION} = await import('../assets/native-employment-lifecycle-model.js');
  const {loadQuickApprovals, approveOne} = await import('../assets/approvals-quick.js');
  const {ID, CONTRACT} = await import('./fixtures/native-employee-synthetic.js');
  const baseVersion = 'b'.repeat(64), scopeVersion = 'd'.repeat(64), identityToken = 'e'.repeat(64);
  const subject = {contractId: CONTRACT, legajo: '5001', employeeName: 'PERSONA SINTÉTICA QA', identityToken, sourceCutoff: null, origin: 'MUNICONTROL', registrationId: ID, registeredAt: '2026-09-23T12:00:00Z'};
  const summary = {id: ID, status: 'pending', movement: 'terminate', date: '2026-10-01', reason: 'Motivo sintético QA', legalReference: 'Resolución QA', createdAt: '2026-11-06T12:00:00Z', authorLabel: 'preparador@example.invalid', baseVersion, canReview: true};
  const intervals = [{startDate: '2026-09-21', endDate: null}];
  const boot = {version: LIFECYCLE_VERSION, scopeVersion, subject, employment: {intervals, version: baseVersion, revision: 0, appliedAt: null, today: '2026-10-01', status: 'active'}, permissions: {canPropose: true, canReview: true}, proposals: [summary], historyTruncated: false};
  const proposal = {version: LIFECYCLE_VERSION, proposal: {...summary, contractId: CONTRACT, subject, before: {intervals}, after: {intervals: [{startDate: '2026-09-21', endDate: '2026-10-01'}]}, review: null}};
  const pending = {version: 'native-employment-lifecycle-pending.v1', proposals: [{...summary, contractId: CONTRACT, employeeName: 'PERSONA SINTÉTICA QA', legajo: '5001'}, {...summary, id: '33333333-3333-4333-8333-333333333333', canReview: false, contractId: CONTRACT, employeeName: 'OTRA', legajo: '9'}]};
  const posts = [], saved = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const reply = (status, body) => ({ok: status < 400, status, json: async () => body});
    if (init.method === 'POST') { posts.push({url, body: JSON.parse(init.body)}); return reply(201, {ok: true, data: {}}); }
    if (url.includes('internal-employment-lifecycle?resource=pending')) return reply(200, {ok: true, data: pending});
    if (url.includes('resource=bootstrap&contractId=')) return reply(200, {ok: true, data: boot});
    if (url.includes('resource=proposal&contractId=')) return reply(200, {ok: true, data: proposal});
    return reply(403, {ok: false, code: 'FORBIDDEN'});
  };
  try {
    const r = await loadQuickApprovals(['2026-11']);
    const rows = r.items.filter(x => x.kind === 'lifecycle');
    assert.equal(rows.length, 2); assert.equal(rows[0].canApprove, true); assert.equal(rows[1].canApprove, false);
    assert.equal(rows[0].label, 'Baja de PERSONA SINTÉTICA QA, legajo 5001 desde el 01/10/2026 · Motivo sintético QA');
    await approveOne(rows[0]);
    assert.equal(posts.length, 1); assert.equal(posts[0].url, '/api/internal-employment-lifecycle');
    assert.equal(posts[0].body.operation, 'review');
    assert.deepEqual({...posts[0].body.payload, reason: undefined}, {contractId: CONTRACT, proposalId: ID, scopeVersion, decision: 'approve', reason: undefined});
    // Si el legajo cambió desde que se preparó la baja (p. ej. se anuló el alta), no se aprueba: se avisa y se puede descartar.
    boot.employment = {...boot.employment, version: 'f'.repeat(64)};
    await assert.rejects(approveOne(rows[0]), e => e.code === 'LIFECYCLE_STALE'); assert.equal(posts.length, 1);
    const again = (await loadQuickApprovals(['2026-11'])).items.filter(x => x.kind === 'lifecycle');
    assert.equal(again[0].stale, true); assert.match(again[0].message, /ya no aplica/); assert.equal(again[1].stale, undefined, 'lo que esta cuenta no decide no se consulta');
    await approveOne({...again[0], decision: 'reject'});
    assert.equal(posts.length, 2); assert.equal(posts[1].body.payload.decision, 'reject'); assert.match(posts[1].body.payload.reason, /ya no aplica/);
  } finally { globalThis.fetch = saved; }
});

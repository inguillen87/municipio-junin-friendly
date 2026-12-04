// «Bajas y altas desde GRH» (311). Datos sintéticos; ningún valor real.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GrhDumpReader, compareRoster, buildPrepareBody, syncPrepareInput, syncReviewInput, dayLabel, monthLabel, instantLabel, addDays, readLegajoCsv,
 validateSyncRoster, validateSyncPending, itemLabel, reasonText} from '../assets/grh-roster-sync-model.js';
import {employmentSyncOperation, employmentSyncError} from '../lib/internal-employment-sync.js';
import {createEmploymentSyncHandler} from '../api/internal-employment-sync.js';
import {grhSyncBatches, APPROVAL_SOURCES} from '../assets/approvals-inbox-model.js';
import {menuShortcuts} from '../assets/work-area-model.js';
import {principal as basePrincipal, session} from './fixtures/native-employee-synthetic.js';

import {C, DUMP, ROSTER} from './fixtures/grh-roster-sync-synthetic.js';
const read = (size = 7) => { const r = new GrhDumpReader(); for (let i = 0; i < DUMP.length; i += size) r.push(DUMP.slice(i, i + size)); return r.finish(); };

test('fechas dd/mm/aaaa y meses mm/aaaa sin depender del idioma del navegador', () => {
 assert.equal(dayLabel('2026-11-29'), '29/11/2026'); assert.equal(monthLabel('2025-01'), '01/2025'); assert.equal(dayLabel('2026-02-30'), '');
 assert.equal(addDays('2025-01-01', -1), '2024-12-31'); assert.match(instantLabel('2026-12-03T15:04:00Z'), /^03\/12\/2026 12:04$/);
 assert.equal(reasonText('egress', {backupDate: '2026-11-29'}), 'Egreso registrado en GRH (respaldo 29/11/2026)');
 assert.equal(reasonText('none', {backupDate: '2026-11-29', since: '2025-01'}), 'Sin liquidaciones en GRH desde 01/2025 (respaldo 29/11/2026)');
});

test('el lector del respaldo toma legajo, egreso y meses liquidados aunque los pedazos corten en cualquier lugar', () => {
 for (const size of [1, 7, 64, 100000]) {
  const g = read(size);
  assert.equal(g.rows.legajo, 8); assert.equal(g.rows.calculo, 8); assert.equal(g.completedOn, '2026-11-29');
  assert.deepEqual(g.legajos.get('7:1001'), {egress: '2026-11-01', start: '2015-03-01'}); assert.equal(g.legajos.get('7:1002').egress, null);
  assert.equal(g.firstMonth, '2024-01'); assert.equal(g.lastMonth, '2027-07');
 }
});

test('la comparación arma (a) bajas por egreso, bajas sin liquidación, correcciones de alta, avisos y altas faltantes', () => {
 const c = compareRoster(ROSTER, read(), {});
 assert.equal(c.backupDate, '2026-11-29'); assert.equal(c.lastMonth, '2026-11', 'un mes posterior al respaldo no cuenta como último mes');
 assert.deepEqual(c.terminate.map(x => [x.legajo, x.date]), [['1001', '2026-10-31']]);
 assert.deepEqual(c.stale.map(x => [x.legajo, x.date, x.since]), [['1004', '2025-06-30', '2025-07']]);
 assert.deepEqual(c.none.map(x => [x.legajo, x.since]), [['1003', '2024-01']], 'una liquidación que no es mensual no cuenta');
 assert.deepEqual(c.recent.map(x => [x.legajo, x.lastPaid]), [['1005', '2026-10']]);
 assert.deepEqual(c.missing.map(x => x.legajo), ['1007']);
 assert.deepEqual(c.blocked.map(x => [x.legajo, x.why]).sort(), [['1006', 'before-start'], ['1008', 'absent']]);
 assert.equal(c.counts.terminate + c.counts.stale + c.counts.none, 3);
});

test('«Preparar todo» envía sólo legajo, fecha y motivo; nada de texto libre ni nombres', () => {
 const c = compareRoster(ROSTER, read(), {}), body = buildPrepareBody(c, new Set(['1001', '1003', '1004']));
 assert.deepEqual(body, {version: 'native-employment-sync.v1', backupDate: '2026-11-29', firstMonth: '2024-01', items: [
  {legajo: '1001', basis: 'egress', date: '2026-10-31', since: null}, {legajo: '1004', basis: 'stale', date: '2025-06-30', since: '2025-07'}, {legajo: '1003', basis: 'none', date: null, since: '2024-01'}]});
 assert.doesNotMatch(JSON.stringify(body), /PERSONA|contractId|reason/);
 assert.equal(buildPrepareBody(c, new Set(['1001'])).items.length, 1, 'lo destildado no se envía');
 assert.throws(() => syncPrepareInput({...body, items: [{...body.items[0], reason: 'texto libre'}]}), /inválido/);
 assert.throws(() => syncPrepareInput({...body, items: [body.items[0], body.items[0]]}), /repetido/);
 assert.throws(() => syncPrepareInput({...body, items: [{...body.items[1], since: '2025-08'}]}));
 assert.throws(() => syncPrepareInput({...body, items: [{...body.items[2], since: '2025-01'}]}));
 assert.throws(() => syncReviewInput({version: 'native-employment-sync.v1', batchId: C(1), decision: 'approve', extra: 1}));
});

test('la planilla CSV de legajos sólo prepara bajas por egreso', () => {
 const g = readLegajoCsv('LEGA_12;FEGR_12;FING_12\n1001;01/11/2026;01/03/2015\n1002;;01/03/2015\n', 7);
 const c = compareRoster(ROSTER, {...g, completedOn: '2026-11-29'}, {});
 assert.deepEqual(c.terminate.map(x => x.date), ['2026-10-31']); assert.equal(c.none.length + c.stale.length + c.recent.length, 0);
 assert.throws(() => readLegajoCsv('LEGAJO;EGRESO\n1;2\n', 7), /LEGA_12/);
});

test('textos de los movimientos con fechas dd/mm/aaaa', () => {
 assert.equal(itemLabel({kind: 'terminate', basis: 'egress', date: '2026-10-31', egress: '2026-11-01'}), 'Baja · último día 31/10/2026 (egreso en GRH 01/11/2026)');
 assert.equal(itemLabel({kind: 'void', basis: 'none', since: '2025-01'}), 'Corregir alta histórica · sin liquidaciones en GRH desde 01/2025');
 assert.match(itemLabel({kind: 'terminate', basis: 'none', date: '2024-12-31', since: '2025-01'}), /31\/12\/2024.*cálculo propio/);
});

const principal = caps => ({...basePrincipal, tenant: {...basePrincipal.tenant, effectiveCapabilities: caps}});
const roster = {version: 'native-employment-sync-roster.v1', today: '2026-12-03', sourceCompanyId: 7, rows: ROSTER.rows, permissions: {canPrepare: true, prepareBlocked: null, canReview: false}};
const prepared = {version: 'native-employment-sync.v1', operation: 'prepare', batchId: C(90), status: 'pending', terminate: 2, void: 1, fallback: 0, skipped: [], replayed: false};
const reviewed = {version: 'native-employment-sync.v1', operation: 'review', batchId: C(90), status: 'approved', applied: 3, notApplied: 0, alreadyDecided: 0, results: [], replayed: false};
const KEY = '11111111-1111-4111-8111-111111111111';

test('la biblioteca llama a las funciones 311 y valida las respuestas', async () => {
 const calls = [], sql = r => ({async query(q, v) { calls.push({q, v}); return [{result: r}]; }});
 assert.equal((await employmentSyncOperation(sql(roster), principal(['workforce.employee.read']), session, 'roster')).rows.length, 7);
 assert.match(calls[0].q, /native_employment_sync_roster_v1/);
 const body = buildPrepareBody(compareRoster(ROSTER, read(), {}), null);
 await employmentSyncOperation(sql(prepared), principal([]), session, 'prepare', {body, key: KEY});
 assert.match(calls[1].q, /native_employment_sync_prepare_v1/); assert.deepEqual(JSON.parse(calls[1].v[1]), body); assert.equal(calls[1].v[2], KEY);
 await employmentSyncOperation(sql(reviewed), principal([]), session, 'review', {body: {version: 'native-employment-sync.v1', batchId: C(90), decision: 'approve'}, key: KEY});
 await assert.rejects(employmentSyncOperation(sql({...reviewed, status: 'rejected'}), principal([]), session, 'review', {body: {version: 'native-employment-sync.v1', batchId: C(90), decision: 'approve'}, key: KEY}), e => e.status === 503);
 await assert.rejects(employmentSyncOperation(sql(prepared), principal([]), session, 'prepare', {body, key: 'x'}), e => e.status === 428);
 await assert.rejects(employmentSyncOperation(sql({...roster, extra: 1}), principal([]), session, 'roster'), e => e.status === 503);
 assert.equal(employmentSyncError({message: 'NATIVE_EMPLOYMENT_SYNC_MAKER_CHECKER_REQUIRED'}).status, 403);
 assert.equal(employmentSyncError({message: 'NATIVE_EMPLOYMENT_SYNC_EMPLOYMENT_REQUIRED'}).code, 'NATIVE_EMPLOYMENT_SYNC_EMPLOYMENT_REQUIRED');
 assert.equal(employmentSyncError({message: 'NATIVE_EMPLOYMENT_SYNC_PENDING_EXISTS'}).status, 409);
});

const response = () => ({headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(v) { this.payload = v; return this; }});
function handler(caps, result) {
 const calls = [];
 const h = createEmploymentSyncHandler({env: {INTERNAL_APP_ORIGIN: 'https://municipio.example'}, sessionFor: () => session,
  requireAccess: async () => ({mode: 'managed', principal: principal(caps)}), getSql: async () => ({async query(q, v) { calls.push(q); return [{result}]; }})});
 return {h, calls};
}
const post = (operation, payload) => ({method: 'POST', url: '/api/internal-employment-sync', query: {}, headers: {origin: 'https://municipio.example', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json', 'idempotency-key': KEY}, body: JSON.stringify({operation, payload})});

test('API: lectura del padrón, permisos por operación y consultas ambiguas', async () => {
 let {h, calls} = handler(['workforce.employee.read'], roster), res = response();
 await h({method: 'GET', url: '/api/internal-employment-sync?resource=roster', query: {resource: 'roster'}, headers: {}}, res);
 assert.equal(res.statusCode, 200); assert.equal(res.payload.data.sourceCompanyId, 7); assert.match(res.headers['Cache-Control'], /no-store/);
 res = response(); await h({method: 'GET', url: '/api/internal-employment-sync?resource=roster&x=1', query: {resource: 'roster', x: '1'}, headers: {}}, res); assert.equal(res.statusCode, 400);
 const body = buildPrepareBody(compareRoster(ROSTER, read(), {}), null);
 res = response(); await h(post('prepare', body), res); assert.equal(res.statusCode, 403, 'sin «Proponer cambios de legajo» no prepara');
 ({h, calls} = handler(['workforce.employee.read', 'employee.record.propose'], prepared)); res = response(); await h(post('prepare', body), res);
 assert.equal(res.statusCode, 201); assert.match(calls[0], /native_employment_sync_prepare_v1/);
 res = response(); await h(post('review', {version: 'native-employment-sync.v1', batchId: C(90), decision: 'approve'}), res); assert.equal(res.statusCode, 403, 'sin «Aprobar cambios de legajo» no aprueba');
});

test('Aprobaciones lista el lote con su resumen y el atajo del buscador lo encuentra', () => {
 const batch = {id: C(90), backupDate: '2026-11-29', firstMonth: '2024-01', createdAt: '2026-12-03T12:00:00Z', authorLabel: 'Responsable sintético', status: 'pending', decision: null, skipped: [], canReview: true,
  items: [{legajo: '1001', contractId: C(1), basis: 'egress', kind: 'terminate', date: '2026-10-31', since: null, fallback: false, proposalId: C(91), employeeName: 'X', status: 'pending'},
   {legajo: '1003', contractId: C(3), basis: 'none', kind: 'void', date: null, since: '2024-01', fallback: false, proposalId: C(92), employeeName: 'Y', status: 'pending'}]};
 validateSyncPending({version: 'native-employment-sync-pending.v1', batches: [batch]});
 const s = grhSyncBatches({data: {batches: [batch]}});
 assert.equal(s.count, 1); assert.equal(s.reviewable, 1); assert.equal(s.items[0].what, 'Respaldo de GRH del 29/11/2026 · 1 baja · 1 corrección de alta');
 const source = APPROVAL_SOURCES.find(x => x.key === 'grh-sync'); assert.deepEqual(source.caps, ['workforce.employee.read', 'employee.record.approve']); assert.equal(source.url(), '/api/internal-employment-sync?resource=pending');
 for (const q of ['bajas', 'sincronizar grh']) assert.equal(menuShortcuts(q)[0].href, '/personal?sincronizar=grh#legajos', q);
 validateSyncRoster(roster);
});

test('migración 311: sólo objetos nuevos, guarda de reinstalación, registrada y sin BEGIN/COMMIT', () => {
 const sql = readFileSync('scripts/migrations/311-employment-sync-grh-batch.sql', 'utf8'), code = sql.replace(/--[^\n]*/g, '');
 assert.match(code, /M311_ALREADY_INSTALLED/); assert.doesNotMatch(code, /^\s*(BEGIN|COMMIT)\s*;/mi);
 assert.deepEqual([...code.matchAll(/CREATE (?:OR REPLACE )?FUNCTION public\.([a-z_0-9]+)/g)].map(m => m[1]).filter(n => !n.startsWith('native_employment_sync_')), [], 'no reemplaza funciones existentes');
 assert.doesNotMatch(code, /ALTER TABLE public\.(?!native_employment_sync_)/, 'no altera tablas existentes');
 assert.doesNotMatch(code, /own_single_operator/, 'el lote no usa la excepción de operador único');
 assert.match(code, /b\.actor_membership_id=\(c->>'membershipId'\)::uuid OR b\.actor_email=c->>'actorEmail' OR b\.actor_person_id=\(c->>'actorPersonId'\)::uuid/);
 const comp = readFileSync('tests/install-composition.test.js', 'utf8');
 assert.equal(comp.split("'scripts/migrations/311-employment-sync-grh-batch.sql'").length - 1, 2, 'registrada en los dos arreglos');
});

test('«Aprobar todo»: el lote es un renglón, sus bajas no se repiten sueltas y se aprueba con una sola decisión', async () => {
 const {loadQuickApprovals, approveOne} = await import('../assets/approvals-quick.js');
 const item = (n, kind) => ({legajo: String(1000 + n), contractId: C(n), basis: kind === 'void' ? 'none' : 'egress', kind, date: kind === 'void' ? null : '2026-10-31', since: kind === 'void' ? '2024-01' : null, fallback: false, proposalId: C(90 + n), employeeName: 'X', status: 'pending'});
 const batch = {id: C(90), backupDate: '2026-11-29', firstMonth: '2024-01', createdAt: '2026-12-03T12:00:00Z', authorLabel: 'Responsable sintético', status: 'pending', decision: null, skipped: [], canReview: true, items: [item(1, 'terminate'), item(3, 'void')]};
 const lifecycle = {version: 'native-employment-lifecycle-pending.v1', proposals: [{id: C(91), contractId: C(1), movement: 'terminate', date: '2026-10-31', status: 'pending', reason: 'Egreso registrado en GRH (respaldo 29/11/2026)', legalReference: 'Respaldo GRH 29/11/2026', createdAt: '2026-12-03T12:00:00Z', authorLabel: 'Responsable sintético', baseVersion: 'b'.repeat(64), canReview: false, employeeName: 'X', legajo: '1001'}]};
 const posts = [], saved = globalThis.fetch;
 globalThis.fetch = async (url, init = {}) => {
  const reply = (status, body) => ({ok: status < 400, status, json: async () => body});
  if (init.method === 'POST') { posts.push({url, body: JSON.parse(init.body)}); return reply(201, {ok: true, data: {...reviewed}}); }
  if (url.includes('internal-employment-sync?resource=pending')) return reply(200, {ok: true, data: {version: 'native-employment-sync-pending.v1', batches: [batch]}});
  if (url.includes('internal-employment-lifecycle?resource=pending')) return reply(200, {ok: true, data: lifecycle});
  return reply(403, {ok: false, code: 'FORBIDDEN'});
 };
 try {
  const r = await loadQuickApprovals(['2026-11']);
  assert.equal(r.items.filter(x => x.kind === 'lifecycle').length, 0, 'la baja del lote no aparece suelta');
  const row = r.items.find(x => x.kind === 'grhSync');
  assert.equal(row.label, 'Bajas y altas desde GRH (respaldo del 29/11/2026) · 1 baja · 1 corrección de alta · preparó Responsable sintético'); assert.equal(row.canApprove, true);
  await approveOne(row);
  assert.deepEqual(posts.map(p => [p.url, p.body]), [['/api/internal-employment-sync', {operation: 'review', payload: {version: 'native-employment-sync.v1', batchId: C(90), decision: 'approve'}}]]);
 } finally { globalThis.fetch = saved; }
});

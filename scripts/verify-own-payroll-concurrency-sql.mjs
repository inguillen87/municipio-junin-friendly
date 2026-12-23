// Disposable loopback multi-user concurrency QA on committed PostgreSQL.
// Verifies real advisory-lock contention (own_run_lock_v1) across two
// independent connections using actual liquidation and close HTTP handlers.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { qaLiteral as q } from './lib/own-payroll-durable-qa.mjs';
import { createOwnPayrollPsqlQa } from './lib/own-payroll-psql-qa.mjs';
import { buildOwnNoveltyQa } from './lib/own-novelties-qa.mjs';
import { ownRunOperation } from '../lib/internal-own-payroll-run.js';
import { ownLiquidationOperation, OWN_LIQ_REVIEW } from '../lib/internal-own-payroll-liquidation.js';
import { OWN_CLOSE_NOMINAL, OWN_CLOSE_WRITE } from '../lib/internal-own-payroll-close.js';
import { createOwnLiquidationHandler } from '../api/internal-own-payroll-liquidation.js';
import { createOwnCloseHandler } from '../api/internal-own-payroll-close.js';

const root = path.resolve(import.meta.dirname, '..');
const opts = {};
for (const a of process.argv.slice(2)) {
  const m = /^--(major|psql|output)=(.+)$/.exec(a);
  assert.ok(m);
  assert.equal(opts[m[1]], undefined);
  opts[m[1]] = m[2];
}
const major = Number(opts.major);
assert.ok([17, 18].includes(major));
const output = path.resolve(opts.output);
assert.ok(output.startsWith(path.join(root, 'verification') + path.sep) && !fs.existsSync(output));

const qa = buildOwnNoveltyQa(major);
const db = createOwnPayrollPsqlQa({ executable: opts.psql, major, port: 55400 + major, schema: qa.schema, pins: qa.pins });
const execute = promisify(execFile);
const j = v => q(JSON.stringify(v)) + '::jsonb';
let seeded = false;
let checks = 0;
let report;
const check = (v, label) => { assert.ok(v, label); checks++; };
const cuil = dni => {
  const start = '20' + dni, weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const sum = [...start].reduce((v, n, i) => v + Number(n) * weights[i], 0);
  const r = 11 - sum % 11;
  return start + (r === 11 ? 0 : r === 10 ? 9 : r);
};

const principal = key => ({
  user: { id: qa.actors[key].actorPersonId, email: qa.actors[key].actorEmail },
  tenant: {
    source: 'membership',
    id: qa.actors[key].tenantId,
    membershipId: qa.actors[key].membershipId,
    sourceBindingId: qa.actors[key].sourceBindingId,
    effectiveCapabilities: key === 'checker' ? [...new Set([...OWN_LIQ_REVIEW, ...OWN_CLOSE_NOMINAL, ...OWN_CLOSE_WRITE])] : ['payroll.calculation.nominal.read', 'payroll.novelty.read', 'payroll.novelty.nominal.read', 'payroll.novelty.export', 'payroll.calculation.prepare']
  }
});
const session = key => ({
  email: qa.actors[key].actorEmail,
  id: qa.actors[key].actorSessionId,
  version: qa.actors[key].actorSessionVersion,
  releaseSha: qa.actors[key].releaseSha
});

function createSqlTransport(attempts) {
  return {
    query: async (query, values) => {
      assert.match(query, /^SELECT public\.(own_run_(?:bootstrap|attempt|capture|complete)|own_liquidation_(?:bootstrap|detail|detail_full|states|attempt|command)|own_close_(?:detail|detail_full|detail_run|group|group_full|attempt|attempt_full|command|command_full|report_census))_v1\(/);
      const sql = query.replaceAll('public.', qa.schema + '.').replace(/\$(\d+)/g, (_, n) => {
        assert.ok(Number(n) > 0 && Number(n) <= values.length);
        return q(values[Number(n) - 1]);
      });
      const rec = { query: query.slice(0, 80), ok: false };
      attempts.push(rec);
      const res = await db.run(sql, true);
      rec.ok = true;
      return [{ result: res }];
    }
  };
}

function holdRunLock(seconds = 0.75) {
  const sql = `BEGIN ISOLATION LEVEL READ COMMITTED;\nSET LOCAL search_path=${qa.schema},pg_catalog,public,pg_temp;\nSELECT ${qa.schema}.own_run_lock_v1(${qa.schema}.own_run_context_v1(${j(qa.actors.maker)},false,false));\nSELECT 'LOCK_ACQUIRED';\nSELECT pg_sleep(${seconds});\nCOMMIT;\n`;
  const child = spawn(opts.psql, [...db.args, '-f', '-'], { windowsHide: true, env: { ...process.env, PGCLIENTENCODING: 'UTF8' } });
  let out = '';
  let err = '';
  const acquired = new Promise((resolve, reject) => {
    child.stdout.on('data', chunk => {
      out += chunk.toString('utf8');
      if (out.includes('LOCK_ACQUIRED')) resolve();
    });
    child.stderr.on('data', chunk => { err += chunk.toString('utf8'); });
    child.on('error', reject);
    child.on('exit', code => {
      if (!out.includes('LOCK_ACQUIRED')) reject(Error('Lock holder exited early: ' + code + ' ' + err));
    });
  });
  const done = new Promise((resolve, reject) => {
    child.on('exit', code => code === 0 ? resolve() : reject(Error('Lock holder failed: ' + code + ' ' + err)));
  });
  child.stdin.end(sql, 'utf8');
  return { acquired, done };
}

const mockRes = () => ({
  headers: {},
  setHeader(k, v) { this.headers[k] = v; },
  status(n) { this.statusCode = n; return this; },
  json(v) { this.value = v; return this; }
});

try {
  const seed = output.replace(/\.json$/, '-seed.sql');
  fs.writeFileSync(seed, qa.sql, { flag: 'wx' });
  await execute(opts.psql, [...db.args, '-f', seed], { timeout: 90000, maxBuffer: 5 * 1024 * 1024, windowsHide: true });
  seeded = true;
  await db.run('INSERT INTO capabilities SELECT ' + q(qa.ids.checker) + "::uuid,c FROM unnest(ARRAY['payroll.novelty.read','payroll.novelty.nominal.read','payroll.novelty.export']) c ON CONFLICT DO NOTHING");

  for (const n of [61, 62]) {
    const dni = '990000' + n;
    const draft = {
      agreementCode: '1', birthDate: '1990-01-01', categoryCode: '1', cuil: cuil(dni), dni,
      fullName: 'Concurrencia sintética ' + n, jobTitle: 'Administración QA', legajo: '190' + n,
      legalReference: 'Resolución sintética QA', organizationId: '10', sectorCode: '20', sexCode: 'X',
      startDate: '2026-10-01', jurisdictionCode: '42'
    };
    await db.run('SELECT native_employee_create_v1(' + j(qa.actors.maker) + ',' + j(draft) + ',native_employee_catalog_v1(native_employee_context_v1(' + j(qa.actors.maker) + "))->>'version',gen_random_uuid())");
  }

  const setupAttempts = [];
  const setupSql = createSqlTransport(setupAttempts);
  const period = await db.run("SELECT to_jsonb(greatest('2026-10',to_char(clock_timestamp() AT TIME ZONE 'America/Argentina/Mendoza','YYYY-MM')))");
  const runBoot = await ownRunOperation(setupSql, principal('maker'), session('maker'), 'bootstrap');
  const command = {
    period, liquidationType: 'monthly', selection: { kind: 'all', values: [] },
    scopeVersion: runBoot.scopeVersion, programVersion: runBoot.programVersion, populationDomain: 'native_registered'
  };
  const calculated = await ownRunOperation(setupSql, principal('maker'), session('maker'), 'calculate', { body: command, key: randomUUID() });
  const liqDetail = await ownLiquidationOperation(setupSql, principal('checker'), session('checker'), 'detail', { id: calculated.id });
  await ownLiquidationOperation(setupSql, principal('checker'), session('checker'), 'command', {
    key: randomUUID(),
    body: {
      runId: liqDetail.id, resultSha256: liqDetail.capture.saved.resultSha256,
      scopeVersion: liqDetail.scopeVersion, stateVersion: liqDetail.stateVersion,
      command: 'confirm', selection: { kind: 'all', values: [] },
      reason: 'Confirmación sintética para ensayo de concurrencia multiusuario', reviewConfirmed: true
    }
  });

  // 1) Concurrent GET liquidation detail while another connection holds own_run_lock_v1.
  const liqAttempts = [];
  const liqHandler = createOwnLiquidationHandler({
    env: { INTERNAL_APP_ORIGIN: 'https://municipio.example' },
    requireAccess: async () => ({ mode: 'managed', principal: principal('checker') }),
    sessionFor: () => session('checker'),
    getSql: async () => createSqlTransport(liqAttempts)
  });
  const lock1 = holdRunLock(0.75);
  await lock1.acquired;
  const liqReq = {
    method: 'GET',
    url: '/api/internal-own-payroll-liquidation?resource=detail&id=' + calculated.id,
    query: { resource: 'detail', id: calculated.id },
    headers: {}
  };
  const liqRes = mockRes();
  await liqHandler(liqReq, liqRes);
  await lock1.done;
  check(liqRes.statusCode === 200 && liqRes.value?.ok === true && liqRes.value?.data?.id === calculated.id, 'concurrent GET liquidation detail recovers after lock release');
  check(liqAttempts.length === 2 && liqAttempts[0].ok === false && liqAttempts[1].ok === true, 'liquidation detail observed real OWN_RUN_BUSY then succeeded on second attempt');

  // 2) Concurrent GET close detail while another connection holds own_run_lock_v1.
  const closeAttempts = [];
  const closeHandler = createOwnCloseHandler({
    env: { INTERNAL_APP_ORIGIN: 'https://municipio.example' },
    requireAccess: async () => ({ mode: 'managed', principal: principal('checker') }),
    sessionFor: () => session('checker'),
    getSql: async () => createSqlTransport(closeAttempts)
  });
  const lock2 = holdRunLock(0.75);
  await lock2.acquired;
  const closeReq = {
    method: 'GET',
    url: '/api/internal-own-payroll-close?resource=detail&period=' + period + '&liquidationType=monthly',
    query: { resource: 'detail', period, liquidationType: 'monthly' },
    headers: {}
  };
  const closeRes = mockRes();
  await closeHandler(closeReq, closeRes);
  await lock2.done;
  check(closeRes.statusCode === 200 && closeRes.value?.ok === true && closeRes.value?.data?.period === period, 'concurrent GET close detail recovers after lock release');
  check(closeAttempts.length === 2 && closeAttempts[0].ok === false && closeAttempts[1].ok === true, 'close detail observed real OWN_RUN_BUSY then succeeded on second attempt');

  // 3) Concurrent POST command must never auto-retry: returns 409 OWN_LIQ_BUSY with 1 attempt and zero DB rows.
  const liqEventsBefore = await db.run('SELECT to_jsonb(count(*)) FROM own_payroll_liquidation_event');
  const writeAttempts = [];
  const writeHandler = createOwnLiquidationHandler({
    env: { INTERNAL_APP_ORIGIN: 'https://municipio.example' },
    requireAccess: async () => ({ mode: 'managed', principal: principal('checker') }),
    sessionFor: () => session('checker'),
    getSql: async () => createSqlTransport(writeAttempts)
  });
  const lock3 = holdRunLock(0.75);
  await lock3.acquired;
  const postReq = {
    method: 'POST',
    url: '/api/internal-own-payroll-liquidation',
    query: {},
    headers: { origin: 'https://municipio.example', 'content-type': 'application/json', 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      operation: 'command',
      payload: {
        runId: liqDetail.id, resultSha256: liqDetail.capture.saved.resultSha256,
        scopeVersion: liqDetail.scopeVersion, stateVersion: liqDetail.stateVersion,
        command: 'annul', selection: { kind: 'all', values: [] },
        reason: 'Intento concurrente que nunca debe reintentarse solo', reviewConfirmed: true
      }
    })
  };
  const postRes = mockRes();
  await writeHandler(postReq, postRes);
  await lock3.done;
  const liqEventsAfterBlocked = await db.run('SELECT to_jsonb(count(*)) FROM own_payroll_liquidation_event');
  check(postRes.statusCode === 409 && postRes.value?.code === 'OWN_LIQ_BUSY', 'concurrent POST returns 409 OWN_LIQ_BUSY');
  check(writeAttempts.length === 1 && writeAttempts[0].ok === false && liqEventsAfterBlocked === liqEventsBefore, 'concurrent POST never retries write and persists zero liquidation events');

  // 4) Concurrent POST close command must never auto-retry; explicit post-lock retry + replay writes once.
  const closeEventsBefore = await db.run('SELECT to_jsonb(count(*)) FROM own_payroll_close_event');
  const closeWriteAttempts = [];
  const closeWriteHandler = createOwnCloseHandler({
    env: { INTERNAL_APP_ORIGIN: 'https://municipio.example' },
    requireAccess: async () => ({ mode: 'managed', principal: principal('checker') }),
    sessionFor: () => session('checker'),
    getSql: async () => createSqlTransport(closeWriteAttempts)
  });
  const lock4 = holdRunLock(0.75);
  await lock4.acquired;
  const closeKey = randomUUID();
  const closeBody = JSON.stringify({
    operation: 'command',
    payload: {
      period, liquidationType: 'monthly',
      scopeVersion: closeRes.value.data.scopeVersion,
      stateVersion: closeRes.value.data.stateVersion,
      selection: { kind: 'all', values: [] },
      command: 'close', groupId: null,
      reason: 'Intento concurrente de cierre que nunca debe reintentarse solo',
      reviewConfirmed: true
    }
  });
  const makeClosePostReq = () => ({
    method: 'POST',
    url: '/api/internal-own-payroll-close',
    query: {},
    headers: { origin: 'https://municipio.example', 'content-type': 'application/json', 'idempotency-key': closeKey },
    body: closeBody
  });
  const closePostRes = mockRes();
  await closeWriteHandler(makeClosePostReq(), closePostRes);
  await lock4.done;
  const closeEventsAfterBlocked = await db.run('SELECT to_jsonb(count(*)) FROM own_payroll_close_event');
  check(closePostRes.statusCode === 409 && closePostRes.value?.code === 'OWN_CLOSE_BUSY', 'concurrent close POST returns 409 OWN_CLOSE_BUSY');
  check(closeWriteAttempts.length === 1 && closeWriteAttempts[0].ok === false && closeEventsAfterBlocked === closeEventsBefore, 'concurrent close POST never retries write and persists zero close events');

  const closeRetryRes = mockRes();
  await closeWriteHandler(makeClosePostReq(), closeRetryRes);
  const closeEventsAfterRetry = await db.run('SELECT to_jsonb(count(*)) FROM own_payroll_close_event');
  const closeReplayRes = mockRes();
  await closeWriteHandler(makeClosePostReq(), closeReplayRes);
  const closeEventsAfterReplay = await db.run('SELECT to_jsonb(count(*)) FROM own_payroll_close_event');
  check(
    closeRetryRes.statusCode === 201 && closeRetryRes.value?.ok === true &&
    closeReplayRes.statusCode === 200 && closeReplayRes.headers['Idempotency-Replayed'] === 'true' &&
    closeEventsAfterRetry === closeEventsBefore + 1 && closeEventsAfterReplay === closeEventsBefore + 1,
    'explicit post-lock close retry + replay writes exactly once with the same idempotency key'
  );

  // 5) Concurrent GET liquidation detail aborts on session/scope change during lock wait before a second SQL call.
  const scopeChangeAttempts = [];
  let scopeAuthCount = 0;
  const scopeChangeHandler = createOwnLiquidationHandler({
    env: { INTERNAL_APP_ORIGIN: 'https://municipio.example' },
    requireAccess: async () => { scopeAuthCount++; return { mode: 'managed', principal: principal('checker') }; },
    sessionFor: () => scopeAuthCount > 1 ? { ...session('checker'), id: randomUUID() } : session('checker'),
    getSql: async () => createSqlTransport(scopeChangeAttempts)
  });
  const lock5 = holdRunLock(0.75);
  await lock5.acquired;
  const scopeRes = mockRes();
  await scopeChangeHandler({
    method: 'GET',
    url: '/api/internal-own-payroll-liquidation?resource=detail&id=' + calculated.id,
    query: { resource: 'detail', id: calculated.id },
    headers: {}
  }, scopeRes);
  await lock5.done;
  check(scopeRes.statusCode === 409 && scopeRes.value?.code === 'OWN_LIQ_SCOPE_CHANGED', 'concurrent GET liquidation fails with OWN_LIQ_SCOPE_CHANGED when session changes during lock wait');
  check(scopeChangeAttempts.length === 1 && scopeChangeAttempts[0].ok === false, 'scope change blocks second SQL read after real PG17 OWN_RUN_BUSY');

  // 6) Concurrent GET close detail aborts on session/scope change during lock wait before a second SQL call.
  const closeScopeChangeAttempts = [];
  let closeScopeAuthCount = 0;
  const closeScopeChangeHandler = createOwnCloseHandler({
    env: { INTERNAL_APP_ORIGIN: 'https://municipio.example' },
    requireAccess: async () => { closeScopeAuthCount++; return { mode: 'managed', principal: principal('checker') }; },
    sessionFor: () => closeScopeAuthCount > 1 ? { ...session('checker'), id: randomUUID() } : session('checker'),
    getSql: async () => createSqlTransport(closeScopeChangeAttempts)
  });
  const lock6 = holdRunLock(0.75);
  await lock6.acquired;
  const closeScopeRes = mockRes();
  await closeScopeChangeHandler({
    method: 'GET',
    url: '/api/internal-own-payroll-close?resource=detail&period=' + period + '&liquidationType=monthly',
    query: { resource: 'detail', period, liquidationType: 'monthly' },
    headers: {}
  }, closeScopeRes);
  await lock6.done;
  check(closeScopeRes.statusCode === 409 && closeScopeRes.value?.code === 'OWN_CLOSE_SCOPE_CHANGED', 'concurrent GET close fails with OWN_CLOSE_SCOPE_CHANGED when session changes during lock wait');
  check(closeScopeChangeAttempts.length === 1 && closeScopeChangeAttempts[0].ok === false, 'close scope change blocks second SQL read after real PG17 OWN_RUN_BUSY');

  report = {
    ok: true,
    major,
    period,
    checksPassed: checks,
    independentConnections: db.connections.length,
    distinctConnections: new Set(db.connections).size,
    liquidationReadAttempts: liqAttempts.length,
    closeReadAttempts: closeAttempts.length,
    writeAttempts: writeAttempts.length,
    closeWriteAttempts: closeWriteAttempts.length,
    scopeChangeReadAttempts: scopeChangeAttempts.length,
    closeScopeChangeReadAttempts: closeScopeChangeAttempts.length,
    liqEventsUnchangedWhileBlocked: liqEventsAfterBlocked === liqEventsBefore,
    closeEventsUnchangedWhileBlocked: closeEventsAfterBlocked === closeEventsBefore,
    postLockCloseSingleWriteVerified: closeEventsAfterRetry === closeEventsBefore + 1 && closeEventsAfterReplay === closeEventsBefore + 1,
    source: 'synthetic_disposable_loopback',
    municipalWrites: false
  };
} catch (e) {
  report = {
    ok: false,
    major,
    checksPassed: checks,
    error: e.message.slice(0, 500),
    stack: e.stack?.split('\n').slice(0, 5)
  };
  process.exitCode = 1;
} finally {
  if (seeded) {
    await db.run('DROP SCHEMA ' + qa.schema + ' CASCADE');
    if (report) report.qaSchemaRemoved = true;
  }
  fs.writeFileSync(output, JSON.stringify(report, null, 2), { flag: 'wx' });
  console.log(JSON.stringify(report));
}

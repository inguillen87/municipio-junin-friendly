import test from 'node:test';
import assert from 'node:assert/strict';
import { busyRetrySql, isBusyError } from '../lib/busy-read-retry.js';

test('busy and lock collisions are recognised; business errors are not', () => {
  for (const message of ['NATIVE_SALARY_BUSY', 'raise OWN_RUN_BUSY', 'OWN_PROGRAM_BUSY at line 3', 'canceling statement: lock_not_available']) assert.equal(isBusyError({ message }), true, message);
  assert.equal(isBusyError({ code: '55P03', message: 'x' }), true);
  for (const message of ['OWN_PROGRAM_FORBIDDEN', 'ACTION_SESSION_INVALID', 'BUSYNESS', 'busy']) assert.equal(isBusyError({ message }), false, message);
});

test('a read retries a collision with backoff and returns the first success; other errors pass through at once', async () => {
  const waits = [];
  let calls = 0;
  const sql = { query: async (text, values) => { calls++; if (calls < 3) throw new Error('NATIVE_SALARY_BUSY'); return [{ text, values }]; }, transaction: function () { return this === sql; } };
  const retried = busyRetrySql(sql, { sleep: async ms => { waits.push(ms); } });
  assert.deepEqual(await retried.query('SELECT 1', [1]), [{ text: 'SELECT 1', values: [1] }]);
  assert.equal(calls, 3); assert.equal(waits.length, 2); assert.ok(waits[1] > waits[0] - 160);
  assert.equal(retried.transaction(), true, 'other methods keep their receiver');
  let failing = 0;
  const forbidden = busyRetrySql({ query: async () => { failing++; throw new Error('OWN_PROGRAM_FORBIDDEN'); } }, { sleep: async () => {} });
  await assert.rejects(forbidden.query('x'), /FORBIDDEN/); assert.equal(failing, 1);
  let busy = 0;
  const always = busyRetrySql({ query: async () => { busy++; throw new Error('OWN_RUN_BUSY'); } }, { attempts: 4, sleep: async () => {} });
  await assert.rejects(always.query('x'), /OWN_RUN_BUSY/); assert.equal(busy, 4);
});

test('only GET bootstraps are wrapped; mutations keep a single attempt', async () => {
  const fs = await import('node:fs');
  for (const file of ['api/internal-own-payroll-run.js', 'api/internal-employment-catalog.js']) {
    assert.match(fs.readFileSync(file, 'utf8'), /=== 'GET' \? busyRetrySql\(await getSql\(env\)\) : await getSql\(env\)/, file);
  }
  // El programa lee bootstrap y current por la conexión larga: también se reintentan, sólo en GET.
  assert.match(fs.readFileSync('api/internal-own-payroll-program.js', 'utf8'), /method === 'GET' \? busyRetrySql\(connection\) : connection/);
});

test('programa: la lectura completa por la conexión larga se reintenta ante el bloqueo del catálogo; una propuesta no', async () => {
  const { createOwnProgramHandler } = await import('../api/internal-own-payroll-program.js');
  const { bootstrap, command, uid } = await import('./fixtures/own-payroll-program-synthetic.js');
  const caps = ['workforce.employee.read', 'payroll.parameter.read', 'payroll.parameter.prepare', 'payroll.parameter.approve'];
  const principal = { user: { email: 'qa@example.invalid' }, tenant: { source: 'membership', id: uid(1), membershipId: uid(2), effectiveCapabilities: caps } };
  const session = { email: 'qa@example.invalid', id: uid(3), version: 1, releaseSha: 'd'.repeat(40) };
  const response = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(v) { this.value = v; return this; } });
  const busy = () => Error('psql:<stdin>:1: ERROR:  NATIVE_EMPLOYMENT_CATALOG_BUSY');
  const setup = collisions => { const calls = []; const sql = { query: async q => { calls.push(q); if (calls.length <= collisions) throw busy(); return [{ result: bootstrap() }]; } };
    return { calls, handler: createOwnProgramHandler({ env: { INTERNAL_APP_ORIGIN: 'https://municipio.example' }, requireAccess: async () => ({ mode: 'managed', principal }), sessionFor: () => session, getSql: async () => sql, getLongSql: async () => sql }) }; };
  for (const resource of ['bootstrap', 'current']) {
    const { handler, calls } = setup(2), res = response();
    await handler({ method: 'GET', url: '/api/internal-own-payroll-program?resource=' + resource, query: { resource }, headers: {} }, res);
    assert.equal(res.statusCode, 200, resource); assert.equal(calls.length, 3, resource); assert.equal(calls[2], calls[0], resource);
  }
  const { handler, calls } = setup(1), res = response();
  await handler({ method: 'POST', url: '/api/internal-own-payroll-program', query: {}, headers: { origin: 'https://municipio.example', 'content-type': 'application/json', 'idempotency-key': uid(9) }, body: JSON.stringify({ operation: 'command', payload: command() }) }, res);
  assert.equal(calls.length, 1, 'una propuesta no se reenvía'); assert.notEqual(res.statusCode, 200);
});

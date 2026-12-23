import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDedicationCommand, assertDedicationState } from '../lib/attendance-dedication-circuit.js';
import { createInternalAttendanceDedicationHandler } from '../api/internal-attendance-dedication.js';

const C = '00000000-0000-4000-8000-000000000001', B = '11111111-1111-4111-8111-111111111111';
const res = () => { const r = { headers: {}, code: 0, body: null }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.status = c => { r.code = c; return r; }; r.json = b => { r.body = b; return r; }; return r; };

test('el envío de Hugo sólo acepta decisiones válidas y una fila por persona', () => {
  const ok = normalizeDedicationCommand({ command: 'submit', period: '2026-12', rows: [{ contractId: C, decision: 'custom', concept: '44', percent: 40, fixed: true }] });
  assert.equal(ok.rows[0].fixed, true);
  for (const bad of [
    { command: 'submit', period: '2026-13', rows: [{ contractId: C, decision: 'none', concept: null, percent: null }] },
    { command: 'submit', period: '2026-12', rows: [{ contractId: C, decision: 'custom', concept: '95', percent: 50 }] },
    { command: 'submit', period: '2026-12', rows: [{ contractId: C, decision: 'none', concept: null, percent: null }, { contractId: C, decision: 'none', concept: null, percent: null }] },
    { command: 'submit', period: '2026-12', rows: [{ contractId: C, decision: 'pagar', concept: null, percent: null }] },
    { command: 'borrar', batchId: B }, { command: 'withdraw', batchId: 'x' }, { command: 'return', batchId: B, note: 'x'.repeat(301) },
  ]) assert.throws(() => normalizeDedicationCommand(bad), /no es válido/);
  assert.deepEqual(normalizeDedicationCommand({ command: 'return', batchId: B, note: ' faltan dos ' }), { command: 'return', batchId: B, note: 'faltan dos' });
});

test('el estado del circuito rechaza respuestas con otra forma', () => {
  const s = { version: 'attendance-dedication-state.v1', period: '2026-12', batches: [], fixed: [], grhPrevious: [{ contractId: C, concept: '44', percent: 30 }], canDecide: true, canTake: false };
  assert.equal(assertDedicationState(s, '2026-12'), s);
  assert.throws(() => assertDedicationState({ ...s, grhPrevious: [{ contractId: C, concept: '99', percent: 30 }] }, '2026-12'), /forma esperada/);
  assert.throws(() => assertDedicationState({ ...s, batches: [{ batchId: B, state: 'pagado', events: [] }] }, '2026-12'), /forma esperada/);
});

test('el servicio pide sesión municipal y pasa el pedido a la base con su clave', async () => {
  let seen = null;
  const h = createInternalAttendanceDedicationHandler({ env: { NODE_ENV: 'test' },
    requireCompatibleInternalAccess: async (req, r, o) => { assert.deepEqual(o.requiredCapabilities, ['attendance.review', 'payroll.novelty.prepare']); assert.equal(o.capabilityMode, 'any'); return { mode: 'managed', principal: { tenant: { source: 'membership' } } }; },
    actionMutationSession: () => ({}), getInternalSql: async () => ({}),
    readDedicationCircuit: async (sql, p, q) => ({ period: q.period }), runDedicationCommand: async (sql, p, cmd, key) => { seen = { cmd, key }; return { ok: 1 }; } });
  const r1 = res(); await h({ method: 'GET', query: { period: '2026-12' }, headers: {} }, r1);
  assert.equal(r1.code, 200); assert.equal(r1.body.data.period, '2026-12');
  const r2 = res(); await h({ method: 'GET', query: { period: '2026-12', extra: '1' }, headers: {} }, r2); assert.equal(r2.code, 400);
  const r3 = res(); await h({ method: 'POST', query: {}, headers: { 'content-type': 'application/json', 'idempotency-key': B }, body: { command: 'withdraw', batchId: B } }, r3);
  assert.equal(r3.code, 200); assert.equal(seen.key, B); assert.equal(seen.cmd.command, 'withdraw');
  const r4 = res(); await h({ method: 'POST', query: {}, headers: { 'content-type': 'application/json' }, body: { command: 'withdraw', batchId: B } }, r4); assert.equal(r4.code, 428);
  const r5 = res(); await h({ method: 'DELETE', query: {}, headers: {} }, r5); assert.equal(r5.code, 405);
});

test('Noelia carga sólo a quien tiene 44 o 95, con el porcentaje como cantidad', async () => {
  globalThis.__diNoAutoMount = true;
  const { inboxNoveltyRows } = await import('../assets/dedication-inbox.js');
  const rows = inboxNoveltyRows({ period: '2026-12', rows: [{ contractId: C, legajo: '1', concept: '44', percent: '35.00', fixed: true }, { contractId: B, legajo: '2', concept: null, percent: null }] });
  assert.equal(rows.length, 1); assert.equal(rows[0].quantityDecimal, '35'); assert.match(rows[0].observation, /fija/);
});

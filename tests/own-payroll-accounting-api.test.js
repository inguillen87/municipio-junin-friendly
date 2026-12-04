import test from 'node:test';
import assert from 'node:assert/strict';
import { createOwnAccountingHandler } from '../api/internal-own-payroll-accounting.js';
import { accountingFingerprint } from '../lib/internal-own-payroll-accounting.js';
import { syntheticAccountingCommand as command, syntheticAccountingBootstrap as bootstrap, syntheticAccountingDetail as detail, accountingIds as ids } from './fixtures/own-payroll-accounting-synthetic.js';
const uid = n => `bbbbbbbb-0000-4000-8000-${String(n).padStart(12, '0')}`;
const caps = ['workforce.employee.read', 'payroll.parameter.read', 'payroll.parameter.prepare', 'payroll.parameter.approve'];
const principal = { user: { email: 'qa@example.invalid' }, tenant: { source: 'membership', id: uid(1), membershipId: uid(2), effectiveCapabilities: caps } };
const session = { email: 'qa@example.invalid', id: uid(3), version: 1, releaseSha: 'd'.repeat(40) };
const response = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(v) { this.value = v; return this; } });
const request = () => ({ method: 'POST', url: '/api/internal-own-payroll-accounting', query: {}, headers: { origin: 'https://municipio.example', 'content-type': 'application/json', 'idempotency-key': ids.key }, body: JSON.stringify({ operation: 'command', payload: command() }) });
function receipt(patch = {}) { const body = command(); return { version: 'own-payroll-accounting.v1', eventId: ids.proposal, proposalId: ids.proposal, requestKey: ids.key, requestSha256: accountingFingerprint(body), body, status: 'pending', revision: 0, configurationVersion: body.baseVersion, replayed: false, accountingPosted: false, paymentExecuted: false, ...patch }; }
function setup(overrides = {}) {
 const calls = [], stats = { connections: 0 };
 const handler = createOwnAccountingHandler({ env: { INTERNAL_APP_ORIGIN: 'https://municipio.example' }, requireAccess: async () => ({ mode: 'managed', principal }), sessionFor: () => session, getSql: async () => { stats.connections++; return { query: async (q, v) => { calls.push({ q, v }); return [{ result: receipt() }]; } }; }, ...overrides }); return { handler, calls, stats };
}
test('preparación voluntaria conserva fuentes/referencias/clave con identidad autenticada', async () => { const a = setup(), res = response(); await a.handler(request(), res); assert.equal(res.statusCode, 201); assert.equal(a.calls.length, 1); const ctx = JSON.parse(a.calls[0].v[0]); assert.equal(ctx.actorSessionId, session.id); assert.equal(a.calls[0].v[2], ids.key); assert.deepEqual(res.value.data.body, command()); assert.equal(res.value.data.accountingPosted, false); assert.equal(res.value.data.paymentExecuted, false); assert.match(res.headers['Cache-Control'], /no-store/); });
test('clave no canónica se rechaza antes de guardar o recuperar y no se normaliza', async () => {
 const a = setup(), req = request(), res = response(); req.headers['idempotency-key'] = ids.key.toUpperCase();
 await a.handler(req, res); assert.equal(res.statusCode, 428); assert.equal(a.calls.length, 0);
 const get = request(); get.method = 'GET'; get.url += '?resource=attempt&key=' + ids.key.toUpperCase(); get.query = { resource: 'attempt', key: ids.key.toUpperCase() }; const recovered = response();
 await a.handler(get, recovered); assert.equal(recovered.statusCode, 428); assert.equal(a.calls.length, 0);
});
test('revocación/sesión inválida rechazan antes de leer bytes o conectar SQL', async () => {
 for (const override of [{ requireAccess: async () => ({ mode: 'managed', principal: { ...principal, tenant: { ...principal.tenant, effectiveCapabilities: [] } } }) }, { sessionFor: () => ({ ...session, id: null }) }]) {
  let reads = 0; const a = setup(override), req = request(), res = response(); Object.defineProperty(req, 'body', { get() { reads++; throw Error('prohibido'); } }); await a.handler(req, res); assert.ok([401, 403].includes(res.statusCode)); assert.equal(reads, 0); assert.equal(a.stats.connections, 0);
 }
});
for (const [label, change] of [
 ['origen ajeno', r => r.headers.origin = 'https://otro.invalid'],
 ['IAM declarado', r => r.body = JSON.stringify({ operation: 'command', payload: { ...command(), actorEmail: 'forged@example.invalid' } })],
 ['tipo de contenido', r => r.headers['content-type'] = 'text/plain'],
 ['campo JSON duplicado', r => r.body = '{"operation":"command","operati\\u006fn":"command"}'],
 ['clave ausente', r => delete r.headers['idempotency-key']],
 ['query duplicada', r => { r.method = 'GET'; r.query = { resource: 'bootstrap' }; r.url += '?resource=bootstrap&resource=bootstrap'; }],
 ['UTF8 inválido', r => r.body = Buffer.from([0xff])],
 ['DELETE', r => r.method = 'DELETE'],
 ['query en guardado', r => { r.query = { resource: 'command' }; r.url += '?resource=command'; }],
 ['partida numérica', r => { const p = command(); p.definition.mappings[0].budgetItemReference = 0; r.body = JSON.stringify({ operation: 'command', payload: p }); }],
 ['DNI libre', r => { const p = command(); p.definition.assignments[0].dni = 'synthetic'; r.body = JSON.stringify({ operation: 'command', payload: p }); }],
 ]) test('rechaza ' + label + ' sin guardar', async () => { const a = setup(), req = request(), res = response(); change(req); await a.handler(req, res); assert.ok(res.statusCode >= 400); assert.equal(a.calls.length, 0); });
test('lectura consulta conjunto completo pero no habilita preparación', async () => {
 const p = { ...principal, tenant: { ...principal.tenant, effectiveCapabilities: caps.slice(0, 2) } }, a = setup({ requireAccess: async () => ({ mode: 'managed', principal: p }) }), res = response(); await a.handler(request(), res); assert.equal(res.statusCode, 403); assert.equal(a.calls.length, 0);
 const b = setup({ getSql: async () => ({ query: async () => [{ result: bootstrap() }] }) }), req = request(), out = response(); req.method = 'GET'; req.query = { resource: 'bootstrap' }; req.url += '?resource=bootstrap'; await b.handler(req, out); assert.equal(out.statusCode, 200); assert.equal(out.value.data.complete, true);
});
test('revisión obtiene cuerpo/fuentes capturados y verifica hash e identidad de propuesta', async () => {
 const value = await detail();
 for (const change of [null, d => d.proposal.id = uid(8), d => d.body.definition.assignments[0].functionReference = 'CHANGED', d => d.sources.version = 'f'.repeat(64)]) {
  const d = structuredClone(value); if (change) change(d); const a = setup({ getSql: async () => ({ query: async () => [{ result: d }] }) }), req = request(), res = response(); req.method = 'GET'; req.query = { resource: 'detail', id: ids.proposal }; req.url += '?resource=detail&id=' + ids.proposal; await a.handler(req, res); assert.equal(res.statusCode, change ? 503 : 200);
 }
});
test('comprobante alterado nunca se informa guardado y errores SQL no exponen información', async () => {
 for (const result of [receipt({ requestSha256: 'f'.repeat(64) }), receipt({ accountingPosted: true }), receipt({ requestKey: uid(9) })]) { const a = setup({ getSql: async () => ({ query: async () => [{ result }] }) }), res = response(); await a.handler(request(), res); assert.equal(res.statusCode, 503); }
 const a = setup({ getSql: async () => ({ query: async () => { throw Error('internal database secret'); } }) }), res = response(); await a.handler(request(), res); assert.equal(res.statusCode, 503); assert.ok(!JSON.stringify(res.value).includes('secret'));
});
test('recuperar conserva cuerpo original sin reemplazarlo con catálogo nuevo', async () => {
 const a = setup({ getSql: async () => ({ query: async () => [{ result: receipt({ replayed: true }) }] }) }), req = request(), res = response(); req.method = 'GET'; req.query = { resource: 'attempt', key: ids.key }; req.url += '?resource=attempt&key=' + ids.key; await a.handler(req, res); assert.equal(res.statusCode, 200); assert.equal(res.headers['Idempotency-Replayed'], 'true'); assert.deepEqual(res.value.data.body, command());
});
test('errores del contrato SQL preservan código/acción y no se convierten en éxito', async () => {
 for (const [code, status] of [['SOURCE_REQUIRED',422],['HISTORY_REQUIRED',422],['BASE_CHANGED',409],['INDEPENDENT_REQUIRED',403],['NOT_FOUND',404],['BUSY',409]]) { const a = setup({ getSql: async () => ({ query: async () => { throw Error('ACCOUNTING_' + code); } }) }), res = response(); await a.handler(request(), res); assert.equal(res.statusCode, status); assert.equal(res.value.code, 'ACCOUNTING_' + code); }
});

// Recuperación de una lectura que choca con un candado (mismo patrón que los demás circuitos del período).
const readRequest = (query = { resource: 'bootstrap' }) => { const req = request(); req.method = 'GET'; req.query = query; req.url += '?' + new URLSearchParams(query); delete req.body; return req; };
test('busy bootstrap reauthorizes and retries only the same bounded read', async () => {
 let reads = 0, auth = 0; const calls = [];
 const a = setup({ requireAccess: async () => { auth++; return { mode: 'managed', principal }; }, getSql: async () => ({ query: async (q, v) => { calls.push({ q, v }); if (reads++ === 0) throw Error('ACCOUNTING_BUSY'); return [{ result: bootstrap() }]; } }) }), out = response();
 await a.handler(readRequest(), out); assert.equal(out.statusCode, 200); assert.equal(reads, 2); assert.equal(auth, 2); assert.deepEqual(calls[0], calls[1]);
});
test('revocation during busy recovery stops the second SQL read and returns no data', async () => {
 let auth = 0, reads = 0;
 const a = setup({ requireAccess: async (req, res) => { if (auth++ === 0) return { mode: 'managed', principal }; res.status(403).json({ ok: false }); return null; }, getSql: async () => ({ query: async () => { reads++; throw Error('ACCOUNTING_BUSY'); } }) }), out = response();
 await a.handler(readRequest(), out); assert.equal(out.statusCode, 403); assert.equal(reads, 1); assert.equal(out.value.data, undefined);
});
test('a changed account or session during busy recovery fails closed without a second read', async () => {
 let sessions = 0, reads = 0;
 const a = setup({ sessionFor: () => sessions++ === 0 ? session : { ...session, id: uid(99) }, getSql: async () => ({ query: async () => { reads++; throw Error('ACCOUNTING_BUSY'); } }) }), out = response();
 await a.handler(readRequest(), out); assert.equal(out.statusCode, 409); assert.equal(out.value.code, 'ACCOUNTING_SCOPE_CHANGED'); assert.equal(reads, 1);
});
test('a persistent read BUSY stays 409 after exactly two reads, and a write BUSY never replays the command', async () => {
 for (const [req, expected] of [[readRequest(), 2], [request(), 1]]) {
  let reads = 0; const a = setup({ getSql: async () => ({ query: async () => { reads++; throw Error('ACCOUNTING_BUSY'); } }) }), out = response();
  await a.handler(req, out); assert.equal(out.statusCode, 409); assert.equal(out.value.code, 'ACCOUNTING_BUSY'); assert.equal(reads, expected, req.method);
 }
});

// Lectura de pendientes (campanita y bandeja): sólo propuestas; sin catálogos propios contesta 200 «sin preparar».
test('pending devuelve sólo las propuestas de la consulta completa, sin fuentes ni nombres', async () => {
 const full = bootstrap(), a = setup({ getSql: async () => ({ query: async () => [{ result: full }] }) }), out = response();
 await a.handler(readRequest({ resource: 'pending' }), out);
 assert.equal(out.statusCode, 200); assert.deepEqual(Object.keys(out.value.data).sort(), ['proposals', 'ready', 'version']);
 assert.equal(out.value.data.ready, true); assert.deepEqual(out.value.data.proposals, full.proposals); assert.equal(out.value.data.sources, undefined);
});
test('pending sin catálogos propios contesta 200 sin preparar; otros errores siguen siendo errores', async () => {
 const a = setup({ getSql: async () => ({ query: async () => { throw Error('ACCOUNTING_SOURCE_REQUIRED'); } }) }), out = response();
 await a.handler(readRequest({ resource: 'pending' }), out);
 assert.equal(out.statusCode, 200); assert.deepEqual(out.value, { ok: true, data: { version: 'own-payroll-accounting-pending.v1', ready: false, proposals: [] } });
 const full = setup({ getSql: async () => ({ query: async () => { throw Error('ACCOUNTING_SOURCE_REQUIRED'); } }) }), boot = response();
 await full.handler(readRequest(), boot); assert.equal(boot.statusCode, 422);
 for (const [code, status] of [['LIMIT', 422], ['FORBIDDEN', 403], ['UNAVAILABLE_X', 503]]) {
  const b = setup({ getSql: async () => ({ query: async () => { throw Error('ACCOUNTING_' + code); } }) }), res = response();
  await b.handler(readRequest({ resource: 'pending' }), res); assert.equal(res.statusCode, status); assert.equal(res.value.ok, false);
 }
 const c = setup(), bad = response(); await c.handler(readRequest({ resource: 'pending', extra: '1' }), bad); assert.equal(bad.statusCode, 400); assert.equal(c.calls.length, 0);
});

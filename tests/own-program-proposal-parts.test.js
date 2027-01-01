// 308 · Proponer un programa de más de 4,5 MB por partes, con la misma validación y el mismo comando SQL.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOwnProgramHandler } from '../api/internal-own-payroll-program.js';
import { programFingerprint } from '../lib/internal-own-payroll-program.js';
import { ownProgramCommand, OWN_PROGRAM_MAX_BYTES } from '../assets/own-payroll-program-model.js';
import { salarySerialized, salaryItems } from '../assets/native-salary-catalog-model.js';
import { postOwnProgramCommand, ownProgramSender, splitProgramText, OWN_PROGRAM_PART_CHARS } from '../assets/own-program-proposal-parts.js';
import { proposeDecemberProgram } from '../assets/diciembre-2026-panel.js';
import { command, definitions, uid, hash } from './fixtures/own-payroll-program-synthetic.js';
import { largeCommand, largeProgram } from './fixtures/own-program-large-synthetic.js';

const VERCEL_BODY_LIMIT = 4.5 * 1000 * 1000;
const caps = ['workforce.employee.read', 'payroll.parameter.read', 'payroll.parameter.prepare', 'payroll.parameter.approve'];
const principalWith = c => ({ user: { email: 'qa@example.invalid' }, tenant: { source: 'membership', id: uid(1), membershipId: uid(2), effectiveCapabilities: c } });
const session = { email: 'qa@example.invalid', id: uid(3), version: 1, releaseSha: 'd'.repeat(40) };
const response = () => ({ headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(v) { this.value = v; return this; } });
const bytes = s => Buffer.byteLength(s, 'utf8');

// Base de datos simulada con el mismo contrato que 308 (partes por persona, huella del texto completo) y 122.
function fakeDatabase({ dropPart = null } = {}) {
  const parts = new Map(), commands = [], calls = [];
  const sql = { query: async (q, values) => {
    calls.push(q);
    if (/own_program_part_put_v1/.test(q)) {
      const [, uploadId, index, count, sha, content] = values;
      if (index !== dropPart) parts.set(uploadId + ':' + index, { count, sha, content });
      return [{ result: { version: 'own-program-part.v1', uploadId, index, count, received: [...parts.keys()].filter(k => k.startsWith(uploadId + ':')).length } }];
    }
    if (/own_program_part_take_v1/.test(q)) {
      const [, uploadId, count, sha] = values, out = [];
      for (let i = 0; i < count; i++) { const p = parts.get(uploadId + ':' + i); if (!p || p.sha !== sha || p.count !== count) throw new Error('OWN_PROGRAM_PARTS_INCOMPLETE'); out.push(p.content); }
      return [{ result: out.join('') }];
    }
    if (/own_program_command_v1/.test(q)) {
      const body = JSON.parse(values[1]); commands.push({ body, key: values[2] });
      return [{ result: { version: 'own-payroll-program.v1', eventId: uid(10), proposalId: uid(10), requestKey: values[2], requestSha256: programFingerprint(body), body, status: 'pending', revision: 0, programVersion: body.baseVersion, replayed: false, payrollCalculated: false, payrollPosted: false } }];
    }
    throw new Error('consulta inesperada');
  } };
  return { sql, parts, commands, calls };
}
function handlerFor(db, c = caps) {
  return createOwnProgramHandler({ env: { INTERNAL_APP_ORIGIN: 'https://municipio.example' }, requireAccess: async () => ({ mode: 'managed', principal: principalWith(c) }), sessionFor: () => session, getSql: async () => db.sql, getLongSql: async () => db.sql });
}
// El «fetch» del navegador apuntado al manejador real: registra el tamaño de cada envío.
function senderFor(handler, sent) {
  return ownProgramSender('/api/internal-own-payroll-program', { wait: async () => {}, fetchImpl: async (url, init) => {
    sent.push({ bytes: bytes(init.body), operation: JSON.parse(init.body).operation });
    const req = { method: 'POST', url, query: {}, headers: { origin: 'https://municipio.example', 'content-type': 'application/json', 'idempotency-key': init.headers['Idempotency-Key'], 'content-length': String(bytes(init.body)) }, body: init.body }, res = response();
    await handler(req, res);
    return { ok: res.statusCode < 400, status: res.statusCode, json: async () => res.value };
  } });
}

test('reproduce producción: el programa grande en un único envío supera 4,5 MB y la API lo rechaza con 413', async () => {
  const payload = largeCommand(), body = JSON.stringify({ operation: 'command', payload });
  assert.ok(bytes(body) > VERCEL_BODY_LIMIT && bytes(body) > OWN_PROGRAM_MAX_BYTES, 'el sintético supera ambos topes: ' + bytes(body));
  const db = fakeDatabase(), res = response();
  await handlerFor(db)({ method: 'POST', url: '/api/internal-own-payroll-program', query: {}, headers: { origin: 'https://municipio.example', 'content-type': 'application/json', 'idempotency-key': uid(9), 'content-length': String(bytes(body)) }, body }, res);
  assert.equal(res.statusCode, 413); assert.equal(res.value.error, 'La solicitud supera el límite permitido.'); assert.equal(db.calls.length, 0);
});

test('el programa de más de 4,5 MB se propone por partes y llega entero, una sola vez, al mismo comando SQL', async () => {
  const payload = largeCommand(), db = fakeDatabase(), sent = [], key = crypto.randomUUID(), progress = [];
  const receipt = await postOwnProgramCommand(payload, { send: senderFor(handlerFor(db), sent), key, onProgress: p => progress.push(p) });
  const parts = sent.filter(s => s.operation === 'part');
  assert.ok(parts.length >= 5, 'partes: ' + parts.length);
  assert.deepEqual(sent.map(s => s.operation), [...parts.map(() => 'part'), 'command_parts']);
  assert.ok(sent.every(s => s.bytes <= OWN_PROGRAM_MAX_BYTES && s.bytes < VERCEL_BODY_LIMIT), 'cada envío entra en 4 MiB: ' + Math.max(...sent.map(s => s.bytes)));
  assert.equal(db.commands.length, 1); assert.equal(db.commands[0].key, key);
  // Exactamente el cuerpo que habría registrado un envío directo (misma normalización y misma huella).
  assert.equal(salarySerialized(db.commands[0].body), salarySerialized(ownProgramCommand(payload)));
  assert.equal(receipt.requestSha256, programFingerprint(ownProgramCommand(payload)));
  assert.equal(receipt.status, 'pending'); assert.equal(receipt.requestKey, key); assert.equal(receipt.version, 'own-payroll-program-parts.v1');
  assert.equal('body' in receipt, false); assert.ok(bytes(JSON.stringify(receipt)) < 2000, 'el comprobante no devuelve el programa');
  assert.equal(receipt.parts.count, parts.length); assert.ok(receipt.parts.bytes > VERCEL_BODY_LIMIT);
  assert.deepEqual(progress.at(-1), { index: parts.length, count: parts.length });
});

test('un programa chico sigue yendo en un solo envío, por el camino de siempre', async () => {
  const db = fakeDatabase(), sent = [], key = crypto.randomUUID();
  const r = await postOwnProgramCommand(command(), { send: senderFor(handlerFor(db), sent), key });
  assert.deepEqual(sent.map(s => s.operation), ['command']); assert.equal(r.body.command, 'propose'); assert.equal(db.commands.length, 1);
});

test('si falta una parte no se registra nada y el error lo dice', async () => {
  const db = fakeDatabase({ dropPart: 2 }), sent = [];
  await assert.rejects(postOwnProgramCommand(largeCommand(), { send: senderFor(handlerFor(db), sent) }), e => e.code === 'OWN_PROGRAM_PARTS_INCOMPLETE' && e.status === 409 && /Faltan partes/.test(e.message));
  assert.equal(db.commands.length, 0);
});

test('sin permiso de preparar no se acepta ni una parte', async () => {
  const db = fakeDatabase(), sent = [];
  await assert.rejects(postOwnProgramCommand(largeCommand(), { send: senderFor(handlerFor(db, caps.filter(c => c !== 'payroll.parameter.prepare')), sent) }), e => e.status === 403);
  assert.equal(sent.length, 1); assert.equal(db.calls.length, 0);
});

test('aprobar o rechazar nunca va por partes', async () => {
  const approve = command({ command: 'approve', program: null, proposalId: uid(10), proposalSha256: hash('e'), reviewConfirmed: true });
  await assert.rejects(postOwnProgramCommand(approve, { send: async () => assert.fail('no envía'), single: 10 }), /Sólo una propuesta/);
});

test('las partes no cortan un carácter y se vuelven a unir exactas', () => {
  const text = 'ñ😀'.repeat(5) + 'x'.repeat(10), parts = splitProgramText(text, 4);
  assert.equal(parts.join(''), text); assert.ok(parts.every(p => p.length <= 4 && !/^[\udc00-\udfff]/.test(p) && !/[\ud800-\udbff]$/.test(p)));
  assert.equal(OWN_PROGRAM_PART_CHARS, 1048576);
});

test('«Preparar diciembre 2026», paso 2: con un programa de más de 4,5 MB propone por partes', async () => {
  const program = largeProgram(), base = definitions();
  // Maestro sintético con las definiciones de cada convenio inventado.
  const items = salaryItems(program.rules.map(r => r.agreementCode).filter((a, i, all) => all.indexOf(a) === i).flatMap(a => base.map(d => ({ ...d, agreementCode: a }))));
  const st = { programme: { scopeVersion: hash('a'), program: { version: hash('b') }, salaryCatalog: { version: hash('c'), items } }, programNext: { definition: program, report: { sac: [] } } };
  const db = fakeDatabase(), sent = [];
  const r = await proposeDecemberProgram(st, { send: senderFor(handlerFor(db), sent) });
  assert.ok(sent.filter(s => s.operation === 'part').length >= 5); assert.equal(sent.at(-1).operation, 'command_parts');
  assert.ok(sent.every(s => s.bytes < VERCEL_BODY_LIMIT)); assert.equal(db.commands.length, 1); assert.equal(r.status, 'pending');
  assert.equal(db.commands[0].body.program.rules.length, program.rules.length);
});

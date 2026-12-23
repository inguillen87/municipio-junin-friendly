// Aceptación municipal: los archivos que se entregan a organismos y bancos quedan fijados byte a byte.
// Datos exclusivamente sintéticos. Si un cambio altera una huella a propósito (nuevo diseño homologado por la oficina),
// hay que actualizarla en el mismo cambio y citar la evidencia en docs/REQUISITOS_OFICINA_LIQUIDACIONES.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { renderPayrollOsep206, parsePayrollOsep206 } from '../assets/payroll-osep-206-generator.js';
import { renderSeguroMutual121, parseSeguroMutual121 } from '../assets/payroll-seguro-mutual-121.js';
import { bankOutputFixture } from './fixtures/own-bank-output-synthetic.js';
import { prepareBankOutput, createBankOutputTxt } from '../assets/own-bank-output-model.js';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const records = (bytes, width) => {
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.endsWith('\r\n'), 'el archivo termina en CRLF');
  const lines = text.slice(0, -2).split('\r\n');
  for (const line of lines) assert.equal(line.length, width, `cada registro mide ${width} bytes`);
  return lines;
};

const osep = (patch = {}) => ({ period: '202611', documentTypeCode: '3', dni: '10000001', legajo: '7', fullName: 'SINTETICO, UNO',
  employerContributionCents: '12345', subjectSalaryCents: '7700000', netPayCents: '6500000', quotaCents: '385000', voluntaryPureCents: '0',
  voluntaryStudentCents: '0', catastrophicCents: '19250', catastrophicIndirectCents: '0', catastrophicVoluntaryCents: '0',
  catastrophicStudentCents: '0', currentAccountCents: '0', bankrupt: false, disabilityDirectCents: '57750', ...patch });

test('REQ-011 OSEP: 206 bytes por registro, Windows-1252 y CRLF; huella fija del archivo sintético', () => {
  const rows = [osep(), osep({ dni: '10000002', legajo: '123456789012', fullName: 'ÑANDÚ, JOSÉ', bankrupt: true })];
  const out = renderPayrollOsep206(rows);
  assert.equal(records(out.bytes, 206).length, 2);
  assert.equal(sha256(out.bytes), '6174ac76b3653deaf9c4dfda608c025e5eba0a83a187e23accbbefc83538e4cb');
  assert.deepEqual(renderPayrollOsep206(parsePayrollOsep206(out.bytes).rows).bytes, out.bytes, 'leer y volver a escribir da los mismos bytes');
});

const seguro = (patch = {}) => ({ policyCode: '00010039', date: '20261130', documentTypeCode: '1', cuil: '20111111116', name: 'ÑANDÚ, DEMO ÁNGEL',
  c606Cents: '312731', c607Cents: '0', c612Cents: '31273', birthDate: '19800229', entryDate: '20050301', cahi: '00', sede: 'N', c600: '000000000', pie: '0000', ...patch });

test('REQ-012 Seguro Mutual: 121 bytes por registro, Windows-1252 y CRLF; huella fija del archivo sintético', () => {
  const out = renderSeguroMutual121([seguro(), seguro({ cuil: '27222222224', name: 'SIN FECHA, DEMO', birthDate: null, c607Cents: '179820', c612Cents: '0' })]);
  assert.equal(records(out.bytes, 121).length, 2);
  assert.equal(sha256(out.bytes), 'f1ab0162f88e6473d77c0dc377898f8be6eac05f62967e13c18cb15ad764306a');
  assert.deepEqual(renderSeguroMutual121(parseSeguroMutual121(out.bytes).rows).bytes, out.bytes);
});

test('REQ-014 Banco Nación: 200 posiciones (cabecera, un registro por pago y pie); huella fija del envío sintético', async () => {
  const f = bankOutputFixture(3);
  const review = await prepareBankOutput(f.batch, f.accounts, f.profile, f.closes);
  assert.equal(review.ready, true);
  const out = createBankOutputTxt(review), lines = records(out.bytes, 200);
  assert.deepEqual(lines.map(l => l[0]), ['1', '2', '2', '2', '3']);
  assert.equal(sha256(out.bytes), '0dc907a716c35e7ae41a0749f40d5d2e24b94f9f4496f0ad44b334ecb17dc149');
});

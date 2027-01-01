import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as M from '../assets/landing/vivo-modelo.js';

// «MuniControl en vivo» (/vivo): municipio inventado, cálculo con el motor de la plataforma.
const personas = M.padron(), nov = M.novedadesDe(personas, 77), mes = M.liquidar(personas, nov, { periodo: '2027-01' });
test('en vivo: el padrón es siempre el mismo y no lleva apellidos', () => {
  assert.equal(personas.length, 240); assert.deepEqual(M.padron(), personas); assert.ok(personas.every(p => /^[\p{L}]+ [A-Z]\.$/u.test(p.nombre))); assert.equal(new Set(personas.map(p => p.id)).size, 240);
  assert.match(fs.readFileSync(new URL('../assets/landing/vivo-modelo.js', import.meta.url), 'utf8'), /from '\.\.\/own-payroll-engine\.js'/);
});
test('en vivo: cada recibo cierra, y un sueldo se puede verificar a mano', () => {
  for (const f of mes.filas) { const suma = (a, b) => [...f.conceptos].filter(([c]) => Number(c) >= a && Number(c) < b).reduce((s, [, v]) => s + v, 0); assert.equal(f.bruto, suma(100, 400)); assert.equal(f.descuentos, suma(400, 600)); assert.equal(f.neto, f.bruto - f.descuentos); assert.ok(Number.isSafeInteger(f.neto) && f.neto > 0); }
  const p = { ...personas[62], basico: 100000000, anios: 10, titulo: 10, hijos: 2, afiliado: true, embargo: 0, jornada: 160, convenio: 2 }, v = { extras50: 16, extras100: 0, guardias: 0, ausencias: 0 }, [f] = M.liquidar([p], new Map([[p.id, v]])).filas, c = k => f.conceptos.get(k);
  // 1.000.000 + 20 % de antigüedad + 8 % de presentismo + 10 % de título + 12 % de riesgo + 16 h al 50 % (150.000) = 1.650.000
  assert.deepEqual(['100', '105', '110', '115', '130', '120'].map(c), [100000000, 20000000, 8000000, 10000000, 12000000, 15000000]); assert.equal(f.remunerativo, 165000000);
  assert.equal(c('170'), 6200000, 'por encima del tope, el valor menor por hijo'); assert.deepEqual(['500', '510', '520'].map(c), [18150000, 4950000, 3300000]); assert.equal(f.neto, 165000000 + 6200000 - 26400000);
  const [g] = M.liquidar([p], new Map([[p.id, { ...v, ausencias: 1 }]])).filas; assert.equal(g.conceptos.get('110'), 0); assert.equal(g.conceptos.get('400'), 3333333);
});
test('en vivo: la explicación de un renglón da el mismo importe', () => {
  for (const f of mes.filas.filter((_, i) => i % 9 === 0)) for (const [c, v] of f.conceptos) { const x = M.explicar(f, nov.get(f.p.id), c); assert.equal(x.total, v); assert.ok(x.piezas.length > 0); }
});
test('en vivo: banco, retenciones y asiento coinciden con los recibos al centavo', () => {
  const a = M.asiento(mes.filas), ret = M.retenciones(mes.filas), neto = M.sumar(mes.filas, 'neto');
  assert.equal(a.debe, a.haber); assert.equal(a.lineas.reduce((s, l) => s + (l.debe ?? 0) - (l.haber ?? 0), 0), 0);
  assert.equal(M.BANCOS.reduce((s, _, i) => s + M.sumar(mes.filas.filter(f => f.p.banco === i), 'neto'), 0), neto);
  assert.equal(ret.reduce((s, r) => s + r.aporte, 0) + M.porConcepto(mes.filas, '400'), M.sumar(mes.filas, 'descuentos')); assert.equal(ret.reduce((s, r) => s + r.contribucion, 0), M.sumar(mes.filas, 'patronal'));
});
test('en vivo: el aguinaldo es medio mejor sueldo y la paritaria sólo toca a quien corresponde', () => {
  const sac = M.liquidar(personas, new Map(), { periodo: '2027-01', tipo: 'sac', extra: () => ({ mejor: 120000000 }) }); assert.ok(sac.filas.every(f => f.bruto === 60000000 && f.neto === 51600000));
  const igual = M.paritaria(personas, nov, {}), sube = M.paritaria(personas, nov, { porcentaje: 10, fija: 5000000, convenios: [3] });
  assert.equal(M.sumar(igual.filas, 'neto'), M.sumar(mes.filas, 'neto')); sube.filas.forEach((f, i) => f.p.convenio === 3 ? assert.ok(f.neto > mes.filas[i].neto + 5000000) : assert.equal(f.neto, mes.filas[i].neto));
});
test('en vivo: comparar explica todo el cambio de cada persona', () => {
  for (const c of M.comparar(mes, M.liquidar(personas, M.novedadesDe(personas, 71)))) assert.equal(c.partes.reduce((s, p) => s + p.cambio, 0), c.ahora - c.antes);
});

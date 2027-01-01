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
test('en vivo: los días de ejemplo existen, son hábiles y ya pasaron', () => {
  const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  for (let n = 0; n < 800; n++) { // dos años largos, día por día
    const hoy = new Date(Date.UTC(2026, 10, 1 + n, 15)), periodo = M.mesEnCurso(hoy), dias = M.diasHabiles(periodo); assert.equal(new Set(dias).size, 4);
    for (const t of dias) { const [nombre, d] = t.split(' '), f = new Date(`${periodo}-${d.padStart(2, '0')}T12:00:00Z`); assert.equal(DIAS[f.getUTCDay()], nombre); assert.ok(f.getUTCDay() % 6, `${periodo} ${t} es fin de semana`); assert.ok(f < hoy, `${periodo} ${t} todavía no llegó`); }
  }
  assert.equal(M.mesEnCurso(new Date('2027-01-01T12:00:00Z')), '2026-12'); assert.equal(M.mesEnCurso(new Date('2027-01-15T12:00:00Z')), '2027-01'); assert.ok(!M.diasHabiles('2026-12').includes('martes 8'), 'el 8 de diciembre es feriado');
});
test('en vivo: la liquidación final se puede verificar a mano', () => {
  const p = { ...personas[5], embargo: 0 }, { filas: [f], extra } = M.liquidacionFinal(p, { periodo: '2027-01', dia: 18, vacaciones: 12, mensual: 150000000 });
  // 1.500.000 / 30 x 18 = 900.000; la mitad / 180 x 18 = 75.000; 1.500.000 / 25 x 12 = 720.000; se retiene 14 % sólo de 975.000
  assert.deepEqual(['200', '210', '220', '500', '510'].map(c => f.conceptos.get(c)), [90000000, 7500000, 72000000, 10725000, 2925000]); assert.equal(f.neto, 169500000 - 13650000);
  for (const [c, v] of f.conceptos) assert.equal(M.explicar(f, {}, c, { tipo: 'final', extra }).total, v);
  const dias = (periodo, dia) => M.liquidacionFinal(p, { periodo, dia, vacaciones: 0, mensual: 150000000 }).extra.diassemestre; assert.deepEqual([dias('2027-01', 1), dias('2027-06', 31), dias('2027-07', 1), dias('2026-12', 30)], [1, 180, 1, 180]);
});
test('en vivo: el retroactivo paga sólo la diferencia, y a quien le toca', () => {
  const meses = [71, 72].map(k => { const novedades = M.novedadesDe(personas, k); return { ...M.liquidar(personas, novedades, { periodo: '2026-11' }), novedades, basicoDe: p => p.basico }; }), sube = M.retroactivo(personas, meses, { porcentaje: 10, convenios: [3], periodo: '2026-12' });
  assert.equal(M.sumar(M.retroactivo(personas, meses, { porcentaje: 0, periodo: '2026-12' }).filas, 'neto'), 0);
  for (const f of sube.filas) { const { corresponde, cobrado } = sube.extra(f.p); assert.equal(f.bruto, corresponde - cobrado); assert.equal(f.bruto > 0, f.p.convenio === 3); assert.equal(f.neto, f.bruto - f.descuentos); }
});
test('en vivo: quien trabaja ve sólo lo suyo, y lo que promete existe en la plataforma', () => {
  const leer = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8'), pantalla = leer('assets/landing/vivo.js');
  assert.match(pantalla, /ACCESO = \{ marta: CONDUCCION, carla: \['cuenta'\] \}/); assert.match(pantalla, /if \(!puede\(e\.quien, v\)\)/);
  assert.match(leer('assets/own-payroll-receipt-self.js'), /Mis recibos propios/); assert.match(leer('assets/native-self.js'), /Mis licencias/); assert.match(leer('assets/own-payroll-run-workspace-model.js'), /supplementary:'Suplementaria',final:'Liquidación final'/);
});

test('en vivo: la bienvenida dice qué es, y las puertas de la portada entran con alguien que existe', async () => {
  const { PUERTAS, textos } = await import('../assets/landing/vivo-bienvenida.js'), { readFileSync, existsSync } = await import('node:fs');
  const leer = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), portada = leer('producto.html'), vivo = leer('assets/landing/vivo.js');
  assert.match(textos('inicio', 240, 16).texto, /municipio inventado, con 240 personas que no existen/); assert.equal(textos('inicio', 240, 16).pasos, 'Son 16 pasos y avanzás vos, con un botón.');
  assert.deepEqual([...portada.matchAll(/href="\/vivo\?como=(\w+)"/g)].map(m => m[1]), PUERTAS.map(p => p.id));
  for (const { id, va } of PUERTAS) { assert.match(vivo, new RegExp(`GENTE = \\{[^\n]*\\b${id}: \\[`)); assert.match(vivo, new RegExp(`\\b${va}: \\['`)); assert.ok(existsSync(new URL(`../assets/landing/vivo-${id}.webp`, import.meta.url))); }
  assert.match(portada, /<a class="boton lima" href="\/vivo">/);
});

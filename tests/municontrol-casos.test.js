import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../assets/landing/vivo-modelo.js';
import * as C from '../assets/landing/vivo-casos-modelo.js';
import { casosIniciales, corresponden } from '../assets/landing/vivo-casos.js';

// «Otras liquidaciones» de /vivo: baja, ingreso, retroactivo, horas olvidadas, vacaciones, quincena y bono. Todo inventado.
const P = '2027-01', personas = M.padron(), SIN = { extras50: 0, extras100: 0, guardias: 0, ausencias: 0 };
const ana = { ...personas[62], basico: 90000000, anios: 10, titulo: 0, hijos: 0, afiliado: false, embargo: 0, jornada: 160, convenio: 2 };
const cierra = f => { const suma = (a, b) => [...f.conceptos].filter(([c]) => Number(c) >= a && Number(c) < b).reduce((s, [, v]) => s + v, 0); assert.equal(f.bruto, suma(100, 400)); assert.equal(f.descuentos, suma(400, 600)); assert.equal(f.neto, f.bruto - f.descuentos); assert.ok(Number.isSafeInteger(f.neto)); };
const explica = r => { for (const f of r.filas.slice(0, 12)) for (const [c, v] of f.conceptos) if (v) assert.equal(C.explicar(r, f, c).total, v, `${r.caso} ${c}`); };

test('casos: cada tipo de liquidación cierra y se explica al centavo', () => {
  const datos = { final: () => [['dias', 'days', 18], ['semestre', 'days', 18], ['pendientes', 'days', 12]], alta: () => [['dias', 'days', 20]], retro: () => [['diferencia', 'money', '123456.78']], olvido: () => [], vacaciones: () => [['corridos', 'days', 10]], quincena: () => [['dias', 'days', 15]], bono: () => [['bono', 'money', '150000.00']] };
  assert.deepEqual(Object.keys(datos), Object.keys(C.CASOS)); assert.deepEqual(Object.values(C.CASOS).map(x => x[2]), ['final', 'monthly', 'supplementary', 'supplementary', 'vacation', 'first_fortnight', 'other']);
  for (const [id, d] of Object.entries(datos)) { const r = C.correr(id, personas, P, { datos: d, extra: () => ({ mejor: 120000000 }), novedades: new Map(personas.map(p => [p.id, { ...SIN, extras50: 6 }])) }); assert.equal(r.filas.length, 240); r.filas.forEach(cierra); explica(r); assert.ok(r.filas.every(f => f.neto > 0), id); }
});
test('casos: la liquidación final se puede verificar a mano', () => {
  const [f] = C.correr('final', [ana], P, { datos: () => [['dias', 'days', 18], ['semestre', 'days', 18], ['pendientes', 'days', 12]], extra: () => ({ mejor: 120000000 }) }).filas, c = k => f.conceptos.get(k);
  // 900.000 ÷ 30 × 18 = 540.000; 20 % de antigüedad = 108.000; 1.200.000 ÷ 360 × 18 = 60.000; 900.000 ÷ 25 × 12 = 432.000
  assert.deepEqual(['100', '105', '182', '190'].map(c), [54000000, 10800000, 6000000, 43200000]);
  assert.deepEqual([c('500'), c('510')], [7788000, 2124000], 'las vacaciones sin usar no llevan descuentos'); assert.equal(f.neto, 114000000 - 9912000);
});
test('casos: vacaciones y quincena a mano, y el bono según las horas', () => {
  const [v] = C.correr('vacaciones', [ana], P, { datos: () => [['corridos', 'days', 10]] }).filas; assert.equal(v.bruto, 6000000, '900.000 ÷ 25 × 10 − 900.000 ÷ 30 × 10');
  const [q] = C.correr('quincena', [ana], P, { datos: () => [['dias', 'days', 15]] }).filas; assert.equal(q.bruto, 54000000); assert.equal(q.neto, 46440000);
  const [b] = C.correr('bono', [ana], P, { datos: () => [['bono', 'money', '150000.00']] }).filas; assert.deepEqual([b.bruto, b.descuentos, b.patronal], [15000000, 0, 0]);
});
test('casos: las horas olvidadas pagan lo mismo que si se hubieran cargado a tiempo', () => {
  for (const p of personas.filter((x, i) => i % 7 === 0 && !x.embargo && !x.hijos)) { const v = { ...SIN, extras50: 12 }, [x] = C.correr('olvido', [p], P, { novedades: new Map([[p.id, v]]) }).filas, [con] = M.liquidar([p], new Map([[p.id, v]]), { periodo: P }).filas, [sin] = M.liquidar([p], new Map([[p.id, SIN]]), { periodo: P }).filas; assert.ok(Math.abs(con.neto - sin.neto - x.neto) <= 5, p.nombre); }
});
test('casos: el retroactivo es la diferencia de cada mes y sólo para quien corresponde', () => {
  const nov = M.novedadesDe(personas, 71), basico = p => p.basico, mes = M.liquidar(personas, nov, { periodo: '2026-12', extra: p => ({ basico: basico(p) }) });
  const cero = C.diferencia(mes, nov, { porcentaje: 0, convenios: [1, 2, 3, 4], basico }), diez = C.diferencia(mes, nov, { porcentaje: 10, convenios: [3], basico });
  assert.ok([...cero.values()].every(v => v === 0)); assert.equal(diez.size, personas.filter(p => p.convenio === 3).length); assert.ok([...diez.values()].every(v => v > 0));
  const [limpio] = M.liquidar([ana], new Map([[ana.id, SIN]]), { periodo: '2026-12' }).filas, d = C.diferencia({ periodo: '2026-12', filas: [limpio] }, new Map([[ana.id, SIN]]), { porcentaje: 10, convenios: [2], basico }); assert.equal(d.get(ana.id), limpio.remunerativo / 10);
});
test('casos: los días se cuentan sobre un mes de 30 y un semestre de 180', () => {
  assert.deepEqual([['2027-01', 1, 31], ['2027-02', 1, 28], ['2027-01', 12, 31], ['2027-01', 31, 31], ['2027-01', 1, 18]].map(x => C.diasTrabajados(...x)), [30, 30, 20, 1, 18]);
  assert.deepEqual([['2027-01', 18], ['2027-03', 31], ['2027-06', 30], ['2027-07', 1], ['2027-12', 31]].map(x => C.diasDelSemestre(...x)), [18, 90, 180, 1, 180]); assert.deepEqual([0, 4, 5, 10, 15, 20, 35].map(corresponden), [10, 10, 15, 20, 25, 30, 30]);
});
test('casos: sin nadie elegido no calcula ni falla, y cada recorrido empieza de cero', () => {
  assert.deepEqual(C.correr('bono', [], P).filas, []); const a = casosIniciales(); a.final.dia = 3; a.listos.final = {}; assert.equal(casosIniciales().final.dia, 18); assert.deepEqual(casosIniciales().listos, {});
});

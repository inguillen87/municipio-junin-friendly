import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../assets/landing/vivo-modelo.js';
import * as C from '../assets/landing/vivo-circuitos.js';

// Los circuitos que no son el sueldo del mes. Todo inventado; los importes, del motor de la plataforma.
const personas = M.padron(), periodo = '2027-04';
const simple = { ...personas[62], basico: 100000000, anios: 0, titulo: 0, hijos: 0, afiliado: false, embargo: 0, convenio: 1, jornada: 140 };   // presentismo 8 %: 1.080.000 por mes

test('baja: la liquidación final se puede verificar a mano', () => {
  const f = C.baja(simple, { periodo, dia: 15, mejor: 0 }), c = k => f.conceptos.get(k);
  assert.equal(f.datos.mensual, 108000000); assert.equal(c('200'), 54000000, '15 de 30 días');
  assert.equal(f.datos.semestre, 105); assert.equal(c('210'), 31500000, 'medio sueldo por 105 de 180 días');
  assert.equal(f.datos.vacaciones, 7 + 4); assert.equal(c('220'), 47520000, '11 días a un veinticincoavo');
  assert.equal(c('500'), 9405000); assert.equal(c('510'), 2565000); assert.equal(c('520'), 0);
  assert.equal(f.neto, 54000000 + 31500000 + 47520000 - 9405000 - 2565000);
});
test('baja: las vacaciones no llevan aportes y el mejor sueldo manda en el aguinaldo', () => {
  const a = C.baja(simple, { periodo, dia: 15, mejor: 0 }), b = C.baja(simple, { periodo, dia: 15, mejor: 216000000 });
  assert.equal(a.remunerativo, a.bruto - a.conceptos.get('220')); assert.equal(b.conceptos.get('210'), 2 * a.conceptos.get('210')); assert.equal(b.conceptos.get('200'), a.conceptos.get('200'));
});
test('alta: cobra los días que trabajó y el mes entero si entró el primero', () => {
  const medio = C.alta(simple, { periodo, dia: 16 }); assert.equal(medio.dias, 15); assert.equal(medio.conceptos.get('100'), 50000000); assert.ok(medio.neto < medio.entero);
  assert.equal(C.alta(simple, { periodo, dia: 1 }).neto, medio.entero);
});
test('retroactivo: paga la diferencia de cada mes y nada más', () => {
  const meses = [1, 2, 3].map(k => ({ periodo: M.mesMenos(periodo, 4 - k), novedades: M.novedadesDe(personas, 70 + k), basico: p => p.basico }));
  const r = C.retroactivo(personas, 10, meses), nada = C.retroactivo(personas, 0, meses);
  assert.ok(nada.filas.every(f => f.neto === 0)); assert.equal(r.filas.length, 240);
  assert.equal(M.sumar(r.filas, 'remunerativo'), r.porMes.reduce((s, m) => s + m.total, 0));
  const f = r.filas[5], a = mes => M.liquidar(personas, mes.novedades, { periodo: mes.periodo }).filas[5].remunerativo, n = mes => M.liquidar(personas, mes.novedades, { periodo: mes.periodo, extra: p => ({ basico: Math.round(p.basico * 1.1) }) }).filas[5].remunerativo;
  assert.equal(f.conceptos.get('300'), meses.reduce((s, m) => s + n(m) - a(m), 0)); assert.equal(f.neto, f.bruto - f.descuentos);
});
test('corrección: las partes explican toda la diferencia y el recibo original queda igual', () => {
  const nov = { extras50: 4, extras100: 0, guardias: 0, ausencias: 0 }, c = C.correccion(simple, nov, { extras50: 10 }, periodo);
  const signo = k => (Number(k) >= 600 ? 0 : Number(k) >= 400 ? -1 : 1);
  assert.equal(c.partes.reduce((s, p) => s + signo(p.codigo) * p.cambio, 0), c.neto); assert.ok(c.neto > 0);
  assert.equal(c.antes.neto, M.liquidar([simple], new Map([[simple.id, nov]]), { periodo }).filas[0].neto);
});
test('la cuenta que se muestra nombra datos reales de la persona', () => {
  const f = C.baja(simple, { periodo, dia: 15, mejor: 0 });
  for (const [codigo, importe] of f.conceptos) { const x = C.explicar('final', f, codigo); assert.equal(x.total, importe); assert.ok(x.piezas.length > 1); }
  assert.deepEqual(C.explicar('final', f, '200').piezas.map(p => p.texto ?? p.signo), ['$ 1.080.000,00', '÷', '30', '×', '15']);
});
test('presupuesto: suma trece sueldos y dice hasta qué mes alcanza', () => {
  const mes = M.liquidar(personas, M.novedadesDe(personas, 77), { periodo }).filas, p = C.presupuesto(mes, mes);
  for (const s of p) { assert.ok(Math.abs(s.gasto - s.mensual * 13) <= 2); assert.equal(s.resto >= 0, s.hasta === 11); }
  assert.deepEqual(p.filter(s => s.resto < 0).map(s => s.nombre), ['Administración']);
  const sube = C.presupuesto(mes, M.paritaria(personas, M.novedadesDe(personas, 77), { porcentaje: 15, periodo }).filas); assert.ok(sube.filter(s => s.resto < 0).length > 2);
});

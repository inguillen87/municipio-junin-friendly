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

// ── Otras liquidaciones: retroactivo, vacaciones, bono y baja ──
const pagado = k => { const novedades = M.novedadesDe(personas, 70 + k), factor = { 3: 92, 2: 92, 1: 100 }[k]; return Object.assign(M.liquidar(personas, novedades, { periodo: M.mesMenos('2027-01', k), extra: p => ({ basico: Math.round(p.basico * factor / 100) }) }), { novedades, factor }); }, TODO = { kind: 'all', values: [] };
const otra = (tipo, datos, alcance = TODO, periodo = '2027-01') => M.liquidar(personas, new Map(), { periodo, tipo, alcance, extra: datos });
test('en vivo: el retroactivo paga exactamente la diferencia de cada mes, sólo a quien se elige', () => {
  const meses = [3, 2, 1].map(pagado), dif = meses.map(h => M.diferencia(personas, h, 8, TODO)), datos = p => ({ nombres: { retro1: 'de octubre' }, datos: dif.map((d, i) => [`retro${i + 1}`, 'money', d.get(p.id)]) }), r = otra('supplementary', datos);
  assert.equal(r.filas.length, 240); for (const f of r.filas) assert.equal(f.bruto, dif.reduce((s, d) => s + d.get(f.p.id), 0));
  assert.ok([...M.diferencia(personas, meses[0], 0, TODO).values()].every(v => v === 0), 'sin aumento no hay nada atrasado');
  const sector = otra('supplementary', datos, { kind: 'departments', values: ['2', '3'] }), de = personas.filter(p => [1, 2].includes(p.sector)); assert.deepEqual(new Set(sector.filas.map(f => f.p.id)), new Set(de.map(p => p.id)));
  const una = otra('supplementary', datos, { kind: 'contracts', values: [personas[5].id] }); assert.deepEqual(una.filas.map(f => f.p.id), [personas[5].id]); assert.equal(una.filas[0].neto, r.filas[5].neto);
  const corto = M.explicar(r.filas[0], {}, '185', { tipo: 'supplementary', extra: { datos: [['retro1', 'money', 100], ['retro2', 'money', 0], ['retro3', 'money', 0]] } }); assert.deepEqual(corto.piezas.map(p => p.texto), ['$ 1,00'], 'los meses sin diferencia no se muestran');
});
test('en vivo: una baja se puede verificar a mano', () => {
  const p = { ...personas[62], anios: 12, legajo: 1000, afiliado: true, embargo: 0 }, d = M.diasDeBaja(p, '2027-02', 12); assert.deepEqual(d, { mes: 12, semestre: 42, anterior: 4, deEste: 3, vacaciones: 7 });
  assert.equal(M.diasDeBaja(p, '2027-07', 31).semestre, 30, 'en julio el semestre vuelve a empezar'); assert.equal(M.diasDeBaja(p, '2027-12', 31).semestre, 180);
  const [f] = M.liquidar([p], new Map(), { periodo: '2027-02', tipo: 'final', extra: () => ({ mejor: 180000000, datos: [['sueldo', 'money', 150000000], ['diasmes', 'days', d.mes], ['diassem', 'days', d.semestre], ['diasvac', 'days', d.vacaciones]] }) }).filas, c = k => f.conceptos.get(k);
  // 1.500.000 ÷ 30 × 12 = 600.000; 1.800.000 ÷ 360 × 42 = 210.000; 1.500.000 ÷ 25 × 7 = 420.000. Las vacaciones no gozadas no llevan descuentos.
  assert.deepEqual(['200', '201', '202'].map(c), [60000000, 21000000, 42000000]); assert.deepEqual(['500', '510', '520'].map(c), [8910000, 2430000, 1620000]); assert.equal(f.neto, 123000000 - 12960000);
});
test('en vivo: vacaciones paga la diferencia entre dividir por 25 y por 30, y el bono con o sin aportes', () => {
  const v = otra('vacation', () => ({ datos: [['sueldo', 'money', 150000000], ['diasvac', 'days', 14]] })); assert.ok(v.filas.every(f => f.bruto === 14000000));
  const sin = otra('other', () => ({ datos: [['bono', 'money', 10000000], ['bonorem', 'money', 0]] })), con = otra('other', () => ({ datos: [['bono', 'money', 0], ['bonorem', 'money', 10000000]] }));
  assert.ok(sin.filas.every(f => f.neto === 10000000 && f.patronal === 0)); assert.deepEqual(M.retenciones(sin.filas), []); assert.ok(con.filas.every(f => f.neto <= 8600000 && f.patronal === 2520000));
});
test('en vivo: cada tipo de liquidación cierra con el banco y el asiento, y explica cada renglón', () => {
  const casos = { supplementary: () => ({ datos: [1, 2, 3].map(n => [`retro${n}`, 'money', 1234567 * n]) }), sac: () => ({ mejor: 123456789 }), vacation: p => ({ datos: [['sueldo', 'money', p.basico], ['diasvac', 'days', 7 + p.legajo % 21]] }), other: () => ({ datos: [['bono', 'money', 0], ['bonorem', 'money', 7777777]] }), final: p => ({ mejor: p.basico, datos: [['sueldo', 'money', p.basico], ['diasmes', 'days', 1 + p.legajo % 30], ['diassem', 'days', 1 + p.legajo % 180], ['diasvac', 'days', p.legajo % 35]] }) };
  for (const [tipo, datos] of Object.entries(casos)) {
    const { filas } = otra(tipo, datos), a = M.asiento(filas), neto = M.sumar(filas, 'neto'); assert.equal(a.debe, a.haber, tipo); assert.equal(M.BANCOS.reduce((s, _, i) => s + M.sumar(filas.filter(f => f.p.banco === i), 'neto'), 0), neto, tipo);
    for (const f of filas.filter((_, i) => i % 13 === 0)) { assert.equal(f.neto, f.bruto - f.descuentos); for (const [c, v] of f.conceptos) { const x = M.explicar(f, {}, c, { tipo, extra: datos(f.p) }); assert.equal(x.total, v); assert.ok(M.NOMBRE[c] && x.piezas.length, `${tipo} ${c}`); } }
  }
});
test('en vivo: con el mes cerrado no se cambia una novedad sin anular antes', () => {
  const pantalla = fs.readFileSync(new URL('../assets/landing/vivo.js', import.meta.url), 'utf8');
  assert.match(pantalla, /elegir = x => \{ if \(cerrado\(\)\) return;/); assert.match(pantalla, /if \(i === 0 && cerrado\(\)\) return;/); assert.match(pantalla, /anuladas\.push\(\{ titulo: 'Sueldo del mes'/);
});

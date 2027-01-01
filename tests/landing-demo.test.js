import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { EQUIPO, liquidar, pesos, recibo } from '../assets/landing/demo-modelo.js';
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('demo: el recibo cierra y las horas extra lo cambian', () => {
  const vos = EQUIPO[0], a = recibo(vos, 0), b = recibo(vos, 3);
  assert.equal(a.antiguedad, 7840000); assert.equal(a.bruto, 105840000); assert.equal(a.neto, 91022400);
  assert.equal(b.extras, 2756250); assert.ok(b.neto > a.neto);
  for (const r of [a, b]) { assert.equal(r.bruto, r.basico + r.antiguedad + r.extras); assert.equal(r.neto, r.bruto - r.jubilacion - r.obraSocial); assert.ok(Object.values(r).every(Number.isInteger)); }
});
test('demo: los totales suman, y avisa sólo a quien cambió mucho', () => {
  for (const horas of [0, 3]) {
    const l = liquidar(horas);
    assert.equal(l.neto, l.filas.reduce((s, f) => s + f.actual.neto, 0));
    assert.deepEqual(l.filas.filter(f => f.avisar).map(f => f.id), ['carla']);
  }
  assert.equal(pesos(91022400), '$ 910.224,00');
});
test('páginas públicas: no nombran organismos ni envían datos', () => {
  for (const f of ['producto.html', 'demo.html', 'vivo.html', 'assets/landing/vivo.js', 'assets/landing/vivo-modelo.js', 'assets/landing/vivo-casos.js', 'assets/landing/vivo-casos-modelo.js', 'assets/landing/vivo-buscar.js', 'assets/landing/vivo-preguntas.js', 'assets/landing/vivo-cuenta.js', 'assets/landing/vivo-calendario.js', 'scripts/portada/demo-informes.mjs', 'manuales.html', 'scripts/portada/manuales.mjs', 'assets/landing/demo.js', 'assets/landing/landing.js']) assert.doesNotMatch(read(f), /jun[ií]n|mendoza|\bGRH\b|\bGAF\b/i, f);
  for (const f of ['demo.js', 'vivo.js', 'vivo-modelo.js', 'vivo-casos.js', 'vivo-casos-modelo.js', 'vivo-buscar.js', 'vivo-preguntas.js', 'vivo-cuenta.js', 'vivo-calendario.js']) assert.doesNotMatch(read('assets/landing/' + f), /fetch\(|XMLHttpRequest|sendBeacon|localStorage|innerHTML\s*=.*nombre/);
});
test('páginas públicas: ninguna dirección está repetida en vercel.json', () => {
  const { rewrites, redirects } = JSON.parse(read('vercel.json')), vistas = new Map();
  for (const { source, destination } of [...redirects, ...rewrites]) vistas.set(source, [...(vistas.get(source) || []), destination]);
  for (const r of ['/', '/demo', '/vivo', '/guias', '/junin', '/manuales']) assert.equal(vistas.get(r)?.length, 1, r);
  assert.deepEqual(vistas.get('/manuales'), ['/modulos.html']);
});

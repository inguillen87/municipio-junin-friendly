import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { EQUIPO, archivoEjemplo, liquidar, pesos, recibo } from '../assets/landing/demo-modelo.js';
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('demo: el recibo cierra y las horas extra lo cambian', () => {
  const vos = EQUIPO[0], a = recibo(vos, 0), b = recibo(vos, 3);
  assert.equal(a.antiguedad, 7840000); assert.equal(a.bruto, 105840000); assert.equal(a.neto, 91022400);
  assert.equal(b.extras, 2756250); assert.ok(b.neto > a.neto);
  for (const r of [a, b]) { assert.equal(r.bruto, r.basico + r.antiguedad + r.extras); assert.equal(r.neto, r.bruto - r.jubilacion - r.obraSocial); assert.ok(Object.values(r).every(Number.isInteger)); }
});
test('demo: los totales suman, avisa sólo a quien cambió mucho y el archivo coincide', () => {
  for (const horas of [0, 3]) {
    const l = liquidar(horas);
    assert.equal(l.neto, l.filas.reduce((s, f) => s + f.actual.neto, 0));
    assert.deepEqual(l.filas.filter(f => f.avisar).map(f => f.id), ['carla']);
    assert.match(archivoEjemplo(l.filas), new RegExp('TOTAL;5;' + (l.neto / 100).toFixed(2).replace('.', ',')));
  }
  assert.equal(pesos(91022400), '$ 910.224,00');
});
test('páginas públicas: no nombran organismos ni envían datos', () => {
  for (const f of ['producto.html', 'demo.html', 'manuales.html', 'scripts/portada/manuales.mjs', 'assets/landing/demo.js', 'assets/landing/landing.js']) assert.doesNotMatch(read(f), /jun[ií]n|mendoza|\bGRH\b|\bGAF\b/i, f);
  assert.doesNotMatch(read('assets/landing/demo.js'), /fetch\(|XMLHttpRequest|sendBeacon|localStorage|innerHTML\s*=.*nombre/);
});
test('páginas públicas: ninguna dirección está repetida en vercel.json', () => {
  const { rewrites, redirects } = JSON.parse(read('vercel.json')), vistas = new Map();
  for (const { source, destination } of [...redirects, ...rewrites]) vistas.set(source, [...(vistas.get(source) || []), destination]);
  for (const r of ['/', '/demo', '/guias', '/junin', '/manuales']) assert.equal(vistas.get(r)?.length, 1, r);
  assert.deepEqual(vistas.get('/manuales'), ['/modulos.html']);
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import * as M from '../assets/landing/vivo-modelo.js';
import { corresponden } from '../assets/landing/vivo-casos-modelo.js';
import { pedidoPropio } from '../assets/landing/vivo-cuenta.js';

// La cuenta de quien cobra en /vivo: su recibo y sus licencias.
const rosa = M.padron().filter(p => p.convenio === 2)[41];
test('cuenta: el pedido llega a Personal con la misma forma que los demás y con su saldo', () => {
  assert.deepEqual(pedidoPropio(rosa, { tipo: 1, dia: 21, dias: 1 }), [rosa, 'Examen', 1, 12, 2, 'Pide el 21, desde su cuenta.']);
  const [p, tipo, dias, total, usados, nota] = pedidoPropio(rosa, { tipo: 0, dia: 18, dias: 3 }); assert.equal(p, rosa); assert.deepEqual([tipo, dias, total, usados], ['Vacaciones', 3, corresponden(rosa.anios), 5]); assert.match(nota, /del 18 al 20/);
});
test('cuenta: no promete la firma digital ni muestra datos de otra persona', () => {
  const t = fs.readFileSync(new URL('../assets/landing/vivo-cuenta.js', import.meta.url), 'utf8'); assert.doesNotMatch(t, /firm(a|ar|ado)\b/i); assert.doesNotMatch(t, /personas\b|padron\(/, 'recibe a una sola persona');
});

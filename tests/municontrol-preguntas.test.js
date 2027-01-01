import assert from 'node:assert/strict';
import test from 'node:test';
import * as M from '../assets/landing/vivo-modelo.js';
import { montoDe, nombrados, plano, porcentajeDe, responder, sugeridas } from '../assets/landing/vivo-preguntas.js';

// «Preguntá o buscá» de /vivo: entiende por palabras, calcula con el motor y respeta el permiso de quien pregunta.
const P = '2027-01', personas = M.padron(), nov = M.novedadesDe(personas, 77), historia = [5, 4, 3, 2, 1].map(k => M.liquidar(personas, M.novedadesDe(personas, 70 + k), { periodo: M.mesMenos(P, k) })), calc = M.liquidar(personas, nov, { periodo: P }); nov.get(personas[103].id).extras50 = 46; calc.cambios = M.comparar(calc, historia.at(-1));
const NORMAS = [['Ordenanza 1204', 'Escala', 'Vigente', 'Fija básicos.'], ['Decreto 318', 'Horas extra', 'Vigente', 'Tope de 30.'], ['Contrato 77', 'Relojes', 'Vence en 12 días', 'Repuestos.'], ['Resolución 45', 'Licencias', 'Vigente', '10 días.'], ['Expediente 2026-0193', 'Ropa', 'Espera firma', 'Hacienda.']];
const x = (ve = true, mes = calc) => ({ ve, calc: mes, aprobado: '', personas, periodo: P, mes: p => p, historia: () => historia, novedades: () => nov, base: () => ({ gente: personas, novedades: nov }), aguinaldo: () => M.liquidar(personas, new Map(), { periodo: P, tipo: 'sac', extra: () => ({ mejor: 120000000 }) }), ejemplos: [personas[103].nombre, personas[52].nombre], seVa: personas[52].id, siguiente: '2027-02', retroactivo: dicho => ({ ...M.retroactivo(personas, historia.slice(-2).map((m, k) => ({ ...m, novedades: M.novedadesDe(personas, 72 - k), basicoDe: p => p.basico })), { porcentaje: dicho ?? 8, periodo: P }), porcentaje: dicho ?? 8, meses: ['2026-11', '2026-12'] }), puede: v => ve || ['tablero', 'paritarias', 'normas'].includes(v), normas: NORMAS, licencias: [{ p: personas[20], tipo: 'Enfermedad', dias: 2 }], pendientes: () => [['relojes', 4], ['novedades', 0], ['calcular', mes ? 0 : 1]].map(([vista, n]) => ({ vista, titulo: vista, n, texto: vista })) });
const sin = t => t.replace(/\u00a0/g, ' ');

test('preguntas: lee porcentajes, importes y nombres como los escribe la gente', () => {
  assert.deepEqual(['aumento del 10 %', 'un 7,5 por ciento', 'veinte puntos', 'aumento de 12 a salud', 'bono de 200 mil', 'sin numero'].map(t => porcentajeDe(plano(t))), [10, 7.5, 20, 12, null, null]);
  assert.deepEqual(['bono de 200.000', '$ 200 mil', '1,5 millones', 'cien mil', '150000', 'el 20'].map(t => montoDe(plano(t))), [20000000, 20000000, 150000000, 10000000, 15000000, null]);
  assert.equal(nombrados(plano('¿Cuánto cobra Rosa F.?'), personas).length, 1); assert.ok(nombrados('cuanto cobra rosa', personas).length > 1); assert.equal(nombrados('legajo 1053', personas)[0].legajo, 1053); assert.equal(nombrados('bono de 1053', personas).length, 0); assert.equal(nombrados('cuanto cuesta el mes', personas).length, 0);
});
test('preguntas: todas las sugeridas tienen respuesta, antes y después de calcular', () => {
  for (const ve of [true, false]) for (const mes of [calc, null]) for (const t of sugeridas(x(ve, mes))) { const r = responder(t, x(ve, mes)); assert.ok(r?.valor && r.entendi && r.fuente, t); if (r.accion) assert.ok(x(ve).puede(r.accion.vista), t); }
});
test('preguntas: los importes son los del motor', () => {
  const costo = M.sumar(calc.filas, M.costo), diez = M.sumar(M.paritaria(personas, nov, { porcentaje: 10, convenios: [3], periodo: P }).filas, M.costo) - M.sumar(M.paritaria(personas, nov, { periodo: P }).filas, M.costo);
  assert.equal(sin(responder('cuánto gastamos en personal', x()).valor), sin(M.corto(costo))); const a = responder('cuanto cuesta un aumento del 10 % a salud', x()); assert.equal(sin(a.valor), `+ ${sin(M.corto(diez))} por mes`); assert.deepEqual(a.accion.cambia.par, { porcentaje: 10, fija: 0, convenios: [3] });
  const p = personas[52], f = M.liquidacionFinal(p, { periodo: '2027-02', dia: 20, vacaciones: 12, mensual: historia.at(-1).filas[52].remunerativo }).filas[0], b = responder(`si ${p.nombre} se va el 20`, x()); assert.equal(sin(b.valor), sin(M.pesos(f.neto))); assert.deepEqual([b.accion.vista, b.accion.cambia.baja.dia, b.accion.cambia.baja.vacaciones], ['movimientos', 20, 12]); assert.equal(responder(`si ${personas[8].nombre} se va el 20`, x()).accion.vista, 'personas');
  const r = responder('retroactivo del 10 %', x()); assert.match(r.entendi, /Retroactivo de un aumento del 10 %/); assert.equal(r.accion.cambia.tipo, 'supplementary'); assert.equal(sin(responder('bono de 200 mil a jardines', x()).valor), sin(M.corto(20000000 * personas.filter(p => p.convenio === 4).length)));
  assert.equal(sin(responder(`cuánto cobra ${p.nombre}`, x()).valor), sin(M.pesos(calc.filas[52].neto))); assert.match(responder('quién pasó el tope', x()).texto, new RegExp(personas[103].nombre.replace('.', '\\.') + ' pasó el tope, con 46'));
});
test('preguntas: el sector que se nombra es el que se contesta', () => {
  const salud = personas.filter(p => p.sector === 1); assert.equal(responder('cuántas personas hay en salud', x()).valor, `${salud.length} personas`); assert.match(responder('horas extra en salud', x()).entendi, /en Salud/); assert.ok(responder('horas extra en salud', x()).barras.every(([n]) => salud.some(p => p.nombre === n))); assert.match(responder('cuánto se paga de obra social', x()).entendi, /Aportes/);
});
test('preguntas: quien conduce recibe totales, nunca nombres ni sueldos de alguien', () => {
  const nombres = [...new Set(personas.map(p => p.nombre))];
  for (const t of ['cuánto cobra Rosa F.', 'legajo 1053', 'por qué cambió el sueldo de Rosa F.', 'si Rosa se va el 20']) { const r = responder(t, x(false)); assert.ok(r.candado, t); assert.equal(r.accion ?? null, null); assert.ok(!r.elegir, t); }
  for (const t of ['quién pasó el tope de horas', 'quién faltó más', 'quién cobra más', 'qué sueldos cambiaron mucho', 'licencias', 'faltas en salud', 'embargos', 'sueldo promedio', ...sugeridas(x(false))]) { const r = JSON.stringify(responder(t, x(false))); for (const n of nombres) assert.ok(!r.includes(n), `${t}: ${n}`); }
});
test('preguntas: quién cobra más', () => { const f = [...calc.filas].sort((a, b) => b.neto - a.neto)[0]; assert.equal(responder('quién cobra más', x()).valor, f.p.nombre); assert.equal(responder('quién cobra más', x(false)).candado, true); });
test('preguntas: si no entiende lo dice, y sin calcular no inventa', () => { assert.equal(responder('qué pasa si llueve', x()), null); assert.equal(responder('', x()), null); assert.equal(responder('por qué cambió el sueldo de Rosa F.', x(true, null)).valor, 'Falta calcular'); assert.equal(responder('qué sueldos cambiaron mucho', x(true, null)).valor, 'Falta calcular'); });

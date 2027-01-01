// Lo que no es un mes común: alguien que entra o se va, un aumento firmado tarde, horas que quedaron afuera, vacaciones, quincena y bono.
// Cada caso es una liquidación aparte, del tipo que le corresponde, y la calcula el mismo motor. Reglas e importes inventados.
import * as M from './vivo-modelo.js';

const { num, dato, con, por, mas, menos, sobre, veces } = M, TODOS = [1, 2, 3, 4], PIE = 'Ejemplo de la demo, sin norma real';
const porciento = key => ({ op: 'convert', value: dato(key, 'percent'), unit: 'coefficient', factor: '0.01', conversionReference: 'Porcentaje a coeficiente' });
const antiguedad = c => por(por(con('100'), num(c === 3 ? '0.015' : '0.02')), veces('anios', 'units')), proporcional = () => por(sobre(dato('basico'), num('30')), veces('dias', 'days'));
/** Lo que se descuenta y lo que aporta el municipio sobre los conceptos remunerativos de cada caso. */
const cargas = (base, { gremio = false, embargo = false } = {}) => [
  ['900', 'auxiliary', () => (base.length > 1 ? mas(...base.map(con)) : con(base[0]))], ['500', 'deduction', () => por(con('900'), num('0.11'))], ['510', 'deduction', () => por(con('900'), num('0.03'))],
  ...(gremio ? [['520', 'deduction', () => por(por(con('900'), num('0.02')), veces('afiliado', 'units'))]] : []), ...(embargo ? [['530', 'deduction', () => por(menos(menos(con('900'), con('500')), con('510')), porciento('embargo'))]] : []),
  ['600', 'employer_contribution', () => por(con('900'), num('0.16'))], ['610', 'employer_contribution', () => por(con('900'), num('0.06'))], ['620', 'employer_contribution', () => por(con('900'), num('0.032'))]];
const armar = (tipo, conceptos, cs = TODOS) => conceptos.flatMap(([code, nature, e]) => cs.map(c => ({ code, agreementCode: String(c), nature, unit: 'money', validFrom: '2024-01', validUntil: null, liquidationTypes: [tipo], ruleReference: PIE, rounding: { mode: 'half_up', precision: 2 }, expression: e(c) })));

/** id: [título, qué liquidación es, tipo del motor, reglas, nombres propios de sus conceptos] */
export const CASOS = {
  final: ['Alguien se va', 'Liquidación final', 'final', armar('final', [['100', 'remuneration', proporcional], ['105', 'remuneration', antiguedad], ['182', 'remuneration', () => por(sobre(dato('mejor'), num('360')), veces('semestre', 'days'))], ['190', 'non_remuneration', () => por(sobre(dato('basico'), num('25')), veces('pendientes', 'days'))], ...cargas(['100', '105', '182'])]), { 100: 'Días trabajados', 182: 'Aguinaldo proporcional', 190: 'Vacaciones sin usar' }],
  alta: ['Alguien entra', 'Mensual, por los días trabajados', 'monthly', M.REGLAS.map(r => (r.code === '100' && r.liquidationTypes[0] === 'monthly' ? { ...r, expression: proporcional() } : r)), { 100: 'Básico por los días trabajados' }],
  retro: ['El aumento se firmó tarde', 'Complementaria para todos', 'supplementary', armar('supplementary', [['160', 'remuneration', () => dato('diferencia')], ...cargas(['160'], { gremio: true, embargo: true })]), { 160: 'Retroactivo' }],
  olvido: ['Quedaron horas afuera', 'Complementaria para una persona', 'supplementary', armar('supplementary', [['120', 'remuneration', () => por(por(sobre(dato('basico'), veces('jornada', 'hours')), num('1.5')), veces('extras50', 'hours'))], ...cargas(['120'], { gremio: true })]), {}],
  vacaciones: ['Sale de vacaciones', 'Vacaciones', 'vacation', armar('vacation', [['150', 'remuneration', () => menos(por(sobre(dato('basico'), num('25')), veces('corridos', 'days')), por(sobre(dato('basico'), num('30')), veces('corridos', 'days')))], ...cargas(['150'])]), { 150: 'Plus por vacaciones' }],
  quincena: ['Cobran por quincena', 'Primera quincena', 'first_fortnight', armar('first_fortnight', [['100', 'remuneration', proporcional], ['105', 'remuneration', antiguedad], ...cargas(['100', '105'])]), { 100: 'Básico de la quincena' }],
  bono: ['Un bono para todos', 'Otra liquidación', 'other', [...armar('other', [['166', 'non_remuneration', () => dato('bono')]])], { 166: 'Bono extraordinario' }],
};
export const nombre = (caso, codigo) => CASOS[caso][4][codigo] ?? M.NOMBRE[codigo];

export const diasDelMes = p => new Date(Date.UTC(Number(p.slice(0, 4)), Number(p.slice(5)), 0)).getUTCDate();
/** Del primer día del semestre hasta ese día del mes, con tope de 180 como el aguinaldo entero. */
export const diasDelSemestre = (p, dia) => { const a = Number(p.slice(0, 4)), m = Number(p.slice(5)) - 1; return Math.min(180, Math.round((Date.UTC(a, m, dia) - Date.UTC(a, m < 6 ? 0 : 6, 1)) / 864e5) + 1); };
/** El mes se liquida sobre 30 días: quien trabajó el mes entero cobra 30, tenga el mes 28 o 31. */
export const diasTrabajados = (p, desde, hasta) => { const fin = diasDelMes(p); return desde === 1 && hasta === fin ? 30 : Math.min(30, hasta - desde + 1); };

/** Días de vacaciones según la antigüedad. Escala inventada. */
export const corresponden = anios => (anios < 5 ? 10 : anios < 10 ? 15 : anios < 15 ? 20 : anios < 20 ? 25 : 30);

const VACIA = { extras50: 0, extras100: 0, guardias: 0, ausencias: 0 };
/** Corre un caso. `datos` da, por persona, los datos propios del caso; `extra` y `novedades` son los de siempre. */
export function correr(caso, personas, periodo, { datos = () => [], extra = () => ({}), novedades = new Map() } = {}) {
  const [, , tipo, reglas] = CASOS[caso], por1 = p => ({ ...extra(p), datos: datos(p) });
  if (!personas.length) return { caso, filas: [], de: por1, novedades };   // sin nadie elegido no hay nada que calcular
  return { caso, ...M.liquidar(personas, novedades, { periodo, tipo, reglas, extra: por1 }), de: por1, novedades };
}
/** Lo que le corresponde a alguien que se va ese día. El aguinaldo sale del mejor sueldo del semestre en curso. */
export function liquidacionFinal(p, periodo, { dia, pendientes }, historia) {
  const mitad = x => `${x.slice(0, 4)}-${Number(x.slice(5)) > 6}`, entero = M.liquidar([p], new Map(), { periodo }).filas[0].remunerativo, mejor = Math.max(entero, ...historia.filter(h => mitad(h.periodo) === mitad(periodo)).map(h => h.filas.find(f => f.p.id === p.id).remunerativo));
  return correr('final', [p], periodo, { datos: () => [['dias', 'days', diasTrabajados(periodo, 1, dia)], ['semestre', 'days', diasDelSemestre(periodo, dia)], ['pendientes', 'days', pendientes]], extra: () => ({ mejor }) });
}
export const explicar = (r, fila, codigo) => M.explicar(fila, r.novedades.get(fila.p.id) ?? VACIA, codigo, { tipo: CASOS[r.caso][2], reglas: CASOS[r.caso][3], nombres: CASOS[r.caso][4], extra: r.de(fila.p) });

/** Un mes ya pagado, liquidado de nuevo con el aumento. Devuelve, por persona, lo que faltó pagarle. Las asignaciones ya pagadas no se tocan. */
export function diferencia(mes, novedades, { porcentaje, convenios, basico }) {
  const van = mes.filas.filter(f => convenios.includes(f.p.convenio)), nuevo = M.liquidar(van.map(f => f.p), novedades, { periodo: mes.periodo, extra: p => ({ basico: Math.round(basico(p) * (100 + porcentaje) / 100) }) }), viejo = new Map(van.map(f => [f.p.id, f.remunerativo]));
  return new Map(nuevo.filas.map(f => [f.p.id, f.remunerativo - viejo.get(f.p.id)]));
}

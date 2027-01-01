// MuniControl en vivo: los circuitos que no son «el sueldo del mes». Baja, alta a mitad de mes, retroactivo, corrección y presupuesto.
// Igual que en vivo-modelo.js: los importes los calcula el motor de la plataforma y todo lo demás es inventado.
import { calculateOwnPayroll } from '../own-payroll-engine.js';
import * as M from './vivo-modelo.js';

const PIE = 'Ejemplo de la demo, sin norma real';
const plata = c => `${Math.trunc(c / 100)}.${String(Math.abs(c) % 100).padStart(2, '0')}`;
const centavos = t => Math.round(Number(t) * 100);
const num = (value, unit = 'coefficient') => ({ op: 'literal', value: String(value), unit });
const dato = key => ({ op: 'input', key, unit: 'money' });
const con = code => ({ op: 'concept', code, stage: 'rounded' });
const veces = (key, unit = 'days') => ({ op: 'convert', value: { op: 'input', key, unit }, unit: 'coefficient', factor: '1', conversionReference: 'Cantidad sin unidad' });
const por = (left, right) => ({ op: 'multiply', left, right });
const sobre = (left, right) => ({ op: 'divide', left, right });
const mas = (left, right) => ({ op: 'add', left, right });

const descuentosDe = base => [
  ['500', 'Jubilación', 'deduction', por(con(base), num('0.11'))],
  ['510', 'Obra social', 'deduction', por(con(base), num('0.03'))],
  ['520', 'Cuota sindical', 'deduction', por(por(con(base), num('0.02')), veces('afiliado', 'units'))],
  ['600', 'Contribución jubilatoria', 'employer_contribution', por(con(base), num('0.16'))],
  ['610', 'Contribución obra social', 'employer_contribution', por(con(base), num('0.06'))],
];
/** Conceptos por tipo de liquidación del motor: `final` cierra la relación, `supplementary` paga diferencias. */
const REGLAS = {
  final: [
    ['200', 'Días trabajados', 'remuneration', por(sobre(dato('mensual'), num('30')), veces('dias'))],
    ['210', 'Aguinaldo proporcional', 'remuneration', sobre(por(por(dato('mejor'), num('0.5')), veces('semestre')), num('180'))],
    ['220', 'Vacaciones sin tomar', 'non_remuneration', por(sobre(dato('mensual'), num('25')), veces('vacaciones'))],
    ['900', 'Total remunerativo', 'auxiliary', mas(con('200'), con('210'))],
    ...descuentosDe('900'),
  ],
  supplementary: [['300', 'Diferencia de haberes', 'remuneration', dato('diferencia')], ...descuentosDe('300')],
};
export const NOMBRE = Object.fromEntries(Object.values(REGLAS).flat().map(([code, nombre]) => [code, nombre]));
const HECHOS = { mensual: 'sueldo habitual', dias: 'días trabajados', mejor: 'mejor sueldo del semestre', semestre: 'días del semestre', vacaciones: 'días sin tomar', afiliado: 'afiliación', diferencia: 'diferencia de los meses' };

const entradas = datos => Object.entries({ mensual: 0, mejor: 0, diferencia: 0, dias: 0, semestre: 0, vacaciones: 0, afiliado: 0, ...datos })
  .map(([key, value]) => ({ key, unit: ['mensual', 'mejor', 'diferencia'].includes(key) ? 'money' : key === 'afiliado' ? 'units' : 'days', value: ['mensual', 'mejor', 'diferencia'].includes(key) ? plata(value) : String(value), sourceReference: 'Dato inventado de la demo' }));
const H = ['d', 'e', 'f'].map(x => x.repeat(64));

/** Corre el motor con uno de los dos tipos. `casos`: [{ p, datos }]. */
export function liquidarAparte(tipo, periodo, casos) {
  const t0 = performance.now();
  const r = calculateOwnPayroll({
    version: 'own-payroll-input.v1', period: periodo, liquidationType: tipo, populationComplete: true, totalsPrecision: 2, selection: { kind: 'all', values: [] },
    sourceVersions: { population: H[0], rules: H[1], novelties: H[2] },
    rules: [1, 2, 3, 4].flatMap(c => REGLAS[tipo].map(([code, , nature, expression]) => ({ code, agreementCode: String(c), nature, unit: 'money', validFrom: '2024-01', validUntil: null, liquidationTypes: [tipo], ruleReference: PIE, rounding: { mode: 'half_up', precision: 2 }, expression }))),
    employees: casos.map(({ p, datos }) => ({ contractId: p.id, employeeNumber: String(p.legajo), agreementCode: String(p.convenio), departmentCode: String(p.sector + 1), inputs: entradas({ ...datos, afiliado: p.afiliado ? 1 : 0 }) })),
  });
  const filas = new Map(casos.map(({ p, datos }) => [p.id, { p, datos, conceptos: new Map() }]));
  for (const x of r.rows) if (x.nature !== 'auxiliary') filas.get(x.contractId).conceptos.set(x.conceptCode, centavos(x.amount));
  for (const t of r.employeeTotals) Object.assign(filas.get(t.contractId), { bruto: centavos(t.gross), remunerativo: centavos(t.remuneration), descuentos: centavos(t.deduction), neto: centavos(t.net), patronal: centavos(t.employer_contribution) });
  return { tipo, periodo, filas: [...filas.values()], ms: performance.now() - t0 };
}

const numero = t => Number(t).toLocaleString('es-AR', { maximumFractionDigits: 2 });
/** La cuenta de un renglón, pieza por pieza, leída de la misma regla que usó el motor. */
export function explicar(tipo, fila, codigo) {
  const buscar = code => REGLAS[tipo].find(r => r[0] === code)[3], datos = new Map(entradas({ ...fila.datos, afiliado: fila.p.afiliado ? 1 : 0 }).map(i => [i.key, i])), piezas = [];
  const leer = n => {
    if (n.op === 'literal') piezas.push({ texto: Number(n.value) < 1 ? `${numero(Number(n.value) * 100)} %` : numero(n.value), nombre: '' });
    else if (n.op === 'input') piezas.push({ texto: n.unit === 'money' ? M.pesos(centavos(datos.get(n.key).value)) : numero(datos.get(n.key).value), nombre: HECHOS[n.key] });
    else if (n.op === 'concept') piezas.push({ texto: M.pesos(n.code === '900' ? fila.remunerativo : fila.conceptos.get(n.code)), nombre: NOMBRE[n.code].toLowerCase() });
    else if (n.op === 'convert') leer(n.value);
    else { leer(n.left); piezas.push({ signo: { add: '+', multiply: '×', divide: '÷' }[n.op] }); leer(n.right); }
  };
  leer(buscar(codigo));
  return { piezas, total: fila.conceptos.get(codigo) };
}

// ── Baja ──
const diasDeVacaciones = anios => (anios < 5 ? 14 : anios < 10 ? 21 : anios < 20 ? 28 : 35);
/** Mes comercial de 30 días. `mejor`: el mejor remunerativo del semestre en curso. */
export function baja(p, { periodo, dia, mejor }) {
  const mensual = M.liquidar([p], new Map(), { periodo }).filas[0].remunerativo, mes = Number(periodo.slice(5)), dias = Math.min(30, dia), anuales = diasDeVacaciones(p.anios);
  const datos = { mensual, mejor: Math.max(mensual, mejor ?? 0), dias, semestre: ((mes - 1) % 6) * 30 + dias, vacaciones: Math.round(anuales / 2) + Math.round(anuales * ((mes - 1) * 30 + dias) / 360) };
  const r = liquidarAparte('final', periodo, [{ p, datos }]);
  return { ...r.filas[0], ms: r.ms };
}
// ── Alta a mitad de mes ──
/** El primer sueldo: las mismas reglas del mes, con el básico de los días que trabajó. */
export function alta(p, { periodo, dia }) {
  const dias = 31 - Math.min(30, dia), entero = M.liquidar([p], new Map(), { periodo }).filas[0];
  const fila = M.liquidar([p], new Map(), { periodo, extra: () => ({ basico: Math.round(p.basico * dias / 30) }) }).filas[0];
  return { ...fila, dias, entero: entero.neto };
}
// ── Retroactivo de una paritaria ──
/** `meses`: [{ periodo, novedades, basico: p => centavos }] ya pagados. Recalcula cada uno y paga sólo la diferencia remunerativa. */
export function retroactivo(personas, porcentaje, meses) {
  const t0 = performance.now(), diferencias = new Map(personas.map(p => [p.id, 0])), porMes = [];
  for (const m of meses) {
    const pagado = m.pagado ?? M.liquidar(personas, m.novedades, { periodo: m.periodo, extra: p => ({ basico: m.basico(p) }) });
    const nuevo = M.liquidar(personas, m.novedades, { periodo: m.periodo, extra: p => ({ basico: Math.round(m.basico(p) * (100 + porcentaje) / 100) }) });
    let total = 0;
    nuevo.filas.forEach((f, i) => { const d = f.remunerativo - pagado.filas[i].remunerativo; diferencias.set(f.p.id, diferencias.get(f.p.id) + d); total += d; });
    porMes.push({ periodo: m.periodo, total });
  }
  const r = liquidarAparte('supplementary', meses.at(-1).periodo, personas.map(p => ({ p, datos: { diferencia: diferencias.get(p.id) } })));
  return { ...r, porMes, ms: performance.now() - t0 };
}
// ── Corrección de un recibo ya pagado ──
/** El recibo original no se toca: se paga, o se descuenta, lo que cambió. */
export function correccion(p, novedad, cambio, periodo) {
  const [antes] = M.liquidar([p], new Map([[p.id, novedad]]), { periodo }).filas, [ahora] = M.liquidar([p], new Map([[p.id, { ...novedad, ...cambio }]]), { periodo }).filas;
  const codigos = [...new Set([...antes.conceptos.keys(), ...ahora.conceptos.keys()])];
  return { antes, ahora, partes: codigos.map(codigo => ({ codigo, cambio: (ahora.conceptos.get(codigo) ?? 0) - (antes.conceptos.get(codigo) ?? 0) })).filter(x => x.cambio), neto: ahora.neto - antes.neto };
}
// ── Presupuesto ──
const HOLGURA = [1.05, 1.11, 1.03, 0.97, 1.14, 1.2];
export const MESES_DEL_ANIO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
/** Lo votado para cada sector contra lo que se gasta en el año con el costo `actual`. Junio y diciembre llevan medio aguinaldo. */
export function presupuesto(base, actual) {
  return M.SECTORES.map((nombre, i) => {
    const de = filas => M.sumar(filas.filter(f => f.p.sector === i), M.costo), votado = Math.round(de(base) * 13 * HOLGURA[i] / 1e7) * 1e7, mensual = de(actual), acumulado = [];
    MESES_DEL_ANIO.forEach((_, m) => acumulado.push((acumulado[m - 1] ?? 0) + Math.round(mensual * (m === 5 || m === 11 ? 1.5 : 1))));
    const corte = acumulado.findIndex(x => x > votado);
    return { nombre, votado, mensual, acumulado, gasto: acumulado[11], resto: votado - acumulado[11], hasta: corte < 0 ? 11 : corte - 1 };
  });
}

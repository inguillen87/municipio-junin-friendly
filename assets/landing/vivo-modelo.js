// MuniControl en vivo: un municipio INVENTADO con todos sus circuitos. Personas, normas, importes y porcentajes son de mentira.
// Lo único real es el motor: los sueldos los calcula el mismo archivo que usa la plataforma (assets/own-payroll-engine.js).
import { calculateOwnPayroll } from '../own-payroll-engine.js';
import { evaluatePayrollExpression } from '../own-payroll-expression.js';
import { quantize } from '../own-payroll-exact.js';

export const MUNICIPIO = 'Municipalidad de Villa Ejemplo';
export const SECTORES = ['Servicios públicos', 'Salud', 'Jardines maternales', 'Administración', 'Obras', 'Cultura y deporte'];
export const CONVENIOS = { 1: 'Planta administrativa', 2: 'Obras y servicios', 3: 'Salud', 4: 'Jardines maternales' };
export const RELOJES = [['Palacio municipal', 3], ['Corralón', 0], ['Centro de salud', 1], ['Jardín central', 2], ['Polideportivo', 5]];
export const BANCOS = ['Banco Ejemplo', 'Banco Modelo'];
const NOMBRES = 'Ana Luis Marta Carla Diego Sofía Pablo Elena Jorge Lucía Martín Rosa Andrés Julia Raúl Paula Hugo Nora Iván Clara Tomás Silvia Bruno Irene Oscar Alma Félix Vera Simón Inés'.split(' '), LETRAS = 'ABCDEFGHILMNOPQRSTVZ';
const azar = s => () => { s = (s + 0x6D2B79F5) | 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const plata = c => `${Math.trunc(c / 100)}.${String(Math.abs(c) % 100).padStart(2, '0')}`, centavos = t => Math.round(Number(t) * 100), idDe = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** El mes que se está liquidando: hasta el día 14 todavía es el anterior. Así ningún ejemplo cae en un día que no llegó. */
export const mesEnCurso = hoy => { const d = new Date(hoy.getTime() - 3 * 36e5); d.setUTCDate(d.getUTCDate() - 14); return d.toISOString().slice(0, 7); };
const FERIADOS = new Set(['01-01', '03-24', '04-02', '05-01', '05-25', '06-20', '07-09', '10-12', '12-08', '12-25', '2027-02-08', '2027-02-09']), DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
/** Cuatro días hábiles del mes, con el nombre que les toca en el calendario. */
export function diasHabiles(periodo) {
  const r = []; for (let d = 3; r.length < 6; d++) { const f = new Date(Date.UTC(Number(periodo.slice(0, 4)), Number(periodo.slice(5)) - 1, d)), iso = f.toISOString().slice(0, 10); if (![0, 6].includes(f.getUTCDay()) && !FERIADOS.has(iso) && !FERIADOS.has(iso.slice(5))) r.push(`${DIAS[f.getUTCDay()]} ${d}`); }
  return [r[1], r[2], r[4], r[5]];
}
export const mesMenos = (p, n) => { const d = new Date(Date.UTC(Number(p.slice(0, 4)), Number(p.slice(5)) - 1 - n, 1)); return d.toISOString().slice(0, 7); };

// ── Padrón ──
const PLAN = [[1, 3, 62, 98e6, 140], [2, 0, 58, 86e6, 160], [2, 4, 34, 94e6, 160], [3, 1, 44, 112e6, 140], [4, 2, 27, 90e6, 120], [1, 5, 15, 88e6, 140]];   // convenio, sector, personas, básico, jornada
export function padron() {
  const r = azar(1810), personas = []; let n = 0;
  for (const [convenio, sector, cuantas, base, jornada] of PLAN) for (let k = 0; k < cuantas; k++) {
    n++; const nombre = `${NOMBRES[Math.floor(r() * NOMBRES.length)]} ${LETRAS[Math.floor(r() * LETRAS.length)]}.`, titulo = r() < 0.18 ? 20 : r() < 0.3 ? 10 : 0;
    personas.push({ id: idDe(n), legajo: 1000 + n, nombre, convenio, sector, jornada, basico: Math.round(base * (0.88 + r() * 0.5) / 1e5) * 1e5, anios: Math.floor(r() * 29), titulo: convenio === 4 ? 0 : titulo, hijos: r() < 0.45 ? 1 + Math.floor(r() * 3) : 0, afiliado: r() < 0.62, banco: r() < 0.7 ? 0 : 1, embargo: 0 });
  }
  for (const i of [11, 74, 130]) personas[i].embargo = 15;
  return personas;
}

// ── Reglas: el mismo lenguaje que usa la plataforma ──
const num = (value, unit = 'coefficient') => ({ op: 'literal', value: String(value), unit }), dato = (key, unit = 'money') => ({ op: 'input', key, unit }), con = code => ({ op: 'concept', code, stage: 'rounded' }), aux = code => ({ ...con(code) });
const por = (left, right) => ({ op: 'multiply', left, right }), mas = (...x) => x.reduce((left, right) => ({ op: 'add', left, right })), menos = (left, right) => ({ op: 'subtract', left, right }), sobre = (left, right) => ({ op: 'divide', left, right }), si = (left, operator, right, a, b) => ({ op: 'choose', condition: { op: 'compare', operator, left, right }, then: a, else: b });
const veces = (key, unit) => ({ op: 'convert', value: dato(key, unit), unit: 'coefficient', factor: '1', conversionReference: 'Cantidad sin unidad' });
const TODOS = [1, 2, 3, 4], PIE = 'Ejemplo de la demo, sin norma real';
// código, nombre, naturaleza, convenios, expresión por convenio
export const CONCEPTOS = [
  ['100', 'Sueldo básico', 'remuneration', TODOS, () => dato('basico')],
  ['105', 'Antigüedad', 'remuneration', TODOS, c => por(por(con('100'), num(c === 3 ? '0.015' : '0.02')), veces('anios', 'units'))],
  ['110', 'Presentismo', 'remuneration', [1, 2], () => si(dato('ausencias', 'days'), 'eq', num('0', 'days'), por(con('100'), num('0.08')), num('0', 'money'))],
  ['115', 'Título', 'remuneration', [1, 2, 3], () => por(con('100'), { op: 'convert', value: dato('titulo', 'percent'), unit: 'coefficient', factor: '0.01', conversionReference: 'Porcentaje a coeficiente' })],
  ['120', 'Horas extra al 50 %', 'remuneration', TODOS, () => por(por(sobre(con('100'), veces('jornada', 'hours')), num('1.5')), veces('extras50', 'hours'))],
  ['121', 'Horas extra al 100 %', 'remuneration', [1, 2], () => por(por(sobre(con('100'), veces('jornada', 'hours')), num('2')), veces('extras100', 'hours'))],
  ['130', 'Tarea riesgosa', 'remuneration', [2], () => por(con('100'), num('0.12'))],
  ['131', 'Guardias', 'remuneration', [3], () => por(num('38500.00', 'money'), veces('guardias', 'units'))],
  ['140', 'Estado docente', 'remuneration', [4], () => por(con('100'), num('0.15'))],
  ['165', 'Suma fija', 'non_remuneration', TODOS, () => dato('sumafija')],
  ['170', 'Asignación por hijo', 'non_remuneration', TODOS, () => si(con('900'), 'le', num('1500000.00', 'money'), por(num('52000.00', 'money'), veces('hijos', 'units')), por(num('31000.00', 'money'), veces('hijos', 'units')))],
  ['900', 'Total remunerativo', 'auxiliary', TODOS, c => mas(...CONCEPTOS.filter(x => x[2] === 'remuneration' && x[3].includes(c)).map(x => con(x[0])))],
  ['400', 'Inasistencias sin justificar', 'deduction', TODOS, () => por(sobre(con('100'), num('30')), veces('ausencias', 'days'))],
  ['500', 'Jubilación', 'deduction', TODOS, () => por(con('900'), num('0.11'))],
  ['510', 'Obra social', 'deduction', TODOS, () => por(con('900'), num('0.03'))],
  ['520', 'Cuota sindical', 'deduction', TODOS, () => por(por(con('900'), num('0.02')), veces('afiliado', 'units'))],
  ['530', 'Embargo judicial', 'deduction', TODOS, () => por(menos(menos(con('900'), con('500')), con('510')), { op: 'convert', value: dato('embargo', 'percent'), unit: 'coefficient', factor: '0.01', conversionReference: 'Porcentaje a coeficiente' })],
  ['600', 'Contribución jubilatoria', 'employer_contribution', TODOS, () => por(con('900'), num('0.16'))],
  ['610', 'Contribución obra social', 'employer_contribution', TODOS, () => por(con('900'), num('0.06'))],
  ['620', 'Riesgos del trabajo', 'employer_contribution', TODOS, () => por(con('900'), num('0.032'))],
];
const AGUINALDO = [['180', 'Aguinaldo', 'remuneration', () => por(dato('mejor'), num('0.5'))], ['500', 'Jubilación', 'deduction', () => por(con('180'), num('0.11'))], ['510', 'Obra social', 'deduction', () => por(con('180'), num('0.03'))], ['600', 'Contribución jubilatoria', 'employer_contribution', () => por(con('180'), num('0.16'))], ['610', 'Contribución obra social', 'employer_contribution', () => por(con('180'), num('0.06'))]];
const sobreTotal = parte => () => por(con('900'), num(parte)), TERCEROS_EXTRA = [['500', 'Jubilación', 'deduction', sobreTotal('0.11')], ['510', 'Obra social', 'deduction', sobreTotal('0.03')], ['600', 'Contribución jubilatoria', 'employer_contribution', sobreTotal('0.16')], ['610', 'Contribución obra social', 'employer_contribution', sobreTotal('0.06')]];
// Lo que se debe de meses anteriores cuando un aumento se firma tarde.
const RETROACTIVO = [['190', 'Retroactivo por aumento', 'remuneration', () => menos(dato('corresponde'), dato('cobrado'))], ['900', 'Total remunerativo', 'auxiliary', () => con('190')], ...TERCEROS_EXTRA, ['520', 'Cuota sindical', 'deduction', () => por(por(con('900'), num('0.02')), veces('afiliado', 'units'))]];
// Lo que se paga cuando alguien se va.
const FINAL = [
  ['200', 'Días trabajados', 'remuneration', () => por(sobre(dato('mensual'), num('30')), veces('diasmes', 'days'))],
  ['210', 'Aguinaldo proporcional', 'remuneration', () => por(sobre(por(dato('mejor'), num('0.5')), num('180')), veces('diassemestre', 'days'))],
  ['220', 'Vacaciones sin gozar', 'non_remuneration', () => por(sobre(dato('mensual'), num('25')), veces('diasvacaciones', 'days'))],
  ['900', 'Total remunerativo', 'auxiliary', () => mas(con('200'), con('210'))], ...TERCEROS_EXTRA,
];
export const NOMBRE = Object.fromEntries([...CONCEPTOS, ...AGUINALDO, ...RETROACTIVO, ...FINAL].map(c => [c[0], c[1]]));
export const REGLAS = [
  ...CONCEPTOS.flatMap(([code, , nature, cs, e]) => cs.map(c => ({ code, agreementCode: String(c), nature, unit: 'money', validFrom: '2024-01', validUntil: null, liquidationTypes: ['monthly'], ruleReference: PIE, rounding: { mode: 'half_up', precision: 2 }, expression: e(c) }))),
  ...[['sac', AGUINALDO], ['supplementary', RETROACTIVO], ['final', FINAL]].flatMap(([tipo, lista]) => lista.flatMap(([code, , nature, e]) => TODOS.map(c => ({ code, agreementCode: String(c), nature, unit: 'money', validFrom: '2024-01', validUntil: null, liquidationTypes: [tipo], ruleReference: PIE, rounding: { mode: 'half_up', precision: 2 }, expression: e(c) })))),
];

// ── Novedades ──
const VACIA = { extras50: 0, extras100: 0, guardias: 0, ausencias: 0 };
/** Lo que pasó en un mes: horas extra, guardias y ausencias. Siempre igual para el mismo mes. */
export function novedadesDe(personas, semilla) {
  const r = azar(semilla), m = new Map();
  for (const p of personas) { const v = { ...VACIA }; if (p.convenio === 2 && r() < 0.42) v.extras50 = 2 + Math.floor(r() * 13); if (p.convenio === 2 && r() < 0.16) v.extras100 = 2 + Math.floor(r() * 6); if (p.convenio === 1 && r() < 0.1) v.extras50 = 1 + Math.floor(r() * 6); if (p.convenio === 3) v.guardias = r() < 0.55 ? 2 + Math.floor(r() * 5) : 0; if (r() < 0.035) v.ausencias = 1 + Math.floor(r() * 2); m.set(p.id, v); }
  return m;
}
const entrada = (key, unit, value) => ({ key, unit, value: String(value), sourceReference: 'Dato inventado de la demo' });
const empleado = (p, v, extra = {}) => ({ contractId: p.id, employeeNumber: String(p.legajo), agreementCode: String(p.convenio), departmentCode: String(p.sector + 1), inputs: [entrada('basico', 'money', plata(extra.basico ?? p.basico)), entrada('anios', 'units', p.anios), entrada('jornada', 'hours', p.jornada), entrada('titulo', 'percent', p.titulo), entrada('hijos', 'units', p.hijos), entrada('afiliado', 'units', p.afiliado ? 1 : 0), entrada('embargo', 'percent', p.embargo), entrada('sumafija', 'money', plata(extra.sumafija ?? 0)), entrada('mejor', 'money', plata(extra.mejor ?? 0)), entrada('extras50', 'hours', v.extras50), entrada('extras100', 'hours', v.extras100), entrada('guardias', 'units', v.guardias), entrada('ausencias', 'days', v.ausencias), ...['corresponde', 'cobrado', 'mensual'].filter(k => k in extra).map(k => entrada(k, 'money', plata(extra[k]))), ...['diasmes', 'diassemestre', 'diasvacaciones'].filter(k => k in extra).map(k => entrada(k, 'days', extra[k]))] });
const H = ['a', 'b', 'c'].map(x => x.repeat(64));
/** Corre el motor de la plataforma. Devuelve por persona sus conceptos en centavos y los totales. */
export function liquidar(personas, novedades, { periodo = '2027-01', tipo = 'monthly', extra = () => ({}) } = {}) {
  const t0 = performance.now(), r = calculateOwnPayroll({ version: 'own-payroll-input.v1', period: periodo, liquidationType: tipo, populationComplete: true, totalsPrecision: 2, selection: { kind: 'all', values: [] }, sourceVersions: { population: H[0], rules: H[1], novelties: H[2] }, rules: REGLAS, employees: personas.map(p => empleado(p, novedades.get(p.id) ?? VACIA, extra(p))) });
  const filas = new Map(personas.map(p => [p.id, { p, conceptos: new Map() }]));
  for (const x of r.rows) if (x.nature !== 'auxiliary') filas.get(x.contractId).conceptos.set(x.conceptCode, centavos(x.amount));
  for (const t of r.employeeTotals) Object.assign(filas.get(t.contractId), { bruto: centavos(t.gross), remunerativo: centavos(t.remuneration), descuentos: centavos(t.deduction), neto: centavos(t.net), patronal: centavos(t.employer_contribution) });
  return { periodo, tipo, filas: [...filas.values()], ms: performance.now() - t0, renglones: r.rowCount };
}
export const sumar = (filas, k) => filas.reduce((s, f) => s + (typeof k === 'string' ? f[k] : k(f)), 0);
export const costo = f => f.bruto + f.patronal;
export const porConcepto = (filas, codigo) => filas.reduce((s, f) => s + (f.conceptos.get(codigo) ?? 0), 0);

// ── Explicar un importe: recorre la regla con los datos de esa persona ──
const DATOS = { basico: 'básico de la escala', anios: 'años de antigüedad', jornada: 'horas de jornada', titulo: 'título', hijos: 'hijos', afiliado: 'afiliación', embargo: 'embargo', extras50: 'horas al 50 %', extras100: 'horas al 100 %', guardias: 'guardias', ausencias: 'días sin justificar', sumafija: 'suma fija', mejor: 'mejor sueldo del semestre', corresponde: 'lo que correspondía', cobrado: 'lo que cobró', mensual: 'sueldo habitual', diasmes: 'días trabajados', diassemestre: 'días del semestre', diasvacaciones: 'días sin gozar' };
export const pesos = c => { const [e, d] = (Math.abs(c) / 100).toFixed(2).split('.'); return (c < 0 ? '-\u00a0' : '') + '$\u00a0' + e.replace(/\B(?=(\d{3})+$)/g, '.') + ',' + d; };
export const corto = c => { const m = c / 1e8; return Math.abs(m) >= 1 ? `$\u00a0${m.toLocaleString('es-AR', { maximumFractionDigits: 1 })}\u00a0M` : `$\u00a0${Math.round(c / 1e5).toLocaleString('es-AR')}\u00a0mil`; };
const numero = t => Number(t).toLocaleString('es-AR', { maximumFractionDigits: 4 });
/** [{ texto, nombre }] con cada pieza de la cuenta, en el orden en que se lee. */
export function explicar(fila, novedad, codigo, { tipo = 'monthly', extra = {} } = {}) {
  const regla = REGLAS.find(r => r.code === codigo && r.agreementCode === String(fila.p.convenio) && r.liquidationTypes[0] === tipo), datos = new Map(empleado(fila.p, novedad, extra).inputs.map(i => [i.key, i])), piezas = [];
  const valor = n => evaluatePayrollExpression(n, { consume() {}, inputs: datos, reference: x => { const r = REGLAS.find(y => y.code === x.code && y.agreementCode === String(fila.p.convenio) && y.liquidationTypes[0] === tipo), v = quantize(valor(r.expression), r.rounding).value; return { exact: v, value: v }; }, referenceName: x => x.code, trace: [] });
  const SIGNO = { add: '+', subtract: '−', multiply: '×', divide: '÷' };
  const leer = n => {
    if (n.op === 'literal') piezas.push({ texto: n.unit === 'money' ? pesos(centavos(n.value)) : Number(n.value) < 1 && Number(n.value) > 0 ? `${numero(Number(n.value) * 100)} %` : numero(n.value), nombre: '' });
    else if (n.op === 'input') { const i = datos.get(n.key); piezas.push({ texto: n.unit === 'money' ? pesos(centavos(i.value)) : n.unit === 'percent' ? `${numero(i.value)} %` : numero(i.value), nombre: DATOS[n.key] }); }
    else if (n.op === 'concept') piezas.push({ texto: pesos(centavos(quantize(valor(n), { mode: 'half_up', precision: 2 }).amount)), nombre: NOMBRE[n.code].toLowerCase() });
    else if (n.op === 'convert') leer(n.value);
    else if (n.op === 'choose') leer(valor(n.condition) ? n.then : n.else);
    else { const abre = ['multiply', 'divide'].includes(n.op) && ['add', 'subtract'].includes(n.left.op); if (abre) piezas.push({ signo: '(' }); leer(n.left); if (abre) piezas.push({ signo: ')' }); piezas.push({ signo: SIGNO[n.op] }); leer(n.right); }
  };
  leer(regla.expression); return { piezas, condicion: regla.expression.op === 'choose' ? (codigo === '110' ? (novedad.ausencias ? 'Tuvo ausencias sin justificar: no corresponde.' : 'No tuvo ausencias sin justificar: corresponde.') : 'El valor por hijo depende del total remunerativo.') : '', total: fila.conceptos.get(codigo) ?? 0 };
}

// ── Control, banco y contabilidad ──
/** Cada persona contra su mes anterior, con los conceptos que explican el cambio. */
export function comparar(ahora, antes) {
  const previo = new Map(antes.filas.map(f => [f.p.id, f]));
  return ahora.filas.map(f => { const a = previo.get(f.p.id), codigos = new Set([...f.conceptos.keys(), ...a.conceptos.keys()]), resta = c => ['400', '500', '510', '520', '530'].includes(c), partes = [...codigos].filter(c => Number(c) < 600).map(c => ({ codigo: c, cambio: ((f.conceptos.get(c) ?? 0) - (a.conceptos.get(c) ?? 0)) * (resta(c) ? -1 : 1) })).filter(x => x.cambio).sort((x, y) => Math.abs(y.cambio) - Math.abs(x.cambio));
    return { f, antes: a.neto, ahora: f.neto, variacion: (f.neto - a.neto) * 100 / a.neto, partes }; });
}
export const TERCEROS = [['500', 'Caja de jubilaciones', '600'], ['510', 'Obra social', '610'], ['520', 'Sindicato', null], ['530', 'Juzgados (embargos)', null], [null, 'Riesgos del trabajo', '620']];
export const retenciones = filas => TERCEROS.map(([a, nombre, b]) => ({ nombre, aporte: a ? porConcepto(filas, a) : 0, contribucion: b ? porConcepto(filas, b) : 0 })).filter(x => x.aporte + x.contribucion > 0);
/** Asiento del mes: el gasto por sector contra lo que hay que pagar. Debe y haber cierran al centavo. */
export function asiento(filas) {
  const ausencias = porConcepto(filas, '400'), debe = SECTORES.map((s, i) => { const x = filas.filter(f => f.p.sector === i); return { cuenta: `Personal, ${s}`, debe: sumar(x, 'bruto') - porConcepto(x, '400') }; }).filter(x => x.debe);
  const patronal = sumar(filas, 'patronal'), haber = [{ cuenta: 'Sueldos a pagar', haber: sumar(filas, 'neto') }, ...retenciones(filas).map(r => ({ cuenta: `${r.nombre} a pagar`, haber: r.aporte + r.contribucion }))];
  return { lineas: [...debe, { cuenta: 'Contribuciones patronales', debe: patronal }, ...haber], debe: sumar(debe, 'debe') + patronal, haber: sumar(haber, 'haber'), ausencias };
}
/** Cuánto cuesta una paritaria: porcentaje y suma fija para los convenios elegidos. */
export function paritaria(personas, novedades, { porcentaje = 0, fija = 0, convenios = TODOS, periodo } = {}) {
  const va = p => convenios.includes(p.convenio);
  return liquidar(personas, novedades, { periodo, extra: p => va(p) ? { basico: Math.round(p.basico * (100 + porcentaje) / 100), sumafija: fija } : {} });
}
/** Retroactivo: por cada mes ya pagado, lo que correspondía con el aumento menos lo que cobró. */
export function retroactivo(personas, meses, { porcentaje = 0, convenios = TODOS, periodo } = {}) {
  const total = (lista, id) => lista.reduce((t, m) => t + m.get(id), 0), porId = r => new Map(r.filas.map(f => [f.p.id, f.remunerativo])), cobrado = meses.map(porId);
  const corresponde = meses.map(m => porId(liquidar(personas, m.novedades, { periodo: m.periodo, extra: p => ({ basico: Math.round(m.basicoDe(p) * (convenios.includes(p.convenio) ? 100 + porcentaje : 100) / 100) }) })));
  const extra = p => ({ corresponde: total(corresponde, p.id), cobrado: total(cobrado, p.id) }); return { ...liquidar(personas, new Map(), { periodo, tipo: 'supplementary', extra }), extra };
}
/** Liquidación final de una persona: días del mes, aguinaldo proporcional y vacaciones sin gozar. */
export function liquidacionFinal(p, { periodo, dia, vacaciones, mensual, mejor = mensual }) {
  const extra = { mensual, mejor, diasmes: Math.min(30, dia), diassemestre: Math.min(180, (Number(periodo.slice(5)) - 1) % 6 * 30 + Math.min(30, dia)), diasvacaciones: vacaciones }; return { ...liquidar([p], new Map(), { periodo, tipo: 'final', extra: () => extra }), extra };
}

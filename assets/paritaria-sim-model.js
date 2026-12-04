// Simulador de paritaria (puro: sin red ni DOM). Toma el último mes cerrado en MuniControl (cierres propios, tipo
// mensual) y la escala vigente del maestro salarial, y estima cuánto costaría un aumento: costo mensual adicional, costo
// anual con aguinaldo, contribuciones patronales y cuántas personas alcanza, contra el costo del mes cerrado.
// Es una simulación: no propone, no guarda y no cambia nada. Devuelve sólo totales por convenio y clase.
//
// Supuestos (se muestran en pantalla y en cada archivo):
//  · el aumento se aplica sobre el básico (concepto 1) o, si se elige, sobre todo lo remunerativo del mes cerrado;
//  · contribuciones patronales: a cada persona se le aplican las mismas que tuvo en el cierre, con las alícuotas del
//    programa (jubilación 10,753 % y OSEP 7 %, las de SIPRESS); el bono no remunerativo sólo paga OSEP 7 %;
//  · garantía: quien después del aumento queda con menos remunerativo que la garantía recibe la diferencia (remunerativa);
//  · aguinaldo: medio sueldo por semestre, es decir un mes de lo remunerativo adicional por año, proporcional a los meses;
//  · todo se calcula en centavos exactos y se redondea al centavo por persona (mitad hacia arriba).
import {SIPRESS_RATES} from './own-f931-sipress.js';
import {trustedOwnManualSource} from './own-manual-source-model.js';

export const PARITARIA_RATES = Object.freeze([
  Object.freeze({code: '703', label: 'Contribución jubilatoria', rate: SIPRESS_RATES.employer}),
  Object.freeze({code: '701', label: 'Contribución OSEP', rate: SIPRESS_RATES.osepEmployer}),
]);
export const PARITARIA_BASIC_CODE = '1';
export const PARITARIA_TYPE = 'monthly';
const need = (ok, message) => { if (!ok) throw Object.assign(Error(message), {code: 'PARITARIA_INVALID'}); };

/** «12,5» o «12.5» → milésimas de punto (12500). Hasta tres decimales; entre 0 y 300 %. */
export function percentThousandths(text) {
  const m = /^\s*(\d{1,3})(?:[.,](\d{1,3}))?\s*%?\s*$/.exec(String(text ?? ''));
  need(m, 'Escribí el porcentaje con hasta tres decimales (por ejemplo 12,5).');
  const value = Number(m[1]) * 1000 + Number((m[2] ?? '').padEnd(3, '0'));
  need(value <= 300000, 'El porcentaje no puede superar 300 %.');
  return value;
}
/** «$ 150.000,50» / «150000.5» → centavos (BigInt). Vacío → null. */
export function pesosToCents(text, {allowEmpty = true} = {}) {
  const raw = String(text ?? '').replace(/[$\s]/g, '');
  if (!raw) { need(allowEmpty, 'Escribí un importe.'); return null; }
  // Con coma decimal, los puntos son de miles. Sin coma, un punto con 1 o 2 decimales es decimal.
  const normalized = raw.includes(',') ? raw.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(raw) ? raw.replace(/\./g, '') : raw;
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(normalized);
  need(m, 'Escribí el importe en pesos, con hasta dos decimales (por ejemplo 150.000,50).');
  return BigInt(m[1]) * 100n + BigInt((m[2] ?? '').padEnd(2, '0'));
}
/** Redondeo mitad hacia arriba de cents × milésimas / 100000 (un porcentaje con tres decimales). */
export function percentOf(cents, thousandths) {
  const n = BigInt(cents) * BigInt(thousandths), d = 100000n;
  if (n >= 0n) return (n + d / 2n) / d;
  return -((-n + d / 2n) / d);
}
const rateThousandths = rate => percentThousandths(String(rate).replace('.', ','));

/** Número de clase de un texto del padrón («Clase 10», «10», «CAT. 07») para cruzarlo con la escala del maestro. */
export const classNumber = value => { const m = /(\d{1,4})\s*$/.exec(String(value ?? '').trim()); return m ? String(Number(m[1])) : null; };
export const classKey = (agreement, category) => String(agreement) + '|' + (category ?? '');

/**
 * Personas del mes cerrado con lo necesario para simular. `categories`: Map contractId → clase (texto del padrón).
 * Sólo cuenta quien tiene liquidación mensual cerrada. No devuelve nombres ni documentos.
 */
export function paritariaBase(source, categories = new Map(), {basicCode = PARITARIA_BASIC_CODE} = {}) {
  trustedOwnManualSource(source);
  const people = [];
  let withoutMonthly = 0;
  for (const person of source.people) {
    const part = person.parts[PARITARIA_TYPE];
    if (!part) { withoutMonthly++; continue; }
    const concept = code => part.concepts.get(code)?.cents ?? 0n;
    const category = categories.get(person.contractId) ?? null;
    people.push(Object.freeze({
      agreement: String(part.agreement), category: typeof category === 'string' && category.trim() ? category.trim() : null,
      basic: concept(basicCode), remunerative: part.totals['993'].cents,
      nonRemunerative: part.totals['994'].cents + part.totals['995'].cents, employer: part.totals['990'].cents,
      contributions: Object.freeze(PARITARIA_RATES.filter(r => concept(r.code) > 0n).map(r => r.code)),
    }));
  }
  return Object.freeze({period: source.period, people: Object.freeze(people), withoutMonthly, issues: source.issues.length});
}

/** Escala del maestro vigente en `month`: Map «convenio|número de clase» → [importes en centavos]. */
export function paritariaScale(items, month) {
  const out = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || item.kind !== 'scale' || item.active !== true || item.unit !== 'money' || typeof item.value !== 'string') continue;
    if (!(item.validFrom <= month && (item.validUntil === null || item.validUntil === undefined || item.validUntil >= month))) continue;
    const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(item.value); if (!m) continue;
    const cents = BigInt(m[2]) * 100n + BigInt((m[3] ?? '').slice(0, 2).padEnd(2, '0'));
    const key = String(item.agreementCode) + '|' + classNumber(item.categoryCode);
    out.set(key, [...new Set([...(out.get(key) ?? []), cents])].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  }
  return out;
}

/** Normaliza lo que eligió la persona. Lanza un error con un texto claro si algo no se puede simular. */
export function paritariaParams(input = {}) {
  const mode = input.mode === 'amount' ? 'amount' : 'percent';
  const base = input.base === 'remunerative' ? 'remunerative' : 'basic';
  const value = mode === 'percent' ? percentThousandths(input.value) : pesosToCents(input.value, {allowEmpty: false});
  const bonus = pesosToCents(input.bonus) ?? 0n, guarantee = pesosToCents(input.guarantee);
  const months = Number(input.months ?? 12);
  need(Number.isInteger(months) && months >= 1 && months <= 12, 'Los meses de vigencia van de 1 a 12.');
  need(mode === 'amount' || value > 0 || bonus > 0n || guarantee !== null, 'Indicá un aumento, un bono o una garantía para simular.');
  const scope = input.scope === null || input.scope === undefined ? null : new Set(input.scope);
  need(scope === null || scope.size > 0, 'Elegí al menos un convenio o clase.');
  return Object.freeze({mode, base, value, bonus, guarantee, months, scope, osepOnBonus: input.osepOnBonus !== false});
}

const add = (target, key, value) => { target[key] = (target[key] ?? 0n) + value; };
const ZERO = () => ({people: 0, reached: 0, guaranteed: 0, basic: 0n, remunerative: 0n, nonRemunerative: 0n, employer: 0n,
  increase: 0n, guarantee: 0n, employerIncrease: 0n, bonus: 0n, bonusOsep: 0n});

/**
 * Simula. Devuelve totales del alcance, por convenio y por convenio-clase, y la comparación con el mes cerrado completo.
 * `scale` (opcional): resultado de paritariaScale para mostrar el básico de escala actual y simulado de cada clase.
 */
export function simulateParitaria(base, input, {scale = null} = {}) {
  need(base && Array.isArray(base.people), 'Primero buscá el último mes cerrado.');
  const p = paritariaParams(input), rates = new Map(PARITARIA_RATES.map(r => [r.code, rateThousandths(r.rate)]));
  const osep = rates.get('701');
  const groups = new Map(), month = ZERO(), scoped = ZERO();
  for (const person of base.people) {
    add(month, 'remunerative', person.remunerative); add(month, 'nonRemunerative', person.nonRemunerative); add(month, 'employer', person.employer); month.people++;
    const key = classKey(person.agreement, person.category);
    if (p.scope && !p.scope.has(key) && !p.scope.has(classKey(person.agreement, '*'))) continue;
    const g = groups.get(key) ?? {...ZERO(), agreement: person.agreement, category: person.category};
    groups.set(key, g);
    g.people++; add(g, 'basic', person.basic); add(g, 'remunerative', person.remunerative); add(g, 'nonRemunerative', person.nonRemunerative); add(g, 'employer', person.employer);
    if (person.remunerative <= 0n) continue; // sin haberes remunerativos en el mes: no se le simula nada
    const over = p.base === 'basic' ? person.basic : person.remunerative;
    const increase = p.mode === 'percent' ? percentOf(over, p.value) : over > 0n ? p.value : 0n;
    const after = person.remunerative + increase;
    const guarantee = p.guarantee !== null && after < p.guarantee ? p.guarantee - after : 0n;
    const deltaRem = increase + guarantee;
    let employerIncrease = 0n;
    for (const code of person.contributions) employerIncrease += percentOf(deltaRem, rates.get(code));
    const bonus = p.bonus, bonusOsep = p.osepOnBonus && person.contributions.includes('701') ? percentOf(bonus, osep) : 0n;
    if (deltaRem > 0n || bonus > 0n) g.reached++;
    if (guarantee > 0n) g.guaranteed++;
    add(g, 'increase', increase); add(g, 'guarantee', guarantee); add(g, 'employerIncrease', employerIncrease); add(g, 'bonus', bonus); add(g, 'bonusOsep', bonusOsep);
  }
  const finish = g => {
    const current = g.remunerative + g.nonRemunerative + g.employer, remIncrease = g.increase + g.guarantee;
    const monthly = remIncrease + g.employerIncrease + g.bonus + g.bonusOsep;
    // Aguinaldo: un mes de lo remunerativo adicional (y sus contribuciones) por año, proporcional a los meses de vigencia.
    const sac = ((remIncrease + g.employerIncrease) * BigInt(p.months) + 6n) / 12n;
    return {...g, current, remIncrease, monthly, sac, annual: monthly * BigInt(p.months) + sac,
      employerRate: g.remunerative > 0n ? Number(g.employer * 100000n / g.remunerative) / 1000 : null};
  };
  const rows = [...groups.values()].map(finish).sort((a, b) => Number(a.agreement) - Number(b.agreement) || String(a.agreement).localeCompare(String(b.agreement))
    || (Number(classNumber(a.category) ?? 1e9) - Number(classNumber(b.category) ?? 1e9)) || String(a.category ?? '').localeCompare(String(b.category ?? ''), 'es'));
  for (const r of rows) {
    const values = scale?.get(r.agreement + '|' + classNumber(r.category)) ?? null;
    // Sin lectura del maestro: undefined (no se sabe); con maestro y sin la clase: null (no tiene escala).
    r.scale = !scale ? undefined : values ? values.map(v => ({current: v, simulated: p.mode === 'percent' ? v + percentOf(v, p.value) : v + p.value})) : null;
  }
  for (const r of rows) for (const k of Object.keys(scoped)) if (typeof r[k] === 'bigint' || typeof r[k] === 'number') scoped[k] += r[k];
  const total = finish(scoped), whole = finish(month);
  const byAgreement = new Map();
  for (const r of rows) {
    const a = byAgreement.get(r.agreement) ?? {...ZERO(), agreement: r.agreement, category: null, classes: 0};
    for (const k of Object.keys(ZERO())) a[k] += r[k]; a.classes++; byAgreement.set(r.agreement, a);
  }
  return Object.freeze({
    period: base.period, params: p, rows, agreements: [...byAgreement.values()].map(a => ({...finish(a), classes: a.classes})), total,
    month: {people: whole.people, current: whole.current, employer: whole.employer, remunerative: whole.remunerative},
    // Comparación con el último mes cerrado: el costo del mes (remunerativo + no remunerativo + contribuciones).
    change: whole.current > 0n ? Number(total.monthly * 1000000n / whole.current) / 10000 : null,
    scopeChange: total.current > 0n ? Number(total.monthly * 1000000n / total.current) / 10000 : null,
  });
}

/** Opciones de alcance: convenios y, dentro de cada uno, sus clases, con cuántas personas tiene cada una. */
export function paritariaChoices(base) {
  const agreements = new Map();
  for (const p of base?.people ?? []) {
    const a = agreements.get(p.agreement) ?? {agreement: p.agreement, people: 0, classes: new Map()};
    a.people++; a.classes.set(p.category, (a.classes.get(p.category) ?? 0) + 1); agreements.set(p.agreement, a);
  }
  return [...agreements.values()].sort((a, b) => Number(a.agreement) - Number(b.agreement))
    .map(a => ({agreement: a.agreement, people: a.people, classes: [...a.classes].map(([category, people]) => ({category, people, key: classKey(a.agreement, category)}))
      .sort((x, y) => (Number(classNumber(x.category) ?? 1e9) - Number(classNumber(y.category) ?? 1e9)) || String(x.category ?? '').localeCompare(String(y.category ?? ''), 'es'))}));
}

// Formato
export function centsText(cents, {short = false} = {}) {
  const n = BigInt(cents), neg = n < 0n, abs = neg ? -n : n;
  if (short && abs >= 100000000n) {
    const millions = Number(abs / 10000n) / 10000; // pesos en millones con 4 decimales
    return (neg ? '−' : '') + '$ ' + millions.toLocaleString('es-AR', {maximumFractionDigits: 1, minimumFractionDigits: 1}) + ' M';
  }
  return (neg ? '−' : '') + '$ ' + (abs / 100n).toLocaleString('es-AR') + ',' + String(abs % 100n).padStart(2, '0');
}
export const percentText = thousandths => (thousandths / 1000).toLocaleString('es-AR', {maximumFractionDigits: 3}) + ' %';
export const agreementLabel = (code, names = {}) => names[code] ? 'Convenio ' + code + ' · ' + names[code] : 'Convenio ' + code;
export const classLabel = category => category === null ? 'Sin clase en el padrón' : category;

/** Supuestos en palabras: van en la pantalla, en el PDF y en el Excel. */
export function paritariaAssumptions(result) {
  const p = result.params;
  return [
    'Base: cierres propios de la liquidación mensual de ' + result.period + ' (' + result.month.people + ' personas). No incluye aguinaldo, vacaciones ni suplementarias de ese mes.',
    p.mode === 'percent' ? 'Aumento de ' + percentText(p.value) + ' sobre ' + (p.base === 'basic' ? 'el básico (concepto 1). Los adicionales que se calculan sobre el básico (antigüedad, título, etc.) no se recalculan: el costo real puede ser mayor.' : 'todo lo remunerativo del mes (cota superior: supone que todos los adicionales acompañan el aumento).')
      : 'Aumento fijo de ' + centsText(p.value) + ' por persona sobre ' + (p.base === 'basic' ? 'el básico' : 'lo remunerativo') + '.',
    p.bonus > 0n ? 'Bono no remunerativo de ' + centsText(p.bonus) + ' por persona' + (p.osepOnBonus ? ', con contribución OSEP de ' + PARITARIA_RATES[1].rate.replace('.', ',') + ' % (no paga jubilación ni aguinaldo).' : ' (sin contribuciones ni aguinaldo).') : 'Sin bono no remunerativo.',
    p.guarantee !== null ? 'Garantía de ' + centsText(p.guarantee) + ' remunerativos: quien queda por debajo recibe la diferencia, que paga contribuciones y aguinaldo.' : 'Sin garantía nueva.',
    'Contribuciones patronales: a cada persona las mismas que tuvo en el cierre, con las alícuotas del programa (' + PARITARIA_RATES.map(r => r.label.toLowerCase() + ' ' + r.rate.replace('.', ',') + ' %').join(' y ') + ').',
    'Costo anual: ' + p.months + (p.months === 1 ? ' mes' : ' meses') + ' de vigencia más el aguinaldo proporcional (un mes de lo remunerativo adicional por año).',
    'Es una simulación: no propone ni cambia la escala, las reglas ni ninguna liquidación.',
  ];
}

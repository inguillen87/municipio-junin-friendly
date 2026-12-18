// Programa docente real (paquete de convenios 5, 12, 13 y 14) con la garantía calculada, y un evaluador de sus reglas con
// entradas y conceptos sintéticos. Ningún importe corresponde a una persona: son números redondos inventados; los mínimos
// garantizados son los de agosto de 2026 (valores normativos de la DGE, no de personas).
import docentes from '../../assets/docentes-2026-11-data.js';
import {garantiaProgram, GARANTIA_AGOSTO_2026} from '../../assets/arraigo-garantia-compose.js';
import {evaluatePayrollExpression} from '../../assets/own-payroll-expression.js';
import {decimal, quantize} from '../../assets/own-payroll-exact.js';

export const baseDefinition = () => ({namespaceVersion: 'own-payroll-namespaces.v2', rules: structuredClone(docentes.collections.rules), bindings: structuredClone(docentes.collections.bindings),
  periodParticipation: {version: 'own-period-participation.v1', fullPeriod: 'neutral_fraction', treatments: structuredClone(docentes.treatments), fixedValidity: 'reject'}});
export const PERIOD = '2026-12';
export const composed = (options = {}) => garantiaProgram(baseDefinition(), {period: PERIOD, ...options});

const fixed = q => { const neg = q.n < 0n, n = neg ? -q.n : q.n; return (neg ? '-' : '') + (n / q.d) + '.' + String((n % q.d) * 100n / q.d).padStart(2, '0'); };
/** Evalúa la regla `code` del convenio con las reglas de `definition` vigentes en `period`. Los conceptos se dan; los
 *  auxiliares se calculan con su regla. Devuelve el importe redondeado a centavos como texto. */
export function evaluateRule(definition, agreementCode, code, {inputs = {}, concepts = {}, auxiliary = false, period = PERIOD} = {}) {
  const pick = (c, aux) => definition.rules.filter(r => r.agreementCode === agreementCode && r.code === c && (r.nature === 'auxiliary') === aux && r.liquidationTypes.includes('monthly')
    && r.validFrom <= period && (r.validUntil === null || r.validUntil >= period)).sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
  const map = new Map(Object.entries(inputs).map(([key, [unit, value]]) => [key, {unit, value: String(value)}]));
  const cache = new Map();
  const run = r => { if (!r) throw new Error('falta la regla'); return evaluatePayrollExpression(r.expression, {consume() {}, inputs: map, quantity() { throw new Error('sin cantidades'); }, referenceName: n => n.code, trace: [],
    reference: n => {
      if (n.op === 'concept') { const v = decimal(String(concepts[n.code] ?? '0')); return {exact: v, value: v}; }
      if (!cache.has(n.code)) { const v = run(pick(n.code, true)); cache.set(n.code, {exact: v, value: quantize(v, {mode: 'half_up', precision: 2}).value}); }
      return cache.get(n.code);
    }}); };
  return fixed(quantize(run(pick(code, auxiliary)), {mode: 'half_up', precision: 2}).value);
}

/** Entradas de una persona sintética: años de antigüedad, inasistencias (días) u horas del mes, y novedades 195/199. */
export function teacherInputs(agreementCode, {years = 5, absences = 0, hours = 0, novelty195 = null, novelty199 = null, fixed = null, minimums = GARANTIA_AGOSTO_2026.minimums, coefficient = GARANTIA_AGOSTO_2026.coefficient} = {}) {
  const i = {c1r7AntiguedadTotal: ['units', years], c1r7Inasistencias: ['days', absences], c1r7HorasContrato: ['hours', hours], garantia195Coeficiente: ['coefficient', coefficient]};
  for (const t of ['1', '2', '3', '4', '5']) i['garantia195Minimo' + t] = ['money', minimums[t]];
  i[`doc${agreementCode}P195`] = ['coefficient', novelty195 == null ? '0' : '1']; i[`doc${agreementCode}I195`] = ['money', novelty195 ?? '0'];
  i[`doc${agreementCode}P199`] = ['coefficient', novelty199 == null ? '0' : '1']; i[`doc${agreementCode}I199`] = ['money', novelty199 ?? '0'];
  for (const code of ['195', '199']) { const v = fixed?.[code]; i[`garantia${code}FijaP`] = ['coefficient', v == null ? '0' : '1']; i[`garantia${code}FijaI`] = ['money', v ?? '0']; }
  for (const code of ['70', '144']) { const v = fixed?.[code]; i[`concepto${code}FijaP`] = ['coefficient', v == null ? '0' : '1']; i[`concepto${code}FijaI`] = ['money', v ?? '0']; }
  return i;
}

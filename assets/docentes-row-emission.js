// Emisión de renglones de las asignaciones 302 y 306 en los convenios docentes (5, 12, 13 y 14).
// El paquete docente trajo sólo la política del 306 del convenio 5. Con la emisión de renglones activa en el programa,
// la base exige al menos una política vigente por convenio y la corrida de 12, 13 y 14 se rechazaba entera
// (POLICY_SUCCESSION_INVALID al capturar: lista vacía). Acá se completan, con la misma regla que 1, 4 y 6:
// el renglón se omite del recibo si la persona tiene 14 días o menos o cantidad 0 de esa asignación.
import {normalizeRowEmissionPolicies, rowEmissionPolicyKey, OWN_PAYROLL_ROW_EMISSION_V2_VERSION} from './own-payroll-row-emission.js';

export const DOCENTES_ROW_EMISSION_AGREEMENTS = Object.freeze(['5', '12', '13', '14']);
export const DOCENTES_ROW_EMISSION_CONCEPTS = Object.freeze(['302', '306']);
const PERIOD = '2026-11';
const order = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const applies = (x, period) => x.validFrom <= period && (x.validUntil === null || x.validUntil >= period);
// Misma evidencia y decisión que las políticas de 1, 4 y 6 (302/306 sin derecho no aparecen en recibo).
const TEMPLATE_SHA256 = 'ecc4bb0d2097ecb897fa8acb1cf344ff7a34583092036cd0b642f681bb939179';

function template(def) {
  const v2 = (def.rowEmissionPolicies ?? []).filter(p => p.version === OWN_PAYROLL_ROW_EMISSION_V2_VERSION && p.sourceSha256 === TEMPLATE_SHA256
    && p.liquidationType === 'monthly' && DOCENTES_ROW_EMISSION_CONCEPTS.includes(p.conceptCode));
  return v2.find(p => p.agreementCode === '5') ?? v2.find(p => p.agreementCode === '1') ?? v2[0] ?? null;
}

/** Políticas de emisión que faltan para 302/306 mensual de noviembre 2026 en los convenios docentes del programa. */
export function docentesRowEmissionMissing(def, period = PERIOD) {
  if (!def || def.rowEmissionVersion !== OWN_PAYROLL_ROW_EMISSION_V2_VERSION || !Array.isArray(def.rowEmissionPolicies)) return [];
  const base = template(def);
  if (!base) return [];
  const out = [];
  for (const agreementCode of DOCENTES_ROW_EMISSION_AGREEMENTS) {
    const monthly = (def.rules ?? []).filter(r => r.agreementCode === agreementCode && applies(r, period) && r.liquidationTypes.includes('monthly'));
    if (!monthly.length) continue;
    for (const conceptCode of DOCENTES_ROW_EMISSION_CONCEPTS) {
      if (def.rowEmissionPolicies.some(p => p.agreementCode === agreementCode && p.conceptCode === conceptCode && p.liquidationType === 'monthly'
        && (p.version === OWN_PAYROLL_ROW_EMISSION_V2_VERSION ? applies(p, period) : p.period === period))) continue;
      // Sólo si el convenio liquida ese concepto como no remunerativo en dinero y tiene sus cantidades exactas (como exige la base).
      const rule = monthly.filter(r => r.code === conceptCode && r.nature !== 'auxiliary');
      const phase = code => (def.quantityPhases ?? []).filter(q => q.agreementCode === agreementCode && q.code === code && applies(q, period) && q.liquidationTypes.includes('monthly'));
      if (rule.length !== 1 || rule[0].nature !== 'non_remuneration' || rule[0].unit !== 'money') continue;
      const days = phase('1'), units = phase(conceptCode);
      if (days.length !== 1 || units.length !== 1 || days[0].unit !== 'days' || units[0].unit !== 'units') continue;
      out.push({...structuredClone(base), policyId: `c${agreementCode}.nov2026.row-emission.${conceptCode}`, supersedes: null,
        agreementCode, conceptCode, validFrom: period, validUntil: null, liquidationType: 'monthly',
        conditions: [
          {unit: 'days', stage: days[0].stage, value: '14', operator: 'gt', valueDomain: 'nonnegative_integer', quantityCode: '1'},
          {unit: 'units', stage: units[0].stage, value: '0', operator: 'gt', valueDomain: 'nonnegative_integer', quantityCode: conceptCode}]});
    }
  }
  return out;
}

/** Copia del programa con las políticas que faltan, validadas y en el orden canónico. */
export function withDocentesRowEmission(def, period = PERIOD) {
  const added = docentesRowEmissionMissing(def, period);
  if (!added.length) return {def, added: []};
  const next = structuredClone(def);
  next.rowEmissionPolicies = [...next.rowEmissionPolicies, ...structuredClone(added)];
  normalizeRowEmissionPolicies(next.rowEmissionPolicies, next.rowEmissionVersion);
  next.rowEmissionPolicies.sort((a, b) => order(rowEmissionPolicyKey(a), rowEmissionPolicyKey(b)));
  return {def: next, added: added.map(p => p.agreementCode + '/' + p.conceptCode)};
}

// Modo de convivencia con GRH: se apaga al dejar GRH.
// Mientras la municipalidad liquide en paralelo con GRH, cada importe de concepto se redondea a centavos y después se
// guarda en precisión simple, como hace GRH (assets/grh-single-precision.js). Ejemplos de noviembre de 2026: una
// antigüedad exacta de 547.877,93 GRH la guarda como 547.877,94, y una de 287.635,91 como 287.635,90.
// Es el modo de redondeo de la regla «grh_single_precision» (precisión 2; migración 310). Se versiona como cualquier
// regla: desde el mes elegido, por convenio. Encenderlo y apagarlo son propuestas del programa que aprueba otra persona.
//
// Sólo cambia el redondeo de las reglas de concepto (no auxiliares) en pesos con redondeo half_up a 2 decimales. Los
// auxiliares (totales 993, 994, 996…) siguen exactos: suman los importes guardados, como exige el cierre oficial.
import {ownProgramRuleKey} from './own-payroll-program-model.js';

export const GRH_MODE = 'grh_single_precision';
export const GRH_COEXISTENCE_AGREEMENTS = Object.freeze(['1', '2', '4', '5', '6', '7', '11', '12', '13', '14']);
export const GRH_COEXISTENCE_FROM = '2026-11';
export const GRH_COEXISTENCE_LABEL = 'Modo de convivencia con GRH; se apaga al dejar GRH';

const month = v => typeof v === 'string' && /^(19|20)[0-9]{2}-(0[1-9]|1[0-2])$/.test(v);
const previousMonth = p => { const [y, m] = p.split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); };
const fail = (code, message) => { throw Object.assign(new Error(message), {code}); };
const HALF_UP = {precision: 2, mode: 'half_up'}, GRH = {precision: 2, mode: GRH_MODE};
const same = (r, p) => r.rounding?.mode === p.mode && r.rounding?.precision === p.precision;
// Un importe declarado que pasa tal cual (la regla es sólo «input»: novedad, ajuste declarado, importe forzado) ya viene
// en centavos y sus políticas exigen half_up: no se toca.
const passthrough = r => r.expression?.op === 'input';
const target = (r, on) => r.nature !== 'auxiliary' && r.unit === 'money' && !passthrough(r) && same(r, on ? HALF_UP : GRH);

/** Enciende (on = true) o apaga (on = false) el modo de convivencia desde `from` en los convenios pedidos.
 *  Una regla que empieza en `from` o después cambia su redondeo; una que empezó antes se cierra en el mes anterior y
 *  sigue en una copia desde `from` con el redondeo nuevo (y el mismo tratamiento de período parcial). */
export function grhCoexistenceProgram(definition, {from = GRH_COEXISTENCE_FROM, on = true, agreements = GRH_COEXISTENCE_AGREEMENTS} = {}) {
  if (!month(from)) fail('GRH_MODE_PERIOD', 'Indicá el mes desde el que vale.');
  const def = structuredClone(definition), ns = def.namespaceVersion, treatments = def.periodParticipation?.treatments;
  const report = {changed: 0, split: 0, byAgreement: {}, untouched: {}};
  const reference = r => ((on ? 'Convivencia con GRH desde ' : 'Fin de la convivencia con GRH desde ') + from + ' (centavos' + (on ? ' y precisión simple' : ' exactos') + '). ' + r.ruleReference).slice(0, 180).trim();
  const added = [];
  for (const r of def.rules) {
    if (!agreements.includes(r.agreementCode) || (r.validUntil != null && r.validUntil < from)) continue;
    if (!target(r, on)) { if (r.nature !== 'auxiliary' && r.unit === 'money' && !passthrough(r) && !same(r, on ? GRH : HALF_UP)) report.untouched[r.agreementCode] = (report.untouched[r.agreementCode] ?? 0) + 1; continue; }
    report.byAgreement[r.agreementCode] = (report.byAgreement[r.agreementCode] ?? 0) + 1;
    if (r.validFrom >= from) { r.rounding = {...(on ? GRH : HALF_UP)}; r.ruleReference = reference(r); report.changed++; continue; }
    const oldKey = ownProgramRuleKey(r, ns);
    const copy = {...structuredClone(r), validFrom: from, rounding: {...(on ? GRH : HALF_UP)}};
    copy.ruleReference = reference(r);
    r.validUntil = previousMonth(from);
    added.push(copy); report.split++;
    if (treatments) { const t = treatments.find(x => x.ruleKey === oldKey); const key = ownProgramRuleKey(copy, ns); if (!treatments.some(x => x.ruleKey === key)) treatments.push(t ? {...structuredClone(t), ruleKey: key} : {ruleKey: key, reference: 'Mismo cálculo que la regla anterior; sólo cambia el redondeo (convivencia con GRH).', treatment: 'declared_formula'}); }
  }
  def.rules.push(...added);
  return {definition: def, report};
}

/** Cuántas reglas de concepto en pesos de cada convenio usan el modo en `period` (para el estado de la pantalla). */
export function grhCoexistenceState(definition, period) {
  const out = {};
  for (const r of definition.rules) {
    if (r.nature === 'auxiliary' || r.unit !== 'money' || !(r.validFrom <= period && (r.validUntil == null || r.validUntil >= period))) continue;
    const o = out[r.agreementCode] ??= {grh: 0, other: 0}; if (same(r, GRH)) o.grh++; else o.other++;
  }
  return out;
}

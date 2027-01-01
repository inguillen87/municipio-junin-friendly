// Correcciones puntuales de reglas ya aprobadas: la regla vigente se cierra el mes anterior y la nueva rige desde
// su mes (nunca se reescribe un mes ya liquidado). El tratamiento del período parcial se copia de la regla cerrada.
import {participationRuleKey as ruleKey} from './own-period-participation-program.js';
const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}' : JSON.stringify(v);
const scope = r => [r.agreementCode, r.nature, r.code, [...r.liquidationTypes].sort().join(',')].join('|');
const prevMonth = m => { const [y, n] = m.split('-').map(Number); return n === 1 ? `${y - 1}-12` : `${y}-${String(n - 1).padStart(2, '0')}`; };

/** Correcciones que el programa todavía no tiene. */
export function pendingRuleFixes(def, fixes = []) {
  return fixes.filter(f => !def?.rules?.some(r => scope(r) === scope(f) && r.validFrom === f.validFrom && canon(r) === canon(f)));
}
/** Entradas nuevas que piden las correcciones (por ejemplo un indicador de novedad fija) y su cobertura de fuente. */
export function pendingBindingFixes(def, bindings = []) {
  return bindings.filter(b => !def?.bindings?.some(x => x.agreementCode === b.agreementCode && x.key === b.key));
}
function applyCoverage(def, items) {
  for (const c of items) for (const p of def.sourceCoveragePolicies ?? []) {
    if (p.agreementCode !== c.agreementCode || p.validFrom < c.fromPeriod || p.nativeInputs.some(x => x.code === c.nativeInput.code)) continue;
    p.nativeInputs = [...p.nativeInputs, structuredClone(c.nativeInput)].sort((a, b) => a.code < b.code ? -1 : a.code > b.code ? 1 : 0);
  }
}

/** Aplica las correcciones sobre una copia del programa. */
export function applyRuleFixes(live, fixes = [], extra = {}) {
  const def = structuredClone(live), applied = [];
  for (const b of pendingBindingFixes(def, extra.bindings ?? [])) { def.bindings.push(structuredClone(b)); applied.push(`${b.agreementCode}/entrada ${b.key}`); }
  applyCoverage(def, extra.coverage ?? []);
  for (const f of pendingRuleFixes(def, fixes)) {
    const cur = def.rules.find(r => scope(r) === scope(f) && r.validFrom < f.validFrom && (r.validUntil === null || r.validUntil >= f.validFrom));
    if (!cur) throw new Error(`No se encontró la regla vigente ${f.code} del convenio ${f.agreementCode} para corregir.`);
    if (def.rules.some(r => scope(r) === scope(f) && r.validFrom >= f.validFrom)) throw new Error(`La regla ${f.code} del convenio ${f.agreementCode} ya tiene cambios desde ${f.validFrom}; revisala antes.`);
    const oldKey = ruleKey(cur);
    cur.validUntil = prevMonth(f.validFrom);
    def.rules.push(structuredClone(f));
    const t = def.periodParticipation?.treatments?.find(x => x.ruleKey === oldKey);
    if (t) def.periodParticipation.treatments.push({...t, ruleKey: ruleKey(f)});
    applied.push(`${f.agreementCode}/${f.code}`);
  }
  return {def, applied};
}

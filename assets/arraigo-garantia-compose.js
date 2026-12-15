// Garantía provincial docente (195/199) e incentivo de arraigo municipal (97): el cálculo que la oficina hacía en Excel
// («LISTADO DE GARANTIAS PROV 195», «LISTADO DE CLAUSULAS GTIA 195» e «INCENTIVO ARRAIGO 97») pasa a MuniControl.
// Funciones puras: reciben el maestro, el programa o los cierres y devuelven la versión nueva con su informe. No consultan
// servicios ni aprueban nada: el panel «Arraigo y garantía docentes» las propone y otra persona las aprueba.
//
// GARANTÍA (convenios 5, 12, 13 y 14) — reglas del programa con parámetros del maestro (vigencia por mes):
//   base        = remunerativos del mes (miembros del 993) − ítem aula 70 − adicional carrera 49 − adicionales docentes
//                 especiales 168 − arraigo 90 y 97 (y su retroactivo 98) − garantía remunerativa 199 − retroactivos 200–299.
//                 En la J42 (convenios 12 y 13) la planilla de la oficina SUMA el ítem aula («=E−−F»): se reproduce como
//                 opción declarada (ITEM_AULA) y queda a confirmar con la oficina.
//   mínimo      = mínimo garantizado provincial del mes (parámetro) × proporción.
//                 Convenio 5 (jornadas, flotantes): mínimo del tramo de antigüedad × (30 − inasistencias) / 30.
//                 Convenios 12, 13 y 14 (horas cátedra): mínimo único × horas semanales / 18 (horas del mes / 72).
//   diferencia  = mínimo − base; si no es positiva, no hay garantía.
//   195         = diferencia × coeficiente neto (0,81; parámetro), no remunerativo.
//   199 (sólo convenio 5, 20 años o más de antigüedad) = diferencia sin coeficiente, remunerativo («cláusula 199»).
//   Si el mes trae la novedad 195 o 199 (importada como hasta ahora), manda la novedad: sirve para la convivencia.
//
// ARRAIGO MUNICIPAL (97) — lote de novedades: se paga en el segundo legajo de la persona (J42, repartición 40) y se
// calcula con el recibo de su legajo de Jardines (J55), que el motor no ve desde el otro contrato. Por eso no es una
// regla sino un generador del lote, desde el cierre propio de la J55 del mismo mes:
//   97 = (asignación de clase 1 + estado docente 19 + antigüedad 47) × % municipal / 100 − arraigo provincial 90,
//   % municipal por años de antigüedad municipal con la escala de la Ley 9598 / Decreto 328/2025 (2 años 20 %, +5 % por
//   año, 60 % desde los 10 años). La oficina lleva esos años a mano (libro SEOS, «antigüedad municipalidad al 30/06»):
//   por eso se usa el porcentaje que resulta del mes anterior y, si no lo hay, la escala con los años del padrón; cuando
//   los dos no coinciden se avisa y la oficina elige. Si el resultado no es positivo, no hay renglón.
import {ownProgramRuleKey} from './own-payroll-program-model.js';

export const GARANTIA_AGREEMENTS = Object.freeze(['5', '12', '13', '14']);
export const GARANTIA_REFERENCE = 'Garantía salarial docente provincial (DGE Mendoza): planillas 195 de la oficina, agosto 2026';
// Tramos de antigüedad del mínimo garantizado (años completos). El tramo 5 queda abierto: la planilla dice «24 a 29» y
// en agosto nadie tenía 30 o más; con 30 años o más se usa el tramo 5 hasta que la DGE publique otro (a confirmar).
export const GARANTIA_TRAMOS = Object.freeze([
  Object.freeze({tramo: '1', from: 0, label: 'menos de 12 años'}), Object.freeze({tramo: '2', from: 12, label: '12 a 16 años'}),
  Object.freeze({tramo: '3', from: 17, label: '17 a 19 años'}), Object.freeze({tramo: '4', from: 20, label: '20 a 23 años'}),
  Object.freeze({tramo: '5', from: 24, label: '24 años o más'})]);
export const GARANTIA_REMUNERATIVE_FROM_YEARS = 20;
export const GARANTIA_PARAMETER = Object.freeze({tramo: t => '90019500' + t, coefficient: '900195010'});
export const GARANTIA_AUX = Object.freeze({base: '800195001', minimum: '800195002', difference: '800195003'});
const KEY = Object.freeze({tramo: t => 'garantia195Minimo' + t, coefficient: 'garantia195Coeficiente', years: 'c1r7AntiguedadTotal', hours: 'c1r7HorasContrato', absences: 'c1r7Inasistencias'});
// Cómo trata cada convenio el mínimo y el ítem aula, tal como lo hizo la oficina en agosto de 2026.
export const GARANTIA_POLICY = Object.freeze({
  5: Object.freeze({proportion: 'days', tramos: true, itemAula: 'resta', remunerativeClause: true, sheet: 'J55: jornadas simples, especiales, completas y flotantes'}),
  12: Object.freeze({proportion: 'hours', tramos: false, itemAula: 'resta', remunerativeClause: false, sheet: 'J42: horas cátedra'}),
  13: Object.freeze({proportion: 'hours', tramos: false, itemAula: 'resta', remunerativeClause: false, sheet: 'J42: horas cátedra'}),
  14: Object.freeze({proportion: 'hours', tramos: false, itemAula: 'resta', remunerativeClause: false, sheet: 'J55: repartición 35 (horas cátedra)'})});
// Agosto–octubre de 2026: la planilla de la J42 SUMABA el ítem aula al bruto sujeto («=E−−F»). Sólo para reproducir esos meses.
export const GARANTIA_POLICY_AGOSTO_2026 = Object.freeze({...GARANTIA_POLICY, 12: Object.freeze({...GARANTIA_POLICY[12], itemAula: 'suma'}), 13: Object.freeze({...GARANTIA_POLICY[13], itemAula: 'suma'})});
// Valores de agosto de 2026 (planillas de la oficina; mínimos de la DGE). El 17–19 usa el valor del 20–23, como la planilla.
export const GARANTIA_AGOSTO_2026 = Object.freeze({period: '2026-08', coefficient: '0.81',
  minimums: Object.freeze({1: '1030965.43', 2: '1038866.67', 3: '1046644.44', 4: '1046644.44', 5: '1054298.77'})});
// Noviembre de 2026, deducido de lo que GRH pagó (calculo 11/2026): 60 de 70 docentes de horas cátedra y 77 de 85 de
// Jardines dan al centavo con estos mínimos NETOS ÷ 0,81, sin ítem aula en ningún convenio (la J42 dejó de sumarlo).
// El resto son errores de tipeo de la planilla (importes cruzados entre dos legajos, antigüedad sin actualizar).
export const GARANTIA_NOVIEMBRE_2026 = Object.freeze({period: '2026-11', coefficient: '0.81', net: Object.freeze({1: '866300.00', 2: '872500.00', 3: '878600.00', 4: '878600.00', 5: '884600.00'}),
  minimums: Object.freeze({1: '1069506.17', 2: '1077160.49', 3: '1084691.36', 4: '1084691.36', 5: '1092098.77'})});
// Novedad FIJA 195/199 de una persona: manda sobre el cálculo todos los meses hasta que se la quite. Con importe cero es
// «a esta persona no le corresponde garantía» (la oficina excluye a quien la cobra por otro cargo); con importe, un
// valor fijo. Antes eso vivía en la planilla; ahora es un dato de la persona que se ve y se cambia en «Novedades fijas».
export const GARANTIA_FIXED_KEY = Object.freeze({presence: c => 'garantia' + c + 'FijaP', amount: c => 'garantia' + c + 'FijaI'});
const EXCLUDED = new Set(['70', '49', '168', '90', '97', '98', '199', '195']);
const excludedCode = c => EXCLUDED.has(c) || (Number(c) >= 200 && Number(c) <= 299);

// Escala del incentivo de dedicación docente (Ley 9598, Decreto 328/2025, art. 10): años completos → porcentaje.
export const ARRAIGO_SCALE = Object.freeze([[10, 60], [9, 55], [8, 50], [7, 45], [6, 40], [5, 35], [4, 30], [3, 25], [2, 20]]);
export const ARRAIGO_REFERENCE = 'Incentivo arraigo municipal (97): libro SEOS, columnas «antigüedad municipalidad», «%» e «incentivo dedicación docente municipal» − «importe arraigo Dto 1678»';
export const arraigoPercent = years => { if (!Number.isInteger(years) || years < 0) throw Object.assign(new Error('Años de antigüedad inválidos.'), {code: 'ARRAIGO_YEARS'}); return (ARRAIGO_SCALE.find(([y]) => years >= y) ?? [0, 0])[1]; };

const lit = (unit, value) => ({op: 'literal', unit, value});
const input = (key, unit) => ({op: 'input', key, unit});
const con = code => ({op: 'concept', code, stage: 'exact'});
const aux = code => ({op: 'auxiliary', code, stage: 'exact'});
const bin = (op, left, right) => ({op, left, right});
const cmp = (left, operator, right) => ({op: 'compare', operator, left, right});
const choose = (condition, then, otherwise) => ({op: 'choose', condition, then, else: otherwise});
const sumOf = list => list.length ? list.slice(1).reduce((a, c) => bin('add', a, c), list[0]) : lit('money', '0.00');
const live = (x, p) => x.validFrom <= p && (x.validUntil == null || x.validUntil >= p);
const fail = (code, message) => { throw Object.assign(new Error(message), {code}); };
const month = v => typeof v === 'string' && /^(19|20)[0-9]{2}-(0[1-9]|1[0-2])$/.test(v);
export const previousMonth = p => { const [y, m] = p.split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); };
const money = v => typeof v === 'string' && /^(0|[1-9][0-9]{0,11})\.[0-9]{2}$/.test(v);
const walk = (n, f) => { if (!n || typeof n !== 'object') return; f(n); for (const v of Object.values(n)) if (v && typeof v === 'object') walk(v, f); };
const conceptsOf = n => { const s = new Set(); walk(n, x => { if (x.op === 'concept') s.add(x.code); }); return s; };

/** Maestro: parámetros de la garantía desde `period` (mínimos por tramo y coeficiente) y definiciones de los auxiliares.
 *  Cierra en el mes anterior la versión abierta de cada parámetro que cambia; no toca lo que ya tiene ese valor. */
export function garantiaSalaryItems(items, {period, minimums, coefficient, agreements = GARANTIA_AGREEMENTS} = {}) {
  if (!month(period)) fail('GARANTIA_PERIOD', 'Indicá el mes desde el que valen los mínimos.');
  for (const t of GARANTIA_TRAMOS) if (!money(String(minimums?.[t.tramo] ?? ''))) fail('GARANTIA_MINIMUM', 'Falta el mínimo garantizado del tramo ' + t.label + ' (pesos con dos decimales).');
  if (!/^0\.[0-9]{2}$/.test(String(coefficient ?? '')) || Number(coefficient) <= 0) fail('GARANTIA_COEFFICIENT', 'El coeficiente neto debe ser un decimal entre 0 y 1 con dos decimales (0.81).');
  const out = structuredClone(items), report = {parametersAdded: 0, parametersClosed: 0, definitionsAdded: 0, unchanged: 0};
  const params = a => [...(GARANTIA_POLICY[a].tramos ? GARANTIA_TRAMOS : GARANTIA_TRAMOS.slice(0, 1)).map(t => ({code: GARANTIA_PARAMETER.tramo(t.tramo), unit: 'money', precision: 2, value: minimums[t.tramo],
      label: 'MINIMO GARANTIZADO PROVINCIAL DOCENTE' + (GARANTIA_POLICY[a].tramos ? ' TRAMO ' + t.tramo + ' (' + t.label + ')' : ''), ref: 'Mínimo garantizado provincial (DGE) del mes, ' + (GARANTIA_POLICY[a].tramos ? t.label : 'único para horas cátedra') + '; antes en la planilla 195 de la oficina.'})),
    {code: GARANTIA_PARAMETER.coefficient, unit: 'coefficient', precision: 2, value: coefficient, label: 'COEFICIENTE NETO GARANTIA PROVINCIAL', ref: 'Coeficiente que lleva la diferencia bruta al neto no remunerativo (planilla 195: 81 %).'}];
  for (const a of agreements) {
    if (!GARANTIA_POLICY[a]) fail('GARANTIA_AGREEMENT', 'El convenio ' + a + ' no tiene garantía provincial docente.');
    for (const p of params(a)) {
      const open = out.filter(x => x.kind === 'auxiliary' && x.agreementCode === a && x.code === p.code && x.active && (x.validUntil == null || x.validUntil >= period));
      if (open.some(x => x.validFrom > period)) fail('GARANTIA_PARAMETER', 'El parámetro ' + p.code + ' del convenio ' + a + ' ya tiene una versión posterior a ' + period + '.');
      const same = open.find(x => live(x, period) && x.value === p.value);
      if (same) { report.unchanged++; continue; }
      for (const x of open) { if (x.validFrom === period) fail('GARANTIA_PARAMETER', 'El parámetro ' + p.code + ' del convenio ' + a + ' ya tiene otro valor desde ' + period + ': corregilo en el maestro.'); x.validUntil = previousMonth(period); report.parametersClosed++; }
      out.push({code: p.code, kind: 'auxiliary', unit: p.unit, label: p.label, value: p.value, active: true, nature: 'auxiliary', precision: p.precision, validFrom: period, validUntil: null, categoryCode: null, dependencies: [], agreementCode: a, ruleReference: p.ref.slice(0, 180).trim()});
      report.parametersAdded++;
    }
    for (const [code, label] of [[GARANTIA_AUX.base, 'BRUTO SUJETO A GARANTIA PROVINCIAL'], [GARANTIA_AUX.minimum, 'MINIMO GARANTIZADO PROPORCIONAL'], [GARANTIA_AUX.difference, 'DIFERENCIA CON EL MINIMO GARANTIZADO']]) {
      if (out.some(x => x.kind === 'auxiliary' && x.agreementCode === a && x.code === code && x.active && x.validFrom <= period && x.validUntil == null)) continue;
      out.push({code, kind: 'auxiliary', unit: 'money', label, value: null, active: true, nature: 'auxiliary', precision: 2, validFrom: period, validUntil: null, categoryCode: null, dependencies: [], agreementCode: a, ruleReference: 'Garantía provincial docente calculada en MuniControl (antes planilla 195 de la oficina).'});
      report.definitionsAdded++;
    }
  }
  return {items: out, report};
}

/** Parámetros de la garantía vigentes en el maestro para `period` (para mostrarlos antes de proponer). */
export function garantiaParameters(items, period, agreementCode = '5') {
  const get = code => items.find(x => x.kind === 'auxiliary' && x.active && x.agreementCode === agreementCode && x.code === code && live(x, period)) ?? null;
  const minimums = {}; for (const t of GARANTIA_TRAMOS) { const x = get(GARANTIA_PARAMETER.tramo(t.tramo)); minimums[t.tramo] = x ? {value: x.value, validFrom: x.validFrom} : null; }
  const c = get(GARANTIA_PARAMETER.coefficient);
  return {minimums, coefficient: c ? {value: c.value, validFrom: c.validFrom} : null};
}

// Dependencias transitivas de una regla del convenio vigente en el período (conceptos y auxiliares).
function dependsOn(rules, start, targets) {
  const seen = new Set(), stack = [start];
  while (stack.length) {
    const r = stack.pop(), id = (r.nature === 'auxiliary' ? 'a' : 'c') + r.code; if (seen.has(id)) continue; seen.add(id);
    let hit = false;
    walk(r.expression, n => {
      if (n.op !== 'concept' && n.op !== 'auxiliary') return;
      const tid = (n.op === 'auxiliary' ? 'a' : 'c') + n.code; if (targets.has(tid)) hit = true;
      const next = rules.find(x => x.code === n.code && (x.nature === 'auxiliary') === (n.op === 'auxiliary')); if (next) stack.push(next);
    });
    if (hit) return true;
  }
  return false;
}

const garantiaFixedBindings = (a, code) => [
  {key: GARANTIA_FIXED_KEY.presence(code), unit: 'coefficient', combine: 'any', onMissing: 'zero', sourceCode: code, sourceKind: 'fixed_presence', agreementCode: a, ruleReference: 'Garantía provincial: la persona tiene una novedad fija ' + code + ' (cero = no le corresponde; importe = valor fijo).'},
  {key: GARANTIA_FIXED_KEY.amount(code), unit: 'money', combine: 'sum', onMissing: 'zero', sourceCode: code, sourceKind: 'fixed_amount', agreementCode: a, ruleReference: 'Garantía provincial: importe de la novedad fija ' + code + ' de la persona.'}];
const isInput = (n, key) => n?.op === 'input' && n.key === key;
const isFixedLayer = (x, code) => x?.op === 'choose' && x.condition?.op === 'compare' && isInput(x.condition.left, GARANTIA_FIXED_KEY.presence(code));
const addLeaves = n => n?.op === 'add' ? [...addLeaves(n.left), ...addLeaves(n.right)] : [n];
/**
 * Pone al día un programa con la garantía ya aprobada, sin cambiar vigencias:
 *   · novedad fija 195/199 de la persona (manda sobre el cálculo; cero = no le corresponde);
 *   · convenios 12 y 13: el ítem aula deja de sumarse al bruto sujeto a garantía (como paga la oficina desde 11/2026).
 * Devuelve el programa nuevo y la lista de cambios; sin nada que cambiar, `changed` vacío.
 */
// Ítem aula (70) y presentismo (144) de Jardines: GRH los carga a mano y hay personas que nunca los cobran (no están
// frente a sala: cambio de funciones, otro rol). Con la novedad FIJA del concepto en la persona, el importe fijo manda
// (cero = no le corresponde); sin novedad fija, el cálculo de siempre.
export const CONCEPT_FIXED_KEY = Object.freeze({presence: c => 'concepto' + c + 'FijaP', amount: c => 'concepto' + c + 'FijaI'});
export const CONCEPT_FIXED_OVERRIDES = Object.freeze({5: Object.freeze(['70', '144'])});
const conceptFixedBindings = (a, code) => [
  {key: CONCEPT_FIXED_KEY.presence(code), unit: 'coefficient', combine: 'any', onMissing: 'zero', sourceCode: code, sourceKind: 'fixed_presence', agreementCode: a, ruleReference: 'Novedad fija ' + code + ' de la persona: manda sobre el cálculo (cero = no le corresponde).'},
  {key: CONCEPT_FIXED_KEY.amount(code), unit: 'money', combine: 'sum', onMissing: 'zero', sourceCode: code, sourceKind: 'fixed_amount', agreementCode: a, ruleReference: 'Importe de la novedad fija ' + code + ' de la persona.'}];
const isConceptFixedLayer = (x, code) => x?.op === 'choose' && x.condition?.op === 'compare' && isInput(x.condition.left, CONCEPT_FIXED_KEY.presence(code));
/** Agrega (una sola vez) la novedad fija de la persona a las reglas abiertas de CONCEPT_FIXED_OVERRIDES. */
export function conceptFixedLayer(def, changed = []) {
  for (const r of def.rules) {
    if (!CONCEPT_FIXED_OVERRIDES[r.agreementCode]?.includes(r.code) || r.nature === 'auxiliary' || r.validUntil != null || !r.expression || isConceptFixedLayer(r.expression, r.code)) continue;
    r.expression = choose(cmp(input(CONCEPT_FIXED_KEY.presence(r.code), 'coefficient'), 'ne', lit('coefficient', '0')), input(CONCEPT_FIXED_KEY.amount(r.code), 'money'), r.expression);
    for (const b of conceptFixedBindings(r.agreementCode, r.code)) if (!def.bindings.some(x => x.agreementCode === r.agreementCode && x.key === b.key)) def.bindings.push(b);
    changed.push('C' + r.agreementCode + ' ' + r.code + ' (novedad fija de la persona)');
  }
  return changed;
}
export function garantiaUpgrade(definition) {
  const guard = garantiaGuard(definition), def = guard.definition, changed = [...guard.changed.map(x => x + ' (sin bruto no hay garantía)')];
  for (const r of def.rules) {
    if (!GARANTIA_AGREEMENTS.includes(r.agreementCode) || r.validUntil != null) continue;
    if (['195', '199'].includes(r.code) && r.expression?.op === 'choose' && isGarantiaGuard(r.expression.else)) {
      r.expression.else = choose(cmp(input(GARANTIA_FIXED_KEY.presence(r.code), 'coefficient'), 'ne', lit('coefficient', '0')), input(GARANTIA_FIXED_KEY.amount(r.code), 'money'), r.expression.else);
      for (const b of garantiaFixedBindings(r.agreementCode, r.code)) if (!def.bindings.some(x => x.agreementCode === r.agreementCode && x.key === b.key)) def.bindings.push(b);
      changed.push('C' + r.agreementCode + ' ' + r.code + ' (novedad fija de la persona)');
    }
    if (r.code === GARANTIA_AUX.base && r.nature === 'auxiliary' && GARANTIA_POLICY[r.agreementCode].itemAula === 'resta') {
      const leaves = addLeaves(r.expression), kept = leaves.filter(n => !(n?.op === 'concept' && n.code === '70'));
      if (kept.length !== leaves.length && kept.length) { r.expression = sumOf(kept); r.ruleReference = r.ruleReference.replace(' (la planilla J42 lo suma)', ''); changed.push('C' + r.agreementCode + ' bruto sujeto a garantía (sin ítem aula)'); }
    }
  }
  conceptFixedLayer(def, changed);
  return {definition: def, changed};
}
const hasGarantiaBase = () => cmp(aux(GARANTIA_AUX.base), 'gt', lit('money', '0'));
// La base guarda el JSON con otro orden de claves: se compara por campos, no por texto.
const isGarantiaGuard = x => { const c = x?.condition; return x?.op === 'choose' && c?.op === 'compare' && c.operator === 'gt' && c.left?.op === 'auxiliary' && c.left.code === GARANTIA_AUX.base && c.right?.op === 'literal' && Number(c.right.value) === 0; };
/**
 * Reglas 195/199 ya aprobadas sin la condición «hay bruto sujeto a garantía»: se la agrega (misma vigencia, mismo cálculo
 * para quien tiene cargo). Devuelve el programa nuevo y los convenios tocados; si no hay nada que cambiar, `changed` vacío.
 */
export function garantiaGuard(definition) {
  const def = structuredClone(definition), changed = [];
  for (const r of def.rules) {
    if (!GARANTIA_AGREEMENTS.includes(r.agreementCode) || !['195', '199'].includes(r.code) || r.validUntil != null) continue;
    const e = r.expression;
    if (e?.op !== 'choose' || !JSON.stringify(e.else).includes('"' + GARANTIA_AUX.difference + '"') || isGarantiaGuard(e.else) || isFixedLayer(e.else, r.code)) continue;
    e.else = choose(hasGarantiaBase(), e.else, lit('money', '0')); changed.push('C' + r.agreementCode + ' ' + r.code);
  }
  return {definition: def, changed};
}
/** Programa: 195 (y 199 del convenio 5) calculados desde `period`, con la novedad del mes como prioridad. */
export function garantiaProgram(definition, {period, agreements = GARANTIA_AGREEMENTS, policy = GARANTIA_POLICY} = {}) {
  if (!month(period)) fail('GARANTIA_PERIOD', 'Indicá el mes desde el que se calcula la garantía.');
  const def = structuredClone(definition), report = {agreements: [], excludedFromBase: [], notes: []};
  for (const a of agreements) {
    const pol = policy[a]; if (!pol) fail('GARANTIA_AGREEMENT', 'El convenio ' + a + ' no tiene garantía provincial docente.');
    const monthly = def.rules.filter(r => r.agreementCode === a && r.liquidationTypes.includes('monthly') && live(r, period));
    if (def.rules.some(r => r.agreementCode === a && r.code === GARANTIA_AUX.difference && r.validFrom <= period && r.validUntil == null)) { report.notes.push('C' + a + ': la garantía calculada ya estaba'); continue; }
    if (!monthly.length) { report.notes.push('C' + a + ': sin reglas mensuales en ' + period); continue; }
    const one = (code, auxiliary = false) => { const f = monthly.filter(r => r.code === code && (r.nature === 'auxiliary') === auxiliary); if (f.length !== 1) fail('GARANTIA_RULE', 'El convenio ' + a + ' tiene ' + f.length + ' reglas ' + code + ' vigentes en ' + period + '.'); return f[0]; };
    const binding = key => def.bindings.find(b => b.agreementCode === a && b.key === key);
    const novelty = code => { const p = def.bindings.find(b => b.agreementCode === a && b.sourceKind === 'monthly_presence' && b.sourceCode === code), i = def.bindings.find(b => b.agreementCode === a && b.sourceKind === 'monthly_amount' && b.sourceCode === code); return p && i ? {presence: p.key, amount: i.key} : null; };
    for (const k of [KEY.years, pol.proportion === 'days' ? KEY.absences : KEY.hours]) if (!binding(k)) fail('GARANTIA_INPUT', 'El convenio ' + a + ' no declara la entrada ' + k + ' que necesita la garantía.');
    const r195 = one('195'), r199 = pol.remunerativeClause ? one('199') : null, total993 = one('800000993', true);
    const n195 = novelty('195'), n199 = pol.remunerativeClause ? novelty('199') : null;
    if (!n195 || (pol.remunerativeClause && !n199)) fail('GARANTIA_INPUT', 'El convenio ' + a + ' no lee la novedad 195/199 del mes: no se puede conservar la carga manual.');
    // Base: miembros del 993 sin los excluidos y sin los que dependen de lo que se calcula (evita ciclos).
    const computed = new Set(['c195', 'a800000993', 'a800000994', ...(pol.remunerativeClause ? ['c199'] : [])]);
    const members = [...conceptsOf(total993.expression)].sort((x, y) => Number(x) - Number(y));
    const kept = [], dropped = [];
    for (const c of members) {
      if (excludedCode(c) && !(c === '70' && pol.itemAula === 'suma')) continue;
      const r = monthly.find(x => x.code === c && x.nature !== 'auxiliary');
      if (r && dependsOn(monthly, r, computed)) { dropped.push(c); continue; }
      kept.push(c);
    }
    if (dropped.length) report.excludedFromBase.push('C' + a + ': ' + dropped.join(', ') + ' (dependen de la garantía o del total)');
    const baseNodes = kept.map(con); if (pol.itemAula === 'suma') baseNodes.push(con('70'));
    const years = input(KEY.years, 'units');
    const tramoValue = pol.tramos
      ? GARANTIA_TRAMOS.slice(1).reduce((acc, t) => choose(cmp(years, 'ge', lit('units', String(t.from))), input(KEY.tramo(t.tramo), 'money'), acc), input(KEY.tramo('1'), 'money'))
      : input(KEY.tramo('1'), 'money');
    const proportion = pol.proportion === 'days'
      ? bin('divide', bin('subtract', lit('days', '30'), input(KEY.absences, 'days')), lit('days', '30'))
      : bin('divide', input(KEY.hours, 'hours'), lit('hours', '72'));
    const ref = t => ('Garantía provincial docente C' + a + ' desde ' + period + ' (' + pol.sheet + '): ' + t).slice(0, 180).trim();
    const mk = (code, nature, expression, t) => ({code, unit: 'money', nature, rounding: {mode: 'half_up', precision: 2}, validFrom: period, expression, validUntil: null, agreementCode: a, ruleReference: ref(t), liquidationTypes: ['monthly']});
    const positive = cmp(aux(GARANTIA_AUX.difference), 'gt', lit('money', '0'));
    // Sin bruto sujeto a garantía no hay garantía: el segundo legajo de una docente (el que sólo cobra el arraigo 97) no
    // tiene cargo propio y, sin esta condición, recibiría el mínimo entero.
    const guarded = x => choose(hasGarantiaBase(), x, lit('money', '0'));
    const remunerative = cmp(years, 'ge', lit('units', String(GARANTIA_REMUNERATIVE_FROM_YEARS)));
    const fromNovelty = (n, otherwise) => choose(cmp(input(n.presence, 'coefficient'), 'ne', lit('coefficient', '0')), input(n.amount, 'money'), otherwise);
    const net = bin('multiply', aux(GARANTIA_AUX.difference), input(KEY.coefficient, 'coefficient'));
    const fixed = (code, x) => fromNovelty({presence: GARANTIA_FIXED_KEY.presence(code), amount: GARANTIA_FIXED_KEY.amount(code)}, x);
    const added = [
      mk(GARANTIA_AUX.base, 'auxiliary', sumOf(baseNodes), 'bruto sujeto a garantía = 993 sin ítem aula' + (pol.itemAula === 'suma' ? ' (la planilla J42 lo suma)' : '') + ', 49, 168, 90, 97, 199 ni retroactivos'),
      mk(GARANTIA_AUX.minimum, 'auxiliary', bin('multiply', tramoValue, proportion), pol.proportion === 'days' ? 'mínimo del tramo de antigüedad × (30 − inasistencias) / 30' : 'mínimo × horas semanales / 18'),
      mk(GARANTIA_AUX.difference, 'auxiliary', bin('subtract', aux(GARANTIA_AUX.minimum), aux(GARANTIA_AUX.base)), 'mínimo proporcional − bruto sujeto a garantía'),
      mk('195', r195.nature, fromNovelty(n195, fixed('195', guarded(choose(positive, pol.remunerativeClause ? choose(remunerative, lit('money', '0'), net) : net, lit('money', '0'))))), 'diferencia × coeficiente neto; la novedad del mes o la fija de la persona, si la hay, manda')];
    if (pol.remunerativeClause) added.push(mk('199', r199.nature, fromNovelty(n199, fixed('199', guarded(choose(positive, choose(remunerative, aux(GARANTIA_AUX.difference), lit('money', '0')), lit('money', '0'))))), 'cláusula 199: 20 años o más, diferencia remunerativa sin coeficiente; la novedad manda'));
    for (const old of [r195, r199].filter(Boolean)) {
      if (old.validFrom === period) fail('GARANTIA_RULE', 'La regla ' + old.code + ' del convenio ' + a + ' empieza en ' + period + ': no se puede cerrar en el mes anterior.');
      if (old.validUntil != null) fail('GARANTIA_RULE', 'La regla ' + old.code + ' del convenio ' + a + ' ya tiene fin de vigencia.');
      old.validUntil = previousMonth(period);
    }
    const ns = def.namespaceVersion, treatments = def.periodParticipation?.treatments;
    for (const r of added) {
      def.rules.push(r);
      if (treatments) { const key = ownProgramRuleKey(r, ns); if (!treatments.some(t => t.ruleKey === key)) treatments.push({ruleKey: key, reference: 'Garantía provincial: la proporción del mes está en la fórmula; sin segundo prorrateo.', treatment: 'declared_formula'}); }
    }
    const param = (key, code, unit, t) => { if (!def.bindings.some(b => b.agreementCode === a && b.key === key)) def.bindings.push({key, unit, combine: 'single', onMissing: 'error', sourceCode: code, sourceKind: 'auxiliary_parameter', agreementCode: a, ruleReference: t}); };
    for (const t of pol.tramos ? GARANTIA_TRAMOS : GARANTIA_TRAMOS.slice(0, 1)) param(KEY.tramo(t.tramo), GARANTIA_PARAMETER.tramo(t.tramo), 'money', 'Mínimo garantizado provincial docente' + (pol.tramos ? ', tramo ' + t.label : '') + ': parámetro del maestro con vigencia.');
    param(KEY.coefficient, GARANTIA_PARAMETER.coefficient, 'coefficient', 'Coeficiente neto de la garantía provincial (0,81): parámetro del maestro con vigencia.');
    for (const code of pol.remunerativeClause ? ['195', '199'] : ['195']) for (const b of garantiaFixedBindings(a, code)) if (!def.bindings.some(x => x.agreementCode === a && x.key === b.key)) def.bindings.push(b);
    report.agreements.push('C' + a + (pol.remunerativeClause ? ' (195 y 199)' : ' (195)') + (pol.itemAula === 'suma' ? ', ítem aula sumado como la planilla J42' : ''));
  }
  conceptFixedLayer(def);
  return {definition: def, report};
}

const cents = v => { const s = String(v); const neg = s.startsWith('-'); const [i, f = ''] = (neg ? s.slice(1) : s).split('.'); const c = BigInt(i) * 100n + BigInt((f + '00').slice(0, 2)) + (f.length > 2 && Number(f[2]) >= 5 ? 1n : 0n); return neg ? -c : c; };
const fromCents = c => (c < 0n ? '-' : '') + ((c < 0n ? -c : c) / 100n) + '.' + String((c < 0n ? -c : c) % 100n).padStart(2, '0');
/** Años completos entre `start` (AAAA-MM-DD) y `at` (AAAA-MM-DD). */
export function completedYears(start, at) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(start)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(at))) return null;
  const [y1, m1, d1] = start.split('-').map(Number), [y2, m2, d2] = at.split('-').map(Number);
  const y = y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0); return y < 0 ? null : y;
}

/** Lote de novedades del arraigo municipal (97).
 *  people: [{cuil, sourceLegajo, lines:[{code, amount}], target: subject|null, targets: n, years: entero|null}]
 *    - lines: renglones del recibo del legajo de Jardines (J55) del mes (1, 19, 47, 90).
 *    - target: el sujeto de novedades del segundo legajo (J42, repartición 40) de la misma persona.
 *  Devuelve las filas del lote y, aparte, a quién no se le pudo calcular y por qué (sin adivinar). */
export function arraigoNoveltyRows(people, {period} = {}) {
  if (!month(period)) fail('ARRAIGO_PERIOD', 'Indicá el mes del arraigo.');
  const rows = [], review = [], seen = new Set();
  for (const p of people) {
    const line = c => p.lines.filter(l => l.code === c).reduce((s, l) => s + cents(l.amount), 0n);
    const base = line('1') + line('19') + line('47'), provincial = line('90');
    if (base <= 0n) continue;
    // Porcentaje: el que eligió la oficina para esta corrida; si no, el del mes anterior (lo que se venía pagando);
    // si no hay mes anterior, el de la escala con los años del padrón. Si escala y mes anterior no coinciden, se avisa.
    const fromScale = p.years == null ? null : arraigoPercent(p.years);
    const pct = p.percentOverride ?? p.previousPercent ?? fromScale;
    if (pct == null) { review.push({legajo: p.sourceLegajo, reason: 'sin mes anterior ni fecha de ingreso municipal en el segundo legajo: no se calcula'}); continue; }
    if (!ARRAIGO_SCALE.some(([, v]) => v === pct) && pct !== 0) fail('ARRAIGO_PERCENT', 'El porcentaje ' + pct + ' % del legajo ' + p.sourceLegajo + ' no está en la escala (20 a 60 %, de a 5).');
    // base × % / 100 con medio centavo hacia arriba, menos el arraigo provincial.
    const amount = (base * BigInt(pct) + 50n) / 100n - provincial;
    if (amount <= 0n) continue;
    if (p.percentOverride == null && p.previousPercent != null && fromScale != null && p.previousPercent !== fromScale) review.push({legajo: p.sourceLegajo, reason: 'se usa ' + p.previousPercent + ' % (mes anterior); con ' + p.years + ' años del padrón la escala da ' + fromScale + ' %', previousPercent: p.previousPercent, scalePercent: fromScale, generated: true});
    if (!p.target) { review.push({legajo: p.sourceLegajo, reason: p.targets > 1 ? 'tiene más de un segundo legajo activo en la J42' : 'no tiene segundo legajo activo en la J42 para cobrar el 97'}); continue; }
    if (seen.has(p.target.contractId)) { review.push({legajo: p.sourceLegajo, reason: 'el segundo legajo ya recibe el 97 de otro legajo de Jardines'}); continue; }
    seen.add(p.target.contractId);
    rows.push({legajo: p.target.legajo, contractId: p.target.contractId.toLowerCase(), identityToken: p.target.identityToken, costCenterSourceId: null, adjustmentMonth: null, movementType: null, legalInstrument: null, forced: false,
      rowOrdinal: rows.length + 1, conceptSourceId: '97', quantityDecimal: '1', amountCents: String(amount),
      observation: ('Arraigo municipal ' + period + ': (1 + 19 + 47 del legajo ' + p.sourceLegajo + ') × ' + pct + ' %' + (p.percentOverride != null ? ' (elegido por la oficina)' : p.previousPercent != null ? ' (mes anterior)' : ' (' + p.years + ' años)') + ' − arraigo provincial 90 = ' + fromCents(amount) + '.').slice(0, 300)});
  }
  return {rows, review};
}

/** Porcentaje municipal que resulta del mes anterior: (97 + 90) / (1 + 19 + 47) × 100, al entero (null si no hay 97). */
export function impliedArraigoPercent(sourceLines, targetLines) {
  if (!sourceLines || !targetLines) return null;
  const sum = (lines, codes) => lines.filter(l => codes.includes(l.code)).reduce((t, l) => t + cents(l.amount), 0n);
  const base = sum(sourceLines, ['1', '19', '47']), paid = sum(targetLines, ['97']);
  if (base <= 0n || paid <= 0n) return null;
  return Number(((paid + sum(sourceLines, ['90'])) * 200n + base) / (2n * base));
}

/** Une los recibos de Jardines con el padrón: segundo legajo J42 (convenio 5) de la misma persona y su antigüedad. */
export function arraigoPeople(statements, roster, subjects, {referenceDate, agreementOf, previous = []}) {
  const prev = new Map(); for (const s of previous) prev.set(String(s.legajo), [...(prev.get(String(s.legajo)) ?? []), ...s.lines]);
  const byContract = new Map(subjects.map(s => [String(s.contractId).toLowerCase(), s]));
  const active = roster.filter(r => r.status === 'active' && (r.cuil || r.dni));
  const byLegajo = new Map(active.map(r => [String(r.legajo), r]));
  const byPerson = new Map(); for (const r of active) { const k = String(r.cuil || r.dni); byPerson.set(k, [...(byPerson.get(k) ?? []), r]); }
  const out = [];
  for (const s of statements) {
    const src = byLegajo.get(String(s.legajo)); if (!src || String(src.jurisdictionCode) !== '55') continue;
    const k = String(src.cuil || src.dni);
    const second = (byPerson.get(k) ?? []).filter(r => r !== src && String(r.jurisdictionCode) === '42' && agreementOf(r) === '5');
    const target = second.length === 1 ? byContract.get(String(second[0].contractId).toLowerCase()) ?? null : null;
    out.push({cuil: k, sourceLegajo: String(s.legajo), lines: s.lines, target, targets: second.length, years: second.length === 1 ? completedYears(second[0].startDate, referenceDate) : null,
      previousPercent: second.length === 1 ? impliedArraigoPercent(prev.get(String(s.legajo)), prev.get(String(second[0].legajo))) : null});
  }
  return out;
}

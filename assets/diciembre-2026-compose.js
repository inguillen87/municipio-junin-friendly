// Diciembre 2026 (Acta Paritaria Municipal N.º 007/2026, 2/11/2026): lo que cambia en el maestro y en el programa para
// liquidar diciembre en MuniControl. Funciones puras: reciben el maestro o la definición vigentes y devuelven la versión
// nueva con su informe. No consultan servicios ni aprueban nada: el panel «Preparar diciembre» las propone y otra
// persona las aprueba (mismo circuito que «Habilitar docentes y aguinaldo»).
//
// 1. Escala: básico de la clase 3-A $402.642,71 desde diciembre y las demás clases con el coeficiente de la escala del
//    Acta Paritaria Provincial N.º 20 (planilla «Nueva escala salarial a partir de noviembre 2026», columna dic-26).
//    Cada escala de noviembre se conserva con fin 2026-11 y se agrega la de diciembre (vigencia abierta).
// 2. Garantía (196): haber bruto mínimo de $535.000 en diciembre para las clases 3-A a 13-I con jornada normal (Ley 5892
//    art. 53), excluidas asignaciones familiares; comprende remunerativos, no remunerativos y tickets. El bono no
//    remunerativo de $240.000 se paga aparte (2.ª liquidación), por eso la garantía de quien lo cobra se calcula sobre
//    535.000 − 240.000 = 295.000 (GRH cargó 285.000 = 525.000 − 240.000 en noviembre; confirmado por Liquidación).
//    Ambos importes quedan como PARÁMETROS del maestro (auxiliares 900000196 y 900000550), no escritos en la regla, y el
//    bono sólo se resta a quien lo cobra (convenios 1, 3, 4 y 6, clases 3-A a 13-I): no hay doble deducción. Fuera de
//    las clases 3-A a 13-I, o con menos horas de contrato que las del convenio, no hay garantía (196 = 0).
// 3. Bono (550): $240.000 no remunerativo y no bonificable, clases 3-A a 13-I de la jurisdicción 42, en la 2.ª
//    liquidación del mes (tipo «vacation», la V de GRH), convenios 1, 3, 4 y 6 (como GRH en noviembre: 523 de 523
//    personas de esos convenios en la V). Lleva OSEP 601, 604, 682, 685 y la contribución 701; no lleva 600 ni 703.
//    El 260 (Día del Empleado Municipal) era por única vez en noviembre: no se agrega.
// 4. Premios 245 y 250: sin acta o decreto de 2026 no se liquidan. Si el programa tuviera alguna regla de esos códigos
//    vigente en diciembre, se le cierra la vigencia en noviembre y el informe lo dice.
// 5. Aguinaldo: se agregan las reglas de tipo «sac» a cada convenio con reglas mensuales que todavía no las tenga.
import {ownProgramRuleKey} from './own-payroll-program-model.js';
import {buildSac} from './sac-program-compose.js';
import {officialTotalsPolicySha256} from './own-payroll-official-totals.js';
import {sourceCoverageInventorySha256} from './own-payroll-source-coverage.js';
import {policySha256} from './own-payroll-policy-validity.js';
import {familyTariffInputKeys} from './own-payroll-family-tariffs.js';

export const DEC_PERIOD = '2026-12';
export const NOV_PERIOD = '2026-11';
export const DEC_ACTA = 'Acta Paritaria Municipal 007/2026 (2/11/2026, Decreto 1524/2026)';

// Clase -> [coeficiente provincial, básico de noviembre, básico de diciembre] (planilla de escala, columnas nov-26 y dic-26).
export const DEC_SCALE = Object.freeze({
  3: ['1.00', '392642.71', '402642.71'], 4: ['1.07', '420127.70', '430827.70'], 5: ['1.14', '447612.69', '459012.69'],
  6: ['1.21', '475097.68', '487197.68'], 8: ['1.29', '506509.10', '519409.10'], 9: ['1.37', '537920.51', '551620.51'],
  10: ['1.44', '565405.50', '579805.50'], 12: ['1.57', '616449.05', '632149.05'], 13: ['1.71', '671419.03', '688519.03']
});
export const BONUS_CLASSES = Object.freeze(['3', '4', '5', '6', '8', '9', '10', '12', '13']);
export const BONUS_AGREEMENTS = Object.freeze(['1', '3', '4', '6']);
// Convenios con la escala municipal por clase (3-A a 13-I). Los docentes, H.C.D. y funcionarios tienen escalas propias.
export const SCALE_AGREEMENTS = Object.freeze(['1', '3', '4', '6', '8']);
export const GUARANTEE_CODE = '900000196', BONUS_PARAMETER_CODE = '900000550';
export const GUARANTEE_AMOUNT = '535000.00', BONUS_AMOUNT = '240000.00';
const NO_NORM_CODES = Object.freeze(['245', '250', '260']);
// Cita corregida del 48: el art. 38 de la Ley 5892 trata la indemnización por cargo suprimido, no la antigüedad.
const WRONG_CITATION = /Ley 5892 art\. ?38 2 % por año/g, RIGHT_CITATION = '2 % por año (Ley 5465 art. 34 como patrón provincial; no Ley 5892 art. 38)';
export function fixSeniorityCitation(list) {
  let n = 0; const out = list.map(x => { if (typeof x.ruleReference !== 'string' || !WRONG_CITATION.test(x.ruleReference)) return x; WRONG_CITATION.lastIndex = 0; n++; return {...x, ruleReference: x.ruleReference.replace(WRONG_CITATION, RIGHT_CITATION).slice(0, 180).trim()}; });
  WRONG_CITATION.lastIndex = 0; return {list: out, fixed: n};
}

const cents = v => { const [i, f = ''] = String(v).split('.'); return BigInt(i) * 100n + BigInt((f + '00').slice(0, 2)); };
const fixed = (c, precision) => { const t = (c / 100n) + '.' + String(c % 100n).padStart(2, '0'); return precision > 2 ? t + '0'.repeat(precision - 2) : t; };
const live = (x, p) => x.validFrom <= p && (x.validUntil == null || x.validUntil >= p);
const fail = (code, message) => { throw Object.assign(new Error(message), {code}); };

/** 3-A × coeficiente, redondeado a centavos: debe dar el valor de la planilla para cada clase. */
export function decemberScaleCheck() {
  const base = cents(DEC_SCALE[3][2]), out = [];
  for (const [cls, [coef, , dec]] of Object.entries(DEC_SCALE)) {
    const [ci, cf = ''] = coef.split('.'), k = BigInt(ci) * 100n + BigInt((cf + '00').slice(0, 2));
    const product = (base * k + 50n) / 100n;
    out.push({categoryCode: cls, coefficient: coef, planilla: dec, computed: fixed(product, 2), equal: fixed(product, 2) === dec});
  }
  return out;
}

/** Maestro de diciembre: escalas de las clases 3-A a 13-I y parámetros de garantía y bono. */
export function decemberSalaryItems(items, {agreementsWith196 = [], bonusAgreements = [], sacAgreements = []} = {}) {
  const cited = fixSeniorityCitation(structuredClone(items));
  const out = cited.list, report = {scalesClosed: 0, scalesAdded: 0, skipped: [], parametersAdded: 0, conceptsAdded: [], citationsFixed: cited.fixed, already: false};
  if (out.some(x => x.kind === 'scale' && x.validFrom === DEC_PERIOD && x.categoryCode === '3' && x.value != null && cents(x.value) === cents(DEC_SCALE[3][2]))) report.already = true;
  const added = [];
  for (const x of out) {
    if (x.kind !== 'scale' || !SCALE_AGREEMENTS.includes(x.agreementCode) || x.validUntil != null || !live(x, NOV_PERIOD) || !Object.hasOwn(DEC_SCALE, x.categoryCode) || x.value == null) continue;
    const [, nov, dec] = DEC_SCALE[x.categoryCode];
    if (cents(x.value) !== cents(nov)) { if (cents(x.value) !== 0n) report.skipped.push(x.agreementCode + '/' + x.code + '/' + x.categoryCode); continue; }
    if (x.validFrom > NOV_PERIOD) continue;
    x.validUntil = NOV_PERIOD; report.scalesClosed++;
    added.push({...structuredClone(x), value: fixed(cents(dec), x.precision), validFrom: DEC_PERIOD, validUntil: null,
      ruleReference: ('Acta 007/2026 punto 1: 3-A 402.642,71 desde dic-2026 × coef. ' + DEC_SCALE[x.categoryCode][0] + ' (Acta Provincial 20); planilla de escala, columna dic-26.').slice(0, 180).trim()});
    report.scalesAdded++;
  }
  // Una definición vigente que dependa de una escala cerrada quedaría sin cubrir diciembre: se detiene, no se adivina.
  const closed = new Set(out.filter(x => x.kind === 'scale' && x.validUntil === NOV_PERIOD).map(x => ['scale', x.agreementCode, x.categoryCode, x.code, x.validFrom].join(':')));
  const hanging = out.filter(x => (x.validUntil == null || x.validUntil >= DEC_PERIOD) && (x.dependencies ?? []).some(d => closed.has(d)));
  if (hanging.length) fail('DEC_DEPENDENCY', 'Hay ' + hanging.length + ' definiciones vigentes en diciembre que dependen de una escala de noviembre: revisalas en el maestro antes de proponer.');
  out.push(...added);
  for (const a of agreementsWith196) {
    for (const [code, label, value, ref] of [
      [GUARANTEE_CODE, 'GARANTIA MINIMA BRUTA MENSUAL (ACTA 007/2026)', GUARANTEE_AMOUNT, 'Acta 007/2026 punto 1: bruto mínimo dic-2026 535.000 (rem., no rem. y tickets; sin asig. familiares). Enero 2027 requiere acta nueva.'],
      [BONUS_PARAMETER_CODE, 'BONO NO REMUNERATIVO MENSUAL (ACTA 007/2026)', BONUS_AMOUNT, 'Acta 007/2026 punto 2: bono 240.000 nov y dic, clases 3-A a 13-I J42. La garantía lo resta sólo a quien lo cobra.']]) {
      if (out.some(x => x.kind === 'auxiliary' && x.agreementCode === a && x.code === code && live(x, DEC_PERIOD))) continue;
      out.push({code, kind: 'auxiliary', unit: 'money', label, value, active: true, nature: 'auxiliary', precision: 2, validFrom: DEC_PERIOD, validUntil: null, categoryCode: null, dependencies: [], agreementCode: a, ruleReference: ref.slice(0, 180).trim()});
      report.parametersAdded++;
    }
  }
  // Contribución 703: el convenio 1 tiene 10,753 % de mayo 2026 a abril 2027 y la versión siguiente desde mayo 2027. Los
  // convenios copiados del 1 que tienen el 10,753 % sin fin reciben el mismo corte y la misma versión siguiente (la oficina
  // cambia el convenio 1 y lo duplica a los demás).
  report.contribution703 = [];
  const c1 = out.filter(x => x.kind === 'auxiliary' && x.agreementCode === '1' && x.code === '900000703').sort((a, b) => a.validFrom < b.validFrom ? -1 : 1);
  const cut = c1.find(x => x.validUntil && x.validUntil >= DEC_PERIOD), after = cut && c1.find(x => x.validFrom > cut.validUntil);
  if (cut && after) for (const x of out.filter(y => y.kind === 'auxiliary' && y.code === '900000703' && y.agreementCode !== '1' && y.validUntil == null && y.value === cut.value && y.validFrom <= cut.validUntil)) {
    if (out.some(y => y.kind === 'auxiliary' && y.code === '900000703' && y.agreementCode === x.agreementCode && y.validFrom === after.validFrom)) continue;
    x.validUntil = cut.validUntil;
    out.push({...structuredClone(after), agreementCode: x.agreementCode});
    report.contribution703.push('C' + x.agreementCode);
  }
  // Definiciones de concepto que piden las reglas nuevas: 550 (bono) y 3 (aguinaldo), si el convenio no las tiene.
  const concept = (a, code) => out.some(x => x.kind === 'concept' && x.agreementCode === a && x.code === code && (x.validUntil == null || x.validUntil >= DEC_PERIOD) && x.validFrom <= DEC_PERIOD);
  const template = a => out.find(x => x.agreementCode === a && x.kind === 'concept' && x.code === '1' && live(x, NOV_PERIOD));
  for (const a of bonusAgreements) if (!concept(a, '550')) {
    const t = template(a); if (!t) fail('DEC_DEFINITION', 'El convenio ' + a + ' no tiene el concepto 1 en el maestro para copiar la definición del 550.');
    out.push({...structuredClone(t), code: '550', unit: 'money', label: 'BONO NO REMUN.', nature: 'non_remuneration', value: null, validFrom: DEC_PERIOD, validUntil: null, ruleReference: 'Acta 007/2026 punto 2: bono no remunerativo y no bonificable (GRH concepto 550, liquidación V).'});
    report.conceptsAdded.push('C' + a + '/550');
  }
  for (const a of sacAgreements) if (!concept(a, '3')) {
    const t = template(a); if (!t) fail('DEC_DEFINITION', 'El convenio ' + a + ' no tiene el concepto 1 en el maestro para copiar la definición del 3.');
    out.push({...structuredClone(t), code: '3', unit: 'days', label: 'S.A.C. (AGUINALDO)', nature: 'remuneration', value: null, validFrom: DEC_PERIOD, validUntil: null, ruleReference: 'Aguinaldo: mejor remuneración del semestre / 360 × días (GRH concepto 3).'});
    report.conceptsAdded.push('C' + a + '/3');
  }
  return {items: out, report};
}

/** Convenios del programa que necesitan definiciones: con garantía abierta, con bono y sin aguinaldo. */
export function decemberNeeds(definition) {
  const monthly = [...new Set(definition.rules.filter(r => r.liquidationTypes.includes('monthly')).map(r => r.agreementCode))];
  return {
    agreementsWith196: [...new Set(definition.rules.filter(r => r.code === '196' && r.nature !== 'auxiliary' && r.validUntil == null && r.liquidationTypes.includes('monthly')).map(r => r.agreementCode))].sort(),
    bonusAgreements: BONUS_AGREEMENTS.filter(a => monthly.includes(a)),
    sacAgreements: monthly.filter(a => !definition.rules.some(r => r.agreementCode === a && r.liquidationTypes.includes('sac'))).sort()
  };
}

const lit = (unit, value) => ({op: 'literal', unit, value});
const input = (key, unit) => ({op: 'input', key, unit});
const con = code => ({op: 'concept', code, stage: 'exact'});
const sum = list => list.length ? list.slice(1).reduce((a, c) => ({op: 'add', left: a, right: con(c)}), con(list[0])) : lit('money', '0');
// Clase 3-A a 13-I: una cadena de «si la clase es …» sobre el encuadre capturado.
const classEligible = (key, thenNode, elseNode) => BONUS_CLASSES.slice().reverse().reduce((acc, cls) => ({op: 'choose', condition: {op: 'match', key, type: 'code', value: cls, operator: 'eq'}, then: thenNode, else: acc}), elseNode);
const replaceLiteral = (node, values, replacement) => {
  let n = 0;
  const walk = x => { if (Array.isArray(x)) return x.map(walk); if (!x || typeof x !== 'object') return x; if (x.op === 'literal' && x.unit === 'money' && values.includes(x.value)) { n++; return structuredClone(replacement); } const o = {}; for (const [k, v] of Object.entries(x)) o[k] = walk(v); return o; };
  const out = walk(node); return {out, n};
};
const classKey = (def, a) => def.bindings.find(b => b.agreementCode === a && b.sourceKind === 'classification_fact' && b.sourceField === 'categoryCode' && b.key === 'c1r7Clase')?.key
  ?? def.bindings.find(b => b.agreementCode === a && b.sourceKind === 'classification_fact' && b.sourceField === 'categoryCode')?.key;
// Horas mensuales del contrato (L[17]) y del convenio (L[15]) ya declaradas en el programa del convenio, si las hay.
const workingHoursKeys = (def, a) => {
  const find = kind => def.bindings.find(b => b.agreementCode === a && b.sourceKind === kind && b.sourceField === 'monthlyHours' && b.key.startsWith('c1r7'))?.key
    ?? def.bindings.find(b => b.agreementCode === a && b.sourceKind === kind && b.sourceField === 'monthlyHours')?.key;
  const contract = find('working_time_fact'), agreement = find('agreement_time_fact');
  return contract && agreement ? {contract, agreement} : null;
};
const addBinding = (def, a, key, sourceCode, ref) => { if (!def.bindings.some(b => b.agreementCode === a && b.key === key)) def.bindings.push({key, unit: 'money', combine: 'single', onMissing: 'error', sourceCode, sourceKind: 'auxiliary_parameter', agreementCode: a, ruleReference: ref}); };
const treat = (def, rule, reference, from = null) => {
  const ns = def.namespaceVersion, key = ownProgramRuleKey(rule, ns);
  if (def.periodParticipation.treatments.some(t => t.ruleKey === key)) return;
  const base = from ? def.periodParticipation.treatments.find(t => t.ruleKey === ownProgramRuleKey(from, ns)) : null;
  def.periodParticipation.treatments.push(base ? {...structuredClone(base), ruleKey: key} : {ruleKey: key, reference, treatment: 'declared_formula'});
};


// Políticas que la corrida exige para cada tipo de liquidación (totales oficiales y cobertura de fuentes): las de la 2.ª
// liquidación y del aguinaldo se arman desde las mensuales de diciembre del mismo convenio. Sin ellas la captura de una
// corrida «vacation» o «sac» se detiene (OWN_RUN_OFFICIAL_POLICY_REQUIRED / OWN_RUN_SOURCE_COVERAGE_POLICY_REQUIRED).
// Totales: 993 = conceptos remunerativos del tipo, 994 = no remunerativos, 996 = descuentos, 990 = contribuciones.
// Cobertura: cada fila de origen (codliq de GRH) conserva su huella; la que se paga en el tipo pasa a «rule»; la que se
// paga sólo en la mensual queda excluida «fuera del tipo de liquidación» con la propia fila de origen como evidencia; las
// exclusiones mensuales que siguen valiendo se conservan; los totales se conservan.
const NATURE_TOTAL = {remuneration: '993', non_remuneration: '994', family_allowance: '995', deduction: '996', employer_contribution: '990'};
const usedKeys = (node, found) => { if (!node || typeof node !== 'object') return found; if (node.op === 'input' || node.op === 'match') found.add(node.key); for (const v of Object.values(node)) if (v && typeof v === 'object') usedKeys(v, found); return found; };
export function typePolicies(def, agreementCode, type, validUntil, report) {
  const added = [];
  const rules = def.rules.filter(r => r.agreementCode === agreementCode && r.liquidationTypes.includes(type) && live(r, DEC_PERIOD));
  const payable = rules.filter(r => r.nature !== 'auxiliary');
  // Totales oficiales.
  // Con sucesión, la vigente es la de inicio más reciente (la anterior abierta queda reemplazada por su sucesora).
  const latest = list => { const max = list.reduce((a, p) => p.validFrom > a ? p.validFrom : a, ''); return list.filter(p => p.validFrom === max); };
  const official = latest((def.officialTotalsPolicies ?? []).filter(p => p.agreementCode === agreementCode && p.liquidationType === 'monthly' && p.version === 'own-payroll-official-totals.v2' && live(p, DEC_PERIOD)));
  if (def.officialTotalsPolicies && !def.officialTotalsPolicies.some(p => p.agreementCode === agreementCode && p.liquidationType === type && live(p, DEC_PERIOD))) {
    if (official.length !== 1) { report?.notes.push('C' + agreementCode + ' ' + type + ': sin una única política mensual de totales oficiales de diciembre; la corrida de ese tipo no podrá capturarse'); return; }
    const contributions = {'990': [], '993': [], '994': [], '995': [], '996': []};
    for (const r of payable) { const t = NATURE_TOTAL[r.nature]; if (!t) fail('DEC_POLICY', 'Naturaleza sin total oficial: ' + r.nature); contributions[t].push(r.code); }
    for (const k of Object.keys(contributions)) contributions[k] = [...new Set(contributions[k])].sort((a, b) => a.localeCompare(b, 'en', {numeric: false}));
    const c = {...structuredClone(official[0]), liquidationType: type, validFrom: DEC_PERIOD, validUntil, supersedes: null, contributions,
      sourceReference: (type === 'sac' ? 'Aguinaldo C' + agreementCode + ' dic-2026: 993 = 3; 996 = descuentos; como GRH tipo S' : 'Bono C' + agreementCode + ' dic-2026: 994 = 550; 996 = OSEP; 990 = 701; como GRH tipo V') + ' (Acta 007/2026).'};
    for (const k of Object.keys(c.contributions)) c.contributions[k].sort();
    c.policyId = ('officialTotalsPolicies.' + agreementCode + '.' + DEC_PERIOD + '.' + type + '.' + officialTotalsPolicySha256({...c, policyId: 'x'}).slice(0, 32)).slice(0, 128);
    def.officialTotalsPolicies.push(c); added.push('totales oficiales');
  }
  // Tarifa de asignaciones familiares: si una regla del tipo usa una entrada de la tarifa (por ejemplo la obra social
  // adicional por familiar), la corrida de ese tipo necesita su propia tabla declarada; no se arrastra la mensual.
  // Se copia la mensual de diciembre del mismo convenio (mismas filas y huellas), sólo con el tipo y la vigencia del mes.
  const familyKeys = new Set((def.bindings ?? []).filter(b => b.agreementCode === agreementCode && b.sourceKind === 'family_tariff').map(b => b.key));
  if (def.familyTariffPolicies && familyKeys.size && rules.some(r => familyTariffInputKeys(r.expression).some(k => familyKeys.has(k)))
    && !def.familyTariffPolicies.some(p => p.agreementCode === agreementCode && p.liquidationType === type && live(p, DEC_PERIOD))) {
    const monthly = latest(def.familyTariffPolicies.filter(p => p.agreementCode === agreementCode && p.liquidationType === 'monthly' && live(p, DEC_PERIOD)));
    if (monthly.length !== 1) report?.notes.push('C' + agreementCode + ' ' + type + ': sin una única tarifa familiar mensual de diciembre; la corrida de ese tipo no podrá capturarse');
    else {
      // Los consumidores de cada fila de la tabla (v4) son los conceptos que la leen en este tipo: se declaran tal cual.
      const copy = structuredClone(monthly[0]);
      for (const m of copy.mappings ?? []) if (Array.isArray(m.consumerCodes)) {
        const keysOf = new Set((def.bindings ?? []).filter(b => b.agreementCode === agreementCode && b.sourceKind === 'family_tariff' && String(b.sourceCode) === String(m.sourceCode)).map(b => b.key));
        const consumers = rules.filter(r => familyTariffInputKeys(r.expression).some(k => keysOf.has(k))).map(r => r.code);
        if (consumers.length) m.consumerCodes = [...new Set([...m.consumerCodes, ...consumers])].sort();
      }
      def.familyTariffPolicies.push({...copy, policyId: ('familyTariffPolicies.' + agreementCode + '.' + DEC_PERIOD + '.' + type).slice(0, 128), supersedes: null, liquidationType: type, validFrom: DEC_PERIOD, validUntil,
        sourceReference: ((type === 'sac' ? 'Aguinaldo' : 'Bono') + ' C' + agreementCode + ' dic-2026: la misma tarifa familiar mensual de diciembre, para la ' + (type === 'sac' ? 'liquidación del aguinaldo' : '2.ª liquidación') + ' (Acta 007/2026).').slice(0, 500)});
      added.push('tarifa familiar');
    }
  }
  // Cobertura de fuentes.
  const coverage = latest((def.sourceCoveragePolicies ?? []).filter(p => p.agreementCode === agreementCode && p.liquidationType === 'monthly' && live(p, DEC_PERIOD)));
  if (def.sourceCoveragePolicies && !def.sourceCoveragePolicies.some(p => p.agreementCode === agreementCode && p.liquidationType === type && live(p, DEC_PERIOD))) {
    if (coverage.length !== 1) { report?.notes.push('C' + agreementCode + ' ' + type + ': sin una única cobertura mensual de fuentes de diciembre; la corrida de ese tipo no podrá capturarse'); if (added.length && report) report.policies.push('C' + agreementCode + ' ' + type + ': ' + added.join(' y ')); return; }
    const m = coverage[0], codes = new Set(payable.map(r => r.code)), auxCodes = new Set(rules.filter(r => r.nature === 'auxiliary').map(r => r.code));
    const used = new Set(); for (const r of rules) usedKeys(r.expression, used);
    const inventory = m.inventory.map(row => {
      if (codes.has(row.code)) return {code: row.code, sourceRowSha256: row.sourceRowSha256, kind: 'rule'};
      if (row.kind === 'total') return auxCodes.has(row.targetCode) ? structuredClone(row) : {code: row.code, sourceRowSha256: row.sourceRowSha256, kind: 'excluded', basis: {kind: 'outside_liquidation_type', applicableLiquidationTypes: ['monthly'], dispatchScope: 'whole_definition', evidenceSha256: row.sourceRowSha256}};
      if (row.kind === 'excluded' || row.kind === 'excluded_total') {
        const b = row.basis;
        if (b?.kind === 'outside_liquidation_type' && b.applicableLiquidationTypes.includes(type)) fail('DEC_POLICY', 'La fila ' + row.code + ' del convenio ' + agreementCode + ' corresponde a «' + type + '» pero no tiene regla en ese tipo.');
        if (b?.kind === 'outside_february_school_condition') return {code: row.code, sourceRowSha256: row.sourceRowSha256, kind: 'excluded', basis: {kind: 'outside_liquidation_type', applicableLiquidationTypes: ['monthly'], dispatchScope: 'whole_definition', evidenceSha256: row.sourceRowSha256}};
        return structuredClone(row);
      }
      // «rule» o «input» de la mensual que no se paga en este tipo.
      return {code: row.code, sourceRowSha256: row.sourceRowSha256, kind: 'excluded', basis: {kind: 'outside_liquidation_type', applicableLiquidationTypes: ['monthly'], dispatchScope: 'whole_definition', evidenceSha256: row.sourceRowSha256}};
    });
    const missing = [...codes].filter(c => !inventory.some(r => r.code === c));
    if (missing.length) fail('DEC_POLICY', 'Reglas sin fila de origen en la cobertura del convenio ' + agreementCode + ': ' + missing.join(', ') + '.');
    const nativeInputs = m.nativeInputs.filter(n => n.bindingKeys.every(k => used.has(k))).map(n => structuredClone(n));
    const c = {...structuredClone(m), liquidationType: type, validFrom: DEC_PERIOD, validUntil, supersedes: null, inventory, nativeInputs, expectedSourceRows: inventory.length, inventorySha256: sourceCoverageInventorySha256(inventory)};
    c.policyId = ('sourceCoveragePolicies.' + agreementCode + '.' + DEC_PERIOD + '.' + type + '.' + policySha256({...c, policyId: 'x'}).slice(0, 32)).slice(0, 128);
    def.sourceCoveragePolicies.push(c); added.push('cobertura de fuentes');
  }
  if (added.length && report) report.policies.push('C' + agreementCode + ' ' + type + ': ' + added.join(' y '));
}

/** Programa de diciembre: garantía como parámetro, bono en la 2.ª liquidación, premios sin norma y aguinaldo. */
export function decemberProgram(definition) {
  const def = structuredClone(definition), report = {guarantee: [], bonus: [], blocked: [], sac: [], policies: [], notes: [], citationsFixed: 0};
  {const c = fixSeniorityCitation(def.rules); def.rules = c.list; report.citationsFixed = c.fixed;}
  const agreements = [...new Set(def.rules.filter(r => r.liquidationTypes.includes('monthly')).map(r => r.agreementCode))].sort((a, b) => Number(a) - Number(b));
  // 4. Premios sin norma: cerrar en noviembre cualquier regla vigente en diciembre.
  for (const r of def.rules) if (NO_NORM_CODES.includes(r.code) && r.nature !== 'auxiliary' && live(r, DEC_PERIOD)) {
    if (r.validFrom >= DEC_PERIOD) fail('DEC_NO_NORM', 'El programa tiene una regla ' + r.code + ' nueva desde diciembre (convenio ' + r.agreementCode + '): sin acta o decreto de 2026 no se liquida. Retirala de la propuesta.');
    r.validUntil = NOV_PERIOD; report.blocked.push('C' + r.agreementCode + '/' + r.code + ' ' + r.liquidationTypes.join(','));
  }
  // 2. Garantía 196: nueva versión desde diciembre con los parámetros del maestro.
  for (const a of agreements) {
    const old = def.rules.filter(r => r.agreementCode === a && r.code === '196' && r.nature !== 'auxiliary' && r.liquidationTypes.includes('monthly') && live(r, NOV_PERIOD) && r.validUntil == null);
    if (def.rules.some(r => r.agreementCode === a && r.code === '196' && r.validFrom === DEC_PERIOD)) { report.notes.push('C' + a + ': la garantía de diciembre ya estaba'); continue; }
    if (old.length !== 1) { if (old.length) fail('DEC_196', 'El convenio ' + a + ' tiene ' + old.length + ' reglas 196 abiertas.'); continue; }
    const r = old[0], key = classKey(def, a);
    const bonusPart = BONUS_AGREEMENTS.includes(a) && key ? classEligible(key, input('bono550Mensual', 'money'), lit('money', '0')) : lit('money', '0');
    const minimum = {op: 'subtract', left: input('garantia196Minimo', 'money'), right: bonusPart};
    const {out: replaced, n} = replaceLiteral(r.expression, ['255000.00', '285000.00', '295000.00'], minimum);
    if (n !== 1) fail('DEC_196', 'No se encontró una única constante de garantía en la regla 196 del convenio ' + a + ' (' + n + ').');
    // Acta 007 punto 1: la garantía es sólo para las clases 3-A a 13-I que cumplen la jornada normal (Ley 5892 art. 53).
    // GRH no lo controla en la fórmula (en 2023–2026 la cobró sólo personal de jornada completa: 461 de 462 pagos en
    // C1/3/4/6); acá se exige: fuera de esas clases o con menos horas de contrato que las del convenio, 196 = 0.
    // Habilitación como coeficiente 1/0 (clase y jornada) y una sola copia de la fórmula: no se repite por clase.
    let eligible = lit('coefficient', '1');
    if (key) eligible = classEligible(key, eligible, lit('coefficient', '0'));
    else report.notes.push('C' + a + ': sin la clase del encuadre como entrada; la garantía no puede limitarse a 3-A..13-I');
    const hours = workingHoursKeys(def, a);
    if (hours) eligible = {op: 'choose', condition: {op: 'compare', left: input(hours.contract, 'hours'), right: input(hours.agreement, 'hours'), operator: 'ge'}, then: eligible, else: lit('coefficient', '0')};
    else report.notes.push('C' + a + ': sin horas de contrato y de convenio en el programa; la garantía no puede exigir la jornada normal');
    const out = eligible.op === 'literal' ? replaced : {op: 'choose', condition: {op: 'compare', left: eligible, right: lit('coefficient', '0'), operator: 'gt'}, then: replaced, else: lit('money', '0')};
    const next = {...structuredClone(r), validFrom: DEC_PERIOD, validUntil: null, expression: out,
      ruleReference: ('Garantía dic-2026 (Acta 007/2026): clases 3-A a 13-I con jornada normal; 535.000 (900000196) menos bono 240.000 (900000550) si lo cobra. Base anterior.').slice(0, 180).trim()};
    r.validUntil = NOV_PERIOD; def.rules.push(next); treat(def, next, '', r);
    addBinding(def, a, 'garantia196Minimo', GUARANTEE_CODE, 'Haber bruto mínimo mensual de la garantía (196), parámetro del maestro con vigencia; Acta 007/2026.');
    if (bonusPart.op !== 'literal') addBinding(def, a, 'bono550Mensual', BONUS_PARAMETER_CODE, 'Bono no remunerativo mensual (550), parámetro del maestro; Acta 007/2026.');
    report.guarantee.push('C' + a + (bonusPart.op !== 'literal' ? ' (535.000 − 240.000 a quien cobra el bono)' : ' (535.000: no cobra el bono)'));
  }
  // 3. Bono 550 en la 2.ª liquidación (vacation) de diciembre.
  for (const a of BONUS_AGREEMENTS.filter(x => agreements.includes(x))) {
    if (def.rules.some(r => r.agreementCode === a && r.code === '550' && r.liquidationTypes.includes('vacation') && live(r, DEC_PERIOD))) { report.notes.push('C' + a + ': el bono de diciembre ya estaba'); continue; }
    const key = classKey(def, a); if (!key) fail('DEC_550', 'El convenio ' + a + ' no tiene la clase del encuadre como entrada: no se puede limitar el bono a 3-A..13-I.');
    const month = def.rules.filter(r => r.agreementCode === a && r.liquidationTypes.includes('monthly') && live(r, DEC_PERIOD));
    const ref = t => ('Bono dic-2026 C' + a + ' (' + DEC_ACTA + ' punto 2; GRH V de noviembre): ' + t).slice(0, 180).trim();
    const mk = (code, nature, expression, t) => ({code, unit: 'money', nature, rounding: {mode: 'half_up', precision: 2}, validFrom: DEC_PERIOD, expression, validUntil: DEC_PERIOD, agreementCode: a, ruleReference: ref(t), liquidationTypes: ['vacation']});
    const rules = [mk('550', 'non_remuneration', classEligible(key, input('bono550Mensual', 'money'), lit('money', '0')), '240.000 a las clases 3-A a 13-I; no remunerativo, no bonificable')];
    rules.push(mk('800000993', 'auxiliary', lit('money', '0'), '993 = 0 (el bono no es remunerativo)'));
    rules.push(mk('800000994', 'auxiliary', con('550'), '994 = 550'));
    for (const c of ['800000995', '800000888']) rules.push(mk(c, 'auxiliary', lit('money', '0'), c.slice(-3) + ' sin conceptos en el bono'));
    const ded = [];
    for (const c of ['601', '604', '682', '685', '701']) {
      const src = month.filter(r => r.code === c && r.nature !== 'auxiliary');
      if (src.length !== 1) fail('DEC_550', 'El convenio ' + a + ' tiene ' + src.length + ' reglas mensuales del ' + c + ' en diciembre.');
      rules.push({...structuredClone(src[0]), validFrom: DEC_PERIOD, validUntil: DEC_PERIOD, liquidationTypes: ['vacation'], ruleReference: ref('misma fórmula del mes sobre 993 + 994')});
      if (c !== '701') ded.push(c);
    }
    rules.push(mk('800000996', 'auxiliary', sum(ded), '996 = 601 + 604 + 682 + 685 (sin jubilación)'));
    for (const c of ['800000990', '800000998', '800000999']) {
      const src = month.find(r => r.code === c); if (!src) fail('DEC_550', 'El convenio ' + a + ' no tiene el total ' + c.slice(-3) + ' mensual.');
      rules.push({...structuredClone(src), validFrom: DEC_PERIOD, validUntil: DEC_PERIOD, liquidationTypes: ['vacation'], ruleReference: ref('misma fórmula del mes')});
    }
    // Referencias a conceptos o auxiliares que no existen en la 2.ª liquidación (600, 703, …) valen cero.
    const has = (op, c) => rules.some(x => x.code === c && (x.nature === 'auxiliary') === (op === 'auxiliary'));
    const fix = n => { if (!n || typeof n !== 'object') return n; if (['concept', 'auxiliary'].includes(n.op) && !has(n.op, n.code)) return lit('money', '0.00'); const o = Array.isArray(n) ? [] : {}; for (const [k, v] of Object.entries(n)) o[k] = fix(v); return o; };
    for (const r of rules) r.expression = fix(r.expression);
    def.rules.push(...rules);
    for (const r of rules) treat(def, r, 'Bono de la 2.ª liquidación: importe fijo del acta, sin prorrateo.');
    addBinding(def, a, 'bono550Mensual', BONUS_PARAMETER_CODE, 'Bono no remunerativo mensual (550), parámetro del maestro; Acta 007/2026.');
    report.bonus.push('C' + a + ': ' + rules.length + ' reglas (550, OSEP 601/604/682/685, 701; sin 600 ni 703)');
  }
  // 5. Aguinaldo para los convenios con mensual que no lo tienen.
  const sacMissing = agreements.filter(a => !def.rules.some(r => r.agreementCode === a && r.liquidationTypes.includes('sac')));
  let result = def;
  if (sacMissing.length) { const s = buildSac(def, sacMissing); result = s.d; report.sac.push(...s.report); }
  // La captura de una corrida con tarifa familiar exige al menos un consumidor de la tarifa en el tipo calculado: sin él,
  // la 2.ª liquidación se detiene (FAMILY_TARIFF_CAPTURE_INVALID). Se agrega un auxiliar de vínculo que lee la primera
  // entrada de tarifa del convenio y vale cero (el 888 del bono, que suma cero); así la corrida del bono lleva
  // su propia tabla familiar declarada, la misma mensual de diciembre.
  for (const a of agreements) {
    const famKeys = (result.bindings ?? []).filter(b => b.agreementCode === a && b.sourceKind === 'family_tariff').map(b => b.key).sort();
    for (const type of ['vacation']) {
      const live_ = result.rules.filter(r => r.agreementCode === a && r.liquidationTypes.includes(type) && live(r, DEC_PERIOD));
      if (!famKeys.length || !live_.length || !result.familyTariffPolicies?.some(p => p.agreementCode === a && p.liquidationType === 'monthly' && live(p, DEC_PERIOD))) continue;
      if (live_.some(r => familyTariffInputKeys(r.expression).some(k => famKeys.includes(k)))) continue;
      // Se usa el auxiliar 888 del bono (que ya vale cero y tiene definición aprobada): pasa a leer la tarifa por cero.
      const zero = live_.find(r => r.code === '800000888' && r.nature === 'auxiliary');
      if (!zero) { report.notes.push('C' + a + ': sin auxiliar 888 en la 2.ª liquidación; la corrida del bono no podrá capturar la tarifa familiar'); continue; }
      zero.expression = {op: 'multiply', left: input(famKeys[0], 'money'), right: lit('coefficient', '0')};
      zero.ruleReference = ('Bono dic-2026 C' + a + ': 888 vale cero; lee la tarifa familiar sólo para declarar la tabla de la 2.ª liquidación.').slice(0, 180);
      report.notes.push('C' + a + ': vínculo de tarifa familiar en la 2.ª liquidación');
    }
  }
  // Políticas por tipo para que la corrida de la 2.ª liquidación y la del aguinaldo puedan capturarse.
  for (const a of agreements) {
    if (result.rules.some(r => r.agreementCode === a && r.liquidationTypes.includes('vacation') && live(r, DEC_PERIOD))) typePolicies(result, a, 'vacation', DEC_PERIOD, report);
    if (result.rules.some(r => r.agreementCode === a && r.liquidationTypes.includes('sac') && live(r, DEC_PERIOD))) typePolicies(result, a, 'sac', DEC_PERIOD, report);
  }
  return {definition: result, report};
}

/** Filas de novedades de la 2.ª liquidación: el porcentaje de OSEP adicional (682) y un 601 distinto del 5 %, tomados
 *  del último recibo mensual (GRH los descuenta también en la V). statements: [{legajo, lines:[{code, amount}]}]. */
export function bonusNoveltyRows(statements, subjects, period = DEC_PERIOD) {
  const bySubject = new Map(subjects.map(s => [s.legajo, s])), rows = [], missing = [];
  for (const s of statements) {
    const line = c => s.lines.find(l => l.code === c), base = ['993', '994'].reduce((a, c) => a + (line(c) ? cents(line(c).amount) : 0n), 0n);
    if (base <= 0n) continue;
    const pct = c => line(c) ? Number(cents(line(c).amount) * 1000000n / base) / 10000 : null; // porcentaje con dos decimales
    const p682 = pct('682'), p601 = pct('601');
    const want = [];
    if (p682 && Math.round(p682 * 100) > 0) want.push(['682', {quantityDecimal: '1', amountCents: String(Math.round(p682 * 100))}]);
    if (p601 !== null && Math.abs(p601 - 5) >= 0.01) want.push(['601', {quantityDecimal: (Math.round(p601 * 100) / 100).toFixed(2), amountCents: null}]);
    if (!want.length) continue;
    const subj = bySubject.get(s.legajo); if (!subj) { missing.push(s.legajo); continue; }
    for (const [code, v] of want) rows.push({legajo: subj.legajo, contractId: subj.contractId.toLowerCase(), identityToken: subj.identityToken, costCenterSourceId: null, adjustmentMonth: null, movementType: null, legalInstrument: null, forced: false,
      rowOrdinal: rows.length + 1, conceptSourceId: code, ...v, observation: 'Bono ' + period + ': mismo porcentaje de OSEP del recibo mensual, como GRH en la 2.ª liquidación.'});
  }
  return {rows, missing};
}

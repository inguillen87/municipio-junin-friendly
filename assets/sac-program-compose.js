// Aguinaldo (SAC) desde diciembre 2026: reglas de tipo «sac» compuestas desde las reglas mensuales vigentes de cada convenio.
// Cómo lo liquida GRH (verificado contra junio 2026 y diciembre 2025, liquidación tipo S):
//  3   = A[22] / 360 × U[3] (importe y días informados por «Preparar aguinaldo» como novedad de tipo sac)
//  993 = sólo el 3; descuentos y contribuciones con las mismas fórmulas del mes sobre ese 993; 996 = descuentos; 998 = 993 − 996.
import {ownProgramRuleKey} from './own-payroll-program-model.js';
import {officialTotalsPolicySha256} from './own-payroll-official-totals.js';
const M = {ownProgramRuleKey}, OT = {officialTotalsPolicySha256};
const START = '2026-12';
const act = r => r.validFrom <= '2026-11' && (r.validUntil == null || r.validUntil >= '2026-11');
const aux = code => ({ op: 'auxiliary', code, stage: 'exact' });
const con = code => ({ op: 'concept', code, stage: 'exact' });
const sum = list => list.length ? list.slice(1).reduce((a, c) => ({ op: 'add', left: a, right: con(c) }), con(list[0])) : { op: 'literal', unit: 'money', value: '0' };
const DED = ['600', '601', '602', '603', '604', '613', '682', '685'], EMP = ['701', '703'];

export function buildSac(def, agreements) {
  const d = structuredClone(def), ns = d.namespaceVersion, report = [];
  for (const A of agreements) {
    const month = d.rules.filter(r => r.agreementCode === A && r.liquidationTypes.includes('monthly') && act(r));
    const pick = code => month.filter(r => r.code === code && r.nature !== 'auxiliary');
    const base = month.find(r => r.code === '800000993');
    if (!base) throw Error('sin 993 ' + A);
    const ref = t => ('SAC C' + A + ' desde 2026-12 (GRH tipo S jun-2026): ' + t).slice(0, 180);
    const mk = (code, nature, expression, t, unit = 'money') => ({ code, unit, nature, rounding: { mode: 'half_up', precision: 2 }, validFrom: START, expression, validUntil: null, agreementCode: A, ruleReference: ref(t), liquidationTypes: ['sac'] });
    const rules = [];
    rules.push(mk('3', 'remuneration', { op: 'multiply', left: { op: 'input', key: 'sacMejorRemuneracion', unit: 'money' }, right: { op: 'divide', left: { op: 'input', key: 'sacDiasSemestre', unit: 'days' }, right: { op: 'literal', unit: 'days', value: '360' } } }, 'mejor remuneración del semestre / 360 × días'));
    rules.push(mk('800000993', 'auxiliary', con('3'), '993 = 3'));
    for (const c of ['800000994', '800000995', '800000888']) rules.push(mk(c, 'auxiliary', { op: 'literal', unit: 'money', value: '0' }, c.slice(-3) + ' sin conceptos en aguinaldo'));
    const ded = [];
    for (const c of [...DED, ...EMP]) for (const r of pick(c)) { rules.push({ ...structuredClone(r), validFrom: START, validUntil: null, liquidationTypes: ['sac'], ruleReference: ref('misma fórmula del mes; ' + (r.ruleReference || '')) }); if (DED.includes(c)) ded.push(c); }
    rules.push(mk('800000996', 'auxiliary', sum([...new Set(ded)]), '996 = descuentos del aguinaldo'));
    for (const c of ['800000990', '800000998', '800000999']) { const r = month.find(x => x.code === c); if (!r) throw Error('sin ' + c + ' ' + A); rules.push({ ...structuredClone(r), validFrom: START, validUntil: null, liquidationTypes: ['sac'], ruleReference: ref('misma fórmula del mes') }); }
    { const has = (op, c) => rules.some(x => x.code === c && (x.nature === 'auxiliary') === (op === 'auxiliary'));
      const fix = n => { if (!n || typeof n !== 'object') return n; if (['concept', 'auxiliary'].includes(n.op) && !has(n.op, n.code)) return { op: 'literal', unit: 'money', value: '0.00' }; const o = Array.isArray(n) ? [] : {}; for (const [k, v] of Object.entries(n)) o[k] = fix(v); return o; };
      for (const r of rules) r.expression = fix(r.expression); }
    d.rules.push(...rules);
    // Tratamiento de participación: el aguinaldo ya trae los días del semestre; no se vuelve a prorratear.
    for (const r of rules) d.periodParticipation.treatments.push({ ruleKey: M.ownProgramRuleKey(r, ns), reference: 'Aguinaldo: los días del semestre ya están en la fórmula; sin segundo prorrateo.', treatment: 'declared_formula' });
    // Entradas del aguinaldo.
    const tmpl = d.bindings.find(b => b.agreementCode === A && b.sourceKind === 'monthly_amount');
    const tq = d.bindings.find(b => b.agreementCode === A && b.sourceKind === 'monthly_quantity');
    d.bindings.push({ ...structuredClone(tmpl), key: 'sacMejorRemuneracion', unit: 'money', sourceCode: '3', combine: 'sum', onMissing: 'error', ruleReference: 'Mejor remuneración total (993) del semestre, informada por «Preparar aguinaldo» desde los recibos.' });
    d.bindings.push({ ...structuredClone(tq), key: 'sacDiasSemestre', unit: 'days', sourceCode: '3', combine: 'sum', onMissing: 'error', ruleReference: 'Días trabajados del semestre (180 si completo), informados por «Preparar aguinaldo».' });
    // Totales oficiales para el tipo sac.
    const ot = d.officialTotalsPolicies.filter(p => p.agreementCode === A && p.liquidationType === 'monthly' && (p.validUntil == null || p.validUntil >= '2026-11')).at(-1);
    if (ot) {
      const c = { ...structuredClone(ot), liquidationType: 'sac', validFrom: START, validUntil: null, supersedes: null, sourceReference: 'Aguinaldo C' + A + ': 993 = 3; 996 = descuentos; como GRH tipo S de junio 2026.' };
      c.contributions = { '990': EMP.filter(x => rules.some(r => r.code === x)), '993': ['3'], '994': [], '995': [], '996': [...new Set(ded)].sort() };
      c.policyId = ('officialTotalsPolicies.' + A + '.' + START + '.sac.' + OT.officialTotalsPolicySha256({ ...c, policyId: 'x' }).slice(0, 32)).slice(0, 128);
      d.officialTotalsPolicies.push(c);
    } else report.push('C' + A + ' sin totales oficiales mensuales');
    report.push('C' + A + ': ' + rules.length + ' reglas de aguinaldo (' + [...new Set(ded)].join(',') + ')');
  }
  return { d, report };
}


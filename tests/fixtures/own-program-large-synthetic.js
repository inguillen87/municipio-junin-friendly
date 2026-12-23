// Programa sintético de más de 4,5 MB (308): el conjunto chico de QA repetido en cientos de convenios inventados,
// con la regla 100 de cada convenio ampliada con un árbol balanceado de sumas de 0,00. Sólo QA: sin valores reales.
import { program, command } from './own-payroll-program-synthetic.js';
import { ownProgramStructure } from '../../assets/own-payroll-program-model.js';
const tree = (depth, i) => depth === 0 ? { op: 'literal', value: '0.00', unit: 'money' } : { op: 'add', left: tree(depth - 1, i), right: tree(depth - 1, i) };
export function largeProgram(agreements = 400) {
  const base = program(), rules = [], bindings = [];
  for (let a = 1; a <= agreements; a++) {
    const agreementCode = String(a);
    for (const r of base.rules) {
      const copy = { ...structuredClone(r), agreementCode, ruleReference: 'Regla inventada QA ' + agreementCode + '; sin norma municipal; programa grande para probar el envío por partes' };
      if (r.code === '100' || r.code === '120') copy.expression = { op: 'add', left: r.expression, right: tree(6, a) };
      rules.push(copy);
    }
    for (const b of base.bindings) bindings.push({ ...b, agreementCode });
  }
  return ownProgramStructure({ rules, bindings, totalsPrecision: base.totalsPrecision });
}
export const largeCommand = (patch = {}) => command({ program: largeProgram(), ...patch });

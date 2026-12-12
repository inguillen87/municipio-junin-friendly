// Aceptación municipal: la garantía provincial (195/199) y el arraigo municipal (97) que la oficina calculaba en Excel.
// Cada prueba lleva el ID del catálogo docs/REQUISITOS_OFICINA_LIQUIDACIONES.md. Las planillas se reproducen celda por
// celda en aritmética decimal exacta y se comparan con MuniControl sobre 300 casos sintéticos por hoja: ningún importe
// corresponde a una persona. Los mínimos garantizados son los de agosto de 2026 (DGE).
import test from 'node:test';
import assert from 'node:assert/strict';
import {GARANTIA_AGOSTO_2026, GARANTIA_TRAMOS, arraigoNoveltyRows, arraigoPercent, GARANTIA_POLICY_AGOSTO_2026} from '../assets/arraigo-garantia-compose.js';
import {composed, evaluateRule, teacherInputs} from './fixtures/arraigo-garantia-synthetic.js';

// Generador determinista (LCG): importes en centavos.
function rng(seed) { let s = BigInt(seed); return (lo, hi) => { s = (s * 6364136223846793005n + 1442695040888963407n) % (1n << 64n); return lo + Number(s % BigInt(hi - lo + 1)); }; }
const c2 = c => (c < 0n ? '-' : '') + ((c < 0n ? -c : c) / 100n) + '.' + String((c < 0n ? -c : c) % 100n).padStart(2, '0');
const cents = v => { const [i, f = ''] = String(v).split('.'); return BigInt(i) * 100n + BigInt((f + '00').slice(0, 2)); };
// Redondeo a centavos, medio hacia arriba, de num/den centavos.
const roundDiv = (num, den) => { const neg = (num < 0n) !== (den < 0n), n = num < 0n ? -num : num, d = den < 0n ? -den : den; const q = (2n * n + d) / (2n * d); return neg ? -q : q; };
const MIN = Object.fromEntries(Object.entries(GARANTIA_AGOSTO_2026.minimums).map(([k, v]) => [k, cents(v)]));
const tramoOf = years => [...GARANTIA_TRAMOS].reverse().find(t => years >= t.from).tramo;
// Celda «COEFICIENTE 81 %» de la planilla y el renglón del TXT (sólo positivos, a dos decimales).
const txt = (minNum, minDen, bruto) => { const dif = roundDiv(minNum - bruto * minDen, minDen); return dif > 0n ? {dif, net: roundDiv((minNum - bruto * minDen) * 81n, minDen * 100n)} : {dif, net: 0n}; };

test('REQ-031 garantía provincial docente: MuniControl da lo mismo que las planillas 195 de la oficina (J55, J42 y repartición 35)', () => {
  const {definition} = composed({policy: GARANTIA_POLICY_AGOSTO_2026}); // las planillas de agosto: la J42 sumaba el ítem aula
  const next = rng(20260813);
  let checked = 0, paid = 0, clause = 0;
  // Hoja «JORNADAS SIMPLES- ESPECIALES» / «COMPLETAS» / «FLOTANTES» (convenio 5): BRUTO = 993 − 70 − 49 − 168, mínimo del tramo
  // (o mínimo / 30 × días), DIF = mínimo − BRUTO, 195 = DIF × 0,81; con 20 años o más la DIF va al 199 («CLAUSULA 199»).
  for (let i = 0; i < 300; i++) {
    const c = {1: next(30000000, 75000000), 19: next(0, 15000000), 47: next(0, 40000000), 70: next(0, 9000000), 49: next(0, 3000000), 168: next(0, 2000000), 90: next(0, 20000000)};
    const years = next(0, 32), days = next(0, 4) === 0 ? next(1, 29) : 30;
    const e993 = BigInt(c[1] + c[19] + c[47] + c[70] + c[49] + c[168]); // bruto de la planilla: sin el arraigo provincial 90
    const bruto = e993 - BigInt(c[70] + c[49] + c[168]);
    const {dif, net} = txt(MIN[tramoOf(years)] * BigInt(days), 30n, bruto);
    const concepts = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, c2(BigInt(v))]));
    const inputs = teacherInputs('5', {years, absences: 30 - days});
    const g195 = evaluateRule(definition, '5', '195', {inputs, concepts}), g199 = evaluateRule(definition, '5', '199', {inputs, concepts});
    if (years >= 20) { assert.equal(g195, '0.00', `caso ${i}`); assert.equal(g199, c2(dif > 0n ? dif : 0n), `caso ${i}: cláusula 199`); if (dif > 0n) clause++; }
    else { assert.equal(g195, c2(net), `caso ${i}: 195`); assert.equal(g199, '0.00', `caso ${i}`); if (net > 0n) paid++; }
    checked++;
  }
  // Hoja «195 MM.AAAA» de la J42 (convenios 12 y 13): BRUTO SUJETO = 993 − (−70) (la planilla suma el ítem aula),
  // MIN × HORAS / 18, mínimo único. Hoja «REP.35» (convenio 14): BRUTO = 993 − 70.
  for (const a of ['12', '13', '14']) for (let i = 0; i < 300; i++) {
    const hours = next(1, 24), c = {1: next(1000000, 30000000) * hours / 4 | 0, 47: next(0, 5000000), 70: next(0, 3000000)};
    const e993 = BigInt(c[1] + c[47] + c[70]), bruto = a === '14' ? e993 - BigInt(c[70]) : e993 + BigInt(c[70]);
    const {net} = txt(MIN['1'] * BigInt(hours), 18n, bruto);
    const concepts = Object.fromEntries(Object.entries(c).map(([k, v]) => [k, c2(BigInt(v))]));
    assert.equal(evaluateRule(definition, a, '195', {inputs: teacherInputs(a, {hours: hours * 4, years: next(0, 30)}), concepts}), c2(net), `C${a} caso ${i}`);
    if (net > 0n) paid++; checked++;
  }
  assert.equal(checked, 1200);
  assert.ok(paid > 300 && clause > 20, 'la muestra incluye garantías pagadas y cláusulas 199');
});

test('REQ-032 arraigo municipal: el lote 97 da lo mismo que el libro de la oficina («incentivo dedicación docente municipal» − «importe arraigo»)', () => {
  const next = rng(20260813 + 97);
  const people = [], expected = [];
  for (let i = 0; i < 300; i++) {
    // Libro SEOS: L asignación de clase, M estado docente, O antigüedad, P % arraigo Dto 1678, Q = (L+M+O) × P / 100.
    const L = BigInt(next(20000000, 60000000)), M = BigInt(next(0, 10000000)), O = BigInt(next(0, 50000000)), base = L + M + O;
    const P = [0, 20, 25, 30, 35, 40][next(0, 5)], AL = next(0, 30), AM = arraigoPercent(AL);
    const Q = roundDiv(base * BigInt(P), 100n);
    const AO = roundDiv(base * BigInt(AM), 100n) - Q; // AN − Q, al centavo (Q ya tiene dos decimales)
    const n = String(i + 1).padStart(12, '0');
    people.push({sourceLegajo: 'S' + i, lines: [{code: '1', amount: c2(L)}, {code: '19', amount: c2(M)}, {code: '47', amount: c2(O)}, {code: '90', amount: c2(Q)}],
      target: {legajo: 'T' + i, contractId: '00000000-0000-4000-8000-' + n, identityToken: 'b'.repeat(64)}, targets: 1, years: AL, previousPercent: null});
    if (AO > 0n) expected.push(['T' + i, String(AO)]);
  }
  const {rows, review} = arraigoNoveltyRows(people, {period: '2026-08'});
  assert.deepEqual(rows.map(r => [r.legajo, r.amountCents]), expected);
  assert.ok(expected.length > 150, 'la muestra incluye pagos');
  assert.deepEqual(review, []);
  assert.ok(rows.every(r => r.conceptSourceId === '97' && r.quantityDecimal === '1' && !r.forced));
});

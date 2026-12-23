// Simulador de paritaria: cuentas exactas con un mes cerrado inventado (ninguna persona ni importe real).
import test from 'node:test';
import assert from 'node:assert/strict';
import {manualSource} from './fixtures/own-manual-synthetic.js';
import {paritariaBase, paritariaScale, simulateParitaria, paritariaParams, paritariaChoices, percentThousandths, pesosToCents, percentOf,
  classNumber, centsText, paritariaAssumptions, PARITARIA_RATES} from '../assets/paritaria-sim-model.js';
import {SIPRESS_RATES} from '../assets/own-f931-sipress.js';

// Cuatro personas: dos de convenio 1 clase 10 (una con 703 y 701, otra sólo 703), una de convenio 1 clase 12 sin
// contribuciones y una de convenio 4 clase 3. Una quinta sólo tiene suplementaria (no cuenta para la base mensual).
const PEOPLE = [
  {legajo: '901', agreement: '1', roster: {category: 'Clase 10'}, monthly: [[1, 'remuneration', '1000000.00'], [2, 'remuneration', '200000.00'], [301, 'non_remuneration', '50000.00'], [703, 'employer_contribution', '129036.00'], [701, 'employer_contribution', '84000.00'], [600, 'deduction', '132000.00']]},
  {legajo: '902', agreement: '1', roster: {category: 'Clase 10'}, monthly: [[1, 'remuneration', '1000000.00'], [703, 'employer_contribution', '107530.00']]},
  {legajo: '903', agreement: '1', roster: {category: '12'}, monthly: [[1, 'remuneration', '400000.00']]},
  {legajo: '904', agreement: '4', roster: {category: 'CAT 3'}, monthly: [[1, 'remuneration', '600000.00'], [250, 'non_remuneration', '30000.00'], [703, 'employer_contribution', '64518.00']]},
  {legajo: '905', agreement: '1', roster: {category: 'Clase 10'}, supplementary: [[550, 'non_remuneration', '24000.00']]},
];
const contract = n => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
const categories = new Map(PEOPLE.map((p, i) => [contract(i + 1), p.roster.category]));

test('entradas: porcentaje con tres decimales, pesos con coma y redondeo mitad hacia arriba', () => {
  assert.equal(percentThousandths('10,753'), 10753); assert.equal(percentThousandths('12.5 %'), 12500); assert.equal(percentThousandths('7'), 7000);
  assert.throws(() => percentThousandths('1,2345')); assert.throws(() => percentThousandths('301'));
  assert.equal(pesosToCents('150.000,50'), 15000050n); assert.equal(pesosToCents('$ 150000.5'), 15000050n); assert.equal(pesosToCents('1.500'), 150000n); assert.equal(pesosToCents(''), null);
  assert.throws(() => pesosToCents('12,345')); assert.throws(() => pesosToCents('', {allowEmpty: false}));
  assert.equal(percentOf(1000n, 10753), 108n); assert.equal(percentOf(50n, 1000), 1n); assert.equal(percentOf(49n, 1000), 0n);
  assert.equal(classNumber('Clase 10'), '10'); assert.equal(classNumber('CAT. 07'), '7'); assert.equal(classNumber('Sin dato'), null);
  assert.equal(centsText(123456789n), '$ 1.234.567,89'); assert.equal(centsText(123456789n, {short: true}), '$ 1,2 M');
  assert.deepEqual(PARITARIA_RATES.map(r => r.rate), [SIPRESS_RATES.employer, SIPRESS_RATES.osepEmployer]);
});

test('base del mes: sólo la mensual, con clase del padrón y contribuciones que tuvo cada persona', async () => {
  const {source} = await manualSource(PEOPLE);
  const base = paritariaBase(source, categories);
  assert.equal(base.people.length, 4); assert.equal(base.withoutMonthly, 1);
  assert.deepEqual(base.people.map(p => [p.agreement, p.category, p.contributions.join('+')]), [['1', 'Clase 10', '703+701'], ['1', 'Clase 10', '703'], ['1', '12', ''], ['4', 'CAT 3', '703']]);
  assert.equal(base.people[0].basic, 100000000n); assert.equal(base.people[0].remunerative, 120000000n); assert.equal(base.people[0].nonRemunerative, 5000000n);
  assert.ok(!JSON.stringify(base.people, (k, v) => typeof v === 'bigint' ? String(v) : v).includes('901'), 'la base no lleva legajos');
  assert.throws(() => paritariaBase({people: []}), /cierres propios/);
  const choices = paritariaChoices(base);
  assert.deepEqual(choices.map(c => [c.agreement, c.people, c.classes.map(x => x.category + ':' + x.people).join(',')]), [['1', 3, 'Clase 10:2,12:1'], ['4', 1, 'CAT 3:1']]);
});

test('aumento del 10 % al básico con bono, garantía y aguinaldo: cada centavo cuadra', async () => {
  const {source} = await manualSource(PEOPLE);
  const base = paritariaBase(source, categories);
  const r = simulateParitaria(base, {mode: 'percent', value: '10', base: 'basic', bonus: '20.000', guarantee: '500.000', months: 12});
  // Aumentos: 100.000 + 100.000 + 40.000 + 60.000 = 300.000. Garantía: la de 440.000 sube a 500.000 (+60.000).
  assert.equal(r.total.increase, 30000000n); assert.equal(r.total.guarantee, 6000000n); assert.equal(r.total.remIncrease, 36000000n);
  // Contribuciones: 901 → 100.000×(10,753 % + 7 %) = 10.753 + 7.000; 902 → 10.753; 903 → 0 (no tenía); 904 → 6.451,80.
  assert.equal(r.total.employerIncrease, 1075300n + 700000n + 1075300n + 645180n);
  // Bono: 4 × 20.000; OSEP 7 % sólo para quien tenía 701 (1.400).
  assert.equal(r.total.bonus, 8000000n); assert.equal(r.total.bonusOsep, 140000n);
  const monthly = 36000000n + 3495780n + 8000000n + 140000n;
  assert.equal(r.total.monthly, monthly);
  assert.equal(r.total.sac, (36000000n + 3495780n) * 12n / 12n);
  assert.equal(r.total.annual, monthly * 12n + 36000000n + 3495780n);
  assert.equal(r.total.reached, 4); assert.equal(r.total.guaranteed, 1); assert.equal(r.total.people, 4);
  // Comparación con el mes cerrado completo: rem 3.200.000 + no rem 80.000 + contribuciones 385.084.
  assert.equal(r.month.current, 320000000n + 8000000n + 38508400n);
  assert.equal(r.change, Number(monthly * 1000000n / (320000000n + 8000000n + 38508400n)) / 10000);
  assert.deepEqual(r.rows.map(x => [x.agreement, x.category, x.people]), [['1', 'Clase 10', 2], ['1', '12', 1], ['4', 'CAT 3', 1]]);
  assert.deepEqual(r.agreements.map(a => [a.agreement, a.people, a.classes]), [['1', 3, 2], ['4', 1, 1]]);
  assert.ok(paritariaAssumptions(r).some(t => t.includes('10,753 %')));
});

test('alcance por clase, monto fijo, meses parciales y escala del maestro', async () => {
  const {source} = await manualSource(PEOPLE);
  const base = paritariaBase(source, categories);
  const scale = paritariaScale([
    {kind: 'scale', active: true, unit: 'money', agreementCode: '1', categoryCode: '10', value: '1000000.00', validFrom: '2026-01', validUntil: null},
    {kind: 'scale', active: true, unit: 'money', agreementCode: '1', categoryCode: '10', value: '900000.00', validFrom: '2025-01', validUntil: '2025-12'},
    {kind: 'concept', active: true, unit: 'money', agreementCode: '1', categoryCode: '10', value: '5.00', validFrom: '2026-01', validUntil: null},
  ], '2026-09');
  assert.deepEqual([...scale.entries()].map(([k, v]) => [k, v.map(String)]), [['1|10', ['100000000']]]);
  const r = simulateParitaria(base, {mode: 'amount', value: '50.000', base: 'basic', months: 6, scope: ['1|Clase 10']}, {scale});
  assert.equal(r.rows.length, 1); assert.equal(r.total.people, 2); assert.equal(r.total.increase, 10000000n);
  assert.equal(r.total.employerIncrease, 537650n + 350000n + 537650n);
  assert.equal(r.total.sac, ((10000000n + 1425300n) * 6n + 6n) / 12n);
  assert.equal(r.total.annual, (10000000n + 1425300n) * 6n + r.total.sac);
  assert.deepEqual(r.rows[0].scale.map(s => [String(s.current), String(s.simulated)]), [['100000000', '105000000']]);
  // Todo un convenio con «*».
  assert.equal(simulateParitaria(base, {mode: 'percent', value: '5', scope: ['1|*']}).total.people, 3);
  // Sobre todo lo remunerativo: 901 tiene 1.200.000 → 60.000.
  assert.equal(simulateParitaria(base, {mode: 'percent', value: '5', base: 'remunerative', scope: ['1|Clase 10']}).total.increase, 6000000n + 5000000n);
});

test('parámetros que no se pueden simular se explican', () => {
  assert.throws(() => paritariaParams({mode: 'percent', value: '0'}), /aumento, un bono o una garantía/);
  assert.throws(() => paritariaParams({mode: 'percent', value: '5', months: 13}), /1 a 12/);
  assert.throws(() => paritariaParams({mode: 'percent', value: '5', scope: []}), /al menos un convenio/);
  assert.equal(paritariaParams({mode: 'percent', value: '0', bonus: '1000'}).bonus, 100000n);
});

test('descargas: Excel con tres hojas y PDF, sólo con totales', async () => {
  const {paritariaWorkbook, paritariaPdf, paritariaFileName, paritariaRequestText} = await import('../assets/paritaria-sim-export.js');
  const {source} = await manualSource(PEOPLE);
  const r = simulateParitaria(paritariaBase(source, categories), {mode: 'percent', value: '12,5', bonus: '10000', guarantee: '450000'});
  const xlsx = paritariaWorkbook(r), pdf = paritariaPdf(r);
  assert.equal(String.fromCharCode(xlsx[0], xlsx[1]), 'PK');
  const raw = new TextDecoder('latin1').decode(xlsx);
  for (const name of ['Resumen', 'Por convenio y clase', 'Supuestos']) assert.ok(raw.includes(name), name);
  assert.ok(!/PERSONA INVENTADA|90[1-5]</.test(raw), 'el Excel no trae nombres ni legajos');
  assert.equal(new TextDecoder('latin1').decode(pdf.slice(0, 8)), '%PDF-1.4');
  assert.equal(paritariaFileName(r, 'pdf'), 'simulacion-paritaria-2026-08-12-5pct.pdf');
  assert.match(paritariaRequestText(r), /12,5 % sobre el básico · bono no remunerativo \$ 10\.000,00 · garantía \$ 450\.000,00/);
});

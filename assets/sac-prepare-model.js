// «Preparar aguinaldo»: arma las novedades del SAC a partir de los recibos del semestre, como GRH.
// Regla de GRH (verificada contra junio 2026, liquidación tipo S, convenios 1, 2, 4, 6, 7 y 11):
//   concepto 3 = A[22] / 360 × U[3]
//   A[22] = la mejor remuneración total (concepto 993) de los recibos mensuales del semestre
//   U[3]  = días del semestre = suma de los días liquidados en el básico (concepto 1; en el convenio 7, el 10), hasta 180
// Las novedades que se generan llevan el concepto 3 con importe = mejor remuneración y cantidad = días; la regla del
// programa hace la cuenta. Si la persona tiene la obra social adicional (682), se copia su porcentaje del último mes,
// porque GRH también la descuenta en el aguinaldo.
// Docentes (convenios 5, 12, 13 y 14; verificado contra junio 2026: C5 164/165, C12 42/43, C13 54/56 a menos de $1):
//   A[22] = mejor mes de 993 + 195 (garantía provincial) + 169 (jornada completa no remunerativa)
//   U[3]  = 30 días por mes cobrado (en el convenio 5, los días del básico cuando el mes lo tiene), hasta 180.
import {salaryExact} from './native-salary-catalog-model.js';

export const SAC_PREPARE_VERSION = 'sac-prepare.v1';
export const SAC_TEACHER_AGREEMENTS = Object.freeze(['5', '12', '13', '14']);
export const SAC_EXCLUDED_AGREEMENTS = Object.freeze([]);
const need = (ok, message) => { if (!ok) throw Object.assign(new Error(message), {code: 'SAC_PREPARE_INVALID'}); };
const cents = v => { need(typeof v === 'string' && /^-?[0-9]+(\.[0-9]{1,6})?$/.test(v), 'Un importe del recibo no es válido.'); const [i, f = ''] = v.split('.'); const neg = i.startsWith('-'); const c = BigInt(i.replace('-', '')) * 100n + BigInt((f + '00').slice(0, 2)) + ((f.length > 2 && Number(f[2]) >= 5) ? 1n : 0n); return neg ? -c : c; };
const qty = v => { need(v === null || typeof v === 'string' && /^-?[0-9]+(\.[0-9]{1,6})?$/.test(v), 'Una cantidad del recibo no es válida.'); return v === null ? 0 : Number(v); };
export const sacSemesterMonths = period => {
  need(typeof period === 'string' && /^[0-9]{4}-(06|12)$/.test(period), 'El aguinaldo se prepara en junio o diciembre.');
  const [y, m] = period.split('-').map(Number), first = m === 6 ? 1 : 7;
  return Array.from({length: 6}, (_, i) => `${y}-${String(first + i).padStart(2, '0')}`);
};

// months: [{period:'2026-07', statements:[{legajo, agreementCode|null, lines:[{code, amount, quantity}]}]}]
// Un mes del semestre que todavía no tiene recibos (por ejemplo diciembre antes de calcularlo) se informa como faltante.
export function sacPrepare({period, months}) {
  const wanted = sacSemesterMonths(period);
  need(Array.isArray(months) && months.length <= 6 && months.every(m => salaryExact(m, ['period', 'statements']) && wanted.includes(m.period) && Array.isArray(m.statements)), 'Los recibos del semestre no tienen el formato esperado.');
  need(new Set(months.map(m => m.period)).size === months.length, 'Un mes del semestre viene repetido.');
  const people = new Map();
  for (const m of [...months].sort((a, b) => a.period < b.period ? -1 : 1)) {
    const seen = new Set();
    for (const s of m.statements) {
      need(salaryExact(s, ['legajo', 'agreementCode', 'lines']) && typeof s.legajo === 'string' && s.legajo.length > 0 && Array.isArray(s.lines), 'Un recibo no identifica el legajo.');
      need(!seen.has(s.legajo), 'El legajo ' + s.legajo + ' tiene dos recibos en ' + m.period + '.'); seen.add(s.legajo);
      const line = c => s.lines.find(l => l.code === c);
      const total = line('993'), basic = s.agreementCode === '7' ? (line('10') ?? line('1')) : (line('1') ?? line('10'));
      const p = people.get(s.legajo) ?? {legajo: s.legajo, agreementCode: s.agreementCode, teacher: false, bestCents: 0n, bestMonth: null, days: 0, months: [], percent682: null};
      // Sin convenio en el recibo, el aporte docente (613) identifica a un docente: sólo esos convenios lo liquidan.
      if (line('613')) p.teacher = true;
      if (s.agreementCode) p.agreementCode = s.agreementCode;
      const docente = SAC_TEACHER_AGREEMENTS.includes(s.agreementCode ?? p.agreementCode) || (!s.agreementCode && !p.agreementCode && !!line('613'));
      const extra = docente ? ['195', '169'].reduce((a, c) => a + (line(c) ? cents(line(c).amount) : 0n), 0n) : 0n;
      const monthBase = (total ? cents(total.amount) : 0n) + extra;
      if (monthBase > p.bestCents) { p.bestCents = monthBase; p.bestMonth = m.period; }
      if (docente) p.days += (s.agreementCode ?? p.agreementCode) === '5' && basic ? qty(basic.quantity) : monthBase > 0n ? 30 : 0;
      else if (basic) p.days += qty(basic.quantity);
      const l682 = line('682'), base = (total ? cents(total.amount) : 0n) + (line('994') ? cents(line('994').amount) : 0n);
      p.percent682 = l682 && base > 0n ? Math.round(Number(cents(l682.amount) * 1000000n / base) / 100) : null; // centésimos de punto: 150 = 1,50 %
      p.months.push(m.period); people.set(s.legajo, p);
    }
  }
  const missingMonths = wanted.filter(w => !months.some(m => m.period === w));
  const rows = [], excluded = [];
  for (const p of [...people.values()].sort((a, b) => Number(a.legajo) - Number(b.legajo) || (a.legajo < b.legajo ? -1 : 1))) {
    if (p.bestCents <= 0n) { excluded.push({legajo: p.legajo, reason: 'sin remuneración en el semestre'}); continue; }
    const days = Math.min(180, Math.round(p.days * 100) / 100);
    if (days <= 0) { excluded.push({legajo: p.legajo, reason: 'sin días liquidados en el semestre'}); continue; }
    const sacCents = (p.bestCents * BigInt(Math.round(days * 100)) + 18000n) / 36000n;
    rows.push({legajo: p.legajo, agreementCode: p.agreementCode, bestCents: p.bestCents.toString(), bestMonth: p.bestMonth, days: String(days), sacCents: sacCents.toString(), percent682: p.percent682 === null ? null : String(p.percent682), months: p.months});
  }
  return Object.freeze({version: SAC_PREPARE_VERSION, period, missingMonths, rows, excluded});
}

// Filas de la novedad de aguinaldo (tipo «sac»): concepto 3 y, si corresponde, el porcentaje del 682.
export function sacNoveltyRows(prepared, subjects) {
  need(prepared?.version === SAC_PREPARE_VERSION && Array.isArray(prepared.rows), 'Prepará el aguinaldo antes de cargarlo.');
  const bySubject = new Map(subjects.map(s => [s.legajo, s])), rows = [], missing = [];
  for (const r of prepared.rows) {
    const s = bySubject.get(r.legajo); if (!s) { missing.push(r.legajo); continue; }
    const base = {legajo: s.legajo, contractId: s.contractId.toLowerCase(), identityToken: s.identityToken, costCenterSourceId: null, adjustmentMonth: null, movementType: null, legalInstrument: null, forced: false};
    rows.push({...base, rowOrdinal: rows.length + 1, conceptSourceId: '3', quantityDecimal: r.days, amountCents: r.bestCents, observation: 'Aguinaldo ' + prepared.period + ': mejor remuneración del semestre (' + r.bestMonth + ') y días liquidados, como GRH.'});
    if (r.percent682) rows.push({...base, rowOrdinal: rows.length + 1, conceptSourceId: '682', quantityDecimal: '1', amountCents: r.percent682, observation: 'Obra social adicional sobre el aguinaldo: mismo porcentaje del último recibo, como GRH.'});
  }
  return {rows, missing};
}

// Un mes del semestre sin recibos de GRH se toma de los cierres mensuales propios de MuniControl (recibos de cierre
// verificados): 993 = total remunerativo, 994 = no remunerativo, cada concepto con su importe y, para el básico (1/10),
// la cantidad de días del cálculo. El legajo es el número de legajo de la persona, igual que en GRH.
const fractionText = v => { if (v && typeof v === 'object' && /^-?[0-9]+$/.test(v.numerator) && /^[1-9][0-9]*$/.test(v.denominator)) return String(Math.round(Number(v.numerator) / Number(v.denominator) * 1e6) / 1e6); return typeof v === 'string' ? v : null; };
export function sacStatementsFromOwnClose(receipts) {
  need(Array.isArray(receipts), 'Los cierres propios no tienen el formato esperado.');
  const statements = new Map();
  for (const r of receipts) {
    const s = r?.snapshot; need(s && Array.isArray(s.employees) && Array.isArray(s.concepts), 'Un cierre propio no tiene personas ni conceptos.');
    for (const e of s.employees) {
      need(!statements.has(String(e.employeeNumber)), 'El legajo ' + e.employeeNumber + ' aparece en dos cierres del mismo mes.');
      const amounts = new Map();
      for (const c of s.concepts) if (c.contractId === e.contractId && c.nature !== 'auxiliary') amounts.set(c.conceptCode, (amounts.get(c.conceptCode) ?? 0n) + cents(c.amount));
      const qty = new Map((e.quantities ?? []).map(q => [q.conceptCode, fractionText(q.exactValue ?? q.value)]));
      const money = c => { const v = c < 0n ? -c : c, t = (c < 0n ? '-' : '') + (v / 100n) + '.' + String(v % 100n).padStart(2, '0'); return t; };
      const lines = [...amounts].map(([code, c]) => ({code, amount: money(c), quantity: qty.get(code) ?? null}));
      lines.push({code: '993', amount: e.totals.remuneration, quantity: null}, {code: '994', amount: e.totals.non_remuneration, quantity: null});
      statements.set(String(e.employeeNumber), {legajo: String(e.employeeNumber), agreementCode: String(e.agreementCode), lines});
    }
  }
  return [...statements.values()];
}

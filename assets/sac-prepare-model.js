// «Preparar aguinaldo»: arma las novedades del SAC a partir de los recibos del semestre, como GRH.
// Regla de GRH (concepto 3, liquidación tipo S; manual de fórmulas y respaldo del 29/11/2026):
//   concepto 3 = A[22] / 360 × U[3]
//   A[22] = mayor valor mensual del semestre del acumulador 2 «Total haberes sujetos p/SAC»:
//           993 + 169 + 195 − retroactivos (2, 3, 5, 115, 200, 201, 203–210, 214, 217–219, 221, 222, 224, 226, 227,
//           230, 231, 290, 291, 295, 297–299, 647). El mes suma TODAS sus liquidaciones (mensual, suplementarias,
//           1.ª quincena, final) salvo la del bono (tipo V de GRH, «vacation» en MuniControl) y la del propio aguinaldo.
//   U[3]  = acumulador 6 sumado en el semestre: días del básico (1; en el convenio 7, el 10) − 100 (suspensión)
//           − 101 (inasistencias injustificadas) − 108 (licencia sin goce), hasta 180.
// Medido contra el respaldo de GRH (no docentes, diferencia menor a $1): ver perf/diciembre/REPORTE.md.
// Las novedades que se generan llevan el concepto 3 con importe = mejor remuneración y cantidad = días; la regla del
// programa hace la cuenta. Si la persona tiene la obra social adicional (682), se copia su porcentaje del último mes,
// porque GRH también la descuenta en el aguinaldo.
// Docentes (convenios 5, 12, 13 y 14; verificado contra junio 2026: C5 164/165, C12 42/43, C13 54/56 a menos de $1):
//   misma base (el acumulador 2 es común); días = 30 por mes cobrado (en el convenio 5, los días del básico), hasta 180.
import {salaryExact} from './native-salary-catalog-model.js';

export const SAC_PREPARE_VERSION = 'sac-prepare.v2';
// Acumulador 2 de GRH: lo que resta de la base (retroactivos y el propio aguinaldo).
export const SAC_BASE_SUBTRACT = Object.freeze(['2', '3', '5', '115', '200', '201', '203', '204', '205', '206', '207', '208', '209', '210', '214', '217', '218', '219', '221', '222', '224', '226', '227', '230', '231', '290', '291', '295', '297', '298', '299', '647']);
export const SAC_BASE_ADD = Object.freeze(['169', '195']);
// Acumulador 6 de GRH: días que se restan de los del básico.
export const SAC_DAYS_SUBTRACT = Object.freeze(['100', '101', '108']);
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

// months: [{period:'2026-07', statements:[{legajo, agreementCode|null, source?, lines:[{code, amount, quantity}]}]}]
// Un legajo puede tener varios recibos en el mes (mensual, suplementaria, otro cierre propio): se suman. Cada recibo
// declara su origen («source»: tipo de liquidación de GRH o cierre propio); el mismo origen dos veces se rechaza para
// no contar dos veces el mismo recibo. Sin «source» vale como un único recibo del mes (forma anterior).
// Un mes del semestre que todavía no tiene recibos (por ejemplo diciembre antes de calcularlo) se informa como faltante.
export function sacPrepare({period, months}) {
  const wanted = sacSemesterMonths(period);
  need(Array.isArray(months) && months.length <= 6 && months.every(m => salaryExact(m, ['period', 'statements']) && wanted.includes(m.period) && Array.isArray(m.statements)), 'Los recibos del semestre no tienen el formato esperado.');
  need(new Set(months.map(m => m.period)).size === months.length, 'Un mes del semestre viene repetido.');
  const people = new Map();
  for (const m of [...months].sort((a, b) => a.period < b.period ? -1 : 1)) {
    const seen = new Set(), month = new Map();
    for (const s of m.statements) {
      need((salaryExact(s, ['legajo', 'agreementCode', 'lines']) || salaryExact(s, ['legajo', 'agreementCode', 'source', 'lines']) && typeof s.source === 'string' && s.source.length > 0)
        && typeof s.legajo === 'string' && s.legajo.length > 0 && Array.isArray(s.lines), 'Un recibo no identifica el legajo.');
      const key = s.legajo + '\u0000' + (s.source ?? '');
      need(!seen.has(key), 'El legajo ' + s.legajo + ' tiene dos recibos ' + (s.source ? 'de ' + s.source + ' ' : '') + 'en ' + m.period + '.'); seen.add(key);
      need(![...seen].some(k => k !== key && k.startsWith(s.legajo + '\u0000') && (s.source === undefined || k === s.legajo + '\u0000')), 'El legajo ' + s.legajo + ' tiene dos recibos en ' + m.period + '.');
      const acc = month.get(s.legajo) ?? {agreementCode: null, amounts: new Map(), quantities: new Map(), codes: new Set()};
      if (s.agreementCode) acc.agreementCode = s.agreementCode;
      for (const l of s.lines) {
        need(l && typeof l.code === 'string', 'Un renglón del recibo no tiene concepto.');
        acc.codes.add(l.code);
        acc.amounts.set(l.code, (acc.amounts.get(l.code) ?? 0n) + cents(l.amount));
        acc.quantities.set(l.code, (acc.quantities.get(l.code) ?? 0) + qty(l.quantity ?? null));
      }
      month.set(s.legajo, acc);
    }
    for (const [legajo, acc] of month) {
      const has = c => acc.codes.has(c), amt = c => acc.amounts.get(c) ?? 0n, q = c => acc.quantities.get(c) ?? 0;
      const p = people.get(legajo) ?? {legajo, agreementCode: acc.agreementCode, teacher: false, bestCents: 0n, bestMonth: null, days: 0, months: [], percent682: null};
      // Sin convenio en el recibo, el aporte docente (613) identifica a un docente: sólo esos convenios lo liquidan.
      if (has('613')) p.teacher = true;
      if (acc.agreementCode) p.agreementCode = acc.agreementCode;
      const agreement = acc.agreementCode ?? p.agreementCode;
      const docente = SAC_TEACHER_AGREEMENTS.includes(agreement) || (!agreement && has('613'));
      // Acumulador 2 de GRH: 993 + 169 + 195 − retroactivos.
      const monthBase = amt('993') + SAC_BASE_ADD.reduce((a, c) => a + amt(c), 0n) - SAC_BASE_SUBTRACT.reduce((a, c) => a + amt(c), 0n);
      if (monthBase > p.bestCents) { p.bestCents = monthBase; p.bestMonth = m.period; }
      const basicCode = agreement === '7' ? (has('10') ? '10' : '1') : (has('1') ? '1' : '10');
      const basicDays = has(basicCode) ? q(basicCode) : null;
      if (docente) p.days += agreement === '5' && basicDays !== null ? basicDays : monthBase > 0n ? 30 : 0;
      else if (basicDays !== null) p.days += basicDays - SAC_DAYS_SUBTRACT.reduce((a, c) => a + q(c), 0);
      const base = amt('993') + amt('994');
      p.percent682 = has('682') && base > 0n ? Math.round(Number(amt('682') * 1000000n / base) / 100) : null; // centésimos de punto: 150 = 1,50 %
      p.months.push(m.period); people.set(legajo, p);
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

// Un mes sin recibos de GRH se toma de los cierres propios de MuniControl (recibos de cierre verificados): 993 = total
// remunerativo, 994 = no remunerativo, cada concepto con su importe y su cantidad. El legajo es el número de legajo de
// la persona, igual que en GRH. Una persona puede estar en varios cierres del mes (otro grupo, una suplementaria): cada
// cierre es un recibo distinto y «Preparar aguinaldo» los suma, como el acumulador de GRH. El mismo cierre dos veces se
// rechaza, y también una persona repetida dentro de un mismo cierre.
const fractionText = v => { if (v && typeof v === 'object' && /^-?[0-9]+$/.test(v.numerator) && /^[1-9][0-9]*$/.test(v.denominator)) return String(Math.round(Number(v.numerator) / Number(v.denominator) * 1e6) / 1e6); return typeof v === 'string' ? v : null; };
export function sacStatementsFromOwnClose(receipts) {
  need(Array.isArray(receipts), 'Los cierres propios no tienen el formato esperado.');
  const statements = [], closes = new Set();
  receipts.forEach((r, index) => {
    const s = r?.snapshot; need(s && Array.isArray(s.employees) && Array.isArray(s.concepts), 'Un cierre propio no tiene personas ni conceptos.');
    need(!closes.has(s), 'El mismo cierre propio vino dos veces.'); closes.add(s);
    const id = typeof r.snapshotSha256 === 'string' && r.snapshotSha256 ? r.snapshotSha256 : 'n' + index;
    need(!closes.has(id), 'El mismo cierre propio vino dos veces.'); closes.add(id);
    const source = 'cierre propio ' + (r.liquidationType ?? 'monthly') + ' ' + id.slice(0, 12);
    const inClose = new Set();
    for (const e of s.employees) {
      const legajo = String(e.employeeNumber);
      need(!inClose.has(legajo), 'El legajo ' + legajo + ' aparece dos veces en el mismo cierre.'); inClose.add(legajo);
      const amounts = new Map();
      for (const c of s.concepts) if (c.contractId === e.contractId && c.nature !== 'auxiliary') amounts.set(c.conceptCode, (amounts.get(c.conceptCode) ?? 0n) + cents(c.amount));
      const qty = new Map((e.quantities ?? []).map(q => [q.conceptCode, fractionText(q.exactValue ?? q.value)]));
      const money = c => { const v = c < 0n ? -c : c, t = (c < 0n ? '-' : '') + (v / 100n) + '.' + String(v % 100n).padStart(2, '0'); return t; };
      const lines = [...amounts].map(([code, c]) => ({code, amount: money(c), quantity: qty.get(code) ?? null}));
      // Días sin importe (100 suspensión, 101 inasistencias, 108 sin goce) también cuentan para el aguinaldo.
      for (const [code, v] of qty) if (!amounts.has(code) && ['100', '101', '108'].includes(code) && v !== null) lines.push({code, amount: '0.00', quantity: v});
      lines.push({code: '993', amount: e.totals.remuneration, quantity: null}, {code: '994', amount: e.totals.non_remuneration, quantity: null});
      statements.push({legajo, agreementCode: String(e.agreementCode), source, lines});
    }
  });
  return statements;
}
// Tipos de liquidación que entran en la base del aguinaldo: todas menos la del bono (V / «vacation») y el aguinaldo.
export const SAC_GRH_TYPES = Object.freeze(['M', 'O', 'P', 'F']);
export const SAC_OWN_TYPES = Object.freeze(['monthly', 'supplementary', 'first_fortnight', 'final', 'other']);

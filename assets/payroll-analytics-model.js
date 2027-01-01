// Cuentas del «Análisis» (sólo agregados). Sin pantalla: se prueba sola.
export const AGREEMENTS = Object.freeze({ '1': 'Planta Permanente', '2': 'Funcionarios', '4': 'Personal Temporario', '5': 'Jardines Maternales', '6': 'Personal Interino',
  '7': 'Concejales', '11': 'HCD Secretaría', '12': 'Horas cátedra Deportes', '13': 'Horas cátedra Cultura', '14': 'Orquestas Infantiles' });
export const KINDS = Object.freeze({ M: 'Mensual', S: 'Aguinaldo', V: 'Vacaciones', O: 'Otras', F: 'Liquidación final', P: 'Otras' });
export const agreementName = code => AGREEMENTS[code] ?? 'Convenio ' + code;
const num = v => Number(v) || 0;

/** Serie mensual del tipo pedido: total y por convenio, en orden de mes. */
export function monthlySeries(rows, kind = 'M') {
  const months = [...new Set(rows.filter(r => r.kind === kind).map(r => r.period))].sort();
  const byMonth = new Map(months.map(m => [m, { period: m, net: 0, gross: 0, employer: 0, people: 0, origin: new Set(), agreements: {} }]));
  for (const r of rows) {
    if (r.kind !== kind) continue;
    const m = byMonth.get(r.period); m.net += num(r.net); m.gross += num(r.gross); m.employer += num(r.employer); m.people += r.people; m.origin.add(r.origin);
    m.agreements[r.agreement] = (m.agreements[r.agreement] ?? 0) + num(r.net);
  }
  return months.map(m => { const x = byMonth.get(m); return { ...x, cost: x.gross + x.employer, origin: [...x.origin].join(' y ') }; });
}

/** Meses en curso (después del último completo): qué convenios ya están y cuáles faltan, contra el último mes completo. */
export function monthsInProgress(rows, kind = 'M') {
  const series = completeMonths(monthlySeries(rows, kind)), last = series.filter(m => m.complete).at(-1);
  if (!last) return [];
  const expected = Object.keys(last.agreements);
  return series.filter(m => !m.complete && m.period > last.period).map(m => {
    const done = Object.keys(m.agreements);
    return { period: m.period, people: m.people, net: m.net, origin: m.origin,
      done: done.map(agreementName).sort((a, b) => a.localeCompare(b, 'es')),
      missing: expected.filter(a => !done.includes(a)).map(agreementName).sort((a, b) => a.localeCompare(b, 'es')) };
  });
}

/** Un mes está completo si liquidó al menos el 90 % de las personas de los meses anteriores (un mes con pocos convenios
 * cargados no se toma como «el último mes»). */
export function completeMonths(series) {
  return series.map((m, i) => { const prev = series.slice(Math.max(0, i - 3), i).map(x => x.people); const ref = prev.length ? Math.max(...prev) : m.people;
    return { ...m, complete: m.people >= 0.9 * ref }; });
}

/** Indicadores del último mes completo y su variación contra el mes completo anterior. Avisa si hay un mes posterior parcial. */
export function headline(series) {
  const marked = completeMonths(series), full = marked.filter(m => m.complete), last = full.at(-1), prev = full.at(-2);
  if (!last) return null;
  const change = (a, b) => b ? (a - b) / b : null, partial = marked.filter(m => !m.complete && m.period > last.period).map(m => m.period);
  return { period: last.period, net: last.net, cost: last.cost, people: last.people, origin: last.origin, partial,
    netChange: prev ? change(last.net, prev.net) : null, peopleChange: prev ? last.people - prev.people : null,
    netPerPerson: last.people ? last.net / last.people : null };
}

/** Neto del mes por convenio, de mayor a menor. */
export function byAgreement(rows, period, kind = 'M') {
  const out = new Map();
  for (const r of rows) if (r.period === period && r.kind === kind) {
    const x = out.get(r.agreement) ?? { agreement: r.agreement, name: agreementName(r.agreement), net: 0, people: 0 };
    x.net += num(r.net); x.people += r.people; out.set(r.agreement, x);
  }
  return [...out.values()].sort((a, b) => b.net - a.net);
}

/** Liquidaciones fuera de la mensual (aguinaldo, vacaciones, finales, otras) de los últimos meses, la más reciente primero. */
export function extras(rows, months = 12) {
  const periods = [...new Set(rows.map(r => r.period))].sort().slice(-months), out = new Map();
  for (const r of rows) {
    if (r.kind === 'M' || !periods.includes(r.period)) continue;
    const kind = ['S', 'V', 'F'].includes(r.kind) ? r.kind : 'O', k = r.period + kind;
    const x = out.get(k) ?? { period: r.period, kind, name: KINDS[kind], net: 0, people: 0 };
    x.net += num(r.net); x.people += r.people; out.set(k, x);
  }
  return [...out.values()].sort((a, b) => b.period.localeCompare(a.period) || b.net - a.net);
}

/** Estado de cada reloj por su última marca: al día (≤ 2 días), atrasado (≤ 7) o sin datos. */
export function clockStatus(clocks, now = Date.now()) {
  return clocks.map(c => { const days = c.lastMark ? (now - Date.parse(c.lastMark)) / 86400000 : null;
    return { site: c.site, lastMark: c.lastMark, days, state: days === null ? 'sin-datos' : days <= 2 ? 'al-dia' : days <= 7 ? 'atrasado' : 'caido' }; })
    .sort((a, b) => (a.days ?? 1e9) - (b.days ?? 1e9));
}

export const money = (v, short = false) => short && Math.abs(v) >= 1e6
  ? '$ ' + (v / 1e6).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' M'
  : '$ ' + Math.round(v).toLocaleString('es-AR');
export const monthLabel = (p, long = false) => new Date(Date.UTC(+p.slice(0, 4), +p.slice(5, 7) - 1, 15)).toLocaleDateString('es-AR', { month: long ? 'long' : 'short', year: long ? 'numeric' : '2-digit', timeZone: 'UTC' });

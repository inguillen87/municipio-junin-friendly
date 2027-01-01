// Tablero del Intendente (puro: sin red ni DOM). Junta lecturas agregadas que MuniControl ya tiene:
//  · «Análisis» de sueldos (271): costo en personal por mes y convenio, relojes;
//  · «Personal y asistencia hoy» (275): plantel activo, altas y bajas;
//  · ausentismo agregado (fuente GRH, hasta su corte);
//  · presupuesto aprobado 2026 (ordenanza): gasto total y planta presupuestada;
//  · alertas calculadas (sólo cuántos casos).
// Nada de esto trae una persona: cada bloque se arma sólo si su lectura respondió, y un bloque sin lectura se dice.
import {monthlySeries, headline, byAgreement, clockStatus, agreementName, completeMonths} from './payroll-analytics-model.js';

// Igual que «Personal y asistencia hoy» (workforce-analytics-page.js, que no se importa porque se monta solo).
export function yearMovements(movements) {
  const last = movements.slice(-12), hires = last.reduce((t, m) => t + m.hires, 0), exits = last.reduce((t, m) => t + m.exits, 0);
  return {hires, exits, balance: hires - exits};
}
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const monthText = p => /^\d{4}-\d{2}/.test(p ?? '') ? MONTHS[Number(p.slice(5, 7)) - 1] + ' de ' + p.slice(0, 4) : '';
export const pesos = (v, short = false) => short && Math.abs(v) >= 1e6
  ? '$ ' + (v / 1e6).toLocaleString('es-AR', {maximumFractionDigits: 1, minimumFractionDigits: 1}) + ' M'
  : '$ ' + Math.round(v).toLocaleString('es-AR');
export const signedPercent = v => v === null || !Number.isFinite(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toLocaleString('es-AR', {maximumFractionDigits: 1}) + ' %';

/** Gasto en personal: último mes completo (cerrado), su variación, la serie de 13 meses y los convenios. */
export function spendBlock(payroll) {
  if (!Array.isArray(payroll?.payroll)) return null;
  const series = monthlySeries(payroll.payroll, 'M'), h = headline(series);
  if (!h) return null;
  const marked = completeMonths(series), full = marked.filter(m => m.complete), i = full.findIndex(m => m.period === h.period);
  const prev = i > 0 ? full[i - 1] : null, yearAgo = full.find(m => m.period === String(Number(h.period.slice(0, 4)) - 1) + h.period.slice(4));
  const year = h.period.slice(0, 4), ytd = full.filter(m => m.period.startsWith(year) && m.period <= h.period);
  return Object.freeze({
    period: h.period, cost: h.cost, net: h.net, people: h.people, origin: h.origin, partial: h.partial,
    costChange: prev && prev.cost ? h.cost / prev.cost - 1 : null, yearChange: yearAgo && yearAgo.cost ? h.cost / yearAgo.cost - 1 : null,
    trend: full.filter(m => m.period <= h.period).slice(-13).map(m => ({period: m.period, cost: m.cost, net: m.net, people: m.people})),
    agreements: byAgreement(payroll.payroll, h.period).map(a => ({...a, name: agreementName(a.agreement)})),
    ytd: {year, months: ytd.length, cost: ytd.reduce((t, m) => t + m.cost, 0)},
  });
}

/** Personal activo hoy y movimientos: los últimos 12 meses y el último mes con datos. */
export function staffBlock(workforce) {
  if (!Number.isSafeInteger(workforce?.active)) return null;
  const moves = Array.isArray(workforce.movements) ? workforce.movements : [], last = moves.at(-1) ?? null;
  return Object.freeze({active: workforce.active, today: workforce.today, year: yearMovements(moves), last,
    movements: moves.slice(-12), byAgreement: Array.isArray(workforce.byAgreement) ? workforce.byAgreement.slice(0, 8) : []});
}

/** Ausentismo del último mes completo de la serie mensual (la fuente marca el mes parcial). */
export function absenceBlock(analytics, facets = null, active = null) {
  const series = Array.isArray(analytics?.series) ? analytics.series.filter(s => s && !s.partial && /^\d{4}-\d{2}/.test(s.period ?? '')) : [];
  const last = series.at(-1); if (!last) return null;
  const prev = series.at(-2) ?? null;
  return Object.freeze({period: last.period.slice(0, 7), events: last.events, people: last.affectedPeople, days: last.sourceDeclaredDays,
    change: prev && prev.events ? last.events / prev.events - 1 : null, cutoff: facets?.maxDate ?? null,
    share: Number.isSafeInteger(active) && active > 0 && Number.isFinite(last.affectedPeople) ? last.affectedPeople / active : null,
    trend: series.slice(-12).map(s => ({period: s.period.slice(0, 7), events: s.events, people: s.affectedPeople}))});
}

/** Relojes: cuántos al día, atrasados y sin datos, según la última marca de cada uno. */
export function clocksBlock(payroll, now = Date.now()) {
  if (!Array.isArray(payroll?.clocks) || !payroll.clocks.length) return null;
  const all = clockStatus(payroll.clocks, now), count = s => all.filter(c => c.state === s).length;
  return Object.freeze({total: all.length, ok: count('al-dia'), late: count('atrasado'), down: count('caido') + count('sin-datos'),
    worst: all.filter(c => c.state !== 'al-dia').slice(-5).reverse().map(c => ({site: c.site, days: c.days}))});
}

/** Presupuesto aprobado 2026 contra lo liquidado: el presupuesto no abre «gasto en personal», así que se compara contra el total. */
export function budgetBlock(budget, spend) {
  const total = Number(budget?.approved?.expenditures);
  if (!Number.isFinite(total) || total <= 0) return null;
  const staffing = budget.approved?.staffingEstablishment;
  const positions = [...(staffing?.departmentExecutive ?? []), ...(staffing?.deliberativeCouncil ?? [])].filter(r => r.unit === 'position').reduce((t, r) => t + (Number(r.quantity) || 0), 0);
  const sameYear = spend && String(budget.fiscalYear) === spend.ytd.year;
  return Object.freeze({fiscalYear: budget.fiscalYear, total, instrument: budget.source?.legalInstrument?.number ?? null, positions,
    spent: sameYear ? spend.ytd.cost : null, months: sameYear ? spend.ytd.months : 0, share: sameYear ? spend.ytd.cost / total : null,
    // Lo que «correspondería» por meses transcurridos si el gasto fuera parejo (doce meses más aguinaldo, trece partes).
    pace: sameYear ? spend.ytd.months / 13 : null, executionLoaded: budget.execution?.available === true});
}

/** Las alertas principales: las graves primero, como mucho `max`. */
export const topAlerts = (alerts, max = 6) => (Array.isArray(alerts) ? alerts : []).slice(0, max);

/** Qué falta para cada bloque, en palabras: un bloque sin lectura no es un cero. */
export const BLOCK_MISSING = Object.freeze({
  spend: 'El gasto en personal necesita el permiso de lectura de liquidaciones o de novedades.',
  staff: 'El personal activo necesita el permiso de consulta de dotación o de analítica.',
  absence: 'El ausentismo necesita el permiso de analítica de ausentismo.',
  clocks: 'El estado de los relojes sale de la misma lectura que el gasto en personal.',
  budget: 'El presupuesto necesita el permiso de lectura del presupuesto aprobado.',
  alerts: 'Tu cuenta no lee ninguna de las fuentes de alertas.',
});

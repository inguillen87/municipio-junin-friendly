// Propuesta de Mayor dedicación (44) y Full Time (95) a partir de las horas por encima de 6 por día del mes anterior.
// Regla deducida de marzo-noviembre 2026 contra lo pagado por GRH (ver migración 270). Hugo decide; nada se paga solo.
export const DEDICATION_RULE = Object.freeze({ hoursPerStep: 6, percentPerStep: 5, maxPercent: 100, fullTimeFromHours: 40, minCompleteDays: 1 });

/** Porcentaje del 44 para unas horas de dedicación: paso de 5 % cada 6 h, al paso más cercano (mitad hacia arriba), tope 100. */
export function dedicationPercentForSeconds(seconds, rule = DEDICATION_RULE) {
  if (!Number.isSafeInteger(seconds) || seconds < 0) return null;
  const step = rule.hoursPerStep * 3600;
  return Math.min(rule.maxPercent, rule.percentPerStep * Math.floor((seconds + step / 2) / step));
}

/** Propuesta para una persona: {concept:'95'|'44'|null, percent, reason}. */
export function proposeDedication(person, rule = DEDICATION_RULE) {
  if (!person || person.completeDays < rule.minCompleteDays) return { concept: null, percent: 0, reason: 'sin_marcas' };
  if (person.aboveSeconds >= rule.fullTimeFromHours * 3600) return { concept: '95', percent: 100, reason: 'full_time' };
  const percent = dedicationPercentForSeconds(person.aboveSeconds, rule);
  return percent > 0 ? { concept: '44', percent, reason: 'horas' } : { concept: null, percent: 0, reason: 'sin_horas' };
}

export const hoursLabel = s => Number.isSafeInteger(s) ? Math.floor(s / 3600) + ' h ' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ' min' : '—';
const same = (a, b) => (a?.concept ?? null) === (b?.concept ?? null) && (a?.percent ?? 0) === (b?.percent ?? 0);

/**
 * Filas de trabajo para Hugo. decisions: Map contractId -> {kind:'accept'|'previous'|'custom'|'none', percent?, fullTime?}.
 * Sin decisión explícita, se usa la propuesta. El resultado `final` es lo que se enviaría a Noelia.
 */
export function dedicationRows(history, decisions = new Map(), rule = DEDICATION_RULE) {
  return (history?.people ?? []).map(p => {
    const proposal = proposeDedication(p, rule);
    // Sin marcas (reloj caído, licencia) no se quita lo que ya cobraba: por defecto, igual al mes anterior.
    const d = decisions.get(p.contractId) ?? (proposal.reason === 'sin_marcas' && p.previous ? { kind: 'previous' } : { kind: 'accept' });
    let final;
    if (d.kind === 'previous') final = p.previous ? { concept: p.previous.concept, percent: p.previous.percent } : { concept: null, percent: 0 };
    else if (d.kind === 'none') final = { concept: null, percent: 0 };
    else if (d.kind === 'custom') final = d.fullTime ? { concept: '95', percent: 100 } : (d.percent > 0 ? { concept: '44', percent: d.percent } : { concept: null, percent: 0 });
    else final = { concept: proposal.concept, percent: proposal.percent };
    const change = !same(final, p.previous && { concept: p.previous.concept, percent: p.previous.percent });
    return Object.freeze({ ...p, proposal, decision: d.kind, final, changesFromPrevious: change,
      matchesPrevious: same(proposal, p.previous && { concept: p.previous.concept, percent: p.previous.percent }) });
  });
}

export function dedicationSummary(rows) {
  const out = { people: rows.length, fullTime: 0, dedication: 0, none: 0, changed: 0, withoutMarks: 0, matchesPrevious: 0 };
  for (const r of rows) {
    if (r.final.concept === '95') out.fullTime++; else if (r.final.concept === '44') out.dedication++; else out.none++;
    if (r.changesFromPrevious) out.changed++;
    if (r.proposal.reason === 'sin_marcas') out.withoutMarks++;
    if (r.matchesPrevious) out.matchesPrevious++;
  }
  return out;
}

/** Novedades a preparar para Noelia: una fila por persona con 44 o 95. Observación con el fundamento. */
export function dedicationNoveltyRows(rows, period) {
  return rows.filter(r => r.final.concept).map(r => Object.freeze({
    contractId: r.contractId, legajo: r.legajo, conceptSourceId: r.final.concept, quantityDecimal: String(r.final.percent),
    observation: ('Mayor dedicación ' + period + ': ' + hoursLabel(r.aboveSeconds) + ' sobre 6 h/día en ' + r.completeDays
      + ' días (' + (r.decision === 'accept' ? 'propuesta aceptada' : r.decision === 'previous' ? 'igual al mes anterior' : 'decisión de Personal') + ')').slice(0, 200),
  }));
}

/**
 * Junta la historia de marcas (270) con el estado del circuito (273):
 * - «mes anterior»: lo aprobado en MuniControl o, si no hay, lo que pagó GRH en el recibo del mes base;
 * - quien cobró 44/95 en GRH o lo tiene fijo, aunque no tenga marcas, entra a la lista para que nadie quede afuera;
 * - devuelve las decisiones iniciales: lo fijo se propone solo.
 */
export function mergeDedicationState(history, state) {
  const people = new Map((history?.people ?? []).map(p => [p.contractId, { ...p }]));
  const blank = x => ({ contractId: x.contractId, legajo: x.legajo, agreementCode: x.agreementCode ?? null, days: 0, completeDays: 0, spanSeconds: 0, aboveSeconds: 0, previous: null });
  for (const g of state?.grhPrevious ?? []) {
    const p = people.get(g.contractId) ?? blank(g);
    if (!p.previous) p.previous = { concept: g.concept, percent: Number(g.percent), source: 'GRH', month: state.grhMonth ?? null };
    people.set(g.contractId, p);
  }
  const decisions = new Map();
  for (const f of state?.fixed ?? []) {
    if (!people.has(f.contractId)) people.set(f.contractId, blank(f));
    decisions.set(f.contractId, f.concept === '95' ? { kind: 'custom', fullTime: true, fixed: true } : { kind: 'custom', percent: Number(f.percent), fixed: true });
  }
  const list = [...people.values()].sort((a, b) => String(a.legajo).localeCompare(String(b.legajo), 'es', { numeric: true }));
  return { history: { ...history, people: list }, decisions };
}

/** Filas para guardar el envío (273): una por persona, con lo decidido y si queda fijo. */
export function dedicationDecisionRows(rows, decisions = new Map()) {
  return rows.map(r => ({ contractId: r.contractId, decision: r.decision, concept: r.final.concept, percent: r.final.concept ? Number(r.final.percent) : null,
    fixed: decisions.get(r.contractId)?.fixed === true && !!r.final.concept, note: null }));
}

/** Último envío del mes y qué puede hacer cada uno con él. */
export function currentBatch(state) {
  const live = (state?.batches ?? []).find(b => b.state === 'submitted' || b.state === 'taken');
  const last = (state?.batches ?? [])[0] ?? null;
  return { live: live ?? null, last, returned: last?.state === 'returned' ? last : null };
}

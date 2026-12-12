// Cálculo de un convenio completo en tandas.
// Cada corrida guarda su resultado íntegro (unos 0,21 MB por persona) y la plataforma admite hasta 32 MB por corrida:
// unas 150 personas. Un convenio más grande se calcula en varias corridas de contratos, todas del mismo mes.
export const BATCH_CALC_SIZE = 90;
export const BATCH_CALC_MAX_PEOPLE = 5000;
const LEGAJO = /^\d{1,9}$/;

// Tipos de liquidación que ofrece la tarjeta, con el nombre que usa la gente. «Segunda liquidación» es el tipo V de GRH
// (bono no remunerativo y premios); en MuniControl se registra con el código «vacation».
export const BATCH_CALC_TYPES = Object.freeze([
  { value: 'monthly', label: 'Mensual', reason: 'Liquidación mensual' },
  { value: 'vacation', label: 'Segunda liquidación: bono no remunerativo (tipo V de GRH)', reason: 'Bono no remunerativo' },
  { value: 'sac', label: 'Aguinaldo', reason: 'Aguinaldo' },
]);
export const batchCalcType = value => BATCH_CALC_TYPES.find(t => t.value === value) ?? BATCH_CALC_TYPES[0];

// Legajos escritos o pegados, separados por espacio, coma, punto y coma o renglón.
export function batchCalcLegajos(text) {
  const seen = new Set(), valid = [], invalid = [];
  for (const raw of String(text ?? '').split(/[\s,;]+/u)) {
    const item = raw.trim(); if (!item) continue;
    if (!LEGAJO.test(item)) { if (!invalid.includes(item)) invalid.push(item.slice(0, 20)); continue; }
    const legajo = String(Number(item)); if (!seen.has(legajo)) { seen.add(legajo); valid.push(legajo); }
  }
  return { valid, invalid };
}

const canon = value => { const text = String(value ?? '').trim(); return LEGAJO.test(text) ? String(Number(text)) : text; };
const lastDay = period => { const [y, m] = period.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
export const batchCalcPeriod = value => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
export const batchCalcLiquidationDate = period => (batchCalcPeriod(period) ? lastDay(period) : '');

// Convenios presentes en el padrón propio, con cuántos contratos activos tiene cada uno.
export function batchCalcAgreements(rows) {
  const counts = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.status !== 'active' || !row.contractId || typeof row.agreement !== 'string' || !row.agreement) continue;
    counts.set(row.agreement, (counts.get(row.agreement) ?? 0) + 1);
  }
  return [...counts].map(([agreement, people]) => ({ agreement, people })).sort((a, b) => a.agreement.localeCompare(b.agreement, 'es'));
}

// Arma las tandas: contratos activos del convenio que ya habían ingresado al cierre del mes, sin los legajos que este
// mes no se liquidan. Las tandas quedan parejas (292 personas → 4 de 73, no 3 de 90 y una de 22).
export function batchCalcPlan(rows, { agreement, period, excluded = [], only = [], liquidationType = 'monthly', size = BATCH_CALC_SIZE } = {}) {
  if (!BATCH_CALC_TYPES.some(t => t.value === liquidationType)) throw Error('Elegí el tipo de liquidación.');
  if (!batchCalcPeriod(period)) throw Error('Elegí el mes a calcular.');
  if (typeof agreement !== 'string' || !agreement) throw Error('Elegí el convenio.');
  if (!Number.isSafeInteger(size) || size < 1 || size > 150) throw Error('El tamaño de tanda no es válido.');
  const closing = lastDay(period), out = new Set(excluded.map(canon)), found = new Set(), people = [], notStarted = [];
  const just = new Set(only.map(canon)), justFound = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.agreement !== agreement || row.status !== 'active' || !row.contractId) continue;
    const legajo = canon(row.legajo);
    if (just.size) { if (!just.has(legajo)) continue; justFound.add(legajo); }
    if (out.has(legajo)) { found.add(legajo); continue; }
    if (typeof row.startDate === 'string' && row.startDate > closing) { notStarted.push(legajo); continue; }
    people.push({ contractId: row.contractId, legajo });
  }
  if (people.length > BATCH_CALC_MAX_PEOPLE) throw Error('El convenio supera la cantidad de personas admitida para un cálculo por tandas.');
  people.sort((a, b) => (Number(a.legajo) - Number(b.legajo)) || a.legajo.localeCompare(b.legajo) || a.contractId.localeCompare(b.contractId));
  const count = Math.ceil(people.length / size), batches = [];
  for (let i = 0; i < count; i += 1) {
    const part = people.slice(Math.round((i * people.length) / count), Math.round(((i + 1) * people.length) / count));
    batches.push({ index: i + 1, people: part.length, firstLegajo: part[0].legajo, lastLegajo: part.at(-1).legajo, contractIds: part.map(p => p.contractId).sort() });
  }
  return {
    agreement, period, liquidationType, liquidationDate: closing, people: people.length, batches,
    excluded: [...found].sort((a, b) => Number(a) - Number(b)),
    excludedNotFound: just.size ? [] : [...out].filter(l => !found.has(l)).sort((a, b) => Number(a) - Number(b)),
    only: [...justFound].sort((a, b) => Number(a) - Number(b)),
    onlyNotFound: [...just].filter(l => !justFound.has(l)).sort((a, b) => Number(a) - Number(b)),
    notStarted: notStarted.sort((a, b) => Number(a) - Number(b)),
  };
}

// Suma exacta en centavos de los totales por persona que devuelve cada corrida.
const cents = value => {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value ?? ''));
  if (!match) throw Error('La corrida devolvió un importe que no se pudo leer.');
  const amount = BigInt(match[2]) * 100n + BigInt((match[3] ?? '').padEnd(2, '0'));
  return match[1] ? -amount : amount;
};
const money = value => { const sign = value < 0n ? '-' : '', abs = value < 0n ? -value : value; return sign + (abs / 100n).toString() + '.' + (abs % 100n).toString().padStart(2, '0'); };
export function batchCalcTotals(employeeTotals) {
  let gross = 0n, deduction = 0n, net = 0n;
  for (const total of Array.isArray(employeeTotals) ? employeeTotals : []) { gross += cents(total.gross); deduction += cents(total.deduction); net += cents(total.net); }
  return { people: Array.isArray(employeeTotals) ? employeeTotals.length : 0, gross: money(gross), deduction: money(deduction), net: money(net) };
}
export function batchCalcSum(parts) {
  let people = 0, gross = 0n, deduction = 0n, net = 0n;
  for (const part of parts) { people += part.people; gross += cents(part.gross); deduction += cents(part.deduction); net += cents(part.net); }
  return { people, gross: money(gross), deduction: money(deduction), net: money(net) };
}
export const batchCalcMoney = value => { const [whole, decimals] = String(value).split('.'); return '$\u00a0' + whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + (decimals ?? '00'); };

// Deshacer lo calculado. Las corridas del mes se leen de la más nueva a la más vieja: la corrida más nueva que
// contiene a una persona es la que dice su estado vigente (para volver a calcularla hubo que anular la anterior).
export function batchCalcUndoRuns(runs, period, liquidationType = 'monthly') {
  return (Array.isArray(runs) ? runs : []).filter(r => r?.period === period && r.liquidationType === liquidationType && r.canConsult !== false)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || String(b.id).localeCompare(String(a.id)));
}
// De una corrida leída, qué personas buscadas aparecen por primera vez y qué admite cada una con la cuenta que
// consulta: «confirm» (calculada por otra persona), «cancel» (calculada por quien consulta), «annul» (confirmada).
// `seen` se actualiza.
export function batchCalcUndoScan(employees, wanted, seen) {
  const confirm = [], annul = [], cancel = [], blocked = []; let confirmed = 0, calculated = 0;
  for (const e of Array.isArray(employees) ? employees : []) {
    if (!e || !wanted.has(e.contractId) || seen.has(e.contractId)) continue;
    // Una corrida más nueva ya anulada o cancelada no tapa una confirmada anterior que sigue vigente (se puede anular),
    // pero sí deja sin efecto los cálculos anteriores sin confirmar.
    if (e.state !== 'calculated' && e.state !== 'confirmed') { (seen.dead ??= new Set()).add(e.contractId); continue; }
    if (e.state === 'calculated' && seen.dead?.has(e.contractId)) { seen.add(e.contractId); continue; }
    seen.add(e.contractId);
    const allowed = Array.isArray(e.allowedCommands) ? e.allowedCommands : [];
    if (e.state === 'confirmed') { confirmed += 1; (allowed.includes('annul') ? annul : blocked).push(e.contractId); continue; }
    calculated += 1;
    if (allowed.includes('confirm')) confirm.push(e.contractId);
    if (allowed.includes('cancel')) cancel.push(e.contractId);
    if (!allowed.includes('confirm') && !allowed.includes('cancel')) blocked.push(e.contractId);
  }
  return { confirm: confirm.sort(), annul: annul.sort(), cancel: cancel.sort(), blocked: blocked.sort(), confirmed, calculated };
}

// Personas activas de un convenio, para el buscador de legajos: legajo y nombre, ordenadas por legajo.
export function batchCalcPeople(rows, agreement) {
  const seen = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (row?.agreement !== agreement || row.status !== 'active' || !row.contractId) continue;
    const legajo = canon(row.legajo); if (!LEGAJO.test(legajo) || seen.has(legajo)) continue;
    seen.set(legajo, { legajo, name: typeof row.name === 'string' ? row.name.trim() : '' });
  }
  return [...seen.values()].sort((a, b) => Number(a.legajo) - Number(b.legajo));
}
// «No liquidar este mes» al cambiar de convenio o de mes: lo sugerido antes (los que no se liquidaron la última vez en el
// convenio anterior) se descarta y se recalcula para el convenio nuevo; de lo agregado a mano queda sólo lo que sigue
// activo en ese convenio. `people`: personas activas del convenio nuevo (null si el padrón no está leído: no se filtra).
// `saved`: lo recordado para el convenio nuevo ({legajos, period}) o null.
export function batchCalcExcludedSuggestion({ current = [], suggested = [], saved = null, people = null } = {}) {
  const active = Array.isArray(people) ? new Set(people.map(p => canon(p.legajo))) : null;
  const keep = l => LEGAJO.test(l) && (!active || active.has(l));
  const before = new Set(suggested.map(canon));
  const manual = [...new Set(current.map(canon))].filter(l => !before.has(l) && keep(l));
  const offer = saved && Array.isArray(saved.legajos) ? [...new Set(saved.legajos.map(canon))].filter(l => keep(l) && !manual.includes(l)) : [];
  return { legajos: [...manual, ...offer], suggested: offer, period: offer.length ? (saved.period ?? null) : null };
}
const fold = text => String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Busca por número de legajo (desde el comienzo) o por palabras del nombre, sin importar tildes ni mayúsculas.
export function batchCalcSearch(people, query, { limit = 8, skip = [] } = {}) {
  const q = fold(query).trim(), out = new Set(skip.map(canon)); if (!q) return [];
  const words = q.split(/\s+/u), digits = /^\d+$/.test(q);
  const hit = p => !out.has(p.legajo) && (digits ? p.legajo.startsWith(q.replace(/^0+/, '') || '0') : words.every(w => fold(p.name).split(/\s+/u).some(n => n.startsWith(w))));
  const found = []; for (const p of Array.isArray(people) ? people : []) { if (hit(p)) { found.push(p); if (found.length >= limit) break; } }
  return found;
}

// Anular, corrida por corrida. A diferencia de batchCalcUndoScan, la corrida más nueva no tapa a las anteriores: si
// una persona tiene una liquidación CONFIRMADA y después otra corrida más nueva sólo CALCULADA, aparecen las dos, cada
// una por separado. Un grupo nunca mezcla confirmadas con calculadas: «annul» (confirmadas que esta cuenta puede anular)
// o «cancel» (calculadas sin confirmar que esta cuenta puede descartar). `reads`: [{run, employees}] de la más nueva a
// la más vieja. `who`: 'vos' si todas las calculadas las calculó quien consulta, 'otra' si ninguna, 'varias' si hay de
// las dos, null en las confirmadas (la lectura no dice quién calculó).
export function batchCalcAnnulGroups(reads, wanted) {
  const groups = [], confirmedIn = new Map(), calculatedIn = new Map(); let blocked = 0;
  for (const read of Array.isArray(reads) ? reads : []) {
    const annul = [], cancel = []; let mine = 0, others = 0;
    for (const e of Array.isArray(read?.employees) ? read.employees : []) {
      if (!e || !wanted.has(e.contractId)) continue;
      const allowed = Array.isArray(e.allowedCommands) ? e.allowedCommands : [];
      if (e.state === 'confirmed') { if (allowed.includes('annul')) { annul.push(e.contractId); confirmedIn.set(e.contractId, read.run.id); } else blocked += 1; }
      else if (e.state === 'calculated') { if (allowed.includes('cancel')) { cancel.push(e.contractId); calculatedIn.set(e.contractId, read.run.id); if (allowed.includes('confirm')) others += 1; else mine += 1; } else blocked += 1; }
    }
    if (annul.length) groups.push({ run: read.run, command: 'annul', state: 'confirmed', contractIds: annul.sort(), who: null });
    if (cancel.length) groups.push({ run: read.run, command: 'cancel', state: 'calculated', contractIds: cancel.sort(), who: mine && others ? 'varias' : mine ? 'vos' : 'otra' });
  }
  // Personas con una confirmada y, además, una calculada en otra corrida: hay que elegir cuál anular.
  const both = [...confirmedIn.keys()].filter(id => calculatedIn.has(id) && calculatedIn.get(id) !== confirmedIn.get(id)).length;
  return { groups, blocked, both, confirmed: groups.filter(g => g.state === 'confirmed').reduce((n, g) => n + g.contractIds.length, 0), calculated: groups.filter(g => g.state === 'calculated').reduce((n, g) => n + g.contractIds.length, 0) };
}

// Convenio real del mes: si un contrato tiene una clasificación aprobada para el período (la que usa el cálculo), cuenta
// en ese convenio y no en el del padrón. `overrides`: [{contractId, agreement}] del período. Devuelve las filas con el
// convenio del mes y quiénes cambiaron ({legajo, from, to}). Sin nombre de convenio conocido, la fila queda como está.
export function batchCalcApplyPeriodAgreements(rows, overrides) {
  const list = Array.isArray(rows) ? rows : [], by = new Map();
  for (const o of Array.isArray(overrides) ? overrides : []) if (o && typeof o.contractId === 'string' && typeof o.agreement === 'string' && o.agreement) by.set(o.contractId.toLowerCase(), o.agreement);
  const moved = [];
  const out = list.map(row => {
    const to = row && typeof row.contractId === 'string' ? by.get(row.contractId.toLowerCase()) : undefined;
    if (!to || to === row.agreement) return row;
    if (row.status === 'active') moved.push({ legajo: canon(row.legajo), from: row.agreement, to });
    return { ...row, agreement: to, rosterAgreement: row.agreement };
  });
  return { rows: out, moved: moved.sort((a, b) => Number(a.legajo) - Number(b.legajo)) };
}

// Mes con el que abre la tarjeta: hasta el día 20 el mes anterior; pero si ya hay cálculos de un mes más nuevo (sin
// pasar del mes en curso), ése, porque es el que se está trabajando (p. ej. el bono de diciembre calculado el día 7).
export function batchCalcDefaultPeriod(now, runs = []) {
  const d = now instanceof Date ? now : new Date(now), y = d.getFullYear(), m = d.getMonth() + 1;
  const current = y + '-' + String(m).padStart(2, '0');
  const byDay = d.getDate() <= 20 ? (m > 1 ? y + '-' + String(m - 1).padStart(2, '0') : (y - 1) + '-12') : current;
  let latest = '';
  for (const r of Array.isArray(runs) ? runs : []) if (r && batchCalcPeriod(r.period) && r.period <= current && r.period > latest) latest = r.period;
  return latest > byDay ? latest : byDay;
}

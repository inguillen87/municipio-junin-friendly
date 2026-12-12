// Antigüedad del adicional 48: recálculo anual al 31 de diciembre.
// Patrón provincial: Ley 5465 (escalafón de Salud), art. 34 según Ley 5973: «2 % por cada año de servicio o fracción
// mayor de seis meses»; los años se computan al 31 de diciembre del año anterior y se pagan desde el 1 de enero.
// Práctica de GRH en Junín (respaldo del 29/11/2026): los años del 48 cambian sólo en enero; se cuentan desde el mes
// siguiente al de ingreso hasta el 31/12, más la antigüedad reconocida, y la fracción de 6 meses o más suma un año.
// La ley dice «mayor de seis»: la frontera exacta (6 meses justos) la decide Liquidación con `frontier`.
const need = (ok, message) => { if (!ok) throw Object.assign(new Error(message), {code: 'SENIORITY_YEAR_END_INVALID'}); };
const date = v => { need(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v), 'La fecha de ingreso no es válida.'); const [y, m, d] = v.slice(0, 10).split('-').map(Number); return {y, m, d}; };
const int = (v, name) => { need(v === null || v === undefined || /^\d+$/.test(String(v)), name + ' debe ser un entero.'); return v === null || v === undefined ? 0 : Number(v); };
export const SENIORITY_FRONTIERS = Object.freeze({ge: 'seis meses o más suma un año (práctica de GRH)', gt: 'más de seis meses suma un año (texto de la Ley 5465)'});

/** Meses de servicio al 31/12 de `year`, como GRH: desde el mes siguiente al de ingreso, más lo reconocido. */
export function seniorityMonthsAtYearEnd({startDate, year, recognizedYears = 0, recognizedMonths = 0}) {
  const s = date(startDate); need(Number.isInteger(year) && year >= 1900, 'El año de corte no es válido.');
  const own = s.y > year ? 0 : Math.max(0, (year - s.y) * 12 + (12 - s.m));
  return own + int(recognizedYears, 'Los años reconocidos') * 12 + int(recognizedMonths, 'Los meses reconocidos');
}
/** Años que se pagan desde enero de `year + 1`. */
export function seniorityYearsFromMonths(months, frontier = 'ge') {
  need(Number.isInteger(months) && months >= 0, 'Los meses no son válidos.'); need(Object.hasOwn(SENIORITY_FRONTIERS, frontier), 'Elegí la frontera de la fracción.');
  const rest = months % 12; return Math.floor(months / 12) + ((frontier === 'ge' ? rest >= 6 : rest > 6) ? 1 : 0);
}
export function seniorityYearsAtYearEnd(args, frontier = 'ge') { return seniorityYearsFromMonths(seniorityMonthsAtYearEnd(args), frontier); }

/** Propuesta de enero a partir de lo aprobado en diciembre.
 *  - Quien ingresó antes del año que cierra: un año más que lo aprobado (el año completo suma 12 meses: la fracción no cambia).
 *  - Quien ingresó durante el año: se cuenta desde el ingreso al 31/12 con la fracción (las altas del año siguen la regla).
 *  - Sin fecha de ingreso: no se propone (se informa para revisar a mano). */
export function januarySeniority({previous, startDate, year, frontier = 'ge'}) {
  need(Number.isInteger(year), 'El año de corte no es válido.');
  if (!startDate) return {ok: false, reason: 'sin fecha de ingreso'};
  const s = date(startDate);
  if (s.y > year) return {ok: false, reason: 'ingresó después del corte'};
  const asOfDate = year + '-12-31';
  if (s.y < year) {
    if (!previous || previous.years === undefined || previous.years === null) return {ok: false, reason: 'sin antigüedad aprobada en diciembre'};
    return {ok: true, definition: {years: String(int(previous.years, 'Los años') + 1), months: previous.months ?? null, asOfDate,
      documentReference: 'Enero ' + (year + 1) + ': años al 31/12/' + year + ' = aprobados en diciembre + 1 (recálculo anual, fracción ' + (frontier === 'ge' ? '≥' : '>') + ' 6 meses; Ley 5465 art. 34 como patrón; práctica GRH).'}};
  }
  const months = seniorityMonthsAtYearEnd({startDate, year});
  return {ok: true, definition: {years: String(seniorityYearsFromMonths(months, frontier)), months: String(months % 12), asOfDate,
    documentReference: 'Enero ' + (year + 1) + ': alta de ' + year + ', meses desde el ingreso al 31/12/' + year + ' con fracción ' + (frontier === 'ge' ? '≥' : '>') + ' 6 meses (Ley 5465 art. 34 como patrón; práctica GRH).'}};
}

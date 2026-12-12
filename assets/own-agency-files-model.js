// «Archivos para OSEP y Seguro Mutual» desde un mes cerrado en MuniControl (cierre propio), sin GRH.
//
// Arma, con el mismo diseño que la oficina manda hoy, estos archivos:
//   · OSEP 206 (uno por jurisdicción)                      → payroll-osep-206-generator.js
//   · Seguro Mutual 121 (uno por jurisdicción)             → payroll-seguro-mutual-121.js
//   · Legajo e importe 18: Arraigo (97) y Garantía (195)   → payroll-simple-fixed-files.js (constancia; ver OWN_AGENCY_LOAD_FILE_NOTE)
//   · Mayor dedicación (44) y Full Time (95), 13 posiciones → payroll-simple-fixed-files.js (constancia)
// MuniControl arma y descarga; NO presenta nada: el archivo lo manda la oficina, como hoy.
//
// De dónde sale cada dato:
//   · importes, legajo y repartición: de la foto de cierre (lo que quedó firme al cerrar el mes);
//   · jurisdicción: la que guardó el cierre; si ese cierre no la guardó, la del padrón actual, y se informa cuántas;
//   · documento, CUIL, nombre, nacimiento e ingreso: del padrón propio vigente, por contrato.
// Reglas (las mismas de «Archivos para entidades»): nada se redondea ni se inventa. Un importe que no entra en
// centavos exactos o en el ancho, o una persona a la que le falta un dato, van a la lista de revisión por legajo y el
// archivo no se genera. Un concepto que la persona no tiene liquidado vale cero (como en GRH); un dato que falta, no.
// Puro: sin pedidos de red ni DOM.
import { salaryExact } from './native-salary-catalog-model.js';
import { OWN_CLOSE_NOMINAL } from './own-payroll-close-model.js';
import { verifiedOwnReportBundle } from './own-payroll-report-model.js';
import { OWN_REPORT_CENSUS_VERSION } from './own-payroll-report-census-model.js';
import { ownClosedJurisdiction } from './own-payroll-jurisdiction-model.js';
import { ownClosedTotalCode } from './own-art-report-model.js';
import { requireNativeRoster } from './native-roster-model.js';
import { OWN_RUN_TYPES } from './own-payroll-run-workspace-model.js';
import { decimal, quantize } from './own-payroll-exact.js';
import { cp1252Text, fixedWidthLines } from './fixed-width-1252.js';
import { PAYROLL_OSEP_206_BASE_PROFILE, renderPayrollOsep206 } from './payroll-osep-206-generator.js';
import {
  SEGURO_MUTUAL_121_DEFAULTS, SEGURO_MUTUAL_121_MAX_CENTS, SEGURO_MUTUAL_DNI_CODE,
  renderSeguroMutual121, seguroMutual121FileName,
} from './payroll-seguro-mutual-121.js';
import {
  LEGAJO_IMPORTE_MAX_CENTS, DEDICATION_MAX_HUNDREDTHS, renderLegajoImporte18, renderDedication13,
  legajoImporte18FileName, dedication13FileName,
} from './payroll-simple-fixed-files.js';

export const OWN_AGENCY_SOURCE_VERSION = 'own-agency-source.v1';
export const OWN_AGENCY_SET_VERSION = 'own-agency-set.v1';
export const OWN_AGENCY_ORIGIN = 'MUNICONTROL';
// Los mismos permisos que piden los informes propios y «Archivos para entidades» para leer cierres con detalle por persona.
export const OWN_AGENCY_READ = OWN_CLOSE_NOMINAL;
// Qué es cada archivo en términos verdaderos (reemplaza el viejo rótulo «sólo preparación»).
export const OWN_AGENCY_STANCE = Object.freeze({
  activation: 'OFFICE_DOWNLOAD', sameLayoutAsOfficeFile: true, submittedBy: 'office', municontrolSubmits: false,
  text: 'El archivo tiene el mismo diseño que la oficina manda hoy con GRH. MuniControl lo arma y lo descarga; no lo presenta ante nadie: lo manda la oficina.',
});
export const OWN_AGENCY_JURISDICTIONS = Object.freeze({ '42': 'Agentes municipales (jurisdicción 42)', '55': 'Jardines maternales (jurisdicción 55)' });
const OSEP_FILE_LABEL = Object.freeze({ '42': 'AGENTES MUNICIPALES', '55': 'JARDINES MATERNALES' });
// En la muestra de agosto todos los renglones de OSEP llevan «3» (DNI en la tabla de OSEP).
export const OWN_AGENCY_OSEP_DNI_CODE = '3';

// Conceptos de cada columna de importes de OSEP 206 (los mismos de la consulta de GRH).
export const OWN_AGENCY_OSEP_COLUMNS = Object.freeze([
  ['employerContributionCents', 'Aporte patronal', ['701']],
  ['quotaCents', 'OSEP cuota', ['601']],
  ['voluntaryPureCents', 'OSEP voluntario puro', ['602', '608']],
  ['voluntaryStudentCents', 'OSEP voluntario estudiante', ['603']],
  ['catastrophicCents', 'OSEP catastrófico', ['604']],
  ['catastrophicIndirectCents', 'OSEP catastrófico indirectos', ['682']],
  ['catastrophicVoluntaryCents', 'OSEP catastrófico voluntarios', ['683']],
  ['catastrophicStudentCents', 'OSEP catastrófico voluntarios estudiantes', ['684']],
  ['currentAccountCents', 'OSEP cuenta corriente', ['605']],
  ['disabilityDirectCents', 'OSEP fondo discapacidad directo', ['685']],
].map(([field, label, codes]) => Object.freeze({ field, label, codes: Object.freeze(codes) })));
export const OWN_AGENCY_SEGURO_COLUMNS = Object.freeze([
  ['c606Cents', 'Seguro mutual (606)', '606'], ['c607Cents', 'Seguro mutual cónyuge (607)', '607'], ['c612Cents', 'Seguro mutual hijo (612)', '612'],
].map(([field, label, code]) => Object.freeze({ field, label, code })));
// Retroactivos de 606/607/612. El diseño de 121 no tiene columna para ellos: no viajan (igual que en GRH) y se muestran aparte.
export const OWN_AGENCY_SEGURO_RETROACTIVE = Object.freeze(['666', '667', '668']);
export const OWN_AGENCY_AMOUNT_FILES = Object.freeze({ '97': 'Incentivo arraigo (97)', '195': 'Garantía provincial (195)' });
export const OWN_AGENCY_DEDICATION_FILES = Object.freeze({ '44': 'Mayor dedicación (44)', '95': 'Full Time (95)' });
// Los archivos de 18 y de 13 posiciones no van a ningún organismo: son el diseño con que la oficina CARGABA la novedad en
// GRH (formatos de importación 9 y 4). En GRH el importe o el porcentaje vive en la novedad; la liquidación sólo lo copia.
// Por eso acá son una constancia de lo liquidado y no la fuente del dato.
export const OWN_AGENCY_LOAD_FILE_NOTE = 'Este archivo no se manda a ningún organismo. Tiene el diseño con que la oficina cargaba la novedad en GRH. En MuniControl el dato entra por Cargar novedades (97 y 195) o por Mayor dedicación y Full Time (44 y 95); este archivo es la constancia de lo que quedó liquidado y no reemplaza esa carga.';

const MONEY_CODES = new Set([...OWN_AGENCY_OSEP_COLUMNS.flatMap(c => c.codes), ...OWN_AGENCY_SEGURO_COLUMNS.map(c => c.code), ...OWN_AGENCY_SEGURO_RETROACTIVE,
  ...Object.keys(OWN_AGENCY_AMOUNT_FILES), ...Object.keys(OWN_AGENCY_DEDICATION_FILES)]);
const TOTAL_CODES = Object.freeze(['993', '994']);
const WHERE_PERSON = 'Cargalo en Personal → ficha de la persona y volvé a buscar los cierres.';
const WHERE_CLOSE = 'Revisá la liquidación de ese legajo (reabrir, corregir y volver a cerrar) y volvé a buscar los cierres.';
const trusted = new WeakSet(), detail = new WeakMap(), sets = new WeakMap(), single = new WeakMap();
const need = (ok, message) => { if (!ok) throw Object.assign(Error(message), { code: 'OWN_AGENCY_FILES_INVALID' }); };
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value) && !(value instanceof Uint8Array)) { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
// Centavos exactos o nada: nunca se redondea un importe del cierre.
function exactCents(amount) { try { return BigInt(quantize(decimal(amount), { precision: 2, mode: 'exact' }).amount.replace('.', '')); } catch { return null; } }
const byLegajo = (a, b) => { const x = BigInt(a.legajo), y = BigInt(b.legajo); return x < y ? -1 : x > y ? 1 : a.contractId < b.contractId ? -1 : a.contractId > b.contractId ? 1 : 0; };
const numericLegajo = value => typeof value === 'string' && /^\d{1,12}$/.test(value);
const closeVersion = census => JSON.stringify([census.version === OWN_REPORT_CENSUS_VERSION ? census.sourceVersion : census.stateVersion, census.groups.map(group => [group.id, group.state, group.snapshotSha256])]);
const isoCompact = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.replaceAll('-', '') : null;
export const ownAgencyCentsText = value => { const n = BigInt(value), abs = n < 0n ? -n : n; return (n < 0n ? '-' : '') + (abs / 100n).toString() + '.' + (abs % 100n).toString().padStart(2, '0'); };
/** Último día del mes `AAAA-MM` como `AAAA-MM-DD` (la fecha de liquidación que GRH usa en una mensual). */
export function ownAgencyMonthEnd(period) {
  need(typeof period === 'string' && /^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(period), 'Elegí el mes.');
  return period + '-' + String(new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(5)), 0)).getUTCDate()).padStart(2, '0');
}

export function ownAgencyParams(value) {
  need(salaryExact(value, ['period', 'type']) && typeof value.period === 'string' && /^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(value.period) && typeof value.type === 'string' && Object.hasOwn(OWN_RUN_TYPES, value.type), 'Elegí el mes y el tipo de liquidación.');
  return { period: value.period, type: value.type };
}

/** Porcentaje por 100 (2500 = 25,00 %) desde una cantidad del cierre (decimal o fracción exacta); null si no es exacto a dos decimales. */
export function ownAgencyPercentHundredths(value) {
  if (typeof value === 'string') return exactCents(value);
  if (value && typeof value.numerator === 'string' && typeof value.denominator === 'string' && /^-?\d+$/.test(value.numerator) && /^[1-9]\d*$/.test(value.denominator)) {
    const scaled = BigInt(value.numerator) * 100n, denominator = BigInt(value.denominator);
    return scaled % denominator === 0n ? scaled / denominator : null;
  }
  return null;
}

/**
 * Verifica los cierres del mes y tipo elegidos (censo o revisión de cierres + cada foto, con sus huellas) y el padrón
 * propio completo, y deja por legajo sólo lo que estos archivos necesitan. No conserva las fotos.
 */
export async function verifiedOwnAgencySource(value, details, receipts, roster) {
  const params = ownAgencyParams(value);
  need(Array.isArray(details) && details.length === 1 && Array.isArray(receipts), 'No se reunieron los cierres completos del mes. No se arma un archivo parcial.');
  const bundle = await verifiedOwnReportBundle({ from: params.period, to: params.period, types: [params.type] }, details, receipts);
  const people = requireNativeRoster(roster);
  need(people.filters.status === 'all' && ['search', 'jurisdiction', 'organization', 'sector', 'agreement'].every(key => people.filters[key] === ''), 'El padrón debe consultarse completo, sin filtros.');
  const identities = new Map(people.rows.map(row => [row.contractId.toLowerCase(), row]));
  const participants = new Map(); let participations = 0;
  for (const receipt of bundle.sources) {
    const snapshot = receipt.snapshot, rowsByContract = new Map();
    for (const row of snapshot.concepts) { const list = rowsByContract.get(row.contractId); if (list) list.push(row); else rowsByContract.set(row.contractId, [row]); }
    for (const employee of snapshot.employees) {
      participations += 1;
      const contractId = employee.contractId.toLowerCase(), rows = rowsByContract.get(employee.contractId) ?? [];
      let p = participants.get(contractId);
      if (!p) { p = { contractId, legajo: employee.employeeNumber, legajos: new Set(), closes: 0, jurisdictions: new Set(), netCents: 0n, netProblem: false, money: new Map(), problems: new Map(), totals: new Map(), totalProblems: new Map(), percent: new Map(), percentProblems: new Map() }; participants.set(contractId, p); }
      p.closes += 1; p.legajos.add(employee.employeeNumber);
      let jurisdiction = null; try { jurisdiction = ownClosedJurisdiction(employee, snapshot.version).code; } catch { jurisdiction = null; }
      if (jurisdiction !== null) p.jurisdictions.add(jurisdiction);
      const net = exactCents(employee.totals?.net);
      if (net === null || net < 0n) p.netProblem = true; else p.netCents += net;
      for (const row of rows) {
        if (row.nature === 'auxiliary' || !MONEY_CODES.has(row.conceptCode)) continue;
        const code = row.conceptCode;
        const cents = row.unit === 'money' ? exactCents(row.amount) : null;
        if (cents === null) p.problems.set(code, row.unit === 'money' ? 'importe con más de dos decimales (no se redondea)' : 'el cierre no guarda este concepto como importe en pesos');
        else if (cents < 0n) p.problems.set(code, 'importe negativo (el diseño no lo admite)');
        else p.money.set(code, (p.money.get(code) ?? 0n) + cents);
      }
      // Porcentaje de Mayor dedicación / Full Time: sólo existe si el cierre lo guardó como cantidad del legajo (cierres
      // con total oficial). Un cierre no puede tener dos renglones del mismo concepto, así que el porcentaje nunca
      // viene como renglón aparte: si no está entre las cantidades, el archivo de 13 posiciones no se puede armar.
      for (const quantity of Array.isArray(employee.quantities) ? employee.quantities : []) {
        if (!Object.hasOwn(OWN_AGENCY_DEDICATION_FILES, quantity?.conceptCode)) continue;
        const code = quantity.conceptCode;
        if (quantity.unit !== 'percent') { p.percentProblems.set(code, 'el cierre guarda la cantidad en «' + quantity.unit + '», no como porcentaje'); continue; }
        const value = ownAgencyPercentHundredths(quantity.decimalValue ?? quantity.value);
        if (value === null || value < 0n) p.percentProblems.set(code, 'el cierre guarda un porcentaje con más de dos decimales (no se redondea)');
        else if (p.percent.has(code) && p.percent.get(code) !== value) p.percentProblems.set(code, 'el cierre guarda dos porcentajes distintos');
        else p.percent.set(code, value);
      }
      // Totales 993 y 994 con el código que conservó el propio cierre (993 → 800000993 en un cierre con total oficial).
      for (const code of TOTAL_CODES) {
        const saved = ownClosedTotalCode(employee, code), found = rows.filter(row => row.conceptCode === saved);
        const declared = saved !== code || code === '993';
        if (found.length === 0 && !declared) continue; // 994 sin renglón: la persona no tiene haberes no sujetos (como en GRH)
        const cents = found.length === 1 && found[0].unit === 'money' ? exactCents(found[0].amount) : null;
        if (cents === null || cents < 0n) p.totalProblems.set(code, found.length === 0 ? 'el cierre no guarda el total ' + code : 'el total ' + code + ' del cierre está repetido, es negativo o no tiene centavos exactos');
        else p.totals.set(code, (p.totals.get(code) ?? 0n) + cents);
      }
    }
  }
  const list = [...participants.values()];
  for (const p of list) p.person = identities.get(p.contractId) ?? null;
  const census = details[0], historical = census.version === OWN_REPORT_CENSUS_VERSION;
  const source = freeze({
    version: OWN_AGENCY_SOURCE_VERSION, origin: OWN_AGENCY_ORIGIN, period: params.period, type: params.type,
    scopeVersion: census.scopeVersion, closeVersion: closeVersion(census), historical, proof: bundle.proof,
    rosterSnapshot: people.snapshot, rosterQueriedAt: people.queriedAt,
    groupCount: bundle.sources.length, reopenedCount: census.groups.filter(group => group.state === 'reopened').length,
    partialGroupCount: bundle.sources.filter(receipt => receipt.snapshot.populationComplete !== true).length,
    participationCount: participations, ...summary(list),
  });
  detail.set(source, list); trusted.add(source); return source;
}

// Ubica cada legajo en su jurisdicción y cuenta cuántos llevan cada archivo. Sólo cuando NINGÚN cierre del legajo
// guardó la jurisdicción se usa la del padrón actual, y se cuenta.
function summary(list) {
  let fromRoster = 0;
  for (const p of list) {
    p.jurisdiction = p.jurisdictions.size === 1 ? [...p.jurisdictions][0] : null; p.jurisdictionFromRoster = false;
    if (p.jurisdiction === null && p.jurisdictions.size === 0 && p.person?.jurisdictionCode) { p.jurisdiction = p.person.jurisdictionCode; p.jurisdictionFromRoster = true; fromRoster += 1; }
  }
  const count = code => list.filter(p => (p.money.get(code) ?? 0n) !== 0n || p.problems.has(code) || p.percent.has(code)).length;
  return { participantCount: list.length, jurisdictionFromRosterCount: fromRoster, withoutJurisdictionCount: list.filter(p => p.jurisdiction === null).length,
    byJurisdiction: Object.fromEntries(Object.keys(OWN_AGENCY_JURISDICTIONS).map(code => [code, list.filter(p => p.jurisdiction === code).length])),
    people: { osep: list.filter(p => OWN_AGENCY_OSEP_COLUMNS.some(c => c.codes.some(code => (p.money.get(code) ?? 0n) !== 0n || p.problems.has(code)))).length,
      seguro: list.filter(p => OWN_AGENCY_SEGURO_COLUMNS.some(c => (p.money.get(c.code) ?? 0n) !== 0n || p.problems.has(c.code))).length,
      ...Object.fromEntries([...Object.keys(OWN_AGENCY_AMOUNT_FILES), ...Object.keys(OWN_AGENCY_DEDICATION_FILES)].map(code => [code, count(code)])) } };
}

/**
 * Junta los cierres de varios tipos de liquidación del MISMO mes (por ejemplo la mensual y un bono) para armar un solo
 * archivo: por legajo se suman importes, totales y netos. Es lo que hace GRH con el archivo de OSEP, que suma todas las
 * liquidaciones de la misma fecha. Exige el mismo mes, el mismo padrón y tipos sin repetir.
 */
export function ownAgencySet(sources) {
  need(Array.isArray(sources) && sources.length >= 1 && sources.length <= Object.keys(OWN_RUN_TYPES).length && sources.every(source => trusted.has(source)), 'Volvé a buscar los cierres propios antes de generar el archivo.');
  const first = sources[0];
  need(sources.every(source => source.period === first.period && source.scopeVersion === first.scopeVersion) && new Set(sources.map(source => source.type)).size === sources.length, 'Los cierres leídos no son del mismo mes o repiten un tipo de liquidación. Buscá los cierres de nuevo.');
  need(sources.every(source => source.rosterSnapshot === first.rosterSnapshot), 'El padrón cambió mientras se leían los cierres. Buscá los cierres de nuevo.');
  const merged = new Map();
  for (const source of sources) for (const p of detail.get(source)) {
    let m = merged.get(p.contractId);
    if (!m) { m = { contractId: p.contractId, legajo: p.legajo, legajos: new Set(), closes: 0, jurisdictions: new Set(), netCents: 0n, netProblem: false, money: new Map(), problems: new Map(), totals: new Map(), totalProblems: new Map(), percent: new Map(), percentProblems: new Map(), person: p.person }; merged.set(p.contractId, m); }
    m.closes += p.closes; m.netCents += p.netCents; m.netProblem ||= p.netProblem;
    for (const value of p.legajos) m.legajos.add(value);
    for (const value of p.jurisdictions) m.jurisdictions.add(value);
    for (const [code, cents] of p.money) m.money.set(code, (m.money.get(code) ?? 0n) + cents);
    for (const [code, cents] of p.totals) m.totals.set(code, (m.totals.get(code) ?? 0n) + cents);
    for (const key of ['problems', 'totalProblems', 'percentProblems']) for (const [code, text] of p[key]) if (!m[key].has(code)) m[key].set(code, text);
    for (const [code, value] of p.percent) { if (m.percent.has(code) && m.percent.get(code) !== value) m.percentProblems.set(code, 'los cierres del mes guardan dos porcentajes distintos'); else m.percent.set(code, value); }
  }
  const list = [...merged.values()], total = key => sources.reduce((n, source) => n + source[key], 0);
  const set = freeze({ version: OWN_AGENCY_SET_VERSION, origin: OWN_AGENCY_ORIGIN, period: first.period, types: sources.map(source => source.type), sources: [...sources],
    groupCount: total('groupCount'), reopenedCount: total('reopenedCount'), partialGroupCount: total('partialGroupCount'), participationCount: total('participationCount'), ...summary(list) });
  sets.set(set, list); return set;
}
// Los armadores aceptan una fuente (un tipo) o un conjunto (varios tipos del mes).
function viewOf(value) {
  if (trusted.has(value)) { let set = single.get(value); if (!set) { set = ownAgencySet([value]); single.set(value, set); } value = set; }
  need(sets.has(value), 'Volvé a buscar los cierres propios antes de generar el archivo.');
  return { ...value, list: sets.get(value) };
}

export function trustedOwnAgencySource(source) { need(trusted.has(source), 'Volvé a buscar los cierres propios antes de generar el archivo.'); return source; }

// Control liviano antes de cada archivo: la fuente sigue siendo la misma (mismo censo de cierres y mismo padrón).
export function ownAgencySourceUnchanged(source, census, roster) {
  trustedOwnAgencySource(source); requireNativeRoster(roster);
  return census?.period === source.period && census.liquidationType === source.type && census.scopeVersion === source.scopeVersion
    && (census.version === OWN_REPORT_CENSUS_VERSION) === source.historical && closeVersion(census) === source.closeVersion && roster.snapshot === source.rosterSnapshot;
}

const jurisdictionOf = value => { need(Object.hasOwn(OWN_AGENCY_JURISDICTIONS, value), 'Elegí la jurisdicción del archivo.'); return value; };
const legajoList = value => {
  need(Array.isArray(value) && value.length <= 5000 && value.every(item => typeof item === 'string' && /^[1-9]\d{0,11}$/.test(item)) && new Set(value).size === value.length, 'La lista de legajos debe tener números de legajo sin repetir.');
  return new Set(value);
};
const sum = (p, codes) => codes.reduce((total, code) => total + (p.money.get(code) ?? 0n), 0n);
const touched = (p, codes) => codes.some(code => (p.money.get(code) ?? 0n) !== 0n || p.problems.has(code));
// Nombre en el ancho del campo: se corta a 40 posiciones como hace GRH (RPAD) y se cuenta; un carácter fuera de Windows-1252 bloquea.
function nameFor(person, reasons, cut) {
  const name = typeof person?.name === 'string' ? person.name.trim() : '';
  if (!name) { reasons.push('falta el apellido y nombre en el padrón. ' + WHERE_PERSON); return null; }
  if (!cp1252Text(name)) { reasons.push('el nombre tiene un carácter que no existe en Windows-1252 (el archivo no lo puede escribir). Corregilo en Personal → ficha de la persona.'); return null; }
  const chars = [...name];
  if (chars.length > 40) { cut.count += 1; return chars.slice(0, 40).join('').replace(/ +$/, ''); }
  return name;
}
// Problemas comunes de identidad y pertenencia de un legajo. Devuelve los motivos (vacío = sin problemas).
function baseReasons(p) {
  const reasons = [];
  if (!numericLegajo(p.legajo) || p.legajos.size !== 1) reasons.push('el legajo del cierre no es un número único. ' + WHERE_CLOSE);
  if (!p.person) reasons.push('el contrato no está en el padrón propio. Revisalo en Personal y volvé a buscar los cierres.');
  else if (p.person.legajo !== p.legajo) reasons.push('el legajo del padrón actual (' + p.person.legajo + ') no coincide con el del cierre. Revisalo en Personal → ficha de la persona.');
  return reasons;
}
const moneyReasons = (p, codes) => codes.filter(code => p.problems.has(code)).map(code => 'concepto ' + code + ': ' + p.problems.get(code) + '. ' + WHERE_CLOSE);
const reviewRow = (p, reasons) => ({ legajo: p.legajo, name: typeof p.person?.name === 'string' ? p.person.name : null, reasons });
// Legajos que no se pueden ubicar en una jurisdicción: bloquean cualquier archivo por jurisdicción si tienen los conceptos.
function unplaced(list, relevant) {
  return list.filter(p => p.jurisdiction === null && relevant(p)).map(p => reviewRow(p, [p.jurisdictions.size > 1 ? 'los cierres del mes lo registran en dos jurisdicciones distintas. ' + WHERE_CLOSE : 'no tiene jurisdicción (42 o 55) en el cierre ni en el padrón. Cargala en Personal → ficha de la persona y volvé a buscar los cierres.']));
}
const sourceNotes = (source, extra = []) => [
  ['Origen', 'Cierre propio de MuniControl (sin GRH)'], ['Mes', source.period], ['Liquidaciones del mes incluidas (se suman por legajo)', source.types.map(type => OWN_RUN_TYPES[type]).join(' + ')],
  ['Cierres vigentes leídos', String(source.groupCount)], ['Legajos cerrados', String(source.participantCount)], ...extra,
  ['Quién lo presenta', OWN_AGENCY_STANCE.text],
];
function result(source, file, extra) {
  return freeze({ origin: OWN_AGENCY_ORIGIN, stance: OWN_AGENCY_STANCE, period: source.period, types: source.types, ...extra, ...file,
    canExport: extra.review.length === 0 && file.lines.length > 0 });
}
const emptyFile = { name: null, lines: [], bytes: null, recordCount: 0 };

/**
 * OSEP 206 de una jurisdicción. `bankruptLegajos`: legajos concursados (van con «SI»; MuniControl no guarda ese dato).
 * Entra todo legajo de la jurisdicción con algún concepto de OSEP liquidado; un renglón por legajo, ordenado por legajo.
 */
export function ownOsepFile(source, options) {
  source = viewOf(source);
  need(salaryExact(options, ['jurisdiction', 'bankruptLegajos', 'documentTypeCode']), 'Opciones del archivo de OSEP inválidas.');
  const jurisdiction = jurisdictionOf(options.jurisdiction), bankrupt = legajoList(options.bankruptLegajos);
  need(typeof options.documentTypeCode === 'string' && /^[1-6]$/.test(options.documentTypeCode), 'El tipo de documento de OSEP es un código de 1 a 6.');
  const all = source.list, codes = OWN_AGENCY_OSEP_COLUMNS.flatMap(c => c.codes), relevant = p => touched(p, codes);
  const review = unplaced(all, relevant), rows = [], cut = { count: 0 }, usedBankrupt = new Set();
  const inJurisdiction = all.filter(p => p.jurisdiction === jurisdiction), members = inJurisdiction.filter(relevant).sort((a, b) => numericLegajo(a.legajo) && numericLegajo(b.legajo) ? byLegajo(a, b) : 0);
  for (const p of members) {
    const reasons = [...baseReasons(p), ...moneyReasons(p, codes)];
    const dni = typeof p.person?.dni === 'string' && /^\d{5,8}$/.test(p.person.dni) ? p.person.dni : null;
    if (p.person && !dni) reasons.push('falta el DNI en el padrón. ' + WHERE_PERSON);
    const name = p.person ? nameFor(p.person, reasons, cut) : null;
    for (const code of TOTAL_CODES) if (p.totalProblems.has(code)) reasons.push(p.totalProblems.get(code) + ' (haberes sujetos a descuento). ' + WHERE_CLOSE);
    if (p.netProblem) reasons.push('el neto del cierre es negativo o no tiene centavos exactos. ' + WHERE_CLOSE);
    const values = { period: source.period.replace('-', ''), documentTypeCode: options.documentTypeCode, dni, legajo: p.legajo, fullName: name,
      subjectSalaryCents: ((p.totals.get('993') ?? 0n) + (p.totals.get('994') ?? 0n)).toString(), netPayCents: p.netCents.toString(), bankrupt: bankrupt.has(p.legajo) };
    for (const column of OWN_AGENCY_OSEP_COLUMNS) values[column.field] = sum(p, column.codes).toString();
    if (bankrupt.has(p.legajo)) usedBankrupt.add(p.legajo);
    if (!reasons.length) for (const key of Object.keys(values)) if (/Cents$/.test(key) && BigInt(values[key]) > 9999999999n) reasons.push('un importe supera los 10 dígitos del campo (no se trunca). ' + WHERE_CLOSE);
    if (reasons.length) review.push(reviewRow(p, reasons)); else rows.push({ p, values });
  }
  const unknownBankrupt = [...bankrupt].filter(legajo => !usedBankrupt.has(legajo));
  if (unknownBankrupt.length) review.push({ legajo: unknownBankrupt.join(', '), name: null, reasons: ['figura en la lista de concursados pero no está en el archivo de esta jurisdicción. Corregí la lista de legajos concursados.'] });
  let file = emptyFile, totalsCents = null;
  if (!review.length && rows.length) {
    const rendered = renderPayrollOsep206(rows.map(row => row.values), { profileId: PAYROLL_OSEP_206_BASE_PROFILE });
    const { lines } = fixedWidthLines(rendered.bytes);
    totalsCents = rendered.totalsCents;
    // Control cruzado: los totales del archivo escrito tienen que ser los que se suman acá desde los cierres.
    for (const column of [...OWN_AGENCY_OSEP_COLUMNS.map(c => c.field), 'subjectSalaryCents', 'netPayCents']) need(rows.reduce((total, row) => total + BigInt(row.values[column]), 0n).toString() === totalsCents[column], 'El archivo no coincide con los totales de los cierres. Buscá los cierres de nuevo; no se generó nada.');
    file = { name: 'osep ' + source.period.slice(5) + source.period.slice(0, 4) + ' - ' + OSEP_FILE_LABEL[jurisdiction] + '.txt', lines, bytes: rendered.bytes, recordCount: rendered.recordCount };
  }
  const withoutOsep = inJurisdiction.length - members.length, period = source.period.replace('-', '');
  const header = ['PERIODO', 'LEGAJO', 'DOCUMENTO', 'APELLIDO Y NOMBRE', 'AP. PATRONAL', 'HABERES SUJETOS A DESC.', 'NETOS A PAGAR', 'OSEP CUOTA', 'OSEP VOL PURO', 'OSEP VOL. EST.', 'OSEP. CAT', 'OSEP CAT IND', 'OSEP CAT VOL', 'OSEP CAT VOL EST', 'OSEP CTA CTE', 'CONCURSADOS', 'OSEP FONDO DISC. DIRECTO'];
  const order = ['employerContributionCents', 'subjectSalaryCents', 'netPayCents', 'quotaCents', 'voluntaryPureCents', 'voluntaryStudentCents', 'catastrophicCents', 'catastrophicIndirectCents', 'catastrophicVoluntaryCents', 'catastrophicStudentCents', 'currentAccountCents'];
  const money = cents => ({ cents });
  const control = { title: 'Control OSEP ' + source.period + ' · ' + OWN_AGENCY_JURISDICTIONS[jurisdiction], sheet: OSEP_FILE_LABEL[jurisdiction] + ' ' + source.period.slice(5) + '.' + source.period.slice(0, 4), header,
    rows: rows.map(({ values: v }) => [period, v.legajo, v.dni, v.fullName, ...order.map(key => money(v[key])), v.bankrupt ? 'SI' : 'NO', money(v.disabilityDirectCents)]),
    totals: totalsCents ? ['TOTAL', '', '', String(rows.length) + ' legajos', ...order.map(key => money(totalsCents[key])), '', money(totalsCents.disabilityDirectCents)] : null,
    notes: sourceNotes(source, [['Archivo', file.name ?? 'no generado'], ['Jurisdicción', OWN_AGENCY_JURISDICTIONS[jurisdiction]],
      ['Tipo de documento escrito en todos los renglones', options.documentTypeCode + (options.documentTypeCode === OWN_AGENCY_OSEP_DNI_CODE ? ' (DNI, como en la muestra de agosto de 2026)' : ' (distinto del observado en la muestra: 3)')],
      ['Legajos concursados (SI)', usedBankrupt.size ? [...usedBankrupt].join(', ') : 'ninguno informado'],
      ['Legajos de la jurisdicción sin conceptos de OSEP (no van al archivo)', String(withoutOsep)],
      ['Nombres cortados a 40 posiciones', String(cut.count)],
      ['Haberes sujetos a descuento', 'Totales 993 + 994 del cierre'], ['Neto a pagar', 'Neto del cierre'],
      ['Registro final de 25 bytes (tabuladores)', 'No se escribe: no sale de la definición de GRH (estaba en la muestra de agentes municipales de agosto de 2026)']]) };
  return result(source, file, { kind: 'osep', jurisdiction, review, totalsCents, people: rows.length, excludedCount: withoutOsep, nameCutCount: cut.count, bankruptCount: usedBankrupt.size, control });
}

/**
 * Seguro Mutual 121 de una jurisdicción: un renglón por CUIL con 606, 607 y 612, ordenado por CUIL.
 * `date` es la fecha de la liquidación (AAAA-MM-DD). `allowBlankBirthDate` permite, a pedido expreso, mandar en
 * blanco la fecha de nacimiento que falte (así salía de GRH); sin eso, la falta bloquea el archivo.
 */
export function ownSeguroMutualFile(source, options) {
  source = viewOf(source);
  need(salaryExact(options, ['jurisdiction', 'date', 'policyCode', 'fileCode', 'documentTypeCode', 'cahi', 'sede', 'c600', 'pie', 'allowBlankBirthDate']) && typeof options.allowBlankBirthDate === 'boolean', 'Opciones del archivo de Seguro Mutual inválidas.');
  const jurisdiction = jurisdictionOf(options.jurisdiction), date = isoCompact(options.date);
  need(date !== null && options.date.slice(0, 7) === source.period, 'La fecha de la liquidación debe ser un día del mes elegido.');
  need(typeof options.policyCode === 'string' && /^\d{8}$/.test(options.policyCode), 'El código de la jurisdicción (posiciones 1 a 8) tiene 8 dígitos.');
  need(typeof options.fileCode === 'string' && /^\d{5}$/.test(options.fileCode), 'El nombre del archivo empieza con 5 dígitos.');
  need(typeof options.documentTypeCode === 'string' && /^[1-6]$/.test(options.documentTypeCode), 'El tipo de documento es un código de 1 a 6.');
  const all = source.list, codes = OWN_AGENCY_SEGURO_COLUMNS.map(c => c.code), relevant = p => touched(p, codes);
  const review = unplaced(all, p => relevant(p) || touched(p, OWN_AGENCY_SEGURO_RETROACTIVE)), cut = { count: 0 }, byCuil = new Map();
  const inJurisdiction = all.filter(p => p.jurisdiction === jurisdiction), members = inJurisdiction.filter(relevant);
  let blankBirth = 0;
  for (const p of members) {
    const reasons = [...baseReasons(p), ...moneyReasons(p, codes)], person = p.person;
    const cuil = typeof person?.cuil === 'string' && /^\d{11}$/.test(person.cuil) ? person.cuil : null;
    if (person && !cuil) reasons.push('falta el CUIL en el padrón. ' + WHERE_PERSON);
    const name = person ? nameFor(person, reasons, cut) : null;
    const birth = isoCompact(person?.birthDate), entry = isoCompact(person?.startDate);
    if (person && birth === null && !options.allowBlankBirthDate) reasons.push('falta la fecha de nacimiento en el padrón. ' + WHERE_PERSON + ' Si preferís mandarla en blanco, como salía de GRH, marcá «mandarla en blanco» y volvé a armar el archivo.');
    if (person && entry === null) reasons.push('falta la fecha de ingreso en el padrón. ' + WHERE_PERSON);
    if (reasons.length) { review.push(reviewRow(p, reasons)); continue; }
    let row = byCuil.get(cuil);
    if (!row) { row = { cuil, name, birth, entry, legajos: [], c606Cents: 0n, c607Cents: 0n, c612Cents: 0n, first: p }; byCuil.set(cuil, row); }
    row.legajos.push(p.legajo);
    for (const column of OWN_AGENCY_SEGURO_COLUMNS) row[column.field] += p.money.get(column.code) ?? 0n;
  }
  const rows = [...byCuil.values()].sort((a, b) => a.cuil < b.cuil ? -1 : a.cuil > b.cuil ? 1 : 0);
  for (const row of rows) {
    if (row.birth === null) blankBirth += 1;
    if (OWN_AGENCY_SEGURO_COLUMNS.some(column => row[column.field] > SEGURO_MUTUAL_121_MAX_CENTS)) review.push({ legajo: row.legajos.join(' y '), name: row.name, reasons: ['un importe de seguro supera 99.999,99 (7 posiciones del diseño; no se trunca). ' + WHERE_CLOSE] });
  }
  const merged = rows.filter(row => row.legajos.length > 1);
  let file = emptyFile, totalsCents = null;
  if (!review.length && rows.length) {
    const rendered = renderSeguroMutual121(rows.map(row => ({ policyCode: options.policyCode, date, documentTypeCode: options.documentTypeCode, cuil: row.cuil, name: row.name,
      c606Cents: row.c606Cents.toString(), c607Cents: row.c607Cents.toString(), c612Cents: row.c612Cents.toString(), birthDate: row.birth, entryDate: row.entry,
      cahi: options.cahi, sede: options.sede, c600: options.c600, pie: options.pie })));
    totalsCents = rendered.totalsCents;
    for (const column of OWN_AGENCY_SEGURO_COLUMNS) need(rows.reduce((total, row) => total + row[column.field], 0n).toString() === totalsCents[column.field], 'El archivo no coincide con los totales de los cierres. Buscá los cierres de nuevo; no se generó nada.');
    file = { name: seguroMutual121FileName(options.fileCode, date), lines: [...rendered.lines], bytes: rendered.bytes, recordCount: rendered.recordCount };
  }
  // Retroactivos: no tienen columna en el diseño. Se informan para que la oficina decida cómo avisarle a la Caja.
  const retroactive = OWN_AGENCY_SEGURO_RETROACTIVE.map(code => ({ code, people: inJurisdiction.filter(p => (p.money.get(code) ?? 0n) !== 0n || p.problems.has(code)).length,
    totalCents: inJurisdiction.reduce((total, p) => total + (p.money.get(code) ?? 0n), 0n).toString() }));
  const money = cents => ({ cents: cents.toString() }), defaults = SEGURO_MUTUAL_121_DEFAULTS;
  const observed = (value, expected) => value === expected ? ' (valor observado en agosto de 2026)' : ' (distinto del observado: ' + expected + ')';
  const control = { title: 'Control Seguro Mutual ' + source.period + ' · ' + OWN_AGENCY_JURISDICTIONS[jurisdiction], sheet: options.fileCode + date,
    header: ['ORDEN', 'CUIL', 'JURISDICCION ' + jurisdiction + ' · LEGAJO', 'APELLIDO Y NOMBRE', 'SEG MUTUAL (606)', 'SEG MUTUAL CONY (607)', 'SEG MUTUAL HIJO (612)'],
    rows: rows.map((row, index) => [String(index + 1), row.cuil, row.legajos.join(' y '), row.name, money(row.c606Cents), money(row.c607Cents), money(row.c612Cents)]),
    totals: totalsCents ? ['TOTAL', '', '', String(rows.length) + ' personas', money(totalsCents.c606Cents), money(totalsCents.c607Cents), money(totalsCents.c612Cents)] : null,
    notes: sourceNotes(source, [['Archivo', file.name ?? 'no generado'], ['Jurisdicción', OWN_AGENCY_JURISDICTIONS[jurisdiction]],
      ['Fecha de la liquidación (posiciones 9 a 16)', options.date],
      ['Código de la jurisdicción (posiciones 1 a 8, columna «C3» de GRH; significado sin confirmar)', options.policyCode + observed(options.policyCode, defaults.policyCodes[jurisdiction])],
      ['Cinco dígitos del nombre del archivo (significado sin confirmar)', options.fileCode + observed(options.fileCode, defaults.fileCodes[jurisdiction])],
      ['Tipo de documento escrito en todos los renglones', options.documentTypeCode + observed(options.documentTypeCode, SEGURO_MUTUAL_DNI_CODE)],
      ['Constante «Cahi» (posiciones 106 y 107)', options.cahi + observed(options.cahi, defaults.cahi)], ['Constante «Sede» (posición 108)', options.sede + observed(options.sede, defaults.sede)],
      ['Constante «c600» (posiciones 109 a 117)', options.c600 + observed(options.c600, defaults.c600)], ['Constante «Pie» (posiciones 118 a 121)', options.pie + observed(options.pie, defaults.pie)],
      ['Personas con más de un legajo en la jurisdicción (se sumaron en un solo renglón)', String(merged.length)],
      ['Fechas de nacimiento en blanco (permitido a pedido)', String(blankBirth)], ['Nombres cortados a 40 posiciones', String(cut.count)],
      ...retroactive.map(r => ['Retroactivo ' + r.code + ' liquidado que NO viaja en el archivo (el diseño no tiene columna)', r.people + ' personas · $ ' + ownAgencyCentsText(r.totalCents)])]) };
  return result(source, file, { kind: 'seguro', jurisdiction, review, totalsCents, people: rows.length, mergedCount: merged.length, blankBirthDateCount: blankBirth, nameCutCount: cut.count, retroactive, control });
}

const scopeOf = value => { need(value === 'all' || Object.hasOwn(OWN_AGENCY_JURISDICTIONS, value), 'Elegí qué jurisdicción incluir.'); return value; };
const scopeLabel = value => value === 'all' ? 'Las dos jurisdicciones' : OWN_AGENCY_JURISDICTIONS[value];
const scoped = (list, scope, relevant) => ({ review: scope === 'all' ? [] : unplaced(list, relevant), members: list.filter(p => (scope === 'all' || p.jurisdiction === scope) && relevant(p)) });

/** Legajo e importe (18 posiciones) de un concepto: lo que quedó liquidado en el cierre, ordenado por legajo. */
export function ownLegajoImporteFile(source, options) {
  source = viewOf(source);
  need(salaryExact(options, ['concept', 'jurisdiction']) && Object.hasOwn(OWN_AGENCY_AMOUNT_FILES, options.concept), 'Elegí el concepto del archivo (97 o 195).');
  const concept = options.concept, scope = scopeOf(options.jurisdiction), { review, members } = scoped(source.list, scope, p => touched(p, [concept])), rows = [];
  for (const p of members.sort((a, b) => numericLegajo(a.legajo) && numericLegajo(b.legajo) ? byLegajo(a, b) : 0)) {
    const reasons = [...baseReasons(p), ...moneyReasons(p, [concept])], cents = p.money.get(concept) ?? 0n;
    if (numericLegajo(p.legajo) && p.legajo.length > 8) reasons.push('el legajo no entra en las 8 posiciones del diseño.');
    if (cents > LEGAJO_IMPORTE_MAX_CENTS) reasons.push('el importe supera 9.999.999,99 (no se trunca). ' + WHERE_CLOSE);
    if (reasons.length) review.push(reviewRow(p, reasons)); else rows.push({ p, legajo: p.legajo, cents: cents.toString() });
  }
  let file = emptyFile, totalCents = null;
  if (!review.length && rows.length) {
    const rendered = renderLegajoImporte18(rows.map(({ legajo, cents }) => ({ legajo, cents })));
    totalCents = rendered.total;
    file = { name: legajoImporte18FileName(concept, source.period), lines: [...rendered.lines], bytes: rendered.bytes, recordCount: rendered.recordCount };
  }
  const control = { title: 'Control ' + OWN_AGENCY_AMOUNT_FILES[concept] + ' ' + source.period, sheet: concept + ' ' + source.period.slice(5) + '.' + source.period.slice(0, 4),
    header: ['LEGAJO', 'APELLIDO Y NOMBRE', 'IMPORTE ' + concept], rows: rows.map(row => [row.legajo, row.p.person.name ?? '', { cents: row.cents }]),
    totals: totalCents ? ['TOTAL', String(rows.length) + ' legajos', { cents: totalCents }] : null,
    notes: sourceNotes(source, [['Archivo', file.name ?? 'no generado'], ['Jurisdicción', scopeLabel(scope)],
      ['Qué contiene', 'El importe del concepto ' + concept + ' que quedó liquidado en el cierre, por legajo. No es la planilla de cálculo: el cálculo de ' + OWN_AGENCY_AMOUNT_FILES[concept].toLowerCase() + ' se sigue haciendo fuera de este archivo.'],
      ['Para qué sirve', OWN_AGENCY_LOAD_FILE_NOTE]]) };
  return result(source, file, { kind: 'legajo-importe', concept, jurisdiction: scope, review, totalCents, people: rows.length, control });
}

/** Mayor dedicación (44) o Full Time (95), 13 posiciones: DNI + porcentaje que quedó guardado en el cierre. */
export function ownDedicationFile(source, options) {
  source = viewOf(source);
  need(salaryExact(options, ['concept', 'jurisdiction']) && Object.hasOwn(OWN_AGENCY_DEDICATION_FILES, options.concept), 'Elegí Mayor dedicación (44) o Full Time (95).');
  const concept = options.concept, scope = scopeOf(options.jurisdiction);
  const { review, members } = scoped(source.list, scope, p => touched(p, [concept]) || p.percent.has(concept) || p.percentProblems.has(concept)), rows = [], seen = new Map();
  for (const p of members.sort((a, b) => numericLegajo(a.legajo) && numericLegajo(b.legajo) ? byLegajo(a, b) : 0)) {
    const reasons = [...baseReasons(p), ...moneyReasons(p, [concept])];
    const dni = typeof p.person?.dni === 'string' && /^\d{5,8}$/.test(p.person.dni) ? p.person.dni : null;
    if (p.person && !dni) reasons.push('falta el DNI en el padrón. ' + WHERE_PERSON);
    const percent = p.percent.get(concept);
    if (p.percentProblems.has(concept)) reasons.push(p.percentProblems.get(concept) + '. ' + WHERE_CLOSE);
    else if (percent === undefined) reasons.push('el cierre guarda el importe del concepto ' + concept + ' pero no el porcentaje. Tomalo de Relojes → Mayor dedicación y Full Time; este archivo no se puede armar para ese legajo.');
    else if (percent > DEDICATION_MAX_HUNDREDTHS) reasons.push('el porcentaje supera 999,99 (no se trunca).');
    if (dni && seen.has(dni)) reasons.push('el mismo DNI ya figura con el legajo ' + seen.get(dni) + ' (el archivo lleva un renglón por DNI).');
    if (reasons.length) { review.push(reviewRow(p, reasons)); continue; }
    seen.set(dni, p.legajo); rows.push({ p, dni, hundredths: percent.toString() });
  }
  let file = emptyFile;
  if (!review.length && rows.length) {
    const rendered = renderDedication13(rows.map(({ dni, hundredths }) => ({ dni, hundredths })));
    file = { name: dedication13FileName(concept, source.period), lines: [...rendered.lines], bytes: rendered.bytes, recordCount: rendered.recordCount };
  }
  const control = { title: 'Control ' + OWN_AGENCY_DEDICATION_FILES[concept] + ' ' + source.period, sheet: concept + ' ' + source.period.slice(5) + '.' + source.period.slice(0, 4),
    header: ['LEGAJO', 'DNI', 'APELLIDO Y NOMBRE', 'PORCENTAJE'], rows: rows.map(row => [row.p.legajo, row.dni, row.p.person.name ?? '', { cents: row.hundredths }]),
    totals: rows.length ? ['TOTAL', '', String(rows.length) + ' personas', ''] : null,
    notes: sourceNotes(source, [['Archivo', file.name ?? 'no generado'], ['Jurisdicción', scopeLabel(scope)],
      ['Qué contiene', 'El porcentaje del concepto ' + concept + ' que quedó guardado en el cierre, por DNI. Un solo archivo para todas las secretarías (hoy la oficina arma uno por secretaría).'],
      ['Para qué sirve', OWN_AGENCY_LOAD_FILE_NOTE]]) };
  return result(source, file, { kind: 'dedication', concept, jurisdiction: scope, review, totalCents: null, people: rows.length, control });
}

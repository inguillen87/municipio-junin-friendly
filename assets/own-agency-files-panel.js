// Liquidaciones → «OSEP y Seguro Mutual»: desde un mes cerrado en MuniControl, arma y descarga los archivos que la
// oficina manda todos los meses a OSEP y a la Caja de Seguro Mutual (y los archivos chicos de arraigo, garantía, mayor
// dedicación y full time), con su planilla de control. MuniControl no presenta nada: el archivo lo manda la oficina.
// Lee igual que «Archivos para entidades»: censo de cierres, cada cierre DE A UNO y el padrón propio (sólo GET).
import { loadOwnEntitySource, ownEntitySourceIsCurrent } from './own-entity-export-client.js';
import { fetchOwnClose } from './own-payroll-close-read.js';
import { ownRunWorkspaceAccess, hasOwnRunAccess, OWN_RUN_TYPES } from './own-payroll-run-workspace-model.js';
import { ownWaitText } from './own-payroll-read-pool.js';
import { SEGURO_MUTUAL_121_DEFAULTS, SEGURO_MUTUAL_DNI_CODE } from './payroll-seguro-mutual-121.js';
import {
  OWN_AGENCY_READ, OWN_AGENCY_STANCE, OWN_AGENCY_JURISDICTIONS, OWN_AGENCY_OSEP_COLUMNS, OWN_AGENCY_SEGURO_COLUMNS, OWN_AGENCY_OSEP_DNI_CODE,
  OWN_AGENCY_AMOUNT_FILES, OWN_AGENCY_DEDICATION_FILES, ownAgencyParams, ownAgencyMonthEnd, verifiedOwnAgencySource, ownAgencySourceUnchanged,
  ownAgencySet, ownOsepFile, ownSeguroMutualFile, ownLegajoImporteFile, ownDedicationFile,
} from './own-agency-files-model.js';
import { ownAgencyControlXlsx, ownAgencyControlFileName } from './own-agency-files-export.js';

export const OWN_AGENCY_TASK = 'osep-seguro';
export const OWN_AGENCY_ROSTER_URL = '/api/internal-data?resource=nativeroster&schema=2&status=all';
// Plazo de CADA lectura (no del total): una foto de cierre grande tarda unos 10 s; 120 s sin respuesta es una espera trabada.
const READ_WAIT_MS = 120000, SESSION_WAIT_MS = 20000;
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// Los tipos con guion bajo no sirven como nombre de atributo data-*: se usa la clave tal cual sólo en el valor.
const TYPES = Object.entries(OWN_RUN_TYPES);
const typeKey = value => value.replaceAll('_', '-');
const typesLabel = types => types.map(type => OWN_RUN_TYPES[type]).join(' + ');
const monthLabel = period => MONTHS[Number(period.slice(5)) - 1] + ' de ' + period.slice(0, 4);
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const money = cents => { const n = BigInt(cents), abs = n < 0n ? -n : n; return '$ ' + (n < 0n ? '-' : '') + (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + (abs % 100n).toString().padStart(2, '0'); };
export const OWN_AGENCY_FILE_CHOICES = Object.freeze([
  ['osep', 'OSEP · archivo mensual (206 posiciones)'],
  ['seguro', 'Seguro Mutual · archivo mensual (121 posiciones)'],
  ...Object.entries(OWN_AGENCY_AMOUNT_FILES).map(([code, label]) => ['amount:' + code, label + ' · constancia de lo liquidado (18 posiciones, no se manda)']),
  ...Object.entries(OWN_AGENCY_DEDICATION_FILES).map(([code, label]) => ['dedication:' + code, label + ' · constancia de lo liquidado (13 posiciones, no se manda)']),
]);
/** «12, 345 ; 7» → ['12','345','7']. Lanza un error claro si algo no es un número de legajo. */
export function ownAgencyLegajoList(text) {
  const parts = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (parts.some(part => !/^\d{1,12}$/.test(part) || /^0+$/.test(part))) throw Error('En «Legajos concursados» escribí sólo números de legajo separados por coma.');
  return [...new Set(parts.map(part => BigInt(part).toString()))];
}

export function mountOwnAgencyFiles(host, { fetchImpl = (...args) => globalThis.fetch(...args) } = {}) {
  if (!host || host.dataset?.ownAgencyMounted) return null;
  if (host.dataset) host.dataset.ownAgencyMounted = 'true';
  host.classList.add('rc-entity-export'); host.classList.add('own-agency');
  if (document.head && !document.querySelector('link[data-own-agency-css]')) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = new URL('./own-agency-files-panel.css', import.meta.url).href; link.dataset.ownAgencyCss = 'true'; document.head.append(link); }
  const d = SEGURO_MUTUAL_121_DEFAULTS;
  host.innerHTML = `<header class="rc-panel-head"><p class="rc-eyebrow">Descargar · mes cerrado en MuniControl</p><h2>OSEP y Seguro Mutual</h2>
  <p>Archivos que la oficina manda todos los meses a OSEP y a la Caja de Seguro Mutual, armados desde un mes cerrado en MuniControl, sin pasar por GRH.</p>
  <p class="rc-explanation">Arraigo (97), garantía (195), mayor dedicación (44) y full time (95) son otra cosa: esos archivos no se mandan a nadie. Son los que la oficina armaba para <strong>cargar</strong> la novedad en GRH; en MuniControl ese dato entra por Cargar novedades y por Mayor dedicación y Full Time. Acá salen sólo como constancia de lo que quedó liquidado, con el mismo diseño.</p>
  <p class="rc-explanation">${OWN_AGENCY_STANCE.text} Antes de mandarlo por primera vez, comparalo con el último que salió de GRH.</p></header>
  <div class="rc-filter"><label>Mes cerrado<input type="month" min="1900-01" max="2099-12" data-ag-period></label>
  <button type="button" class="rc-button" data-ag-load>Buscar cierres propios</button>
  <button type="button" class="rc-button secondary" data-ag-login hidden>Ingresar de nuevo</button></div>
  <fieldset><legend>Liquidaciones de ese mes que entran en el archivo</legend>${TYPES.map(([value, label]) => `<label class="own-agency-check"><input type="checkbox" value="${value}" data-ag-type-${typeKey(value)}${value === 'monthly' ? ' checked' : ''}> ${label}</label>`).join('')}</fieldset>
  <p class="rc-explanation">Lo habitual es sólo la mensual. Si ese mes hubo otra liquidación con la misma fecha (un bono, por ejemplo), marcala también: los importes se suman por legajo, que es lo que hacía GRH en el archivo de OSEP. Lee los cierres de a uno y el padrón propio; en un mes grande puede tardar un par de minutos.</p>
  <p class="rc-source" data-ag-summary hidden></p>
  <div class="rc-filter"><label>Archivo<select data-ag-file disabled><option value="">Buscá los cierres del mes</option></select></label>
  <label>Jurisdicción<select data-ag-jurisdiction disabled><option value="">Elegí el archivo</option></select></label></div>
  <div data-ag-osep-options hidden><div class="rc-filter"><label>Legajos concursados (van con «SI»)<input type="text" inputmode="numeric" autocomplete="off" placeholder="Ejemplo: 120, 455" data-ag-bankrupt></label></div>
  <p class="rc-explanation">MuniControl no guarda quién está concursado: escribí los legajos separados por coma. Si no hay ninguno, dejalo vacío y todos van con «NO».</p>
  <details><summary>Códigos del archivo (cambialos sólo si OSEP lo indica)</summary><div class="rc-filter"><label>Tipo de documento (en agosto de 2026 todos llevan 3 = DNI)<input type="text" maxlength="1" value="${OWN_AGENCY_OSEP_DNI_CODE}" data-ag-osep-doc></label></div></details></div>
  <div data-ag-seguro-options hidden><div class="rc-filter"><label>Fecha de la liquidación<input type="date" data-ag-date></label>
  <label class="own-agency-check"><input type="checkbox" data-ag-blank-birth> Si a alguien le falta la fecha de nacimiento, mandarla en blanco (así salía de GRH)</label></div>
  <p class="rc-explanation">Los retroactivos de seguro (conceptos 666, 667 y 668) no tienen lugar en este archivo: no viajan, igual que hoy. El control te muestra cuánto se liquidó para que le avises a la Caja si corresponde.</p>
  <details><summary>Códigos del archivo (cambialos sólo si la Caja lo indica)</summary><div class="rc-filter">
  <label>Código de la jurisdicción, posiciones 1 a 8<input type="text" maxlength="8" data-ag-policy></label>
  <label>Cinco dígitos del nombre del archivo<input type="text" maxlength="5" data-ag-file-code></label>
  <label>Tipo de documento (en agosto de 2026 todos llevan 1 = DNI)<input type="text" maxlength="1" value="${SEGURO_MUTUAL_DNI_CODE}" data-ag-seguro-doc></label>
  <label>Constante «Cahi», posiciones 106 y 107<input type="text" maxlength="2" value="${d.cahi}" data-ag-cahi></label>
  <label>Constante «Sede», posición 108<input type="text" maxlength="1" value="${d.sede}" data-ag-sede></label>
  <label>Constante «c600», posiciones 109 a 117<input type="text" maxlength="9" value="${d.c600}" data-ag-c600></label>
  <label>Constante «Pie», posiciones 118 a 121<input type="text" maxlength="4" value="${d.pie}" data-ag-pie></label></div>
  <p class="rc-explanation">No sabemos qué significa cada uno de estos códigos: vienen cargados con lo que traían los archivos de agosto de 2026 y quedan anotados en la planilla de control.</p></details></div>
  <div class="rc-filter"><button type="button" class="rc-button" data-ag-build disabled>Verificar y armar el archivo</button></div>
  <p role="status" aria-live="polite" data-ag-status></p>
  <div data-ag-result hidden><p data-ag-control></p>
  <div class="rc-kpis"><div><span>Renglones del archivo</span><strong data-ag-lines></strong></div><div><span>Legajos o personas</span><strong data-ag-people></strong></div><div><span>Para revisar antes de generar</span><strong data-ag-review-count></strong></div></div>
  <ul data-ag-totals aria-label="Totales de control por concepto"></ul>
  <details data-ag-review hidden><summary>Ver qué falta, legajo por legajo, y dónde cargarlo</summary><ul data-ag-review-list></ul></details>
  <details data-ag-notes><summary>Ver los datos del archivo y los códigos que se escribieron</summary><ul data-ag-notes-list></ul></details>
  <pre class="rc-ee-preview" data-ag-preview hidden aria-label="Primeros renglones del archivo completo"></pre>
  <div class="rc-downloads"><a class="rc-button" data-ag-download download hidden>Descargar el archivo</a><a class="rc-button secondary" data-ag-download-control download hidden>Descargar la planilla de control (Excel)</a></div></div>`;
  const $ = key => host.querySelector('[data-ag-' + key + ']');
  const make = (tag, text) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; return node; };
  const option = (label, value) => { const node = make('option', label); node.value = value; return node; };
  const say = text => { $('status').textContent = text; };
  let access = null, source = null, epoch = 0, busy = false, controller = null, expired = '', active = false, urls = [];
  const large = new Set();
  const reset = () => {
    $('result').hidden = true; $('preview').hidden = true; $('preview').textContent = ''; $('totals').replaceChildren(); $('review-list').replaceChildren(); $('notes-list').replaceChildren(); $('review').open = false;
    for (const key of ['download', 'download-control']) { $(key).hidden = true; $(key).removeAttribute('href'); }
    for (const url of urls) URL.revokeObjectURL(url); urls = [];
  };
  const kind = () => $('file').value;
  const controls = () => {
    for (const key of ['load', 'period', ...TYPES.map(([value]) => 'type-' + typeKey(value))]) $(key).disabled = busy;
    $('file').disabled = busy || !source; $('jurisdiction').disabled = busy || !source || !kind();
    $('osep-options').hidden = kind() !== 'osep'; $('seguro-options').hidden = kind() !== 'seguro';
    $('build').disabled = busy || !source || !kind() || !$('jurisdiction').value;
  };
  function jurisdictions() {
    const value = kind(), both = value.startsWith('amount:') || value.startsWith('dedication:');
    const list = Object.entries(OWN_AGENCY_JURISDICTIONS).map(([code, label]) => option(label + (source ? ' · ' + plural(source.byJurisdiction[code], 'legajo cerrado', 'legajos cerrados') : ''), code));
    $('jurisdiction').replaceChildren(...(!value ? [option('Elegí el archivo', '')] : both ? [option('Las dos jurisdicciones', 'all'), ...list] : [option('Elegí la jurisdicción', ''), ...list]));
    $('jurisdiction').value = !value ? '' : both ? 'all' : '';
  }
  const seguroDefaults = () => { const code = $('jurisdiction').value; if (kind() === 'seguro' && Object.hasOwn(OWN_AGENCY_JURISDICTIONS, code)) { $('policy').value = d.policyCodes[code]; $('file-code').value = d.fileCodes[code]; } };
  const forget = (placeholder = 'Buscá los cierres del mes') => {
    source = null; $('summary').hidden = true; $('summary').textContent = '';
    $('file').replaceChildren(option(placeholder, '')); $('file').value = ''; jurisdictions();
  };
  const timed = async (ms, what, work) => {
    const current = controller, timer = setTimeout(() => { expired = `${what} tardó más de ${ownWaitText(ms)}`; current?.abort(); }, ms);
    try { return await work(current?.signal); } finally { clearTimeout(timer); }
  };
  const json = (url, ms, what) => timed(ms, what, async signal => {
    const response = await fetchImpl(url, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }, signal });
    const value = await response.json().catch(() => null);
    if (!response.ok || value?.ok !== true) throw Object.assign(Error(response.status === 401 ? 'La sesión venció. Volvé a ingresar.' : response.status === 403 ? 'Tu cuenta no tiene permiso para leer esto.' : typeof value?.error === 'string' && value.error.length <= 500 ? value.error : 'No se pudo completar la lectura. Volvé a buscar.'), { status: response.status, code: value?.code });
    return value;
  });
  async function session() {
    const next = ownRunWorkspaceAccess(await json('/api/internal-auth', SESSION_WAIT_MS, 'La verificación de la sesión'));
    if (!hasOwnRunAccess(next.caps, OWN_AGENCY_READ)) throw Object.assign(Error('Tu cuenta no tiene permiso para leer los cierres propios con el detalle por persona. Pedí el acceso de Liquidaciones a quien administra los usuarios.'), { status: 403 });
    if (access && access.key !== next.key) throw Object.assign(Error('Cambió la cuenta o su acceso. Buscá los cierres de nuevo.'), { status: 403 });
    access = next; $('login').hidden = true;
  }
  const read = params => timed(READ_WAIT_MS, 'La lectura de un cierre', async signal => {
    let answer;
    try { answer = await fetchOwnClose(params, { signal, known: large, preferFull: params.resource === 'group', fetch: fetchImpl }); }
    catch (error) { if (error.name === 'AbortError') throw error; throw Error(/capacidad/.test(error.message ?? '') ? 'Un cierre supera la capacidad de lectura. No se recortó; avisá a soporte.' : 'No se pudo verificar la respuesta completa de un cierre. Volvé a buscar.'); }
    if (!answer.ok || answer.payload?.ok !== true) throw Object.assign(Error(answer.status === 401 ? 'La sesión venció. Volvé a ingresar.' : typeof answer.payload?.error === 'string' && answer.payload.error.length <= 500 ? answer.payload.error : 'No se pudieron leer los cierres propios. Volvé a buscar.'), { status: answer.status, code: answer.payload?.code });
    return answer.payload.data;
  });
  const readRoster = async () => (await json(OWN_AGENCY_ROSTER_URL, READ_WAIT_MS, 'La lectura del padrón')).data;
  const tools = (valid, progress) => ({ read, readRoster, session, valid, progress, verify: verifiedOwnAgencySource, unchanged: ownAgencySourceUnchanged });
  async function perform(work) {
    if (busy) return;
    const mine = ++epoch; busy = true; expired = ''; controller = new AbortController(); controls();
    const valid = () => mine === epoch && active;
    try { await work(valid, text => { if (valid()) say(text); }); }
    catch (error) {
      if (mine !== epoch) return;
      reset();
      if (error.status === 401 || error.status === 403) { forget(); access = null; $('login').hidden = error.status !== 401; }
      say(error.name === 'AbortError' ? (expired ? expired + ' y se canceló. El servidor puede estar ocupado con cierres grandes: esperá un par de minutos y volvé a intentar. No se generó ningún archivo.' : 'La lectura se interrumpió. Volvé a intentar; no se generó ningún archivo.') : error.message);
    } finally { if (mine === epoch) { busy = false; controller = null; controls(); } }
  }
  function describe() {
    const p = source.people, notes = [`Cierre propio de MuniControl · ${monthLabel(source.period)} · ${typesLabel(source.types)} · ${plural(source.groupCount, 'cierre vigente', 'cierres vigentes')} · ${plural(source.participantCount, 'legajo cerrado', 'legajos cerrados')} (jurisdicción 42: ${source.byJurisdiction['42']}; jurisdicción 55: ${source.byJurisdiction['55']}).`,
      `Con conceptos de OSEP: ${p.osep}. Con seguro mutual: ${p.seguro}. Arraigo (97): ${p['97']}. Garantía (195): ${p['195']}. Mayor dedicación (44): ${p['44']}. Full Time (95): ${p['95']}.`];
    if (source.reopenedCount) notes.push(`Atención: ${plural(source.reopenedCount, 'cierre fue reabierto y no se incluye', 'cierres fueron reabiertos y no se incluyen')}.`);
    notes.push('Sólo entran los legajos con cierre vigente: si falta cerrar una repartición, su gente no va a estar en el archivo.');
    if (source.jurisdictionFromRosterCount) notes.push(`${plural(source.jurisdictionFromRosterCount, 'legajo toma', 'legajos toman')} la jurisdicción del padrón actual porque el cierre no la guardó.`);
    if (source.withoutJurisdictionCount) notes.push(`${plural(source.withoutJurisdictionCount, 'legajo no tiene', 'legajos no tienen')} jurisdicción: si llevan estos conceptos, el archivo no se va a generar hasta cargarla.`);
    $('summary').textContent = notes.join(' '); $('summary').hidden = false;
    $('file').replaceChildren(option('Elegí el archivo', ''), ...OWN_AGENCY_FILE_CHOICES.map(([value, label]) => option(label, value)));
    $('file').value = ''; jurisdictions(); $('date').value = ownAgencyMonthEnd(source.period);
  }
  const load = () => perform(async (valid, progress) => {
    reset(); forget('Buscando cierres…');
    const types = TYPES.map(([value]) => value).filter(value => $('type-' + typeKey(value)).checked === true);
    let list; try { if (!types.length) throw Error('Marcá al menos una liquidación del mes (lo habitual es la mensual).'); list = types.map(type => ownAgencyParams({ period: $('period').value, type })); } catch (error) { forget(); throw error; }
    say('Verificando tu acceso…');
    const loaded = [];
    for (const p of list) {
      // Cada tipo se lee completo antes de empezar el siguiente: nunca dos lecturas de cierres a la vez.
      const one = await loadOwnEntitySource(p, tools(valid, text => progress(list.length > 1 ? OWN_RUN_TYPES[p.type] + ': ' + text : text)));
      if (!valid()) return;
      if (!one.groupCount) {
        forget();
        say(`No hay cierres propios vigentes de ${monthLabel(p.period)} (${OWN_RUN_TYPES[p.type]}).${one.reopenedCount ? ' ' + plural(one.reopenedCount, 'cierre fue reabierto', 'cierres fueron reabiertos') + ': volvé a cerrar el mes en Cerrar liquidación.' : ''} ${list.length > 1 ? 'Desmarcá esa liquidación o cerrala, y volvé a buscar.' : 'Estos archivos sólo salen de un mes cerrado en MuniControl.'}`);
        return;
      }
      loaded.push(one);
    }
    source = ownAgencySet(loaded); describe();
    say('Cierres leídos y verificados. Elegí el archivo y la jurisdicción.');
  });
  function fileFor(original) {
    const value = kind(), jurisdiction = $('jurisdiction').value;
    if (value === 'osep') return ownOsepFile(original, { jurisdiction, bankruptLegajos: ownAgencyLegajoList($('bankrupt').value), documentTypeCode: $('osep-doc').value.trim() });
    if (value === 'seguro') return ownSeguroMutualFile(original, { jurisdiction, date: $('date').value, policyCode: $('policy').value.trim(), fileCode: $('file-code').value.trim(), documentTypeCode: $('seguro-doc').value.trim(),
      cahi: $('cahi').value, sede: $('sede').value, c600: $('c600').value, pie: $('pie').value, allowBlankBirthDate: $('blank-birth').checked === true });
    const [family, concept] = value.split(':');
    return family === 'amount' ? ownLegajoImporteFile(original, { concept, jurisdiction }) : ownDedicationFile(original, { concept, jurisdiction });
  }
  function totals(file) {
    if (file.kind === 'osep' && file.totalsCents) return [['Haberes sujetos a descuento (993 + 994)', money(file.totalsCents.subjectSalaryCents)], ['Neto a pagar', money(file.totalsCents.netPayCents)], ...OWN_AGENCY_OSEP_COLUMNS.map(c => [`${c.label} (${c.codes.join(' + ')})`, money(file.totalsCents[c.field])])];
    if (file.kind === 'seguro') return [...(file.totalsCents ? OWN_AGENCY_SEGURO_COLUMNS.map(c => [c.label, money(file.totalsCents[c.field])]) : []), ...file.retroactive.filter(r => r.people).map(r => [`Retroactivo ${r.code} que NO viaja en el archivo`, `${plural(r.people, 'persona', 'personas')} · ${money(r.totalCents)}`])];
    if (file.kind === 'legajo-importe' && file.totalCents) return [[`Total del concepto ${file.concept}`, money(file.totalCents)]];
    return [];
  }
  const build = () => perform(async (valid, progress) => {
    const original = source; if (!original || !kind() || !$('jurisdiction').value) return;
    reset(); say('Comprobando que los cierres y el padrón no cambiaron…');
    for (const one of original.sources) {
      if (await ownEntitySourceIsCurrent(one, tools(valid, progress))) continue;
      if (!valid()) return;
      forget(); say('Cambiaron los cierres o el padrón desde que los leíste. Buscá los cierres de nuevo; no se generó ningún archivo.'); return;
    }
    if (!valid() || source !== original) return;
    const file = fileFor(original);
    $('control').textContent = `Origen: cierre propio de MuniControl (${monthLabel(original.period)}, ${typesLabel(original.types)}).`
      + (file.kind === 'osep' && file.excludedCount ? ` ${plural(file.excludedCount, 'legajo de la jurisdicción no tiene', 'legajos de la jurisdicción no tienen')} conceptos de OSEP y no ${file.excludedCount === 1 ? 'va' : 'van'} al archivo.` : '')
      + (file.kind === 'seguro' && file.mergedCount ? ` ${plural(file.mergedCount, 'persona tiene', 'personas tienen')} más de un legajo: se sumó en un solo renglón.` : '')
      + (file.nameCutCount ? ` ${plural(file.nameCutCount, 'nombre se cortó', 'nombres se cortaron')} a 40 posiciones, como hace GRH.` : '');
    $('lines').textContent = String(file.lines.length); $('people').textContent = String(file.people); $('review-count').textContent = String(file.review.length);
    $('totals').replaceChildren(...totals(file).map(([label, value]) => make('li', label + ': ' + value)));
    $('review').hidden = !file.review.length;
    $('review-list').replaceChildren(...file.review.map(r => make('li', `Legajo ${r.legajo}${r.name ? ' · ' + r.name : ''}: ${r.reasons.join(' Además, ')}`)));
    $('notes-list').replaceChildren(...file.control.notes.map(([label, value]) => make('li', label + ': ' + value)));
    $('result').hidden = false;
    if (!file.canExport) {
      say(file.review.length ? `No se generó el archivo: ${plural(file.review.length, 'legajo tiene', 'legajos tienen')} datos que faltan o no entran en el diseño. Mirá la lista: dice qué falta en cada uno y dónde cargarlo. Después volvé a buscar los cierres.` : 'No se generó el archivo: en los cierres de ese mes nadie tiene esos conceptos en la jurisdicción elegida.');
      return;
    }
    const link = (key, blob, name, text) => { const url = URL.createObjectURL(blob); urls.push(url); $(key).href = url; $(key).download = name; $(key).textContent = text; $(key).hidden = false; };
    $('preview').textContent = file.lines.slice(0, 5).join('\n') + (file.lines.length > 5 ? `\n… y ${file.lines.length - 5} renglones más` : ''); $('preview').hidden = false;
    link('download', new Blob([file.bytes], { type: 'text/plain;charset=windows-1252' }), file.name, 'Descargar ' + file.name);
    link('download-control', new Blob([ownAgencyControlXlsx(file.control)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), ownAgencyControlFileName(file.name), 'Descargar la planilla de control (Excel)');
    say(`Archivo completo: ${plural(file.lines.length, 'renglón', 'renglones')}. Revisá los totales contra tu control antes de mandarlo. MuniControl no lo presenta: lo mandás vos, como siempre.`);
  });
  const changed = message => { if (busy) return; ++epoch; reset(); say(message); controls(); };
  $('load').addEventListener('click', load);
  $('build').addEventListener('click', build);
  $('file').addEventListener('change', () => { if (busy) return; jurisdictions(); changed(''); });
  $('jurisdiction').addEventListener('change', () => { if (busy) return; seguroDefaults(); changed(''); });
  const scopeChanged = () => { if (busy) return; ++epoch; reset(); forget(); say('Cambió el mes o las liquidaciones elegidas. Buscá los cierres de nuevo.'); controls(); };
  $('period').addEventListener('change', scopeChanged); for (const [value] of TYPES) $('type-' + typeKey(value)).addEventListener('change', scopeChanged);
  $('login').addEventListener('click', () => { globalThis.location?.assign('/acceso?next=' + encodeURIComponent(globalThis.location.pathname + globalThis.location.hash)); });
  // Retira todo lo leído al salir de la tarea, al cambiar los permisos o al cerrar la página.
  function retire(message = '') { ++epoch; controller?.abort(); controller = null; busy = false; access = null; forget(); reset(); say(message); controls(); }
  const api = {
    activate() { if (active) return; active = true; controls(); say(source ? '' : 'Elegí el mes cerrado y buscá los cierres propios.'); },
    deactivate() { if (!active) return; active = false; retire(''); },
    get busy() { return busy; },
  };
  globalThis.document?.addEventListener?.('taskchange', event => { if (event.detail?.id === OWN_AGENCY_TASK) api.activate(); else api.deactivate(); });
  globalThis.document?.addEventListener?.('municontrol:capabilities-ready', () => { if (active) retire('Cambió el acceso de la cuenta. Buscá los cierres de nuevo.'); });
  globalThis.addEventListener?.('pagehide', () => { active = false; retire(''); }, { once: true });
  forget(); controls();
  return api;
}

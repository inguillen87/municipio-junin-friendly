// Calcular un convenio completo en tandas, una corrida tras otra, con avance a la vista.
// No guarda nada en el navegador: el plan vive en memoria y cada corrida queda registrada en el servidor con su propia
// referencia de intento, igual que una corrida hecha desde «Calcular».
import { OWN_RUN_COMMAND_VERSION, ownRunCommand } from './own-payroll-run-model.js';
import { OWN_RUN_FULL_JSON } from './own-payroll-response.js';
import { batchCalcDefaultPeriod, batchCalcApplyPeriodAgreements, batchCalcPeriod, batchCalcAgreements, batchCalcExcludedSuggestion, batchCalcLegajos, batchCalcMoney, batchCalcPeople, batchCalcPlan, batchCalcSearch, batchCalcSum, batchCalcTotals, batchCalcType, batchCalcUndoRuns, batchCalcUndoScan, batchCalcAnnulGroups, BATCH_CALC_TYPES } from './payroll-batch-calc-model.js';
import { ownLiquidationCommand, ownLiquidationStates } from './own-payroll-liquidation-model.js';
import { fetchOwnLiquidationDetail, OWN_LIQ_DETAIL_ENDPOINT } from './own-payroll-liquidation-read.js';
import { fetchOwnClose, sendOwnCloseCommand } from './own-payroll-close-read.js';
import { ownCloseCommand } from './own-payroll-close-model.js';
import { workDurationText, workElapsedText } from './work-progress-model.js';
import { calculatedWhen, confirmButtonLabel, confirmSummary, dateTimeEs } from './batch-confirm-model.js';
import { ackDone, ackFailed } from './action-ack.js';
import { monthSelect, validPeriod } from './month-select.js';

// «Todos los convenios»: en Confirmar y Cerrar se trabaja el mes entero de una vez (un tilde y un toque).
const ALL = '*';
const RUN = '/api/internal-own-payroll-run', ROSTER = '/api/internal-data?resource=nativeroster&schema=2&status=all';
const node = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
async function getJson(url) {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
  let value = null; try { value = await response.json(); } catch { /* respuesta sin cuerpo legible */ }
  if (!response.ok || value?.ok !== true) throw Object.assign(Error(response.status === 401 ? 'La sesión venció. Volvé a ingresar.' : response.status === 403 ? 'Tu cuenta no permite calcular.' : value?.error || 'No se pudo consultar. Probá de nuevo.'), { status: response.status });
  return value.data ?? value;
}
const rosterRows = data => (Array.isArray(data?.rows) ? data.rows : Object.values(data ?? {}).find(Array.isArray) ?? []);
// Una corrida: devuelve los totales de sus personas. Si la respuesta se pierde, consulta el mismo intento antes de
// permitir otro envío, para no calcular dos veces.
async function calculate(batch, plan, boot, key) {
  const body = ownRunCommand({ version: OWN_RUN_COMMAND_VERSION, liquidationDate: plan.liquidationDate, period: plan.period, liquidationType: plan.liquidationType, selection: { kind: 'contracts', values: batch.contractIds }, scopeVersion: boot.scopeVersion, programVersion: boot.programVersion, populationDomain: 'native_registered' });
  const read = async response => {
    let value = null; try { value = await response.json(); } catch { /* cuerpo incompleto */ }
    if (response.ok && value?.ok === true) {
      const result = (value.data?.saved ?? value.data)?.result;
      if (!result || !Array.isArray(result.employeeTotals)) throw Object.assign(Error('La corrida quedó registrada pero su resultado todavía no está disponible. Consultala en «Calcular».'), { uncertain: true });
      const saved = value.data?.saved ?? null, runId = value.data?.id ?? saved?.id ?? null, resultSha256 = saved?.resultSha256 ?? null;
      return { ...batchCalcTotals(result.employeeTotals), runId, resultSha256, selection: body.selection };
    }
    throw Object.assign(Error(response.status === 401 ? 'La sesión venció. Volvé a ingresar.' : response.status === 403 ? 'Tu cuenta no permite calcular.' : (value?.error || 'No se confirmó la corrida.') + (typeof value?.support === 'string' && /^[A-Z0-9_]{3,80}$/.test(value.support) ? ' Para soporte: ' + value.support + '.' : '')), { status: response.status, code: value?.code ?? null });
  };
  let response;
  try { response = await fetch(RUN, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: OWN_RUN_FULL_JSON, 'Idempotency-Key': key }, body: JSON.stringify({ operation: 'calculate', payload: body }) }); }
  catch { response = null; }
  if (response) return read(response);
  const recovered = await fetch(RUN + '?' + new URLSearchParams({ resource: 'attempt', key }), { credentials: 'same-origin', cache: 'no-store', headers: { Accept: OWN_RUN_FULL_JSON } }).catch(() => null);
  if (recovered?.ok) return read(recovered);
  throw Object.assign(Error('Se cortó la conexión y no se pudo confirmar la corrida. Repetí esta tanda: usa la misma referencia y no se calcula dos veces.'), { uncertain: true });
}

// Confirma una corrida completa: lee su estado vigente y registra la decisión sobre todo su alcance, igual que la
// pantalla «Calcular». Una corrida ya confirmada se da por hecha.
// Para armar la decisión alcanzan los estados por persona (265, pocos KB, igual que «Confirmar» de la pestaña Confirmar):
// antes se leía el detalle completo (23 MB, 40-80 s por tanda). Si el servidor no tiene esa lectura, readRunStates usa el
// detalle completo como antes. El servidor vuelve a validar estado y huella al registrar.
async function confirmRun(item, reason) {
  const detail = await readRunStates(item.totals.runId), employees = Array.isArray(detail?.employees) ? detail.employees : [];
  if (employees.length && employees.every(e => e.state === 'confirmed')) return 'already';
  if (!employees.length || employees.some(e => !Array.isArray(e.allowedCommands) || !e.allowedCommands.includes('confirm'))) throw Error(employees.every(e => e.state === 'calculated' && e.blockedBy == null) ? 'La calculaste vos y la tiene que confirmar otra persona. Esa persona entra acá, elige el mismo mes y convenio y usa «Confirmar o anular lo ya calculado».' : 'Esta tanda tiene legajos que no admiten confirmación (otra liquidación activa o un estado distinto).');
  const payload = ownLiquidationCommand({ runId: item.totals.runId, resultSha256: item.totals.resultSha256, scopeVersion: detail.scopeVersion, stateVersion: detail.stateVersion, command: 'confirm', selection: item.totals.selection, reason, reviewConfirmed: true });
  const response = await fetch(OWN_LIQ_DETAIL_ENDPOINT, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Idempotency-Key': item.confirmKey }, body: JSON.stringify({ operation: 'command', payload }) });
  let value = null; try { value = await response.json(); } catch { /* cuerpo incompleto */ }
  if (!response.ok || value?.ok !== true) throw Object.assign(Error(response.status === 401 ? 'La sesión venció. Volvé a ingresar.' : response.status === 403 ? 'Tu cuenta no permite confirmar liquidaciones.' : value?.error || 'No se confirmó la tanda.'), { status: response.status });
  return 'confirmed';
}

// Lee el detalle vigente de una corrida (para decidir sobre ella).
async function readRun(runId) {
  const read = await fetchOwnLiquidationDetail(runId, { preferFull: true });
  if (!read.ok || read.payload?.ok !== true) throw Object.assign(Error(read.status === 401 ? 'La sesión venció. Volvé a ingresar.' : read.status === 403 ? 'Tu cuenta no permite consultar liquidaciones.' : read.payload?.error || 'No se pudo leer una corrida del mes.'), { status: read.status });
  return read.payload.data;
}
// Para buscar qué está calculado o confirmado alcanza con los estados por persona (265): pocos KB por corrida en vez de
// varios MB. Si el servidor todavía no tiene esa lectura, se usa el detalle completo, como antes.
let statesReady = true;
async function readRunStates(runId) {
  if (statesReady) {
    try {
      const response = await fetch(OWN_LIQ_DETAIL_ENDPOINT + '?resource=states&id=' + encodeURIComponent(runId), { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
      if (response.status === 401) throw Object.assign(Error('La sesión venció. Volvé a ingresar.'), { status: 401 });
      if (response.ok) { const value = await response.json(); if (value?.ok === true) return ownLiquidationStates(value.data); }
      else if (response.status === 403) throw Object.assign(Error('Tu cuenta no permite consultar liquidaciones.'), { status: 403 });
      statesReady = false;
    } catch (e) { if (e.status === 401 || e.status === 403) throw e; statesReady = false; }
  }
  return readRun(runId);
}
// Lee varias corridas a la vez sin cambiar el orden en que se aplican: la más nueva decide por cada persona.
async function readRunsInOrder(runs, onEach, width = 4) {
  for (let start = 0; start < runs.length; start += width) {
    const slice = runs.slice(start, start + width), read = await Promise.all(slice.map(run => readRunStates(run.id)));
    for (const [offset, detail] of read.entries()) if ((await onEach(slice[offset], detail, start + offset)) === false) return;
  }
}
// Anula (confirmadas) o descarta (calculadas sin confirmar) a las personas indicadas de una corrida.
async function undoRun(run, command, contractIds, reason) {
  const detail = await readRunStates(run.id);
  const still = new Set((detail.employees ?? []).filter(e => Array.isArray(e.allowedCommands) && e.allowedCommands.includes(command)).map(e => e.contractId));
  const values = contractIds.filter(id => still.has(id)).sort(); if (!values.length) return 0;
  const payload = ownLiquidationCommand({ runId: run.id, resultSha256: run.resultSha256, scopeVersion: detail.scopeVersion, stateVersion: detail.stateVersion, command, selection: { kind: 'contracts', values }, reason, reviewConfirmed: true });
  const response = await fetch(OWN_LIQ_DETAIL_ENDPOINT, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ operation: 'command', payload }) });
  let value = null; try { value = await response.json(); } catch { /* cuerpo incompleto */ }
  if (!response.ok || value?.ok !== true) throw Object.assign(Error(response.status === 401 ? 'La sesión venció. Volvé a ingresar.' : response.status === 403 ? 'Tu cuenta no permite anular liquidaciones.' : value?.error || 'No se registró la anulación.'), { status: response.status });
  return values.length;
}

// Cierra lo confirmado vigente de UNA corrida (264): el detalle trae sólo sus personas, así un mes grande se cierra por
// partes. Devuelve cuántas personas quedaron cerradas; 0 si esa corrida ya estaba cerrada.
async function closeRun(run, period, liquidationType, reason, onWait = null) {
  const read = await fetchOwnClose({ resource: 'detail', period, liquidationType, runId: run.id });
  if (!read.ok) { if (read.payload?.code === 'OWN_CLOSE_SELECTION_INVALID') return 0; throw Object.assign(Error(read.status === 401 ? 'La sesión venció. Volvé a ingresar.' : read.status === 403 ? 'Tu cuenta no permite cerrar liquidaciones.' : read.payload?.error || 'No se pudo leer lo confirmado para cerrar.'), { status: read.status }); }
  const detail = read.payload.data, rows = Array.isArray(detail?.rows) ? detail.rows : [];
  if (!rows.length) return 0;
  if (rows.some(r => r.canClose !== true)) throw Error('Hay personas de esta corrida que tu cuenta no puede cerrar o que cambiaron. Actualizá y probá otra vez.');
  const body = ownCloseCommand({ period, liquidationType, scopeVersion: detail.scopeVersion, stateVersion: detail.stateVersion, selection: { kind: 'all', values: [] }, command: 'close', groupId: null, reason, reviewConfirmed: true });
  // La respuesta del cierre trae la foto completa de la corrida: si no entra en 4 MiB se repite el mismo envío, con la
  // misma clave, en modo completo.
  // Un cierre grande puede tardar más de lo que espera la conexión: el servidor lo termina igual. Si la respuesta no llega
  // o no es una negativa clara, no se muestra un error: se vuelve a mirar esa corrida hasta saber si quedó cerrada.
  let sent = null, lost = null;
  try { sent = await sendOwnCloseCommand(crypto.randomUUID(), body, { runId: run.id }); } catch (e) { lost = e; }
  const value = sent?.payload;
  if (sent?.ok && value?.ok === true) return value.data?.snapshot?.employeeCount ?? rows.length;
  if (sent && [401, 403].includes(sent.status)) throw Object.assign(Error(sent.status === 401 ? 'La sesión venció. Volvé a ingresar.' : 'Tu cuenta no permite cerrar liquidaciones.'), { status: sent.status });
  if (sent && sent.status >= 400 && sent.status < 500 && value?.code !== 'OWN_CLOSE_BUSY') throw Object.assign(Error(value?.error || 'No se registró el cierre.'), { status: sent.status });
  onWait?.();
  for (let i = 0; i < 16; i++) {
    await new Promise(r => setTimeout(r, i ? 15000 : 5000));
    const again = await fetchOwnClose({ resource: 'detail', period, liquidationType, runId: run.id }).catch(() => null);
    if (again && !again.ok && again.payload?.code === 'OWN_CLOSE_SELECTION_INVALID') return rows.length;
    if (again?.ok) { const left = Array.isArray(again.payload.data?.rows) ? again.payload.data.rows.length : null; if (left === 0) return rows.length; if (left !== null && i >= 3) break; }
  }
  throw Object.assign(Error(lost?.message && !/fetch|network|abort/i.test(lost.message) ? lost.message : value?.error || 'El cierre de esta corrida no se completó.'), { status: sent?.status ?? 0 });
}

// Reabre UNA tanda cerrada (330): detalle y decisión sólo de esa tanda, sin leer el mes entero. Quien preparó alguna
// liquidación de la tanda no la puede reabrir (la reabre otra persona). Devuelve cuántas personas quedaron reabiertas.
export async function reopenGroup(groupId, period, liquidationType, reason) {
  const read = await fetchOwnClose({ resource: 'detail', period, liquidationType, groupId });
  if (!read.ok) throw Object.assign(Error(read.status === 401 ? 'La sesión venció. Volvé a ingresar.' : read.status === 403 ? 'Tu cuenta no permite reabrir cierres.' : read.payload?.code === 'OWN_CLOSE_SELECTION_INVALID' ? 'Esa tanda ya no está cerrada.' : read.status === 404 || read.status === 503 ? 'Esta función todavía no está instalada en la base (falta la 330).' : read.payload?.error || 'No se pudo leer la tanda.'), { status: read.status });
  const detail = read.payload.data, group = (detail?.groups ?? []).find(g => g.id === groupId);
  if (!group || group.state !== 'closed') throw Error('Esa tanda ya no está cerrada.');
  if (group.canReopen !== true) throw Object.assign(Error('Esta tanda la tiene que reabrir otra persona: hay liquidaciones de la tanda que preparaste vos.'), { wait: true });
  const body = ownCloseCommand({ period, liquidationType, scopeVersion: detail.scopeVersion, stateVersion: detail.stateVersion, selection: { kind: 'all', values: [] }, command: 'reopen', groupId, reason, reviewConfirmed: true });
  const key = crypto.randomUUID();
  let sent = await sendOwnCloseCommand(key, body, { groupId });
  // Si la respuesta no entra en el JSON común, el mismo envío con la misma clave en modo completo.
  if (!sent.ok && sent.payload?.code === 'OWN_CLOSE_LIMIT') sent = await sendOwnCloseCommand(key, body, { groupId, full: true });
  if (!sent.ok || sent.payload?.ok !== true) throw Object.assign(Error(sent.payload?.error || 'No se registró la reapertura.'), { status: sent.status });
  return group.employeeCount ?? 0;
}

export function mountBatchCalc(host) {
  if (!host || host.dataset.batchCalcMounted) return null; host.dataset.batchCalcMounted = ''; host.dataset.workOwnProgress = '';
  const href = new URL('payroll-batch-calc.css', import.meta.url).href;
  if (![...document.querySelectorAll('link[rel=stylesheet]')].some(l => l.href === href)) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = href; document.head.append(link); }
  host.className = 'mc-batch-calc';
  // Tres tareas, una por vez: elegís qué hacer y la tarjeta muestra sólo los pasos de esa tarea.
  host.innerHTML = '<header class="mc-batch-head"><div><h3>Liquidar un convenio</h3><p>Elegí qué querés hacer. Cada tarea muestra sólo sus pasos, en orden.</p></div><button type="button" class="mc-batch-guide" data-bc-guide>¿Primera vez? Te guío paso a paso</button></header>'
    + '<div class="mc-batch-modes" role="tablist" aria-label="Qué querés hacer">'
    + '<button type="button" role="tab" data-bc-mode="calc" aria-selected="true"><b>Calcular</b><small>Liquidar un convenio o a algunas personas</small></button>'
    + '<button type="button" role="tab" data-bc-mode="confirm" aria-selected="false"><b>Confirmar</b><small>Dar por buena una liquidación ya calculada</small></button>'
    + '<button type="button" role="tab" data-bc-mode="annul" aria-selected="false"><b>Anular</b><small>Deshacer una liquidación para corregirla</small></button>'
    + '<button type="button" role="tab" data-bc-mode="close" aria-selected="false"><b>Cerrar</b><small>Cerrar lo confirmado para emitir recibos y banco</small></button></div>'
    + '<ol class="mc-batch-steps">'
    + '<li><h4>Qué mes y qué convenio</h4><div class="mc-batch-form"><label>Mes <select data-bc-period></select></label>'
    + '<label>Tipo <select data-bc-type>' + BATCH_CALC_TYPES.map(t => '<option value="' + t.value + '">' + t.label + '</option>').join('') + '</select></label>'
    + '<label class="mc-batch-agreement">Convenio <select data-bc-agreement><option value="">Tocá acá para ver los convenios</option></select></label>'
    + '<div class="mc-batch-actions mc-batch-reload" style="margin:0"><button type="button" class="button secondary" data-bc-load>Volver a traer</button></div></div></li>'
    + '<li><h4 data-bc-who-title>Quiénes</h4><div class="mc-batch-form">'
    + '<div class="mc-batch-wide mc-batch-pick" data-bc-only-label role="group" aria-labelledby="mc-bc-only-title"><p class="mc-batch-pick-title" id="mc-bc-only-title">Solo estos legajos <small data-bc-only-help>Opcional. Vacío: todo el convenio.</small></p>'
    + '<ul class="mc-batch-chips" data-bc-only-chips aria-label="Solo estos legajos: elegidos"></ul>'
    + '<div class="mc-batch-search"><input type="search" data-bc-only-find role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="mc-bc-only-results" autocomplete="off" aria-label="Buscar persona para: Solo estos legajos"><ul class="mc-batch-results" role="listbox" id="mc-bc-only-results" data-bc-only-results hidden></ul></div>'
    + '<p class="mc-batch-pick-note" data-bc-only-note></p>'
    + '<details class="mc-batch-paste"><summary>Pegar una lista de legajos</summary><textarea data-bc-only rows="2" inputmode="numeric" aria-label="Solo estos legajos: lista de legajos" placeholder="Ejemplo: 1017, 1922, 2083"></textarea></details></div>'
    + '<div class="mc-batch-wide mc-batch-pick" data-bc-excluded-label role="group" aria-labelledby="mc-bc-excluded-title"><p class="mc-batch-pick-title" id="mc-bc-excluded-title">No liquidar este mes <small>Quedan afuera de todas las tandas.</small></p>'
    + '<ul class="mc-batch-chips" data-bc-excluded-chips aria-label="No liquidar este mes: elegidos"></ul>'
    + '<div class="mc-batch-search"><input type="search" data-bc-excluded-find role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="mc-bc-excluded-results" autocomplete="off" aria-label="Buscar persona para: No liquidar este mes"><ul class="mc-batch-results" role="listbox" id="mc-bc-excluded-results" data-bc-excluded-results hidden></ul></div>'
    + '<p class="mc-batch-pick-note" data-bc-excluded-note></p>'
    + '<details class="mc-batch-paste"><summary>Pegar una lista de legajos</summary><textarea data-bc-excluded rows="2" inputmode="numeric" aria-label="No liquidar este mes: lista de legajos" placeholder="Ejemplo: 1177, 1188, 1256"></textarea></details></div></div></li>'
    + '<li data-bc-calc-step><h4>Calcular</h4><div class="mc-batch-actions"><button type="button" class="button secondary" data-bc-plan disabled>Armar tandas</button><button type="button" class="button primary" data-bc-run hidden></button></div>'
    + '<p class="mc-batch-status" role="status" aria-live="polite" data-bc-status></p><ul class="mc-batch-notes" data-bc-notes></ul>'
    + '<div data-bc-progress hidden><div class="mc-batch-bar" data-bc-bar role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Avance del cálculo"><span></span></div><p class="mc-batch-count" data-bc-count></p></div>'
    + '<ol class="mc-batch-list" data-bc-list></ol><dl class="mc-batch-total" data-bc-total hidden></dl>'
    + '<div class="mc-batch-confirm" data-bc-confirm hidden><h4>Confirmar el convenio</h4><p>Confirma todas las tandas con un mismo motivo. Queda registrado quién confirmó y cuándo; se puede anular después.</p>'
    + '<label>Motivo de la confirmación <textarea data-bc-reason data-mc-reason="module" rows="2" maxlength="500"></textarea></label>'
    + '<label class="mc-batch-check"><input type="checkbox" data-bc-reviewed> Revisé las personas y los totales del convenio</label>'
    + '<div class="mc-batch-actions"><button type="button" class="button primary" data-bc-confirm-go disabled></button></div><p class="mc-batch-status" role="status" aria-live="polite" data-bc-confirm-status></p></div></li>'
    + '<li data-bc-undo hidden><h4 data-bc-undo-title>Buscar lo calculado</h4><p data-bc-undo-help></p>'
    + '<div class="mc-batch-actions"><button type="button" class="button primary" data-bc-undo-find>Buscar lo calculado</button><button type="button" class="button" data-bc-reopen hidden>Reabrir algo ya cerrado</button></div><div class="mc-batch-reopen" data-bc-reopen-box hidden><label>¿A quién hay que corregir? Legajo (uno o varios)<input data-bc-reopen-legajo inputmode="numeric" autocomplete="off" placeholder="Ej.: 2239"></label><label>Motivo<input data-bc-reopen-reason maxlength="500" value="Corrección de liquidación de personas de esta tanda."></label><button type="button" class="button" data-bc-reopen-find>Buscar su tanda</button><p data-bc-reopen-out role="status" aria-live="polite"></p><div data-bc-reopen-list></div></div><p class="mc-batch-status" role="status" aria-live="polite" data-bc-undo-status></p>'
    + '<p class="mc-batch-self" data-bc-undo-self hidden></p><div class="mc-batch-summary" data-bc-undo-summary hidden></div>'
    + '<div data-bc-undo-form hidden><label>Motivo <textarea data-bc-undo-reason data-mc-reason="module" rows="2" maxlength="500" placeholder="Se completa solo al buscar; podés agregar algo"></textarea></label>'
    + '<label class="mc-batch-check"><input type="checkbox" data-bc-undo-reviewed> Revisé a quiénes alcanza</label>'
    + '<div class="mc-batch-actions"><button type="button" class="button primary" data-bc-undo-confirm disabled></button><button type="button" class="button danger" data-bc-undo-go disabled></button><button type="button" class="button primary" data-bc-undo-close disabled></button></div></div></li>'
    + '</ol>';
  const $ = name => host.querySelector('[data-bc-' + name + ']');
  // Selector de mes propio en castellano («noviembre de 2026»), igual en cualquier navegador.
  const setPeriod = monthSelect($('period'));
  let roster = null, moved = [], rows = null, plan = null, state = [], busy = false, boot = null, undo = null, mode = 'calc', pickers = [], restoreAgreement = null, timer = null, autoFind = false, suggestedExcluded = [], fetching = false, waiting = null;
  const status = text => { $('status').textContent = text; };
  // Lleva la vista al paso que sigue, sin saltos si ya se ve.
  const reveal = el => { if (!el || el.hidden) return; const r = el.getBoundingClientRect(); if (r.top < 0 || r.top > innerHeight * 0.6) el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
  // «¿Qué sigue?»: al terminar una tarea aparece un recuadro con el paso siguiente como botón grande.
  const nextStep = (where, title, actions) => {
    host.querySelector('[data-bc-next]')?.remove();
    const box = node('div', null, 'mc-batch-next'); box.dataset.bcNext = ''; box.setAttribute('role', 'region'); box.setAttribute('aria-label', '¿Qué sigue?');
    box.append(node('p', title));
    const row = node('div', null, 'mc-batch-actions');
    for (const [label, fn, primary] of actions) { const b = node('button', label, 'button ' + (primary ? 'primary' : 'secondary')); b.type = 'button'; b.addEventListener('click', () => { box.remove(); fn(); }); row.append(b); }
    box.append(row); where.append(box); reveal(box);
  };
  const pickAnother = () => { const sel = $('agreement'); sel.value = ''; sel.dispatchEvent(new Event('input', { bubbles: true })); reveal(sel.closest('li')); sel.focus(); try { sel.showPicker?.(); } catch { /* sólo foco */ } };
  const controls = () => {
    $('load').disabled = busy; $('load').hidden = !rows; $('agreement').disabled = busy; $('period').disabled = busy; $('type').disabled = busy; $('excluded').disabled = busy; $('only').disabled = busy;
    $('undo').hidden = mode === 'calc'; $('calc-step').hidden = mode !== 'calc'; $('excluded-label').hidden = mode !== 'calc';
    $('undo-find').disabled = busy || !rows || !$('agreement').value;
    for (const tab of host.querySelectorAll('[data-bc-mode]')) { tab.setAttribute('aria-selected', String(tab.dataset.bcMode === mode)); tab.disabled = busy && tab.dataset.bcMode !== mode; }
    const count = kind => (undo ? undo.targets.filter(t => kind === 'confirm' ? t.command === 'confirm' : t.command !== 'confirm').reduce((n, t) => n + t.contractIds.length, 0) : 0), people = count('undo'), toConfirm = count('confirm'), ready = !busy && $('undo-reviewed').checked && $('undo-reason').value.trim().length >= 10;
    const toClose = undo ? undo.targets.filter(t => t.command === 'annul').reduce((n, t) => n + t.contractIds.length, 0) : 0;
    const shown = mode === 'annul' ? people : mode === 'close' ? toClose : toConfirm;
    $('undo-form').hidden = !shown; $('undo-go').hidden = mode !== 'annul' || !people; $('undo-confirm').hidden = mode !== 'confirm' || !toConfirm; $('undo-close').hidden = mode !== 'close' || !toClose;
    $('undo-close').textContent = 'Cerrar ' + toClose + (toClose === 1 ? ' persona' : ' personas'); $('undo-close').disabled = !ready || !toClose;
    $('undo-go').textContent = 'Anular ' + people + (people === 1 ? ' persona' : ' personas'); $('undo-confirm').textContent = confirmButtonLabel(toConfirm, undo?.summary?.others ?? null);
    $('undo-go').disabled = !ready || !people; $('undo-confirm').disabled = !ready || !toConfirm; $('undo-reason').disabled = busy; $('undo-reviewed').disabled = busy;
    $('plan').disabled = busy || !rows || !$('agreement').value; $('guide').disabled = busy;
    const pending = state.filter(s => s.state !== 'done').length;
    $('run').hidden = !plan || !plan.batches.length || !pending;
    $('run').disabled = busy;
    $('run').textContent = state.some(s => s.state === 'done' || s.state === 'failed') ? 'Seguir con ' + pending + (pending === 1 ? ' tanda' : ' tandas') : 'Calcular ' + pending + (pending === 1 ? ' tanda' : ' tandas');
    for (const p of pickers) p.paint();
  };
  const forgetUndo = () => { undo = null; $('undo-status').textContent = ''; $('undo-reason').value = ''; $('undo-reviewed').checked = false; $('undo-summary').hidden = true; $('undo-summary').replaceChildren(); $('undo-self').hidden = true; };
  const forget = () => { plan = null; state = []; forgetUndo(); $('list').replaceChildren(); $('notes').replaceChildren(); $('progress').hidden = true; $('total').hidden = true; $('confirm').hidden = true; $('reason').value = ''; delete $('reason').dataset.proposed; $('reviewed').checked = false; $('confirm-status').textContent = ''; controls(); };

  // Memoria del navegador: el formulario de esta pestaña (una recarga no lo borra) y, por convenio, los legajos que la
  // última vez no se liquidaron. Si el navegador no permite guardar, la tarjeta funciona igual, sin recordar.
  const MEM = 'mc-batch-calc:';
  const remember = (store, key, value) => { try { store.setItem(MEM + key, JSON.stringify(value)); } catch { /* sin memoria */ } };
  const recall = (store, key) => { try { return JSON.parse(store.getItem(MEM + key) ?? 'null'); } catch { return null; } };
  const saveForm = () => remember(sessionStorage, 'form', { period: $('period').value, type: $('type').value, agreement: $('agreement').value || restoreAgreement || '', excluded: $('excluded').value, only: $('only').value, mode });
  const monthName = period => { const [y, m] = String(period).split('-').map(Number); return y && m ? new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : String(period); };
  // Buscador de personas del convenio elegido: se escribe parte del apellido, del nombre o del legajo y se toca la
  // persona. Lo elegido queda a la vista con su nombre y se quita con la cruz. La lista de legajos sigue disponible
  // para pegar varios de una vez.
  function picker(name, label) {
    const area = $(name), find = $(name + '-find'), list = $(name + '-results'), chips = $(name + '-chips'), note = $(name + '-note');
    let found = [], active = -1;
    const people = () => (rows && $('agreement').value ? batchCalcPeople(rows, $('agreement').value) : []);
    const current = () => batchCalcLegajos(area.value).valid;
    const set = values => { area.value = values.join(', '); area.dispatchEvent(new Event('input', { bubbles: true })); };
    const close = () => { list.hidden = true; find.setAttribute('aria-expanded', 'false'); find.removeAttribute('aria-activedescendant'); active = -1; };
    const add = legajos => { const v = current(); set([...v, ...legajos.filter(l => !v.includes(l))]); find.value = ''; close(); find.focus(); };
    function highlight(next) {
      active = next; [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
      if (active >= 0 && list.children[active]) { find.setAttribute('aria-activedescendant', list.children[active].id); list.children[active].scrollIntoView({ block: 'nearest' }); }
    }
    function show() {
      const query = find.value.trim(), typed = batchCalcLegajos(query).valid;
      if (!query) { close(); return; }
      found = batchCalcSearch(people(), query, { skip: current() });
      const several = typed.length > 1 && /[\s,;]/u.test(query);
      list.replaceChildren(...(several ? [Object.assign(node('li', 'Agregar ' + typed.length + ' legajos: ' + typed.join(', '), 'mc-batch-result-all'), { id: area.dataset.pickId + '-all' })] : found.map((p, i) => {
        const li = node('li', null, 'mc-batch-result'); li.id = area.dataset.pickId + '-' + i; li.setAttribute('role', 'option');
        li.append(node('b', p.legajo), node('span', p.name || 'Sin nombre en el padrón'));
        li.addEventListener('pointerdown', e => { e.preventDefault(); add([p.legajo]); });
        return li;
      })));
      if (several) { list.firstChild.setAttribute('role', 'option'); list.firstChild.addEventListener('pointerdown', e => { e.preventDefault(); add(typed); }); found = [{ all: typed }]; }
      if (!found.length) list.append(node('li', 'Nadie con «' + query + '» en este convenio.', 'mc-batch-result-none'));
      list.hidden = false; find.setAttribute('aria-expanded', 'true'); highlight(found.length ? 0 : -1);
    }
    find.addEventListener('input', show);
    find.addEventListener('focus', () => { if (find.value.trim()) show(); });
    find.addEventListener('blur', () => setTimeout(close, 120));
    find.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' && found.length) { e.preventDefault(); if (list.hidden) show(); highlight(Math.min(found.length - 1, active + 1)); }
      else if (e.key === 'ArrowUp' && found.length) { e.preventDefault(); highlight(Math.max(0, active - 1)); }
      else if (e.key === 'Enter') { e.preventDefault(); const pick = found[active]; if (pick) add(pick.all ?? [pick.legajo]); }
      else if (e.key === 'Escape') { if (!list.hidden) { e.preventDefault(); close(); } }
      else if (e.key === 'Backspace' && !find.value) { const v = current(); if (v.length) set(v.slice(0, -1)); }
    });
    function paint() {
      const names = new Map(people().map(p => [p.legajo, p.name])), chosen = current(), ready = !!rows && !!$('agreement').value;
      chips.replaceChildren(...chosen.map(legajo => {
        const li = node('li', null, 'mc-batch-chip'), known = names.has(legajo); li.dataset.known = String(known || !ready);
        li.append(node('b', legajo), node('span', known ? names.get(legajo) : ready ? 'No está activo en este convenio' : ''));
        const out = node('button', '×'); out.type = 'button'; out.disabled = busy; out.setAttribute('aria-label', 'Quitar el legajo ' + legajo + ' de «' + label + '»');
        out.addEventListener('click', () => { set(current().filter(l => l !== legajo)); find.focus(); });
        li.append(out); return li;
      }));
      find.disabled = busy || !ready; area.disabled = busy;
      find.placeholder = !ready ? 'Primero elegí el convenio' : 'Buscá por apellido, nombre o legajo';
    }
    area.dataset.pickId = 'mc-bc-' + name + '-' + Math.random().toString(36).slice(2, 8);
    area.addEventListener('input', () => { note.textContent = ''; paint(); });
    return { paint, note: text => { note.textContent = text; } };
  }
  pickers = [picker('only', 'Solo estos legajos'), picker('excluded', 'No liquidar este mes')];
  const [, excludedPicker] = pickers;
  // Al elegir el convenio o el mes, «No liquidar» se recalcula para ese convenio: se proponen los que no se liquidaron la
  // última vez en él (para revisarlos) y, de lo agregado a mano, queda sólo lo que sigue activo en ese convenio.
  function offerExcluded() {
    const agreement = $('agreement').value; if (mode !== 'calc') return;
    const saved = agreement ? recall(localStorage, 'excluded:' + agreement) : null;
    const next = batchCalcExcludedSuggestion({ current: batchCalcLegajos($('excluded').value).valid, suggested: suggestedExcluded, saved: saved && typeof saved === 'object' ? saved : null, people: rows && agreement ? batchCalcPeople(rows, agreement) : null });
    $('excluded').value = next.legajos.join(', '); $('excluded').dispatchEvent(new Event('input', { bubbles: true }));
    suggestedExcluded = next.suggested; controls();
    if (next.suggested.length) excludedPicker.note('Son los que no se liquidaron en ' + monthName(next.period) + '. Quitá a quien este mes sí se liquida.');
  }
  // Ritmo: cuánto tardaron las tandas ya hechas (segundos por persona). Con eso, cuánto lleva y cuánto falta.
  function rate() { const done = state.filter(s => s.state === 'done' && s.seconds > 0); const people = done.reduce((n, s) => n + s.batch.people, 0); return people ? done.reduce((n, s) => n + s.seconds, 0) / people : null; }
  function runningText(s) { return 'Calculando · lleva ' + workElapsedText(Date.now() - (s.started || Date.now())).replace(/^hace /, ''); }
  function runningPeople() { const r = rate(), s = state.find(x => x.state === 'running'); if (!r || !s?.started) return 0; return s.batch.people * Math.min(0.95, (Date.now() - s.started) / 1000 / (r * s.batch.people)); }
  function pace() {
    const s = state.find(x => x.state === 'running'); if (!s) return '';
    const r = rate(), lasted = Date.now() - (s.started || Date.now()), left = state.filter(x => x.state !== 'done' && x.state !== 'failed').reduce((n, x) => n + x.batch.people, 0);
    const rest = r ? Math.max(0, r * left * 1000 - lasted) : null;
    return ' · esta tanda lleva ' + workElapsedText(lasted).replace(/^hace /, '') + (rest !== null ? ' · faltan unos ' + workDurationText(rest) : ' · cada tanda suele tardar de 1 a 5 min');
  }
  // Mientras calcula, el tiempo se actualiza cada segundo sin rearmar la lista (no se pierde el foco).
  function clock() {
    const s = state.find(x => x.state === 'running'); if (!s || !plan) return;
    const done = state.filter(x => x.state === 'done'), people = done.reduce((n, x) => n + x.batch.people, 0), share = plan.people ? Math.min(1, (people + runningPeople()) / plan.people) : 0;
    $('bar').style.setProperty('--mc-batch-progress', String(share)); $('bar').setAttribute('aria-valuenow', String(Math.round(share * 100)));
    $('count').textContent = 'Tanda ' + Math.min(done.length + 1, plan.batches.length) + ' de ' + plan.batches.length + ' · ' + people + ' de ' + plan.people + ' personas' + pace();
    const small = $('list').querySelector('[data-state=running] small'); if (small) small.textContent = runningText(s);
  }
  function paint() {
    const done = state.filter(s => s.state === 'done'), people = done.reduce((n, s) => n + s.batch.people, 0), failed = state.some(s => s.state === 'failed');
    const share = plan?.people ? Math.min(1, (people + runningPeople()) / plan.people) : 0;
    $('progress').hidden = !plan || !plan.batches.length;
    $('bar').style.setProperty('--mc-batch-progress', String(share)); $('bar').dataset.state = failed ? 'failed' : 'ok'; $('bar').setAttribute('aria-valuenow', String(Math.round(share * 100)));
    $('count').textContent = plan ? 'Tanda ' + Math.min(done.length + (busy ? 1 : 0), plan.batches.length) + ' de ' + plan.batches.length + ' · ' + people + ' de ' + plan.people + ' personas' + pace() : '';
    $('list').replaceChildren(...state.map(s => {
      const li = node('li', null, 'mc-batch-item'), text = node('p'); li.dataset.state = s.state;
      text.append(node('span', 'Tanda ' + s.batch.index + ' · ' + s.batch.people + ' personas · legajos ' + s.batch.firstLegajo + ' a ' + s.batch.lastLegajo));
      text.append(node('small', s.state === 'done' ? (s.confirmed ? 'Confirmada · neto ' : 'Lista en ' + s.seconds + ' s · neto ') + batchCalcMoney(s.totals.net) : s.state === 'running' ? runningText(s) : s.state === 'failed' ? s.error : 'En cola'));
      li.append(node('b', String(s.batch.index)), text);
      if (s.state === 'failed') { const again = node('button', 'Repetir esta tanda', 'button secondary'); again.type = 'button'; again.disabled = busy; again.addEventListener('click', () => run(s)); li.append(again); }
      return li;
    }));
    if (plan && done.length === plan.batches.length && done.length) {
      const sum = batchCalcSum(done.map(s => s.totals));
      $('total').replaceChildren(...[['Personas', String(sum.people)], ['Bruto', batchCalcMoney(sum.gross)], ['Descuentos', batchCalcMoney(sum.deduction)], ['Neto', batchCalcMoney(sum.net)]].map(([k, v]) => { const d = node('div'); d.append(node('dt', k), node('dd', v)); return d; }));
      $('total').hidden = false;
    } else $('total').hidden = true;
    const allDone = !!plan && done.length === plan.batches.length && done.length > 0, left = done.filter(s => !s.confirmed).length;
    const canConfirm = allDone && done.every(s => s.totals.runId && s.totals.resultSha256);
    $('confirm').hidden = !canConfirm;
    if (canConfirm) {
      if (!$('reason').dataset.proposed) { const sum = batchCalcSum(done.map(s => s.totals)); $('reason').value = batchCalcType(plan.liquidationType).reason + ' ' + plan.period + ' de ' + plan.agreement + ': ' + sum.people + ' personas, neto ' + batchCalcMoney(sum.net).replace('\u00a0', ' ') + '. Totales revisados.'; $('reason').dataset.proposed = '1'; }
      $('confirm-go').textContent = left ? 'Confirmar ' + left + (left === 1 ? ' tanda' : ' tandas') : 'Convenio confirmado';
      $('confirm-go').disabled = busy || !left || !$('reviewed').checked || $('reason').value.trim().length < 10;
      $('reason').disabled = busy || !left; $('reviewed').disabled = busy || !left;
    }
    controls();
  }
  async function confirmAll() {
    if (busy || !plan) return; const reason = $('reason').value.trim(); if (reason.length < 10 || !$('reviewed').checked) return;
    busy = true; paint();
    try {
      for (const item of state.filter(s => s.state === 'done' && !s.confirmed)) {
        $('confirm-status').textContent = 'Confirmando la tanda ' + item.batch.index + ' de ' + plan.batches.length + '…';
        try { await confirmRun(item, reason); item.confirmed = true; }
        catch (e) { item.confirmKey = crypto.randomUUID(); $('confirm-status').textContent = 'La tanda ' + item.batch.index + ' no se confirmó: ' + e.message + ' ' + (state.some(s => s.confirmed) ? 'Las anteriores quedaron confirmadas.' : ''); return; }
        paint();
      }
      $('confirm-status').textContent = 'Convenio confirmado: ' + plan.people + ' personas en ' + plan.batches.length + (plan.batches.length === 1 ? ' tanda.' : ' tandas.');
      document.dispatchEvent(new CustomEvent('mc:pending-refresh'));
    } finally { busy = false; paint(); }
  }
  async function load() {
    if (busy) return; busy = true; fetching = true; forget(); status('Trayendo el padrón propio…');
    try {
      roster = rosterRows(await getJson(ROSTER)); await periodRows();
      const options = fillAgreements(), keep = $('agreement').value, select = $('agreement');
      const restored = !!restoreAgreement && (options.some(o => o.agreement === restoreAgreement) || restoreAgreement === ALL && mode !== 'calc' && mode !== 'annul'); if (restored) select.value = restoreAgreement;
      syncAll(); if (keep === ALL && $('agreement').querySelector('option[value="' + ALL + '"]')) select.value = ALL;
      restoreAgreement = null;
      status(restored ? 'Se recuperó lo que estabas haciendo. Revisá y seguí.' : options.length ? 'Elegí el convenio.' : 'El padrón propio no tiene contratos activos.');
      if (restored) { autoFind = false; setTimeout(advance, 0); }
    } catch (e) { rows = null; roster = null; status(e.message); } finally {
      busy = false; fetching = false; controls();
      // Si mientras se traía el padrón pidieron otra tarea (un botón de «Tu próximo paso»), se abre ahora: antes se perdía y quedaba la tarea anterior.
      if (waiting) { const asked = waiting; waiting = null; openTask(...asked); }
    }
  }
  // Convenio real del mes: quien tiene una clasificación aprobada para el período va en ese convenio (como en el
  // cálculo), no en el del padrón. Se lee una vez por mes; si no se puede leer, se usa el padrón y se avisa al armar.
  const periodAgreements = new Map();
  async function periodRows() {
    const period = $('period').value; let overrides = periodAgreements.get(period);
    if (overrides === undefined && batchCalcPeriod(period)) {
      try { overrides = (await getJson(OWN_LIQ_DETAIL_ENDPOINT + '?' + new URLSearchParams({ resource: 'classifications', period })))?.rows ?? []; periodAgreements.set(period, overrides); }
      catch { overrides = null; }
    }
    const applied = batchCalcApplyPeriodAgreements(roster, overrides ?? []); rows = applied.rows; moved = overrides === null ? null : applied.moved;
  }
  function fillAgreements() {
    const options = batchCalcAgreements(rows), select = $('agreement'), keep = select.value;
    select.replaceChildren(node('option', options.length ? 'Elegí un convenio' : 'No hay contratos activos'), ...options.map(o => { const option = node('option', o.agreement + ' · ' + o.people + (o.people === 1 ? ' persona' : ' personas')); option.value = o.agreement; return option; }));
    select.firstChild.value = ''; if (options.some(o => o.agreement === keep)) select.value = keep;
    return options;
  }
  function arrange() {
    if (busy || !rows) return;
    try {
      const typed = batchCalcLegajos($('excluded').value);
      const just = batchCalcLegajos($('only').value);
      plan = batchCalcPlan(rows, { agreement: $('agreement').value, period: $('period').value, liquidationType: $('type').value, excluded: typed.valid, only: just.valid });
      if (!plan.only.length) remember(localStorage, 'excluded:' + plan.agreement, { legajos: plan.excluded, period: plan.period });
      state = plan.batches.map(batch => ({ batch, state: 'queued', key: crypto.randomUUID(), confirmKey: crypto.randomUUID(), confirmed: false, totals: null, seconds: 0, error: '' })); boot = null;
      const notes = [];
      if (plan.only.length) notes.push('Solo se calculan: ' + plan.only.join(', ') + '.');
      if (plan.onlyNotFound.length) notes.push('No están activos en este convenio (revisá el número): ' + plan.onlyNotFound.join(', ') + '.');
      if (just.invalid.length) notes.push('No son legajos y se ignoraron: ' + just.invalid.join(', ') + '.');
      if (plan.excluded.length) notes.push('No se liquidan este mes: ' + plan.excluded.join(', ') + '.');
      if (plan.excludedNotFound.length) notes.push('No están activos en este convenio (revisá el número): ' + plan.excludedNotFound.join(', ') + '.');
      if (typed.invalid.length) notes.push('No son legajos y se ignoraron: ' + typed.invalid.join(', ') + '.');
      if (moved === null) notes.push('No se pudo leer la clasificación del mes: se usa el convenio del padrón. Si alguien cambió de convenio este mes, el cálculo lo va a rechazar.');
      for (const m of moved ?? []) {
        if (m.from === plan.agreement) notes.push('El legajo ' + m.legajo + ' este mes va en ' + m.to + ' (clasificación del mes): no entra en este convenio.');
        if (m.to === plan.agreement) notes.push('El legajo ' + m.legajo + ' este mes entra en este convenio (clasificación del mes; en el padrón figura en ' + m.from + ').');
      }
      if (plan.notStarted.length) notes.push('Ingresan después de este mes y no se calculan: ' + plan.notStarted.join(', ') + '.');
      $('notes').replaceChildren(...notes.map(n => node('li', n)));
      status(plan.batches.length ? plan.people + ' personas en ' + plan.batches.length + (plan.batches.length === 1 ? ' tanda' : ' tandas') + '. Revisá y tocá «Calcular».' : 'No quedó ninguna persona para calcular en ese convenio.');
      paint();
    } catch (e) { forget(); status(e.message); }
  }
  async function run(only = null) {
    if (busy || !plan) return; busy = true;
    const queue = only ? [only] : state.filter(s => s.state !== 'done');
    try {
      timer ??= setInterval(clock, 1000);
      boot ??= await getJson(RUN + '?resource=bootstrap');
      for (const item of queue) {
        item.state = 'running'; item.error = ''; item.started = Date.now(); paint(); status('Calculando la tanda ' + item.batch.index + ' de ' + plan.batches.length + '. Podés seguir viendo esta pantalla; no la cierres.');
        const started = Date.now();
        try { item.totals = await calculate(item.batch, plan, boot, item.key); item.seconds = Math.round((Date.now() - started) / 1000); item.state = 'done'; }
        catch (e) {
          // Si el resultado de una tanda es demasiado grande para devolverlo entero, la tanda se parte en dos y se sigue sola.
          if (e.code === 'LIMIT' && item.batch.contractIds.length > 1) {
            const ids = item.batch.contractIds, half = Math.ceil(ids.length / 2), at = state.indexOf(item);
            const part = (list, n) => ({ ...item, state: 'queued', error: '', key: crypto.randomUUID(), confirmKey: crypto.randomUUID(), batch: { ...item.batch, index: item.batch.index + n, people: list.length, contractIds: list } });
            const a = part(ids.slice(0, half), ''), b = part(ids.slice(half), '·2');
            a.batch.index = String(item.batch.index) + 'a'; b.batch.index = String(item.batch.index) + 'b';
            state.splice(at, 1, a, b); queue.splice(queue.indexOf(item) + 1, 0, a, b); paint();
            status('La tanda ' + item.batch.index + ' era muy grande para devolverla entera: se partió en dos y sigue sola.'); continue;
          }
          item.state = 'failed'; item.error = e.message; if (!e.uncertain) item.key = crypto.randomUUID(); if (e.status === 409 || e.status === 422) boot = null; paint(); status('La tanda ' + item.batch.index + ' no se calculó: ' + e.message); return;
        }
        paint();
      }
      const left = state.filter(s => s.state !== 'done').length;
      status(left ? 'Quedan ' + left + (left === 1 ? ' tanda' : ' tandas') + ' por calcular.' : 'Convenio calculado. Revisá los totales y confirmalo acá abajo, o tanda por tanda en «Calcular».');
      if (!left) {
        // Lo calculado lo confirma otra persona: un enlace la deja en Confirmar, con mes, tipo y convenio ya elegidos y buscando solo.
        const link = location.origin + location.pathname + '?' + new URLSearchParams({ tarea: 'confirmar', periodo: $('period').value, tipo: $('type').value, convenio: $('agreement').value }) + '#calculo';
        nextStep($('calc-step'), 'Listo: ' + $('agreement').value + ' calculado. Ahora lo confirma otra persona: mandale el enlace y le abre la pantalla lista para confirmar.', [
          ['Copiar el enlace para quien confirma', () => { navigator.clipboard?.writeText(link).then(() => status('Enlace copiado. Pegalo en el chat o el correo de quien confirma.'), () => status('Copiá este enlace: ' + link)); }, true],
          ['Calcular otro convenio', pickAnother, false]]);
      }
      if (!left) document.dispatchEvent(new CustomEvent('mc:pending-refresh'));
    } catch (e) { status(e.message); } finally { clearInterval(timer); timer = null; busy = false; paint(); }
  }
  // Busca, de la corrida más nueva a la más vieja, el estado vigente de cada persona pedida.
  const findKey = () => [mode, $('period').value, $('type').value, $('agreement').value, $('only').value].join('|');
  let lastFind = null;
  async function findUndo() {
    if (busy || !rows) return; busy = true; forgetUndo(); controls(); const key = findKey();
    try {
      const wantedPlan = $('agreement').value === ALL ? planAll() : batchCalcPlan(rows, { agreement: $('agreement').value, period: $('period').value, liquidationType: $('type').value, only: batchCalcLegajos($('only').value).valid });
      const wanted = new Set(wantedPlan.batches.flatMap(b => b.contractIds)), seen = new Set(), targets = []; let blocked = 0, confirmed = 0, calculated = 0, own = 0;
      if (!wanted.size) { $('undo-status').textContent = 'No hay personas de ese convenio para buscar.'; return; }
      // Quiénes están en cada corrida no cambia nunca: se recuerda en este navegador y sólo se leen las corridas que
      // tienen a alguien de este convenio (o que todavía no se conocen). La primera búsqueda lee todo; las demás, poco.
      const known = recall(localStorage, 'runs') ?? {};
      const runs = batchCalcUndoRuns((await getJson(OWN_LIQ_DETAIL_ENDPOINT + '?resource=bootstrap')).runs, wantedPlan.period, wantedPlan.liquidationType)
        .filter(run => !Array.isArray(known[run.id]) || known[run.id].some(id => wanted.has(id)));
      $('undo-status').textContent = 'Leyendo las corridas del mes: 0 de ' + runs.length + '…';
      // Anular: cada corrida por separado (la más nueva no tapa a una confirmada anterior), con su propio botón.
      if (mode === 'annul') {
        const reads = [];
        await readRunsInOrder(runs, (run, detail, index) => {
          if (!Array.isArray(known[run.id])) { known[run.id] = detail.employees.map(e => e.contractId); remember(localStorage, 'runs', known); }
          reads.push({ run, employees: detail.employees });
          $('undo-status').textContent = 'Leyendo las corridas del mes: ' + (index + 1) + ' de ' + runs.length + '…';
        });
        const found = batchCalcAnnulGroups(reads, wanted);
        undo = { targets: [], groups: found.groups };
        const totals = await readTotals(found.groups.map(g => g.run.id));
        renderAnnulGroups(found.groups, totals, wantedPlan);
        $('undo-status').textContent = (found.groups.length ? 'En ' + monthName(wantedPlan.period) + ' hay ' + found.groups.length + (found.groups.length === 1 ? ' corrida' : ' corridas') + ' para anular: ' + found.confirmed + ' confirmadas y ' + found.calculated + ' calculadas sin confirmar, cada corrida por separado. Elegí cuál anular.' : 'No hay nada calculado ni confirmado que puedas anular para esas personas en ' + monthName(wantedPlan.period) + '.')
          + (found.both ? ' Ojo: ' + found.both + (found.both === 1 ? ' persona tiene' : ' personas tienen') + ' una liquidación confirmada y otra calculada en otra corrida: anulá sólo la que corresponde.' : '') + (found.blocked ? ' ' + found.blocked + ' no admiten cambios con tu cuenta o ya están cerradas.' : '');
        return;
      }
      await readRunsInOrder(runs, (run, detail, index) => {
        if (!Array.isArray(known[run.id])) { known[run.id] = detail.employees.map(e => e.contractId); const ids = Object.keys(known); for (const old of ids.slice(0, Math.max(0, ids.length - 400))) delete known[old]; remember(localStorage, 'runs', known); }
        if (seen.size === wanted.size) return false;
        const found = batchCalcUndoScan(detail.employees, wanted, seen);
        for (const command of ['confirm', 'annul', 'cancel']) if (found[command].length) targets.push({ run, command, contractIds: found[command] });
        blocked += found.blocked.length; confirmed += found.confirmed; calculated += found.calculated; own += found.cancel.filter(id => !found.confirm.includes(id)).length;
        $('undo-status').textContent = 'Leyendo las corridas del mes: ' + (index + 1) + ' de ' + runs.length + '. Encontradas ' + seen.size + ' de ' + wanted.size + ' personas…';
      });
      undo = { targets };
      // El motivo viene escrito: se toca sólo para agregar algo. Queda registrado con la decisión.
      const sum = command => targets.filter(t => command(t.command)).reduce((n, t) => n + t.contractIds.length, 0);
      const people = mode === 'confirm' ? sum(c => c === 'confirm') : mode === 'close' ? sum(c => c === 'annul') : sum(c => c !== 'confirm');
      if (people && !$('undo-reason').value.trim()) {
        const what = batchCalcType(wantedPlan.liquidationType).label.toLowerCase() + ' de ' + monthName(wantedPlan.period) + ' de ' + wantedPlan.agreement + ': ' + people + (people === 1 ? ' persona' : ' personas');
        $('undo-reason').value = (mode === 'confirm' ? 'Confirmación de la liquidación ' + what + ', revisada.' : mode === 'close' ? 'Cierre de la liquidación ' + what + ' confirmadas.' : 'Anulación de la liquidación ' + what + ', para corregir y volver a calcular.').slice(0, 500);
      }
      $('undo-status').textContent = (confirmed + calculated ? 'En ' + wantedPlan.period + ': ' + confirmed + ' confirmadas y ' + calculated + ' calculadas sin confirmar.' : 'No hay nada calculado vigente para esas personas en ' + wantedPlan.period + '.')
        + (own ? ' ' + own + ' las calculaste vos: las confirma otra persona, o las podés anular.' : '') + (blocked ? ' ' + blocked + ' no admiten cambios con tu cuenta o ya están cerradas.' : '');
      if (mode === 'close' && blocked) { const said = await closeBlockedText(wantedPlan, blocked, people); if (said) $('undo-status').textContent = said; }
      if (mode === 'confirm' && targets.some(t => t.command === 'confirm' || t.command === 'cancel')) { const found = $('undo-status').textContent; try { await showConfirmSummary(targets); } finally { $('undo-status').textContent = found; } }
    } catch (e) { undo = null; $('undo-status').textContent = e.message; } finally { lastFind = { key, at: Date.now() }; busy = false; controls(); }
  }
  // Al cerrar, «no admiten cambios» no le dice nada a nadie: se separa lo que ya está cerrado de lo que tiene que cerrar
  // otra persona (quien preparó una liquidación no la puede cerrar). Las cuentas salen del estado del mes (327/328).
  async function closeBlockedText(plan, blocked, people) {
    try {
      const month = await getJson(OWN_LIQ_DETAIL_ENDPOINT + '?' + new URLSearchParams({ resource: 'month', period: plan.period, liquidationType: plan.liquidationType }));
      const row = plan.agreement === ALL ? month : (month.agreements ?? []).find(a => a.agreement === plan.agreement);
      if (!row) return null;
      const closed = Math.min(blocked, row.closed ?? 0), other = Math.max(0, blocked - closed), mes = monthName(plan.period);
      const parts = [];
      if (people) parts.push('Podés cerrar ' + people + (people === 1 ? ' persona' : ' personas') + ' ahora.');
      if (closed) parts.push((closed === 1 ? '1 persona ya está cerrada' : closed + ' personas ya están cerradas') + ' en ' + mes + '.');
      if (other) parts.push((other === 1 ? 'A 1 persona la tiene' : 'A ' + other + ' personas las tiene') + ' que cerrar otra persona, porque las preparaste vos. Pedile que entre a Liquidaciones y apriete «Cerrar ' + other + (other === 1 ? ' persona' : ' personas') + '».');
      if (!people && !other) parts.push('No falta cerrar nada.');
      return parts.join(' ');
    } catch { return null; }
  }
  // Antes de confirmar: el mismo resumen que en «Calcular» (personas, bruto, descuentos y neto), cuándo se calculó, quién
  // (vos u otra persona) y el detalle por persona. Los totales salen de lo guardado en cada corrida (lectura del mismo
  // intento); si alguna no se puede leer, se dice y el botón no muestra un neto incompleto.
  async function showConfirmSummary(targets) {
    const { keys, totals } = await readTotals(targets.filter(t => t.command === 'confirm' || t.command === 'cancel').map(t => t.run.id));
    const withDates = targets.map(t => ({ ...t, run: { ...t.run, createdAt: keys.get(t.run.id)?.createdAt ?? t.run.createdAt } }));
    paintConfirmSummary(withDates, totals);
  }
  // Totales guardados de cada corrida (bruto, descuentos y neto por persona), leídos con la referencia de su intento.
  async function readTotals(ids) {
    const keys = new Map(); const totals = new Map();
    try { for (const r of (await getJson(RUN + '?resource=bootstrap&contractVersion=2')).runs ?? []) keys.set(r.id, r); } catch { /* sin claves: sin totales */ }
    const runs = [...new Set(ids)];
    // Sólo los totales por persona (bruto, descuentos, neto), de dos corridas a la vez: el servidor lee y verifica el
    // resultado guardado y responde unos KB por corrida (antes se bajaba el resultado entero, decenas de MB).
    let done = 0; const queue = [...runs];
    const worker = async () => { for (let id = queue.shift(); id; id = queue.shift()) {
      try { const list = (await getJson(OWN_LIQ_DETAIL_ENDPOINT + '?' + new URLSearchParams({ resource: 'totals', id })))?.employeeTotals; if (Array.isArray(list)) totals.set(id, list); }
      catch { /* esa corrida queda sin totales */ }
      done += 1; $('undo-status').textContent = 'Leyendo los totales calculados: ' + done + ' de ' + runs.length + ' corridas…';
    } };
    $('undo-status').textContent = 'Leyendo los totales calculados: 0 de ' + runs.length + ' corridas…';
    await Promise.all([worker(), worker()]);
    return { keys, totals };
  }
  // Anular: una tarjeta por corrida y estado, con fecha y hora, quién la calculó, Confirmada / Calculada sin confirmar,
  // personas y neto, su motivo y su propio botón «Anular esta». Nunca se juntan confirmadas y calculadas en un botón.
  function renderAnnulGroups(groups, { keys, totals }, wantedPlan) {
    const box = $('undo-summary'); box.replaceChildren(); box.hidden = !groups.length;
    for (const group of groups) {
      const when = dateTimeEs(keys.get(group.run.id)?.createdAt ?? group.run.createdAt), confirmed = group.state === 'confirmed';
      const part = confirmSummary([{ ...group, command: 'confirm' }], totals, rows ?? []).others, count = group.contractIds.length;
      const card = node('article', null, 'mc-batch-run ' + (confirmed ? 'is-confirmed' : 'is-calculated')); card.dataset.bcAnnulGroup = group.state;
      card.append(node('h5', (confirmed ? 'Confirmada' : 'Calculada sin confirmar') + (when ? ' · ' + when : '')));
      const who = confirmed ? 'ya confirmada por otra persona' : group.who === 'vos' ? 'la calculaste vos' : group.who === 'varias' ? 'la calcularon vos y otra persona' : 'la calculó otra persona';
      card.append(node('p', count + (count === 1 ? ' persona' : ' personas') + (part.missing === 0 && part.rows.length === count ? ' · neto ' + batchCalcMoney(part.total.net) : ' · neto no disponible') + ' · ' + who + '.', 'mc-batch-run-facts'));
      const reason = node('textarea'); reason.rows = 2; reason.maxLength = 500; reason.dataset.mcReason = 'module';
      reason.value = ('Anulación de la liquidación ' + (confirmed ? 'confirmada' : 'calculada') + (when ? ' del ' + when : '') + ' (' + batchCalcType(wantedPlan.liquidationType).label.toLowerCase() + ' de ' + monthName(wantedPlan.period) + ' de ' + wantedPlan.agreement + ', ' + count + (count === 1 ? ' persona' : ' personas') + '), para corregir y volver a calcular.').slice(0, 500);
      const label = node('label', 'Motivo'); label.append(reason);
      const check = node('label', null, 'mc-batch-check'), box2 = node('input'); box2.type = 'checkbox'; check.append(box2, ' Revisé a quiénes alcanza esta corrida');
      const go = node('button', 'Anular esta (' + count + (count === 1 ? ' persona' : ' personas') + ')', 'button danger'); go.type = 'button'; go.dataset.bcAnnulOne = '';
      const paintGo = () => { go.disabled = busy || reason.value.trim().length < 10 || !box2.checked; }; reason.addEventListener('input', paintGo); box2.addEventListener('change', paintGo); paintGo();
      go.addEventListener('click', async () => {
        if (go.disabled) return; busy = true; controls(); go.disabled = true;
        const what = 'la liquidación ' + (confirmed ? 'confirmada' : 'calculada') + (when ? ' del ' + when : '');
        try {
          $('undo-status').textContent = 'Anulando ' + what + '. No cierres ni cambies de pantalla.';
          const people = await undoRun(group.run, group.command, group.contractIds, reason.value.trim());
          card.remove(); undo.groups = undo.groups.filter(g => g !== group); if (!box.childElementCount) box.hidden = true;
          $('undo-status').textContent = 'Listo: se anuló ' + what + ' (' + people + (people === 1 ? ' persona' : ' personas') + '). Para corregirla, volvé a «Calcular».';
          ackDone('Listo: se anuló ' + what + ' (' + people + (people === 1 ? ' persona' : ' personas') + ').', 'Se conservan el resultado y el historial. Para corregirla, volvé a «Calcular».');
          document.dispatchEvent(new CustomEvent('mc:pending-refresh'));
        } catch (e) { $('undo-status').textContent = 'No se anuló ' + what + ': ' + e.message; ackFailed(e, 'anular ' + what + '.'); }
        finally { busy = false; controls(); paintGo(); }
      });
      card.append(label, check, go); box.append(card);
    }
    // Varias corridas del mismo convenio y todas en el mismo estado: un solo tilde y un solo botón las anula todas.
    if (groups.length > 1 && new Set(groups.map(g => g.state)).size === 1) {
      const people = groups.reduce((n, g) => n + g.contractIds.length, 0), confirmed = groups[0].state === 'confirmed';
      const all = node('article', null, 'mc-batch-run is-all'); all.dataset.bcAnnulAllCard = '';
      all.append(node('h5', 'Anular todo junto: ' + groups.length + ' corridas · ' + people + ' personas'), node('p', 'Son todas las liquidaciones ' + (confirmed ? 'confirmadas' : 'calculadas sin confirmar') + ' de ' + wantedPlan.agreement + ' en ' + monthName(wantedPlan.period) + '. Si querés anular sólo una, usá su botón más abajo.', 'mc-batch-run-facts'));
      const check = node('label', null, 'mc-batch-check'), tick = node('input'); tick.type = 'checkbox'; check.append(tick, ' Revisé a quiénes alcanzan estas corridas');
      const go = node('button', 'Anular las ' + groups.length + ' (' + people + ' personas)', 'button danger'); go.type = 'button'; go.dataset.bcAnnulAll = '';
      const paint = () => { go.disabled = busy || !tick.checked; }; tick.addEventListener('change', paint); paint();
      go.addEventListener('click', async () => {
        if (go.disabled) return; busy = true; controls(); go.disabled = true; let done = 0, runs = 0;
        try {
          for (const group of [...undo.groups]) {
            const when = dateTimeEs(keys.get(group.run.id)?.createdAt ?? group.run.createdAt), count = group.contractIds.length;
            $('undo-status').textContent = 'Anulando ' + (runs + 1) + ' de ' + groups.length + '. No cierres ni cambies de pantalla.';
            done += await undoRun(group.run, group.command, group.contractIds, ('Anulación de la liquidación ' + (confirmed ? 'confirmada' : 'calculada') + (when ? ' del ' + when : '') + ' (' + batchCalcType(wantedPlan.liquidationType).label.toLowerCase() + ' de ' + monthName(wantedPlan.period) + ' de ' + wantedPlan.agreement + ', ' + count + (count === 1 ? ' persona' : ' personas') + '), para corregir y volver a calcular.').slice(0, 500));
            runs++; undo.groups = undo.groups.filter(g => g !== group);
          }
          box.replaceChildren(); box.hidden = true;
          $('undo-status').textContent = 'Listo: se anularon ' + runs + ' corridas (' + done + ' personas). Para corregirlas, volvé a «Calcular».';
          ackDone('Listo: se anularon las ' + runs + ' corridas (' + done + ' personas).', 'No queda nada más para anular de este convenio. Se conservan el resultado y el historial.');
          document.dispatchEvent(new CustomEvent('mc:pending-refresh'));
        } catch (e) { $('undo-status').textContent = 'Se anularon ' + runs + ' de ' + groups.length + ' corridas y la siguiente falló: ' + e.message + ' Tocá «Buscar lo calculado» para ver lo que queda.'; ackFailed(e, 'anular todas las corridas.'); }
        finally { busy = false; controls(); paint(); }
      });
      all.append(check, go); box.prepend(all);
    }
  }
  function paintConfirmSummary(withDates, totals) {
    const summary = confirmSummary(withDates, totals, rows ?? []); undo.summary = summary;
    const box = $('undo-summary'), part = summary.others.count ? summary.others : summary.mine;
    const dl = node('dl', null, 'mc-batch-total'); dl.append(...[['Personas', String(part.count)], ['Bruto', batchCalcMoney(part.total.gross)], ['Descuentos', batchCalcMoney(part.total.deduction)], ['Neto', batchCalcMoney(part.total.net)]].map(([k, v]) => { const d = node('div'); d.append(node('dt', k), node('dd', v)); return d; }));
    const when = node('p', [calculatedWhen(part), summary.others.count ? 'lo calculó otra persona' : 'lo calculaste vos'].filter(Boolean).join(' · ') + '.', 'mc-batch-when');
    const parts = [dl, when];
    if (part.missing) parts.push(node('p', 'No se pudieron leer los totales de ' + part.missing + (part.missing === 1 ? ' persona' : ' personas') + ': revisalos en «Calcular» antes de confirmar.', 'mc-batch-warn'));
    if (part.rows.length) {
      const box2 = node('details', null, 'mc-batch-people'); box2.append(node('summary', 'Ver por persona (' + part.rows.length + ')'));
      const table = node('table'); const head = node('tr'); for (const h of ['Legajo', 'Nombre', 'Bruto', 'Descuentos', 'Neto']) head.append(node('th', h)); const thead = node('thead'); thead.append(head);
      const body = node('tbody'); for (const r of part.rows) { const tr = node('tr'); tr.append(node('td', r.legajo), node('td', r.name), node('td', batchCalcMoney(r.gross)), node('td', batchCalcMoney(r.deduction)), node('td', batchCalcMoney(r.net))); body.append(tr); }
      table.append(thead, body); const wrap = node('div', null, 'mc-batch-table'); wrap.append(table); box2.append(wrap); parts.push(box2);
    }
    box.replaceChildren(...parts); box.hidden = false;
    // Quien calculó no confirma lo propio: se lo decimos claro y dónde le aparece a la otra persona.
    $('undo-self').hidden = !summary.mine.count;
    $('undo-self').textContent = summary.mine.count ? (summary.others.count ? summary.mine.count + (summary.mine.count === 1 ? ' persona la calculaste vos' : ' personas las calculaste vos') + ': esas' : 'Esto lo calculaste vos: lo') + ' confirma otra persona con permiso para aprobar. Le aparece en su bandeja «Pendientes de aprobación», en Liquidaciones › Resumen.' : '';
  }
  async function undoAll(kind) {
    if (busy || !undo) return; const mine = undo.targets.filter(t => kind === 'confirm' ? t.command === 'confirm' : t.command !== 'confirm'), verb = kind === 'confirm' ? ['Confirmando', 'confirmaron', 'confirmada', 'confirmadas'] : ['Anulando', 'anularon', 'anulada', 'anuladas']; const reason = $('undo-reason').value.trim(); if (reason.length < 10 || !$('undo-reviewed').checked) return;
    busy = true; controls(); let people = 0;
    try {
      for (const [index, target] of mine.entries()) {
        $('undo-status').textContent = verb[0] + ': corrida ' + (index + 1) + ' de ' + mine.length + '. No cierres ni cambies de pantalla.';
        try { people += await undoRun(target.run, target.command, target.contractIds, reason); }
        catch (e) { const done = new Set(mine.slice(0, index)); undo = { targets: undo.targets.filter(t => !done.has(t)) }; $('undo-status').textContent = 'Se ' + verb[1] + ' ' + people + ' personas y después falló: ' + e.message + ' Tocá el botón otra vez para seguir.'; return; }
      }
      undo = null; $('undo-reason').value = ''; $('undo-reviewed').checked = false;
      $('undo-status').textContent = 'Listo: ' + people + ' ' + (people === 1 ? 'persona ' + verb[2] : 'personas ' + verb[3]) + '.' + (kind === 'confirm' ? '' : ' Para corregirlas, volvé a «Calcular».');
      document.dispatchEvent(new CustomEvent('mc:pending-refresh'));
      if (kind === 'confirm') nextStep($('undo'), 'Listo: ' + ($('agreement').value === ALL ? 'el mes' : $('agreement').value) + ' confirmado. ¿Qué sigue?', $('agreement').value === ALL ? [['Cerrar el mes entero', () => setMode('close'), true]] : [['Confirmar otro convenio', pickAnother, true], ['Cerrar este convenio', () => setMode('close'), false]]);
      else nextStep($('undo'), 'Listo. Para corregirlo, volvé a calcular este convenio.', [['Ir a Calcular', () => setMode('calc'), true]]);
    } finally { busy = false; controls(); }
  }
  // Cerrar: corrida por corrida, sólo las que tienen personas confirmadas vigentes.
  async function closeAll() {
    if (busy || !undo) return; const reason = $('undo-reason').value.trim(); if (reason.length < 10 || !$('undo-reviewed').checked) return;
    const runs = [...new Map(undo.targets.filter(t => t.command === 'annul').map(t => [t.run.id, t.run])).values()];
    busy = true; controls(); let people = 0;
    try {
      const total = undo.targets.filter(t => t.command === 'annul').reduce((n, t) => n + t.contractIds.length, 0);
      for (const [index, run] of runs.entries()) {
        const step = 'Cerrando ' + (index + 1) + ' de ' + runs.length + (runs.length === 1 ? ' parte' : ' partes') + ' · ' + people + ' de ' + total + ' personas cerradas. ';
        $('undo-status').textContent = step + 'Cada parte tarda de 1 a 3 minutos. No cierres esta pantalla.';
        try { people += await closeRun(run, $('period').value, $('type').value, reason, () => { $('undo-status').textContent = step + 'El servidor todavía está guardando esta parte; esperá, se verifica solo.'; }); }
        catch (e) { const done = new Set(runs.slice(0, index).map(r => r.id)); undo = { targets: undo.targets.filter(t => !done.has(t.run.id)) }; $('undo-status').textContent = 'Quedaron cerradas ' + people + ' de ' + total + ' personas. La parte ' + (index + 1) + ' no se cerró: ' + e.message + ' Tocá «Cerrar» para seguir con lo que falta; lo ya cerrado no se repite.'; return; }
      }
      undo = null; $('undo-reason').value = ''; $('undo-reviewed').checked = false;
      $('undo-status').textContent = 'Listo: ' + people + (people === 1 ? ' persona cerrada.' : ' personas cerradas.') + ' Ya se pueden emitir recibos, banco y reportes del mes.';
      document.dispatchEvent(new CustomEvent('mc:pending-refresh'));
    } finally { busy = false; controls(); }
  }
  $('undo-close').addEventListener('click', closeAll);
  // La búsqueda arranca sola al elegir el convenio; si la persona toca «Buscar» antes, la automática ya no corre (y la
  // automática no repite una búsqueda igual recién hecha), así nunca pisa lo que se está decidiendo sobre la anterior.
  $('undo-find').addEventListener('click', () => { clearTimeout(advanceTimer); findUndo(); }); $('undo-go').addEventListener('click', () => undoAll('undo')); $('undo-confirm').addEventListener('click', () => undoAll('confirm')); $('undo-reviewed').addEventListener('change', controls); $('undo-reason').addEventListener('input', controls);
  $('confirm-go').addEventListener('click', confirmAll); $('reviewed').addEventListener('change', paint); $('reason').addEventListener('input', paint);
  $('load').addEventListener('click', load); $('plan').addEventListener('click', arrange); $('run').addEventListener('click', () => run());
  for (const name of ['agreement', 'period', 'type', 'excluded', 'only']) $(name).addEventListener('input', () => { saveForm(); if (busy) return; if (undo) forgetUndo(); if (plan) { forget(); status('Cambió el pedido. Tocá «Armar tandas» de nuevo.'); } else controls(); });
  // Recorrido guiado de la tarjeta, para quien la usa por primera vez: muestra cada parte en el orden en que se trabaja,
  // abre la pestaña que corresponde y no cambia ningún dato. Usa el recorrido general de MuniControl si está cargado.
  const q = sel => host.querySelector(sel);
  const guideSteps = () => [
    [q('[data-bc-mode="calc"]').parentElement, 'Cuatro tareas, una por pestaña', 'Calcular, Confirmar, Anular y Cerrar. Cada una muestra sólo sus pasos. El mes se trabaja en ese orden, convenio por convenio.', () => setMode('calc')],
    [q('[data-bc-period]').closest('label') || q('[data-bc-period]'), 'El mes', 'Elegí el mes que vas a liquidar. Por defecto es el mes actual.'],
    [q('[data-bc-type]').closest('label') || q('[data-bc-type]'), 'El tipo', 'Mensual para el sueldo del mes. Segunda liquidación para bonos y premios. Aguinaldo en junio y diciembre.'],
    [q('[data-bc-agreement]').closest('label') || q('[data-bc-agreement]'), 'El convenio', 'Tocá la lista y elegí el convenio. Al lado ves cuántas personas tiene. Se carga sola la primera vez.'],
    [q('[data-bc-excluded-label]'), 'Quién no se liquida', 'Escribí parte del apellido o del legajo y tocá a la persona. Queda como etiqueta con su nombre; la cruz la saca. La pantalla te propone los de la última vez.', () => setMode('calc')],
    [q('[data-bc-only-label]'), 'Sólo algunos (opcional)', 'Dejalo vacío para liquidar todo el convenio. Usalo para corregir a pocas personas sin tocar al resto.'],
    [q('[data-bc-calc-step]'), 'Calcular', '«Armar tandas» divide el convenio en grupos de 80 y te muestra la lista. Después «Calcular». Podés seguir trabajando en otra ventana mientras calcula.'],
    [q('[data-bc-mode="confirm"]'), 'Confirmar', 'Cuando el total está bien, en esta pestaña tocás «Buscar lo calculado» y confirmás a todo el convenio de una vez. El motivo viene escrito.', () => setMode('confirm')],
    [q('[data-bc-undo-find]'), 'Buscar y decidir', 'El botón busca lo que está calculado o confirmado de ese convenio y te dice cuántas personas. Revisá el número, tildá la casilla y tocá el botón con la cantidad.'],
    [q('[data-bc-mode="annul"]'), '¿Algo salió mal?', '«Anular» deshace lo confirmado para corregirlo. Después volvés a «Calcular». Nada se pierde: queda registrado.', () => setMode('annul')],
    [q('[data-bc-mode="close"]'), 'Cerrar el mes', 'Con todo confirmado, «Cerrar» deja fijo el mes del convenio. Recién ahí se emiten recibos, reportes y el archivo del banco.', () => setMode('close')],
    [q('[data-bc-guide]'), 'Listo', 'Podés volver a ver este recorrido cuando quieras con este botón. Ante cualquier mensaje, la pantalla te dice qué falta y dónde resolverlo.', () => setMode('calc')],
  ];
  $('guide').addEventListener('click', () => {
    if (busy) return;
    if (window.MuniControlGuide && typeof window.MuniControlGuide.start === 'function') window.MuniControlGuide.start(guideSteps());
    else host.scrollIntoView({ block: 'start' });
  });
  // Paso a paso sin tocar más botones: al elegir el convenio (o cambiar mes o tipo con un convenio elegido) la tarjeta
  // avanza sola: en Calcular arma las tandas y deja a la vista «Calcular N tandas»; en Confirmar, Anular y Cerrar busca
  // sola lo que hay para hacer y baja hasta ahí. Lo que cambia datos sigue pidiendo el toque de la persona.
  // Todos los convenios del padrón en un solo pedido: las personas de cada uno, sin tandas (Confirmar y Cerrar leen por corrida).
  function planAll() {
    const ids = [], period = $('period').value, liquidationType = $('type').value;
    for (const o of batchCalcAgreements(rows)) { try { ids.push(...batchCalcPlan(rows, { agreement: o.agreement, period, liquidationType }).batches.flatMap(b => b.contractIds)); } catch { /* convenio sin personas para ese mes */ } }
    return { agreement: 'todos los convenios', period, liquidationType, people: ids.length, batches: [{ index: 1, people: ids.length, contractIds: ids }] };
  }
  // La opción «Todos los convenios» existe sólo en Confirmar y Cerrar; en Calcular y Anular se elige convenio por convenio.
  function syncAll() {
    const select = $('agreement'); let opt = select.querySelector('option[value="' + ALL + '"]'); const want = !!rows && (mode === 'confirm' || mode === 'close');
    if (want && !opt) { opt = node('option', '★ Todos los convenios (el mes entero de una vez)'); opt.value = ALL; select.firstChild.after(opt); }
    if (!want && opt) { if (select.value === ALL) select.value = ''; opt.remove(); }
    if (want && !select.value) select.value = ALL;
    $('only-label').hidden = select.value === ALL;
  }
  let loading = false;
  const advance = () => {
    if (busy) return;
    if (!rows) { if (!loading && mode !== 'calc') { loading = true; load().then(() => { loading = false; if (rows) advance(); }); } return; }
    syncAll(); if (!$('agreement').value) return;
    // Si ya hay tandas armadas (o calculándose, o calculadas) para este pedido, no se rearman: se perdería lo hecho.
    if (mode === 'calc') { if (!plan) arrange(); if (plan?.batches.length) reveal($('calc-step')); }
    else { reveal($('undo')); if (!(lastFind && lastFind.key === findKey() && Date.now() - lastFind.at < 5000)) findUndo(); }
  };
  let advanceTimer = null; const advanceSoon = () => { clearTimeout(advanceTimer); advanceTimer = setTimeout(advance, 250); };
  // Otro mes, otra clasificación: se vuelve a repartir a la gente por el convenio real de ese mes.
  $('period').addEventListener('change', async () => { if (!roster || busy) return; const before = $('agreement').value; await periodRows(); fillAgreements(); syncAll(); if (before === ALL && $('agreement').querySelector('option[value="' + ALL + '"]')) $('agreement').value = ALL; controls(); });
  $('agreement').addEventListener('change', () => { offerExcluded(); saveForm(); advanceSoon(); });
  // El mes y el tipo elegidos se conservan al pasar entre Calcular, Confirmar, Anular y Cerrar, y al volver a la pantalla.
  $('period').addEventListener('change', () => { offerExcluded(); saveForm(); advanceSoon(); }); $('type').addEventListener('change', () => { saveForm(); advanceSoon(); });
  // Una decisión en curso no se corta por cerrar la pestaña sin querer.
  addEventListener('beforeunload', event => { if (busy) { event.preventDefault(); event.returnValue = ''; } });
  // El padrón se trae al primer toque sobre la lista de convenios: nada se lee al abrir la pantalla.
  const firstLoad = () => { if (!rows && !busy) load(); };
  $('agreement').addEventListener('pointerdown', firstLoad); $('agreement').addEventListener('focus', firstLoad);
  const HELP = {
    calc: ['Quiénes', 'Opcional. Vacío: todo el convenio.'],
    confirm: ['A quiénes confirmar', 'Opcional. Vacío: todo lo calculado del convenio en ese mes.'],
    annul: ['A quiénes anular', 'Opcional. Vacío: todo el convenio en ese mes. Para una sola persona, escribí su legajo.'],
    close: ['A quiénes cerrar', 'Opcional. Vacío: todo lo confirmado del convenio en ese mes.'],
  };
  function setMode(next) {
    if (busy || next === mode) return; mode = next; forgetUndo();
    $('who-title').textContent = HELP[mode][0]; $('only-help').textContent = HELP[mode][1];
    $('undo-title').textContent = { confirm: 'Buscar lo calculado y confirmarlo', annul: 'Buscar lo calculado y anularlo', close: 'Buscar lo confirmado y cerrarlo' }[mode] ?? '';
    $('undo-help').textContent = { confirm: 'Busca lo calculado sin confirmar, lo haya calculado quien sea. Después lo confirmás todo junto con un motivo.', annul: 'Busca lo confirmado o calculado del mes para esas personas. Después lo anulás todo junto con un motivo. No se borra nada: queda registrado quién anuló y por qué.', close: 'Busca lo confirmado del mes y lo cierra corrida por corrida. Después del cierre se emiten recibos, banco y reportes; para cambiar algo cerrado primero hay que reabrirlo.' }[mode] ?? '';
    $('reopen').hidden = mode !== 'close';
    host.querySelector('[data-bc-next]')?.remove();
    if (rows) syncAll();
    status(''); controls(); saveForm(); advanceSoon();
  }
  // Reabrir vive en «Cerrar liquidación», con su revisión por grupo completo. Desde acá se llega con el mes y el tipo ya elegidos.
  // «Reabrir algo ya cerrado»: se escribe el legajo a corregir, aparece su tanda y se reabre esa tanda sola (330).
  $('reopen').addEventListener('click', () => { const box = host.querySelector('[data-bc-reopen-box]'); box.hidden = !box.hidden; if (!box.hidden) box.querySelector('[data-bc-reopen-legajo]').focus(); });
  host.querySelector('[data-bc-reopen-find]').addEventListener('click', async () => {
    const box = host.querySelector('[data-bc-reopen-box]'), out = box.querySelector('[data-bc-reopen-out]'), say = (t, s = '') => { out.textContent = t; out.dataset.state = s; };
    const legajos = box.querySelector('[data-bc-reopen-legajo]').value.split(/[^0-9]+/).filter(Boolean), period = $('period').value, liquidationType = $('type').value;
    box.querySelector('[data-bc-reopen-list]').replaceChildren();
    if (!legajos.length) return say('Escribí el legajo de la persona a corregir.', 'warning');
    say('Buscando su tanda…');
    try {
      const r = await fetch('/api/internal-own-payroll-receipts?' + new URLSearchParams({ resource: 'month', period }), { credentials: 'same-origin', cache: 'no-store' });
      const j = await r.json().catch(() => null); if (!r.ok || j?.ok !== true) throw Error(r.status === 401 ? 'La sesión venció. Volvé a ingresar.' : 'No se pudieron leer las tandas cerradas.');
      const groups = (j.data.closes ?? []).filter(c => c.type === liquidationType && c.employees.some(e => legajos.includes(String(e.employeeNumber))));
      if (!groups.length) return say('Ese legajo no está en ninguna tanda cerrada de ' + period + '.', 'warning');
      say(groups.length === 1 ? 'Está en esta tanda. Al reabrirla, todas sus personas vuelven a «confirmadas»: corregís lo que haga falta y se cierra de nuevo con «Cerrar».' : 'Están en estas ' + groups.length + ' tandas. Al reabrirlas, sus personas vuelven a «confirmadas».');
      for (const g of groups) {
        const nums = g.employees.map(e => Number(e.employeeNumber)).sort((a, b) => a - b), who = g.employees.filter(e => legajos.includes(String(e.employeeNumber))).map(e => e.employeeNumber);
        const row = document.createElement('div'); row.className = 'mc-batch-reopen-row';
        const text = document.createElement('p'); text.textContent = 'Tanda de ' + g.employeeCount + ' personas · legajos ' + nums[0] + ' a ' + nums.at(-1) + ' · incluye ' + who.join(', ');
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'button primary'; btn.textContent = 'Reabrir esta tanda (' + g.employeeCount + ' personas)';
        btn.addEventListener('click', async () => {
          const reason = box.querySelector('[data-bc-reopen-reason]').value.trim();
          if (reason.length < 10) return say('Escribí el motivo (por qué se corrige), al menos 10 letras.', 'warning');
          btn.disabled = true; say('Reabriendo la tanda… tarda unos 2 o 3 minutos: no cierres esta pantalla.');
          try { const n = await reopenGroup(g.id, period, liquidationType, reason); btn.textContent = '✔ Reabierta'; say('✔ Listo: la tanda quedó reabierta (' + n + ' personas). Ahora corregí y volvé a cerrar.', 'done'); ackDone('Tanda reabierta', n + ' personas vuelven a confirmadas'); window.dispatchEvent(new CustomEvent('mc:pending-refresh')); }
          catch (e) { btn.disabled = false; say(e.message, e.wait ? 'warning' : 'error'); }
        });
        row.append(text, btn); box.querySelector('[data-bc-reopen-list]').append(row);
      }
    } catch (e) { say(e.message, 'error'); }
  });
  for (const tab of host.querySelectorAll('[data-bc-mode]')) tab.addEventListener('click', () => setMode(tab.dataset.bcMode));
  // Mes con el que abre: hasta el día 20 el anterior; si ya hay cálculos de un mes más nuevo, ése (es el que se está
  // trabajando). Lo elegido a mano, lo recuperado de una recarga o lo que trae un enlace manda.
  let periodTouched = false; $('period').addEventListener('input', () => { periodTouched = true; });
  setPeriod(batchCalcDefaultPeriod(new Date()));
  status('Elegí el mes y el convenio.');
  // Después de una recarga, la tarjeta vuelve como estaba: mismo mes, tipo, convenio y legajos elegidos.
  // Si se llega por un enlace con tarea, manda el enlace: lo guardado no se recupera (podía dejar «Cerrar» cuando el enlace decía «Confirmar»).
  const saved = recall(sessionStorage, 'form'), link = new URLSearchParams(location.search), linkTask = { confirmar: 'confirm', anular: 'annul', cerrar: 'close', calcular: 'calc' }[link.get('tarea')];
  if (saved && typeof saved === 'object' && !(linkTask && validPeriod(link.get('periodo')))) {
    if (validPeriod(saved.period)) setPeriod(saved.period);
    if (BATCH_CALC_TYPES.some(t => t.value === saved.type)) $('type').value = saved.type;
    if (typeof saved.excluded === 'string') $('excluded').value = saved.excluded.slice(0, 5000);
    if (typeof saved.only === 'string') $('only').value = saved.only.slice(0, 5000);
    if (HELP[saved.mode]) setMode(saved.mode);
    if (typeof saved.agreement === 'string' && saved.agreement) { restoreAgreement = saved.agreement; load(); }
  }
  // Un enlace de la bandeja («Ir a confirmar») trae mes, tipo, convenio y tarea: la tarjeta abre ya filtrada y busca sola.
  // El bloque «Tu próximo paso» pide lo mismo sin enlace: evento mc:open-task con {task, period, type, agreement}.
  const openTask = (task, period, type, agreement) => {
    if (!['confirm', 'annul', 'close', 'calc'].includes(task) || !validPeriod(period)) return false;
    if (busy) { if (!fetching) return false; waiting = [task, period, type, agreement]; return true; } // en medio de un cálculo o una confirmación no se cambia de tarea
    // El mes que pide el enlace o «Tu próximo paso» manda. La dirección se limpia enseguida, así que no sirve para
    // recordarlo: sin esta marca, la lista de corridas podía llegar antes que el padrón y pisarlo con el mes sugerido.
    periodTouched = true;
    setPeriod(period); if (BATCH_CALC_TYPES.some(t => t.value === type)) $('type').value = type;
    $('only').value = ''; $('excluded').value = ''; setMode(task);
    const wanted = String(agreement ?? '').slice(0, 200);
    if (wanted) { restoreAgreement = wanted; autoFind = task !== 'calc'; load(); }
    saveForm(); return true;
  };
  host.addEventListener('mc:open-task', event => { const d = event.detail || {}; openTask(d.task, d.period, d.type, d.agreement); });
  {
    if (linkTask && openTask(linkTask, link.get('periodo'), link.get('tipo'), link.get('convenio'))) { try { history.replaceState(history.state, '', location.pathname + location.hash); } catch { /* sin historial */ } }
  }
  if (!(saved && validPeriod(saved.period)) && !periodTouched)
    getJson(OWN_LIQ_DETAIL_ENDPOINT + '?resource=bootstrap').then(b => { if (periodTouched || rows) return; const p = batchCalcDefaultPeriod(new Date(), b?.runs); if (p !== $('period').value) { setPeriod(p); saveForm(); } }).catch(() => { /* sin lista: queda la regla del día 20 */ });
  controls();
  return { load, arrange, run, setMode };
}

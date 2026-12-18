// «Bajas y altas desde GRH» en Personas: un botón «Preparar todo» y, para otra persona, «Aprobar todo».
// El respaldo de GRH se lee en este equipo; al servidor van sólo legajo, fecha y motivo de cada movimiento.
import {readGrhFile, compareRoster, buildPrepareBody, validateSyncRoster, validateSyncPending, validateSyncPrepareReceipt, validateSyncReviewReceipt,
 syncReviewInput, addDays, dayLabel, monthLabel, instantLabel, itemLabel, reasonText, BLOCKED_TEXT, SKIPPED_TEXT, RESULT_TEXT, SYNC_VERSION, SYNC_MAX_ITEMS} from './grh-roster-sync-model.js';

const API = '/api/internal-employment-sync';
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
const BLOCKED_PREPARE = Object.freeze({
 propose: 'Tu cuenta puede consultar, pero no preparar: hace falta el permiso «Proponer cambios de legajo».',
 capability: 'Tu cuenta no está vinculada a un legajo vigente. Para preparar el lote sin legajo vigente hace falta el permiso «Preparar bajas desde GRH sin legajo vigente» (Administración › Usuarios y roles). El lote lo aprueba otra persona.',
 identity: 'Tu cuenta no tiene una persona vinculada para la auditoría. Pedí el vínculo en Administración › Usuarios y roles; toda propuesta queda a nombre de una persona.',
});

export function mountGrhRosterSync(root, options = {}) {
 if (!root || root.dataset.grhSyncMounted === 'true') return null;
 root.dataset.grhSyncMounted = 'true';
 const doc = options.document || globalThis.document, fetchImpl = options.fetch || globalThis.fetch.bind(globalThis), createKey = options.createKey || (() => globalThis.crypto.randomUUID());
 const el = (tag, text, cls) => { const n = doc.createElement(tag); if (text !== undefined && text !== null) n.textContent = text; if (cls) n.className = cls; return n; };
 root.classList.add('grh-sync');
 root.innerHTML = '<summary>Bajas y altas desde GRH · sincronizar el padrón</summary>'
  + '<div class="grh-sync-body"><p class="grh-sync-lead">Compara el padrón propio activo con el respaldo de GRH y prepara en un solo lote las bajas y las correcciones de alta. Lo aprueba otra persona con «Aprobar todo». Todas las fechas son dd/mm/aaaa.</p>'
  + '<p role="status" aria-live="polite" class="grh-sync-status" data-grh-status></p>'
  + '<section data-grh-pending hidden aria-labelledby="grhPendingTitle"><h3 id="grhPendingTitle">Lote esperando aprobación</h3><p data-grh-pending-info></p><div data-grh-pending-list></div>'
  + '<p class="grh-sync-note" data-grh-pending-note></p><div class="grh-sync-actions"><button type="button" class="grh-primary" data-grh-approve hidden></button><button type="button" data-grh-reject hidden>Rechazar todo</button></div></section>'
  + '<section data-grh-last hidden aria-labelledby="grhLastTitle"><h3 id="grhLastTitle">Último lote decidido</h3><p data-grh-last-info></p></section>'
  + '<section data-grh-prepare hidden aria-labelledby="grhPrepareTitle"><h3 id="grhPrepareTitle">Preparar desde el respaldo de GRH</h3>'
  + '<p class="grh-sync-note">Elegí el respaldo de GRH (.sql.gz o .sql) o una planilla de legajos (.csv con LEGA_12 y FEGR_12). El archivo se lee en este equipo y no se sube: al servidor van sólo legajo, fecha y tipo de movimiento.</p>'
  + '<label class="grh-file">Archivo de GRH<input type="file" accept=".gz,.sql,.csv" data-grh-file></label>'
  + '<div data-grh-result hidden></div><div class="grh-sync-actions"><button type="button" class="grh-primary" data-grh-prepare-button hidden></button></div></section>'
  + '<p class="grh-sync-note" data-grh-why hidden></p>'
  + '<div class="grh-sync-actions"><button type="button" data-grh-refresh>Actualizar</button></div></div>';
 const $ = name => root.querySelector('[data-grh-' + name + ']');
 let roster = null, pending = null, comparison = null, selected = new Set(), busy = false, loaded = false, attempt = null;
 const say = (text, error = false) => { $('status').textContent = text; $('status').dataset.error = String(error); };
 async function request(url, init = {}) {
  const r = await fetchImpl(url, {credentials: 'same-origin', cache: 'no-store', ...init, headers: {Accept: 'application/json', ...(init.headers || {})}});
  let d = null; try { d = await r.json(); } catch {}
  if (!r.ok || d?.ok !== true) throw Object.assign(new Error(d?.error || 'No se pudo completar la consulta.'), {status: r.status, code: d?.code});
  return d.data;
 }
 function controls() { for (const b of root.querySelectorAll('button,input')) b.disabled = busy; }

 function table(rows, columns, {check} = {}) {
  const t = el('table', null, 'grh-table'), head = el('tr');
  if (check) head.append(el('th', ''));
  for (const [label] of columns) head.append(el('th', label));
  const thead = el('thead'); thead.append(head); t.append(thead);
  const body = el('tbody');
  for (const row of rows) {
   const tr = el('tr');
   if (check) { const td = el('td'), box = el('input'); box.type = 'checkbox'; box.checked = selected.has(row.legajo); box.setAttribute('aria-label', 'Incluir legajo ' + row.legajo);
    box.addEventListener('change', () => { if (box.checked) selected.add(row.legajo); else selected.delete(row.legajo); renderButton(); }); td.append(box); tr.append(td); }
   for (const [, get] of columns) tr.append(el('td', get(row)));
   body.append(tr);
  }
  t.append(body); return t;
 }
 function group(title, note, rows, columns, opts) {
  const s = el('section', null, 'grh-group'); s.append(el('h4', title + ' (' + rows.length + ')'));
  if (note) s.append(el('p', note, 'grh-sync-note'));
  if (rows.length) s.append(table(rows, columns, opts)); else s.append(el('p', 'Ninguno.', 'grh-sync-note'));
  return s;
 }
 function renderButton() {
  const b = $('prepare-button'), n = selected.size;
  b.hidden = !comparison || !roster?.permissions.canPrepare || (pending?.batches ?? []).some(x => x.status === 'pending');
  b.textContent = 'Preparar todo (' + plural(n, 'movimiento', 'movimientos') + ')';
  b.disabled = busy || !n || n > SYNC_MAX_ITEMS;
 }
 function renderComparison() {
  const box = $('result'); box.replaceChildren(); box.hidden = !comparison; if (!comparison) return renderButton();
  const c = comparison, name = r => r.employeeName || '—';
  box.append(el('p', 'Respaldo de GRH del ' + dayLabel(c.backupDate) + (c.lastMonth ? ' · último mes liquidado ' + monthLabel(c.lastMonth) : ' · sin liquidaciones (planilla de legajos)') + '. Motivo de cada movimiento, fijo: «' + reasonText('egress', c) + '» o «Sin liquidaciones en GRH desde mm/aaaa (respaldo ' + dayLabel(c.backupDate) + ')».', 'grh-sync-note'));
  box.append(group('Bajas por egreso en GRH', 'Último día = día anterior al egreso registrado en GRH.', c.terminate, [['Legajo', r => r.legajo], ['Nombre', name], ['Último día', r => dayLabel(r.date)], ['Egreso en GRH', r => dayLabel(r.egress)]], {check: true}));
  box.append(group('Bajas por falta de liquidación', 'Sin egreso en GRH y sin liquidaciones en los últimos 12 meses: último día = fin del último mes liquidado.', c.stale, [['Legajo', r => r.legajo], ['Nombre', name], ['Último día', r => dayLabel(r.date)], ['Último mes liquidado', r => monthLabel(r.lastPaid)]], {check: true}));
  box.append(group('Corregir alta histórica', 'Sin egreso y sin ninguna liquidación en todo el respaldo (desde ' + monthLabel(c.firstMonth) + '): se retira del padrón activo sin fecha de egreso. Si el legajo ya está en un cálculo propio (aunque no esté confirmado), la corrección no se admite y se prepara una baja con último día ' + (c.firstMonth ? dayLabel(addDays(c.firstMonth + '-01', -1)) : '—') + ', día anterior al primer mes del respaldo.', c.none, [['Legajo', r => r.legajo], ['Nombre', name], ['Ingreso', r => dayLabel(r.startDate)]], {check: true}));
  box.append(group('Aviso: cobraron hace poco pero no el último mes', 'Sólo aviso: no se prepara ninguna baja.', c.recent, [['Legajo', r => r.legajo], ['Nombre', name], ['Último mes liquidado', r => monthLabel(r.lastPaid)]]));
  box.append(group('Aviso: en GRH y no en el padrón propio', 'Legajos sin egreso y liquidados el último mes en GRH que faltan en MuniControl. El alta se hace con «Nuevo legajo».', c.missing, [['Legajo', r => r.legajo], ['Ingreso en GRH', r => dayLabel(r.start)]]));
  if (c.blocked.length) box.append(group('No se pueden preparar', null, c.blocked, [['Legajo', r => r.legajo], ['Nombre', name], ['Motivo', r => BLOCKED_TEXT[r.why] ?? r.why]]));
  renderButton();
 }
 function renderPending() {
  const batches = pending?.batches ?? [], open = batches.find(b => b.status === 'pending'), last = batches.find(b => b.status !== 'pending');
  $('pending').hidden = !open; $('last').hidden = !last || !!open;
  if (open) {
   const terminate = open.items.filter(x => x.kind === 'terminate').length, voids = open.items.filter(x => x.kind === 'void').length;
   $('pending-info').textContent = 'Preparado por ' + open.authorLabel + ' el ' + instantLabel(open.createdAt) + ' · respaldo de GRH del ' + dayLabel(open.backupDate) + ' · ' + plural(terminate, 'baja', 'bajas') + ' y ' + plural(voids, 'corrección de alta', 'correcciones de alta') + (open.skipped.length ? ' · ' + plural(open.skipped.length, 'legajo omitido', 'legajos omitidos') : '') + '.';
   const rows = open.items.map(x => ({...x, label: itemLabel(x)}));
   $('pending-list').replaceChildren(table(rows, [['Legajo', r => r.legajo], ['Nombre', r => r.employeeName || '—'], ['Movimiento', r => r.label], ['Estado', r => ({pending: 'pendiente', approved: 'aprobada', rejected: 'rechazada'})[r.status]]]));
   if (open.skipped.length) $('pending-list').append(el('p', 'Omitidos al preparar: ' + open.skipped.map(s => 'legajo ' + s.legajo + ' (' + SKIPPED_TEXT(s.code) + ')').join('; ') + '.', 'grh-sync-note'));
   const n = open.items.filter(x => x.status === 'pending').length;
   $('approve').hidden = $('reject').hidden = !open.canReview; $('approve').textContent = 'Aprobar todo (' + n + ')';
   $('pending-note').textContent = open.canReview ? 'Cada movimiento se aprueba con las mismas comprobaciones que en la ficha del legajo. Lo que cambió después de preparar queda sin aplicar y se informa.' : 'Lo aprueba otra persona con el permiso «Aprobar cambios de legajo» y legajo vigente; quien preparó el lote no puede aprobarlo. También aparece en Aprobaciones.';
  }
  if (last && !open) {
   const r = last.decision?.results ?? [], count = s => r.filter(x => x.status === s).length;
   $('last-info').textContent = (last.status === 'approved' ? 'Aprobado' : 'Rechazado') + ' por ' + (last.decision?.reviewerLabel ?? '—') + ' el ' + instantLabel(last.decision?.decidedAt) + ' · respaldo del ' + dayLabel(last.backupDate) + ' · ' + plural(count('approved'), 'aprobada', 'aprobadas') + ', ' + plural(count('rejected'), 'rechazada', 'rechazadas') + ', ' + plural(count('not_applied'), 'no aplicada', 'no aplicadas') + '.';
  }
 }
 function render() {
  const can = roster?.permissions.canPrepare === true;
  $('prepare').hidden = !roster || !can || !!(pending?.batches ?? []).find(b => b.status === 'pending');
  const why = !roster || can ? '' : BLOCKED_PREPARE[roster.permissions.prepareBlocked] ?? '';
  $('why').textContent = why; $('why').hidden = !why;
  renderPending(); renderComparison(); controls(); renderButton();
 }
 async function load(message) {
  if (busy) return; busy = true; controls(); say('Consultando el padrón propio y los lotes…');
  try {
   const [r, p] = await Promise.all([request(API + '?resource=roster'), request(API + '?resource=pending')]);
   roster = validateSyncRoster(r); pending = validateSyncPending(p); loaded = true;
   const active = roster.rows.filter(x => x.active).length;
   say(message || ('Padrón propio: ' + plural(active, 'legajo activo', 'legajos activos') + ' al ' + dayLabel(roster.today) + '.'));
  } catch (e) { say(e.status === 403 ? 'Tu cuenta no puede consultar el padrón propio.' : e.message, true); }
  finally { busy = false; render(); }
 }
 async function readFile(file) {
  if (!file || busy || !roster) return; busy = true; controls(); comparison = null; selected = new Set(); render();
  let shown = 0; say('Leyendo el respaldo de GRH en este equipo… no se sube nada.');
  try {
   const grh = await readGrhFile(file, {companyId: roster.sourceCompanyId, onProgress: n => { const t = Date.now(); if (t - shown < 300) return; shown = t; say('Leyendo el respaldo de GRH en este equipo… ' + Math.round(n / 1e6) + ' MB leídos (no se sube nada).'); }});
   if (!grh.completedOn) throw new Error('No se encontró la fecha del respaldo de GRH en el archivo.');
   comparison = compareRoster(roster, grh, {backupDate: grh.completedOn});
   for (const x of [...comparison.terminate, ...comparison.stale, ...comparison.none]) selected.add(x.legajo);
   const n = selected.size;
   say('Comparación lista: ' + plural(comparison.counts.terminate, 'baja por egreso', 'bajas por egreso') + ', ' + plural(comparison.counts.stale, 'baja por falta de liquidación', 'bajas por falta de liquidación') + ', ' + plural(comparison.counts.none, 'corrección de alta', 'correcciones de alta') + ', ' + plural(comparison.counts.recent + comparison.counts.missing, 'aviso', 'avisos') + '.' + (n > SYNC_MAX_ITEMS ? ' Son más de ' + SYNC_MAX_ITEMS + ': destildá algunos.' : ''));
  } catch (e) { comparison = null; say(e.message || 'No se pudo leer el archivo de GRH.', true); }
  finally { busy = false; render(); }
 }
 async function prepare() {
  if (busy || !comparison || !selected.size) return;
  let body; try { body = buildPrepareBody(comparison, selected); } catch (e) { say(e.message, true); return; }
  attempt = attempt && JSON.stringify(attempt.body) === JSON.stringify(body) ? attempt : {body, key: createKey()};
  busy = true; controls(); say('Preparando ' + plural(body.items.length, 'movimiento', 'movimientos') + '…');
  let text;
  try {
   const r = validateSyncPrepareReceipt(await request(API, {method: 'POST', headers: {'Content-Type': 'application/json', 'Idempotency-Key': attempt.key}, body: JSON.stringify({operation: 'prepare', payload: body})}));
   attempt = null; comparison = null; selected = new Set(); $('file').value = '';
   text = 'Lote preparado: ' + plural(r.terminate, 'baja', 'bajas') + ' y ' + plural(r.void, 'corrección de alta', 'correcciones de alta') + (r.fallback ? ' (' + plural(r.fallback, 'baja', 'bajas') + ' en lugar de corrección porque el legajo ya tiene cálculo propio)' : '') + (r.skipped.length ? '; ' + plural(r.skipped.length, 'legajo omitido', 'legajos omitidos') : '') + '. Ahora lo aprueba otra persona.';
  } catch (e) {
   if (e.status && e.status < 500) attempt = null;
   text = e.status >= 500 || !e.status ? 'No se confirmó el envío. Tocá «Preparar todo» de nuevo: se reenvía el mismo intento, sin duplicar.' : e.message;
   busy = false; say(text, true); render(); return;
  }
  busy = false; await load(text);
 }
 async function decide(decision) {
  const open = (pending?.batches ?? []).find(b => b.status === 'pending'); if (busy || !open?.canReview) return;
  const body = syncReviewInput({version: SYNC_VERSION, batchId: open.id, decision}), key = attempt?.decision === body.batchId + decision ? attempt.key : createKey();
  attempt = {decision: body.batchId + decision, key};
  busy = true; controls(); say(decision === 'approve' ? 'Aprobando el lote… cada movimiento con las comprobaciones de la ficha.' : 'Rechazando el lote…');
  let text;
  try {
   const r = validateSyncReviewReceipt(await request(API, {method: 'POST', headers: {'Content-Type': 'application/json', 'Idempotency-Key': key}, body: JSON.stringify({operation: 'review', payload: body})}));
   attempt = null;
   const bad = r.results.filter(x => x.status === 'not_applied');
   text = (decision === 'approve' ? 'Lote aprobado: ' + plural(r.applied, 'movimiento aplicado', 'movimientos aplicados') : 'Lote rechazado: ' + plural(r.applied, 'movimiento rechazado', 'movimientos rechazados'))
    + (r.alreadyDecided ? '; ' + plural(r.alreadyDecided, 'ya estaba decidido', 'ya estaban decididos') : '') + (bad.length ? '; no aplicados: ' + bad.map(x => 'legajo ' + x.legajo + ' (' + SKIPPED_TEXT(x.code) + ')').join(', ') : '') + '.';
   if (decision === 'approve') doc.dispatchEvent(new CustomEvent('mc:native-employment-lifecycle-changed', {detail: {batchId: r.batchId}}));
  } catch (e) { if (e.status && e.status < 500) attempt = null; busy = false; say(e.status >= 500 || !e.status ? 'No se confirmó la decisión. Tocá el botón de nuevo: se reenvía el mismo intento.' : e.message, true); render(); return; }
  busy = false; await load(text);
 }
 $('refresh').addEventListener('click', () => load());
 $('file').addEventListener('change', e => readFile(e.target.files?.[0]));
 $('prepare-button').addEventListener('click', prepare);
 $('approve').addEventListener('click', () => decide('approve'));
 $('reject').addEventListener('click', () => decide('reject'));
 root.addEventListener('toggle', () => { if (root.open && !loaded && !busy) load(); });
 if (root.open) load();
 return {load, get comparison() { return comparison; }, get selected() { return selected; }};
}

if (typeof document !== 'undefined') {
 const root = document.querySelector('[data-grh-sync]');
 // Atajo del buscador: /personal?sincronizar=grh#legajos abre esta sección.
 if (root && new URLSearchParams(location.search).has('sincronizar')) { root.open = true; queueMicrotask(() => root.scrollIntoView({block: 'start'})); }
 mountGrhRosterSync(root);
}

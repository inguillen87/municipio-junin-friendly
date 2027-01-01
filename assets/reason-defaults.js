// Motivos predefinidos: ningún paso obliga a escribir un motivo o fundamento.
// Decisión del dueño (03/12/2026): «basta de escribir fundamentos… o ponelos predefinidos o no pongas nada».
// Todo campo de texto «Motivo…», «Fundamento…» o «Justificación…» (y una «Observación» obligatoria) se reemplaza en
// pantalla por: un selector «Motivo» con un texto propuesto armado con los datos de la operación (acción, panel,
// versión, período, motivo codificado elegido) y una lista corta de motivos frecuentes según el tipo de acción, la vista
// de lo que queda registrado y un desplegable «Agregar una nota (opcional)». El campo original sigue en la página,
// oculto, y es el que leen las pantallas y se envía: el servidor recibe siempre un texto válido (10 a 500 caracteres,
// sin «<», «>» ni saltos de línea) y la auditoría registra quién, cuándo, qué y ese texto, igual que antes.
// Si la pantalla propone su propio texto (p. ej. «Liquidación mensual … Totales revisados.»), ese texto se adopta.
// Al pulsar un botón (aprobar, rechazar, anular…) el texto propuesto se ajusta a esa acción antes de que la pantalla lo lea.
// Un campo con data-mc-reason-default="off" queda como está; con data-mc-reason="module" el texto lo pone la pantalla y
// aquí sólo se completa, si sigue vacío, al enviar.

import {pageWithdrawn} from './page-privacy.js';

export const REASON_KINDS = Object.freeze({
  approve: {noun: 'Aprobación', reason: 'Revisado: coincide con la documentación del período.', frequent: ['Revisado contra la documentación respaldatoria: sin diferencias.', 'Revisado contra el período anterior: los cambios son los esperados.', 'Aprobado según lo dispuesto por la autoridad competente.']},
  reject: {noun: 'Rechazo', reason: 'No coincide con la documentación del período; se devuelve para corregir.', frequent: ['Faltan datos o documentación respaldatoria.', 'Los importes o cantidades no coinciden con la documentación.', 'Corresponde a otro período o a otro alcance.', 'Se volverá a preparar con los datos corregidos.']},
  return: {noun: 'Devolución', reason: 'Se devuelve para completar o corregir los datos.', frequent: ['Faltan datos o documentación respaldatoria.', 'Los datos no coinciden con la documentación.', 'Corresponde a otra área o a otro período.']},
  annul: {noun: 'Anulación', reason: 'Se anula para corregir y volver a registrar.', frequent: ['Se registró por error.', 'Reemplazada por una versión corregida.', 'Ya no corresponde aplicar la operación.']},
  cancel: {noun: 'Cancelación', reason: 'Se cancela porque ya no corresponde continuar.', frequent: ['Se inició por error.', 'Reemplazada por otra solicitud.', 'Ya no corresponde continuar.']},
  revoke: {noun: 'Revocación', reason: 'Se revoca porque dejó de corresponder.', frequent: ['Se otorgó por error.', 'Cambió la situación que la justificaba.', 'Reemplazada por una nueva autorización.']},
  correct: {noun: 'Corrección', reason: 'Corrección de un error de carga detectado en la revisión.', frequent: ['Corrección según la documentación respaldatoria.', 'Actualización por cambio de norma o acuerdo.', 'Corrección pedida por el área responsable.']},
  confirm: {noun: 'Confirmación', reason: 'Totales y alcance revisados.', frequent: ['Revisado contra la documentación del período: sin diferencias.', 'Revisado contra el período anterior: los cambios son los esperados.']},
  close: {noun: 'Cierre', reason: 'Conjunto completo revisado; se cierra el período.', frequent: ['Liquidación revisada y confirmada; se cierra.', 'Cierre según el calendario de liquidación.']},
  propose: {noun: 'Propuesta', reason: 'Carga según la documentación recibida por Recursos Humanos.', frequent: ['Actualización por norma, decreto o acuerdo vigente.', 'Corrección de datos detectada en la revisión.', 'Alta o cambio pedido por el área responsable.', 'Se trae lo aprobado el período anterior sin cambios.']},
  register: {noun: 'Registro', reason: 'Registro según la documentación disponible.', frequent: ['Registro pedido por el área responsable.', 'Actualización por norma, decreto o acuerdo vigente.', 'Corrección de datos detectada en la revisión.']},
});
const MAX = 500, MIN = 10;
const KIND_RULES = [
  ['reject', /rechaz|reject|no aprobar/], ['return', /devoluci|devolver|\bdevuelv/], ['annul', /anula|annul|\bvoid\b|dejar sin efecto/],
  ['cancel', /cancel/], ['revoke', /revoca|revoke/], ['correct', /correcci|corregir|\bcorrect/], ['close', /\bcierre|\bcerrar\b|\bclose\b/],
  ['confirm', /confirmaci|confirmar\b|\bconfirm\b/], ['approve', /aprob|approv|autoriz|\bdecisi|\bdecide|certifica|homolog/],
  ['propose', /propuesta|proponer|\bpropose|preparaci|preparar|\bprepare|presentar|borrador|carga\b|cargar|\balta\b|solicitud|solicitar|vinculaci|\bcambio|versi[oó]n|conjunto|imputaci|exclusi|declaraci|incorporaci/],
];
// Tipo de acción a partir de un texto (etiqueta del campo, botón o decisión elegida). null si no dice nada.
export function reasonKind(text) {
  const t = String(text ?? '').toLowerCase();
  for (const [kind, re] of KIND_RULES) if (re.test(t)) return kind;
  return null;
}
const clean = s => String(s ?? '').normalize('NFC').replace(/[<>]/g, '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
const sentence = s => { const c = clean(s); return !c ? '' : /[.!?…]$/.test(c) ? c : c + '.'; };
// Texto final que queda registrado: base (texto propuesto de la pantalla o «Acción — panel, período»), motivo elegido y
// nota opcional. Nunca supera el máximo del campo (se recorta primero la nota) ni queda por debajo de 10 caracteres.
export function composeReason({base = '', choice = '', note = '', max = MAX, kind = 'register'} = {}) {
  const limit = Math.max(MIN, Math.min(Number(max) > 0 ? Number(max) : MAX, MAX));
  const head = [sentence(base), sentence(choice)].filter(Boolean).join(' ') || sentence(REASON_KINDS[kind]?.reason || REASON_KINDS.register.reason);
  let text = head; const extra = clean(note);
  if (extra) text = head + ' Nota: ' + extra;
  if (text.length > limit) text = head.length + 9 < limit ? (head + ' Nota: ' + extra).slice(0, limit - 1).trimEnd() + '…' : head.slice(0, limit - 1).trimEnd() + '…';
  if (text.length < MIN) text = (text + ' ' + REASON_KINDS[kind in REASON_KINDS ? kind : 'register'].reason).slice(0, limit);
  return text;
}
// Encabezado propuesto: «Aprobación de la versión 20 — Maestro salarial, período 2026-11. Motivo: Alta.»
export function reasonSubject({kind = 'register', heading = '', version = '', period = '', code = ''} = {}) {
  const k = REASON_KINDS[kind] || REASON_KINDS.register;
  let s = k.noun + (version ? ' de la ' + clean(version).toLowerCase() : '');
  const where = clean(heading); if (where) s += ' — ' + where;
  if (period) s += ', período ' + clean(period);
  s = sentence(s);
  if (code) s += ' Motivo: ' + sentence(code);
  return s;
}

// Tildes «Revisé…»: siguen siendo el control, pero con un texto corto a la vista. El texto completo queda como nombre
// accesible de la casilla y como ayuda al pasar el puntero. Devuelve null si ya es corto o no hay un resumen fiel.
export function shortReviewed(text) {
  const t = clean(text); if (!/^Revis[ée]\s/.test(t) || t.length <= 70) return null;
  const clause = t.split(/[.;:]/)[0].split(/,| y (?:el|la|los|las) (?:fundamento|motivo)/)[0].trim();
  const short = (/complet|\btod[oa]s?\b|conjunto|\bcada\b/i.test(clause) ? clause : 'Revisé todos los datos') + '.';
  return short.length <= 70 && short.length < t.length ? short : null;
}

// --- Página -------------------------------------------------------------------------------------------------------
const LABEL = /^\s*(motivo|fundamento|justificaci[oó]n)\b/i, OBSERVATION = /^\s*observaci[oó]n/i;
const GENERIC_HEADING = /^(decisi[oó]n|propuesta|preparaci[oó]n|fundamento|motivo|revisi[oó]n|confirmaci[oó]n|acciones?)\b[^·—]{0,30}$/i;
const managed = new Map();
const ownText = el => { let s = ''; for (const n of el?.childNodes ?? []) { if (n.nodeType === 3) s += n.textContent; else if (n.nodeType === 1 && !n.matches('input,textarea,select,button,small,[data-mc-reason-widget]')) s += ownText(n); } return s; };
const labelOf = field => field.closest('label') || (field.id && document.querySelector('label[for="' + CSS.escape(field.id) + '"]')) || null;
const labelText = field => clean(ownText(labelOf(field)) || field.getAttribute('aria-label') || '');
function candidate(field) {
  if (!(field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && (field.type === 'text' || !field.getAttribute('type'))))) return false;
  if (field.readOnly || field.dataset.mcReasonDefault === 'off' || field.closest('[data-mc-reason-widget],[role=search],search')) return false;
  const text = labelText(field);
  if (/opcional/i.test(text)) return false;
  if (LABEL.test(text)) return !/de selecci[oó]n|gobernado|en grh|del sistema anterior/i.test(text);
  return OBSERVATION.test(text) && (field.required || Number(field.getAttribute('minlength')) > 0);
}
function headingOf(field) {
  const found = [];
  for (let el = field.parentElement; el && el !== document.body && found.length < 3; el = el.parentElement) {
    let h = null;
    if (el.matches('fieldset')) h = el.querySelector(':scope > legend');
    else if (el.matches('details')) h = el.querySelector(':scope > summary');
    else if (el.matches('section,article,form,dialog,[role=region],[role=dialog]')) h = el.querySelector(':scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > header :is(h1,h2,h3,h4)');
    const t = clean(h?.textContent).replace(/\s*\(\d+\)$/, '').replace(/^\d{1,2}[.)]\s+/, '');
    if (t && t.length <= 90 && !GENERIC_HEADING.test(t) && !found.includes(t)) found.push(t);
  }
  if (!found.length) { const h1 = clean(document.querySelector('main h1, h1')?.textContent); if (h1 && h1.length <= 90) found.push(h1); }
  return found[0] || '';
}
function panelOf(field) {
  let el = field.parentElement, best = el;
  // Hasta la sección o el diálogo del panel: el período de otro panel de la misma página no se mezcla.
  for (let i = 0; el && el !== document.body && i < 10; i++, el = el.parentElement) { best = el; if (el.querySelector('input[type=month],[data-period],select[name*=period i],input[name*=period i]') || el.matches('section,article,dialog,main,[role=region],[role=dialog]')) return el; }
  return best;
}
// Ámbito de la operación: del contenedor inmediato hasta el primer fieldset/form/sección que contiene el campo.
const SCOPE = 'fieldset,form,details,dialog,section,article,[role=dialog],[role=region]';
function* levels(field) { const scope = field.closest(SCOPE); for (let el = field.parentElement; el && el !== document.body; el = el.parentElement) { yield el; if (el === scope || !scope) return; } }
function contextOf(field) {
  const panel = panelOf(field);
  const month = [...panel.querySelectorAll('input[type=month],input[name*=period i],select[name*=period i],[data-period]')].map(e => e.value ?? e.dataset.period).find(v => /^\d{4}-\d{2}$/.test(v || ''));
  let version = '';
  for (const s of panel.querySelectorAll('select:not([data-mc-reason-pick])')) { if (!/versi[oó]n|revisi[oó]n/i.test(labelText(s))) continue; const m = /\b(versi[oó]n|revisi[oó]n)\s+(n[.º°]\s*)?(\d{1,6})\b/i.exec(s.selectedOptions?.[0]?.textContent || ''); if (m) { version = m[1] + ' ' + m[3]; break; } }
  // Motivo codificado elegido en la misma pantalla (lista «Motivo» de la decisión): se nombra en el texto.
  let code = '';
  for (const el of levels(field)) {
    if (code) break;
    for (const s of el.querySelectorAll('select:not([data-mc-reason-pick])')) { const t = labelText(s); if (/^\s*motivo/i.test(t) && s.value) { code = clean(s.selectedOptions?.[0]?.textContent); break; } }
  }
  return {heading: headingOf(field), period: month || '', version, code};
}
function decisionKind(field) {
  for (const el of levels(field)) {
    const radio = el.querySelector('input[type=radio]:checked'); if (radio) { const k = reasonKind(radio.value + ' ' + ownText(radio.closest('label') || radio.parentElement)); if (k) return k; }
    for (const s of el.querySelectorAll('select:not([data-mc-reason-pick])')) {
      // Una decisión que pertenece a la sección de otro motivo (por ejemplo, la decisión de quien aprueba junto al motivo de
      // la propuesta) no cambia el tipo de este campo: si no, al elegir «Aprobar» se reescribe el motivo de la propuesta.
      const home = s.closest(SCOPE); if (home && !home.contains(field) && [...managed.keys()].some(f => f !== field && home.contains(f))) continue;
      if (/motivo/i.test(labelText(s)) || !(/decisi|acci[oó]n|resoluci|resultado/i.test(labelText(s)) || [...s.options].some(o => /^(approve|reject|annul|void|cancel|return|revoke)$/i.test(o.value)))) continue; const opt = s.selectedOptions?.[0]; const k = reasonKind((s.value || '') + ' ' + (opt?.textContent || '')); if (k && ['approve', 'reject', 'return', 'annul', 'cancel', 'revoke', 'correct', 'confirm', 'close'].includes(k) && [...s.options].some(o => reasonKind(o.value + ' ' + o.textContent) !== k)) return k; }
  }
  return null;
}
const DISMISS = /^\s*(cancelar|cerrar|volver|salir|ocultar|limpiar)\s*$/i;
// Sólo un verbo explícito al comienzo del botón cambia el tipo («Aprobar…», «Rechazar…», «Confirmar rechazo»);
// «Comparar decisión», «Confirmar envío» o «Cerrar» no dicen qué se decide.
const BUTTON_VERBS = [['approve', /^(confirmar (la )?)?aprob/], ['reject', /^(confirmar (el )?)?rechaz/], ['return', /^(confirmar (la )?)?devol/], ['annul', /^(confirmar (la )?)?anula/], ['revoke', /^(confirmar (la )?)?revoca/], ['cancel', /^(confirmar (la )?cancelaci|cancelar \S)/], ['close', /^(confirmar (el )?cierre|cerrar \S)/]];
function buttonKindOf(b) {
  if (!b || b.type === 'reset') return null; const t = clean(b.textContent || b.value).toLowerCase();
  if (!t || DISMISS.test(t)) return null;
  for (const [kind, re] of BUTTON_VERBS) if (re.test(t)) return kind;
  return null;
}
// Botones de la misma decisión: si todos dicen lo mismo («Cerrar el mes») se usa ese tipo; si hay aprobar y rechazar, aprobar.
function buttonsHint(field) {
  for (const el of levels(field)) {
    const kinds = new Set([...el.querySelectorAll('button,input[type=submit]')].filter(b => !b.closest('[data-mc-reason-widget]')).map(buttonKindOf).filter(Boolean));
    if (kinds.size === 1) return [...kinds][0];
    if (kinds.size > 1) return kinds.has('approve') ? 'approve' : null;
  }
  return null;
}
function fieldKind(field, st) {
  if (st.buttonKind) return st.buttonKind;
  const label = labelText(field), byLabel = reasonKind(label);
  if (byLabel && !['approve', 'propose', 'register'].includes(byLabel)) return byLabel;
  return decisionKind(field) || byLabel || buttonsHint(field) || reasonKind(ownText(field.closest('fieldset')?.querySelector(':scope > legend'))) || 'register';
}
const maxOf = field => (field.maxLength > 0 ? Math.min(field.maxLength, MAX) : MAX);
function compose(field, st) {
  const kind = st.kind, k = REASON_KINDS[kind];
  // El texto que puso la pantalla (o que se escribió en el campo original) se registra tal cual mientras no se elija otro motivo ni se agregue una nota.
  if (st.adopted && st.choice === 'auto' && !st.noteBox.value.trim()) return st.adopted;
  const base = st.adopted ? st.adopted : reasonSubject({kind, ...contextOf(field)});
  const choice = st.choice === 'auto' ? (st.adopted ? '' : k.reason) : (k.frequent[Number(st.choice)] || k.reason);
  return composeReason({base, choice, note: st.noteBox.value, max: maxOf(field), kind});
}
// Regla del dueño (03/12): el texto propuesto se escribe en silencio. Sólo lo que la persona elige en el selector o
// escribe en la nota avisa a la pantalla (input/change): una escritura automática nunca se interpreta como un cambio de
// la persona (que retiraría la revisión o la decisión que está viendo). La pantalla lee el campo al enviar.
function write(field, st, value, {user = false} = {}) {
  st.written = value; if (field.value === value) return;
  field.value = value;
  // Aviso aparte (no input/change): la pantalla puede volver a habilitar sus botones sin tomarlo como un cambio de la persona.
  if (!user) { field.dispatchEvent(new CustomEvent('reason-default', {bubbles: false})); return; }
  field.dispatchEvent(new Event('input', {bubbles: true})); field.dispatchEvent(new Event('change', {bubbles: true}));
}
function paintWidget(field, st) {
  const w = st.widget, k = REASON_KINDS[st.kind];
  if (w.dataset.kind !== st.kind) {
    w.dataset.kind = st.kind;
    const opts = [['auto', 'Propuesto: ' + (st.adopted ? 'el texto de esta pantalla' : k.reason)], ...k.frequent.map((f, i) => [String(i), f])];
    st.select.replaceChildren(...opts.map(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; }));
    if (!opts.some(([v]) => v === st.choice)) st.choice = 'auto';
  }
  if (st.select.value !== st.choice) st.select.value = st.choice;
  const shown = field.value || st.written || ''; if (st.preview.textContent !== shown) st.preview.textContent = shown;
  const off = field.disabled; if (st.select.disabled !== off) st.select.disabled = off; if (st.noteBox.disabled !== off) st.noteBox.disabled = off;
  const label = labelOf(field), hidden = !!(field.hidden || label?.hidden); if (w.hidden !== hidden) w.hidden = hidden;
}
function refresh(field, st, {force = false, user = false} = {}) {
  // Con los datos retirados por la pestaña oculta (page-privacy.js) no se vuelve a escribir nada en el campo: lo vaciado queda vacío.
  if (pageWithdrawn()) { paintWidget(field, st); return; }
  const asked = force, kind = fieldKind(field, st); if (kind !== st.kind) { st.kind = kind; force = true; }
  // Nunca se escribe un campo que no esté a la vista y habilitado en la sección activa (se completa cuando aparece).
  if (!user && !shown(st, field)) { paintWidget(field, st); return; }
  if (st.mode === 'module' && !field.value.trim() && !asked) { paintWidget(field, st); return; }
  const value = compose(field, st);
  if (force || field.value === st.written || !field.value.trim()) write(field, st, value, {user});
  paintWidget(field, st);
}
const STYLE = '.mc-reason-sr{position:absolute!important;width:1px!important;height:1px!important;margin:-1px!important;padding:0!important;border:0!important;overflow:hidden!important;clip-path:inset(50%)!important;white-space:nowrap!important}.mc-reason{display:grid;gap:4px;margin:4px 0 8px;min-width:0;max-width:100%}.mc-reason>label{display:grid;gap:2px;min-width:0}.mc-reason select{width:100%;max-width:100%;min-width:0;text-overflow:ellipsis}.mc-reason-preview{margin:0;font-size:.88em;opacity:.8;overflow-wrap:anywhere}.mc-reason-preview::before{content:"Se registra: ";font-weight:600}.mc-reason-note>button{justify-self:start;padding:0;border:0;background:none;color:inherit;text-decoration:underline;cursor:pointer;font:inherit;font-size:.9em;opacity:.8}.mc-reason-note textarea{width:100%;box-sizing:border-box}';
// El campo original sale de la vista pero no del documento: sigue accesible por su nombre (lectores de pantalla y
// pruebas automáticas lo encuentran) y fuera del orden de tabulación; lo que se ve es el selector y la nota.
function tuck(el) { if (!el || el.classList.contains('mc-reason-sr')) return; el.classList.add('mc-reason-sr'); }
function hide(el) { if (!el || el.dataset.mcReasonHidden === '1') return; el.dataset.mcReasonHidden = '1'; el.style.display = 'none'; }
function manage(field) {
  if (managed.has(field)) return;
  if (!document.getElementById('mc-reason-style')) { const s = document.createElement('style'); s.id = 'mc-reason-style'; s.textContent = STYLE; document.head.append(s); }
  const st = {kind: null, choice: 'auto', written: null, adopted: '', buttonKind: null, mode: field.dataset.mcReason === 'module' ? 'module' : 'auto'};
  const label = labelOf(field), w = document.createElement('div');
  w.className = 'mc-reason'; w.dataset.mcReasonWidget = '1';
  const pick = document.createElement('label'); pick.textContent = 'Motivo';
  st.select = document.createElement('select'); st.select.dataset.mcReasonPick = '1'; pick.append(st.select);
  st.preview = document.createElement('p'); st.preview.className = 'mc-reason-preview'; st.preview.setAttribute('aria-live', 'polite'); st.preview.dataset.mcReasonPreview = '1';
  // La nota se abre con un botón y no con <details>/<summary>: el selector queda dentro de fichas que ya son <details> y
  // un segundo <summary> adentro confundiría el resumen de la ficha (lectores de pantalla y pruebas).
  const details = document.createElement('div'); details.className = 'mc-reason-note';
  const summary = document.createElement('button'); summary.type = 'button'; summary.textContent = 'Agregar una nota (opcional)'; summary.setAttribute('aria-expanded', 'false');
  st.noteBox = document.createElement('textarea'); st.noteBox.rows = 2; st.noteBox.maxLength = 300; st.noteBox.dataset.mcReasonNote = '1'; st.noteBox.setAttribute('aria-label', 'Nota opcional');
  st.noteBox.hidden = true; summary.addEventListener('click', () => { const open = st.noteBox.hidden; st.noteBox.hidden = !open; summary.setAttribute('aria-expanded', String(open)); if (open) st.noteBox.focus(); });
  details.append(summary, st.noteBox); w.append(pick, st.preview, details); st.widget = w;
  const anchor = label && label.contains(field) ? label : field;
  anchor.after(w);
  tuck(anchor); if (label && !label.contains(field)) tuck(label); field.tabIndex = -1;
  for (const id of (field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)) { const help = document.getElementById(id); if (help && /caracter/i.test(help.textContent)) hide(help); }
  if (field.value.trim()) { st.adopted = field.value; st.written = field.value; }
  st.select.addEventListener('change', () => { st.choice = st.select.value; refresh(field, st, {force: true, user: true}); });
  st.noteBox.addEventListener('input', () => { refresh(field, st, {force: true, user: true}); });
  managed.set(field, st);
  // Cuando el motivo aparece (se abre su sección) y sigue vacío, se completa en ese momento (en silencio).
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (managed.get(field) === st && !field.value.trim() && shown(st, field)) sync(field, st); }).observe(w);
  field.dataset.mcReasonDefault = 'managed';
  refresh(field, st, {force: !st.adopted && st.mode !== 'module'});
}
function sync(field, st) {
  if (!field.isConnected) { managed.delete(field); st.widget.remove(); return; }
  if (field.value !== st.written) {
    if (field.value.trim()) { st.adopted = field.value; st.choice = 'auto'; st.noteBox.value = ''; st.written = field.value; st.widget.dataset.kind = ''; }
    else { st.adopted = ''; st.noteBox.value = ''; st.choice = 'auto'; st.buttonKind = null; st.written = null; st.widget.dataset.kind = ''; if (st.mode === 'module') { paintWidget(field, st); return; } }
  }
  refresh(field, st);
}
function shorten(box) {
  const label = box.closest('label'); if (!label || label.closest('[data-mc-reason-widget]')) return;
  const own = clean(ownText(label)); if (label.dataset.mcReviewedShort === own) return;
  const short = shortReviewed(own); if (!short) return;
  const texts = [...label.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()); if (!texts.length) return;
  box.setAttribute('aria-label', own); label.title = own;
  texts[0].textContent = (/^\s/.test(texts[0].textContent) ? ' ' : '') + short; for (const n of texts.slice(1)) n.textContent = '';
  label.dataset.mcReviewedShort = short;
}
function scan(root = document) {
  for (const f of root.querySelectorAll?.('textarea,input') ?? []) {
    if (f.type === 'checkbox') shorten(f);
    else if (!managed.has(f) && candidate(f)) manage(f);
  }
}
function syncAll() { for (const [f, st] of managed) sync(f, st); }
function nearFields(el) {
  for (let box = el.parentElement, i = 0; box && box !== document.body && i < 6; box = box.parentElement, i++) { const fields = [...managed.keys()].filter(f => box.contains(f)); if (fields.length) return fields; }
  return [];
}
// Antes de que la pantalla lea el campo: el texto corresponde a la acción pulsada y nunca va vacío.
function beforeAction(event) {
  const button = event.target?.closest?.('button,input[type=submit]'); if (!button || button.closest('[data-mc-reason-widget]')) return;
  const k = buttonKindOf(button);
  // Si la sección del botón tiene su propio motivo, el botón sólo toca ese: «Revisar decisión» no reescribe el motivo de
  // la propuesta que está al lado (y así no retira la revisión de quien aprueba).
  const home = button.closest(SCOPE), own = home ? nearFields(button).filter(f => home.contains(f)) : [];
  for (const f of own.length ? own : nearFields(button)) {
    const st = managed.get(f); if (!shown(st)) continue; sync(f, st);
    if (k && k !== st.kind && !st.adopted && !decisionKind(f)) { st.buttonKind = k; st.choice = 'auto'; refresh(f, st, {force: true}); }
    ensure(f, st);
  }
}
// Sólo el motivo que está a la vista acompaña al botón: un campo de otra sección oculta (por ejemplo, el motivo de la
// propuesta mientras se revisa una decisión) no se completa, porque escribirlo avisaría a esa pantalla de un cambio.
function shown(st, field = null) { return !!st?.widget?.isConnected && st.widget.getClientRects().length > 0 && !(field ?? [...managed].find(([, v]) => v === st)?.[0])?.disabled; }
function ensure(f, st) { if (!f.value.trim() && shown(st, f)) { st.adopted = ''; write(f, st, compose(f, st)); paintWidget(f, st); } }
function onSubmit(event) { for (const f of [...managed.keys()].filter(x => event.target.contains?.(x))) { const st = managed.get(f); if (!shown(st)) continue; sync(f, st); ensure(f, st); } }
function onDecision(event) {
  const t = event.target; if (!(t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type === 'radio')) || t.closest('[data-mc-reason-widget]')) return;
  for (const f of nearFields(t)) { const st = managed.get(f); st.buttonKind = null; sync(f, st); }
}
export function mountReasonDefaults() {
  if (typeof document === 'undefined' || document.documentElement.dataset.mcReasonDefaults) return;
  document.documentElement.dataset.mcReasonDefaults = 'on';
  scan();
  document.addEventListener('click', beforeAction, true); document.addEventListener('submit', onSubmit, true); document.addEventListener('change', onDecision, true);
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; scan(); syncAll(); }); }).observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open', 'disabled']});
  // En Node (pruebas con un DOM simulado) el repaso periódico no mantiene vivo el proceso.
  const poll = setInterval(() => { if (managed.size && !document.hidden) syncAll(); }, 700); poll?.unref?.();
}
if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountReasonDefaults, {once: true}); else mountReasonDefaults(); }

// Novedades sin página interminable: arriba, «¿Qué querés hacer?» con un botón grande por tarea. Cada botón muestra sólo
// su área y oculta las demás (como pestañas). El elegido queda marcado (aria-pressed), la dirección lleva el área
// (#aprobar, #preparar, #cargar, #lotes, #fijas, #archivos) y Atrás/Adelante del navegador vuelven a la anterior.
// Los enlaces de siempre (#ownNativeBulkNovelties, #fixedNovelties, #lotes, #monthlyAnnul, #monthlyCorrection,
// ?batchId=…#lotes, #aguinaldo, #docentes…) abren el área que contiene ese bloque. Sólo presentación: no pide datos
// ni guarda nada; la clase mc-tab-off (section-tabs.css) oculta en pantalla y al imprimir sale todo.
import { mountTaskGrid } from './task-grid.js';
import { GRH_CONCEPTS, CONCEPT_GROUPS, conceptInfo, conceptLabel } from './grh-concept-dictionary.js';
export const NOVELTY_AREAS = Object.freeze([
  { id: 'aprobar', label: 'Aprobar lo del mes', hint: 'Revisá lo que preparó otra persona y aprobalo todo junto.', panels: ['#aprobar'] },
  { id: 'preparar', label: 'Preparar el mes', hint: 'Aguinaldo, docentes, diciembre, arraigo y redondeo como GRH.', panels: ['#aguinaldo', '#docentes', '#diciembre', '#arraigo-garantia', '#convivencia-grh'] },
  { id: 'cargar', label: 'Cargar novedades a uno o varios legajos', hint: 'Elegí legajos, concepto y unidades o importe.', panels: ['#ownNativeBulkNovelties'] },
  { id: 'lotes', label: 'Ver y cancelar lotes guardados', hint: 'Abrí un lote para aprobarlo, rechazarlo o cancelarlo.', panels: ['#ownNativeBulkNovelties', '#noveltyReferenceWorkspace'] },
  { id: 'fijas', label: 'Novedades fijas', hint: 'Las que se repiten cada mes hasta que vencen.', panels: ['#fixedNovelties'] },
  { id: 'archivos', label: 'Archivos, relojes y lotes anteriores', hint: 'Planilla, archivo TXT o CSV y preparte de relojes.', panels: ['#noveltyReferenceWorkspace'] },
]);
// Bloques que otro módulo crea después de cargar la pantalla: su área se conoce aunque todavía no existan.
const ALIASES = { 'para-aprobar': 'aprobar', aguinaldo: 'preparar', docentes: 'preparar', diciembre: 'preparar', 'arraigo-garantia': 'preparar', 'convivencia-grh': 'preparar',
  // La bandeja «Pendientes de aprobación» manda «Lotes de novedades» acá: lo que hay que ver son los lotes guardados.
  ownNativeBulkNovelties: 'lotes', lotesGuardados: 'lotes', batchesTitle: 'lotes', monthlyDecisions: 'lotes', monthlyAnnul: 'lotes', monthlyCorrection: 'lotes', detailPanel: 'lotes',
  fixedNovelties: 'fijas', noveltyReferenceWorkspace: 'archivos' };
export function noveltyAreaFor(id, doc = document) {
  if (!id) return null;
  if (NOVELTY_AREAS.some(a => a.id === id)) return id;
  if (ALIASES[id]) return ALIASES[id];
  const node = doc.getElementById(id); return node ? noveltyAreaOf(node) : null;
}
export function noveltyAreaOf(node) {
  if (!node?.closest) return null;
  if (node.closest('[data-n-batches],#lotes,#detailPanel')) return 'lotes';
  if (node.closest('#ownNativeBulkNovelties')) return 'cargar';
  if (node.closest('#noveltyReferenceWorkspace')) return 'archivos';
  if (node.closest('#fixedNovelties')) return 'fijas';
  if (node.closest('#aguinaldo,#docentes,#diciembre,#arraigo-garantia,#convivencia-grh')) return 'preparar';
  if (node.closest('#aprobar')) return 'aprobar';
  return null;
}
const start = () => {
  const host = document.querySelector('[data-novedades-tabs]'), page = document.getElementById('pageContent');
  if (!host || !page || host.querySelector('.mc-task-grid')) return;
  const nodes = area => area.panels.map(s => document.querySelector(s)).filter(Boolean);
  const all = () => [...new Set(NOVELTY_AREAS.flatMap(nodes))];
  // Un bloque sin permiso (hidden) o que todavía nadie llenó no ofrece su botón.
  const usable = area => nodes(area).some(n => !n.hidden && (n.childElementCount > 0 || n.textContent.trim()));
  const query = (() => { try { return new URL(location.href).searchParams; } catch { return new URLSearchParams(); } })();
  const fromQuery = query.has('fixedContractId') ? 'fijas' : query.has('batchId') ? 'lotes' : query.has('monthlyContractId') ? 'archivos' : null;
  const hashId = () => { let id = location.hash.slice(1); try { id = decodeURIComponent(id); } catch { /* se busca tal cual */ } return id; };
  let current = null, chosen = false, deep = false, wantedScroll = null, hint = null;
  const grid = mountTaskGrid({ host, items: NOVELTY_AREAS.map(a => ({ ...a, controls: a.id === 'lotes' ? 'lotesGuardados lotes detailPanel' : a.panels.map(s => s.slice(1)).join(' ') })),
    label: 'Tareas de Novedades', onPick: id => { chosen = true; show(id); if (location.hash !== '#' + id) history.pushState(null, '', location.pathname + location.search + '#' + id); bring(); } });
  if (!grid) return;
  const reference = document.getElementById('noveltyReferenceWorkspace');
  function apply() {
    if (current === null) return;
    const on = new Set(nodes(NOVELTY_AREAS.find(a => a.id === current)));
    for (const n of all()) { const off = !on.has(n); if (n.classList.contains('mc-tab-off') !== off) n.classList.toggle('mc-tab-off', off); }
    for (const a of NOVELTY_AREAS) page.classList.toggle('mc-novelty-area-' + a.id, a.id === current);
    // Lotes y Archivos están dentro del mismo bloque plegable: al mostrar el área se despliega.
    if ((current === 'lotes' || current === 'archivos') && reference && !reference.open) reference.open = true;
  }
  function show(id) {
    if (!NOVELTY_AREAS.some(a => a.id === id)) return false;
    if (current !== id) requestAnimationFrame(() => dispatchEvent(new Event('resize')));
    current = id; page.dataset.noveltyArea = id; grid.select(id); apply(); return true;
  }
  // Al elegir con la grilla, si el área quedó debajo de la pantalla se la acerca; la grilla sigue a mano arriba.
  function bring() { requestAnimationFrame(() => { const first = nodes(NOVELTY_AREAS.find(a => a.id === current)).find(n => n.getClientRects().length); if (first && first.getBoundingClientRect().top > innerHeight - 140) first.scrollIntoView({ block: 'start' }); }); }
  function refresh() {
    for (const a of NOVELTY_AREAS) grid.available(a.id, usable(a) || a.id === current);
    apply();
    if (wantedScroll) { const target = document.getElementById(wantedScroll); if (target && target.getClientRects().length) { wantedScroll = null; open(target); requestAnimationFrame(() => target.scrollIntoView({ block: 'start' })); } }
  }
  const open = target => { for (let d = target; d; d = d.parentElement?.closest('details')) if (d.tagName === 'DETAILS') d.open = true; };
  function followHash() {
    const id = hashId(); if (!id) { show(initial()); return; }
    const area = noveltyAreaFor(id); if (!area) return;
    deep = true; show(area);
    if (NOVELTY_AREAS.some(a => a.id === id) && id !== 'lotes' && id !== 'aprobar') return;
    const target = document.getElementById(id);
    if (target && target.getClientRects().length) { open(target); requestAnimationFrame(() => target.scrollIntoView({ block: 'start' })); } else wantedScroll = id;
  }
  const initial = () => fromQuery ?? 'cargar';
  // Algo de otra área necesita a la persona: si todavía no eligió nada, se muestra; si ya eligió, sólo se marca el botón.
  const attention = id => { if (!id || id === current) return; if (!chosen && !deep) show(id); else grid.attention(id); };
  // Lotes que esperan una decisión: sólo se marca su botón (no saca a nadie de donde está).
  globalThis.mcNoveltyAreaAttention = id => { hint = id; if (id !== current) grid.attention(id); };
  // Atajos, recorridos guiados y saltos internos traen el área del bloque que señalan.
  globalThis.mcSectionTabsReveal = node => { const area = noveltyAreaOf(node); if (area) { chosen = true; show(area); } };
  globalThis.mcSectionTabsShow = node => { const area = noveltyAreaOf(node); if (area) show(area); };
  document.addEventListener('click', e => {
    const jump = e.target.closest?.('[data-novelty-jump],[data-tab-jump]');
    if (jump) { const target = document.getElementById(jump.dataset.noveltyJump || jump.dataset.tabJump); const area = target && (jump.dataset.noveltyJump === 'ownNativeBulkNovelties' ? 'cargar' : noveltyAreaOf(target)); if (area) { chosen = true; show(area); } return; }
    // «Ver y aprobar ahora» del aviso de arriba: primero se muestra «Aprobar lo del mes», después el aviso lo trae.
    if (e.target.closest?.('[data-approve-jump]')) { chosen = true; show('aprobar'); if (location.hash !== '#aprobar') history.pushState(null, '', location.pathname + location.search + '#aprobar'); }
  }, true);
  // El aviso «Tenés N cosas para aprobar» aparece cuando esta cuenta puede aprobar algo: si nadie eligió otra área ni
  // vino con un enlace, la pantalla arranca en «Aprobar lo del mes».
  const watchBanner = () => { const banner = document.getElementById('para-aprobar'); if (banner && !banner.hidden && !chosen && !deep && current !== 'aprobar') show('aprobar'); };
  // La pantalla despliega «Otras cargas…» cuando algo de ahí necesita a la persona (un envío pendiente, una novedad
  // abierta desde una ficha): se muestra su área, o se marca su botón si la persona ya está en otra.
  if (reference) new MutationObserver(() => { if (!reference.open || current === 'lotes' || current === 'archivos') { hint = null; return; } if (hint) { hint = null; return; } attention('archivos'); }).observe(reference, { attributes: true, attributeFilter: ['open'] });
  // Bloques que llegan después (tarjetas, aviso), permisos que cambian y paneles que reescriben su clase.
  new MutationObserver(() => { refresh(); watchBanner(); }).observe(page, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  const watch = new MutationObserver(() => { refresh(); watchBanner(); });
  const observeAll = () => { for (const n of all()) if (!n.dataset.mcAreaWatched) { n.dataset.mcAreaWatched = '1'; watch.observe(n, { attributes: true, attributeFilter: ['hidden', 'class'], childList: true }); } const banner = document.getElementById('para-aprobar'); if (banner && !banner.dataset.mcAreaWatched) { banner.dataset.mcAreaWatched = '1'; watch.observe(banner, { attributes: true, attributeFilter: ['hidden'] }); } };
  new MutationObserver(observeAll).observe(page, { childList: true });
  observeAll();
  addEventListener('hashchange', followHash); addEventListener('popstate', followHash);
  if (hashId()) followHash(); else show(initial());
  if (fromQuery) deep = true;
  refresh();
};
if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start(); }

// Every concept field on this page (own flow, individual/quick load, sheet rows, TXT import) offers the same
// concept catalogue; movement fields suggest the usual values. Suggestions only: validation stays server-side.
const lists = () => {
  if (!document.getElementById('mcConceptList')) {
    const list = document.createElement('datalist'); list.id = 'mcConceptList';
    for (const c of [...GRH_CONCEPTS].sort((a, b) => Number(b.novelty) - Number(a.novelty) || b.uses - a.uses || Number(a.code) - Number(b.code))) {
      const o = document.createElement('option'); o.value = c.code; o.label = c.label + ' · ' + CONCEPT_GROUPS[c.group]; list.append(o);
    }
    const moves = document.createElement('datalist'); moves.id = 'mcMovementList';
    for (const [v, l] of [['standard', 'Normal'], ['adjustment', 'Ajuste']]) { const o = document.createElement('option'); o.value = v; o.label = l; moves.append(o); }
    document.body.append(list, moves);
  }
};
const isConcept = n => n.matches('#conceptSourceId,[data-n-import-concept]') || /concepto/i.test(n.getAttribute('aria-label') || '') || n.closest('td[data-label="Concepto"]');
const enhance = root => {
  for (const n of root.querySelectorAll ? root.querySelectorAll('input:not([type]),input[type=text],input[inputmode=numeric]') : []) {
    if (n.dataset.mcConceptList || n.hasAttribute('list') && n.getAttribute('list') !== 'mcConceptList') continue;
    if (n.id === 'movementType') continue; // a select with Spanish labels; the code stays the value
    if (!isConcept(n)) continue;
    n.setAttribute('list', 'mcConceptList'); n.setAttribute('autocomplete', 'off'); n.dataset.mcConceptList = '1';
    const hint = document.createElement('small'); hint.className = 'mc-concept-hint'; hint.setAttribute('aria-live', 'polite');
    const show = () => { const c = conceptInfo(n.value); hint.textContent = c ? conceptLabel(c) : ''; };
    n.addEventListener('input', show); n.addEventListener('change', show); n.after(hint); show();
  }
};
const startLists = () => { lists(); enhance(document); new MutationObserver(records => { for (const r of records) for (const node of r.addedNodes) if (node.nodeType === 1) enhance(node); }).observe(document.body, { childList: true, subtree: true }); };
if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startLists, { once: true }); else startLists(); }

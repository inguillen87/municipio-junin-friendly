// Paginador declarativo para tablas y listas largas: `data-mc-pager="10"` en el contenedor cuyos hijos directos son
// las filas o tarjetas (por ejemplo un <tbody>). Muestra de a una página, con buscador y «Anterior / Siguiente».
// Sólo presentación: no pide datos, no cambia filas ni usa el atributo `hidden`; al imprimir se ve la lista completa.
// `data-mc-pager-mode="more"`: en lugar de páginas, muestra las primeras filas con «Mostrar N más» y «Mostrar todas»
// («Mostrando 10 de 690 filas»). `data-mc-pager-key` conserva cuántas se veían y lo buscado cuando la pantalla vuelve a
// dibujar la misma tabla (por ejemplo al corregir una fila); queda sólo en memoria de la pestaña.
const fold = value => String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
let serial = 0;
const kept = new Map();
// Lo que se busca incluye lo escrito en los campos de la fila (tablas editables), no sólo su texto.
const rowText = n => n.textContent + ' ' + [...n.querySelectorAll('input,select,textarea')].map(f => f.value).join(' ');

export function mountListPager(box) {
  if (!box || box.dataset.mcPagerMounted) return null;
  box.dataset.mcPagerMounted = '1';
  const size = Math.max(3, Number.parseInt(box.dataset.mcPager, 10) || 10);
  const noun = box.dataset.mcPagerNoun || 'filas';
  const more = box.dataset.mcPagerMode === 'more', key = box.dataset.mcPagerKey || '';
  const table = box.closest('table');
  const anchor = table ? (table.parentElement?.matches('[class*="table"],[class*="scroll"]') ? table.parentElement : table) : box;
  const id = 'mcPager' + (++serial);
  const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const top = make('div', 'mc-pager mc-pager-top'), bottom = make('div', 'mc-pager mc-pager-bottom');
  const label = make('label', 'mc-pager-search'); const caption = make('span', '', 'Buscar en esta lista');
  const input = make('input'); input.type = 'search'; input.maxLength = 80; input.autocomplete = 'off'; input.placeholder = box.dataset.mcPagerPlaceholder || 'Escribí una palabra o un código';
  label.append(caption, input);
  // La pantalla ya tiene su propio buscador: `data-mc-pager-search="off"` deja sólo las páginas.
  if (box.dataset.mcPagerSearch === 'off') label.hidden = true;
  const status = make('p', 'mc-pager-status'); status.id = id; status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); input.setAttribute('aria-describedby', id);
  const prev = make('button', 'mc-pager-button', '‹ Anterior'), next = make('button', 'mc-pager-button', 'Siguiente ›'); prev.type = next.type = 'button';
  const where = make('span', 'mc-pager-where');
  const grow = make('button', 'mc-pager-button mc-pager-more'), every = make('button', 'mc-pager-button mc-pager-all', 'Mostrar todas'); grow.type = every.type = 'button';
  if (more) { top.classList.add('mc-pager-more-mode'); bottom.classList.add('mc-pager-more-mode'); }
  top.append(label, status); if (more) bottom.append(grow, every); else bottom.append(prev, where, next);
  anchor.before(top); anchor.after(bottom);
  const saved = key ? kept.get(key) : null;
  let page = 0, query = saved?.query ?? '', count = -1, limit = saved?.limit ?? size;
  if (query) input.value = query;
  const rows = () => [...box.children].filter(n => !n.matches('.mc-pager-keep'));
  function applyMore(keep) {
    const all = rows(), q = fold(query), matched = q ? all.filter(n => fold(rowText(n)).includes(q)) : all;
    if (!keep) limit = size;
    const shown = new Set(matched.slice(0, limit));
    for (const n of all) n.classList.toggle('mc-page-off', !shown.has(n));
    const long = all.length > size && !box.hidden;
    top.hidden = !long; bottom.hidden = !long || shown.size >= matched.length;
    status.textContent = !matched.length ? 'Ninguna de las ' + all.length + ' ' + noun + ' coincide con la búsqueda.'
      : 'Mostrando ' + shown.size + ' de ' + matched.length + ' ' + noun + (q ? ' encontradas (' + all.length + ' en total)' : '') + '.';
    const step = Math.min(size, matched.length - shown.size); grow.textContent = 'Mostrar ' + step + ' más'; every.textContent = 'Mostrar todas (' + matched.length + ')';
    count = all.length; if (key) kept.set(key, { limit, query });
  }
  function apply(keepPage) {
    if (more) return applyMore(keepPage);
    const all = rows(), q = fold(query), matched = q ? all.filter(n => fold(rowText(n)).includes(q)) : all;
    const pages = Math.max(1, Math.ceil(matched.length / size)); if (!keepPage) page = 0; page = Math.min(Math.max(0, page), pages - 1);
    const from = page * size, shown = new Set(matched.slice(from, from + size));
    for (const n of all) n.classList.toggle('mc-page-off', !shown.has(n));
    // Si la pantalla oculta la lista (por ejemplo al cambiar de tarjetas a tabla), sus controles también se retiran.
    const long = all.length > size && !box.hidden;
    top.hidden = !long; bottom.hidden = !long || pages < 2;
    status.textContent = !matched.length ? 'Ninguna de las ' + all.length + ' ' + noun + ' coincide con la búsqueda.'
      : 'Mostrando ' + (from + 1) + ' a ' + (from + shown.size) + ' de ' + matched.length + ' ' + noun + (q ? ' encontradas (' + all.length + ' en total)' : '') + '.';
    where.textContent = 'Página ' + (page + 1) + ' de ' + pages; prev.disabled = page === 0; next.disabled = page >= pages - 1;
    count = all.length;
  }
  const turn = step => { page += step; apply(true); const y = top.getBoundingClientRect().top; if (y < 0) top.scrollIntoView({ block: 'start' }); };
  prev.addEventListener('click', () => turn(-1)); next.addEventListener('click', () => turn(1));
  grow.addEventListener('click', () => { limit += size; apply(true); }); every.addEventListener('click', () => { limit = Infinity; apply(true); });
  input.addEventListener('input', () => { query = input.value; apply(false); });
  // Si la pantalla vuelve a dibujar la lista (otro filtro, datos nuevos) se pagina de nuevo desde el principio.
  new MutationObserver(() => apply(rows().length === count)).observe(box, { childList: true, attributes: true, attributeFilter: ['hidden'] });
  apply(Boolean(saved));
  return { refresh: () => apply(true) };
}

// La pantalla empieza una lista nueva (por ejemplo, otro lote): se olvida lo que se veía y lo buscado.
export function forgetListPager(key) { kept.delete(key); }
export function mountListPagers(root = document) { for (const box of root.querySelectorAll('[data-mc-pager]')) mountListPager(box); }
// Las listas que un módulo crea después de cargar la pantalla se paginan en cuanto aparecen.
const start = () => {
  mountListPagers();
  new MutationObserver(records => { for (const r of records) for (const node of r.addedNodes) if (node.nodeType === 1) { if (node.matches('[data-mc-pager]')) mountListPager(node); if (node.firstElementChild) mountListPagers(node); } }).observe(document.body, { childList: true, subtree: true });
};
if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start(); }

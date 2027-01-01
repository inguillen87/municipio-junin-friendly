// «¿Qué querés hacer?»: una grilla de botones grandes, uno por tarea, con una línea en lenguaje llano. Cada botón es un
// <button> real con aria-pressed (el elegido queda marcado) y aria-controls hacia los bloques que muestra. La pantalla
// decide qué hace cada botón (onPick); la grilla sólo dibuja, marca y avisa. Sólo presentación: no pide datos ni guarda nada.
let serial = 0;
export function mountTaskGrid({ host, items, onPick, title = '¿Qué querés hacer?', label = null, idPrefix = 'mcTab-', dense = false }) {
  if (!host || !Array.isArray(items) || !items.length) return null;
  const doc = host.ownerDocument;
  const href = new URL('task-grid.css', import.meta.url).href;
  if (![...doc.querySelectorAll('link[rel=stylesheet]')].some(l => l.href === href)) { const link = doc.createElement('link'); link.rel = 'stylesheet'; link.href = href; doc.head.append(link); }
  const nav = doc.createElement('nav'); nav.className = 'mc-task-grid' + (dense ? ' is-dense' : '');
  const heading = doc.createElement('h2'); heading.className = 'mc-task-grid-title'; heading.id = 'mcTaskGridTitle' + (++serial); heading.textContent = title;
  nav.setAttribute('aria-labelledby', heading.id); if (label) nav.setAttribute('aria-label', label);
  const list = doc.createElement('div'); list.className = 'mc-task-grid-list';
  const buttons = new Map();
  for (const item of items) {
    const b = doc.createElement('button'); b.type = 'button'; b.className = 'mc-task-grid-button'; b.id = idPrefix + item.id; b.dataset.area = item.id;
    b.setAttribute('aria-pressed', 'false'); if (item.controls) b.setAttribute('aria-controls', item.controls);
    const name = doc.createElement('span'); name.className = 'mc-task-grid-name'; name.textContent = item.label;
    const hint = doc.createElement('span'); hint.className = 'mc-task-grid-hint'; hint.textContent = item.hint || '';
    b.append(name, hint); b.addEventListener('click', () => onPick?.(item.id, b));
    list.append(b); buttons.set(item.id, b);
  }
  // Flechas para moverse entre botones (además de Tab): Inicio y Fin van al primero y al último.
  list.addEventListener('keydown', event => {
    const all = [...buttons.values()].filter(b => !b.hidden), at = all.indexOf(event.target); if (at < 0) return;
    const keys = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 };
    if (!(event.key in keys)) return; event.preventDefault(); all[(keys[event.key] + all.length) % all.length].focus();
  });
  nav.append(heading, list); host.append(nav);
  return {
    nav, buttons,
    select(id) { for (const [key, b] of buttons) { b.setAttribute('aria-pressed', String(key === id)); if (key === id) delete b.dataset.attention; } },
    available(id, on) { const b = buttons.get(id); if (b) b.hidden = !on; },
    attention(id) { const b = buttons.get(id); if (b && b.getAttribute('aria-pressed') !== 'true') b.dataset.attention = 'true'; },
  };
}

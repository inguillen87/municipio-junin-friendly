// MuniControl en vivo: el cuadro donde se pregunta. Se abre con el botón de arriba, con Ctrl K o con la barra (/).
import { nombrados, plano, responder, sugeridas } from './vivo-preguntas.js';

const LUPA = 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500L20 20', VOZ = 'M4 9v6h4l5 4V5L8 9zM16.500 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12', CANDADO = 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3';

export function armarPreguntas({ el, s, ico, boton, quieto, caja, entrada, datos, abrir }) {
  const campo = el('input', { type: 'search', placeholder: 'Por ejemplo: cuánto cuesta un aumento del 10 %', 'aria-label': 'Tu pregunta', autocomplete: 'off', enterkeyhint: 'search', spellcheck: 'false' }), panel = el('div', { clase: 'q-panel' }), voz = el('p', { clase: 'oculto', role: 'status' });
  let turno = 0, espera = 0, tecleo = 0;
  const callar = () => window.speechSynthesis?.cancel(), cerrar = () => { clearInterval(tecleo); callar(); if (caja.open) caja.close(); };
  const preguntar = t => { clearInterval(tecleo); campo.value = t; contestar(); campo.focus(); }, seguir = a => { cerrar(); abrir(a); };
  const chips = (titulo, xs) => el('div', { clase: 'q-chips' }, el('h3', {}, titulo), xs.map(t => el('button', { type: 'button', onclick: () => preguntar(t) }, t)));
  const leer = (b, r) => { if (speechSynthesis.speaking) { callar(); return; } const u = new SpeechSynthesisUtterance([r.entendi, r.valor, r.texto, ...(r.pasos ?? [])].filter(Boolean).map(t => t.replace(/[.:]$/, '')).join('. ').replace(/\$\s?([\d.,]+) M/g, '$1 millones de pesos').replace(/\$\s?([\d.,]+) mil/g, '$1 mil pesos').replace(/\$\s?([\d.]+)(,\d\d)?/g, '$1 pesos')); u.lang = 'es-AR'; u.onstart = () => b.setAttribute('aria-pressed', 'true'); u.onend = u.onerror = () => b.setAttribute('aria-pressed', 'false'); speechSynthesis.speak(u); };
  const barras = r => { const max = Math.max(...r.barras.map(b => Math.abs(b[1])), 1), plata = c => `${c < 0 ? '- ' : ''}$\u00a0${Math.abs(c) >= 1e8 ? (Math.abs(c) / 1e8).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' M' : Math.round(Math.abs(c) / 100).toLocaleString('es-AR')}`; return el('ul', { clase: 'q-rayas' + (r.iguales ? ' q-iguales' : '') }, r.barras.map(([t, v, x], i) => el('li', { clase: (r.marca === t ? 'q-marca-si ' : '') + (v < 0 ? 'q-resta' : ''), style: `--n:${i}` }, el('span', {}, t), el('i', { 'aria-hidden': 'true' }, el('b', { style: `width:${Math.max(1, Math.abs(v) / max * 100)}%` })), el('em', {}, x ?? plata(v))))); };

  const respuesta = r => el('section', { clase: 'q-responde' + (r.candado ? ' q-candado-si' : '') },
    el('div', { clase: 'q-dicho' }, el('p', {}, r.entendi), 'speechSynthesis' in window && !r.elegir && el('button', { type: 'button', clase: 'q-oir', 'aria-pressed': 'false', 'aria-label': 'Escuchar la respuesta', title: 'Escuchar la respuesta', onclick: ev => leer(ev.currentTarget, r) }, ico(VOZ))),
    el('p', { clase: 'q-valor' }, r.candado && ico(CANDADO), r.valor), r.texto && el('p', { clase: 'q-detalle' }, r.texto),
    r.pasos && el('ol', {}, r.pasos.map((p, i) => el('li', { style: `--n:${i}` }, p))), r.barras?.length > 0 && barras(r),
    r.elegir && el('div', { clase: 'q-elegir' }, r.elegir.map(p => el('button', { type: 'button', onclick: () => preguntar(p.pregunta) }, el('b', {}, p.nombre), p.detalle))),
    !r.elegir && el('div', { clase: 'q-pie' }, el('p', {}, r.fuente), r.accion && boton(r.accion.texto, () => seguir(r.accion), 'lima', { 'data-ir': true })));

  function contestar() {
    const x = datos(), t = campo.value, q = plano(t), r = responder(t, x), ideas = sugeridas(x), pantallas = q.length > 1 ? x.vistas.filter(([id, n]) => x.puede(id) && plano(n).split(' ').some(w => w.startsWith(q))) : [], gente = x.ve && q.length > 1 && !nombrados(q, x.personas).length ? x.personas.filter(p => plano(p.nombre).startsWith(q)).slice(0, 4) : [];
    const mio = ++turno; callar();
    const encontradas = (pantallas.length || gente.length) > 0 && el('div', { clase: 'q-halla' }, pantallas.map(([id, n, d]) => el('button', { type: 'button', onclick: () => seguir({ vista: id }) }, ico(d), el('b', {}, n), el('span', {}, 'Ir a la pantalla'))), gente.map(p => el('button', { type: 'button', onclick: () => preguntar(`¿Cuánto cobra ${p.nombre}?`) }, el('i', { 'aria-hidden': 'true' }, p.nombre[0]), el('b', {}, p.nombre), el('span', {}, `Legajo ${p.legajo}`))));
    panel.replaceChildren(...[encontradas, r && !(encontradas && q.split(' ').length === 1 && pantallas.length) && respuesta(r), !r && !encontradas && q.length > 2 && el('div', { clase: 'q-nada' }, el('h3', {}, 'Eso no lo sé contestar'), el('p', {}, 'Probá con otras palabras o con una de estas.')), chips(!q ? 'Para empezar' : r?.otras ? 'Seguí por acá' : 'También podés preguntar', (r?.otras ?? ideas.filter(i => !q || !plano(i).includes(q))).slice(0, q && r ? 3 : 6)), el('p', { clase: 'q-aclara' }, 'Contesta con los datos de este municipio inventado. Lo que escribís no sale de tu equipo.')].filter(Boolean));
    clearTimeout(espera); espera = setTimeout(() => { if (mio === turno && caja.open) voz.textContent = r ? [r.entendi, r.valor, r.texto].join('. ') : q.length > 2 && !encontradas ? 'Eso no lo sé contestar. Abajo hay preguntas de ejemplo.' : ''; }, 900);
  }
  const mostrar = (texto = '', { modal = false } = {}) => { clearInterval(tecleo); voz.textContent = ''; if (!caja.open) { if (modal) caja.showModal(); else caja.show(); } caja.classList.toggle('q-guiada', !modal); if (!texto || quieto || modal) { campo.value = texto; contestar(); } else { let n = 0; campo.value = ''; contestar(); panel.classList.add('q-espera'); tecleo = setInterval(() => { campo.value = texto.slice(0, ++n); if (n >= texto.length) { clearInterval(tecleo); panel.classList.remove('q-espera'); contestar(); } }, 38); } if (modal) { campo.focus(); campo.select(); } };

  caja.append(el('div', { clase: 'q-pregunta-arriba' }, ico(LUPA), campo, el('button', { type: 'button', clase: 'q-cerrar', 'aria-label': 'Cerrar', onclick: cerrar }, ico('M6 6l12 12M18 6L6 18'))), panel, voz);
  campo.addEventListener('input', () => { clearInterval(tecleo); panel.classList.remove('q-espera'); contestar(); });
  campo.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); panel.querySelector('[data-ir],.q-halla button,.q-elegir button')?.click(); } });
  // Flecha abajo y arriba recorren lo que se puede tocar, sin soltar el teclado.
  caja.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cerrar(); return; } if (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp') return; ev.preventDefault(); const xs = [campo, ...panel.querySelectorAll('button')], i = xs.indexOf(document.activeElement); xs[(i + (ev.key === 'ArrowDown' ? 1 : -1) + xs.length) % xs.length].focus(); });
  caja.addEventListener('click', ev => { if (ev.target === caja) cerrar(); }); caja.addEventListener('close', () => { clearInterval(tecleo); callar(); });
  entrada.addEventListener('click', () => mostrar('', { modal: true }));
  addEventListener('keydown', ev => { const atajo = (ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'k', barra = ev.key === '/' && !ev.target.matches('input,textarea,select'); if ((!atajo && !barra) || entrada.hidden) return; ev.preventDefault(); if (caja.open && caja.matches(':modal')) { campo.focus(); campo.select(); } else { if (caja.open) caja.close(); mostrar('', { modal: true }); } });
  if (/Mac|iP(hone|ad)/.test(navigator.platform)) { const k = entrada.querySelector('kbd'); if (k) k.textContent = '⌘ K'; }
  return { mostrar, cerrar };
}

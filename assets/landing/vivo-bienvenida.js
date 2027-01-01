// MuniControl en vivo: la bienvenida. Responde «¿qué es esto?» antes que nada y deja elegir por dónde entrar.
// También cierra la presentación. No guarda que ya se vio: al recargar, todo vuelve al principio.
const WHATSAPP = 'https://wa.me/5492613168608?text=' + encodeURIComponent('Hola Marcelo, vi MuniControl en vivo y quiero verlo con mi municipio.');
/** Quién es cada uno y qué va a encontrar. `va` es la pantalla donde empieza. Puro. */
export const PUERTAS = [
  { id: 'marta', rol: 'Conduce el municipio', que: 'Ve cuánto cuesta el mes y qué falta. Ningún sueldo con nombre.', va: 'tablero' },
  { id: 'pablo', rol: 'Prepara los sueldos', que: 'Resuelve marcas y novedades, y calcula las liquidaciones.', va: 'tablero' },
  { id: 'sofia', rol: 'Aprueba', que: 'Controla lo que preparó Pablo y lo firma.', va: 'novedades' },
  { id: 'carla', rol: 'Trabaja en el municipio', que: 'Ve su recibo y pide licencias desde el teléfono.', va: 'cuenta' },
];
/** Los textos de la entrada y del cierre. Puro. */
export const textos = (momento, personas, pasos) => (momento === 'fin'
  ? { titulo: 'Eso fue un mes completo.', texto: 'Ahora probalo vos. Elegí con quién entrar: todo vuelve al principio y lo que cambies se recalcula en el momento.', lado: '¿Con quién querés entrar?' }
  : { titulo: 'Esto es MuniControl, funcionando.', texto: `Es un municipio inventado, con ${personas} personas que no existen. Con él podés hacer un mes entero de sueldos: desde la marca en el reloj hasta el pago y el asiento contable.`, lado: 'O entrá como una de estas personas', pasos: `Son ${pasos} pasos y avanzás vos, con un botón.` });

/** Arma el cuadro. `el`, `s` y `boton` son los de vivo.js; `gente` da el nombre de cada uno. */
export function armarBienvenida({ caja, el, s, boton, gente, personas, pasos, entrar, presentar }) {
  let momento = 'inicio';
  const cerrar = () => { if (caja.open) caja.close(); };
  const rio = () => { const d = 'M6 66C40 66 44 26 82 26S124 74 164 74S208 34 246 34S290 62 328 62S372 18 414 18'; const nodos = [[6, 66], [57, 42], [108, 46], [164, 74], [208, 52], [246, 34], [290, 50], [328, 62], [372, 38], [414, 18]]; return s('svg', { viewBox: '-8 0 430 92', clase: 'b-rio', 'aria-hidden': 'true' }, s('path', { d, clase: 'rio' }), s('path', { d, clase: 'agua' }), nodos.map(([x, y], i) => s('circle', { cx: x, cy: y, r: 7, style: `--n:${i}` }))); };
  const puerta = ({ id, rol, que, va }, i) => el('li', {}, el('button', { type: 'button', clase: 'puerta p-' + id, style: `--n:${i}`, onclick: () => { const fin = momento === 'fin'; cerrar(); entrar(id, va, fin); } }, el('i', { 'aria-hidden': 'true' }, gente[id][0][0]), el('span', {}, el('b', {}, gente[id][0]), el('em', {}, rol), el('span', { clase: 'que' }, que))));
  function mostrar(cual = 'inicio') {
    momento = cual; const t = textos(cual, personas, pasos);
    const ver = boton(cual === 'fin' ? 'Verla de nuevo' : 'Mostrame cómo funciona', () => { cerrar(); presentar(0); }, cual === 'fin' ? 'b-clara' : 'lima b-grande');
    const hablar = cual === 'fin' && el('a', { clase: 'boton lima b-grande', href: WHATSAPP, target: '_blank', rel: 'noopener' }, 'Quiero verlo con mi municipio');
    caja.replaceChildren(
      el('div', { clase: 'b-dice' }, el('h1', { id: 'bienvenidaTitulo', tabindex: '-1' }, t.titulo), el('p', {}, t.texto), el('div', { clase: 'b-acciones' }, hablar, ver), t.pasos && el('p', { clase: 'b-chica' }, t.pasos), rio()),
      el('div', { clase: 'b-puertas' }, el('div', { clase: 'b-lado' }, el('h2', {}, t.lado), boton('Cerrar', cerrar, 'linea b-cerrar')), el('ul', {}, PUERTAS.map(puerta)), el('p', { clase: 'b-chica' }, 'Sin usuario ni clave. No se guarda nada y no hay datos de ninguna persona real. Los sueldos los calcula el mismo motor de la plataforma.')));
    caja.setAttribute('aria-labelledby', 'bienvenidaTitulo'); if (!caja.open) caja.showModal(); (hablar || ver).focus({ preventScroll: true }); caja.scrollTop = 0;
  }
  caja.addEventListener('pointermove', ev => { const r = caja.getBoundingClientRect(); caja.style.setProperty('--mx', ((ev.clientX - r.left) / r.width - .5).toFixed(3)); caja.style.setProperty('--my', ((ev.clientY - r.top) / r.height - .5).toFixed(3)); });
  return { mostrar, cerrar };
}

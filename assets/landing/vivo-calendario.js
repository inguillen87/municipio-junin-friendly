// MuniControl en vivo: un mes a la vista. Se toca o se arrastra un día; con teclado se usa la perilla de al lado, que mueve lo mismo.
import { diasDelMes } from './vivo-casos-modelo.js';

const DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
/** `marca(dia)` devuelve 0 (nada), 1 (adentro) o 2 (la punta). `elegir(dia)` es opcional: sin él, sólo se mira. */
export function calendario({ el, periodo, marca, elegir = null }) {
  const corre = (new Date(`${periodo}-01T12:00:00Z`).getUTCDay() + 6) % 7, celdas = [], tomar = ev => { const n = Number(document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-dia]')?.dataset.dia); if (n) elegir?.(n); };
  const caja = el('div', { clase: 'calendario' + (elegir ? ' toca' : ''), 'aria-hidden': 'true', onpointerdown: ev => { if (ev.pointerType === 'mouse' || ev.pointerType === 'pen') ev.preventDefault(); tomar(ev); }, onpointermove: ev => { if (ev.buttons) tomar(ev); } }, DIAS.map(x => el('b', {}, x)), Array.from({ length: corre }, () => el('span')));
  for (let n = 1; n <= diasDelMes(periodo); n++) { const celda = el('i', { 'data-dia': n, clase: (n + corre - 1) % 7 > 4 ? 'finde' : '' }, String(n)); celda.pinta = () => { const q = marca(n); celda.classList.toggle('on', q > 0); celda.classList.toggle('punta', q === 2); }; celdas.push(celda); caja.append(celda); }
  const pinta = () => celdas.forEach(x => x.pinta()); pinta(); return { caja, pinta };
}
/** Mueve la perilla que acompaña al calendario, como si la hubieran arrastrado. */
export const moverPerilla = (donde, clave, n) => { const p = donde.querySelector(`[data-clave=${clave}]`); if (p && p.value !== String(n)) { p.value = n; p.dispatchEvent(new Event('input')); } };

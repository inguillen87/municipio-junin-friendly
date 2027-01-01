// MuniControl en vivo: pantallas de altas, bajas y ajustes, presupuesto y la cuenta de quien trabaja.
// vivo.js le pasa sus herramientas y el estado; acá no se guarda nada aparte.
import * as M from './vivo-modelo.js';
import * as C from './vivo-circuitos.js';

const { pesos, corto } = M;
const CASOS = [
  ['baja', 'Una baja', 'Liquidación final: días, aguinaldo y vacaciones'],
  ['alta', 'Un alta a mitad de mes', 'Cobra desde el día que entró'],
  ['retro', 'Un retroactivo', 'La paritaria se firmó tarde: se pagan las diferencias'],
  ['corrige', 'Un recibo mal pagado', 'Se paga la diferencia; el original no se toca'],
];
const TIPOS = [['Vacaciones', 21, 7, 'Pedido desde el celular.'], ['Examen', 12, 2, 'Falta adjuntar la constancia.'], ['Cuidado de familiar', 10, 6, 'Pedido desde el celular.']];

export function pantallasDeMas({ el, s, boton, tarjeta, cabeza, soloSofia, estado, pintar, avisar, ir, cant, mes, grafico, personas, historia, novedadesBase, factorDelMes, PERIODO, LICENCIAS, empleada }) {
  const otra = () => (estado().otra ??= { caso: 'baja', dia: 15, entra: 16, pct: 6, meses: 3, horas: 6, sel: '', listos: {} });
  const quienBaja = personas.find(p => p.convenio === 1 && p.anios >= 11 && p.afiliado && p !== empleada), quienEntra = personas.find(p => p.convenio === 4 && p.anios <= 2), quienCorrige = personas[88];
  const cuenta = (titulo, piezas, total, nota) => [el('h3', {}, `¿De dónde sale «${titulo}»?`), el('div', { clase: 'cuenta' }, piezas.map((p, i) => (p.signo ? el('i', { style: `--n:${i}` }, p.signo) : el('span', { style: `--n:${i}` }, el('b', {}, p.texto), p.nombre && el('small', {}, p.nombre))))), el('p', { clase: 'igual' }, 'Da ', el('b', {}, pesos(total))), nota && el('p', { clase: 'nota' }, nota)];
  /** Perilla que recalcula mientras se mueve, sin volver a dibujar la pantalla entera. */
  const perilla = (texto, valor, min, max, paso, decir, alMover) => { const sale = el('output', {}, decir(valor)); let pedido = 0; return el('label', { clase: 'perilla' }, el('span', {}, texto, sale), el('input', { type: 'range', min, max, step: paso, value: valor, oninput: ev => { const v = Number(ev.target.value); sale.textContent = decir(v); pedido ||= requestAnimationFrame(() => { pedido = 0; alMover(Number(ev.target.value)); }); } })); };
  const renglones = (filas, elegido, alTocar) => el('ul', { clase: 'conceptos', 'data-k': 'otra' }, filas.map(([codigo, nombre, importe]) => { const resta = Number(codigo) >= 400 && Number(codigo) < 600; return el('li', {}, el('button', { type: 'button', 'aria-pressed': String(codigo === elegido), clase: resta ? 'menos' : '', onclick: () => alTocar(codigo) }, el('span', {}, nombre), el('b', {}, (resta ? '- ' : importe > 0 && alTocar.conSigno ? '+ ' : '') + pesos(importe)))); }));
  const calendario = (dia, desde, clase) => el('div', { clase: 'dias ' + clase, 'aria-hidden': 'true' }, Array.from({ length: 30 }, (_, i) => el('i', { clase: (desde ? i + 1 >= dia : i + 1 <= dia) ? 'si' : '' }, String(i + 1))));
  const quien = (p, neto, bajo) => el('div', { clase: 'arriba' }, el('div', {}, el('h2', {}, p.nombre), el('p', { clase: 'nota' }, `${M.CONVENIOS[p.convenio]}, ${cant(p.anios, 'año', 'años')} de antigüedad`)), el('b', { clase: 'neto' }, pesos(neto), el('small', {}, bajo)));
  const cierre = (id, texto) => { const o = otra(); return o.listos[id] ? el('p', { clase: 'sello si' }, `Aprobada por Sofía, ${o.listos[id]}. Sale con su propio recibo y su propio pago.`) : soloSofia(texto, () => { o.listos[id] = new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }); pintar(); avisar('Aprobada. El sueldo del mes no se tocó.'); }); };

  const casos = {
    baja(o) {
      const caja = el('div', { clase: 'otra-vista' }), mejor = Math.max(...historia().filter(h => Math.ceil(Number(h.periodo.slice(5)) / 6) === Math.ceil(Number(PERIODO.slice(5)) / 6) && h.periodo.slice(0, 4) === PERIODO.slice(0, 4)).map(h => h.filas.find(f => f.p.id === quienBaja.id).remunerativo), 0);
      const dibujar = () => {
        const f = C.baja(quienBaja, { periodo: PERIODO, dia: o.dia, mejor }), filas = [...f.conceptos].filter(([c, v]) => v && Number(c) < 600).map(([c, v]) => [c, C.NOMBRE[c], v]), sel = filas.some(x => x[0] === o.sel) ? o.sel : '210', x = C.explicar('final', f, sel), toca = c => { o.sel = c; dibujar(); };
        caja.replaceChildren(el('div', { clase: 'otra-recibo' }, quien(quienBaja, f.neto, 'se le paga al irse'), calendario(o.dia, false, 'sale'), renglones(filas, sel, toca)), el('div', { clase: 'otra-cuenta', tabindex: '0', role: 'group', 'aria-label': 'La cuenta' }, ...cuenta(C.NOMBRE[sel], x.piezas, x.total, sel === '220' ? 'Son las que le quedaban más las que ganó este año. No llevan aportes.' : sel === '210' ? 'Sobre el mejor sueldo del semestre, por los días trabajados.' : null).filter(Boolean)));
      };
      dibujar();
      return [perilla('Último día de trabajo', o.dia, 1, 30, 1, v => `${v} de ${mes(PERIODO).split(' ')[0]}`, v => { o.dia = v; delete o.listos.baja; dibujar(); }), caja, cierre('baja', 'Aprobar la baja')];
    },
    alta(o) {
      const caja = el('div', { clase: 'otra-vista' });
      const dibujar = () => {
        const f = C.alta(quienEntra, { periodo: PERIODO, dia: o.entra }), filas = [...f.conceptos].filter(([c, v]) => v && Number(c) < 600).map(([c, v]) => [c, M.NOMBRE[c], v]);
        caja.replaceChildren(el('div', { clase: 'otra-recibo' }, quien(quienEntra, f.neto, 'su primer sueldo'), calendario(o.entra, true, 'entra'), renglones(filas, '100', () => {})), el('div', { clase: 'otra-cuenta', tabindex: '0', role: 'group', 'aria-label': 'La cuenta' }, el('h3', {}, `Trabajó ${cant(f.dias, 'día', 'días')}`), el('div', { clase: 'cuenta' }, el('span', {}, el('b', {}, pesos(quienEntra.basico)), el('small', {}, 'básico del mes')), el('i', {}, '÷'), el('span', {}, el('b', {}, '30')), el('i', {}, '×'), el('span', {}, el('b', {}, String(f.dias)), el('small', {}, 'días'))), el('p', { clase: 'igual' }, 'Da ', el('b', {}, pesos(f.conceptos.get('100')))), el('p', { clase: 'nota' }, `El mes que viene, entero: ${pesos(f.entero)}.`)));
      };
      dibujar();
      return [perilla('Primer día de trabajo', o.entra, 1, 30, 1, v => `${v} de ${mes(PERIODO).split(' ')[0]}`, v => { o.entra = v; delete o.listos.alta; dibujar(); }), caja, cierre('alta', 'Aprobar el alta')];
    },
    retro(o) {
      const caja = el('div', { clase: 'otra-vista' });
      const dibujar = () => {
        const meses = Array.from({ length: o.meses }, (_, i) => o.meses - i).map(k => ({ periodo: M.mesMenos(PERIODO, k), novedades: M.novedadesDe(personas, 70 + k), basico: p => Math.round(p.basico * factorDelMes(k) / 100), pagado: historia()[5 - k] }));
        const r = C.retroactivo(personas, o.pct, meses), max = Math.max(1, ...r.porMes.map(m => m.total)), neto = M.sumar(r.filas, 'neto'), top = [...r.filas].sort((a, b) => b.neto - a.neto)[0];
        caja.replaceChildren(el('div', { clase: 'otra-recibo' }, el('div', { clase: 'arriba' }, el('div', {}, el('h2', {}, `Las ${personas.length} personas`), el('p', { clase: 'nota' }, `${cant(o.meses, 'mes ya pagado', 'meses ya pagados')}, recalculados con el básico nuevo`)), el('b', { clase: 'neto' }, pesos(neto), el('small', {}, 'a pagar ahora'))),
          el('ul', { clase: 'meses' }, r.porMes.map(m => el('li', {}, el('span', {}, mes(m.periodo)), el('span', { clase: 'barra', 'aria-hidden': 'true' }, el('i', { style: `width:${m.total / max * 100}%` })), el('b', {}, pesos(m.total)))))),
        el('div', { clase: 'otra-cuenta', tabindex: '0', role: 'group', 'aria-label': 'La cuenta' }, el('h3', {}, 'Qué le cuesta al municipio'), el('p', { clase: 'igual' }, el('b', {}, corto(M.sumar(r.filas, M.costo)))), el('p', { clase: 'nota' }, `Con aportes y contribuciones. A quien más le toca, ${top.p.nombre}: ${pesos(top.neto)}.`), el('p', { clase: 'nota' }, `${(personas.length * (o.meses + 1)).toLocaleString('es-AR')} sueldos calculados en ${Math.round(r.ms)} milésimas de segundo. Las asignaciones por hijo ya pagadas no se tocan.`)));
      };
      dibujar();
      return [el('div', { clase: 'dos-perillas' }, perilla('Aumento acordado', o.pct, 0, 20, 0.5, v => `${v.toLocaleString('es-AR')} %`, v => { o.pct = v; delete o.listos.retro; dibujar(); }), perilla('Meses para atrás', o.meses, 1, 5, 1, v => cant(v, 'mes', 'meses'), v => { o.meses = v; delete o.listos.retro; dibujar(); })), caja, cierre('retro', 'Aprobar el retroactivo')];
    },
    corrige(o) {
      const caja = el('div', { clase: 'otra-vista' }), nov = { ...novedadesBase().get(quienCorrige.id), ausencias: 0 };
      const dibujar = () => {
        const c = C.correccion(quienCorrige, nov, { extras50: nov.extras50 + o.horas }, PERIODO), toca = () => {}; toca.conSigno = true;
        caja.replaceChildren(el('div', { clase: 'otra-recibo' }, quien(quienCorrige, c.neto, 'recibo complementario'), el('div', { clase: 'antes-despues' }, el('p', {}, 'Se le pagó', el('b', {}, pesos(c.antes.neto))), el('i', { 'aria-hidden': 'true' }, '→'), el('p', {}, 'Le correspondía', el('b', {}, pesos(c.ahora.neto)))), renglones(c.partes.filter(x => Number(x.codigo) < 600).map(x => [x.codigo, M.NOMBRE[x.codigo], x.cambio]), '', toca)),
          el('div', { clase: 'otra-cuenta', tabindex: '0', role: 'group', 'aria-label': 'La cuenta' }, el('h3', {}, 'El recibo original queda igual'), el('p', {}, `Faltó cargar ${cant(o.horas, 'hora extra', 'horas extra')}. Se recalcula el mes, se compara renglón por renglón y se paga sólo lo que cambió.`), el('p', { clase: 'nota' }, 'Quedan los dos recibos, quién lo pidió, quién lo aprobó y por qué.')));
      };
      dibujar();
      return [perilla('Horas extra que faltó pagar', o.horas, 1, 20, 1, v => cant(v, 'hora', 'horas'), v => { o.horas = v; delete o.listos.corrige; dibujar(); }), caja, cierre('corrige', 'Aprobar la corrección')];
    },
  };

  return {
    otras() {
      const o = otra();
      return [cabeza('Altas, bajas y ajustes', 'Lo que no es el sueldo del mes. Cada cosa con su cálculo, su aprobación y su recibo.'),
        el('div', { clase: 'rejilla otras' }, el('div', { clase: 'pila' }, CASOS.map(([id, t, d]) => tarjeta('lote' + (o.caso === id ? ' elegido' : ''), el('button', { type: 'button', clase: 'abre', 'aria-pressed': String(o.caso === id), onclick: () => { o.caso = id; o.sel = ''; pintar(); } }, el('h2', {}, t), el('p', {}, d)), o.listos[id] ? el('p', { clase: 'sello si' }, '✓') : null))), tarjeta('otra', ...casos[o.caso](o)))];
    },
    presupuesto() {
      const e = estado(), base = M.liquidar(personas, novedadesBase(), { periodo: PERIODO }).filas, con = e.conParitaria, actual = con ? M.paritaria(personas, novedadesBase(), { ...e.par, periodo: PERIODO }).filas : base, p = C.presupuesto(base, actual), i = e.partida ?? 3, x = p[i], votado = p.reduce((a, b) => a + b.votado, 0), gasto = p.reduce((a, b) => a + b.gasto, 0), pasados = p.filter(y => y.resto < 0), max = Math.max(...p.map(y => Math.max(y.votado, y.gasto)));
      const anio = PERIODO.slice(0, 4), suma = `${e.par.porcentaje.toLocaleString('es-AR')} %`;
      return [cabeza('Presupuesto', `Lo que se votó para ${anio} contra lo que se va a gastar con el sueldo de hoy.`, el('button', { type: 'button', clase: 'boton linea', 'aria-pressed': String(Boolean(con)), onclick: () => { e.conParitaria = !con; pintar(); avisar(con ? 'Sin la paritaria: el costo de hoy.' : `Sumada la paritaria del ${suma} que está en Paritarias.`); } }, con ? `Con la paritaria del ${suma}` : `Sumar la paritaria del ${suma}`), boton('Cambiar la paritaria', () => ir('paritarias'), 'linea')),
        el('div', { clase: 'rejilla mitad' },
          tarjeta('', el('div', { clase: 'arriba' }, el('h2', {}, pasados.length ? `${cant(pasados.length, 'sector no llega', 'sectores no llegan')} a diciembre` : 'Alcanza para todo el año'), el('b', {}, corto(Math.abs(votado - gasto)), el('small', { clase: votado >= gasto ? 'baja' : 'sube' }, votado >= gasto ? 'de sobra' : 'faltan'))),
            el('ul', { clase: 'partidas' }, p.map((y, k) => el('li', {}, el('button', { type: 'button', 'aria-pressed': String(k === i), onclick: () => { e.partida = k; pintar(); } }, el('span', {}, el('b', {}, y.nombre), y.resto < 0 ? `Alcanza hasta ${C.MESES_DEL_ANIO[y.hasta]}` : `Sobran ${corto(y.resto)}`), el('span', { clase: 'partida' + (y.resto < 0 ? ' mal' : ''), 'aria-hidden': 'true' }, el('i', { style: `width:${y.gasto / max * 100}%` }), el('u', { style: `left:${y.votado / max * 100}%` })), el('em', {}, `${Math.round(y.gasto * 100 / y.votado)} %`)))))),
          tarjeta('', el('div', { clase: 'arriba' }, el('div', {}, el('h2', {}, x.nombre), el('p', { clase: x.resto < 0 ? 'alerta' : 'nota' }, x.resto < 0 ? `Faltan ${corto(-x.resto)}. El dinero alcanza hasta ${C.MESES_DEL_ANIO[x.hasta]}.` : `Llega a diciembre con ${corto(x.resto)} de sobra.`)), el('b', {}, corto(x.votado), el('small', {}, 'votado'))), grafico(x.acumulado, C.MESES_DEL_ANIO, 230, x.votado), el('p', { clase: 'nota' }, 'Lo gastado mes a mes, sumado. La línea cortada es lo votado. Junio y diciembre llevan el aguinaldo.')))];
    },
    micuenta() {
      const e = estado(), p = empleada, f = e.calc?.porId.get(p.id), listo = e.publicados && f, q = (e.pedir ??= { tipo: 0, dias: 3 }), [tipo, total, usados, nota] = TIPOS[q.tipo], quedan = total - usados, mio = LICENCIAS.findIndex(l => l[0] === p), respuesta = mio >= 0 ? e.licencias[mio] : null, filas = listo ? [...f.conceptos].filter(([c, v]) => v && Number(c) < 600) : [], sel = filas.some(([c]) => c === e.concepto) ? e.concepto : '100', x = listo ? M.explicar(f, e.calc.novedades.get(p.id), sel) : null;
      const mover = d => { q.dias = Math.max(1, Math.min(quedan, q.dias + d)); pintar(); };
      return [cabeza(`Hola, ${p.nombre.split(' ')[0]}.`, 'Así lo ve quien trabaja, desde su celular: lo suyo y nada más.'),
        el('div', { clase: 'rejilla micuenta' },
          tarjeta('', el('div', { clase: 'arriba' }, el('h2', {}, 'Mi recibo'), listo && el('b', { clase: 'neto' }, pesos(f.neto), el('small', {}, mes(PERIODO)))), listo ? renglones(filas.map(([c, v]) => [c, M.NOMBRE[c], v]), sel, c => { e.concepto = c; pintar(); }) : el('div', { clase: 'vacio' }, el('h2', {}, 'Todavía no está'), el('p', {}, 'Aparece solo cuando el mes se aprueba y los recibos se publican.'))),
          tarjeta('porque', ...(listo ? cuenta(M.NOMBRE[sel], x.piezas, x.total, x.condicion || 'Tocá otro renglón para ver su cuenta.') : [el('h3', {}, 'Cada importe, explicado'), el('p', { clase: 'nota' }, 'Cuando llegue el recibo, tocás un renglón y te muestra la cuenta con tus datos. Sin ir a la oficina a preguntar.')])),
          tarjeta('pedir', el('h2', {}, 'Pedir una licencia'), mio >= 0
            ? el('div', { clase: 'vacio' }, el('p', { clase: 'sello ' + (respuesta === 'no' ? 'no' : respuesta === 'si' ? 'si' : 'espera') }, respuesta === 'si' ? 'Aprobada' : respuesta === 'no' ? 'Rechazada' : 'Esperando respuesta'), el('h2', {}, `${LICENCIAS[mio][1]}, ${cant(LICENCIAS[mio][2], 'día', 'días')}`), el('p', {}, respuesta ? 'Ya tenés la respuesta, con fecha y nombre.' : 'Pablo ya la ve en Licencias, con tu saldo al lado.'), respuesta ? null : boton('Ver cómo la recibe Pablo', () => { e.quien = 'pablo'; ir('licencias'); }, 'teal'))
            : [el('div', { clase: 'tipos', role: 'group', 'aria-label': 'Tipo de licencia' }, TIPOS.map(([t], k) => el('button', { type: 'button', 'aria-pressed': String(k === q.tipo), onclick: () => { q.tipo = k; q.dias = Math.min(q.dias, TIPOS[k][1] - TIPOS[k][2]); pintar(); } }, t))),
              el('div', { clase: 'saldo' }, el('div', { clase: 'anillo' }, s('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, s('circle', { cx: 50, cy: 50, r: 40 }), s('circle', { cx: 50, cy: 50, r: 40, pathLength: 100, 'stroke-dasharray': `${(quedan - q.dias) / total * 100} 100` })), el('b', {}, String(quedan - q.dias)), el('span', {}, 'te quedan')), el('div', { clase: 'contador', role: 'group', 'aria-label': 'Días' }, boton('−', () => mover(-1), 'linea', { 'aria-label': 'Un día menos', disabled: q.dias <= 1 }), el('b', { 'aria-live': 'polite' }, cant(q.dias, 'día', 'días')), boton('+', () => mover(1), 'linea', { 'aria-label': 'Un día más', disabled: q.dias >= quedan }))),
              boton('Pedir', () => { LICENCIAS.push([p, tipo, q.dias, total, usados, nota]); pintar(); avisar('Pedida. Le llega a Pablo con tu saldo ya calculado.'); }, 'lima')]))];
    },
  };
}

// MuniControl en vivo: el lado de quien trabaja (su recibo y sus licencias) y las altas y bajas.
// Muestra lo que la plataforma ya tiene: «Mis recibos», «Mis licencias» y la liquidación final. Todo inventado, nada se guarda.
import * as M from './vivo-modelo.js';

/** Saldo de quien pide: [días por año, días usados]. */
export const SALDOS = { Vacaciones: [21, 7], Examen: [12, 0], 'Cuidado de familiar': [10, 2] };
const AVISO = { Vacaciones: 'Personal mira cuántos quedan en el sector.', Examen: 'Después se agrega la constancia.', 'Cuidado de familiar': 'Se agrega el certificado.' };

export function pantallasMas({ el, s, ico, boton, cabeza, tarjeta, bajar, avisar, cant, mes, ahora, pintar, pasarA, estado, carla, baja, ingresa, historia, dia, recibo, pdf, soloSofia, periodo, siguiente }) {
  const { pesos } = M, anillo = (quedan, total) => el('div', { clase: 'anillo' + (quedan < 1 ? ' corto' : '') }, s('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, s('circle', { cx: 50, cy: 50, r: 40 }), s('circle', { cx: 50, cy: 50, r: 40, pathLength: 100, 'stroke-dasharray': `${Math.max(0, Math.min(1, quedan / total)) * 100} 100` })), el('b', {}, String(quedan)), el('span', {}, quedan === 1 ? 'día libre' : 'días libres'));
  const SELLO = { si: ['si', 'Aprobada'], no: ['no', 'Rechazada'] }, sello = v => el('em', { clase: 'estado ' + (SELLO[v]?.[0] ?? 'espera') }, SELLO[v]?.[1] ?? 'En revisión');

  function telefonoRecibo(e) {
    const f = e.publicados ? e.calc.porId.get(carla.id) : null, dias = f?.conceptos.get('400') ?? 0, anteriores = [...historia()].reverse();
    if (!f) return [el('div', { clase: 'aun' }, ico('M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6'), el('h2', {}, `El de ${mes(periodo)} todavía no salió`), el('p', {}, 'Aparece acá apenas esté aprobado. No hace falta llamar.')),
      el('h2', {}, 'Los anteriores'), el('ul', { clase: 'mios' }, anteriores.map(m => { const x = m.filas.find(y => y.p.id === carla.id); return el('li', {}, el('span', {}, el('b', {}, mes(m.periodo)), pesos(x.neto)), bajar('PDF', () => pdf([x], m.periodo, `recibo-${m.periodo}.pdf`), 'chico', `Bajar el recibo de ${mes(m.periodo)} en PDF`)); }))];
    const d = recibo(f), filas = (lista, menos) => lista.map(([n, v]) => el('p', { clase: menos ? 'menos' : '' }, n, el('b', {}, (menos ? '-\u00a0' : '') + pesos(v))));
    return [el('div', { clase: 'cobra' }, el('span', {}, `Cobrás por ${mes(periodo)}`), el('b', {}, pesos(d.neto))),
      el('p', { clase: 'porque-si ' + (dias ? 'no' : 'si') }, dias ? `Se descontaron los 2 días: la licencia ${e.licencias[0] === 'no' ? 'fue rechazada' : 'no está aprobada'}.` : 'Tu licencia está aprobada: no se te descontó ningún día.'),
      el('div', { clase: 'detalle', 'data-k': 'detalle', tabindex: '0', role: 'group', 'aria-label': 'Detalle del recibo' }, filas(d.haberes), filas(d.descuentos, true)),
      bajar('Bajar mi recibo en PDF', () => pdf([f], periodo, 'mi-recibo.pdf'), 'ancho-total')];
  }
  function telefonoLicencias(e) {
    const p = e.pide, [total, usados] = SALDOS[p.tipo], tomados = e.pedidos.filter((x, i) => x[1] === p.tipo && e.licencias[i + 4] !== 'no').reduce((t, x) => t + x[2], 0), libres = total - usados - tomados, alcanza = p.dias <= libres;
    const sumar = n => { p.dias = Math.max(1, Math.min(30, p.dias + n)); pintar(); };
    return [el('ul', { clase: 'mios' }, [[null, 'Enfermedad', 2], ...e.pedidos].map(([, t, d], i) => [t, d, e.licencias[i ? i + 3 : 0]]).reverse().map(([t, d, v]) => el('li', {}, el('span', {}, el('b', {}, `${t}, ${cant(d, 'día', 'días')}`), t === 'Enfermedad' ? 'Con certificado' : 'Enviada recién'), sello(v)))),
      el('h2', {}, 'Pedir otra'), el('div', { clase: 'dos-botones', role: 'group', 'aria-label': 'Tipo de licencia' }, Object.keys(SALDOS).map(t => el('button', { type: 'button', 'aria-pressed': String(p.tipo === t), onclick: () => { p.tipo = t; pintar(); } }, t === 'Cuidado de familiar' ? 'Familiar' : t))),
      el('div', { clase: 'pedir' }, anillo(Math.max(0, libres - p.dias), total), el('div', {}, el('div', { clase: 'pasos' }, boton('−', () => sumar(-1), 'linea', { 'aria-label': 'Un día menos', disabled: p.dias <= 1 }), el('b', { 'aria-live': 'polite' }, cant(p.dias, 'día', 'días')), boton('+', () => sumar(1), 'linea', { 'aria-label': 'Un día más', disabled: p.dias >= 30 })), el('p', { clase: alcanza ? 'nota' : 'alerta' }, alcanza ? AVISO[p.tipo] : libres > 0 ? `Te ${libres === 1 ? 'queda 1 día' : `quedan ${libres} días`}.` : 'No te quedan días.'))),
      boton(e.pedidos.length >= 2 ? 'Ya mandaste dos pedidos' : 'Mandar el pedido', () => { e.pedidos.push([carla, p.tipo, p.dias, total, usados + tomados, `Lo pidió recién desde el teléfono, ${ahora()}.`]); p.dias = 1; pintar(); avisar('Enviado. Ya está en la pantalla de Personal, con tu saldo al lado.'); }, 'teal ancho-total', { disabled: !alcanza || e.pedidos.length >= 2 })];
  }

  return {
    cuenta() {
      const e = estado(), v = e.licencias[0], f = e.calc?.porId.get(carla.id), dias = f?.conceptos.get('400') ?? 0, nuevos = e.pedidos.filter((_, i) => !e.licencias[i + 4]).length;
      const ver = (texto, quien, vista) => boton(texto, () => pasarA(quien, vista), 'chico linea');
      const PASOS = [
        ['C', 'Carla avisa desde el teléfono', nuevos ? `Recién mandó ${cant(nuevos, 'pedido más', 'pedidos más')}.` : 'Dos días de enfermedad, con el certificado.', true, null],
        ['P', 'Pablo decide con el saldo a la vista', v === 'si' ? 'La aprobó: esos días no se descuentan.' : v === 'no' ? 'La rechazó, y Carla ve la respuesta.' : 'Todavía no contestó.', Boolean(v) && !nuevos, ver(v && !nuevos ? 'Ver' : 'Verlo como Pablo', 'pablo', 'licencias')],
        ['P', 'El sueldo sale con esa decisión', f ? (dias ? `Quedaron 2 días descontados: ${pesos(dias)}.` : 'Sin descuentos por ausencia.') : 'Falta calcular el mes.', Boolean(f), ver(f ? 'Ver' : 'Ir a calcular', 'pablo', 'calcular')],
        ['S', 'Sofía lo aprueba', e.aprobado ? `Aprobado a las ${e.aprobado}.` : 'No lo aprueba quien lo preparó.', Boolean(e.aprobado), ver(e.aprobado ? 'Ver' : 'Verlo como Sofía', 'sofia', 'aprobar')],
        ['C', 'Carla tiene su recibo', e.publicados ? 'Ya lo puede bajar.' : 'Le aparece solo cuando se publica.', e.publicados, e.aprobado && !e.publicados ? ver('Publicar como Sofía', 'sofia', 'recibos') : null],
      ], sigue = PASOS.findIndex(p => !p[3]);
      const solapa = (id, t) => el('button', { type: 'button', clase: id === 'oficina' ? 'solo-chico' : '', 'aria-pressed': String(e.tel === id), onclick: () => { e.tel = id; pintar(); } }, t);
      return [cabeza('Mi cuenta', 'Carla ve sólo lo suyo, desde el teléfono. Y cada cosa que manda sigue su camino en la oficina.'),
        el('div', { clase: 'rejilla micuenta' + (e.tel === 'oficina' ? ' oficina' : '') },
          el('section', { clase: 'telefono', 'aria-label': 'Teléfono de Carla' }, el('div', { clase: 'hola' }, el('i', { 'aria-hidden': 'true' }, carla.nombre[0]), el('span', {}, el('b', {}, `Hola, ${carla.nombre.split(' ')[0]}`), `Legajo ${carla.legajo}`)), el('div', { clase: 'dos-botones', role: 'group', 'aria-label': 'Qué querés ver' }, solapa('recibo', 'Mis recibos'), solapa('licencias', 'Mis licencias'), solapa('oficina', 'En la oficina')), el('div', { clase: 'pantalla', 'data-k': 'pantalla' }, (e.tel === 'recibo' ? telefonoRecibo : telefonoLicencias)(e))),
          tarjeta('ida-y-vuelta', el('h2', {}, 'De un lado y del otro'), el('ol', {}, PASOS.map(([quien, t, d, ok, accion], i) => el('li', { clase: (ok ? 'ok' : i === sigue ? 'sigue' : '') + (quien === 'C' ? ' suyo' : ''), style: `--n:${i}` }, el('i', { 'aria-hidden': 'true' }, ok ? '✓' : quien), el('div', {}, el('b', {}, t, el('span', { clase: 'oculto' }, ok ? ', listo' : i === sigue ? ', es lo que sigue' : ', pendiente')), el('p', {}, d)), accion)))))];
    },

    movimientos() {
      const e = estado(), a = e.alta, b = e.baja, m = historia().at(-1), habitual = m.filas.find(f => f.p.id === baja.id).remunerativo, total = el('b', { clase: 'enorme' }), lista = el('ul', { clase: 'conceptos' }), cuenta = el('div', { clase: 'cuenta' }), vDia = el('output'), vVac = el('output'), titulo = el('h3'), costo = el('p', { clase: 'nota' }); let pedido = 0;
      const primero = M.liquidar([ingresa], new Map(), { periodo: siguiente }).filas[0].neto;
      const hacer = () => {
        pedido = 0; const r = M.liquidacionFinal(baja, { periodo: siguiente, dia: b.dia, vacaciones: b.vacaciones, mensual: habitual }), f = r.filas[0], codigos = [...f.conceptos].filter(([c, v]) => v && Number(c) < 600), cod = codigos.some(c => c[0] === b.concepto) ? b.concepto : codigos[0][0], x = M.explicar(f, {}, cod, { tipo: 'final', extra: r.extra }), menos = c => Number(c) >= 400, tenia = lista.contains(document.activeElement);
        total.textContent = pesos(f.neto); costo.textContent = `Costo para el municipio: ${pesos(f.bruto + f.patronal)}`; vDia.textContent = `${b.dia} de ${mes(siguiente).split(' ')[0]}`; vVac.textContent = cant(b.vacaciones, 'día', 'días');
        lista.replaceChildren(...codigos.map(([c, v]) => el('li', {}, el('button', { type: 'button', 'aria-pressed': String(c === cod), clase: menos(c) ? 'menos' : '', onclick: () => { b.concepto = c; hacer(); } }, el('span', {}, M.NOMBRE[c]), el('b', {}, (menos(c) ? '-\u00a0' : '') + pesos(v)))))); if (tenia) lista.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
        titulo.textContent = `¿De dónde sale «${M.NOMBRE[cod]}»?`; cuenta.replaceChildren(...x.piezas.map((p, i) => p.signo ? el('i', { style: `--n:${i}` }, p.signo) : el('span', { style: `--n:${i}` }, el('b', {}, p.texto), p.nombre && el('small', {}, p.nombre))));
      }, pedir = () => { pedido ||= requestAnimationFrame(hacer); };
      const perilla = (t, k, min, max, salida) => el('label', { clase: 'perilla' }, el('span', {}, t, salida), el('input', { type: 'range', min, max, value: b[k], disabled: Boolean(b.ok), oninput: ev => { b[k] = Number(ev.target.value); pedir(); } })); hacer();
      const PAPELES = [['Documento y CUIL', 'Controlados', true], ['Designación', 'Resolución 52, inventada', true], ['Convenio y jornada', `${M.CONVENIOS[ingresa.convenio]}, ${ingresa.jornada} h por mes`, true], ['Cuenta para cobrar', a.cuenta ? 'Cargada' : 'Falta: sin esto no se le puede pagar', a.cuenta]];
      const cara = (p, t) => el('header', {}, el('i', { 'aria-hidden': 'true' }, p.nombre[0]), el('div', {}, el('h2', {}, `${p.nombre} ${t}`), el('p', { clase: 'nota' }, `${M.SECTORES[p.sector]}. ${M.CONVENIOS[p.convenio]}`)));
      return [cabeza('Altas y bajas', `Lo que pasa en ${mes(siguiente)}: quién entra, quién se va y cuánto se le paga.`),
        el('div', { clase: 'dos-botones solo-chico', role: 'group', 'aria-label': 'Qué movimiento ver' }, [['entra', `${ingresa.nombre} entra`], ['sale', `${baja.nombre} se va`]].map(([id, t]) => el('button', { type: 'button', 'aria-pressed': String(e.mov === id), onclick: () => { e.mov = id; pintar(); } }, t))),
        el('div', { clase: 'rejilla movimientos ' + e.mov },
          tarjeta('ficha entra-alguien', cara(ingresa, 'empieza'), el('ul', { clase: 'pruebas' }, PAPELES.map(([t, d, ok], i) => el('li', { clase: ok ? 'ok' : 'no', style: `--n:${i}` }, el('i', { 'aria-hidden': 'true' }, ok ? '✓' : '!'), el('span', {}, el('b', {}, t), d), !ok && boton('Cargar', () => { a.cuenta = true; pintar(); avisar('Cuenta cargada. Ya se puede aprobar el alta.'); }, 'chico linea')))), el('p', { clase: 'nota' }, `Primer sueldo completo, sin horas extra: ${pesos(primero)}`),
            a.ok ? el('p', { clase: 'sello si' }, `Sofía lo aprobó a las ${a.ok}. Ya está en el padrón de ${mes(siguiente).split(' ')[0]}.`) : a.cuenta ? soloSofia('Aprobar el alta', () => { a.ok = ahora(); pintar(); avisar('Alta aprobada: entra en relojes, licencias y sueldo sin volver a cargar nada.'); }) : el('p', { clase: 'alerta' }, 'Se aprueba cuando esté completo.')),
          tarjeta('ficha se-va', cara(baja, 'renuncia'), el('div', { clase: 'perillas-dos' }, perilla('Último día', 'dia', 1, 30, vDia), perilla('Vacaciones sin gozar', 'vacaciones', 0, 30, vVac)), el('div', { clase: 'final' }, el('div', {}, lista), el('div', { clase: 'porque' }, titulo, cuenta)), el('div', { clase: 'cierre' }, el('div', {}, el('span', {}, 'Cobra al irse'), total, costo), b.ok ? el('p', { clase: 'sello si' }, `Aprobada, ${b.ok}`) : soloSofia('Aprobar la liquidación final', () => { b.ok = ahora(); pintar(); avisar('Aprobada: sale su recibo y deja de estar en el mes que sigue.'); }, 'lima'))))];
    },
  };
}

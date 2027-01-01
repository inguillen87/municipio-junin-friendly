// MuniControl en vivo: la pantalla «Otras liquidaciones». Recibe de vivo.js las piezas con que se arma todo lo demás.
import * as M from './vivo-modelo.js';
import * as C from './vivo-casos-modelo.js';

// El signo y el número van siempre en el mismo renglón.
const junto = t => t.replace(/\$ /g, '$\u00a0'), pesos = c => junto(M.pesos(c)), corto = c => junto(M.corto(c)), TODOS = [1, 2, 3, 4], DIAS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'], plata = c => (c / 100).toFixed(2);
const ICONO = { final: 'M10 5H5v14h5M14 8l4 4-4 4M18 12H9', alta: 'M14 5h5v14h-5M10 8l4 4-4 4M14 12H5', retro: 'M4 12a8 8 0 1 0 3-6.2M4 4v4h4M12 8v4l3 2', olvido: 'M12 8v5M12 16h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', vacaciones: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19', quincena: 'M5 5h14v15H5zM5 10h14M12 10v10M9 3v4M15 3v4', bono: 'M4 9h16v11H4zM4 13h16M12 9v11M12 9c-5 0-5-5-2-5 1.500 0 2 2 2 5zM12 9c5 0 5-5 2-5-1.500 0-2 2-2 5z', sac: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6' };
const PREGUNTA = { final: '¿Qué le corresponde al irse?', alta: '¿Cuánto cobra el primer mes?', retro: '¿Cuánto falta pagar de los meses anteriores?', olvido: 'Aparecieron horas con el mes ya pagado', vacaciones: '¿Cuánto cobra por las vacaciones?', quincena: '¿Cuánto se paga a mitad de mes?', bono: '¿Cuánto sale un bono?' };
/** Días de vacaciones según la antigüedad. Escala inventada. */
export const corresponden = anios => (anios < 5 ? 10 : anios < 10 ? 15 : anios < 15 ? 20 : anios < 20 ? 25 : 30);
export const casosIniciales = () => ({ elegido: 'final', listos: {}, concepto: {}, final: { persona: 52, dia: 18, pendientes: 12 }, alta: { convenio: 2, dia: 12 }, retro: { porcentaje: 12, meses: 3, convenios: TODOS }, olvido: { persona: 75, horas: 12 }, vacaciones: { persona: 30, dia: 11, dias: 10 }, quincena: { convenios: [2] }, bono: { monto: 15000000, proporcional: false, convenios: TODOS } });

let pedido = 0;   // el último pedido de cálculo manda: los anteriores se abandonan
export function pantallaCasos(k) {
  const { el, s, boton, tarjeta, cabeza, ico, barra, cant, avisar, pintar, ir, soloSofia, bajar, descargar, ahora, mes, periodo, personas, historia, e } = k, c = e.casos, id = c.elegido, d = c[id], listo = c.listos[id], fijo = Boolean(listo) || e.quien !== 'pablo', grupo = ['retro', 'quincena', 'bono'].includes(id), fin = C.diasDelMes(periodo), nombre = x => C.nombre(id, x);
  const salida = el('div', { clase: 'salida' }), mira = el('output', { clase: 'mira', 'aria-hidden': 'true' }), [titulo, tipo] = C.CASOS[id], turno = ++pedido;

  // Quien aprueba no cambia los datos: si los cambiara, aprobaría lo propio.
  // ── Piezas ──
  const control = (texto, clave, min, max, paso, ver) => { const o = el('output'), poner = () => { o.textContent = ver(d[clave]); }; poner(); return el('label', { clase: 'perilla' }, el('span', {}, texto, o), el('input', { type: 'range', min, max, step: paso, value: d[clave], 'data-clave': clave, oninput: ev => { d[clave] = Number(ev.target.value); poner(); cambiar(); } })); };
  const convenios = () => el('fieldset', { clase: 'quienes' }, el('legend', {}, 'A quiénes'), Object.entries(M.CONVENIOS).map(([n, t]) => el('label', {}, el('input', { type: 'checkbox', checked: d.convenios.includes(Number(n)), onchange: ev => { d.convenios = ev.target.checked ? [...d.convenios, Number(n)].sort() : d.convenios.filter(x => x !== Number(n)); cambiar(); } }), t)));
  const quien = (p, detalle) => el('div', { clase: 'quien' }, el('i', { 'aria-hidden': 'true' }, p.nombre[0]), el('span', {}, el('b', {}, p.nombre), detalle), id !== 'alta' && boton('Otra persona', () => { d.persona = (d.persona + 37) % personas.length; if ('dias' in d) d.dias = Math.min(d.dias, corresponden(personas[d.persona].anios)); pintar(); }, 'chico linea', { disabled: fijo }));
  /** El mes a la vista: se toca o se arrastra un día. Con teclado se usa la perilla de al lado, que mueve lo mismo. */
  const celdas = [], calendario = (clave, marca) => {
    const corre = (new Date(`${periodo}-01T12:00:00Z`).getUTCDay() + 6) % 7, tomar = ev => { const n = Number(document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-dia]')?.dataset.dia); if (!n || !clave || fijo || d[clave] === n) return; d[clave] = n; const perilla = datos.querySelector(`[data-clave=${clave}]`); if (perilla) { perilla.value = n; perilla.dispatchEvent(new Event('input')); } else cambiar(); };
    const caja = el('div', { clase: 'calendario' + (clave && !fijo ? ' toca' : ''), 'aria-hidden': 'true', onpointerdown: ev => { if (ev.pointerType === 'mouse' || ev.pointerType === 'pen') ev.preventDefault(); tomar(ev); }, onpointermove: ev => { if (ev.buttons) tomar(ev); } }, DIAS.map(x => el('b', {}, x)), Array.from({ length: corre }, () => el('span')));
    for (let n = 1; n <= fin; n++) { const celda = el('i', { 'data-dia': n, clase: (n + corre - 1) % 7 > 4 ? 'finde' : '' }, String(n)); celda.pinta = () => { const q = marca(n); celda.classList.toggle('on', q > 0); celda.classList.toggle('punta', q === 2); }; celda.pinta(); celdas.push(celda); caja.append(celda); }
    return caja;
  };

  // ── Resultado para una persona: su recibo y la cuenta de cada renglón ──
  const resta = x => Number(x) >= 400 && Number(x) < 600;
  const unRecibo = (r, notas) => {
    const f = r.filas[0], codigos = [...f.conceptos].filter(([, v]) => v), propios = codigos.filter(([x]) => Number(x) < 600), ver = propios.some(([x]) => x === c.concepto[id]) ? c.concepto[id] : propios.find(([x]) => x === { final: '182', vacaciones: '150', olvido: '120' }[id])?.[0] ?? propios[0]?.[0], x = ver && C.explicar(r, f, ver);
    const haberes = propios.filter(([y]) => !resta(y)).map(([y, v]) => [nombre(y), v]), descuentos = propios.filter(([y]) => resta(y)).map(([y, v]) => [nombre(y), v]);
    return [el('div', { clase: 'arriba' }, el('div', {}, el('h2', {}, tipo), el('p', { clase: 'nota' }, `Al municipio le cuesta ${pesos(f.bruto + f.patronal)}`)), el('b', { clase: 'neto' }, pesos(f.neto), el('small', {}, 'a cobrar'))),
      el('ul', { clase: 'conceptos' }, propios.map(([y, v]) => el('li', {}, el('button', { type: 'button', 'aria-pressed': String(y === ver), clase: resta(y) ? 'menos' : '', onclick: () => { c.concepto[id] = y; mostrar(unRecibo(r, notas)); salida.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); } }, el('span', {}, nombre(y)), el('b', {}, (resta(y) ? '- ' : '') + pesos(v)))))),
      x && el('div', { clase: 'porque aca' }, el('h3', {}, `¿De dónde sale «${nombre(ver)}»?`), el('div', { clase: 'cuenta' }, x.piezas.map((p, i) => (p.signo ? el('i', { style: `--n:${i}` }, p.signo) : el('span', { style: `--n:${i}` }, el('b', {}, p.texto), p.nombre && el('small', {}, p.nombre)))))),
      notas && el('p', { clase: 'aparte' }, notas),
      pie(`${f.p.nombre}, ${pesos(f.neto)}`, () => descargar(`${id}-ejemplo.pdf`, m => m.recibosPdf({ organismo: M.MUNICIPIO, periodo: `${mes(periodo)}. ${tipo}`, filas: [{ nombre: f.p.nombre, legajo: f.p.legajo, sector: M.SECTORES[f.p.sector], convenio: M.CONVENIOS[f.p.convenio], haberes, descuentos, bruto: f.bruto, totalDescuentos: f.descuentos, neto: f.neto }] })), 'Bajar PDF')];
  };
  // ── Resultado para muchos: el total, la lista y de dónde sale lo de cada uno ──
  const muchos = (r, detalle) => {
    if (!r.filas.length) return [el('div', { clase: 'vacio' }, el('h2', {}, 'No hay nadie elegido'), el('p', {}, 'Marcá al menos un convenio.'))];
    const total = M.sumar(r.filas, M.costo), neto = M.sumar(r.filas, 'neto'), orden = [...r.filas].sort((a, b) => b.neto - a.neto), max = orden[0].neto, de = el('div', { clase: 'porque aca' }), elegir = f => { de.replaceChildren(...[detalle(f)].flat()); for (const b of lista.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.id === f.p.id)); };
    const lista = el('ul', { clase: 'filas tocar', 'aria-label': 'Cuánto cobra cada persona' }, orden.map(f => el('li', {}, el('button', { type: 'button', 'data-id': f.p.id, 'aria-pressed': 'false', onclick: () => elegir(f) }, el('span', {}, el('b', {}, f.p.nombre), M.SECTORES[f.p.sector]), barra(f.neto, max), el('em', {}, pesos(f.neto)))))); elegir(orden[Math.floor(orden.length / 3)]);
    return [el('div', { clase: 'arriba' }, el('div', {}, el('h2', {}, tipo), el('p', { clase: 'nota' }, `${cant(r.filas.length, 'persona', 'personas')}. En mano: ${corto(neto)}`)), el('b', { clase: 'neto' }, corto(total), el('small', {}, 'le cuesta al municipio'))), lista, de,
      pie(`${cant(r.filas.length, 'persona', 'personas')}, ${pesos(neto)}`, () => descargar(`${id}-ejemplo.xlsx`, m => m.planillaExcel({ titulo: titulo, bajada: `${M.MUNICIPIO}, ${mes(periodo)}. ${tipo}`, hojas: [{ nombre: 'Detalle', columnas: [['Legajo', 12], ['Persona', 26], ['Sector', 28], ['Bruto', 22, 'plata'], ['Descuentos', 22, 'plata'], ['A cobrar', 22, 'plata']], filas: r.filas.map(f => [f.p.legajo, f.p.nombre, M.SECTORES[f.p.sector], f.bruto, f.descuentos, f.neto]) }] })), 'Bajar Excel')];
  };
  const pie = (resumen, bajarlo, rotulo) => el('div', { clase: 'pie-caso' }, listo ? [el('p', { clase: 'sello si' }, `Aprobada. Sofía, ${listo.hora}`), boton('Volver a abrir', () => { delete c.listos[id]; pintar(); avisar('Abierta de nuevo. Queda registrado quién la abrió.'); }, 'chico linea')] : soloSofia('Aprobar', () => { c.listos[id] = { hora: ahora(), resumen }; pintar(); avisar(`${tipo} aprobada: ${resumen}.`); }), bajar(rotulo, bajarlo));
  const mostrar = hijos => { if (turno !== pedido) return; salida.replaceChildren(...hijos.flat(3).filter(Boolean)); mira.textContent = salida.querySelector('.neto')?.firstChild.textContent ?? ''; };

  // ── Los siete casos ──
  const armado = {
    final() {
      const p = personas[d.persona], meses = historia().filter(h => h.periodo.slice(0, 4) === periodo.slice(0, 4) && (Number(h.periodo.slice(5)) > 6) === (Number(periodo.slice(5)) > 6)), entero = M.liquidar([p], new Map(), { periodo }).filas[0].remunerativo, mejor = Math.max(entero, ...meses.map(h => h.filas.find(f => f.p.id === p.id).remunerativo));
      return { datos: [quien(p, `${M.SECTORES[p.sector]}, ${cant(p.anios, 'año', 'años')}`), calendario('dia', n => (n < d.dia ? 1 : n === d.dia ? 2 : 0)), control('Último día de trabajo', 'dia', 1, fin, 1, v => `${v}`), control('Vacaciones sin usar', 'pendientes', 0, 35, 1, v => cant(v, 'día', 'días'))],
        hacer: () => mostrar(unRecibo(C.correr('final', [p], periodo, { datos: () => [['dias', 'days', C.diasTrabajados(periodo, 1, d.dia)], ['semestre', 'days', C.diasDelSemestre(periodo, d.dia)], ['pendientes', 'days', d.pendientes]], extra: () => ({ mejor }) }), 'La baja se carga en su legajo con fecha y respaldo, y la aprueba otra persona.')) };
    },
    alta() {
      const pares = personas.filter(p => p.convenio === d.convenio), p = { ...pares[0], id: '10000000-0000-4000-8000-000000000241', legajo: 1241, nombre: 'Julia M.', anios: 0, titulo: 0, hijos: 0, afiliado: false, embargo: 0, basico: Math.min(...pares.map(x => x.basico)) }, entero = M.liquidar([p], new Map(), { periodo }).filas[0].neto;
      return { datos: [quien(p, `Ingresa a ${M.SECTORES[p.sector]}`), el('div', { clase: 'dos-botones cuatro', role: 'group', 'aria-label': 'Convenio' }, Object.entries(M.CONVENIOS).map(([n, t]) => el('button', { type: 'button', 'aria-pressed': String(d.convenio === Number(n)), onclick: () => { d.convenio = Number(n); pintar(); } }, t))), calendario('dia', n => (n > d.dia ? 1 : n === d.dia ? 2 : 0)), control('Primer día de trabajo', 'dia', 1, fin, 1, v => `${v}`)],
        hacer: () => { const r = C.correr('alta', [p], periodo, { datos: () => [['dias', 'days', C.diasTrabajados(periodo, d.dia, fin)]] }); mostrar(unRecibo(r, `Con el mes entero cobraría ${pesos(entero)}. El mes que viene entra en la liquidación común.`)); } };
    },
    olvido() {
      const p = personas[d.persona], VACIA = { extras50: 0, extras100: 0, guardias: 0, ausencias: 0 };
      return { datos: [quien(p, `${M.SECTORES[p.sector]}, jornada de ${p.jornada} horas`), el('div', { clase: 'candado' + (e.aprobado ? ' cerrado' : '') }, el('b', {}, e.aprobado ? `${mes(periodo)} está cerrado` : `${mes(periodo)} sigue abierto`), el('span', {}, e.aprobado ? 'No se toca: las horas se pagan en una liquidación aparte.' : 'Con el mes abierto alcanza con cargarlas en Novedades. Esto es para cuando ya se pagó.')), control('Horas al 50 % que faltaron', 'horas', 1, 30, 1, v => `${v} h`)],
        hacer: () => { const v = { ...VACIA, extras50: d.horas }, r = C.correr('olvido', [p], periodo, { novedades: new Map([[p.id, v]]) }), a = M.liquidar([p], new Map([[p.id, v]]), { periodo }).filas[0], b = M.liquidar([p], new Map([[p.id, VACIA]]), { periodo }).filas[0], dif = a.neto - b.neto - r.filas[0].neto; mostrar(unRecibo(r, Math.abs(dif) <= 5 ? 'Cobra lo mismo que si se hubieran cargado a tiempo.' : 'Ojo: con estas horas pasa a otro valor de asignación por hijo.')); } };
    },
    vacaciones() {
      const p = personas[d.persona], tope = corresponden(p.anios); d.dias = Math.min(d.dias, tope); const ultimo = () => d.dia + d.dias - 1;
      return { datos: [quien(p, `${cant(p.anios, 'año', 'años')}: le corresponden ${tope} días`), calendario('dia', n => (n === d.dia ? 2 : n > d.dia && n <= ultimo() ? 1 : 0)), control('Sale el día', 'dia', 1, fin, 1, v => `${v}`), control('Cuántos días', 'dias', 1, tope, 1, v => cant(v, 'día', 'días'))],
        hacer: () => mostrar(unRecibo(C.correr('vacaciones', [p], periodo, { datos: () => [['corridos', 'days', d.dias]] }), `${ultimo() > fin ? `Vuelve el ${ultimo() - fin + 1} del mes que viene.` : ultimo() === fin ? 'Vuelve el 1 del mes que viene.' : `Vuelve el ${ultimo() + 1}.`} Esos días siguen en su sueldo común; esto es lo que se suma.`)) };
    },
    quincena() {
      return { datos: [calendario(null, n => (n < 15 ? 1 : n === 15 ? 2 : 0)), convenios(), el('p', { clase: 'nota' }, 'Cada convenio puede cobrar una vez o dos por mes. Acá se paga del 1 al 15.')],
        hacer: () => { const r = C.correr('quincena', personas.filter(p => d.convenios.includes(p.convenio)), periodo, { datos: () => [['dias', 'days', 15]] }); mostrar(muchos(r, f => renglones(r, f))); } };
    },
    bono() {
      return { datos: [control('Importe por persona', 'monto', 1000000, 50000000, 1000000, v => pesos(v).replace(',00', '')), el('label', { clase: 'suiche' }, el('input', { type: 'checkbox', role: 'switch', checked: d.proporcional, onchange: ev => { d.proporcional = ev.target.checked; cambiar(); } }), el('span', {}, el('b', {}, 'Según las horas de cada uno'), 'Quien trabaja menos horas cobra la parte que le toca.')), convenios()],
        hacer: () => { const van = personas.filter(p => d.convenios.includes(p.convenio)), cuanto = p => (d.proporcional ? Math.round(d.monto * p.jornada / 160) : d.monto), r = C.correr('bono', van, periodo, { datos: p => [['bono', 'money', plata(cuanto(p))]] }); mostrar(muchos(r, f => [el('h3', {}, f.p.nombre), el('p', {}, d.proporcional ? `${pesos(d.monto)} × ${f.p.jornada} de 160 horas = ${pesos(f.neto)}` : `${pesos(f.neto)}, igual para todos y sin descuentos.`)])); } };
    },
    retro() {
      const meses = historia(), graf = el('ul', { clase: 'por-mes', 'aria-label': 'Cuánto falta pagar de cada mes' });
      const hacer = async () => {
        const mio = ++retroTurno, usados = meses.slice(-d.meses), filas = usados.map(h => { const b = el('i'), t = el('b', {}, '…'); return [el('li', {}, el('span', {}, mes(h.periodo).split(' ')[0]), el('span', { clase: 'barra', 'aria-hidden': 'true' }, b), t), b, t]; }); graf.replaceChildren(...filas.map(x => x[0]));
        const partes = []; for (const h of usados) { await new Promise(r => setTimeout(r)); if (mio !== retroTurno || turno !== pedido) return; partes.push(d.convenios.length ? C.diferencia(h, h.novedades, { porcentaje: d.porcentaje, convenios: d.convenios, basico: h.basico }) : new Map()); const sumas = partes.map(x => [...x.values()].reduce((a, b) => a + b, 0)), max = Math.max(1, ...sumas); sumas.forEach((v, i) => { filas[i][1].style.width = `${v / max * 100}%`; filas[i][2].textContent = corto(v); }); }
        const total = p => partes.reduce((a, x) => a + (x.get(p.id) ?? 0), 0), r = C.correr('retro', personas.filter(p => d.convenios.includes(p.convenio)), periodo, { datos: p => [['diferencia', 'money', plata(total(p))]] });
        if (mio === retroTurno) mostrar(muchos(r, f => [el('h3', {}, `${f.p.nombre}: lo que faltó cada mes`), el('div', { clase: 'cuenta' }, usados.flatMap((h, i) => [i > 0 && el('i', { style: `--n:${i * 2 - 1}` }, '+'), el('span', { style: `--n:${i * 2}` }, el('b', {}, pesos(partes[i].get(f.p.id))), el('small', {}, mes(h.periodo).split(' ')[0]))])), el('p', {}, `Menos ${pesos(f.descuentos)} de descuentos.`)])); };
      return { datos: [control('Aumento que se firmó', 'porcentaje', 1, 30, 0.5, v => `${v.toLocaleString('es-AR')} %`), control('Meses que pasaron', 'meses', 1, 5, 1, v => `${v}`), convenios(), graf], hacer };
    },
  };
  const renglones = (r, f) => [el('h3', {}, f.p.nombre), el('p', {}, [...f.conceptos].filter(([x, v]) => v && Number(x) < 600).map(([x, v]) => `${nombre(x)} ${resta(x) ? '- ' : ''}${pesos(v)}`).join('. ') + '.')];

  const uno = armado[id](), datos = el('fieldset', { clase: 'datos-caso', disabled: fijo }, el('legend', { clase: 'oculto' }, titulo), uno.datos), cambiar = () => { celdas.forEach(x => x.pinta()); cuadro ||= requestAnimationFrame(() => { cuadro = 0; uno.hacer(); }); };
  let cuadro = 0;   // mientras se arrastra, un cálculo por cuadro alcanza
  const item = ([x, [t, que]]) => el('li', {}, el('button', { type: 'button', 'aria-pressed': String(x === id), onclick: () => { c.elegido = x; pintar(); } }, el('i', { 'aria-hidden': 'true' }, ico(ICONO[x])), el('span', {}, el('b', {}, t), que), c.listos[x] && el('em', { clase: 'visto', 'aria-label': 'aprobada' }, '✓')));
  uno.hacer();
  const lista = el('ul', { clase: 'filas tocar', 'aria-label': 'Casos' }, Object.entries(C.CASOS).map(item), el('li', {}, el('button', { type: 'button', onclick: () => { e.tipo = 'sac'; e.concepto = '180'; ir('calcular'); } }, el('i', { 'aria-hidden': 'true' }, ico(ICONO.sac)), el('span', {}, el('b', {}, 'Medio aguinaldo'), 'Está en Calcular'))));
  requestAnimationFrame(() => { const x = lista.querySelector('[aria-pressed=true]'); if (x) lista.scrollLeft = x.offsetLeft - (lista.clientWidth - x.offsetWidth) / 2; });   // en el celular la lista corre de costado
  return [cabeza('Otras liquidaciones', e.quien === 'pablo' ? 'Lo que no es un mes común. Cada una se calcula aparte, con el mismo motor, y el mes cerrado no se toca.' : 'Pablo carga los datos. Sofía los revisa, mira de dónde sale cada importe y aprueba.'),
    el('div', { clase: 'rejilla especiales' }, tarjeta('elige', lista),
      tarjeta('pregunta', el('div', { clase: 'arriba' }, el('h2', {}, PREGUNTA[id]), mira), datos), tarjeta('resultado' + (grupo ? ' grupo' : ''), salida))];
}
let retroTurno = 0;

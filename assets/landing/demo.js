// Demo pública: un mes en cinco pasos. Todo pasa en el navegador: no guarda ni envía nada.
import { liquidar, pesos } from './demo-modelo.js';
const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches, $ = s => document.querySelector(s);
const espera = ms => new Promise(r => setTimeout(r, quieto ? 0 : ms));
const ahora = () => new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
/** Arma un elemento. El texto entra siempre como texto, nunca como HTML. */
function el(tipo, props = {}, ...hijos) {
  const n = document.createElement(tipo);
  for (const [k, v] of Object.entries(props)) { if (k === 'clase') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v === true) n.setAttribute(k, ''); else if (v !== false && v != null) n.setAttribute(k, v); }
  n.append(...hijos.flat().filter(h => h != null && h !== false)); return n;
}
const inicial = () => ({ paso: 0, nombre: '', marca: '', salida: null, calculado: false, visto: false, abierta: null, quien: 'vos', aprobado: '', papel: 'recibo' });
let e = inicial(), vuelta = 0;
const vos = () => e.nombre || 'Vos', mes = () => liquidar(e.salida === '17:00' ? 3 : 0), nombreDe = f => (f.id === 'vos' ? vos() : f.nombre);

/** Botón que arma un archivo en el momento. La librería se baja recién al tocarlo. */
function descarga(texto, archivo, armar) {
  const boton = el('button', { type: 'button', clase: 'boton chico oscuro', onclick: async () => {
    boton.disabled = true; boton.textContent = 'Armando…';
    try {
      const url = URL.createObjectURL(new Blob([await armar(await import('./demo-informes.js'))], { type: archivo.endsWith('pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      el('a', { href: url, download: archivo }).click(); setTimeout(() => URL.revokeObjectURL(url), 2000); $('#estado').textContent = 'Listo, se bajó el archivo.'; boton.textContent = 'Listo, se bajó'; await new Promise(r => setTimeout(r, 1800)); boton.textContent = texto;
    } catch { boton.textContent = 'No se pudo. Probá de nuevo'; }
    boton.disabled = false;
  } }, texto);
  return boton;
}

const PASOS = [
  { corto: 'Marcar', color: '#12806F', titulo: 'Marcá tu entrada', texto: 'Hacé de cuenta que llegás a trabajar. Apoyá el dedo en el reloj.', dato: 'El programa lee sólo quién marcó y a qué hora. La huella no sale del reloj.', listo: () => e.marca },
  { corto: 'Horas', color: '#3F6BE4', titulo: 'Falta una salida', texto: 'El miércoles te olvidaste de marcar al irte. Personal lo resuelve: ¿a qué hora saliste?', dato: 'La plataforma señala lo que falta, pero nunca descuenta sola. Tu respuesta va a cambiar tu recibo.', listo: () => e.salida },
  { corto: 'Calcular', color: '#7452E8', titulo: 'Calculá el mes', texto: 'Un botón liquida a todo el equipo. Si algo se sale de lo normal, te lo marca antes de seguir.', dato: 'Cada importe se compara con el del mes anterior, persona por persona.', listo: () => e.calculado && e.visto },
  { corto: 'Aprobar', color: '#D9502F', titulo: 'Ahora le toca a otra persona', texto: 'Vos preparaste la liquidación, así que no podés aprobarla. Cambiá de usuario y aprobá como Sofía.', dato: 'Quien prepara no aprueba lo propio. Queda registrado quién aprobó y cuándo.', listo: () => e.aprobado },
  { corto: 'Cobrar', color: '#0B2935', titulo: 'Listo: recibos y banco', texto: 'De una huella a un sueldo, sin volver a escribir un dato. Bajate tu recibo en PDF y la planilla del banco en Excel.', dato: 'En una implementación real cada banco recibe el formato que exige.', listo: () => true },
];

const pantallas = [
  function marcar() {
    const huella = $('#molde-huella').content.cloneNode(true);
    const boton = el('button', { type: 'button', clase: 'dedo' + (e.marca ? ' hecho' : ''), disabled: Boolean(e.marca), 'aria-label': 'Apoyar el dedo', onclick: async () => {
      const v = vuelta; boton.disabled = true; boton.classList.add('leyendo'); $('#dice').textContent = 'Leyendo…'; await espera(1500); if (v !== vuelta) return; e.marca = ahora(); pintar();
    } }, huella);
    return [el('label', { clase: 'nombre' }, 'Tu nombre (si querés)', el('input', { maxlength: '18', autocomplete: 'off', placeholder: 'Se usa sólo en esta pantalla', value: e.nombre, disabled: Boolean(e.marca), oninput: ev => { e.nombre = ev.target.value.trim(); } })),
      el('div', { clase: 'aparato' }, el('div', { clase: 'visor' }, el('b', {}, e.marca || ahora()), el('span', { id: 'dice' }, e.marca ? `Hola, ${vos()}. Entrada registrada` : 'Tocá la huella')), boton)];
  },
  function horas() {
    const dias = [['Lunes', '07:58', '14:02'], ['Martes', '08:01', '14:00'], ['Miércoles', '07:56', e.salida], ['Jueves', '08:03', '14:05'], ['Viernes', '07:59', '14:01']];
    const min = h => Number(h.slice(0, 2)) * 60 + Number(h.slice(3)), total = dias.reduce((s, [, a, b]) => s + (b ? min(b) - min(a) : 0), 0);
    return [el('div', { clase: 'arriba' }, el('span', {}, `Semana de ${vos()}`), el('b', { clase: 'grande' }, `${Math.floor(total / 60)} h ${String(total % 60).padStart(2, '0')}`)),
      el('div', { clase: 'semana' }, dias.map(([d, a, b]) => el('div', { clase: 'dia' + (b ? '' : ' falta') }, el('span', {}, d), el('i', { style: `--a:${(min(a) - 420) / 7.2}%;--b:${b ? (min(b) - min(a)) / 7.2 : 10}%` }), el('b', {}, `${a} a ${b || '?'}`)))),
      el('div', { clase: 'opciones', role: 'group', 'aria-label': 'Hora de salida del miércoles' }, [['14:00', 'A las 14:00', 'Jornada normal'], ['17:00', 'A las 17:00', 'Tres horas extra']].map(([v, t, d]) => el('button', { type: 'button', 'aria-pressed': String(e.salida === v), onclick: () => { e.salida = v; e.calculado = e.visto = false; e.aprobado = ''; e.abierta = null; pintar(); } }, el('b', {}, t), el('span', {}, d))))];
  },
  function calcular() {
    const l = mes(), v = vuelta;
    if (!e.calculado) {
      const barra = el('i'), cuenta = el('b', { clase: 'grande' }, '0 de 5');
      return [el('div', { clase: 'arriba' }, el('span', {}, 'Personas calculadas'), cuenta), el('div', { clase: 'carga' }, barra), el('p', { clase: 'suave' }, 'Convenio de ejemplo, con sueldo básico, antigüedad y horas extra.'),
        el('button', { type: 'button', clase: 'boton violeta', onclick: async ev => { ev.currentTarget.disabled = true; for (let i = 1; i <= 5; i++) { await espera(330); if (v !== vuelta) return; cuenta.textContent = `${i} de 5`; barra.style.width = i * 20 + '%'; } await espera(350); if (v !== vuelta) return; e.calculado = true; pintar(); } }, 'Calcular el mes')];
    }
    return [el('div', { clase: 'arriba' }, el('span', {}, 'Total a pagar'), el('b', { clase: 'grande' }, pesos(l.neto))),
      el('div', { clase: 'personas' }, l.filas.map((f, i) => el('div', { clase: 'persona' + (f.avisar ? ' ojo' : ''), style: `--n:${i}` }, el('span', {}, nombreDe(f)), el('b', {}, pesos(f.actual.neto)),
        f.avisar ? el('button', { type: 'button', 'aria-expanded': String(e.abierta === f.id), onclick: () => { e.visto = true; e.abierta = e.abierta === f.id ? null : f.id; pintar('.persona.ojo button'); } }, e.visto ? 'Revisado' : 'Mirar') : el('em', {}, 'Normal'),
        e.abierta === f.id && el('p', {}, `Cobra ${Math.round(f.variacion)} % más que el mes pasado. Pasó de ${f.extrasAntes} a ${f.extras} horas extra, que suman ${pesos(f.actual.extras)}. Si está bien, seguís; si no, se corrige antes de pagar.`))))];
  },
  function aprobar() {
    const l = mes(), soy = e.quien === 'sofia';
    return [el('div', { clase: 'usuarios', role: 'group', 'aria-label': 'Con qué usuario estás' }, [['vos', vos(), 'Preparó la liquidación'], ['sofia', 'Sofía T.', 'Puede aprobar']].map(([id, n, d]) => el('button', { type: 'button', 'aria-pressed': String(e.quien === id), onclick: () => { e.quien = id; pintar(`.usuarios button:nth-child(${id === 'vos' ? 1 : 2})`); } }, el('i', { 'aria-hidden': 'true' }, n[0].toUpperCase()), el('span', {}, el('b', {}, n), d)))),
      el('div', { clase: 'aprobacion' }, el('span', {}, 'Liquidación del mes, 5 personas'), el('b', { clase: 'grande' }, pesos(l.neto)),
        e.aprobado ? el('p', { clase: 'sello' }, `Aprobada por Sofía T. a las ${e.aprobado}`) : [el('button', { type: 'button', clase: 'boton naranja', disabled: !soy, onclick: () => { e.aprobado = ahora(); pintar(); } }, 'Aprobar liquidación'), el('p', { clase: 'suave' }, soy ? 'Sofía revisó los importes y puede aprobar.' : 'Está bloqueado porque la preparaste vos. Elegí a Sofía.')])];
  },
  function cobrar() {
    const l = mes(), r = l.filas[0].actual, linea = (t, v, c) => el('div', { clase: 'renglon ' + (c || '') }, el('span', {}, t), el('b', {}, v));
    const recibo = [linea('Sueldo básico', pesos(r.basico)), linea('Antigüedad, 4 años', pesos(r.antiguedad)), r.horasExtra ? linea(`Horas extra, ${r.horasExtra}`, pesos(r.extras), 'gana') : null, linea('Jubilación, 11 %', '- ' + pesos(r.jubilacion)), linea('Obra social, 3 %', '- ' + pesos(r.obraSocial)), linea('Cobrás', pesos(r.neto), 'total'), descarga('Bajar en PDF', 'recibo-ejemplo.pdf', m => m.reciboPdf({ nombre: vos(), r, anios: l.filas[0].anios, aprobado: e.aprobado }))];
    const banco = [...l.filas.map(f => linea(nombreDe(f), pesos(f.actual.neto))), linea('Total del archivo', pesos(l.neto), 'total'), el('p', { clase: 'sello' }, 'Coincide con la liquidación aprobada'),
      descarga('Bajar en Excel', 'acreditacion-ejemplo.xlsx', m => m.acreditacionExcel(l.filas.map(f => ({ ...f, nombre: nombreDe(f) }))))];
    return [el('div', { clase: 'pestanas', role: 'group', 'aria-label': 'Qué ver' }, [['recibo', 'Tu recibo'], ['banco', 'Archivo del banco']].map(([id, t], i) => el('button', { type: 'button', 'aria-pressed': String(e.papel === id), onclick: () => { e.papel = id; pintar(`.pestanas button:nth-child(${i + 1})`); } }, t))),
      el('div', { clase: 'papel' }, el('div', { clase: 'membrete' }, el('b', {}, e.papel === 'recibo' ? `Recibo de ${vos()}` : 'Acreditación de sueldos'), el('span', {}, 'Ejemplo sin validez')), e.papel === 'recibo' ? recibo : banco)];
  },
];

function pintar(foco) {
  const p = PASOS[e.paso], ultimo = e.paso === PASOS.length - 1;
  document.body.style.setProperty('--c', p.color);
  $('#cuenta').textContent = `Paso ${e.paso + 1} de ${PASOS.length}`; $('#titulo').textContent = p.titulo; $('#texto').textContent = p.texto; $('#dato').textContent = p.dato;
  const caja = $('#pantalla'), cambio = caja.dataset.paso !== String(e.paso); caja.dataset.paso = e.paso;
  caja.replaceChildren(...pantallas[e.paso]().flat().filter(Boolean));
  if (cambio) { caja.classList.remove('entra'); void caja.offsetWidth; caja.classList.add('entra'); }
  $('#migas').replaceChildren(...PASOS.map((x, i) => el('li', { clase: i < e.paso ? 'hecho' : i === e.paso ? 'on' : '', 'aria-current': i === e.paso ? 'step' : null }, x.corto)));
  $('#atras').hidden = e.paso === 0; $('#seguir').hidden = ultimo; $('#seguir').disabled = !p.listo(); $('#fin').hidden = !ultimo;
  $('#estado').textContent = p.listo() && !ultimo ? 'Paso completo. Ya podés seguir.' : '';
  if (foco) $('#pantalla ' + foco)?.focus({ preventScroll: true });
}
function ir(n) {
  e.paso = n; vuelta++; pintar(); $('#titulo').focus({ preventScroll: true });
  scrollTo({ top: 0, behavior: quieto ? 'auto' : 'smooth' });
  if (n === PASOS.length - 1 && !quieto) festejar();
}
function festejar() {
  const f = el('div', { clase: 'papelitos', 'aria-hidden': 'true' }, Array.from({ length: 46 }, (_, i) => el('i', { style: `left:${(i * 37) % 100}%;background:${['#72E6CB', '#D3EC5F', '#FFC34A', '#FF7B5C', '#8463F2'][i % 5]};animation-delay:${(i * 53) % 17 * 45}ms;--g:${(i * 83) % 720}deg` })));
  document.body.append(f); setTimeout(() => f.remove(), 3600);
}
$('#seguir').addEventListener('click', () => ir(e.paso + 1)); $('#atras').addEventListener('click', () => ir(e.paso - 1));
$('#otra').addEventListener('click', () => { e = inicial(); ir(0); });
pintar();

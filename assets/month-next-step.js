// «Tu próximo paso»: arriba de Liquidaciones, el mes en una línea y un solo botón con lo que falta.
// Lee el estado del mes en una consulta liviana (327: sólo cuentas por convenio) y elige el paso:
//   nada calculado → Calcular · calculado sin confirmar → Confirmar · confirmado sin cerrar → Cerrar · todo cerrado → Recibos y banco.
// El botón abre la tarea con mes, tipo y «todos los convenios» ya elegidos, y la búsqueda arranca sola.
import {periodName} from './period-carry-forward.js';
import {countWords} from './count-words.js';

const LIQ = '/api/internal-own-payroll-liquidation';
const node = (tag, text, className) => { const n = document.createElement(tag); if (text != null) n.textContent = text; if (className) n.className = className; return n; };
const nice = s => String(s ?? '').toLowerCase().replace(/(^|[\s.(])([a-záéíóúñ])/g, (m, a, b) => a + b.toUpperCase());
const int = v => Number.isSafeInteger(Number(v)) && Number(v) >= 0 ? Number(v) : 0;

async function getJson(url, signal) {
  const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }, signal });
  let value = null; try { value = await response.json(); } catch { /* cuerpo incompleto */ }
  if (!response.ok || value?.ok !== true) throw Object.assign(Error(response.status === 401 ? 'La sesión venció. Volvé a ingresar.' : value?.error || 'No se pudo leer el estado del mes.'), { status: response.status });
  return value.data;
}

/** Último mes con liquidación mensual calculada; si no hay ninguna, el mes en curso. */
export function nextStepPeriod(runs, today = new Date()) {
  const monthly = (Array.isArray(runs) ? runs : []).filter(r => r?.liquidationType === 'monthly' && /^\d{4}-\d{2}$/.test(r?.period ?? ''));
  if (monthly.length) return monthly.reduce((m, r) => (r.period > m ? r.period : m), '');
  return today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0');
}

/** Mes sin calcular: ¿le falta preparar o aprobar los datos del mes? `status.readiness` son los renglones de «¿Está listo el mes?».
 *  Devuelve el paso «Preparar» o null si no hay nada que frene el cálculo (o no se sabe). Puro. */
export function prepareStepFor(status) {
  const rows = Array.isArray(status?.readiness) ? status.readiness : null;
  if (!rows || (int(status?.runs) && int(status?.people))) return null;
  const left = rows.filter(r => r?.state === 'prepare' || r?.state === 'toApprove');
  if (!left.length) return null;
  const name = periodName(status?.period ?? ''), month = name.charAt(0).toUpperCase() + name.slice(1);
  const list = left.map(r => [r.label, r.state === 'prepare' ? 'falta preparar' : 'falta aprobar']);
  if (left.some(r => r.state === 'prepare')) return { step: 'prepare', tone: 'todo', title: month + ': falta preparar el mes', text: 'Antes de calcular hay que traer los datos aprobados del mes anterior (antigüedad, jornada, datos familiares y demás). Es un botón; después lo aprueba otra persona.', action: 'Preparar ' + name, task: 'prepare', list };
  return { step: 'prepare', tone: 'wait', title: month + ': falta aprobar la preparación', text: 'Los datos del mes ya están preparados. Otra persona tiene que entrar a «Aprobar todo», elegir ' + name + ' y aprobar. Recién ahí se puede calcular.', action: null, task: 'prepare', list };
}
/** ¿Conviene mostrar ya el mes en curso? Sí cuando el último mes liquidado está terminado (cerrado y con recibos aprobados) y el calendario ya pasó a otro mes. Puro. */
export function shouldAdvance(status, today = new Date()) {
  const now = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0');
  const s = nextStepFor(status);
  return s.step === 'done' && s.task === 'banco' && int(status?.people) > 0 && int(status?.closed) === int(status?.people) && /^\d{4}-\d{2}$/.test(status?.period ?? '') && now > status.period ? now : null;
}
/** Qué paso sigue, a partir del estado del mes. Puro: se prueba sin red. */
export function nextStepFor(status) {
  const people = int(status?.people), calc = int(status?.calculatedPending), mine = int(status?.calculatedPendingMine), open = int(status?.confirmedOpen), closed = int(status?.closed);
  const agreements = (Array.isArray(status?.agreements) ? status.agreements : []).map(a => ({ name: nice(a?.agreement || 'Sin convenio del mes'), people: int(a?.people), calc: int(a?.calculatedPending), open: int(a?.confirmedOpen), closed: int(a?.closed) }));
  const name = periodName(status?.period ?? ''), month = name.charAt(0).toUpperCase() + name.slice(1);
  if (!int(status?.runs) || !people) return { step: 'calc', tone: 'todo', title: month + ': todavía no se calculó', text: 'Empezá por calcular los sueldos del mes. Podés hacerlo convenio por convenio o todos juntos.', action: 'Calcular ' + month, task: 'calc', list: [] };
  if (calc) {
    const waiting = mine === calc;
    return { step: 'confirm', tone: waiting ? 'wait' : 'todo', title: 'Falta confirmar ' + countWords(calc, 'persona', 'personas'), list: agreements.filter(a => a.calc).map(a => [a.name, a.calc]),
      text: waiting ? 'Lo calculaste vos: lo tiene que confirmar otra persona. Cuando entre, le aparece en «Para aprobar».' : 'Revisá los totales y confirmalo. Lo que calculaste vos lo confirma otra persona.',
      action: waiting ? null : 'Confirmar ' + countWords(calc, 'persona', 'personas'), task: 'confirm' };
  }
  if (open) {
    // Quien preparó una liquidación no la puede cerrar: si todo lo que falta lo preparó quien mira, se le dice que espere.
    const openMine = Math.min(open, int(status?.confirmedOpenMine)), waiting = openMine === open, words = countWords(open, 'persona', 'personas');
    return { step: 'close', tone: waiting ? 'wait' : 'todo', title: 'Falta cerrar ' + words, list: agreements.filter(a => a.open).map(a => [a.name, a.open]),
      text: waiting ? 'Ya está todo confirmado. Lo preparaste vos, así que lo cierra otra persona: cuando entre a Liquidaciones, le aparece el botón «Cerrar ' + words + '».'
        : 'Ya está todo confirmado. Al cerrar se pueden emitir los recibos y el archivo del banco.' + (openMine ? ' ' + countWords(openMine, 'persona', 'personas') + ' las preparaste vos: esas las cierra otra persona.' : ''),
      action: waiting ? null : 'Cerrar ' + words, task: 'close' };
  }
  // Cerrado: el paso siguiente depende de los recibos del mes (si se pudieron leer).
  const r = status?.receipts, title = '✔ ' + month + ' está cerrado: ' + countWords(closed, 'persona', 'personas');
  if (r && r.current < closed) return { step: 'receipts', tone: 'todo', title, text: 'Falta emitir los recibos' + (r.current ? ' de ' + countWords(closed - r.current, 'persona', 'personas') : '') + '. Se emiten de una vez desde «Recibos» → «Mes entero».', action: 'Emitir recibos', task: 'recibos', list: [] };
  if (r && r.approved < r.parts) return r.pendingMine === r.parts - r.approved
    ? { step: 'receipts', tone: 'wait', title, text: 'Los recibos ya están emitidos (' + r.parts + ' partes). Los preparaste vos: los aprueba otra persona desde «Recibos» → «Mes entero» → «Aprobar las partes revisadas».', action: null, task: 'recibos', list: [] }
    : { step: 'receipts', tone: 'todo', title, text: 'Falta aprobar los recibos: ' + (r.parts - r.approved) + ' de ' + r.parts + ' partes. Están en «Recibos» → «Mes entero».', action: 'Aprobar los recibos', task: 'recibos', list: [] };
  return { step: 'done', tone: 'done', title, text: r ? 'Los recibos están aprobados. Ya podés armar los archivos del banco.' : 'Ya podés emitir los recibos y el archivo del banco.', action: r ? 'Armar los archivos del banco' : 'Emitir recibos', task: r ? 'banco' : 'recibos', second: r ? ['Ver los recibos', 'recibos'] : ['Archivo del banco', 'banco'], list: [] };
}

const ARS = new Intl.NumberFormat('es-AR', {style: 'currency', currency: 'ARS', maximumFractionDigits: 0});
/** Importe corto para barras: «$ 759,9 M», «$ 850 mil». */
export function moneyShort(v) {
  const n = Number(v) || 0, a = Math.abs(n);
  if (a >= 1e6) return '$ ' + (n / 1e6).toLocaleString('es-AR', {maximumFractionDigits: 1}) + ' M';
  if (a >= 1e3) return '$ ' + Math.round(n / 1e3).toLocaleString('es-AR') + ' mil';
  return ARS.format(n);
}
const plainAgreement = s => String(s || '').toLowerCase().replace(/(^|[\s.(])([a-záéíóúñ])/g, (m, p, c) => p + c.toUpperCase()).replace(/ (De|Del|Y|La|Las|Los|En) /g, w => w.toLowerCase()).replace(/\bH\.c\.d\./i, 'HCD');
/** Mes siguiente a «AAAA-MM». */
export const nextPeriod = p => { const [y, m] = String(p).split('-').map(Number); return m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0'); };
/** Mes anterior a «AAAA-MM». */
export const previousPeriod = p => { const [y, m] = String(p).split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); };
/** Diferencia contra el mes anterior: {text:'▲ 2,0 %', dir:'up'|'down'|'same'} o null si no hay con qué comparar. */
export function monthDelta(now, before, {percent = true} = {}) {
  const a = Number(now), b = Number(before);
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= 0) return null;
  const d = a - b, dir = Math.abs(d) < (percent ? b * 0.0005 : 0.5) ? 'same' : d > 0 ? 'up' : 'down';
  if (dir === 'same') return {dir, text: 'igual'};
  const amount = percent ? Math.abs(d / b * 100).toLocaleString('es-AR', {minimumFractionDigits: 1, maximumFractionDigits: 1}) + ' %' : Math.abs(Math.round(d)).toLocaleString('es-AR');
  return {dir, text: (dir === 'up' ? '▲ ' : '▼ ') + amount};
}
const deltaChip = (d, title) => { const c = node('span', d.text, 'mc-delta is-' + d.dir); if (title) c.title = title; return c; };
/** Tablero: tres números grandes y una barra por convenio (de mayor a menor neto). */
export function monthBoard(status, {compact = false} = {}) {
  const box = node('section', null, 'mc-board'); box.setAttribute('aria-label', 'El mes en números');
  const kpis = node('div', null, 'mc-board-kpis');
  const prev = status.previous && Number(status.previous.net) > 0 ? status.previous : null, prevName = prev ? periodName(prev.period) : '';
  const prevBy = new Map((prev?.agreements ?? []).map(a => [String(a.agreement), a]));
  const kpi = (label, n, format, note, before, percent = true) => { const k = node('div', null, 'mc-board-kpi'), strong = node('strong', format(n)); strong.style.fontVariantNumeric = 'tabular-nums'; countUp(strong, n, format); k.append(node('span', label, 'mc-board-label'), strong, ...(note ? [node('small', note)] : []));
    const d = prev ? monthDelta(n, before, {percent}) : null; if (d) { const line = node('small', null, 'mc-board-vs'); line.append(deltaChip(d), ' contra ' + prevName + ' (' + format(Number(before)) + ')'); k.append(line); }
    kpis.append(k); };
  kpi('Neto a pagar', Number(status.net), v => ARS.format(v), 'lo que se acredita en las cuentas', prev?.net);
  kpi('Bruto', Number(status.gross), v => ARS.format(v), 'antes de descuentos', prev?.gross);
  kpi('Personas', Number(status.people), v => Math.round(v).toLocaleString('es-AR'), (status.agreements ?? []).length + ' convenios', prev?.people, false);
  box.append(kpis);
  const rows = [...(status.agreements ?? [])].filter(a => Number(a.net) > 0).sort((a, b) => Number(b.net) - Number(a.net)), max = Math.max(1, ...rows.map(a => Number(a.net)));
  if (rows.length) {
    const TOP = 5, list = node('ol', null, 'mc-board-bars'), rest = node('ol', null, 'mc-board-bars');
    rows.forEach((a, i) => {
      const li = node('li'), bar = node('span', null, 'mc-board-bar'), fill = node('i'); fill.style.setProperty('--w', (Number(a.net) / max * 100).toFixed(1) + '%'); fill.style.setProperty('--d', (i * 60) + 'ms'); bar.append(fill);
      li.append(node('span', plainAgreement(a.agreement), 'mc-board-name'), bar, node('span', moneyShort(a.net) + ' · ' + a.people + (Number(a.people) === 1 ? ' persona' : ' personas'), 'mc-board-val'));
      const was = prevBy.get(String(a.agreement)), d = was ? monthDelta(a.net, was.net) : null;
      if (d) li.lastChild.append(' ', deltaChip(d, 'En ' + prevName + ': ' + ARS.format(Number(was.net)) + ', ' + was.people + ' personas'));
      li.title = plainAgreement(a.agreement) + ': ' + ARS.format(Number(a.net)) + ' neto, ' + a.people + ' personas';
      (compact ? rest : i < TOP || rows.length <= TOP + 1 ? list : rest).append(li);
    });
    if (!compact) box.append(node('h4', 'Neto por convenio'), list);
    if (rest.childElementCount) { const more = node('details', null, 'mc-board-more'); more.append(node('summary', compact ? 'Ver el neto por convenio (' + rest.childElementCount + ')' : 'Ver los otros ' + rest.childElementCount + ' convenios'), rest); box.append(more); }
  }
  return box;
}

/** Número que sube hasta su valor (600 ms). Sin animación si la persona pidió menos movimiento. */
let noCount = false;
function countUp(el, target, format) {
  if (noCount || typeof requestAnimationFrame !== 'function' || typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches || !(target > 0)) return;
  const t0 = performance.now(), D = 600; el.textContent = format(0);
  const tick = now => { const k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3); el.textContent = format(k === 1 ? target : Math.round(target * e)); if (k < 1) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
/** El circuito del mes, de un vistazo: qué pasos están hechos, cuál toca y cuáles faltan. Puro. */
export const MONTH_STEPS = [['prepare', 'Preparar'], ['calc', 'Calcular'], ['confirm', 'Confirmar'], ['close', 'Cerrar'], ['receipts', 'Recibos'], ['done', 'Banco']];
export function monthSteps(step) {
  const at = Math.max(0, MONTH_STEPS.findIndex(s => s[0] === step));
  return MONTH_STEPS.map(([key, label], i) => ({ key, label, state: i < at ? 'done' : i === at ? 'current' : 'todo', task: key === 'receipts' ? 'recibos' : key === 'done' ? 'banco' : key }));
}
function stepper(step, open) {
  const list = node('ol', null, 'mc-steps'); list.setAttribute('aria-label', 'Los pasos del mes');
  for (const [i, s] of monthSteps(step.step).entries()) {
    const li = node('li', null, 'is-' + s.state), b = node('button', null, 'mc-step'); b.type = 'button';
    if (s.state === 'current') b.setAttribute('aria-current', 'step');
    b.append(node('span', s.state === 'done' ? '✓' : String(i + 1), 'mc-step-dot'), node('span', s.label, 'mc-step-label'));
    b.title = s.state === 'done' ? s.label + ': hecho' : s.state === 'current' ? s.label + ': es lo que toca ahora' : s.label + ': todavía no';
    b.addEventListener('click', () => open(s.task)); li.append(b); list.append(li);
  }
  return list;
}

export function mountMonthNextStep(host, { openTask, onTask, hideOnError = false, compact = false } = {}) {
  const href = new URL('month-next-step.css', import.meta.url).href;
  if (![...document.querySelectorAll('link[rel=stylesheet]')].some(l => l.href === href)) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = href; document.head.append(link); }
  host.className = 'mc-next-step';
  host.setAttribute('aria-live', 'polite');
  let controller = null, current = null;
  const paint = (status, error) => {
    host.replaceChildren();
    const head = node('div', null, 'mc-next-head'); head.append(node('p', 'Tu próximo paso', 'mc-next-eyebrow'));
    const again = node('button', 'Actualizar', 'mc-next-refresh'); again.type = 'button'; again.addEventListener('click', () => load()); head.append(again);
    host.append(head);
    host.hidden = Boolean(error && hideOnError); if (host.hidden) return;
    if (error) { host.dataset.tone = 'error'; host.append(node('h3', 'No se pudo leer cómo va el mes'), node('p', error, 'mc-next-text')); return; }
    if (!status) { host.dataset.tone = 'loading'; const sk = node('div', null, 'mc-next-skeleton'); sk.setAttribute('aria-hidden', 'true'); for (const w of ['46%', '72%', '100%']) { const l = node('span'); l.style.width = w; sk.append(l); } host.append(node('h3', 'Mirando cómo va el mes…'), sk); return; }
    const step = prepareStepFor(status) ?? nextStepFor(status); current = { ...step, period: status.period, type: status.liquidationType }; host.dataset.tone = step.tone;
    host.append(stepper(step, task => act(task)), node('h3', step.title), node('p', step.text, 'mc-next-text'));
    const actions = node('div', null, 'mc-next-actions');
    if (step.action) { const go = node('button', step.action, 'button primary mc-next-go'); go.type = 'button'; go.addEventListener('click', () => act(step.task)); actions.append(go); }
    if (step.second) { const b = node('button', step.second[0], 'button'); b.type = 'button'; b.addEventListener('click', () => onTask?.(step.second[1], current?.period)); actions.append(b); }
    // Mes cerrado con recibos aprobados: lo que sigue después del banco es dejar listo el mes que viene.
    if (step.step === 'done' && step.task === 'banco') { const next = nextPeriod(status.period), b = node('button', 'Preparar ' + periodName(next), 'button'); b.type = 'button'; b.addEventListener('click', () => onTask?.('prepare', next)); actions.append(b); }
    if (actions.childElementCount) host.append(actions);
    const people = int(status.people);
    if (people) {
      const bar = node('div', null, 'mc-next-bar'); bar.setAttribute('role', 'img');
      const parts = [['closed', int(status.closed), 'cerradas'], ['open', int(status.confirmedOpen), 'confirmadas sin cerrar'], ['calc', int(status.calculatedPending), 'calculadas sin confirmar']];
      bar.setAttribute('aria-label', parts.filter(p => p[1]).map(p => p[1] + ' ' + p[2]).join(', '));
      for (const [kind, n] of parts) if (n) { const seg = node('span', null, 'is-' + kind); seg.style.flexGrow = String(n); bar.append(seg); }
      const legend = node('p', null, 'mc-next-legend');
      for (const [kind, n, label] of parts) if (n) { const item = node('span', null, 'is-' + kind); item.append(node('b', String(n)), ' ' + label); legend.append(item); }
      host.append(bar, legend);
    }
    if (step.list.length) {
      const list = node('ul', null, 'mc-next-list');
      for (const [name, n] of step.list) { const li = node('li'); li.append(node('span', name), node('b', String(n))); list.append(li); }
      host.append(list);
    }
    // Tablero del mes (331): cuánto se paga, a cuántas personas y por convenio. Sólo lectura, de un vistazo.
    if (status.net != null && Number(status.net) > 0) host.append(monthBoard(status, {compact}));
  };
  const act = task => {
    if (!current) return;
    if (['calc', 'confirm', 'close'].includes(task)) openTask?.(task, current.period, current.type, '*');
    else onTask?.(task, current.period);
  };
  async function load() {
    controller?.abort(); controller = new AbortController(); const signal = controller.signal; paint(null);
    try {
      const boot = await getJson(LIQ + '?resource=bootstrap', signal);
      let period = nextStepPeriod(boot?.runs);
      let status = await getJson(LIQ + '?' + new URLSearchParams({ resource: 'month', period, liquidationType: 'monthly' }), signal);
      // Con el mes cerrado, los recibos dicen cuál es el paso siguiente. Sin permiso o si falla, se sigue sin ese dato.
      if (Number(status?.people) && Number(status.closed) === Number(status.people)) {
        try {
          const rec = await getJson('/api/internal-own-payroll-receipts?' + new URLSearchParams({ resource: 'month', period }), signal);
          const parts = (rec?.emissions ?? []).filter(e => e.sourceCurrent && (e.params?.types ?? ['monthly']).includes('monthly'));
          status.receipts = { parts: parts.length, current: parts.reduce((n, e) => n + (Number(e.recordCount) || 0), 0), approved: parts.filter(e => e.state === 'approved').length, pendingMine: parts.filter(e => e.state !== 'approved' && e.permissions && e.permissions.canApprove === false).length };
        } catch { /* sin recibos: el paso queda como antes */ }
      }
      // Año o mes nuevo: si el último mes liquidado ya está terminado, se muestra el mes en curso (antes quedaba clavado en el anterior).
      const ahead = shouldAdvance(status);
      if (ahead) { try { const now = await getJson(LIQ + '?' + new URLSearchParams({ resource: 'month', period: ahead, liquidationType: 'monthly' }), signal); if (now) { status = { ...now, period: now.period ?? ahead }; period = ahead; } } catch { /* se queda en el mes anterior */ } }
      if (!signal.aborted) paint(status);
      // Mes sin calcular: se mira si los datos del mes están preparados y aprobados (lecturas en fila, después de dibujar).
      if (!signal.aborted && nextStepFor(status).step === 'calc') import('./month-prepare.js').then(m => m.monthStatus(period)).then(rows => { if (!signal.aborted) { status.readiness = rows; noCount = true; paint(status); noCount = false; } }).catch(() => {});
      // Comparación con el mes anterior: llega después y sólo agrega las flechas; si falla, el tablero queda como está.
      if (Number(status?.net) > 0) getJson(LIQ + '?' + new URLSearchParams({ resource: 'month', period: previousPeriod(period), liquidationType: 'monthly' }), signal)
        .then(before => { if (!signal.aborted && Number(before?.net) > 0) { status.previous = before; noCount = true; paint(status); noCount = false; } }).catch(() => {});
    } catch (e) { if (!signal.aborted) paint(null, e?.status === 401 ? 'La sesión venció. Volvé a ingresar.' : e?.status === 404 || e?.status === 503 ? 'Esta función todavía no está instalada en la base. Usá los botones de abajo.' : e?.message || 'Probá de nuevo con «Actualizar».'); }
  }
  // Después de confirmar, anular o cerrar, el estado cambia: se vuelve a leer.
  let last = Date.now();
  document.addEventListener('mc:pending-refresh', () => { if (Date.now() - last < 20000) return; last = Date.now(); load(); });
  paint(null); load();
  return { load };
}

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
  if (!int(status?.runs) || !people) return { step: 'calc', tone: 'todo', title: month + ': todavía no se calculó', text: 'Empezá por calcular los sueldos del mes. Podés hacerlo convenio por convenio o todos juntos.', action: 'Calcular ' + name, task: 'calc', list: [] };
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
/** Los convenios del mes, en orden de trabajo: primero lo que falta confirmar, después lo que falta cerrar y al final lo cerrado. Puro.
 *  Cada uno dice en qué está (`state`), cuántas personas le faltan (`left`) y cómo estaba el mes anterior (`before`). */
export function agreementRows(status) {
  const before = new Map((status?.previous?.agreements ?? []).map(a => [String(a.agreement), a]));
  const order = {calc: 0, open: 1, closed: 2};
  return (Array.isArray(status?.agreements) ? status.agreements : []).map(a => {
    const calc = int(a?.calculatedPending), open = int(a?.confirmedOpen), closed = int(a?.closed), state = calc ? 'calc' : open ? 'open' : 'closed';
    return {agreement: a?.agreement ?? null, name: plainAgreement(a?.agreement || 'Sin convenio del mes'), people: int(a?.people) || calc + open + closed, calc, open, closed, state, left: calc || open, net: Number(a?.net) || 0, gross: Number(a?.gross) || 0, before: before.get(String(a?.agreement)) ?? null};
  }).sort((x, y) => order[x.state] - order[y.state] || y.people - x.people || x.name.localeCompare(y.name, 'es'));
}
/** Qué botón lleva el renglón de un convenio: {task, label} o null si está cerrado o si lo tiene que hacer otra persona. Puro. */
export function rowAction(row, step) {
  if (row.state === 'closed') return null;
  // Si todo lo que falta lo hizo quien mira, no hay botón: lo resuelve otra persona.
  if (step?.tone === 'wait' && (row.state === 'calc') === (step.step === 'confirm')) return null;
  return row.state === 'calc' ? {task: 'confirm', label: 'Confirmar ' + row.calc.toLocaleString('es-AR')} : {task: 'close', label: 'Cerrar ' + row.open.toLocaleString('es-AR')};
}
const STATE_WORD = {calc: 'Por confirmar', open: 'Por cerrar', closed: 'Cerrado'};
const persons = n => n.toLocaleString('es-AR') + (n === 1 ? ' persona' : ' personas');

/** Los tres números del mes. Al pasar por un convenio muestran los de ese convenio; al salir, vuelven a los del mes. */
function monthNumbers(status) {
  const box = node('div', null, 'mc-board-kpis'); box.setAttribute('aria-live', 'off');
  const prev = status.previous && Number(status.previous.net) > 0 ? status.previous : null, prevName = prev ? periodName(prev.period) : '';
  const title = node('p', null, 'mc-board-who'), cells = {};
  const cell = (key, label) => { const k = node('div', null, 'mc-board-kpi is-' + key), strong = node('strong'), note = node('small', null, 'mc-board-vs'); k.append(node('span', label, 'mc-board-label'), strong, note); cells[key] = {strong, note}; return k; };
  box.append(title, cell('net', 'Neto a pagar'), cell('gross', 'Bruto'), cell('people', 'Personas'));
  const put = (key, n, before, percent, format) => {
    const c = cells[key]; c.strong.textContent = format(n); c.note.replaceChildren();
    const d = before == null ? null : monthDelta(n, before, {percent});
    if (d) c.note.append(deltaChip(d, prevName.charAt(0).toUpperCase() + prevName.slice(1) + ': ' + format(Number(before))), ...(key === 'net' ? [node('span', ' contra ' + prevName.split(' ')[0])] : []));
  };
  const money = v => ARS.format(v), count = v => Math.round(v).toLocaleString('es-AR');
  const show = row => {
    const v = row ?? status, was = row ? (prev ? row.before : null) : prev;
    title.textContent = row ? row.name : 'Todo el municipio'; box.classList.toggle('is-one', Boolean(row));
    put('net', Number(v.net) || 0, was?.net, true, money); put('gross', Number(v.gross) || 0, was?.gross, true, money); put('people', int(v.people), was?.people, false, count);
  };
  show(null);
  countUp(cells.net.strong, Number(status.net) || 0, money); countUp(cells.gross.strong, Number(status.gross) || 0, money);
  return {box, show};
}
/** Un renglón por convenio, con su estado, su neto y su botón. Las solapas separan lo que falta de lo cerrado. */
export function monthBoard(status, {step = null, onPick = null, onHover = null, tab = null, onTab = null} = {}) {
  const rows = agreementRows(status), left = rows.filter(r => r.left), closed = rows.filter(r => !r.left), max = Math.max(1, ...rows.map(r => r.people));
  const box = node('section', null, 'mc-board'); box.setAttribute('aria-label', 'Los convenios del mes');
  const TABS = [['left', 'Falta', left], ['closed', 'Cerrados', closed], ['all', 'Todos', rows]].filter(t => t[2].length && (t[0] !== 'all' || left.length && closed.length));
  const bar = node('div', null, 'mc-board-tabs'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Qué convenios ver');
  const list = node('ul', null, 'mc-board-rows'); list.tabIndex = 0; list.setAttribute('aria-label', 'Convenios');
  const buttons = new Map(); let pinned = null;
  const release = () => { pinned?.setAttribute('aria-pressed', 'false'); pinned = null; onHover?.(null); };
  const line = (r, i) => {
    const li = node('li', null, 'is-' + r.state); li.style.setProperty('--d', Math.min(i, 10) * 35 + 'ms');
    const who = node('button', null, 'mc-board-name'); who.type = 'button'; who.setAttribute('aria-pressed', 'false'); who.title = 'Ver los números de ' + r.name;
    const small = node('small', persons(r.people) + (r.net > 0 ? ' · ' + moneyShort(r.net).replaceAll(' ', '\u00a0') : '')); const d = r.before ? monthDelta(r.net, r.before.net) : null; if (d && r.net > 0) small.append(' ', deltaChip(d));
    who.append(node('b', r.name), small);
    const track = node('span', null, 'mc-board-bar'); track.setAttribute('role', 'img'); track.style.setProperty('--w', Math.max(6, r.people / max * 100).toFixed(1) + '%');
    const parts = [['closed', r.closed, 'con el mes cerrado'], ['open', r.open, 'por cerrar'], ['calc', r.calc, 'por confirmar']].filter(p => p[1]);
    track.setAttribute('aria-label', parts.map(p => p[1] + ' ' + p[2]).join(', ')); track.title = track.getAttribute('aria-label');
    const fill = node('span'); for (const [kind, n] of parts) { const seg = node('i', null, 'is-' + kind); seg.style.flexGrow = String(n); fill.append(seg); } track.append(fill);
    const todo = onPick ? rowAction(r, step) : null; let end;
    if (todo) { end = node('button', todo.label, 'mc-board-do is-' + r.state); end.type = 'button'; end.setAttribute('aria-label', todo.label + (r.left === 1 ? ' persona de ' : ' personas de ') + r.name); end.addEventListener('click', () => onPick(todo.task, r.agreement ?? '*')); }
    else end = node('span', r.state === 'closed' ? '✓ Cerrado' : STATE_WORD[r.state] + ': ' + r.left, 'mc-board-state is-' + r.state);
    who.addEventListener('click', () => { const again = pinned === who; release(); if (!again) { pinned = who; who.setAttribute('aria-pressed', 'true'); onHover?.(r); } });
    li.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse' && !pinned) onHover?.(r); }); li.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !pinned) onHover?.(null); });
    li.append(who, track, end); return li;
  };
  const open = id => { release(); for (const [key, b] of buttons) b.setAttribute('aria-pressed', String(key === id)); list.replaceChildren(...TABS.find(t => t[0] === id)[2].map(line)); list.scrollTop = 0; };
  for (const [id, label, items] of TABS) { const b = node('button', label + ' ', 'mc-board-tab is-' + id); b.type = 'button'; b.append(node('b', String(items.length))); b.addEventListener('click', () => { onTab?.(id); open(id); }); buttons.set(id, b); bar.append(b); }
  const key = node('p', null, 'mc-board-key'); for (const [kind, label, n] of [['calc', 'por confirmar', int(status.calculatedPending)], ['open', 'por cerrar', int(status.confirmedOpen)], ['closed', 'cerradas', int(status.closed)]]) if (n) { const item = node('span', null, 'is-' + kind); item.append(node('b', n.toLocaleString('es-AR')), ' ' + label); key.append(item); }
  const head = node('div', null, 'mc-board-head'); head.append(bar, key); box.append(head, list);
  open(buttons.has(tab) ? tab : TABS[0][0]);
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

export function mountMonthNextStep(host, { openTask, onTask, hideOnError = false } = {}) {
  const href = new URL('month-next-step.css', import.meta.url).href;
  if (![...document.querySelectorAll('link[rel=stylesheet]')].some(l => l.href === href)) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = href; document.head.append(link); }
  host.className = 'mc-next-step';
  host.setAttribute('aria-live', 'polite');
  let controller = null, current = null, tab = null;
  const paint = (status, error) => {
    host.replaceChildren();
    const head = node('div', null, 'mc-next-head'); head.append(node('p', 'Tu próximo paso', 'mc-next-eyebrow'));
    const again = node('button', 'Actualizar', 'mc-next-refresh'); again.type = 'button'; again.setAttribute('aria-label', 'Actualizar cómo va el mes'); again.addEventListener('click', () => load()); head.append(again);
    host.append(head);
    host.hidden = Boolean(error && hideOnError); if (host.hidden) return;
    if (error) { host.dataset.tone = 'error'; host.append(node('h3', 'No se pudo leer cómo va el mes'), node('p', error, 'mc-next-text')); return; }
    if (!status) { host.dataset.tone = 'loading'; const sk = node('div', null, 'mc-next-skeleton'); sk.setAttribute('aria-hidden', 'true'); for (const w of ['46%', '72%', '100%']) { const l = node('span'); l.style.width = w; sk.append(l); } host.append(node('h3', 'Mirando cómo va el mes…'), sk); return; }
    const step = prepareStepFor(status) ?? nextStepFor(status); current = { ...step, period: status.period, type: status.liquidationType }; host.dataset.tone = step.tone;
    const main = node('div', null, 'mc-next-main'), side = node('div', null, 'mc-next-side');
    main.append(node('h3', step.title), node('p', step.text, 'mc-next-text'));
    const actions = node('div', null, 'mc-next-actions');
    if (step.action) { const go = node('button', step.action, 'button primary mc-next-go'); go.type = 'button'; go.addEventListener('click', () => act(step.task)); actions.append(go); }
    if (step.second) { const b = node('button', step.second[0], 'button'); b.type = 'button'; b.addEventListener('click', () => onTask?.(step.second[1], current?.period)); actions.append(b); }
    // Mes cerrado con recibos aprobados: lo que sigue después del banco es dejar listo el mes que viene.
    if (step.step === 'done' && step.task === 'banco') { const next = nextPeriod(status.period), b = node('button', 'Preparar ' + periodName(next), 'button'); b.type = 'button'; b.addEventListener('click', () => onTask?.('prepare', next)); actions.append(b); }
    if (actions.childElementCount) main.append(actions);
    // A la izquierda, qué hacer y los números del mes; a la derecha, los convenios con su botón. Todo entra en una pantalla.
    const numbers = status.net != null && Number(status.net) > 0 ? monthNumbers(status) : null; if (numbers) main.append(numbers.box);
    if (int(status.people) && status.agreements?.length) side.append(monthBoard(status, { step, tab, onTab: id => { tab = id; }, onHover: row => numbers?.show(row), onPick: (task, agreement) => openTask?.(task, current.period, current.type, agreement) }));
    else if (step.list.length) {
      const list = node('ul', null, 'mc-next-list');
      for (const [name, n] of step.list) { const li = node('li'); li.append(node('span', name), node('b', String(n))); list.append(li); }
      side.append(list);
    }
    head.replaceChildren(stepper(step, task => act(task)), again);
    const body = node('div', null, 'mc-next-body'); body.append(main); if (side.childElementCount) body.append(side); else body.classList.add('is-solo'); host.append(body);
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

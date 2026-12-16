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
/** Tablero: tres números grandes y una barra por convenio (de mayor a menor neto). */
export function monthBoard(status) {
  const box = node('section', null, 'mc-board'); box.setAttribute('aria-label', 'El mes en números');
  const kpis = node('div', null, 'mc-board-kpis');
  const kpi = (label, value, note) => { const k = node('div', null, 'mc-board-kpi'); k.append(node('span', label, 'mc-board-label'), node('strong', value), ...(note ? [node('small', note)] : [])); kpis.append(k); };
  kpi('Neto a pagar', ARS.format(Number(status.net)), 'lo que se acredita en las cuentas');
  kpi('Bruto', ARS.format(Number(status.gross)), 'antes de descuentos');
  kpi('Personas', Number(status.people).toLocaleString('es-AR'), (status.agreements ?? []).length + ' convenios');
  box.append(kpis);
  const rows = [...(status.agreements ?? [])].filter(a => Number(a.net) > 0).sort((a, b) => Number(b.net) - Number(a.net)), max = Math.max(1, ...rows.map(a => Number(a.net)));
  if (rows.length) {
    const list = node('ol', null, 'mc-board-bars');
    rows.forEach((a, i) => {
      const li = node('li'), bar = node('span', null, 'mc-board-bar'), fill = node('i'); fill.style.setProperty('--w', (Number(a.net) / max * 100).toFixed(1) + '%'); fill.style.setProperty('--d', (i * 60) + 'ms'); bar.append(fill);
      li.append(node('span', plainAgreement(a.agreement), 'mc-board-name'), bar, node('span', moneyShort(a.net) + ' · ' + a.people + (Number(a.people) === 1 ? ' persona' : ' personas'), 'mc-board-val'));
      li.title = plainAgreement(a.agreement) + ': ' + ARS.format(Number(a.net)) + ' neto, ' + a.people + ' personas';
      list.append(li);
    });
    box.append(node('h4', 'Neto por convenio'), list);
  }
  return box;
}

export function mountMonthNextStep(host, { openTask, onTask } = {}) {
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
    if (error) { host.dataset.tone = 'error'; host.append(node('h3', 'No se pudo leer cómo va el mes'), node('p', error, 'mc-next-text')); return; }
    if (!status) { host.dataset.tone = 'loading'; host.append(node('h3', 'Mirando cómo va el mes…'), node('p', 'Tarda unos segundos.', 'mc-next-text')); return; }
    const step = nextStepFor(status); current = { ...step, period: status.period, type: status.liquidationType }; host.dataset.tone = step.tone;
    host.append(node('h3', step.title), node('p', step.text, 'mc-next-text'));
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
    if (status.net != null && Number(status.net) > 0) host.append(monthBoard(status));
    const actions = node('div', null, 'mc-next-actions');
    if (step.action) { const go = node('button', step.action, 'button primary mc-next-go'); go.type = 'button'; go.addEventListener('click', () => act(step.task)); actions.append(go); }
    if (step.second) { const b = node('button', step.second[0], 'button'); b.type = 'button'; b.addEventListener('click', () => onTask?.(step.second[1], current?.period)); actions.append(b); }
    if (actions.childElementCount) host.append(actions);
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
      const period = nextStepPeriod(boot?.runs);
      const status = await getJson(LIQ + '?' + new URLSearchParams({ resource: 'month', period, liquidationType: 'monthly' }), signal);
      // Con el mes cerrado, los recibos dicen cuál es el paso siguiente. Sin permiso o si falla, se sigue sin ese dato.
      if (Number(status?.people) && Number(status.closed) === Number(status.people)) {
        try {
          const rec = await getJson('/api/internal-own-payroll-receipts?' + new URLSearchParams({ resource: 'month', period }), signal);
          const parts = (rec?.emissions ?? []).filter(e => e.sourceCurrent && (e.params?.types ?? ['monthly']).includes('monthly'));
          status.receipts = { parts: parts.length, current: parts.reduce((n, e) => n + (Number(e.recordCount) || 0), 0), approved: parts.filter(e => e.state === 'approved').length, pendingMine: parts.filter(e => e.state !== 'approved' && e.permissions && e.permissions.canApprove === false).length };
        } catch { /* sin recibos: el paso queda como antes */ }
      }
      if (!signal.aborted) paint(status);
    } catch (e) { if (!signal.aborted) paint(null, e?.status === 401 ? 'La sesión venció. Volvé a ingresar.' : e?.status === 404 || e?.status === 503 ? 'Esta función todavía no está instalada en la base. Usá los botones de abajo.' : e?.message || 'Probá de nuevo con «Actualizar».'); }
  }
  // Después de confirmar, anular o cerrar, el estado cambia: se vuelve a leer.
  let last = Date.now();
  document.addEventListener('mc:pending-refresh', () => { if (Date.now() - last < 20000) return; last = Date.now(); load(); });
  paint(null); load();
  return { load };
}

// «Mayor dedicación y Full Time» en Relojes: Hugo ve la propuesta de cada persona (desde las marcas del mes anterior),
// la acepta, la deja como el mes anterior, pone otro porcentaje o la rechaza, y la envía a Noelia como novedades 44/95.
// Nada se paga solo: el envío crea un lote de novedades que Noelia aprueba (otra persona) en «Aprobar todo».
import { dedicationRows, dedicationSummary, dedicationNoveltyRows, hoursLabel } from './attendance-dedication-model.js';

const NOVELTIES = '/api/internal-own-payroll-novelties', ROSTER = '/api/internal-data?resource=nativeroster&schema=2&status=all';
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const nextMonth = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const monthName = p => new Date(Date.UTC(Number(p.slice(0, 4)), Number(p.slice(5, 7)) - 1, 15)).toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const label = f => f.concept === '95' ? 'Full Time' : f.concept === '44' ? f.percent + ' %' : 'sin adicional';
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

async function getJson(url, options = {}) {
  const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json', ...(options.headers || {}) }, ...options });
  let j = null; try { j = await r.json(); } catch {}
  if (!r.ok || !j || j.ok === false) throw Object.assign(Error(j?.error || 'No se pudo completar. Probá de nuevo.'), { status: r.status, code: j?.code });
  return j;
}

export function mountAttendanceDedication(host) {
  host.className = 'ad';
  host.innerHTML = `<header class="ad-head"><div><h2>Mayor dedicación y Full Time</h2>
   <p>Propuesta por persona desde las horas por encima de 6 por día del mes anterior. Vos decidís; Noelia aprueba.</p></div>
   <div class="ad-pick"><label>Mes a liquidar<input type="month" data-ad-period></label><button class="button primary" type="button" data-ad-load>Calcular propuesta</button></div></header>
   <p class="ad-status" role="status" aria-live="polite" data-ad-status></p>
   <div class="ad-kpis" data-ad-kpis hidden></div>
   <div class="ad-tools" data-ad-tools hidden>
    <div class="ad-chips" role="group" aria-label="Mostrar"><button type="button" data-ad-filter="all" aria-pressed="true">Todos</button><button type="button" data-ad-filter="changed" aria-pressed="false">Cambian</button><button type="button" data-ad-filter="nomarks" aria-pressed="false">Sin marcas</button><button type="button" data-ad-filter="95" aria-pressed="false">Full Time</button></div>
    <input type="search" placeholder="Buscar por apellido o legajo" data-ad-search aria-label="Buscar persona">
    <div class="ad-bulk"><button type="button" class="button" data-ad-bulk="accept">Aceptar todas las propuestas</button><button type="button" class="button" data-ad-bulk="previous">Dejar todo como el mes anterior</button></div>
   </div>
   <div class="ad-table-wrap" data-ad-wrap hidden><table class="ad-table"><thead><tr><th>Persona</th><th>Días</th><th>Horas sobre 6 h</th><th>Mes anterior</th><th>Propuesta</th><th>Tu decisión</th></tr></thead><tbody data-ad-body></tbody></table></div>
   <footer class="ad-send" data-ad-send hidden><p data-ad-send-text></p><button class="button primary" type="button" data-ad-submit>Enviar a Noelia</button></footer>`;
  const $ = k => host.querySelector('[data-ad-' + k + ']');
  $('period').value = nextMonth();
  let history = null, names = new Map(), decisions = new Map(), filter = 'all', busy = false;
  const status = (t, kind = '') => { $('status').textContent = t; $('status').dataset.kind = kind; };
  const rows = () => dedicationRows(history, decisions);

  function render() {
    const all = rows(), s = dedicationSummary(all);
    $('kpis').hidden = $('tools').hidden = $('wrap').hidden = $('send').hidden = !history;
    // Los indicadores se crean una vez (con su entrada animada) y después sólo cambian sus números.
    const kpis = [['Personas', s.people], ['Full Time', s.fullTime], ['Mayor dedicación', s.dedication], ['Sin adicional', s.none], ['Cambian vs. mes anterior', s.changed], ['Sin marcas', s.withoutMarks]];
    if ($('kpis').children.length !== kpis.length) $('kpis').replaceChildren(...kpis.map(([k]) => { const c = el('div', 'ad-kpi'); c.append(el('strong'), el('span', '', k)); return c; }));
    kpis.forEach(([, v], i) => { $('kpis').children[i].firstChild.textContent = String(v); });
    const q = norm($('search').value);
    const shown = all.filter(r => (filter === 'all' || filter === 'changed' && r.changesFromPrevious || filter === 'nomarks' && r.proposal.reason === 'sin_marcas' || filter === '95' && r.final.concept === '95')
      && (!q || norm(r.legajo).startsWith(q) || norm(names.get(r.contractId)).includes(q)));
    $('body').replaceChildren(...shown.slice(0, 400).map(r => {
      const tr = el('tr'); if (r.changesFromPrevious) tr.className = 'ad-changed';
      const who = el('td'); who.append(el('strong', '', names.get(r.contractId) || 'Legajo ' + r.legajo), el('small', '', 'Legajo ' + r.legajo));
      const select = el('select'); select.setAttribute('aria-label', 'Decisión para el legajo ' + r.legajo);
      for (const [v, t] of [['accept', 'Aceptar propuesta (' + label(r.proposal) + ')'], ['previous', 'Igual al mes anterior (' + (r.previous ? label(r.previous) : 'nada') + ')'], ['95', 'Full Time'], ...[5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95].map(p => [String(p), p + ' %']), ['none', 'No corresponde']]) {
        const o = el('option', '', t); o.value = v; select.append(o);
      }
      const d = decisions.get(r.contractId);
      select.value = !d ? 'accept' : d.kind === 'custom' ? (d.fullTime ? '95' : String(d.percent)) : d.kind;
      select.addEventListener('change', () => {
        const v = select.value;
        if (v === 'accept') decisions.delete(r.contractId);
        else if (v === 'previous' || v === 'none') decisions.set(r.contractId, { kind: v });
        else decisions.set(r.contractId, v === '95' ? { kind: 'custom', fullTime: true } : { kind: 'custom', percent: Number(v) });
        render();
      });
      const dec = el('td'); dec.append(select);
      tr.append(who, el('td', '', r.completeDays + ' / ' + r.days), el('td', '', hoursLabel(r.aboveSeconds)), el('td', '', r.previous ? label(r.previous) : '—'),
        el('td', r.proposal.concept ? 'ad-prop' : 'ad-muted', label(r.proposal)), dec);
      return tr;
    }));
    const out = dedicationNoveltyRows(all, history?.period ?? '');
    $('send-text').textContent = history ? `Se envían ${out.length} novedades de ${monthName(history.period)} (${s.fullTime} Full Time, ${s.dedication} Mayor dedicación). Noelia las aprueba en «Aprobar todo».` : '';
    $('submit').disabled = busy || !out.length;
    $('load').disabled = busy;
  }

  async function load() {
    if (busy) return; busy = true; render(); history = null; decisions = new Map();
    status('Leyendo las marcas del mes anterior…');
    try {
      const period = $('period').value;
      const [h, roster] = await Promise.all([getJson('/api/internal-attendance?' + new URLSearchParams({ resource: 'dedication', period })), getJson(ROSTER).catch(() => null)]);
      history = h;
      const list = Array.isArray(roster?.rows) ? roster.rows : Object.values(roster ?? {}).find(Array.isArray) ?? [];
      names = new Map(list.filter(x => x?.contractId).map(x => [x.contractId, typeof x.name === 'string' ? x.name.trim() : '']));
      status(`Propuesta para ${monthName(h.period)} con las marcas de ${monthName(h.basisMonth)}. Revisá y decidí; nada se paga hasta que Noelia apruebe.`, 'ok');
    } catch (e) { status(e.status === 403 ? 'Tu cuenta no permite ver la dedicación. Pedile el permiso a Marcelo.' : e.message, 'error'); }
    finally { busy = false; render(); }
  }

  async function send() {
    if (busy || !history) return;
    const out = dedicationNoveltyRows(rows(), history.period);
    if (!out.length) return;
    busy = true; render(); status('Preparando el lote para Noelia…');
    try {
      const boot = (await getJson(NOVELTIES + '?resource=bootstrap')).data ?? {};
      const subjects = new Map((boot.subjects ?? []).map(s => [s.contractId, s]));
      const missing = out.filter(r => !subjects.has(r.contractId));
      if (missing.length) throw Error(`${missing.length} personas no están en el padrón de novedades (por ejemplo, legajo ${missing[0].legajo}). Revisalas y volvé a enviar.`);
      const body = { command: 'prepare', periodMonth: history.period + '-01', payrollType: 'monthly', reviewConfirmed: true,
        rows: out.map((r, i) => { const s = subjects.get(r.contractId); return { rowOrdinal: i + 1, legajo: s.legajo, contractId: r.contractId, identityToken: s.identityToken,
          conceptSourceId: r.conceptSourceId, costCenterSourceId: null, adjustmentMonth: null, quantityDecimal: r.quantityDecimal, amountCents: null,
          movementType: null, legalInstrument: null, observation: r.observation, forced: false }; }) };
      const post = b => getJson(NOVELTIES, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ operation: 'command', payload: b }) });
      const prepared = (await post(body)).data?.snapshot;
      if (!prepared?.id) throw Error('No se pudo preparar el lote.');
      await post({ command: 'submit', batchId: prepared.id, expectedRevision: prepared.revision, reasonReference: null, reviewConfirmed: true });
      status(`Listo: se enviaron ${out.length} novedades a Noelia. Las aprueba en «Aprobar todo».`, 'ok');
    } catch (e) { status(e.message, 'error'); }
    finally { busy = false; render(); }
  }

  $('load').addEventListener('click', load);
  $('submit').addEventListener('click', send);
  $('search').addEventListener('input', render);
  for (const b of host.querySelectorAll('[data-ad-filter]')) b.addEventListener('click', () => { filter = b.dataset.adFilter; for (const x of host.querySelectorAll('[data-ad-filter]')) x.setAttribute('aria-pressed', String(x === b)); render(); });
  for (const b of host.querySelectorAll('[data-ad-bulk]')) b.addEventListener('click', () => {
    decisions = new Map(); if (b.dataset.adBulk === 'previous') for (const r of rows()) decisions.set(r.contractId, { kind: 'previous' });
    render();
  });
  render();
  return { load };
}

if (typeof document !== 'undefined' && !globalThis.__adNoAutoMount) {
  const start = () => { const anchor = document.getElementById('attendanceMonthCalc') ?? document.querySelector('.page-head'); if (!anchor || document.getElementById('attendanceDedication')) return;
    const host = document.createElement('section'); host.id = 'attendanceDedication'; anchor.after(host); mountAttendanceDedication(host); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 0)); else setTimeout(start, 0);
}

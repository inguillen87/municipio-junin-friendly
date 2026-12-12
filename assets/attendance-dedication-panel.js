// «Mayor dedicación y Full Time» en Relojes: Hugo ve la propuesta de cada persona (desde las marcas del mes anterior),
// la acepta, la deja como el mes anterior, pone otro porcentaje o la rechaza, puede dejarla fija, y la envía a Liquidación.
// Nada se paga solo: Noelia toma el envío y lo carga como novedades, que siguen su aprobación. Mientras no lo tome,
// Hugo lo retira y lo vuelve a mandar corregido (273).
import { dedicationRows, dedicationSummary, dedicationNoveltyRows, hoursLabel, mergeDedicationState, dedicationDecisionRows, currentBatch } from './attendance-dedication-model.js';

const API = '/api/internal-attendance-dedication', ROSTER = '/api/internal-data?resource=nativeroster&schema=2&status=all';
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
   <p>Propuesta por persona desde las horas por encima de 6 por día del mes anterior. Vos decidís; Liquidación lo carga y lo aprueba.</p></div>
   <div class="ad-pick"><label>Mes a liquidar<input type="month" data-ad-period></label><button class="button primary" type="button" data-ad-load>Calcular propuesta</button></div></header>
   <p class="ad-status" role="status" aria-live="polite" data-ad-status></p>
   <div class="ad-batch" data-ad-batch hidden></div>
   <div class="ad-kpis" data-ad-kpis hidden></div>
   <div class="ad-tools" data-ad-tools hidden>
    <div class="ad-chips" role="group" aria-label="Mostrar"><button type="button" data-ad-filter="all" aria-pressed="true">Todos</button><button type="button" data-ad-filter="changed" aria-pressed="false">Cambian</button><button type="button" data-ad-filter="nomarks" aria-pressed="false">Sin marcas</button><button type="button" data-ad-filter="95" aria-pressed="false">Full Time</button></div>
    <input type="search" placeholder="Buscar por apellido o legajo" data-ad-search aria-label="Buscar persona">
    <div class="ad-bulk"><button type="button" class="button" data-ad-bulk="accept">Aceptar todas las propuestas</button><button type="button" class="button" data-ad-bulk="previous">Dejar todo como el mes anterior</button><button type="button" class="button" data-ad-bulk="fix">Dejar fijo lo elegido</button></div>
   </div>
   <div class="ad-table-wrap" data-ad-wrap hidden><table class="ad-table"><thead><tr><th>Persona</th><th>Días</th><th>Horas sobre 6 h</th><th>Mes anterior</th><th>Propuesta</th><th>Tu decisión</th><th>Fijo</th></tr></thead><tbody data-ad-body></tbody></table></div>
   <footer class="ad-send" data-ad-send hidden><p data-ad-send-text></p><button class="button primary" type="button" data-ad-submit>Enviar a Liquidación</button></footer>`;
  const $ = k => host.querySelector('[data-ad-' + k + ']');
  $('period').value = nextMonth();
  let history = null, state = null, names = new Map(), decisions = new Map(), filter = 'all', busy = false;
  const status = (t, kind = '') => { $('status').textContent = t; $('status').dataset.kind = kind; };
  const rows = () => dedicationRows(history, decisions);

  const when = t => new Date(t).toLocaleString('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  function renderBatch() {
    const box = $('batch'), b = currentBatch(state); box.hidden = !state; box.replaceChildren(); box.dataset.state = '';
    if (!state) return false;
    if (b.live) {
      const sent = b.live.events.find(e => e.state === 'submitted'), took = b.live.events.find(e => e.state === 'taken');
      box.dataset.state = b.live.state;
      box.append(el('b', '', b.live.state === 'taken' ? 'Liquidación ya lo tomó' : 'Enviado a Liquidación'),
        el('span', '', b.live.people + ' personas · ' + (b.live.state === 'taken' ? 'tomado el ' + when(took.at) + ' por ' + took.by : 'el ' + when(sent.at) + ' por ' + sent.by)));
      if (b.live.state === 'submitted' && state.canDecide) {
        const undo = el('button', 'button', 'Retirar envío para corregir'); undo.type = 'button'; undo.disabled = busy;
        undo.addEventListener('click', () => transition('withdraw', b.live.batchId)); box.append(undo);
      }
      return true;
    }
    if (b.returned) {
      const ev = b.returned.events.at(-1); box.dataset.state = 'returned';
      box.append(el('b', '', 'Liquidación lo devolvió'), el('span', '', '«' + (ev.note || 'sin comentario') + '» · ' + when(ev.at) + ' · ' + ev.by + '. Corregí y volvé a enviar.'));
      return false;
    }
    box.hidden = true; return false;
  }

  function render() {
    const locked = renderBatch();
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
      select.value = r.decision === 'custom' ? (d.fullTime ? '95' : String(d.percent)) : r.decision; select.disabled = locked;
      select.addEventListener('change', () => {
        const v = select.value;
        const fixed = decisions.get(r.contractId)?.fixed === true;
        if (v === 'accept' || v === 'previous' || v === 'none') decisions.set(r.contractId, { kind: v, fixed });
        else decisions.set(r.contractId, v === '95' ? { kind: 'custom', fullTime: true, fixed } : { kind: 'custom', percent: Number(v), fixed });
        render();
      });
      const dec = el('td'); dec.append(select);
      const fixTd = el('td', 'ad-fix'), fix = el('input'); fix.type = 'checkbox'; fix.disabled = locked || !r.final.concept;
      fix.checked = decisions.get(r.contractId)?.fixed === true && !!r.final.concept; fix.setAttribute('aria-label', 'Dejar fijo el legajo ' + r.legajo);
      fix.title = 'Fijo: se propone igual los meses siguientes hasta que lo cambies';
      fix.addEventListener('change', () => { const cur = decisions.get(r.contractId) ?? { kind: r.decision }; decisions.set(r.contractId, { ...cur, fixed: fix.checked }); render(); });
      fixTd.append(fix);
      const prevTd = el('td', '', r.previous ? label(r.previous) : '—'); if (r.previous?.source === 'GRH') prevTd.append(el('small', '', 'recibo GRH' + (r.previous.month ? ' de ' + monthName(r.previous.month).replace(/ de \d{4}$/, '') : '')));
      tr.append(who, el('td', '', r.completeDays + ' / ' + r.days), el('td', '', hoursLabel(r.aboveSeconds)), prevTd,
        el('td', r.proposal.concept ? 'ad-prop' : 'ad-muted', label(r.proposal)), dec, fixTd);
      return tr;
    }));
    const out = dedicationNoveltyRows(all, history?.period ?? ''), fixedN = all.filter(r => decisions.get(r.contractId)?.fixed && r.final.concept).length;
    $('send-text').textContent = !history ? '' : locked ? 'Este mes ya está enviado. Para cambiar algo, retirá el envío (mientras Liquidación no lo haya tomado).'
      : `${monthName(history.period)}: ${s.fullTime} Full Time y ${s.dedication} Mayor dedicación${fixedN ? `, ${fixedN} fijos` : ''}. Liquidación lo carga y lo aprueba; hasta que lo tome, lo podés retirar.`;
    $('submit').disabled = busy || locked || !all.length || !state?.canDecide; $('submit').hidden = !!state && !state.canDecide;
    for (const b of host.querySelectorAll('[data-ad-bulk]')) b.disabled = locked;
    $('load').disabled = busy;
  }

  async function load() {
    if (busy) return; busy = true; render(); history = null; decisions = new Map();
    status('Leyendo las marcas del mes anterior…');
    try {
      const period = $('period').value;
      const [h, roster] = await Promise.all([getJson(API + '?' + new URLSearchParams({ period })), getJson(ROSTER).catch(() => null)]);
      const merged = mergeDedicationState(h.data.history, h.data.state); history = merged.history; decisions = merged.decisions; state = h.data.state;
      const list = Array.isArray(roster?.rows) ? roster.rows : Object.values(roster ?? {}).find(Array.isArray) ?? [];
      names = new Map(list.filter(x => x?.contractId).map(x => [x.contractId, typeof x.name === 'string' ? x.name.trim() : '']));
      status(`Propuesta para ${monthName(history.period)} con las marcas de ${monthName(history.basisMonth)}. Revisá y decidí; nada se paga hasta que Liquidación apruebe.`, 'ok');
    } catch (e) { status(e.status === 403 ? 'Tu cuenta no permite ver la dedicación. Pedile el permiso a Marcelo.' : e.status === 503 ? 'Falta instalar la actualización de Mayor dedicación. Avisale a Marcelo.' : e.message, 'error'); }
    finally { busy = false; render(); }
  }

  const post = body => getJson(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify(body) });
  async function send() {
    if (busy || !history) return;
    const all = rows(); if (!all.length) return;
    busy = true; render(); status('Enviando a Liquidación…');
    try {
      const r = (await post({ command: 'submit', period: history.period, rows: dedicationDecisionRows(all, decisions) })).data;
      status(`Listo: enviado a Liquidación (${r.people} personas). Hasta que lo tomen, lo podés retirar.`, 'ok');
      await reloadState();
    } catch (e) { status(e.message, 'error'); }
    finally { busy = false; render(); }
  }
  async function transition(command, batchId) {
    if (busy) return; busy = true; render();
    try { await post({ command, batchId }); status(command === 'withdraw' ? 'Envío retirado. Corregí lo que haga falta y volvé a enviar.' : 'Listo.', 'ok'); await reloadState(); }
    catch (e) { status(e.message, 'error'); }
    finally { busy = false; render(); }
  }
  async function reloadState() { const h = await getJson(API + '?' + new URLSearchParams({ period: history.period })); state = h.data.state; }

  $('load').addEventListener('click', load);
  $('submit').addEventListener('click', send);
  $('search').addEventListener('input', render);
  for (const b of host.querySelectorAll('[data-ad-filter]')) b.addEventListener('click', () => { filter = b.dataset.adFilter; for (const x of host.querySelectorAll('[data-ad-filter]')) x.setAttribute('aria-pressed', String(x === b)); render(); });
  for (const b of host.querySelectorAll('[data-ad-bulk]')) b.addEventListener('click', () => {
    if (b.dataset.adBulk === 'fix') { for (const r of rows()) if (r.final.concept) decisions.set(r.contractId, { ...(decisions.get(r.contractId) ?? { kind: r.decision }), fixed: true }); render(); return; }
    const keep = new Map([...decisions].filter(([, d]) => d.fixed)); decisions = keep;
    for (const r of dedicationRows(history, new Map())) if (!keep.has(r.contractId)) decisions.set(r.contractId, { kind: b.dataset.adBulk === 'previous' ? 'previous' : (r.decision === 'previous' ? 'previous' : 'accept') });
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

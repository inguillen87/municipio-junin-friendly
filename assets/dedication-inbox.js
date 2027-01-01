// Novedades · «Mayor dedicación que mandó Personal»: Noelia ve el envío de Hugo del mes, lo carga como novedades propias
// (44 con el porcentaje, 95 Full Time), que siguen la aprobación de siempre, o lo devuelve con un comentario (273).
// Si se corta a mitad de camino, al reintentar no se crea un segundo lote: se recuerda el lote ya preparado.
const API = '/api/internal-attendance-dedication', NOVELTIES = '/api/internal-own-payroll-novelties';
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const ym = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const monthName = p => new Date(Date.UTC(+p.slice(0, 4), +p.slice(5, 7) - 1, 15)).toLocaleDateString('es-AR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const when = t => new Date(t).toLocaleString('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const memo = { get: k => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} } };

async function getJson(url, options = {}) {
  const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store', ...options, headers: { Accept: 'application/json', ...(options.headers || {}) } });
  let j = null; try { j = await r.json(); } catch {}
  if (!r.ok || !j || j.ok === false) throw Object.assign(Error(j?.error || 'No se pudo completar. Probá de nuevo.'), { status: r.status });
  return j;
}
const post = (url, body) => getJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify(body) });

/** Filas de novedades a partir del envío de Personal: sólo quien tiene 44 o 95. */
export function inboxNoveltyRows(batch) {
  return (batch?.rows ?? []).filter(r => r.concept === '44' || r.concept === '95').map(r => ({ contractId: r.contractId, legajo: r.legajo, conceptSourceId: r.concept,
    quantityDecimal: String(Number(r.percent)), observation: ('Mayor dedicación ' + batch.period + ' decidida por Personal' + (r.fixed ? ' (fija)' : '')).slice(0, 200) }));
}

export function mountDedicationInbox(host) {
  host.className = 'di'; host.hidden = true;
  const periods = (() => { const d = new Date(); d.setDate(1); const a = ym(d); d.setMonth(d.getMonth() + 1); return [ym(d), a]; })();
  let busy = false;

  async function refresh() {
    const found = [];
    for (const p of periods) {
      try { const s = (await getJson(API + '?' + new URLSearchParams({ period: p }))).data.state; if (!s.canTake) return; for (const b of s.batches) if (b.state === 'submitted') found.push(b); }
      catch (e) { if (e.status === 401 || e.status === 403 || e.status === 503) return; }
    }
    render(found);
  }

  function render(list) {
    host.hidden = !list.length; host.replaceChildren();
    for (const b of list) {
      const rows = inboxNoveltyRows(b), ft = rows.filter(r => r.conceptSourceId === '95').length, sent = b.events.find(e => e.state === 'submitted');
      const card = el('article', 'di-card'), head = el('div', 'di-head');
      head.append(el('b', '', 'Mayor dedicación de ' + monthName(b.period)), el('span', '', 'Mandado por ' + sent.by + ' el ' + when(sent.at)));
      const facts = el('p', 'di-facts', ft + ' Full Time · ' + (rows.length - ft) + ' Mayor dedicación · ' + (b.people - rows.length) + ' sin adicional');
      const msg = el('p', 'di-msg'); msg.setAttribute('role', 'status');
      const take = el('button', 'button primary', 'Cargar ' + rows.length + ' novedades'); take.type = 'button';
      const back = el('button', 'button', 'Devolver a Personal'); back.type = 'button';
      const note = el('textarea'); note.rows = 2; note.maxLength = 300; note.placeholder = 'Por qué lo devolvés (lo lee Hugo)'; note.hidden = true; note.setAttribute('aria-label', 'Motivo de la devolución');
      const actions = el('div', 'di-actions'); actions.append(take, back);
      take.disabled = !rows.length;
      take.addEventListener('click', async () => {
        if (busy) return; busy = true; take.disabled = back.disabled = true; msg.textContent = 'Preparando el lote de novedades…'; msg.dataset.kind = '';
        try {
          const key = 'mc.dedication.prepared.' + b.batchId;
          if (!memo.get(key)) {
            const boot = (await getJson(NOVELTIES + '?resource=bootstrap')).data ?? {};
            const subjects = new Map((boot.subjects ?? []).map(s => [s.contractId, s]));
            const missing = rows.filter(r => !subjects.has(r.contractId));
            if (missing.length) throw Error(missing.length + ' personas no están en el padrón de novedades (por ejemplo, legajo ' + missing[0].legajo + '). Devolvelo a Personal o revisalas.');
            const cmd = b2 => post(NOVELTIES, { operation: 'command', payload: b2 });
            const prepared = (await cmd({ command: 'prepare', periodMonth: b.period + '-01', payrollType: 'monthly', reviewConfirmed: true,
              rows: rows.map((r, i) => { const s = subjects.get(r.contractId); return { rowOrdinal: i + 1, legajo: s.legajo, contractId: r.contractId, identityToken: s.identityToken,
                conceptSourceId: r.conceptSourceId, costCenterSourceId: null, adjustmentMonth: null, quantityDecimal: r.quantityDecimal, amountCents: null,
                movementType: null, legalInstrument: null, observation: r.observation, forced: false }; }) })).data?.snapshot;
            if (!prepared?.id) throw Error('No se pudo preparar el lote.');
            await cmd({ command: 'submit', batchId: prepared.id, expectedRevision: prepared.revision, reasonReference: null, reviewConfirmed: true });
            memo.set(key, prepared.id);
          }
          await post(API, { command: 'take', batchId: b.batchId });
          msg.textContent = 'Listo: ' + rows.length + ' novedades cargadas. Siguen la aprobación de siempre, en «Aprobar todo».'; msg.dataset.kind = 'ok';
          setTimeout(refresh, 2500);
        } catch (e) { msg.textContent = e.message; msg.dataset.kind = 'error'; take.disabled = back.disabled = false; }
        finally { busy = false; }
      });
      back.addEventListener('click', async () => {
        if (note.hidden) { note.hidden = false; back.textContent = 'Confirmar devolución'; note.focus(); return; }
        if (note.value.trim().length < 3) { msg.textContent = 'Escribí en pocas palabras por qué lo devolvés.'; msg.dataset.kind = 'error'; note.focus(); return; }
        if (busy) return; busy = true; take.disabled = back.disabled = true;
        try { await post(API, { command: 'return', batchId: b.batchId, note: note.value.trim() }); msg.textContent = 'Devuelto a Personal. Hugo lo ve con tu comentario.'; msg.dataset.kind = 'ok'; setTimeout(refresh, 2500); }
        catch (e) { msg.textContent = e.message; msg.dataset.kind = 'error'; take.disabled = back.disabled = false; }
        finally { busy = false; }
      });
      card.append(head, facts, note, actions, msg); host.append(card);
    }
  }
  refresh();
  return { refresh };
}

if (typeof document !== 'undefined' && !globalThis.__diNoAutoMount) {
  const start = () => { const anchor = document.getElementById('ownNativeBulkNovelties'); if (!anchor || document.getElementById('dedicationInbox')) return;
    const host = document.createElement('section'); host.id = 'dedicationInbox'; host.setAttribute('aria-label', 'Mayor dedicación enviada por Personal'); anchor.before(host); mountDedicationInbox(host); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
}

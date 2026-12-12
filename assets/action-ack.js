// Acuse inequívoco después de una acción importante (guardar y enviar, aprobar, rechazar, cancelar, confirmar, anular):
// un cartel grande y accesible (role="alertdialog", modal) que dice en verde «Listo: …» o en rojo «No se pudo …» con
// «QUÉ HACER: …», y queda hasta que la persona toca «Entendido». Lenguaje llano, sin códigos internos.
// Sólo presentación: no pide datos ni guarda nada. Un acuse nuevo reemplaza al anterior.
const looksCoded = m => !m || /^[A-Z0-9_.:-]+$/.test(m.trim()) || !/\s/.test(m.trim()) || /\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/.test(m);
const dot = t => { t = String(t ?? '').trim(); return !t || /[.!?…]$/.test(t) ? t : t + '.'; };

/** Qué pasó y qué hacer, en palabras, a partir de un error (nunca muestra códigos). */
export function plainFailure(e) {
  const status = Number(e?.status) || 0, msg = String(e?.message ?? '').trim();
  const offline = e instanceof TypeError && /fetch|network|load failed/i.test(msg);
  if (offline) return { what: 'No hay conexión con MuniControl.', todo: 'Revisá la conexión a internet y volvé a intentarlo.' };
  if (e?.name === 'AbortError') return { what: 'La respuesta no llegó a tiempo y no sabemos si quedó registrado.', todo: 'No lo hagas de nuevo desde cero: tocá «Recuperar el mismo intento» o «Consultar este intento» para ver si quedó registrado.' };
  if (status === 401) return { what: 'Se cerró tu sesión.', todo: 'Volvé a entrar con tu usuario y repetí el paso.' };
  if (status === 403) return { what: 'Tu usuario no tiene permiso para este paso.', todo: 'Pedí el permiso a quien administra los usuarios, o que lo haga otra persona que lo tenga.' };
  if (status === 409) return { what: looksCoded(msg) ? 'Alguien cambió los mismos datos mientras tanto.' : dot(msg), todo: 'Tocá «Actualizar», revisá de nuevo y repetí el paso.' };
  return { what: looksCoded(msg) ? 'El sistema no aceptó el pedido.' : dot(msg), todo: 'Revisá lo que dice arriba y volvé a intentarlo. Si se repite, avisá a soporte y contá qué estabas haciendo.' };
}

let current = null;
/**
 * @param {{tone?:'ok'|'error'|'info', title:string, detail?:string, todo?:string, doc?:Document}} options
 * @returns {{close:()=>void, node:HTMLElement}|null}
 */
export function showActionAck({ tone = 'ok', title, detail = '', todo = '', doc = globalThis.document } = {}) {
  if (!doc?.body || !title) return null;
  const href = new URL('action-ack.css', import.meta.url).href;
  if (![...doc.querySelectorAll('link[rel=stylesheet]')].some(l => l.href === href)) { const link = doc.createElement('link'); link.rel = 'stylesheet'; link.href = href; doc.head.append(link); }
  current?.close(true);
  const back = doc.activeElement;
  const modal = typeof doc.createElement('dialog').showModal === 'function';
  const box = doc.createElement(modal ? 'dialog' : 'div');
  box.className = 'mc-ack mc-ack-' + (tone === 'error' ? 'error' : tone === 'info' ? 'info' : 'ok'); box.dataset.actionAck = tone;
  box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-modal', 'true');
  const id = 'mcAck' + Date.now().toString(36); box.setAttribute('aria-labelledby', id + 't'); box.setAttribute('aria-describedby', id + 'd');
  const icon = doc.createElement('span'); icon.className = 'mc-ack-icon'; icon.setAttribute('aria-hidden', 'true'); icon.textContent = tone === 'error' ? '!' : tone === 'info' ? 'i' : '✓';
  const h = doc.createElement('h2'); h.id = id + 't'; h.textContent = title;
  const body = doc.createElement('div'); body.id = id + 'd';
  if (detail) { const p = doc.createElement('p'); p.className = 'mc-ack-detail'; p.textContent = detail; body.append(p); }
  if (todo) { const p = doc.createElement('p'); p.className = 'mc-ack-todo'; const b = doc.createElement('strong'); b.textContent = 'QUÉ HACER: '; p.append(b, todo); body.append(p); }
  const ok = doc.createElement('button'); ok.type = 'button'; ok.className = 'button primary mc-ack-ok'; ok.dataset.ackClose = ''; ok.textContent = 'Entendido';
  box.append(icon, h, body, ok);
  let closed = false;
  const close = (silent = false) => { if (closed) return; closed = true; if (modal && box.open) box.close(); box.remove(); if (current?.node === box) current = null; if (!silent && back?.isConnected && typeof back.focus === 'function') back.focus({ preventScroll: true }); };
  ok.addEventListener('click', () => close());
  // Escape cierra igual que «Entendido» (el cartel no se va solo).
  box.addEventListener('cancel', event => { event.preventDefault(); close(); });
  box.addEventListener('keydown', event => { if (event.key === 'Escape' && !modal) close(); });
  doc.body.append(box);
  if (modal) { try { box.showModal(); } catch { box.setAttribute('open', ''); } } else box.setAttribute('open', '');
  ok.focus();
  current = { close, node: box };
  return current;
}

/** «Listo: …» en verde. */
export const ackDone = (title, detail = '', options = {}) => showActionAck({ ...options, tone: 'ok', title, detail });
/** «No se pudo <doing>» en rojo, con qué pasó y qué hacer en palabras. */
export function ackFailed(error, doing, options = {}) {
  const { what, todo } = plainFailure(error);
  return showActionAck({ ...options, tone: 'error', title: 'No se pudo ' + doing, detail: what, todo });
}
/** Un texto de resultado ya armado («Listo. …», «No se pudo … QUÉ HACER: …») se muestra como acuse con su color. */
export function ackFromText(text, options = {}) {
  const t = String(text ?? '').trim(); if (!t) return null;
  const [head, todo = ''] = t.split(/\s*QUÉ HACER:\s*/);
  const tone = /^(No se pudo|No se cargó|Todavía no se puede|Falta)/i.test(head) || /\b(No se pudo|Con problema)\b/.test(head) ? 'error' : /^(Listo|Todo al día)/i.test(head) ? 'ok' : 'info';
  const cut = head.search(/[.!?](\s|$)/), title = cut > 0 ? head.slice(0, cut + 1) : head, detail = cut > 0 ? head.slice(cut + 1).trim() : '';
  return showActionAck({ ...options, tone, title, detail, todo });
}

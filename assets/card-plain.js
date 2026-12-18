// Piezas comunes de las tarjetas «Para quien prepara» (Novedades y Nómina): el bloque visible
// «Para qué sirve · Qué hace · Dónde impacta · Qué sigue», el aviso final de qué sigue y los errores en palabras simples.
// Sólo presentación: no lee ni escribe datos.

import {ackFromText} from './action-ack.js';

const esc = t => String(t).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);

/** Bloque <dl class="mc-what"> con las cuatro preguntas, como en «Docentes y aguinaldo». */
export function cardWhat({sirve, hace, impacta, sigue}) {
  return '<dl class="mc-what"><dt>Para qué sirve</dt><dd>' + esc(sirve) + '</dd><dt>Qué hace</dt><dd>' + esc(hace) + '</dd><dt>Dónde impacta</dt><dd>' + esc(impacta) + '</dd><dt>Qué sigue</dt><dd>' + esc(sigue) + '</dd></dl>';
}

/** Frase final cuando quedó algo para aprobar. */
export const NEXT_APPROVE = 'AHORA: otra persona (no vos) entra en «Para aprobar» y toca «Aprobar todo lo que revisé».';

const looksCoded = m => !m || /^[A-Z0-9_.:-]+$/.test(m) || !/\s/.test(m.trim());
const dot = t => { t = String(t).trim(); return /[.!?…]$/.test(t) ? t : t + '.'; };

/**
 * Error en palabras simples: qué pasó y qué hacer. Nunca muestra códigos internos.
 * @param {any} e error lanzado
 * @param {string} doing qué se estaba haciendo, en infinitivo («preparar diciembre»)
 */
export function plainError(e, doing) {
  const status = Number(e?.status) || 0, msg = String(e?.message ?? '').trim();
  const offline = e instanceof TypeError && /fetch|network|load failed/i.test(msg);
  let what, todo;
  if (offline) { what = 'No hay conexión con MuniControl.'; todo = 'Revisá la conexión a internet y volvé a tocar el botón.'; }
  else if (status === 401) { what = 'Se cerró tu sesión.'; todo = 'Volvé a entrar con tu usuario y tocá el botón de nuevo.'; }
  else if (status === 403) { what = 'Tu usuario no tiene permiso para este paso.'; todo = 'Pedí el permiso a quien administra los usuarios, o que lo haga otra persona que lo tenga.'; }
  else if (status === 409) { what = looksCoded(msg) ? 'Alguien cambió los mismos datos mientras tanto.' : dot(msg); todo = 'Volvé a tocar el botón: se lee todo de nuevo.'; }
  else if (status === 422 || (e?.code && !/BUSY|UNAVAILABLE|TIMEOUT/.test(String(e.code)))) { what = looksCoded(msg) ? 'El sistema no aceptó el pedido.' : dot(msg); todo = 'No es algo que se arregle reintentando: avisá a soporte y contá qué tarjeta usabas (el pedido no se registró, no quedó nada a medias).'; }
  else { what = looksCoded(msg) ? 'El sistema no aceptó el pedido.' : dot(msg); todo = 'Volvé a tocar el botón en un momento. Si se repite, avisá a soporte y contá qué tarjeta usabas.'; }
  return 'No se pudo ' + doing + '. ' + what + ' QUÉ HACER: ' + todo;
}

/**
 * ¿Ya hay un lote de novedades enviado o aprobado con estos renglones? Evita cargar dos veces lo mismo al volver a
 * tocar el botón. `match(values)` reconoce un renglón propio (concepto y observación).
 * @returns {Promise<null|'submitted'|'approved'>}
 */
export async function loadedNoveltyLot(getJson, boot, {periodMonth, payrollType, match}) {
  for (const b of boot.batches ?? []) {
    if (b.periodMonth !== periodMonth || b.payrollType !== payrollType || !['submitted', 'approved'].includes(b.status)) continue;
    const d = await getJson('/api/internal-own-payroll-novelties?resource=detail&id=' + encodeURIComponent(b.id));
    if ((d?.rows ?? []).some(r => match(r.values ?? {}))) return b.status;
  }
  return null;
}

/** Carga los estilos de las tarjetas (novelty-roles.css) si la página todavía no los tiene. */
export function ensureCardStyles(doc = globalThis.document) {
  if (!doc?.head) return;
  const href = new URL('novelty-roles.css', import.meta.url).href;
  if ([...doc.querySelectorAll('link[rel=stylesheet]')].some(l => l.href === href)) return;
  const link = doc.createElement('link'); link.rel = 'stylesheet'; link.href = href; doc.head.append(link);
}

/**
 * Resultado final de una tarjeta: además de la línea de estado, un acuse grande («Listo…» en verde, «No se pudo… QUÉ
 * HACER: …» en rojo) que queda hasta tocar «Entendido». Los mensajes de avance («Leyendo…») no pasan por acá.
 */
export function cardOutcome(status, text) { status(text); ackFromText(text); return text; }

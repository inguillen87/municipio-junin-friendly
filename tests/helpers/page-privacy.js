// Ayudas para pruebas de paneles con la privacidad de la pestaña oculta (assets/page-privacy.js).
// Ocultar la pestaña ya no retira nada; sólo se retira si queda oculta más del plazo sin operaciones en curso.
// Estas ayudas simulan los dos casos sobre los documentos falsos de las pruebas (con o sin dispatchEvent).
import { pagePrivacy, PAGE_PRIVACY_EVENT } from '../../assets/page-privacy.js';

export { PAGE_PRIVACY_EVENT };

function emitter(doc, dispatch) {
  if (typeof dispatch === 'function') return dispatch;
  if (typeof doc.dispatch === 'function') return (type, detail) => doc.dispatch(type, detail);
  if (typeof doc.dispatchEvent === 'function') return type => doc.dispatchEvent(new Event(type));
  throw new Error('El documento de prueba no puede emitir eventos.');
}
// Los documentos falsos sin dispatchEvent reciben uno que reparte el aviso del módulo con su propio mecanismo.
function ensureDispatch(doc, send) {
  if (typeof doc.dispatchEvent !== 'function') doc.dispatchEvent = event => { send(event.type, event.detail); return true; };
}

function setHidden(doc, value) {
  try { doc.hidden = value; } catch { /* propiedad de sólo lectura */ }
  if (doc.hidden !== value) Object.defineProperty(doc, 'hidden', { configurable: true, value });
}

/** Oculta la pestaña por menos del plazo y la vuelve a mostrar: no debe retirarse nada. */
export function hidePageBriefly(doc, dispatch) {
  const send = emitter(doc, dispatch), privacy = pagePrivacy(doc);
  ensureDispatch(doc, send); privacy.configure({ hiddenMs: 15 * 60 * 1000 });
  setHidden(doc, true); send('visibilitychange');
  setHidden(doc, false); send('visibilitychange');
  return privacy.withdrawn();
}

const FAR = 1e12; // «todavía no pasó el plazo»: el tiempo de la prueba avanza sólo con elapseHiddenLimit()

/** Oculta la pestaña y deja vencer el plazo. Sin operaciones en curso los paneles retiran ya. Con una en curso no se
 * retira nada: el plazo corre recién cuando termina, y la prueba lo da por vencido con elapseHiddenLimit(). */
export function hidePageBeyondLimit(doc, dispatch) {
  const send = emitter(doc, dispatch), privacy = pagePrivacy(doc);
  ensureDispatch(doc, send); privacy.configure({ hiddenMs: FAR });
  setHidden(doc, true); send('visibilitychange');
  if (!privacy.busy()) privacy.configure({ hiddenMs: 0 });
  return privacy.withdrawn();
}

/** Con la pestaña oculta y la operación ya terminada, da por cumplido el plazo: los paneles retiran los datos. */
export function elapseHiddenLimit(doc) {
  const privacy = pagePrivacy(doc);
  privacy.configure({ hiddenMs: 0 });
  return privacy.withdrawn();
}

/** Vuelve a la pestaña (sigue retirado) y toca «Volver a cargar». */
export function returnAndReload(doc, dispatch) {
  const send = emitter(doc, dispatch), privacy = pagePrivacy(doc);
  ensureDispatch(doc, send); setHidden(doc, false); send('visibilitychange');
  privacy.reload();
  privacy.configure({ hiddenMs: 15 * 60 * 1000 });
  return privacy.withdrawn();
}


/**
 * Para pruebas que ejecutan funciones sueltas de un panel en un contexto propio (vm): reemplaza los nombres que el
 * panel importa de page-privacy.js. En esas pruebas, document.hidden=true representa la pestaña que quedó oculta MÁS
 * del plazo (cuando el módulo informa el retiro); ocultarla menos no retira nada y no hace falta simularlo.
 */
export function privacyGlobals(documentOf) {
  return {
    PAGE_PRIVACY_EVENT,
    pageWithdrawn: () => documentOf()?.hidden === true,
    pageWithdrawnMessage: (extra = '') => 'La pestaña estuvo oculta más de 15 minutos: por seguridad se retiraron los datos.' + (extra ? ' ' + extra : ''),
  };
}

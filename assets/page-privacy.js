// Privacidad de la pestaña oculta (decisión del dueño del producto, 03/12).
//
// Antes, cada panel borraba lo cargado y cortaba sus pedidos apenas la pestaña quedaba oculta
// (document.hidden / visibilitychange). Ahora la regla está sólo acá:
// 1. Ocultar la pestaña o minimizar NO borra nada ni corta pedidos en curso.
// 2. Si la pestaña sigue oculta más del plazo (15 minutos por defecto) y no hay operaciones en curso,
//    recién ahí se avisa a los paneles (evento PAGE_PRIVACY_EVENT con detail.withdrawn=true) para que
//    retiren los datos nominales. Si hay una operación en curso se espera a que termine y el plazo se
//    cuenta desde ese momento.
// 3. Al volver después de ese retiro se muestra «La pestaña estuvo oculta más de 15 minutos: por seguridad se
//    retiraron los datos. Volver a cargar». Al tocar «Volver a cargar» se avisa a los paneles
//    (detail.withdrawn=false) y cada uno verifica el acceso y vuelve a consultar como antes lo hacía al volver.
// 4. Cerrar sesión retira todo de inmediato (withdrawNow); el vencimiento de la sesión y el cambio de
//    cuenta los siguen manejando los paneles en el acto, como antes.
//
// Los paneles usan pageWithdrawn() donde antes leían document.hidden y escuchan PAGE_PRIVACY_EVENT
// donde antes escuchaban visibilitychange. Las operaciones en curso se cuentan solas (cada fetch que
// empieza con la pestaña visible, o que continúa una cadena de pedidos en curso); un trabajo que no sea
// fetch puede marcarse con holdPageOperation().
//
// El plazo se configura con <html data-page-privacy-minutes="N">, con globalThis.MUNICONTROL_PAGE_PRIVACY_MS
// (pruebas) o con configurePagePrivacy({hiddenMs}).

export const PAGE_PRIVACY_EVENT = 'municontrol:page-privacy';
export const PAGE_PRIVACY_DEFAULT_MINUTES = 15;
const DEFAULT_MS = PAGE_PRIVACY_DEFAULT_MINUTES * 60 * 1000;
// Un pedido que empieza con la pestaña ya oculta cuenta como operación en curso sólo si continúa otra
// (empezó mientras había una en curso o poco después de que terminara). Así una consulta en varias
// partes no se corta, y un control periódico de sesión no posterga el retiro para siempre.
const CHAIN_GRACE_MS = 5000;
const SINGLETON = Symbol.for('municontrol.page-privacy');
const WRAPPED = Symbol.for('municontrol.page-privacy.fetch');

export function pagePrivacyPlazo(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value < 0) return `${PAGE_PRIVACY_DEFAULT_MINUTES} minutos`;
  if (value >= 60000) { const minutes = Math.round(value / 60000); return minutes === 1 ? '1 minuto' : `${minutes} minutos`; }
  const seconds = Math.max(0, Math.round(value / 1000)); return seconds === 1 ? '1 segundo' : `${seconds} segundos`;
}

function configuredMs(doc, override) {
  if (Number.isFinite(override) && override >= 0) return override;
  const global = Number(globalThis.MUNICONTROL_PAGE_PRIVACY_MS);
  if (globalThis.MUNICONTROL_PAGE_PRIVACY_MS !== undefined && Number.isFinite(global) && global >= 0) return global;
  const minutes = Number(doc?.documentElement?.dataset?.pagePrivacyMinutes);
  if (Number.isFinite(minutes) && minutes > 0) return minutes * 60000;
  return DEFAULT_MS;
}

function makeEvent(type, detail, cancelable = false) {
  if (typeof CustomEvent === 'function') return new CustomEvent(type, { detail, cancelable });
  return { type, detail, cancelable, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
}

/**
 * Crea el control de privacidad de una pestaña. Lo usan el módulo compartido (una vez por documento) y las
 * pruebas unitarias, que pasan un documento, un reloj y temporizadores propios.
 */
export function createPagePrivacy({
  doc = globalThis.document,
  now = () => Date.now(),
  // En Node (pruebas) el temporizador no retiene el proceso; en el navegador unref no existe.
  setTimer = (fn, ms) => { if (typeof setTimeout !== 'function') return null; const id = setTimeout(fn, ms); id?.unref?.(); return id; },
  clearTimer = id => { if (typeof clearTimeout === 'function') clearTimeout(id); },
  hiddenMs,
  fetchHost = null,
  notice = true,
} = {}) {
  let plazo = configuredMs(doc, hiddenMs);
  let hidden = Boolean(doc?.hidden), hiddenAt = hidden ? now() : null, withdrawn = false, timer = null, reason = null;
  let inflight = 0, lastEnd = -Infinity, banner = null, disposed = false;
  const dispatch = detail => { try { doc?.dispatchEvent?.(makeEvent(PAGE_PRIVACY_EVENT, detail)); } catch (error) { setTimer(() => { throw error; }, 0); } };
  const cancel = () => { if (timer !== null) clearTimer(timer); timer = null; };
  const message = () => `La pestaña estuvo oculta más de ${pagePrivacyPlazo(plazo)}: por seguridad se retiraron los datos.`;
  // El plazo corre desde que se ocultó la pestaña o desde que terminó la última operación, lo que sea posterior.
  const deadline = () => Math.max(hiddenAt ?? now(), lastEnd) + plazo;
  function expire(why = 'hidden') {
    cancel(); if (withdrawn) return; withdrawn = true; reason = why; removeNotice(); dispatch({ withdrawn: true, reason: why });
  }
  function schedule() {
    cancel(); if (disposed || !hidden || withdrawn || inflight > 0) return;
    const wait = deadline() - now();
    if (wait <= 0) expire(); else timer = setTimer(() => { timer = null; schedule(); }, wait);
  }
  function removeNotice() { banner?.remove?.(); banner = null; }
  function showNotice() {
    if (!notice || !doc?.createElement || !doc.body) return;
    removeNotice();
    try { buildNotice(); } catch { banner = null; } // un documento incompleto (pruebas) no impide el retiro ni la vuelta
  }
  function buildNotice() {
    const box = doc.createElement('div'), text = doc.createElement('p'), button = doc.createElement('button');
    box.className = 'mc-page-privacy'; box.setAttribute('role', 'alert'); box.dataset.pagePrivacyNotice = '';
    text.textContent = message(); button.type = 'button'; button.className = 'primary'; button.textContent = 'Volver a cargar'; button.dataset.pagePrivacyReload = '';
    button.addEventListener('click', () => api.reload());
    box.append(text, button);
    // Si hay un diálogo modal abierto, el aviso va dentro: fuera de él no se podría tocar.
    let modal = null; try { modal = [...(doc.querySelectorAll?.('dialog[open]') ?? [])].filter(d => d.matches?.(':modal')).at(-1) ?? null; } catch { modal = null; }
    (modal ?? doc.body).prepend(box); banner = box;
  }
  function onVisibility() {
    if (disposed) return;
    const nowHidden = Boolean(doc.hidden);
    if (nowHidden) { if (!hidden) { hidden = true; hiddenAt = now(); } schedule(); return; }
    // Al volver: si el plazo ya se cumplió (el navegador puede demorar temporizadores de pestañas ocultas
    // o la computadora pudo suspenderse) se retira antes de mostrar nada.
    if (hidden && !withdrawn && inflight === 0 && now() >= deadline()) expire();
    hidden = false; hiddenAt = null; cancel();
    // Lo retirado sigue retirado hasta que la persona toca «Volver a cargar»: recién ahí los paneles vuelven a
    // verificar el acceso y a consultar (lo mismo que antes hacían al volver a la pestaña).
    if (withdrawn && reason === 'hidden') showNotice();
  }
  function hold() {
    let open = true; inflight++; cancel();
    return () => {
      if (!open) return; open = false; inflight = Math.max(0, inflight - 1);
      if (inflight > 0) return;
      // El plazo corre desde que terminó la operación. Nunca se retira en el mismo instante en que termina: primero
      // se muestra lo que trajo (el aviso de retiro, si corresponde, llega en otra vuelta del navegador).
      lastEnd = now(); cancel();
      if (hidden && !withdrawn && !disposed) timer = setTimer(() => { timer = null; schedule(); }, Math.max(0, deadline() - now()));
    };
  }
  const continuing = () => !hidden || inflight > 0 || now() - lastEnd <= CHAIN_GRACE_MS;
  function wrapFetch(host) {
    const original = host?.fetch;
    if (typeof original !== 'function' || original[WRAPPED]) return null;
    const wrapped = function (...args) {
      if (disposed || withdrawn || !continuing()) return original.apply(this, args);
      const release = hold();
      let result;
      try { result = original.apply(this, args); } catch (error) { release(); throw error; }
      Promise.resolve(result).then(release, release);
      return result;
    };
    wrapped[WRAPPED] = original; host.fetch = wrapped;
    return () => { if (host.fetch === wrapped) host.fetch = original; };
  }
  const unwrap = wrapFetch(fetchHost);
  doc?.addEventListener?.('visibilitychange', onVisibility);
  // Cerrar sesión retira todo de inmediato. Se escucha en captura para enterarse antes de que la página se vaya
  // (el botón puede aparecer después de instalarse este módulo).
  const onClick = event => { if (event?.target?.closest?.('#logoutButton')) api.withdrawNow('logout'); };
  doc?.addEventListener?.('click', onClick, true);
  const api = Object.freeze({
    doc,
    withdrawn: () => withdrawn,
    hidden: () => hidden,
    busy: () => inflight > 0,
    hiddenMs: () => plazo,
    message,
    configure({ hiddenMs: ms } = {}) { if (Number.isFinite(ms) && ms >= 0) { plazo = ms; schedule(); } },
    hold,
    track(promise) { const release = hold(); return Promise.resolve(promise).finally(release); },
    /** «Volver a cargar»: avisa a los paneles (detail.withdrawn=false) para que verifiquen el acceso y vuelvan a consultar. */
    reload() { if (!withdrawn || reason !== 'hidden' || hidden) return false; withdrawn = false; reason = null; removeNotice(); dispatch({ withdrawn: false, reason: 'reload' }); return true; },
    /** Cierre de sesión: retira todo ya, aunque haya operaciones en curso. */
    withdrawNow(why = 'logout') { cancel(); withdrawn = false; expire(why); },
    disposed: () => disposed,
    dispose() { disposed = true; cancel(); removeNotice(); unwrap?.(); doc?.removeEventListener?.('visibilitychange', onVisibility); doc?.removeEventListener?.('click', onClick, true); },
  });
  if (hidden) schedule();
  return api;
}

/** Control compartido de un documento (uno solo por documento, aunque lo importen muchos paneles o lo empaqueten
 * por separado las islas de React: el registro vive en globalThis). */
const instances = globalThis[Symbol.for('municontrol.page-privacy.registry')] ??= new WeakMap();
let inert = null;
export function pagePrivacy(doc = globalThis.document) {
  if (!doc || typeof doc !== 'object') return inert ??= createPagePrivacy({ doc: null });
  let current = instances.get(doc);
  if (current && !current.disposed()) return current;
  const global = doc === globalThis.document;
  if (global && globalThis[SINGLETON] && globalThis[SINGLETON].doc !== doc) globalThis[SINGLETON].dispose();
  current = createPagePrivacy({ doc, fetchHost: global ? globalThis : null });
  instances.set(doc, current); if (global) globalThis[SINGLETON] = current;
  return current;
}

/** true sólo cuando la pestaña quedó oculta más del plazo y se retiraron los datos (reemplaza a document.hidden). */
export const pageWithdrawn = doc => pagePrivacy(doc).withdrawn();
/** Texto llano para el estado del panel después del retiro. */
export const pageWithdrawnMessage = (extra = '', doc) => pagePrivacy(doc).message() + (extra ? ' ' + extra : '');
/** «Volver a cargar» desde un botón propio de una pantalla (equivale al del aviso). */
export const reloadWithdrawnPage = () => pagePrivacy().reload();
export const holdPageOperation = () => pagePrivacy().hold();
export const trackPageOperation = promise => pagePrivacy().track(promise);
export const configurePagePrivacy = options => pagePrivacy().configure(options);

if (typeof globalThis.document !== 'undefined') {
  // Se instala al cargar para que los pedidos empiecen a contarse desde el primer momento y para que los
  // scripts clásicos y las pruebas de navegador lo encuentren.
  pagePrivacy();
  globalThis.MuniControlPagePrivacy = Object.freeze({
    withdrawn: () => pageWithdrawn(), message: extra => pageWithdrawnMessage(extra), hold: holdPageOperation, track: trackPageOperation,
    configure: configurePagePrivacy, busy: () => pagePrivacy().busy(), hiddenMs: () => pagePrivacy().hiddenMs(),
    withdrawNow: why => pagePrivacy().withdrawNow(why), reload: () => pagePrivacy().reload(), EVENT: PAGE_PRIVACY_EVENT,
  });
}

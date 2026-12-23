// Pulso de «Para aprobar»: la campanita, «Para aprobar (N)» y el aviso de Novedades se actualizan solos, sin F5.
// Una sola pestaña por navegador (la visible que tiene el candado «municontrol-approvals-pulse») pregunta cada 20 s a
// /api/internal-approvals-pulse una huella mínima (migración 316): sin filas, sin nombres, sin cantidades. Si la huella
// cambió, avisa a las demás pestañas por BroadcastChannel y cada una dispara «mc:pending-refresh», que relee los circuitos.
// Para no congestionar la red ni mantener la base despierta: no pregunta con la pestaña oculta, con la página retirada por
// privacidad (MuniControlPagePrivacy) ni tras 20 minutos sin uso; ante errores espera cada vez más (hasta 5 minutos), y si
// el servidor todavía no tiene la 316 (503) se aparta en silencio. Con la sesión vencida o sin permiso (401/403) se detiene.
export const APPROVALS_PULSE_URL = '/api/internal-approvals-pulse';
export const APPROVALS_PULSE_LOCK = 'municontrol-approvals-pulse';
export const APPROVALS_PULSE_CHANNEL = 'municontrol-approvals-pulse';
export const APPROVALS_PULSE_EVERY_MS = 20000;
export const APPROVALS_PULSE_MAX_MS = 300000;
export const APPROVALS_PULSE_IDLE_MS = 1200000;
// Entre dos consultas seguidas por foco o visibilidad, al menos esto.
export const APPROVALS_PULSE_MIN_GAP_MS = 5000;
// Cuando esta pestaña registró algo (ya releyó sola), el cambio de huella que sigue no se vuelve a releer acá.
export const APPROVALS_PULSE_ABSORB_MS = 15000;
const TOKEN = /^[a-f0-9]{64}$/;

/** Espera tras `failures` errores seguidos: 20 s, 40 s, 80 s, 160 s y como mucho 5 minutos. */
export function approvalsPulseDelay(failures, every = APPROVALS_PULSE_EVERY_MS, max = APPROVALS_PULSE_MAX_MS) {
  return failures > 0 ? Math.min(max, every * 2 ** failures) : every;
}

export function createApprovalsPulse({
  doc = globalThis.document, win = globalThis.window, fetchImpl = (...a) => globalThis.fetch(...a),
  setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = id => clearTimeout(id), now = () => Date.now(),
  locks = globalThis.navigator?.locks, Channel = globalThis.BroadcastChannel,
  withdrawn = () => globalThis.MuniControlPagePrivacy?.withdrawn?.() === true,
  every = APPROVALS_PULSE_EVERY_MS, max = APPROVALS_PULSE_MAX_MS, idleMs = APPROVALS_PULSE_IDLE_MS, timeoutMs = 10000,
} = {}) {
  let token = null, etag = null, failures = 0, timer = null, inflight = false, stopped = false, started = false;
  let leader = false, release = null, lockAbort = null, lastInput = now(), lastPollAt = -Infinity, nextAt = 0, absorbUntil = 0, staleHidden = false;
  let channel = null;
  const listeners = [];
  const on = (target, type, fn, opts) => { if (!target?.addEventListener) return; target.addEventListener(type, fn, opts); listeners.push(() => target.removeEventListener(type, fn, opts)); };
  const hidden = () => doc?.hidden === true;
  const idle = () => now() - lastInput > idleMs;
  const wanted = () => started && !stopped && !hidden() && !withdrawn() && !idle();

  function fire() {
    if (hidden()) { staleHidden = true; return; }
    try { doc.dispatchEvent(new CustomEvent('mc:pending-refresh', {detail: {source: 'pulse'}})); } catch { /* sólo aviso */ }
  }
  function adopt(next, fromPeer) {
    if (!TOKEN.test(String(next))) return;
    const previous = token; token = next; etag = '"ap1-' + next + '"';
    if (!fromPeer) try { channel?.postMessage({type: 'token', token: next}); } catch { /* sin canal */ }
    if (previous === null || previous === next) return;
    if (now() < absorbUntil) { absorbUntil = 0; return; }
    fire();
  }
  function schedule(ms) { clearTimer(timer); timer = null; if (leader && wanted()) timer = setTimer(poll, Math.max(0, ms)); }
  /** Consultar pronto (al ganar el candado, volver a la pestaña o tomar foco), respetando la espera por errores. */
  function soon() { schedule(failures ? nextAt - now() : lastPollAt + APPROVALS_PULSE_MIN_GAP_MS - now()); }
  async function poll() {
    timer = null;
    if (inflight || !leader) return;
    if (!wanted()) { update(); return; }
    inflight = true;
    let outcome = 'error';
    try {
      const headers = {accept: 'application/json'}; if (etag) headers['if-none-match'] = etag;
      const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined;
      const response = await fetchImpl(APPROVALS_PULSE_URL, {credentials: 'same-origin', cache: 'no-store', headers, signal});
      if (response.status === 304) outcome = 'same';
      else if (response.status === 401 || response.status === 403) outcome = 'stop';
      else if (response.ok) {
        const body = await response.json().catch(() => null);
        if (body?.ok === true && TOKEN.test(String(body?.data?.token))) { outcome = 'same'; adopt(body.data.token, false); }
      }
    } catch { outcome = 'error'; }
    finally { inflight = false; }
    lastPollAt = now();
    if (outcome === 'stop') { stop(); return; }
    failures = outcome === 'error' ? failures + 1 : 0;
    const wait = approvalsPulseDelay(failures, every, max); nextAt = now() + wait;
    schedule(wait);
  }
  function resign() {
    clearTimer(timer); timer = null;
    if (lockAbort) { try { lockAbort.abort(); } catch { /* ya terminó */ } lockAbort = null; }
    if (release) release(); else leader = false;
  }
  function update() {
    if (!wanted()) { resign(); return; }
    if (leader) { if (!timer && !inflight) soon(); return; }
    if (!locks?.request) { leader = true; soon(); return; }
    if (lockAbort) return;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const pending = {abort() { controller?.abort(); }}; lockAbort = pending;
    Promise.resolve().then(() => locks.request(APPROVALS_PULSE_LOCK, controller ? {signal: controller.signal} : {}, () => new Promise(resolve => {
      if (lockAbort === pending) lockAbort = null;
      leader = true; release = () => { release = null; leader = false; clearTimer(timer); timer = null; resolve(); };
      if (!wanted()) { release(); return; }
      soon();
    }))).catch(() => { if (lockAbort === pending) lockAbort = null; });
  }
  const input = () => { const wasIdle = idle(); lastInput = now(); if (wasIdle) update(); };

  function start() {
    if (started || stopped) return api; started = true;
    if (typeof Channel === 'function') {
      // Una pestaña nueva pide la huella vigente («hello») para poder darse cuenta del próximo cambio aunque no consulte ella.
      try {
        channel = new Channel(APPROVALS_PULSE_CHANNEL);
        channel.onmessage = e => { const m = e?.data;
          if (m?.type === 'token') adopt(m.token, true);
          else if (m?.type === 'hello' && token) try { channel.postMessage({type: 'token', token}); } catch { /* sin canal */ } };
        channel.postMessage({type: 'hello'});
      } catch { channel = null; }
    }
    on(doc, 'visibilitychange', () => { if (!hidden() && staleHidden) { staleHidden = false; fire(); } update(); });
    on(win, 'focus', () => { if (leader && !inflight) soon(); else update(); });
    on(doc, 'municontrol:page-privacy', () => update());
    // Esta pestaña registró algo y ya relee: se consulta enseguida para que las otras pestañas se enteren ya.
    on(doc, 'mc:pending-refresh', e => { if (e?.detail?.source === 'pulse') return; absorbUntil = now() + APPROVALS_PULSE_ABSORB_MS; if (leader && !inflight && !failures) schedule(2000); });
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) on(doc, type, input, {passive: true});
    update();
    return api;
  }
  function stop() {
    stopped = true; resign();
    for (const off of listeners.splice(0)) { try { off(); } catch { /* ya no está */ } }
    try { channel?.close(); } catch { /* cerrado */ } channel = null;
  }
  const api = {start, stop, update, poll, state: () => ({token, etag, failures, leader, stopped, started, nextAt, staleHidden, polling: timer !== null})};
  return api;
}

/** Arranca una vez por página (lo llama la campanita cuando la cuenta tiene circuitos de aprobación). */
export function startApprovalsPulse(options = {}) {
  const g = globalThis;
  if (g.__mcApprovalsPulse) return g.__mcApprovalsPulse;
  g.__mcApprovalsPulse = createApprovalsPulse(options).start();
  return g.__mcApprovalsPulse;
}

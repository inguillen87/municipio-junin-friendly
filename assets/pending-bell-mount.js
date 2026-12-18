// Conecta la campanita de pendientes a la barra superior. Los avisos salen de dos lugares:
// - la consulta liviana de pendientes de condiciones salariales (migración 227), que trae quién pidió y qué se decidió;
// - los mismos circuitos de la bandeja «Pendientes de aprobación» (maestro, reglas, novedades, cuentas, altas,
//   licencias…), de los que la campanita toma sólo cuántos esperan y cuántos puede decidir esta cuenta.
// Así la campanita y la bandeja nunca dicen cosas distintas. No guarda fundamentos, nombres ni legajos.
import {mountPendingBell} from './pending-bell.js';
import {visibleApprovalSources, lastClosedMonth} from './approvals-inbox-model.js';
import {patientRead} from './approvals-inbox-model.js';
import {salaryConditionsPending} from './own-contract-salary-conditions-pending.js';
import {SALARY_CONDITIONS_READ} from './own-contract-salary-conditions-model.js';
import {ownRunWorkspaceAccess} from './own-payroll-run-workspace-model.js';
import {circuitFacts, bellAlerts, rosterAlerts, loadThresholds, ALERTS_HREF, ALERT_ROSTER} from './smart-alerts-model.js';
import {startApprovalsPulse} from './approvals-pulse.js';

export const PENDING_BELL_READERS = Object.freeze([
  Object.freeze({key: 'condiciones', title: 'Condiciones salariales', href: '/nomina#condiciones', url: '/api/internal-own-contract-salary-conditions?resource=pending', capabilities: SALARY_CONDITIONS_READ, parse: salaryConditionsPending}),
]);

/** Lectores que esta cuenta puede consultar: sólo los que tienen todos sus permisos. */
export function pendingBellReadersFor(caps, readers = PENDING_BELL_READERS) {
  return readers.filter(r => r.capabilities.every(c => caps.has(c)));
}

/** Una lectura por lector. La que falla o no cumple su contrato queda como «sin respuesta», nunca como cero.
 *  Si la base estaba ocupada con otra lectura igual, se reintenta antes de darla por perdida. */
export async function pendingBellSources(getJson, readers) {
  return Promise.all(readers.map(async r => {
    const source = {key: r.key, title: r.title, href: r.href};
    try { const body = await patientRead(() => getJson(r.url)); if (body?.ok !== true) throw new Error('PENDING_READ_FAILED'); r.parse(body.data); return {...source, pending: body.data}; }
    catch { return {...source, error: true}; }
  }));
}

/** Los circuitos de la bandeja, de a dos lecturas por vez como ella. De cada uno sale sólo la cuenta; el que falla queda sin respuesta. */
// `facts` (opcional, un Map): de la MISMA respuesta se guardan los hechos mínimos para las alertas calculadas
// (fechas de lo que espera, relojes, vencimientos). No es otra lectura.
export async function pendingBellCircuits(getJson, sources, period = lastClosedMonth(), facts = null) {
  const out = new Array(sources.length); let next = 0;
  const worker = async () => {
    while (next < sources.length) {
      const i = next++, s = sources[i], circuit = {key: s.key, title: s.title, href: s.href};
      try {
        const body = await patientRead(() => getJson(s.url({period}))); if (body?.ok !== true) throw new Error('PENDING_READ_FAILED');
        const r = s.pick(body); if (!Number.isSafeInteger(r?.count)) throw new Error('PENDING_READ_FAILED');
        try { facts?.set(s.key, circuitFacts(s.key, body)); } catch { /* sin hechos: el circuito igual cuenta */ }
        out[i] = {...circuit, count: r.count, reviewable: Number.isSafeInteger(r.reviewable) ? r.reviewable : null};
      } catch { out[i] = {...circuit, error: true}; }
    }
  };
  await Promise.all([worker(), worker()]); return out;
}

// Asistencia diaria (T4): sólo cuentas con lectura de asistencia por área. El servidor arma el corte por área y sede de los
// días civiles cerrados y devuelve únicamente conteos, estado y bloqueos; nunca nombres, legajos ni motivos.
// Las mismas capacidades que exige el servidor. Desde la decisión de Marcelo del 18/11 (opción B) el corte lee los horarios
// sólo de los contratos del área autorizada: alcanza con la lectura de asistencia por área.
export const PENDING_BELL_DAILY = Object.freeze({capabilities: Object.freeze(['attendance.area.read']), url: '/api/internal-attendance-daily-notice?resource=notices', everyMs: 300000});
const DAILY_READ_FIELDS = ['version', 'ready', 'days', 'scopeCount', 'notices', 'failedScopes'];
const dailyCount = v => Number.isSafeInteger(v) && v >= 0;

/** Convierte la lectura del servidor en fuentes para la campanita. Mientras el productor no esté instalado no hay avisos
 *  ni falla. Un área que no respondió, o una lectura que no cumple el contrato, se informa como «sin respuesta» (null),
 *  nunca como cero. Cada aviso lo valida después attendanceDailyNotice dentro de bellState. */
export function pendingBellDailySources(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length !== DAILY_READ_FIELDS.length
    || !DAILY_READ_FIELDS.every(k => Object.hasOwn(data, k)) || data.version !== 'attendance-daily-notice-read.v1'
    || typeof data.ready !== 'boolean' || !Array.isArray(data.days) || !Array.isArray(data.notices)
    || !dailyCount(data.scopeCount) || !dailyCount(data.failedScopes) || data.failedScopes > data.scopeCount) return [null];
  if (!data.ready) return data.notices.length || data.scopeCount || data.failedScopes ? [null] : [];
  return data.failedScopes ? [...data.notices, null] : [...data.notices];
}

/** Promesa que se cumple cuando la pantalla terminó de cargar lo suyo: después del evento load, `quietMs` sin que termine
 *  ningún pedido a /api/ (como mucho `maxMs` desde load). Los circuitos de la campanita son lecturas grandes que piden lo
 *  mismo que las pantallas (novedades, cuentas, lotes…): si salen a la vez compiten por la base y chocan con el candado de
 *  lectura (409 …_BUSY), y la pantalla tarda más. `early` la adelanta (la persona abrió la campanita). */
export function pageSettled({win = globalThis.window, doc = globalThis.document, quietMs = 1500, maxMs = 12000, early = null,
  Observer = globalThis.PerformanceObserver} = {}) {
  return new Promise(resolve => {
    if (!win || !doc) { resolve(); return; }
    let done = false, quiet = null, cap = null, observer = null;
    const finish = () => { if (done) return; done = true; clearTimeout(quiet); clearTimeout(cap); try { observer?.disconnect(); } catch {} resolve(); };
    const arm = () => { if (!done) { clearTimeout(quiet); quiet = setTimeout(finish, quietMs); } };
    const start = () => {
      if (done) return; cap = setTimeout(finish, maxMs);
      try { observer = new Observer(list => { if (list.getEntries().some(e => /\/api\//.test(String(e.name)))) arm(); }); observer.observe({type: 'resource'}); } catch { observer = null; }
      arm();
    };
    early?.then(finish, finish);
    if (doc.readyState === 'complete') start(); else win.addEventListener('load', start, {once: true});
  });
}

/** Lectura completa de la campanita. Las consultas livianas van siempre; los circuitos de la bandeja son lecturas grandes
 *  y se repiten como mucho cada tres minutos, o enseguida cuando una pantalla avisa que registró algo. La asistencia diaria
 *  se relee como mucho cada cinco minutos. */
// Padrón para las alertas de datos faltantes (ALERT_ROSTER): como mucho cada 15 minutos y sólo si la cuenta lo lee. Se guardan cuentas, no filas.
// Es el padrón completo: la campanita no lo pide sola al cargar cada pantalla (competiría con la lectura del padrón de la
// pantalla y con su candado de lectura). `roster` puede ser una función: se lee recién cuando devuelve true (al usar la campanita).
export const PENDING_BELL_ROSTER = ALERT_ROSTER;
export function pendingBellReading(getJson, readers, sources, {now = () => Date.now(), everyMs = 180000, daily = false, until = null, roster = false, thresholds = loadThresholds} = {}) {
  let facts = new Map(), rosterFound = null, rosterAt = 0, rosterRunning = null;
  const wantRoster = typeof roster === 'function' ? roster : () => roster;
  const refreshRoster = () => rosterRunning ??= patientRead(() => getJson(PENDING_BELL_ROSTER.url)).then(body => { rosterFound = Array.isArray(body?.data?.rows) ? rosterAlerts(body.data.rows) : null; }, () => { rosterFound = null; })
    .then(() => { rosterAt = now(); }).finally(() => { rosterRunning = null; });
  let circuits = null, readAt = 0, running = null, dailySources = null, dailyAt = 0, dailyRunning = null, dailyRefused = false;
  const refresh = () => { const next = new Map(); return running ??= pendingBellCircuits(getJson, sources, undefined, next).then(value => { circuits = value; facts = next; readAt = now(); }).finally(() => { running = null; }); };
  // Un 403 es definitivo para esta cuenta (sin capacidad, sin vínculo laboral o sin autoridad): no es «sin respuesta» y no se reintenta.
  const refreshDaily = () => dailyRunning ??= patientRead(() => getJson(PENDING_BELL_DAILY.url))
    .then(body => body?.ok === true ? pendingBellDailySources(body.data) : [null], e => e?.status === 403 ? (dailyRefused = true, []) : [null])
    .then(value => { dailySources = value; dailyAt = now(); }).finally(() => { dailyRunning = null; });
  return {
    invalidate() { readAt = 0; dailyAt = 0; },
    async read() {
      // La primera lectura espera a que la pantalla termine de cargar (ver pageSettled); después es inmediata.
      if (until) { await until; until = null; }
      const light = pendingBellSources(getJson, readers);
      const pending = [];
      if (sources.length && (circuits === null || now() - readAt >= everyMs)) pending.push(refresh());
      if (daily && !dailyRefused && (dailySources === null || now() - dailyAt >= PENDING_BELL_DAILY.everyMs)) pending.push(refreshDaily());
      if (wantRoster() && (rosterAt === 0 || now() - rosterAt >= PENDING_BELL_ROSTER.everyMs)) pending.push(refreshRoster());
      await Promise.all(pending);
      // Alertas calculadas con lo ya leído: antigüedad de pendientes, relojes, vencimientos y padrón.
      let alerts = [];
      try { alerts = [...bellAlerts((circuits ?? []).map(c => ({...c, facts: facts.get(c.key)})), {thresholds: thresholds(), now: now()}), ...(rosterFound ?? [])]; } catch { alerts = []; }
      return {sources: await light, circuits: circuits ?? [], dailySources: daily && !dailyRefused ? dailySources ?? [null] : [], dailyRefused, alerts};
    },
  };
}

/** Clave de «lo ya visto» de esta cuenta, municipio y rol, sin dejar el correo en el almacenamiento del navegador. */
export async function pendingBellAccountKey(accessKey, subtle = globalThis.crypto?.subtle) {
  const bytes = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode(accessKey)));
  return [...bytes.slice(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
}

async function getJson(url) {
  const response = await fetch(url, {credentials: 'same-origin', cache: 'no-store', headers: {accept: 'application/json'}, signal: AbortSignal.timeout(20000)});
  const body = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error('PENDING_READ_FAILED'), {status: response.status, code: body?.code});
  return body;
}

/** Monta la campanita en la barra superior si hay sesión y al menos un circuito que la cuenta pueda consultar. Si no, no muestra nada. */
// Pulso (316): sólo en la página real; las pruebas pasan su propio documento y no arrancan consultas.
const defaultPulse = doc => doc === globalThis.document ? startApprovalsPulse({doc}) : null;
export async function startPendingBell(doc = document, read = getJson, {retry = (fn, ms) => setTimeout(fn, ms), settled = pageSettled, pulse = defaultPulse} = {}) {
  const actions = doc.querySelector('.topbar .top-actions, .topbar .topbar-actions');
  if (!actions || actions.querySelector('[data-pending-bell-host]')) return null;
  let access; try { access = ownRunWorkspaceAccess(await read('/api/internal-auth')); } catch { return null; }
  const readers = pendingBellReadersFor(access.caps), sources = visibleApprovalSources(access.caps), daily = PENDING_BELL_DAILY.capabilities.every(c => access.caps.has(c)), roster = PENDING_BELL_ROSTER.capabilities.every(c => access.caps.has(c));
  if (readers.length === 0 && sources.length === 0 && !daily) return null;
  // Usar la campanita (o el teclado sobre ella) adelanta la primera lectura.
  let release; const early = new Promise(resolve => { release = resolve; });
  // El padrón (alertas de datos faltantes) se lee recién cuando la persona usa la campanita, no al cargar la pantalla.
  let rosterWanted = false;
  const reading = pendingBellReading(read, readers, sources, {daily, roster: () => roster && rosterWanted, until: settled ? settled({early}) : null});
  // Una cuenta que sólo lee asistencia por área ve la campanita recién cuando la lectura diaria está instalada y responde;
  // antes no hay nada que avisarle y una campanita vacía diría que ningún circuito respondió.
  if (readers.length === 0 && sources.length === 0) {
    const first = await reading.read().catch(() => null);
    if (first?.dailyRefused) return null;
    if (!first || first.dailySources.length === 0 || first.dailySources.every(s => s === null)) {
      // Sin avisos todavía o la lectura falló: se vuelve a intentar sola cada cinco minutos, sin recargar la página.
      retry(() => startPendingBell(doc, read, {retry, settled}), PENDING_BELL_DAILY.everyMs);
      return null;
    }
  }
  if (actions.querySelector('[data-pending-bell-host]')) return null;
  const host = doc.createElement('div'); host.dataset.pendingBellHost = ''; actions.prepend(host);
  let bell = null;
  const use = () => { release(); if (roster && !rosterWanted) { rosterWanted = true; bell?.load(); } };
  for (const type of ['pointerdown', 'keydown']) host.addEventListener(type, use, {once: true});
  // Va antes que el aviso que escucha la campanita: cuando una pantalla registra algo, los circuitos se leen de nuevo.
  doc.addEventListener('mc:pending-refresh', () => reading.invalidate());
  // Cada lectura avisa a la pantalla sólo cuántas propuestas puede decidir esta cuenta por circuito (Novedades muestra
  // «Tenés N cosas para aprobar» arriba de todo). Sin nombres, legajos ni fundamentos.
  const announced = async () => { const r = await reading.read(); try { doc.dispatchEvent(new CustomEvent('mc:pending-counts', {detail: {circuits: r.circuits.map(c => ({key: c.key, title: c.title, href: c.href, count: c.count ?? null, reviewable: c.reviewable ?? null, error: c.error === true}))}})); } catch { /* sólo aviso */ } return r; };
  bell = mountPendingBell({host, accountKey: await pendingBellAccountKey(access.key), read: announced, inboxHref: sources.length ? '/nomina#resumen' : '', alertsHref: ALERTS_HREF});
  // Tiempo real sin F5: con circuitos de aprobación, una pestaña por navegador pregunta cada 20 s si algo cambió y, si
  // cambió, dispara «mc:pending-refresh» (la campanita relee, «Para aprobar» y Novedades se repintan con la nueva cuenta).
  if (sources.length || readers.length) { try { pulse(doc); } catch { /* sin pulso: la campanita sigue como antes */ } }
  return bell;
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => startPendingBell(), {once: true}); else startPendingBell();
}

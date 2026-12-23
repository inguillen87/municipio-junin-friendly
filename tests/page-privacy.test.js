import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createPagePrivacy, PAGE_PRIVACY_EVENT, pagePrivacyPlazo } from '../assets/page-privacy.js';

const MIN = 60000;
// Documento, reloj y temporizadores falsos: el tiempo sólo avanza con advance().
function harness({ hiddenMs = 15 * MIN, fetchImpl } = {}) {
  let clock = 0, nextId = 1;
  const timers = new Map(), events = [];
  const doc = new EventTarget();
  doc.hidden = false;
  doc.addEventListener(PAGE_PRIVACY_EVENT, event => events.push(event.detail));
  const host = fetchImpl ? { fetch: fetchImpl } : null;
  const privacy = createPagePrivacy({
    doc, hiddenMs, fetchHost: host, notice: false, now: () => clock,
    setTimer: (fn, ms) => { const id = nextId++; timers.set(id, { at: clock + ms, fn }); return id; },
    clearTimer: id => timers.delete(id),
  });
  const advance = ms => {
    const end = clock + ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]); clock = due[1].at; due[1].fn();
    }
    clock = end;
  };
  const setHidden = value => { doc.hidden = value; doc.dispatchEvent(new Event('visibilitychange')); };
  return { doc, privacy, events, advance, setHidden, host, timers };
}

test('ocultar la pestaña menos que el plazo no retira nada', () => {
  const h = harness();
  h.setHidden(true); h.advance(14 * MIN); h.setHidden(false);
  assert.equal(h.privacy.withdrawn(), false);
  assert.deepEqual(h.events, []);
  h.setHidden(true); h.advance(14 * MIN + 59000); assert.equal(h.privacy.withdrawn(), false);
  assert.deepEqual(h.events, [], 'cada vez que se oculta el plazo empieza de nuevo');
});

test('oculta más que el plazo sin operaciones: retira, y al volver sigue retirado hasta «Volver a cargar»', () => {
  const h = harness();
  h.setHidden(true); h.advance(15 * MIN - 1); assert.equal(h.privacy.withdrawn(), false);
  h.advance(1);
  assert.equal(h.privacy.withdrawn(), true);
  assert.deepEqual(h.events, [{ withdrawn: true, reason: 'hidden' }]);
  assert.equal(h.privacy.reload(), false, 'con la pestaña oculta no se vuelve a cargar');
  h.setHidden(false);
  assert.equal(h.privacy.withdrawn(), true, 'volver a la pestaña no muestra de nuevo lo retirado');
  assert.equal(h.privacy.reload(), true);
  assert.equal(h.privacy.withdrawn(), false);
  assert.deepEqual(h.events.at(-1), { withdrawn: false, reason: 'reload' });
  assert.equal(h.privacy.message(), 'La pestaña estuvo oculta más de 15 minutos: por seguridad se retiraron los datos.');
});

test('si el temporizador se demoró, el retiro se aplica al volver antes de mostrar datos', () => {
  const h = harness();
  h.setHidden(true); h.timers.clear(); // el navegador no disparó el temporizador (pestaña congelada, equipo suspendido)
  h.advance(20 * MIN); assert.equal(h.privacy.withdrawn(), false);
  h.setHidden(false);
  assert.deepEqual(h.events, [{ withdrawn: true, reason: 'hidden' }]);
  assert.equal(h.privacy.withdrawn(), true);
});

test('una operación en curso posterga el retiro y el plazo se cuenta desde que termina', () => {
  const h = harness();
  const release = h.privacy.hold();
  h.setHidden(true); h.advance(40 * MIN);
  assert.equal(h.privacy.withdrawn(), false, 'no se corta una operación en curso');
  release(); h.advance(15 * MIN - 1);
  assert.equal(h.privacy.withdrawn(), false, 'el plazo empieza al terminar la operación');
  h.advance(1);
  assert.equal(h.privacy.withdrawn(), true);
});

test('al terminar la operación nunca se retira en el mismo instante: primero se muestra lo que trajo', () => {
  const h = harness({ hiddenMs: 0 });
  const release = h.privacy.hold();
  h.setHidden(true); assert.equal(h.privacy.withdrawn(), false);
  release();
  assert.equal(h.privacy.withdrawn(), false, 'la continuación de la operación todavía puede mostrar su resultado');
  h.advance(0);
  assert.equal(h.privacy.withdrawn(), true);
});

test('los pedidos fetch cuentan como operación en curso; un control periódico con la pestaña oculta no posterga', async () => {
  let resolveFetch; const calls = [];
  const h = harness({ fetchImpl: (...args) => { calls.push(args); return new Promise(resolve => { resolveFetch = resolve; }); } });
  const pending = h.host.fetch('/api/consulta'); // empieza con la pestaña visible
  h.setHidden(true); h.advance(30 * MIN);
  assert.equal(h.privacy.busy(), true); assert.equal(h.privacy.withdrawn(), false);
  resolveFetch({ ok: true }); await pending; await null;
  assert.equal(h.privacy.busy(), false);
  // Un pedido que continúa la misma consulta (empieza enseguida) también cuenta.
  const chained = h.host.fetch('/api/consulta?pagina=2'); assert.equal(h.privacy.busy(), true);
  resolveFetch({ ok: true }); await chained; await null;
  h.advance(10 * MIN);
  // Un control de sesión aislado, minutos después y con la pestaña oculta, no reinicia el plazo.
  const poll = h.host.fetch('/api/internal-auth'); assert.equal(h.privacy.busy(), false);
  resolveFetch({ ok: true }); await poll;
  h.advance(5 * MIN);
  assert.equal(h.privacy.withdrawn(), true);
  assert.equal(calls.length, 3);
});

test('un fetch que falla también libera la operación', async () => {
  const h = harness({ fetchImpl: () => Promise.reject(new Error('red')) });
  await assert.rejects(h.host.fetch('/x'));
  await null;
  assert.equal(h.privacy.busy(), false);
});

test('cerrar sesión retira ya, aunque haya operaciones en curso y la pestaña esté a la vista', () => {
  const h = harness();
  h.privacy.hold();
  h.privacy.withdrawNow('logout');
  assert.equal(h.privacy.withdrawn(), true);
  assert.deepEqual(h.events, [{ withdrawn: true, reason: 'logout' }]);
  h.setHidden(true); h.setHidden(false);
  assert.equal(h.privacy.withdrawn(), true, 'volver a la pestaña no reabre lo retirado por cierre de sesión');
});

test('el botón de cerrar sesión dispara el retiro inmediato', () => {
  const h = harness();
  const target = { closest: selector => selector === '#logoutButton' ? target : null };
  const event = new Event('click'); Object.defineProperty(event, 'target', { value: target });
  h.doc.dispatchEvent(event);
  assert.deepEqual(h.events, [{ withdrawn: true, reason: 'logout' }]);
});

test('el plazo es configurable', () => {
  const h = harness({ hiddenMs: 2 * MIN });
  assert.equal(h.privacy.message(), 'La pestaña estuvo oculta más de 2 minutos: por seguridad se retiraron los datos.');
  h.setHidden(true); h.advance(2 * MIN); assert.equal(h.privacy.withdrawn(), true);
  const g = harness(); g.privacy.configure({ hiddenMs: 30000 }); g.setHidden(true); g.advance(30000); assert.equal(g.privacy.withdrawn(), true);
  assert.equal(pagePrivacyPlazo(MIN), '1 minuto'); assert.equal(pagePrivacyPlazo(1500), '2 segundos');
});

test('al volver se ofrece «Volver a cargar», dentro del diálogo modal abierto si lo hay', () => {
  class Node extends EventTarget {
    constructor(tag) { super(); this.tag = tag; this.children = []; this.dataset = {}; this.attrs = {}; this.parent = null; }
    setAttribute(k, v) { this.attrs[k] = v; }
    append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n); } }
    prepend(n) { n.parent = this; this.children.unshift(n); }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null; }
    matches(selector) { return selector === ':modal' && this.modal === true; }
  }
  let clock = 0, timer = null;
  const doc = new EventTarget(); doc.hidden = false; doc.body = new Node('body'); doc.createElement = tag => new Node(tag);
  const dialogs = []; doc.querySelectorAll = selector => selector === 'dialog[open]' ? dialogs : [];
  const events = []; doc.addEventListener(PAGE_PRIVACY_EVENT, e => events.push(e.detail));
  const privacy = createPagePrivacy({ doc, hiddenMs: 1000, now: () => clock, setTimer: fn => { timer = fn; return 1; }, clearTimer: () => { timer = null; } });
  const hide = value => { doc.hidden = value; doc.dispatchEvent(new Event('visibilitychange')); };
  hide(true); clock = 1000; timer?.(); hide(false);
  const banner = doc.body.children[0];
  assert.equal(banner.className, 'mc-page-privacy'); assert.equal(banner.attrs.role, 'alert');
  assert.equal(banner.children[0].textContent, 'La pestaña estuvo oculta más de 1 segundo: por seguridad se retiraron los datos.');
  assert.equal(banner.children[1].textContent, 'Volver a cargar');
  banner.children[1].dispatchEvent(new Event('click'));
  assert.equal(doc.body.children.length, 0);
  assert.deepEqual(events, [{ withdrawn: true, reason: 'hidden' }, { withdrawn: false, reason: 'reload' }]);
  const dialog = new Node('dialog'); dialog.modal = true; dialogs.push(dialog);
  hide(true); clock = 3000; timer?.(); hide(false);
  assert.equal(doc.body.children.length, 0); assert.equal(dialog.children[0].className, 'mc-page-privacy');
  privacy.dispose();
  assert.equal(dialog.children.length, 0, 'al desmontar se retira el aviso');
});

test('ningún panel vuelve a borrar al ocultar: visibilitychange y document.hidden quedan sólo en el módulo y en pausas de refresco', () => {
  const dir = new URL('../assets/', import.meta.url);
  // Archivos que todavía leen document.hidden sólo para no refrescar en segundo plano (no retiran datos ni cortan pedidos).
  const pauseOnly = new Set(['attendance-clock-operations.js', 'reason-defaults.js', 'approvals-pulse.js', 'internal-capability-gate.js', 'pending-bell.js', 'workspace-quickbar.js', 'approvals-inbox.js', 'legal-contract-agenda-ui.js', 'legal-alert-center-ui.js', 'budget-structure-workbench.js', 'absence-charts.js', 'clock-dashboard.js', 'clock-fleet-panel.js', 'clock-fleet-workspace-panel.js', 'pm10-reception.js', 'payroll-navigation.js', 'report-centre.js']);
  const offenders = [];
  for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.js') && n !== 'page-privacy.js')) {
    const source = fs.readFileSync(new URL(name, dir), 'utf8');
    if (!/visibilitychange|document\.hidden|doc\.hidden|owner\.hidden/.test(source)) continue;
    if (!pauseOnly.has(name)) offenders.push(name);
  }
  assert.deepEqual(offenders, []);
});

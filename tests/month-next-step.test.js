import test from 'node:test';
import assert from 'node:assert/strict';
import { nextStepFor, nextStepPeriod } from '../assets/month-next-step.js';

const base = { version: 'own-month-status.v1', period: '2026-12', liquidationType: 'monthly', runs: 40, people: 829, closed: 0, confirmedOpen: 0, calculatedPending: 0, calculatedPendingMine: 0, agreements: [] };

test('nada calculado: el paso es calcular', () => {
  const s = nextStepFor({ ...base, runs: 0, people: 0 });
  assert.equal(s.step, 'calc'); assert.equal(s.task, 'calc'); assert.match(s.title, /^Diciembre de 2026: todavía no se calculó/);
});

test('hay calculado sin confirmar: confirmar, con lista por convenio', () => {
  const s = nextStepFor({ ...base, calculatedPending: 30, calculatedPendingMine: 10, confirmedOpen: 5, agreements: [{ agreement: 'PERSONAL DE JARDINES MATERNALES', calculatedPending: 29 }, { agreement: 'PLANTA PERMANENTE', calculatedPending: 1 }] });
  assert.equal(s.step, 'confirm'); assert.equal(s.action, 'Confirmar 30 personas'); assert.equal(s.tone, 'todo');
  assert.deepEqual(s.list, [['Personal De Jardines Maternales', 29], ['Planta Permanente', 1]]);
});

test('todo lo pendiente lo calculó quien mira: espera a otra persona, sin botón', () => {
  const s = nextStepFor({ ...base, calculatedPending: 29, calculatedPendingMine: 29 });
  assert.equal(s.step, 'confirm'); assert.equal(s.tone, 'wait'); assert.equal(s.action, null); assert.match(s.text, /otra persona/);
});

test('confirmado sin cerrar: cerrar; 1 persona en singular', () => {
  const s = nextStepFor({ ...base, closed: 800, confirmedOpen: 29, agreements: [{ agreement: 'PERSONAL DE JARDINES MATERNALES', confirmedOpen: 29, closed: 75 }, { agreement: 'PLANTA', closed: 75 }] });
  assert.equal(s.step, 'close'); assert.equal(s.action, 'Cerrar 29 personas'); assert.deepEqual(s.list, [['Personal De Jardines Maternales', 29]]);
  assert.equal(nextStepFor({ ...base, closed: 1, confirmedOpen: 1 }).action, 'Cerrar 1 persona');
});

test('todo cerrado: recibos y banco', () => {
  const s = nextStepFor({ ...base, closed: 829 });
  assert.equal(s.step, 'done'); assert.equal(s.task, 'recibos'); assert.deepEqual(s.second, ['Archivo del banco', 'banco']); assert.match(s.title, /829 personas/);
});

test('mes a mirar: el último con liquidación mensual; sin corridas, el mes en curso', () => {
  assert.equal(nextStepPeriod([{ period: '2026-11', liquidationType: 'monthly' }, { period: '2026-12', liquidationType: 'monthly' }, { period: '2027-01', liquidationType: 'sac' }]), '2026-12');
  assert.equal(nextStepPeriod([], new Date(2027, 0, 5)), '2027-01');
  assert.equal(nextStepPeriod(null, new Date(2027, 0, 5)), '2027-01');
});

test('cerrar: si todo lo que falta lo preparó quien mira, espera sin botón', () => {
  const s = nextStepFor({ ...base, closed: 800, confirmedOpen: 29, confirmedOpenMine: 29 });
  assert.equal(s.step, 'close'); assert.equal(s.tone, 'wait'); assert.equal(s.action, null); assert.match(s.text, /otra persona/);
  const t = nextStepFor({ ...base, closed: 800, confirmedOpen: 29, confirmedOpenMine: 0 });
  assert.equal(t.tone, 'todo'); assert.equal(t.action, 'Cerrar 29 personas');
});

test('importes cortos para el tablero', async () => {
  const {moneyShort} = await import('../assets/month-next-step.js');
  assert.equal(moneyShort('759855925.66'), '$ 759,9 M');
  assert.equal(moneyShort('850000'), '$ 850 mil');
});

test('mes cerrado: el paso siguiente sale de los recibos', () => {
  const closed = { ...base, closed: 829 };
  assert.equal(nextStepFor({ ...closed, receipts: { parts: 0, current: 0, approved: 0, pendingMine: 0 } }).action, 'Emitir recibos');
  const wait = nextStepFor({ ...closed, receipts: { parts: 18, current: 829, approved: 0, pendingMine: 18 } });
  assert.equal(wait.tone, 'wait'); assert.equal(wait.action, null);
  assert.equal(nextStepFor({ ...closed, receipts: { parts: 18, current: 829, approved: 0, pendingMine: 0 } }).action, 'Aprobar los recibos');
  assert.equal(nextStepFor({ ...closed, receipts: { parts: 18, current: 829, approved: 18, pendingMine: 0 } }).action, 'Armar los archivos del banco');
});

test('los pasos del mes: hechos, el que toca y los que faltan', async () => {
  const {monthSteps} = await import('../assets/month-next-step.js');
  assert.deepEqual(monthSteps('close').map(s => s.state), ['done', 'done', 'done', 'current', 'todo', 'todo']);
  assert.deepEqual(monthSteps('done').map(s => s.state), ['done', 'done', 'done', 'done', 'done', 'current']);
  assert.deepEqual(monthSteps('calc').map(s => s.task), ['prepare', 'calc', 'confirm', 'close', 'recibos', 'banco']);
});

test('comparación con el mes anterior', async () => {
  const {monthDelta, previousPeriod} = await import('../assets/month-next-step.js');
  assert.equal(previousPeriod('2027-01'), '2026-12'); assert.equal(previousPeriod('2026-12'), '2026-11');
  assert.deepEqual(monthDelta(102, 100), {dir: 'up', text: '▲ 2,0 %'});
  assert.deepEqual(monthDelta(829, 836, {percent: false}), {dir: 'down', text: '▼ 7'});
  assert.equal(monthDelta(100, 100).dir, 'same'); assert.equal(monthDelta(5, 0), null);
});

test('mes siguiente', async () => {
  const {nextPeriod} = await import('../assets/month-next-step.js');
  assert.equal(nextPeriod('2026-12'), '2027-01'); assert.equal(nextPeriod('2027-01'), '2027-02');
});

test('mes sin calcular: avisa si falta preparar o aprobar', async () => {
  const {prepareStepFor, shouldAdvance} = await import('../assets/month-next-step.js');
  const base = {period: '2027-01', runs: 0, people: 0};
  assert.equal(prepareStepFor(base), null);
  assert.equal(prepareStepFor({...base, readiness: [{label: 'A', state: 'ok'}]}), null);
  const wait = prepareStepFor({...base, readiness: [{label: 'A', state: 'ok'}, {label: 'B', state: 'toApprove'}]});
  assert.equal(wait.tone, 'wait'); assert.equal(wait.action, null); assert.deepEqual(wait.list, [['B', 'falta aprobar']]);
  const todo = prepareStepFor({...base, readiness: [{label: 'A', state: 'prepare'}, {label: 'B', state: 'toApprove'}]});
  assert.equal(todo.tone, 'todo'); assert.equal(todo.task, 'prepare'); assert.match(todo.action, /^Preparar enero/);
  assert.equal(prepareStepFor({period: '2026-12', runs: 3, people: 829, readiness: [{label: 'A', state: 'prepare'}]}), null);
  const closed = {period: '2026-12', runs: 3, people: 829, closed: 829, receipts: {parts: 18, current: 829, approved: 18, pendingMine: 0}};
  assert.equal(shouldAdvance(closed, new Date(2027, 0, 5)), '2027-01');
  assert.equal(shouldAdvance(closed, new Date(2026, 11, 28)), null);
  assert.equal(shouldAdvance({...closed, closed: 800}, new Date(2027, 0, 5)), null);
});

test('los convenios del mes, en orden de trabajo: por confirmar, por cerrar, cerrados', async () => {
  const {agreementRows, rowAction} = await import('../assets/month-next-step.js');
  const status = { ...base, previous: { agreements: [{ agreement: 'OBRAS', net: '90', people: 9 }] }, agreements: [
    { agreement: 'PLANTA PERMANENTE', people: 300, closed: 300, net: '400' }, { agreement: 'OBRAS', people: 10, confirmedOpen: 10, net: '100' },
    { agreement: 'PERSONAL DE SALUD', people: 158, confirmedOpen: 118, calculatedPending: 40, net: '200' }, { agreement: null, people: 1, calculatedPending: 1 }] };
  const rows = agreementRows(status);
  assert.deepEqual(rows.map(r => [r.name, r.state, r.left]), [['Personal de Salud', 'calc', 40], ['Sin Convenio del Mes', 'calc', 1], ['Obras', 'open', 10], ['Planta Permanente', 'closed', 0]]);
  assert.equal(rows[2].before.net, '90'); assert.equal(rows[0].before, null); assert.equal(rows[1].agreement, null);
  const todo = { step: 'confirm', tone: 'todo' }, wait = { step: 'confirm', tone: 'wait' };
  assert.deepEqual(rowAction(rows[0], todo), { task: 'confirm', label: 'Confirmar 40' });
  assert.deepEqual(rowAction(rows[2], todo), { task: 'close', label: 'Cerrar 10' });
  assert.equal(rowAction(rows[3], todo), null);
  // Lo que calculó quien mira lo confirma otra persona: ese renglón va sin botón, pero lo que falta cerrar sí lo tiene.
  assert.equal(rowAction(rows[0], wait), null); assert.equal(rowAction(rows[2], wait).task, 'close');
  assert.equal(rowAction(rows[2], { step: 'close', tone: 'wait' }), null);
  assert.deepEqual(agreementRows({}), []);
});

test('un enlace o un botón con tarea manda sobre lo guardado, y no se pierde si el padrón se está trayendo', async () => {
  const {readFileSync} = await import('node:fs'); const src = readFileSync(new URL('../assets/payroll-batch-calc.js', import.meta.url), 'utf8');
  assert.match(src, /if \(saved && typeof saved === 'object' && !\(linkTask && validPeriod\(link\.get\('periodo'\)\)\)\)/);
  assert.match(src, /if \(busy\) \{ if \(!fetching\) return false; waiting = \[task, period, type, agreement\]; return true; \}/);
  assert.match(src, /if \(waiting\) \{ const asked = waiting; waiting = null; openTask\(\.\.\.asked\); \}/);
});

test('todas las hojas de estilo cierran sus llaves (una sin cerrar deja sin diseño a todo lo que sigue)', async () => {
  const {readdirSync, readFileSync} = await import('node:fs'); const dir = new URL('../assets/', import.meta.url), bad = [];
  for (const f of readdirSync(dir).filter(f => f.endsWith('.css'))) {
    const s = readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"\n]*"|'[^'\n]*'/g, ''); let depth = 0, extra = false;
    for (const c of s) { if (c === '{') depth++; else if (c === '}' && --depth < 0) { extra = true; break; } }
    if (depth || extra) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

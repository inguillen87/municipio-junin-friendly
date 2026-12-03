// Alertas calculadas: cuentas con lecturas inventadas (ninguna persona ni reloj real).
import test from 'node:test';
import assert from 'node:assert/strict';
import {alertThresholds, loadThresholds, saveThresholds, circuitFacts, pendingAgeAlerts, clockAlerts, expiryAlerts, rosterAlerts, monthStatusAlerts,
  overtimeAlerts, bellAlerts, ALERT_DEFAULTS, ALERT_STORE} from '../assets/smart-alerts-model.js';
import {APPROVAL_SOURCES} from '../assets/approvals-inbox-model.js';

const NOW = Date.parse('2026-12-03T12:00:00Z'), ago = days => new Date(NOW - days * 86400000).toISOString();

test('umbrales: valores fuera de rango vuelven a los de fábrica y se guardan sólo números', () => {
  assert.deepEqual(alertThresholds({pendingDays: 7, clockHours: '0', expiryDays: 'x', overtimeHours: 30.5}), {...ALERT_DEFAULTS, pendingDays: 7});
  const store = new Map(), storage = {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v)};
  assert.deepEqual(loadThresholds(storage), ALERT_DEFAULTS);
  saveThresholds({pendingDays: 10, clockHours: 48, expiryDays: 15, overtimeHours: 20, extra: 'no'}, storage);
  assert.deepEqual(JSON.parse(store.get(ALERT_STORE)), {pendingDays: 10, clockHours: 48, expiryDays: 15, overtimeHours: 20});
  assert.deepEqual(loadThresholds({getItem: () => '{roto'}), ALERT_DEFAULTS);
});

test('hechos de cada circuito: fechas de lo pendiente, relojes y vencimientos, sin nombres', () => {
  const salary = circuitFacts('salary-master', {ok: true, data: {proposals: [{status: 'pending', createdAt: ago(5), authorLabel: 'Alguien'}, {status: 'approved', createdAt: ago(9)}]}});
  assert.deepEqual(salary, {waiting: [ago(5)]});
  const batches = circuitFacts('monthly-batches', {batches: [{status: 'submitted', submittedAt: ago(2)}, {status: 'approved', submittedAt: ago(30)}]});
  assert.deepEqual(batches.waiting, [ago(2)]);
  const fixed = circuitFacts('fixed-novelties', {ok: true, data: {rows: [
    {pending: {proposedAt: ago(4)}, approved: null, subject: {legajo: '1', employeeName: 'NO DEBE SALIR'}},
    {pending: null, approved: {operation: 'set', values: {validTo: '2026-12-20'}}},
    {pending: null, approved: {operation: 'annul', values: null}}]}});
  assert.deepEqual(fixed, {waiting: [ago(4)], expiries: ['2026-12-20']});
  assert.ok(!JSON.stringify(fixed).includes('NO DEBE SALIR'));
  const fleet = circuitFacts('clock-silence', {ok: true, checkedAt: ago(0), devices: [
    {enrolled: true, connectorState: 'active', deviceState: 'active', receipts: 9, lastReceivedAt: ago(0.5), label: 'Reloj A'},
    {enrolled: true, connectorState: 'active', deviceState: 'active', receipts: 9, lastReceivedAt: ago(3), label: 'Reloj B'},
    {enrolled: true, connectorState: 'active', deviceState: 'retired', receipts: 9, lastReceivedAt: ago(90)}]});
  assert.equal(fleet.devices.length, 2); assert.ok(!JSON.stringify(fleet).includes('Reloj'));
  // Cada circuito de la bandeja tiene una clave que estas alertas conocen.
  for (const s of APPROVAL_SOURCES) assert.doesNotThrow(() => circuitFacts(s.key, {}), s.key);
});

test('antigüedad de pendientes, relojes, vencimientos y padrón', () => {
  const circuits = [
    {key: 'salary-master', title: 'Maestro salarial', href: '/nomina#parametros', count: 2, facts: {waiting: [ago(1), ago(10)]}},
    {key: 'program', title: 'Programa de cálculo', href: '/nomina#reglas', count: 1, facts: {waiting: [ago(2)]}},
    {key: 'leave', title: 'Licencias', href: '/acciones', error: true},
  ];
  const pending = pendingAgeAlerts(circuits, {pendingDays: 3}, NOW);
  assert.equal(pending.length, 1); assert.equal(pending[0].count, 1); assert.equal(pending[0].severity, 'alta');
  assert.match(pending[0].title, /Maestro salarial: 1 pendiente espera hace más de 3 días/); assert.match(pending[0].detail, /hace 10 días/);
  const facts = {checkedAt: ago(0), devices: [{lastReceivedAt: ago(0.5)}, {lastReceivedAt: ago(3)}, {lastReceivedAt: null}]};
  const clocks = clockAlerts(facts, {clockHours: 24}, NOW);
  assert.equal(clocks[0].count, 2); assert.equal(clocks[0].severity, 'alta'); assert.match(clocks[0].title, /2 relojes sin marcas en las últimas 24 horas/);
  assert.equal(clockAlerts(facts, {clockHours: 24 * 10}, NOW)[0].count, 1);
  const exp = expiryAlerts({expiries: ['2026-12-01', '2026-12-05', '2026-12-30', '2027-03-01']}, {expiryDays: 30}, '2026-12-03');
  assert.equal(exp[0].count, 2); assert.equal(exp[0].severity, 'alta'); assert.match(exp[0].detail, /05\/12\/2026/);
  assert.deepEqual(expiryAlerts({expiries: []}, {expiryDays: 30}, '2026-12-03'), []);
  const rows = [
    {status: 'active', agreement: '1', category: '10', sector: 'A', jurisdictionCode: '42', startDate: '2020-01-01'},
    {status: 'active', agreement: '', category: '10', sector: null, jurisdictionCode: '42', startDate: '2020-01-01'},
    {status: 'active', agreement: '1', category: null, sector: 'A', jurisdictionCode: null, startDate: null},
    {status: 'inactive', agreement: null}, {status: 'state_error'}];
  const r = rosterAlerts(rows);
  assert.equal(r[0].count, 2); assert.equal(r[0].severity, 'alta');
  assert.equal(r[0].detail.startsWith('Falta convenio (1), clase (1), repartición (1), jurisdicción (1), fecha de ingreso (1).'), true);
  assert.equal(r[1].key, 'roster-state'); assert.equal(r[1].count, 1);
});

test('mes listo para calcular y horas extra por encima del umbral', () => {
  assert.deepEqual(monthStatusAlerts([{label: 'Jornada', state: 'ok'}], '2026-12'), []);
  const m = monthStatusAlerts([{label: 'Datos familiares', state: 'prepare'}, {label: 'Jornada contractual', state: 'toApprove'}, {label: 'Horas por convenio', state: 'ok'}], '2026-12');
  assert.equal(m[0].severity, 'alta'); assert.match(m[0].title, /2 datos para calcular diciembre de 2026/);
  assert.equal(m[0].detail, 'Falta preparar: Datos familiares. Falta aprobar: Jornada contractual.');
  const calc = {period: '2026-11', rows: [{projectedExcessHours: 55.2}, {projectedExcessHours: 40}, {projectedExcessHours: null}, {projectedExcessHours: 41}]};
  const o = overtimeAlerts(calc, {overtimeHours: 40});
  assert.equal(o[0].count, 2); assert.match(o[0].title, /2 personas superan las 40 horas extra en noviembre de 2026/); assert.match(o[0].detail, /55 h/);
  assert.deepEqual(overtimeAlerts(calc, {overtimeHours: 60}), []);
});

test('campanita: junta las alertas livianas, las graves primero', () => {
  const circuits = [
    {key: 'clock-silence', title: 'Relojes sin datos', href: '/relojes', count: 1, facts: circuitFacts('clock-silence', {checkedAt: ago(0), devices: [{enrolled: true, connectorState: 'active', deviceState: 'active', receipts: 1, lastReceivedAt: ago(2)}]})},
    {key: 'fixed-novelties', title: 'Novedades fijas', href: '/novedades#fixedNovelties', count: 0, facts: {waiting: [], expiries: ['2026-12-25']}},
    {key: 'program', title: 'Programa de cálculo', href: '/nomina#reglas', count: 1, facts: {waiting: [ago(4)]}},
  ];
  const all = bellAlerts(circuits, {thresholds: {pendingDays: 3}, rosterRows: [{status: 'active', agreement: '1'}], now: NOW, today: '2026-12-03'});
  assert.equal(all[0].severity, 'alta'); assert.ok(all.every(a => /^\/[a-z0-9-]+/.test(a.href)));
  assert.deepEqual(new Set(all.map(a => a.key)), new Set(['roster-missing', 'clocks', 'fixed-expiry', 'pending-age:program']));
  assert.ok(all.findIndex(a => a.severity === 'media') > all.findLastIndex(a => a.severity === 'alta'));
});

test('la campanita cuenta cada alerta como un aviso, la valida y la nombra en el texto del botón', async () => {
  const {bellState, bellSeen} = await import('../assets/pending-bell-model.js');
  const a = {key: 'clocks', severity: 'alta', title: '2 relojes sin marcas en las últimas 24 horas', detail: 'De 5 relojes en servicio.', href: '/relojes', count: 2, area: 'Asistencia'};
  const state = bellState([], [], [], [], [a, {...a}, {...a, key: 'roto', href: 'javascript:alert(1)'}]);
  assert.equal(state.alerts.length, 1); assert.equal(state.notices, 1); assert.equal(state.badge, '1'); assert.equal(state.label, '1 alerta');
  assert.deepEqual(state.failed, ['Alertas']);
  assert.equal(bellSeen(state).label, '1 alerta'); assert.equal(bellState([], [], []).alerts.length, 0);
});

test('lectura de la campanita: hechos de la misma respuesta y padrón como mucho cada 15 minutos', async () => {
  const {pendingBellReading} = await import('../assets/pending-bell-mount.js');
  const {visibleApprovalSources} = await import('../assets/approvals-inbox-model.js');
  const sources = visibleApprovalSources(new Set(['workforce.employee.read', 'payroll.parameter.read'])).filter(s => s.key === 'program');
  let clock = NOW, roster = 0; const asked = [];
  const getJson = async url => { asked.push(url);
    if (url.includes('nativeroster')) { roster++; return {ok: true, data: {rows: [{status: 'active', agreement: '1', category: null, sector: 'A', jurisdictionCode: '42', startDate: '2020-01-01'}]}}; }
    return {ok: true, data: {proposals: [{status: 'pending', createdAt: ago(8), canReview: true}]}}; };
  const reading = pendingBellReading(getJson, [], sources, {roster: true, now: () => clock, thresholds: () => ({pendingDays: 3})});
  let r = await reading.read();
  assert.deepEqual(r.alerts.map(a => a.key).sort(), ['pending-age:program', 'roster-missing']); assert.equal(roster, 1);
  assert.equal(asked.filter(u => u.includes('program')).length, 1, 'los hechos salen de la misma lectura del circuito');
  clock += 300000; r = await reading.read(); assert.equal(roster, 1); assert.equal(r.alerts.length, 2);
  clock += 900000; await reading.read(); assert.equal(roster, 2);
});

test('la campanita no lee el padrón completo al cargar la pantalla: recién cuando la persona la usa', async () => {
  const {pendingBellReading} = await import('../assets/pending-bell-mount.js');
  let roster = 0, wanted = false;
  const getJson = async url => { if (url.includes('nativeroster')) { roster++; return {ok: true, data: {rows: [{status: 'active', agreement: '1', category: null, sector: 'A', jurisdictionCode: '42', startDate: '2020-01-01'}]}}; } return {ok: true, data: {}}; };
  const reading = pendingBellReading(getJson, [], [], {roster: () => wanted, now: () => NOW, thresholds: () => ({pendingDays: 3})});
  let r = await reading.read(); assert.equal(roster, 0); assert.deepEqual(r.alerts, []);
  r = await reading.read(); assert.equal(roster, 0);
  wanted = true; r = await reading.read(); assert.equal(roster, 1); assert.deepEqual(r.alerts.map(a => a.key), ['roster-missing']);
});

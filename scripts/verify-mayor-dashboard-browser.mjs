// Verificación en navegador del «Tablero del Intendente», de la pantalla de «Alertas» y de las alertas en la campanita,
// con respuestas enteramente inventadas. Sirve la compilación (public/) y contesta las MISMAS lecturas agregadas que
// usa la página. No toca ninguna API municipal ni base de datos; cualquier escritura hace fallar la verificación.
// Uso: node scripts/build-friendly.mjs && PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node scripts/verify-mayor-dashboard-browser.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {payrollFixture} from '../tests/fixtures/mayor-dashboard-synthetic.js';

const root = path.resolve(import.meta.dirname, '..'), pub = path.join(root, 'public'), shots = path.join(root, 'verification', 'mayor-dashboard');
fs.mkdirSync(shots, {recursive: true});
const origin = 'https://tablero.invalid', requests = [], errors = [];
const day = 86400000, ago = d => new Date(Date.now() - d * day).toISOString();
const AGGREGATE = ['payroll.calculation.read', 'management.analytics.read', 'workforce.summary.read', 'absence.analytics.read', 'budget.approved.read'];
const OPERATIONS = ['workforce.employee.read', 'payroll.parameter.read', 'attendance.read', 'attendance.review', 'payroll.novelty.read', 'payroll.novelty.nominal.read', 'payroll.novelty.prepare'];
let caps = [...AGGREGATE];
const auth = () => ({ok: true, authenticated: true, sessionVersion: 2, expiresAt: new Date(Date.now() + 3600000).toISOString(), user: {id: 'qa', email: 'tablero-qa@example.invalid', name: 'Conducción sintética'},
  access: {context: 'tenant', tenant: {id: '10000000-0000-4000-8000-000000000077', roleKey: 'qa'}, tenantCapabilities: caps}});
const workforce = {version: 'workforce-analytics.v1', generatedAt: new Date().toISOString(), today: '2026-12-03', active: 1100, byAgreement: [], bySector: [], byOrganization: [], bySex: [], byAge: [], bySeniority: [],
  movements: Array.from({length: 12}, (_, i) => ({period: (i < 1 ? '2025-12' : '2026-' + String(i).padStart(2, '0')), hires: 3 + (i % 4), exits: 2})), daily: [], entryHours: [], weekHour: [], clockCoverage: []};
const absence = {ok: true, data: {series: [{period: '2026-08-01', events: 120, affectedPeople: 90, sourceDeclaredDays: 300}, {period: '2026-09-01', events: 132, affectedPeople: 99, sourceDeclaredDays: 310}, {period: '2026-10-01', events: 9, affectedPeople: 8, sourceDeclaredDays: 9, partial: true}]}, facets: {maxDate: '2026-10-04'}};
const budget = {ok: true, data: {fiscalYear: 2026, source: {legalInstrument: {number: '1021/2025'}}, approved: {expenditures: '31854092000.00', staffingEstablishment: {departmentExecutive: [{unit: 'position', quantity: 385}, {unit: 'position', quantity: 169}], deliberativeCouncil: [{unit: 'position', quantity: 12}]}}, execution: {available: false}}};
// Circuitos: un maestro salarial con una propuesta de hace 10 días, la flota con un reloj callado hace 3 días y novedades fijas que vencen.
const soon = new Date(Date.now() + 10 * day).toISOString().slice(0, 10);
const answers = {
  '/api/internal-native-salary?resource=pending': {ok: true, data: {proposals: [{status: 'pending', baseVersion: 'v', canReview: true, authorLabel: 'Autor sintético', createdAt: ago(10), reason: 'Motivo que no debe salir', items: []}]}},
  '/api/internal-clock-fleet': {ok: true, checkedAt: new Date().toISOString(), devices: [
    {label: 'Reloj sintético A', enrolled: true, connectorState: 'active', deviceState: 'active', receipts: 50, lastReceivedAt: ago(0.1)},
    {label: 'Reloj sintético B', enrolled: true, connectorState: 'active', deviceState: 'active', receipts: 50, lastReceivedAt: ago(3)}]},
  '/api/internal-payroll-fixed-novelties?resource=list': {ok: true, data: {rows: [{pending: null, approved: {operation: 'set', values: {validTo: soon}}, subject: {legajo: '7', employeeName: 'NOMBRE QUE NO DEBE SALIR'}}]}},
};
const rosterRows = [{status: 'active', legajo: '901', name: 'NOMBRE QUE NO DEBE SALIR', agreement: '1', category: '10', sector: 'A', jurisdictionCode: '42', startDate: '2020-01-01'},
  {status: 'active', legajo: '902', name: 'OTRO NOMBRE OCULTO', agreement: null, category: '10', sector: null, jurisdictionCode: '42', startDate: '2020-01-01'}];
// Un preparte válido por punto de marcación: una persona con 9 h diarias en 20 días (3 h de más por día hábil).
const preparte = (site, period) => ({ok: true, version: 'attendance-preparte.v1', period, site: {key: site, label: 'Punto ' + site}, nominalReadAllowed: true, sourceComplete: true, coverageCertified: false, payrollCalculated: false, payrollPosted: false,
  snapshotId: '12345678-1234-1234-1234-123456789012', evidenceHash: 'a'.repeat(64), generatedAt: new Date().toISOString(), timezone: 'America/Argentina/Mendoza', rulesVersion: 'qa', lastReceiptAt: null, entryProfile: 'codes', observations: 0,
  rows: site === 'pm-14' ? [{evidenceHash: 'b'.repeat(64), key: 'c'.repeat(64), name: 'PERSONA OCULTA', legajo: '555', daysObserved: 20, daysToReview: 0, extraIntervals: 0, ordinarySeconds: 20 * 9 * 3600, extraSeconds: null, issues: [], canPropose: false, entryReady: false, entries: []}] : [],
  summary: {people: site === 'pm-14' ? 1 : 0, readyForReview: 0, withIncidents: site === 'pm-14' ? 1 : 0}});
const TYPES = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png', '.json': 'application/json'};

const browser = await chromium.launch({headless: true}); let checks = 0;
try {
  const context = await browser.newContext({viewport: {width: 1366, height: 1000}, locale: 'es-AR', reducedMotion: 'reduce', serviceWorkers: 'block'});
  await context.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.origin !== origin) return route.abort();
    if (u.pathname.startsWith('/api/')) {
      requests.push({method: route.request().method(), path: u.pathname + u.search});
      if (route.request().method() !== 'GET') return route.fulfill({status: 405, json: {ok: false}});
      const has = list => list.some(c => caps.includes(c));
      if (u.pathname === '/api/internal-auth') return route.fulfill({json: auth()});
      if (u.pathname === '/api/internal-payroll-analytics') return has(['payroll.calculation.read', 'payroll.novelty.read']) ? route.fulfill({json: {ok: true, data: payrollFixture()}}) : route.fulfill({status: 403, json: {ok: false}});
      if (u.pathname === '/api/internal-workforce-analytics') return has(['management.analytics.read', 'workforce.summary.read']) ? route.fulfill({json: {ok: true, data: workforce}}) : route.fulfill({status: 403, json: {ok: false}});
      const resource = u.searchParams.get('resource');
      if (u.pathname === '/api/internal-data' && resource === 'absenceanalytics') return has(['absence.analytics.read']) ? route.fulfill({json: absence}) : route.fulfill({status: 403, json: {ok: false}});
      if (u.pathname === '/api/internal-data' && resource === 'budgetapproved') return has(['budget.approved.read']) ? route.fulfill({json: budget}) : route.fulfill({status: 403, json: {ok: false}});
      if (u.pathname === '/api/internal-data' && resource === 'nativeroster') return route.fulfill({json: {ok: true, data: {rows: rosterRows}}});
      if (u.pathname === '/api/internal-attendance' && resource === 'clock-preparte') return route.fulfill({json: preparte(u.searchParams.get('site'), u.searchParams.get('period'))});
      const key = u.pathname + u.search; if (answers[key]) return route.fulfill({json: answers[key]});
      return route.fulfill({status: 404, json: {ok: false, code: 'QA_NOT_FOUND'}});
    }
    const rel = u.pathname === '/tablero' ? 'tablero-intendente.html' : u.pathname.slice(1);
    const file = path.resolve(pub, rel);
    if (!file.startsWith(pub + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({status: 404, body: ''});
    return route.fulfill({status: 200, contentType: TYPES[path.extname(file)] ?? 'application/octet-stream', body: fs.readFileSync(file)});
  });
  const page = await context.newPage(); page.setDefaultTimeout(30000);
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/status of 40[34]|favicon/.test(m.text())) errors.push(m.text()); });

  // 1. Perfil de conducción: sólo lecturas agregadas.
  await page.goto(origin + '/tablero'); await page.waitForFunction(() => /Datos al/.test(document.getElementById('mtStatus').textContent));
  const lead = await page.locator('.mt-lead-value').textContent();
  assert.equal(lead, '$ ' + (165000000).toLocaleString('es-AR')); checks++;
  assert.match(await page.locator('.mt-lead-label').textContent(), /octubre de 2026/);
  assert.match(await page.locator('#mtSpend').textContent(), /Noviembre de 2026 todavía se está cerrando/); checks++;
  const figures = await page.locator('#mtFigures').textContent();
  assert.match(figures, /Personal activo1\.100/); assert.match(figures, /Ausentismo de septiembre de 202699 personas/); assert.match(figures, /9 % del personal/); assert.match(figures, /1 de 3 al día/); checks++;
  assert.match(await page.locator('#mtBudget').textContent(), /Ordenanza 1021\/2025/); assert.match(await page.locator('#mtBudget').textContent(), /Planta presupuestada: 566 cargos/); checks++;
  await page.waitForFunction(() => document.querySelectorAll('.mc-chart[data-loading=false] canvas').length >= 3, null, {timeout: 20000}); checks++;
  assert.ok(requests.every(r => !/own-payroll-close|nativeroster|clock-preparte/.test(r.path)), 'conducción no lee nada nominal'); checks++;
  assert.match(await page.locator('#mtAlertsStatus').textContent(), /no ve circuitos de aprobación\. Sin acceso: Padrón propio/); checks++;
  await page.screenshot({path: path.join(shots, 'tablero-escritorio-sintetico.png'), fullPage: true});
  for (const width of [390, 320]) {
    await page.setViewportSize({width, height: 900}); await page.waitForTimeout(400);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 ? null : [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 8).map(e => e.tagName + '.' + e.className + '#' + e.id + ':' + Math.round(e.getBoundingClientRect().right)));
    assert.equal(wide, null, 'sin desborde a ' + width); checks++;
    await page.screenshot({path: path.join(shots, 'tablero-' + width + '-sintetico.png'), fullPage: true});
  }
  await page.setViewportSize({width: 1366, height: 1000});

  // 2. Sin ningún permiso agregado: cada bloque dice qué falta; nada se muestra como cero.
  caps = ['workforce.employee.read'];
  await page.goto(origin + '/tablero'); await page.waitForFunction(() => /no tiene acceso a ningún total/.test(document.getElementById('mtStatus').textContent));
  assert.match(await page.locator('#mtSpend').textContent(), /permiso de lectura de liquidaciones/); assert.equal(await page.locator('.mt-figure.is-missing').count(), 4); checks++;

  // 3. Perfil operativo en #alertas: circuitos, relojes, vencimientos, padrón y horas extra, con enlace para resolver.
  caps = [...AGGREGATE, ...OPERATIONS]; requests.length = 0;
  await page.goto(origin + '/tablero#alertas'); await page.reload(); await page.waitForFunction(() => /Revisados \d+ circuitos/.test(document.getElementById('mtAlertsStatus').textContent)).catch(async e => { console.error('ESTADO', await page.locator('#mtAlertsStatus').textContent(), await page.locator('#mtStatus').textContent(), errors, requests.slice(-12)); throw e; });
  const list = page.locator('#mtAlertsAll');
  const text = await list.textContent();
  assert.match(text, /Maestro salarial: 1 pendiente espera hace más de 3 días/); assert.match(text, /1 reloj sin marcas en las últimas 24 horas/);
  assert.match(text, /1 novedad fija vence en los próximos 30 días/); assert.match(text, /1 legajo activo tiene datos obligatorios faltantes/); checks++;
  assert.deepEqual(await list.locator('a.mt-alert-go').evaluateAll(a => a.map(x => x.getAttribute('href')).sort()), ['/nomina#parametros', '/novedades#fixedNovelties', '/personal#legajos', '/relojes'].sort()); checks++;
  assert.doesNotMatch(await page.locator('body').textContent(), /NOMBRE QUE NO DEBE SALIR|OTRO NOMBRE OCULTO|PERSONA OCULTA|Motivo que no debe salir|Reloj sintético/); checks++;
  // Umbral de pendientes en 15 días: el maestro (10 días) deja de avisar. Se guarda en el navegador.
  await page.locator('input[name=pendingDays]').fill('15'); await page.locator('#mtThresholds button[type=submit]').click();
  await page.waitForFunction(() => /guardados/.test(document.getElementById('mtThresholdsSaved').textContent) && !/Maestro salarial/.test(document.getElementById('mtAlertsAll').textContent));
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('mc.alertas.umbrales.v1')).pendingDays), 15); checks++;
  // Horas extra: 9 h diarias contra 6 h de base → supera las 40 h del umbral.
  await page.locator('#mtOvertimeRun').click(); await page.waitForFunction(() => /Revisión hecha: 1 persona con marcas/.test(document.getElementById('mtOvertimeNote').textContent));
  assert.match(await list.textContent(), /1 persona supera las 40 horas extra/); assert.equal(requests.filter(r => r.path.includes('clock-preparte')).length, 6); checks++;
  // ¿Falta algo para calcular el mes? Las seis lecturas sin respuesta se informan como tales, nunca como «listo».
  await page.locator('#mtMonthRun').click(); await page.waitForFunction(() => /Falta completar 6 datos para calcular/.test(document.getElementById('mtAlertsAll').textContent));
  assert.match(await list.textContent(), /Sin respuesta: Antigüedad, título e insalubridad/); assert.equal(await list.locator('a[href="/nomina#resumen"]').count(), 1); checks++;
  await page.locator('#alertas').screenshot({path: path.join(shots, 'alertas-sintetico.png')});

  // 4. La campanita de la barra superior muestra las mismas alertas, con su enlace.
  await page.waitForSelector('[data-pending-bell-host] .mc-bell-button', {timeout: 30000});
  await page.waitForFunction(() => /alerta/.test(document.querySelector('.mc-bell-button').getAttribute('aria-label')), null, {timeout: 40000});
  await page.locator('.mc-bell-button').click();
  const bell = await page.locator('.mc-bell-panel').textContent();
  assert.match(bell, /Alertas/); assert.match(bell, /1 reloj sin marcas/); assert.match(bell, /Ver todas las alertas y sus umbrales/); checks++;
  await page.locator('.mc-bell-panel').screenshot({path: path.join(shots, 'campanita-alertas-sintetico.png')});
  await page.setViewportSize({width: 390, height: 900}); await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'alertas sin desborde a 390'); checks++;

  assert.deepEqual(errors, []); assert.ok(requests.every(r => r.method === 'GET'), 'sólo lecturas'); checks++;
  console.log(JSON.stringify({passed: true, checks, synthetic: true, writeRequests: 0}));
} finally { await browser.close(); }

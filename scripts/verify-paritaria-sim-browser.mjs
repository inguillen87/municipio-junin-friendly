// Verificación en navegador del «Simulador de paritaria» con datos enteramente inventados.
// Un servidor local sirve los módulos y responde las MISMAS lecturas que usa la pantalla (sesión, revisión de cierres,
// cada cierre de a uno, padrón y maestro salarial por páginas). No toca ninguna API municipal ni base de datos.
// Uso: node scripts/build-friendly.mjs && PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node scripts/verify-paritaria-sim-browser.mjs
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {manualInput, manualRoster} from '../tests/fixtures/own-manual-synthetic.js';
import {bootstrap, row} from '../tests/fixtures/native-salary-synthetic.js';
import {salaryStreamFixture} from '../tests/fixtures/native-salary-stream-synthetic.js';
import {salaryItems} from '../assets/native-salary-catalog-model.js';
import {OWN_MANUAL_READ} from '../assets/own-manual-source-model.js';

const root = path.resolve(import.meta.dirname, '..'), shots = path.join(root, 'verification', 'paritaria-sim');
fs.mkdirSync(shots, {recursive: true});
// Seis personas inventadas: cuatro de convenio 1 (clases 10 y 12) y dos de convenio 4.
const PEOPLE = [
  {legajo: '801', agreement: '1', roster: {category: 'Clase 10'}, monthly: [[1, 'remuneration', '1000000.00'], [703, 'employer_contribution', '107530.00'], [701, 'employer_contribution', '70000.00']]},
  {legajo: '802', agreement: '1', roster: {category: 'Clase 10'}, monthly: [[1, 'remuneration', '1000000.00'], [703, 'employer_contribution', '107530.00'], [701, 'employer_contribution', '70000.00']]},
  {legajo: '803', agreement: '1', roster: {category: 'Clase 12'}, monthly: [[1, 'remuneration', '800000.00'], [703, 'employer_contribution', '86024.00']]},
  {legajo: '804', agreement: '1', roster: {category: 'Clase 12'}, monthly: [[1, 'remuneration', '300000.00']]},
  {legajo: '805', agreement: '4', roster: {category: 'Clase 3'}, monthly: [[1, 'remuneration', '600000.00'], [250, 'non_remuneration', '40000.00'], [703, 'employer_contribution', '64518.00']]},
  {legajo: '806', agreement: '4', roster: {category: 'Clase 3'}, monthly: [[1, 'remuneration', '600000.00'], [703, 'employer_contribution', '64518.00']]},
];
const input = manualInput(PEOPLE), roster = manualRoster(PEOPLE), requests = [];
const salary = bootstrap({catalog: {version: 'b'.repeat(64), revision: 3, items: salaryItems([
  row({kind: 'scale', code: '10', categoryCode: '10', label: 'Escala 10', nature: null, unit: 'money', value: '1000000.00', validFrom: '2026-01'}),
  row({kind: 'scale', code: '12', categoryCode: '12', label: 'Escala 12', nature: null, unit: 'money', value: '800000.00', validFrom: '2026-01'}),
])}});
const stream = salaryStreamFixture(salary);
const session = {ok: true, authenticated: true, sessionVersion: 2, expiresAt: new Date(Date.now() + 3600000).toISOString(), user: {id: 'qa-user', email: 'qa@example.invalid'},
  access: {context: 'tenant', tenant: {id: '10000000-0000-4000-8000-000000000001', roleKey: 'qa'}, tenantCapabilities: []}};
const TYPES = {'.js': 'text/javascript', '.css': 'text/css'};
const json = (res, status, body) => res.writeHead(status, {'Content-Type': 'application/json', 'Cache-Control': 'no-store'}).end(JSON.stringify(body));
const PAGE = '<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA sintético: Simulador de paritaria</title>'
  + '<body style="margin:0;padding:12px;font-family:system-ui;background:#f2f5f3"><p>PRUEBA SINTÉTICA · SIN DATOS MUNICIPALES</p><main id="host"></main>'
  + '<script type="module">import {mountParitariaSimulator} from "/assets/paritaria-sim-panel.js";window.panel=mountParitariaSimulator(document.getElementById("host"));window.mounted=true;</script></body></html>';
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'); requests.push(req.method + ' ' + url.pathname + (url.searchParams.get('resource') ? '?' + url.searchParams.get('resource') : ''));
  if (req.method !== 'GET') { res.writeHead(405).end(); return; }
  if (url.pathname === '/') { res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'}).end(PAGE); return; }
  if (url.pathname === '/api/internal-auth') return json(res, 200, session);
  if (url.pathname === '/api/internal-data' && url.searchParams.get('resource') === 'nativeroster') return json(res, 200, {ok: true, data: roster});
  if (url.pathname === '/api/internal-native-salary' && url.searchParams.get('resource') === 'stream') return json(res, 200, {ok: true, data: stream.frames[Number(url.searchParams.get('page'))]});
  if (url.pathname === '/api/internal-own-payroll-close') {
    const resource = url.searchParams.get('resource');
    if (resource === 'report-census') return json(res, 400, {ok: false, code: 'OWN_CLOSE_INPUT', error: 'Censo no habilitado en la verificación.'});
    if (resource === 'detail') { const detail = input.details.find(d => d.liquidationType === url.searchParams.get('liquidationType')); return detail && url.searchParams.get('period') === '2026-08' ? json(res, 200, {ok: true, data: detail}) : json(res, 404, {ok: false, code: 'NOT_FOUND', error: 'Sin cierres.'}); }
    if (resource === 'group') { const receipt = input.receipts.find(r => r.groupId === url.searchParams.get('id')); return receipt ? json(res, 200, {ok: true, data: receipt}) : json(res, 404, {ok: false, code: 'NOT_FOUND', error: 'Cierre desconocido.'}); }
    return json(res, 400, {ok: false, code: 'OWN_CLOSE_INPUT', error: 'Pedido no previsto.'});
  }
  let file = path.join(root, path.normalize(url.pathname));
  if (!fs.existsSync(file)) file = path.join(root, 'public', path.normalize(url.pathname)); // mc-charts.js sale de la compilación
  if (!url.pathname.startsWith('/assets/') || !TYPES[path.extname(file)] || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, {'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-store'}).end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); let browser, checks = 0; const errors = [];
try {
  browser = await chromium.launch({headless: true});
  const page = await browser.newPage({viewport: {width: 1280, height: 900}, reducedMotion: 'reduce'}); page.setDefaultTimeout(30000);
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/favicon|status of 40[04]/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction(() => window.mounted === true);
  const host = page.locator('#simulador-paritaria'); await host.waitFor(); checks++;
  assert.equal(requests.some(r => r.includes('/api/')), false, 'abrir la pantalla no lee nada'); assert.equal(await host.locator('[data-ps-work]').isHidden(), true); checks++;
  // Sin permiso de lectura nominal de cierres: explica y no lee cierres.
  session.access.tenantCapabilities = OWN_MANUAL_READ.slice(1);
  await host.locator('[data-ps-period]').fill('2026-08'); await host.locator('[data-ps-load]').click();
  await page.waitForFunction(() => /no puede leer los cierres/.test(document.querySelector('[data-ps-status]').textContent));
  assert.equal(requests.some(r => r.includes('/api/internal-own-payroll-close')), false); checks++;
  session.access.tenantCapabilities = [...OWN_MANUAL_READ, 'workforce.employee.read', 'payroll.parameter.read'];
  await host.locator('[data-ps-load]').click();
  await page.waitForFunction(() => !document.querySelector('[data-ps-result]').hidden, null, {timeout: 60000});
  assert.match(await host.locator('[data-ps-summary]').textContent(), /liquidación mensual de agosto de 2026, 6 personas\. Escala del maestro vigente en septiembre de 2026: 2 clases\./); checks++;
  // Alcance: dos convenios, tres clases.
  assert.equal(await host.locator('[data-ps-scope] input[data-ps-class]').count(), 3); checks++;
  // 10 % al básico: 100.000 + 100.000 + 80.000 + 30.000 + 60.000 + 60.000 = 430.000 remunerativos.
  // Contribuciones: 801 y 802 → 10.753 + 7.000 cada uno; 803 → 8.602,40; 805 y 806 → 6.451,80 cada uno; 804 nada.
  const kpis = async () => (await host.locator('[data-ps-kpis] .ps-kpi strong').allTextContents());
  const employer = 2 * (10753 + 7000) + 8602.40 + 2 * 6451.80;
  let k = await kpis();
  const pesos = v => '$ ' + Math.floor(v).toLocaleString('es-AR') + ',' + String(Math.round((v % 1) * 100)).padStart(2, '0');
  assert.equal(k[0], pesos(430000 + employer)); assert.match(await host.locator('[data-ps-kpis]').textContent(), new RegExp('incluye ' + pesos(employer).replace(/[$.]/g, m => '\\' + m) + ' de contribuciones')); assert.equal(k[2], '6 personas');
  assert.equal(k[1], pesos((430000 + employer) * 13)); checks++;
  // La escala del maestro se ve actual → simulada.
  const table = await host.locator('[data-ps-detail]').textContent();
  assert.match(table, /\$ 1\.000\.000,00 → \$ 1\.100\.000,00/); assert.match(table, /\$ 800\.000,00 → \$ 880\.000,00/); assert.match(table, /—/); assert.doesNotMatch(await host.locator('[data-ps-table]').textContent(), /→/, 'la tabla principal es por convenio, sin escala'); checks++;
  // Comparación con el mes cerrado: rem 4.300.000 + no rem 40.000 + contribuciones 570.120.
  assert.match(await host.locator('[data-ps-compare]').textContent(), /costó \$ 4\.910\.120,00/); checks++;
  // Bono 20.000 con OSEP sólo para quienes tenían 701 (2 × 1.400) y garantía 900.000 (803 queda en 880.000 → +20.000; 804 en 330.000 → +570.000; 805 y 806 en 660.000 → +240.000 cada uno).
  await host.locator('details.ps-more summary', {hasText: 'Más opciones'}).click();
  await host.locator('[data-ps-bonus]').fill('20.000'); await host.locator('[data-ps-guarantee]').fill('900.000');
  await page.waitForFunction(() => /llegan a la garantía/.test(document.querySelector('[data-ps-kpis]').textContent));
  k = await kpis();
  const guarantee = 20000 + 570000 + 240000 * 2, employer2 = employer + 20000 * 0.10753 + 240000 * 0.10753 * 2, monthly2 = 430000 + guarantee + employer2 + 6 * 20000 + 2 * 1400;
  assert.equal(k[0], pesos(monthly2)); assert.match(await host.locator('[data-ps-kpis]').textContent(), /4 llegan a la garantía/); checks++;
  // Alcance: sólo convenio 4, monto fijo, 6 meses.
  await host.locator('[data-ps-guarantee]').fill(''); await host.locator('[data-ps-bonus]').fill('');
  await host.locator('input[data-ps-agreement="1"]').uncheck();
  await host.locator('[data-ps-mode][value="amount"]').check(); await host.locator('[data-ps-value]').fill('50.000'); await host.locator('[data-ps-months]').fill('6');
  await page.waitForFunction(() => /Total del alcance\s*2 personas/.test(document.querySelector('[data-ps-table]').textContent));
  k = await kpis(); const m3 = 100000 + 2 * 5376.50; assert.equal(k[0], pesos(m3)); assert.equal(k[1], pesos(m3 * 6 + m3 * 6 / 12)); checks++;
  // Un valor imposible se explica y no deja un resultado viejo a la vista.
  await host.locator('[data-ps-mode][value="percent"]').check(); await host.locator('[data-ps-value]').fill('abc');
  await page.waitForFunction(() => !document.querySelector('[data-ps-error]').hidden && document.querySelector('[data-ps-result]').hidden); checks++;
  await host.locator('[data-ps-value]').fill('7,5'); await page.waitForFunction(() => !document.querySelector('[data-ps-result]').hidden);
  // Gráfico dibujado con la librería de la plataforma.
  await page.waitForFunction(() => document.querySelector('[data-ps-chart] .mc-chart')?.dataset.loading === 'false', null, {timeout: 20000}); checks++;
  // Descargas: Excel (ZIP) y PDF.
  for (const [button, magic] of [['xlsx', 'PK'], ['pdf', '%PDF']]) {
    const [download] = await Promise.all([page.waitForEvent('download'), host.locator('[data-ps-' + button + ']').click()]);
    const bytes = fs.readFileSync(await download.path()); assert.equal(bytes.subarray(0, magic.length).toString('latin1'), magic, button);
    assert.match(download.suggestedFilename(), /^simulacion-paritaria-2026-08-7-5pct\.(xlsx|pdf)$/); checks++;
  }
  // Privacidad: ni nombres ni legajos en pantalla.
  const text = await host.textContent(); assert.doesNotMatch(text, /PERSONA INVENTADA|\b80[1-6]\b/); checks++;
  await host.screenshot({path: path.join(shots, 'simulador-escritorio-sintetico.png')});
  // 390 px: sin desborde horizontal de la página (la tabla se desplaza dentro de su recuadro).
  await page.setViewportSize({width: 390, height: 900}); await page.waitForTimeout(300);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'sin desborde a 390 px'); checks++;
  await page.screenshot({path: path.join(shots, 'simulador-390-sintetico.png'), fullPage: true});
  assert.deepEqual(errors, []); assert.ok(requests.every(r => r.startsWith('GET ')), 'la pantalla sólo lee'); checks++;
  console.log(JSON.stringify({passed: true, checks, synthetic: true, readRequests: requests.filter(r => r.includes('/api/')).length, writeRequests: 0}));
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }

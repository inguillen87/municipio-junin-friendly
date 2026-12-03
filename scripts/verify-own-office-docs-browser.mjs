// Verificación en navegador de «Documentos del expediente» con datos enteramente inventados.
// Un servidor local sirve los módulos publicados y responde las MISMAS lecturas que usa la pantalla (sesión, emisiones
// de recibos, cada cierre de a uno, catálogo de encuadre). No toca ninguna API municipal ni base de datos.
// Uso: PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node scripts/verify-own-office-docs-browser.mjs [--channel=chrome] [--output=verification/<nombre>.json]
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { officeEmission } from '../tests/fixtures/own-office-docs-emission.js';
import { OWN_RECEIPT_READ } from '../assets/own-payroll-receipt-model.js';
import { unzipStored } from '../tests/fixtures/own-manual-unzip.js';

const root = path.resolve(import.meta.dirname, '..'), args = process.argv.slice(2), channel = args.find(a => a.startsWith('--channel='))?.slice(10), output = args.find(a => a.startsWith('--output='))?.slice(9);
assert.ok(channel === undefined || ['chrome', 'msedge'].includes(channel)); if (output) assert.match(output, /^verification\/[a-z0-9-]+\.json$/);
// 37 personas inventadas en una emisión aprobada (alternan jurisdicción 42 y 55) y una emisión sin aprobar del mismo mes.
const approved = officeEmission({ name: 'full_population37' }), draft = officeEmission(); draft.batch.id = '90000000-0000-4000-8000-000000007777'; draft.batch.state = 'prepared'; draft.batch.review = null;
const period = approved.batch.snapshot.params.period, emissions = [approved, draft], requests = [];
const hash = c => c.repeat(64), item = (kind, code, label, agreementCode = null) => ({ kind, key: kind + '::' + code, code, label, agreementCode });
const departments = [...new Set(approved.batch.snapshot.records.map(r => r.departmentCode))], agreements = [...new Set(approved.batch.snapshot.records.map(r => r.agreementCode))];
const catalog = { version: 'native-employment-catalog.v1', scopeVersion: hash('a'), catalog: { version: hash('b'), origin: 'GRH', revision: 0, publishedAt: null, items: [...agreements.map(c => item('agreements', c, 'CONVENIO INVENTADO ' + c)), item('categories', '1', 'CLASE INVENTADA', agreements[0]), item('organizations', '1', 'AREA INVENTADA'), ...departments.map(c => item('sectors', c, 'REPARTICION INVENTADA ' + c))] }, permissions: { canPropose: false, canReview: false }, proposals: [], historyTruncated: false };
const list = { version: 'own-receipt-list.v1', scopeVersion: hash('c'), period, items: emissions.map(e => ({ id: e.batch.id, preparedAt: e.batch.preparedAt, preparedBy: e.batch.preparedBy, recordCount: e.batch.snapshot.records.length, types: e.batch.snapshot.params.types })) };
const session = { ok: true, authenticated: true, sessionVersion: 2, expiresAt: new Date(Date.now() + 3600000).toISOString(), user: { id: 'qa-user', email: 'qa@example.invalid' },
  access: { context: 'tenant', tenant: { id: '10000000-0000-4000-8000-000000000001', roleKey: 'qa' }, tenantCapabilities: [...OWN_RECEIPT_READ] } };
const TYPES = { '.js': 'text/javascript', '.css': 'text/css' };
const json = (res, status, body) => res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
let closeReadsActive = 0, closeReadsMax = 0;
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'); requests.push(req.method + ' ' + url.pathname + (url.searchParams.get('resource') ? '?' + url.searchParams.get('resource') : ''));
  if (req.method !== 'GET') { res.writeHead(405).end(); return; }
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA sintético: Documentos del expediente</title><body><main id="mainContent"></main><script type="module">import {mountOwnOfficeDocs} from "/assets/own-office-docs-panel.js";mountOwnOfficeDocs(document.getElementById("mainContent"));document.dispatchEvent(new CustomEvent("taskchange",{detail:{id:"reportes"}}));window.mounted=true;</script></body></html>'); return; }
  if (url.pathname === '/api/internal-auth') return json(res, 200, session);
  if (url.pathname === '/api/internal-employment-catalog') return json(res, 200, { ok: true, data: catalog });
  if (url.pathname === '/api/internal-own-payroll-receipts') {
    const resource = url.searchParams.get('resource');
    if (resource === 'list') return json(res, 200, { ok: true, data: { ...list, period: url.searchParams.get('period'), items: url.searchParams.get('period') === period ? list.items : [] } });
    if (resource === 'batch') { const found = emissions.find(e => e.batch.id === url.searchParams.get('id')); return found ? json(res, 200, { ok: true, data: found.batch }) : json(res, 404, { ok: false, error: 'Emisión desconocida.' }); }
  }
  if (url.pathname === '/api/internal-own-payroll-close' && url.searchParams.get('resource') === 'group') {
    const receipt = emissions.flatMap(e => e.closes).find(r => r.groupId === url.searchParams.get('id'));
    closeReadsActive++; closeReadsMax = Math.max(closeReadsMax, closeReadsActive);
    setTimeout(() => { closeReadsActive--; receipt ? json(res, 200, { ok: true, data: receipt }) : json(res, 404, { ok: false, code: 'NOT_FOUND', error: 'Cierre desconocido.' }); }, 30); return;
  }
  const file = path.join(root, path.normalize(url.pathname));
  if (!url.pathname.startsWith('/assets/') || !file.startsWith(path.join(root, 'assets') + path.sep) || !TYPES[path.extname(file)] || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-store' }).end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); let browser, checks = 0; const errors = [], files = {};
try {
  browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}) });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true }); page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/favicon|status of 40[04]/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction(() => window.mounted === true);
  const host = page.locator('#documentos-expediente'); await host.waitFor(); checks++;
  const status = () => host.locator('[data-office-status]').textContent(), idle = () => page.waitForFunction(() => document.querySelector('.own-office').getAttribute('aria-busy') === 'false');
  assert.equal(await host.locator('[data-office-result]').isHidden(), true); assert.equal(await host.locator('[data-office-review]').isDisabled(), true); checks++;
  // Sin permiso no se lee ninguna emisión.
  const granted = session.access.tenantCapabilities; session.access.tenantCapabilities = [];
  await host.locator('[data-office-period]').fill(period); await host.locator('[data-office-list]').click(); await idle();
  assert.match(await status(), /no tiene permiso/); assert.equal(requests.some(r => r.includes('receipts')), false); checks++;
  session.access.tenantCapabilities = granted;
  await host.locator('[data-office-period]').fill(period); await host.locator('[data-office-list]').click(); await idle();
  assert.equal(await host.locator('[data-office-emission] option').count(), 3); assert.match(await host.locator('[data-office-emission] option').first().textContent(), /Todas las emisiones aprobadas del mes \(2\)/); checks++;
  // Una emisión sin aprobar elegida sola: se explica y no hay documentos.
  await host.locator('[data-office-emission]').selectOption(draft.batch.id); await host.locator('[data-office-review]').click(); await idle();
  assert.match(await status(), /no está aprobada o fue retirada/); assert.equal(await host.locator('[data-office-result]').isHidden(), true); checks++;
  // Todas las del mes: la aprobada entra, la otra se cuenta afuera.
  await host.locator('[data-office-list]').click(); await idle();
  await host.locator('[data-office-emission]').selectOption('__todas__'); await host.locator('[data-office-review]').click();
  await page.waitForFunction(() => !document.querySelector('[data-office-result]').hidden, null, { timeout: 60000 }); await idle();
  assert.match(await host.locator('[data-office-summary]').textContent(), /37 liquidaciones revisadas de 1 emisión aprobada: Mensual \(37\)\. 1 emisión quedó afuera/); checks++;
  assert.match(await host.locator('[data-office-coverage]').textContent(), /las 37 liquidaciones de los cierres de origen, completas/); assert.match(await host.locator('[data-office-scope]').textContent(), /37 liquidaciones en 2 planillas/); checks++;
  assert.equal(closeReadsMax, 1, 'los cierres se leen de a uno'); checks++;
  const download = async (button, prepare) => {
    if (prepare) await prepare();
    const [file] = await Promise.all([page.waitForEvent('download'), host.locator(`[data-office-download="${button}"]`).click()]);
    const bytes = fs.readFileSync(await file.path()); await idle(); files[button] = file.suggestedFilename(); checks++;
    return { name: file.suggestedFilename(), bytes };
  };
  await host.locator('[data-office-expediente]').fill('EX-0001'); await host.locator('[data-office-signer]').fill('Persona Firmante Inventada'); await host.locator('[data-office-signer-lines]').fill('Cargo inventado\nMunicipio de ensayo');
  const planillas = await download('planilla-zip'), zip = unzipStored(new Uint8Array(planillas.bytes)), names = Object.keys(zip);
  assert.match(planillas.name, /^PLANILLAS LIQUIDACION GRAL \d\d\.\d{4}- MES\.zip$/);
  assert.deepEqual(names, ['PLANILLAS LIQUIDACION/JURISDICCION 42/REP.01 REPARTICION INVENTADA 1.pdf', 'PLANILLAS LIQUIDACION/JURISDICCION 42/PLANILLA COMPLETA JUR.42.pdf', 'PLANILLAS LIQUIDACION/JURISDICCION 55/REP.01 REPARTICION INVENTADA 1.pdf', 'PLANILLAS LIQUIDACION/JURISDICCION 55/PLANILLA COMPLETA JUR.55.pdf']);
  assert.ok(names.every(n => zip[n].startsWith('%PDF-1.4'))); checks++;
  await host.locator('[data-office-jurisdiction]').selectOption('42'); assert.match(await host.locator('[data-office-scope]').textContent(), /19 liquidaciones en 1 planilla/); checks++;
  const informes = await download('informe-zip', async () => { await host.locator('details[data-office-section="informe"] summary').click(); await host.locator('[data-office-total]').check(); });
  assert.deepEqual(Object.keys(unzipStored(new Uint8Array(informes.bytes))), ['INFORMES LIQUIDACION/JURISDICCION 42/REP.01 REPARTICION INVENTADA 1.pdf']);
  const resumenPdf = await download('resumen-pdf', () => host.locator('details[data-office-section="resumen"] summary').click()); assert.ok(resumenPdf.bytes.subarray(0, 8).toString().startsWith('%PDF-1.4')); assert.match(resumenPdf.name, /^RESUMEN JUR\.42 .*- MES\.pdf$/);
  const resumenXlsx = await download('resumen-xlsx'); assert.equal(resumenXlsx.bytes[0], 0x50); assert.match(resumenXlsx.name, /\.xlsx$/);
  // Listado: sin concepto elegido se pide; con concepto muestra filas y total antes de descargar.
  await host.locator('details[data-office-section="listado"] summary').click(); await host.locator('[data-office-download="listado-pdf"]').click(); await idle();
  assert.match(await status(), /Elegí el concepto del listado/); checks++;
  // Ese aviso no retira el mes ya revisado.
  assert.equal(await host.locator('[data-office-result]').isHidden(), false); checks++;
  const code = await host.locator('[data-office-concept] option').nth(1).getAttribute('value'); await host.locator('[data-office-concept]').selectOption(code);
  assert.match(await host.locator('[data-office-concept-total]').textContent(), /^\d+ filas? · Total \$ /); checks++;
  const listadoPdf = await download('listado-pdf'); assert.match(listadoPdf.name, new RegExp('^LISTADO ' + code + ' ')); const listadoXlsx = await download('listado-xlsx'); assert.equal(listadoXlsx.bytes[0], 0x50);
  if (process.env.OFFICE_SHOT) { await host.locator('details[data-office-section="planilla"] summary').scrollIntoViewIfNeeded(); await page.screenshot({ path: process.env.OFFICE_SHOT, fullPage: true }); }
  // Cambiar el mes retira todo lo revisado.
  await host.locator('[data-office-period]').fill('2020-01'); assert.equal(await host.locator('[data-office-result]').isHidden(), true); checks++;
  // Pantalla angosta: sin desborde horizontal.
  await page.setViewportSize({ width: 360, height: 800 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)); checks++;
  assert.deepEqual(errors, []); assert.ok(requests.every(r => r.startsWith('GET ')), 'la pantalla sólo lee'); checks++;
  const report = { passed: true, checks, runtime: channel ?? 'Chromium', synthetic: true, files, closeReadsAtOnce: closeReadsMax, readRequests: requests.filter(r => r.includes('/api/')).length, writeRequests: 0, municipalApisCalled: 0, productiveInstallation: false };
  if (output) fs.writeFileSync(path.join(root, output), JSON.stringify(report, null, 2), { flag: 'wx' }); console.log(JSON.stringify(report));
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }

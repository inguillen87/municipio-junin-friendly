// Verificación en navegador de «Entregas de la oficina» con datos enteramente inventados.
// Un servidor local sirve los módulos publicados y responde las MISMAS lecturas que usa la pantalla (sesión, censo o
// revisión de cierres, cada cierre de a uno, padrón). No toca ninguna API municipal ni base de datos.
// Uso: PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers node scripts/verify-own-manual-deliveries-browser.mjs [--channel=chrome] [--output=verification/<nombre>.json]
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { manualInput, manualRoster } from '../tests/fixtures/own-manual-synthetic.js';
import { EMBARGO_COLUMNS } from '../assets/own-manual-embargos-model.js';

const root = path.resolve(import.meta.dirname, '..'), args = process.argv.slice(2), channel = args.find(a => a.startsWith('--channel='))?.slice(10), output = args.find(a => a.startsWith('--output='))?.slice(9);
assert.ok(channel === undefined || ['chrome', 'msedge'].includes(channel)); if (output) assert.match(output, /^verification\/[a-z0-9-]+\.json$/);
// Cinco personas inventadas: dos con embargo, una docente de jardín (jurisdicción 55) y una excedida del tope.
const PEOPLE = [
  { legajo: '101', name: 'PRUEBA, UNO', dni: '20000001', sector: '1', monthly: [[1, 'remuneration', '1000000.00'], [301, 'non_remuneration', '70000.00'], [600, 'deduction', '110000.00'], [601, 'deduction', '50000.00'], [606, 'deduction', '3000.00'], [665, 'deduction', '20000.00'], [670, 'deduction', '286100.00'], [701, 'employer_contribution', '70000.00'], [703, 'employer_contribution', '107530.00']] },
  { legajo: '202', name: 'PRUEBA, DOS', dni: '20000002', sector: '4', monthly: [[1, 'remuneration', '800000.00'], [600, 'deduction', '88000.00'], [601, 'deduction', '40000.00'], [650, 'deduction', '400000.00'], [703, 'employer_contribution', '86020.00']] },
  { legajo: '303', name: 'PRUEBA, TRES', dni: '20000003', sector: '17', jurisdiction: '55', agreement: '5', monthly: [[1, 'remuneration', '600000.00'], [19, 'remuneration', '100000.00'], [47, 'remuneration', '350000.00'], [195, 'non_remuneration', '50000.00'], [600, 'deduction', '115500.00'], [601, 'deduction', '30000.00'], [613, 'deduction', '21000.00'], [609, 'deduction', '40000.00'], [701, 'employer_contribution', '73500.00'], [703, 'employer_contribution', '112875.00']] },
  { legajo: '404', name: 'PRUEBA, CUATRO', dni: '20000004', sector: '13', monthly: [[1, 'remuneration', '500000.00'], [600, 'deduction', '55000.00']], supplementary: [[550, 'non_remuneration', '24000.00']] },
  { legajo: '505', name: 'PRUEBA, CINCO', dni: '20000005', sector: '6', monthly: [[1, 'remuneration', '900000.00'], [600, 'deduction', '99000.00']] },
];
const BASE = { retro_mes: '', retro_importe: '', monto_fijo: '', porcentaje: '', asignaciones: '', sucursal: '0006', vencimiento: '10/02', cuota_mes_inicial: '2026-01', cuota_numero_inicial: '1', desde: '2026-01', hasta: '', cargo: 'ana.carga', aprobo: 'beto.aprueba', fecha_aprobacion: '2026-01-20' };
const ORDERS = [
  // 1.000.000 − (469.100 − 286.100 − 20.000 = 163.000) = 837.000 → 30 % = 251.100 + hijos 50 % de 70.000 = 35.000 → 286.100,00
  { ...BASE, id: 'A-1', legajo: '101', tipo: 'alimentario', modalidad: 'porcentaje', porcentaje: '30', asignaciones: 'Hijos=301:50', autos: '1111/2020', demandante: 'DEMANDANTE UNO P/ ALIMENTOS', juzgado: 'JUZGADO INVENTADO 1', beneficiario: 'Beneficiaria Uno', cbu: '0110000600000000000017', cuenta: '0000000001' },
  { ...BASE, id: 'C-1', legajo: '303', tipo: 'comercial', modalidad: 'monto_fijo', monto_fijo: '40000,00', autos: '4444', demandante: 'FINANCIERA INVENTADA S.A.', juzgado: 'JUZGADO DE PAZ INVENTADO', beneficiario: 'Financiera Inventada S.A.', cbu: '0720000700000000000048', cuenta: '0000000004' },
];
const csv = '﻿' + EMBARGO_COLUMNS.join(';') + '\r\n' + ORDERS.map(o => EMBARGO_COLUMNS.map(c => o[c] ?? '').join(';')).join('\r\n') + '\r\n';
const input = manualInput(PEOPLE), roster = manualRoster(PEOPLE), requests = [];
const session = { ok: true, authenticated: true, sessionVersion: 2, expiresAt: new Date(Date.now() + 3600000).toISOString(), user: { id: 'qa-user', email: 'qa@example.invalid' },
  access: { context: 'tenant', tenant: { id: '10000000-0000-4000-8000-000000000001', roleKey: 'qa' }, tenantCapabilities: [] } };
const TYPES = { '.js': 'text/javascript', '.css': 'text/css' };
const json = (res, status, body) => res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'); requests.push(req.method + ' ' + url.pathname + (url.searchParams.get('resource') ? '?' + url.searchParams.get('resource') : ''));
  if (req.method !== 'GET') { res.writeHead(405).end(); return; }
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>QA sintético: Entregas de la oficina</title><body><main id="mainContent"></main><script type="module">import {mountOwnManualDeliveries} from "/assets/own-manual-deliveries-panel.js";window.mounted=mountOwnManualDeliveries(document.getElementById("mainContent"))!==null;</script></body></html>'); return; }
  if (url.pathname === '/api/internal-auth') return json(res, 200, session);
  if (url.pathname === '/api/internal-data' && url.searchParams.get('resource') === 'nativeroster') return json(res, 200, { ok: true, data: roster });
  if (url.pathname === '/api/internal-own-payroll-close') {
    const resource = url.searchParams.get('resource');
    if (resource === 'report-census') return json(res, 400, { ok: false, code: 'OWN_CLOSE_INPUT', error: 'Censo no habilitado en la verificación.' });
    if (resource === 'detail') { const detail = input.details.find(d => d.liquidationType === url.searchParams.get('liquidationType')); return detail && url.searchParams.get('period') === '2026-08' ? json(res, 200, { ok: true, data: detail }) : json(res, 404, { ok: false, code: 'NOT_FOUND', error: 'Sin cierres.' }); }
    if (resource === 'group') { const receipt = input.receipts.find(r => r.groupId === url.searchParams.get('id')); return receipt ? json(res, 200, { ok: true, data: receipt }) : json(res, 404, { ok: false, code: 'NOT_FOUND', error: 'Cierre desconocido.' }); }
    return json(res, 400, { ok: false, code: 'OWN_CLOSE_INPUT', error: 'Pedido no previsto.' });
  }
  const file = path.join(root, path.normalize(url.pathname));
  if (!url.pathname.startsWith('/assets/') || !file.startsWith(path.join(root, 'assets') + path.sep) || !TYPES[path.extname(file)] || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'no-store' }).end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); let browser, checks = 0; const errors = [], files = {};
try {
  // Los permisos exactos que exige la pantalla salen del propio módulo publicado.
  const { OWN_MANUAL_READ } = await import('../assets/own-manual-source-model.js'); session.access.tenantCapabilities = [...OWN_MANUAL_READ];
  browser = await chromium.launch({ headless: true, ...(channel ? { channel } : {}) });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error' && !/favicon|status of 40[04]/.test(m.text())) errors.push(m.text()); }); // el 400 es el censo no habilitado (previsto: se lee por la revisión de cierres)
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction(() => window.mounted === true);
  const host = page.locator('#entregas-oficina'); await host.waitFor(); checks++;
  assert.equal(await host.locator('[data-manual-deliveries]').isHidden(), true); checks++;
  // La agenda del mes y las ayudas de insumos se leen sin buscar cierres y sin pedir nada al servidor.
  const agenda = host.locator('details[data-manual-section="agenda"]'); await agenda.locator('summary').first().click();
  assert.equal(await agenda.locator('[data-manual-agenda-stage]').count(), 13); assert.match(await agenda.locator('[data-manual-agenda-basis]').textContent(), /Agosto de 2026 \(día de pago: 27\)/);
  const agendaText = await agenda.textContent();
  for (const expected of [/Día 27 · Día de pago/, /Contaduría General de la Provincia/, /subirlo a SIPRESS/, /Último día hábil del segundo mes siguiente/, /Dirección de Educación Privada/, /Los archivos de banco se arman dos días hábiles antes del pago\./, /Quién hace qué/]) assert.match(agendaText, expected);
  assert.equal(await agenda.locator('[data-manual-agenda-rules] li').count(), 8); assert.equal(await agenda.locator('[data-manual-agenda-receipts] li').count(), 5); checks++;
  const presentismo = host.locator('details[data-manual-section="presentismo"]'); await presentismo.locator('summary').click();
  assert.deepEqual(await presentismo.locator('tbody tr').evaluateAll(rows => rows.map(r => [...r.children].slice(0, 2).map(c => c.textContent))), [['No figura en la nota', '30'], ['33 %', '29'], ['50 %', '28'], ['100 %', 'no se carga']]); checks++;
  const insumos = host.locator('details[data-manual-section="insumos"]'); await insumos.locator('summary').click();
  assert.match(await insumos.textContent(), /Garantía provincial \(195\)[\s\S]*× 0,81[\s\S]*Dos archivos TXT de 18 posiciones con el mismo nombre[\s\S]*Arraigo municipal \(97\)[\s\S]*repartición 40/); checks++;
  assert.equal(requests.some(r => r.includes('/api/')), false, 'la agenda no lee nada del servidor'); checks++;
  // Sin permiso no se lee nada.
  const granted = session.access.tenantCapabilities; session.access.tenantCapabilities = granted.slice(1);
  await host.locator('[data-manual-period]').fill('2026-08'); await host.locator('[data-manual-load]').click();
  await page.waitForFunction(() => /no tiene permiso/.test(document.querySelector('[data-manual-status]').textContent)); assert.equal(requests.some(r => r.includes('/api/internal-own-payroll-close')), false); checks++;
  session.access.tenantCapabilities = granted;
  await host.locator('[data-manual-load]').click();
  await page.waitForFunction(() => !document.querySelector('[data-manual-deliveries]').hidden, null, { timeout: 60000 });
  assert.match(await host.locator('[data-manual-summary]').textContent(), /agosto de 2026: 2 cierres vigentes, 5 legajos/); checks++;
  assert.equal(await host.locator('[data-manual-deliveries] details[data-manual-section]').count(), 6); assert.equal(await host.locator('details[data-manual-section]').count(), 9);
  for (const key of ['embargos', 'tope', 'cajas', 'art', 'gobierno', 'seos']) assert.equal(await host.locator(`details[data-manual-section="${key}"] .manual-steps li`).count(), 3, key); checks++;
  const run = async (section, button, out, prepare) => {
    const box = host.locator(`details[data-manual-section="${section}"]`); await box.locator('summary').click(); if (prepare) await prepare(box);
    await box.locator(`[data-manual-${button}]`).click();
    await page.waitForFunction(sel => document.querySelector(sel).children.length > 0 && document.querySelector('.own-manual').getAttribute('aria-busy') === 'false', `[data-manual-${out}]`, { timeout: 60000 });
    const links = await box.locator(`[data-manual-${out}] a[download]`).evaluateAll(async list => Promise.all(list.map(async a => { const bytes = new Uint8Array(await (await fetch(a.href)).arrayBuffer()); return { name: a.download, size: bytes.length, zip: bytes[0] === 0x50 && bytes[1] === 0x4b }; })));
    for (const link of links) { assert.ok(link.zip && link.size > 500, link.name + ' no es un archivo Office válido'); }
    files[section] = links.map(l => l.name); checks++;
    return { text: await box.locator(`[data-manual-${out}]`).textContent(), links };
  };
  const emb = await run('embargos', 'emb-run', 'emb-out', box => box.locator('[data-manual-emb-file]').setInputFiles({ name: 'registro.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') }));
  assert.equal(emb.links.length, 4); assert.match(emb.text, /para Tesorería: una transferencia por embargo/); assert.match(emb.text, /listado para el expediente de Cajas/); assert.match(await host.locator('details[data-manual-section="embargos"] .manual-steps').textContent(), /no son notas a los juzgados/); assert.match(emb.text, /2 órdenes vigentes · calculado \$ 326\.100,00 · retenido en la liquidación \$ 326\.100,00/); checks++;
  // Tope: legajo 202 → máximo 800.000 × 0,54075 = 432.600; retenido 528.000 → excedido en 95.400. Legajo 101: 540.750 − 469.100, no excede.
  const tope = await run('tope', 'tope-run', 'tope-out'); assert.match(tope.text, /5 legajos revisados · 1 excedido /); assert.match(tope.text, /95400,00/);
  // Recorte sugerido: el exceso (95.400) entra en el descuento voluntario 650 (400.000) → 1 de 1 volvería a la referencia.
  assert.match(tope.text, /Recorte sugerido sobre descuentos voluntarios: \$ 95\.400,00 en 1 legajo; 1 de 1 volverían a la referencia\. Exceso que queda aunque se recorte \(ley y embargos\): \$ 0,00\./); assert.match(tope.text, /Es una revisión, no un tope/);
  assert.match(await host.locator('details[data-manual-section="tope"] .manual-steps').textContent(), /No es un tope[\s\S]*no se encontró la norma municipal/); checks++;
  const cajas = await run('cajas', 'cajas-run', 'cajas-out', async box => { await box.locator('[data-manual-canon-record]').fill('10'); await box.locator('[data-manual-canon-fixed]').fill('100'); await box.locator('[data-manual-canon-listing]').fill('50'); });
  assert.match(cajas.text, /diferencia \$ 0,00/); assert.ok(cajas.links.length >= 3); checks++;
  // ART: 5 personas × 100 + masa (1.000.000 + 70.000 + 800.000 + 1.050.000 + 500.000 + 900.000 = 4.320.000) × 3 % = 500 + 129.600
  const art = await run('art', 'art-run', 'art-out', async box => { await box.locator('[data-manual-art-rate]').fill('3'); await box.locator('[data-manual-art-fixed]').fill('100'); });
  assert.match(art.text, /5 trabajadores · masa salarial \$ 4\.320\.000,00 · total a pagar \$ 130\.100,00/); assert.equal(art.links.length, 3); checks++;
  const gob = await run('gobierno', 'gob-run', 'gob-out'); assert.match(gob.text, /5 agentes = registros de los «Expo» \(4 en jurisdicción 42 más 1 en 55, suma simple\) · 5 legajos · 1 legajo docente/); assert.equal(gob.links.length, 1);
  // Control SIPRESS. J55 (docente por convenio 5): 13 % de 1.050.000 = 136.500 = 115.500 + 21.000 declarados → igual.
  // J42: aportes 11 % de 3.200.000 = 352.000 = declarados; contribuciones 10,753 % de 3.200.000 = 344.096,00 contra 193.550,00 declarados → revisar.
  assert.match(gob.text, /Control SIPRESS jurisdicción 42: 1 renglón para revisar antes de subir/); assert.match(gob.text, /Revisar antes de subir la jurisdicción 42: Contribuciones de seguridad social · declarado \$ 193\.550,00 · SIPRESS va a determinar \$ 344\.096,00 · diferencia \$ -150\.546,00/);
  assert.match(gob.text, /Sin el tope de la imponible 1 el control de aportes supone/); assert.doesNotMatch(gob.text, /Aportes de seguridad social · declarado/); checks++;
  // Con el tope oficial cargado (850.000): la imponible 1 del legajo 101 baja a 850.000 y del 505 también → 11 % de 3.000.000 = 330.000 contra 352.000 declarados.
  const capped = await run('gobierno', 'gob-run', 'gob-out', async box => { await box.locator('summary').click(); await box.locator('[data-manual-gob-cap]').fill('850.000,00'); });
  assert.match(capped.text, /Revisar antes de subir la jurisdicción 42: Aportes de seguridad social · declarado \$ 352\.000,00 · SIPRESS va a determinar \$ 330\.000,00 · diferencia \$ 22\.000,00/); assert.doesNotMatch(capped.text, /Sin el tope de la imponible 1/); checks++;
  // SEOS: aporte 1.400.000; aplicado = 1.050.000 + 50.000 + 112.875 + 73.500 = 1.286.375 → saldo 113.625.
  const seos = await run('seos', 'seos-run', 'seos-out', async box => { await box.locator('[data-manual-seos-institutions]').fill('17;44;Jardín Inventado'); await box.locator('[data-manual-seos-received]').fill('1400000,00'); });
  assert.match(seos.text, /1 docente de la jurisdicción 55/); assert.match(seos.text, /recibido \$ 1\.400\.000,00 · aplicado \$ 1\.286\.375,00 · saldo \$ 113\.625,00/); assert.equal(seos.links.length, 4); checks++;
  // Cambiar el mes retira todo lo armado.
  await host.locator('[data-manual-period]').fill('2026-09'); await host.locator('[data-manual-period]').dispatchEvent('change');
  assert.equal(await host.locator('[data-manual-deliveries]').isHidden(), true); checks++;
  // Pantalla angosta: sin desborde horizontal.
  await page.setViewportSize({ width: 360, height: 800 }); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)); checks++;
  assert.deepEqual(errors, []); assert.ok(requests.every(r => r.startsWith('GET ')), 'la pantalla sólo lee'); checks++;
  const report = { passed: true, checks, runtime: channel ?? 'Chromium', synthetic: true, files, readRequests: requests.filter(r => r.includes('/api/')).length, writeRequests: 0, municipalApisCalled: 0, productiveInstallation: false };
  if (output) fs.writeFileSync(path.join(root, output), JSON.stringify(report, null, 2), { flag: 'wx' }); console.log(JSON.stringify(report));
} finally { await browser?.close(); await new Promise(resolve => server.close(resolve)); }

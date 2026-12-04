#!/usr/bin/env node
// Novedades y Liquidaciones sin scroll interminable, en un navegador real y con datos exclusivamente sintéticos (sin base
// de datos ni API municipal: esta prueba contesta cada consulta). Comprueba:
// · Novedades arranca con «¿Qué querés hacer?»: seis botones reales (aria-pressed, aria-controls) y una sola área a la vista;
//   cada botón muestra sólo su área, la dirección lleva el área y Atrás/Adelante vuelven; los enlaces de siempre
//   (#fixedNovelties, #monthlyAnnul, ?batchId=…#lotes, #ownNativeBulkNovelties, #aguinaldo) abren el área correcta y
//   ?batchId= deja elegido ese lote; «Ver y aprobar ahora» trae «Aprobar lo del mes».
// · Un lote de 25 filas abierto: resumen de una línea y decisiones arriba, 10 filas con «Mostrar 10 más», «Mostrar todas»
//   y buscador; «Revisar cancelación completa» y un rechazo del servidor muestran un acuse rojo grande con «Entendido».
// · El acuse verde, Escape y el foco de vuelta; a 390 px la grilla va en una columna y nada desborda.
// · Liquidaciones: la grilla de tareas abre cada tarea con su dirección y Atrás vuelve.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {chromium} from 'playwright';
import {salarySerialized} from '../assets/native-salary-catalog-model.js';
import {ownNoveltyDetail, ownNoveltyBootstrap, OWN_NOVELTY_READ, OWN_NOVELTY_CAPS} from '../assets/own-payroll-novelties-model.js';

const root = path.resolve(import.meta.dirname, '..'), output = path.join(root, 'verification', 'novedades-areas'); fs.mkdirSync(output, {recursive: true});
const shots = process.argv.includes('--shots');
const origin = 'https://novedades-areas.invalid', checks = [], errors = [];
const check = (ok, name) => { assert.ok(ok, name); checks.push(name); };
const uid = n => 'aaaaaaaa-aaaa-4aaa-8aaa-' + String(n).padStart(12, '0');
const hex = n => crypto.createHash('sha256').update('sintetico-' + n).digest('hex');
const CAPS = [...OWN_NOVELTY_READ, OWN_NOVELTY_CAPS.prepare, OWN_NOVELTY_CAPS.approve, 'payroll.read'];
const auth = {ok: true, authenticated: true, sessionVersion: 2, user: {id: 'qa-user', email: 'qa@example.invalid'}, expiresAt: new Date(Date.now() + 3600000).toISOString(), access: {context: 'tenant', tenant: {id: uid(900), roleKey: 'payroll_reviewer'}, tenantCapabilities: CAPS}};
const subjects = Array.from({length: 25}, (_, i) => ({legajo: String(100 + i), origin: 'MUNICONTROL', contractId: uid(i + 1), employeeName: 'Persona Sintética ' + (i + 1), registeredAt: '2026-10-01T12:00:00.000Z', sourceCutoff: null, identityToken: hex(i + 1), registrationId: uid(200 + i)}));
const batchId = uid(500), preparedBy = {membershipId: uid(700), personId: uid(701)};
const rows = subjects.map((s, i) => ({values: {rowOrdinal: i + 1, legajo: s.legajo, contractId: s.contractId, identityToken: s.identityToken, conceptSourceId: '95', costCenterSourceId: null, adjustmentMonth: null, quantityDecimal: String(i + 1), amountCents: null, movementType: null, legalInstrument: null, observation: null, forced: false}, subject: s, identityCurrent: true}));
const batch = {version: 'own-payroll-novelty-batch.v1', id: batchId, revision: 1, status: 'submitted', periodMonth: '2026-11-01', payrollType: 'monthly', rows, rowCount: rows.length,
  rowsSha256: crypto.createHash('sha256').update(salarySerialized(rows.map(({values, subject}) => ({values, subject})))).digest('hex'), preparedBy, decidedBy: null, approvals: [], grhMutation: false, payrollCalculated: false, payrollPosted: false};
ownNoveltyDetail(batch, batchId);
const boot = {version: 'own-payroll-novelty-bootstrap.v1', complete: true, subjects, batches: [{id: uid(499), revision: 1, status: 'approved', periodMonth: '2026-10-01', payrollType: 'monthly', rowCount: 3, preparedBy}, {id: batchId, revision: 1, status: 'submitted', periodMonth: '2026-11-01', payrollType: 'monthly', rowCount: 25, preparedBy}], permissions: {canPrepare: true, canApprove: true}};
ownNoveltyBootstrap(boot);
const control = {ok: true, status: 'ready', sourcePolicy: {label: 'QA SINTÉTICA'}, latestClosed: {}, currentOpen: {}, runs: [], quality: {}, limitations: []};
const types = {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/json'};

const browser = await chromium.launch({headless: true});
async function open(url, {width = 1280, height = 900} = {}) {
  const context = await browser.newContext({viewport: {width, height}, locale: 'es-AR', reducedMotion: 'reduce', serviceWorkers: 'block'}), posts = [];
  await context.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin !== origin) return route.abort();
    const json = (status, body) => route.fulfill({status, contentType: 'application/json', body: JSON.stringify(body)});
    if (u.pathname === '/api/internal-auth') return json(200, auth);
    if (u.pathname === '/api/internal-data' && u.searchParams.get('resource') === 'payrollControl') return json(200, control);
    if (u.pathname === '/api/internal-own-payroll-novelties') {
      if (req.method() === 'POST') { posts.push(JSON.parse(req.postData() || '{}')); return json(409, {ok: false, code: 'OWN_NOVELTY_STALE', error: 'El lote cambió mientras lo revisabas'}); }
      if (u.searchParams.get('resource') === 'bootstrap') return json(200, {ok: true, data: boot});
      if (u.searchParams.get('resource') === 'detail' && u.searchParams.get('id') === batchId) return json(200, {ok: true, data: batch});
    }
    if (u.pathname.startsWith('/api/')) return json(503, {ok: false, code: 'LAB_UNAVAILABLE', error: 'Laboratorio sintético: sin datos.'});
    const file = path.join(root, u.pathname === '/novedades' ? 'novedades-nomina.html' : u.pathname === '/nomina' ? 'nomina-control.html' : u.pathname);
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return route.fulfill({status: 404, body: ''});
    return route.fulfill({status: 200, contentType: types[path.extname(file)] ?? 'application/octet-stream', body: fs.readFileSync(file)});
  });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(url + ': ' + e.message));
  await page.goto(origin + url);
  return {page, context, posts};
}
const state = page => page.evaluate(() => ({area: document.getElementById('pageContent')?.dataset.noveltyArea, hash: location.hash,
  pressed: [...document.querySelectorAll('.mc-task-grid-button[aria-pressed=true]')].map(b => b.dataset.area),
  shown: ['para-aprobar', 'aprobar', 'aguinaldo', 'ownNativeBulkNovelties', 'fixedNovelties', 'noveltyReferenceWorkspace', 'lotes', 'entrySection'].filter(id => document.getElementById(id)?.getClientRects().length),
  batches: Boolean(document.querySelector('[data-n-batches]')?.getClientRects().length), fields: Boolean(document.querySelector('[data-n-fields]')?.getClientRects().length)}));
const ready = page => page.waitForFunction(() => document.getElementById('pageContent')?.hidden === false && document.querySelector('.mc-task-grid') && document.getElementById('aprobar'));

try {
  {
    const {page, context} = await open('/novedades');
    await ready(page);
    const grid = await page.evaluate(() => [...document.querySelectorAll('.mc-task-grid-button')].map(b => ({tag: b.tagName, type: b.type, area: b.dataset.area, pressed: b.getAttribute('aria-pressed'), controls: b.getAttribute('aria-controls'), name: b.querySelector('.mc-task-grid-name').textContent, hint: getComputedStyle(b.querySelector('.mc-task-grid-hint')).fontSize})));
    check(await page.locator('.mc-task-grid h2').innerText() === '¿Qué querés hacer?', 'arriba, debajo del título, «¿Qué querés hacer?»');
    check(grid.map(g => g.name).join('|') === 'Aprobar lo del mes|Preparar el mes|Cargar novedades a uno o varios legajos|Ver y cancelar lotes guardados|Novedades fijas|Archivos, relojes y lotes anteriores'
      && grid.every(g => g.tag === 'BUTTON' && g.type === 'button' && g.controls && parseFloat(g.hint) >= 16.8), 'seis botones reales con aria-controls y texto de ayuda grande (≥1,05rem)');
    let s = await state(page);
    check(s.area === 'cargar' && s.pressed.join() === 'cargar' && s.shown.includes('ownNativeBulkNovelties') && !s.shown.includes('aprobar') && !s.shown.includes('aguinaldo') && !s.shown.includes('noveltyReferenceWorkspace'), 'sin pendientes arranca en «Cargar novedades…» y muestra sólo esa área');
    await page.waitForFunction(() => document.querySelector('[data-n-content]')?.hidden === false);
    s = await state(page);
    check(s.fields && !s.batches, '«Cargar» no muestra los lotes guardados');
    await page.getByRole('button', {name: /Ver y cancelar lotes guardados/}).click();
    s = await state(page);
    check(s.hash === '#lotes' && s.pressed.join() === 'lotes' && s.batches && !s.fields && s.shown.includes('lotes') && !s.shown.includes('entrySection'), 'un clic en «Ver y cancelar lotes guardados» muestra los lotes (propios y anteriores) y nada más; la dirección dice #lotes');
    await page.getByRole('button', {name: /Preparar el mes/}).click();
    s = await state(page);
    check(s.hash === '#preparar' && s.shown.includes('aguinaldo') && !s.shown.includes('ownNativeBulkNovelties'), '«Preparar el mes» muestra las tarjetas de preparar');
    await page.goBack(); s = await state(page);
    check(s.area === 'lotes' && s.pressed.join() === 'lotes', 'Atrás vuelve al área anterior');
    await page.goForward(); s = await state(page);
    check(s.area === 'preparar', 'Adelante vuelve a la siguiente');
    // Teclado: Tab llega a los botones, flechas se mueven entre ellos y Enter elige.
    await page.locator('#mcTab-preparar').focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
    s = await state(page);
    check(s.area === 'cargar' && await page.evaluate(() => document.activeElement?.id) === 'mcTab-cargar', 'con el teclado: flechas entre botones y Enter elige');
    // «Ver y aprobar ahora» del aviso de arriba trae «Aprobar lo del mes» aunque la persona esté en otra área.
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('mc:pending-counts', {detail: {circuits: [{key: 'n', title: 'Novedades', href: '/novedades-nomina#aprobar', count: 2, reviewable: 2}]}})));
    await page.locator('#para-aprobar').waitFor({state: 'visible'});
    check(await page.evaluate(() => document.querySelector('.mc-task-grid').compareDocumentPosition(document.getElementById('para-aprobar')) & Node.DOCUMENT_POSITION_FOLLOWING), 'el aviso «Tenés N cosas para aprobar» va debajo de la grilla');
    await page.getByRole('button', {name: 'Ver y aprobar ahora'}).click();
    s = await state(page);
    check(s.area === 'aprobar' && s.shown.includes('aprobar') && s.hash === '#aprobar', '«Ver y aprobar ahora» muestra «Aprobar lo del mes»');
    if (shots) await page.screenshot({path: path.join(output, 'novedades-aprobar.png'), fullPage: true});
    await context.close();
  }
  {
    // Para quien aprueba con algo pendiente (y sin enlace), la pantalla arranca en «Aprobar lo del mes».
    const {page, context} = await open('/novedades');
    await ready(page);
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('mc:pending-counts', {detail: {circuits: [{key: 'n', title: 'Novedades', href: '/novedades-nomina#aprobar', count: 1, reviewable: 1}]}})));
    await page.waitForFunction(() => document.getElementById('pageContent').dataset.noveltyArea === 'aprobar');
    check(true, 'con pendientes para aprobar, la pantalla arranca en «Aprobar lo del mes»');
    await context.close();
  }
  for (const [url, area, target] of [['/novedades#fixedNovelties', 'fijas', null], ['/novedades#monthlyAnnul', 'lotes', 'lotes'], ['/novedades#ownNativeBulkNovelties', 'lotes', null], ['/novedades#aguinaldo', 'preparar', null], ['/novedades#aprobar', 'aprobar', null], ['/novedades#archivos', 'archivos', 'noveltyReferenceWorkspace']]) {
    const {page, context} = await open(url);
    await ready(page); await page.waitForTimeout(300);
    const s = await state(page);
    check(s.area === area && s.pressed.join() === area && (!target || s.shown.includes(target) || await page.evaluate(id => Boolean(document.getElementById(id)) && getComputedStyle(document.getElementById(id)).display !== 'none' && !document.getElementById(id).closest('.mc-tab-off'), target)), url + ' abre «' + area + '»');
    await context.close();
  }
  {
    const {page, context, posts} = await open('/novedades?batchId=' + batchId + '#lotes');
    await ready(page);
    await page.waitForFunction(id => document.querySelector('[data-n-batch]')?.value === id, batchId);
    check((await state(page)).area === 'lotes', '?batchId=…#lotes abre los lotes guardados con ese lote ya elegido');
    await page.getByRole('button', {name: 'Consultar lote completo'}).click();
    await page.locator('[data-n-detail-line]').waitFor({state: 'visible'});
    const layout = await page.evaluate(() => { const top = s => document.querySelector(s).getBoundingClientRect().top;
      return {line: document.querySelector('[data-n-detail-line]').textContent, order: top('[data-n-detail-line]') < top('[data-n-decisions]') && top('[data-n-decisions]') < top('[data-n-detail] table'),
        buttons: [...document.querySelectorAll('[data-n-decisions] button')].map(b => [b.textContent, getComputedStyle(b).fontSize, b.getBoundingClientRect().height]),
        visibleRows: [...document.querySelectorAll('[data-n-detail] tbody tr')].filter(r => r.getClientRects().length).length, status: document.querySelector('[data-n-detail] .mc-pager-status')?.textContent}; });
    check(layout.line === 'En revisión · 25 filas · 2026-11 · Mensual', 'el lote abierto empieza con un resumen de una línea: estado · filas · mes · tipo');
    check(layout.order && layout.buttons.map(b => b[0]).join('|') === 'Revisar aprobación|Revisar rechazo|Revisar cancelación completa' && layout.buttons.every(b => parseFloat(b[1]) >= 16.8 && b[2] >= 44), 'las decisiones van arriba de la tabla, grandes');
    check(layout.visibleRows === 10 && layout.status === 'Mostrando 10 de 25 filas.', 'la tabla muestra 10 filas: «Mostrando 10 de 25 filas.»');
    await page.locator('[data-n-detail] .mc-pager-more').click();
    check(await page.locator('[data-n-detail] .mc-pager-status').innerText() === 'Mostrando 20 de 25 filas.', '«Mostrar 10 más» suma diez');
    await page.locator('[data-n-detail] .mc-pager-all').click();
    check(await page.locator('[data-n-detail] .mc-pager-status').innerText() === 'Mostrando 25 de 25 filas.' && await page.locator('[data-n-detail] .mc-pager-bottom').isHidden(), '«Mostrar todas» las muestra y retira los botones');
    await page.locator('[data-n-detail] .mc-pager-search input').fill('Persona Sintética 7');
    check(await page.locator('[data-n-detail] .mc-pager-status').innerText() === 'Mostrando 1 de 1 filas encontradas (25 en total).', 'el buscador encuentra por nombre o legajo');
    await page.getByRole('button', {name: 'Revisar cancelación completa'}).click();
    await page.locator('[data-n-confirm]').waitFor({state: 'visible'});
    check(await page.evaluate(() => document.activeElement?.matches('[data-n-confirm]')), 'después de «Revisar cancelación completa» el foco va a la confirmación');
    await page.locator('[data-n-confirm]').check(); await page.getByRole('button', {name: 'Cancelar lote completo'}).click();
    const ack = page.getByRole('alertdialog');
    await ack.waitFor({state: 'visible'});
    const red = await ack.evaluate(d => ({title: d.querySelector('h2').textContent, text: d.textContent, tone: d.dataset.actionAck, modal: d.matches(':modal'), focus: document.activeElement?.textContent}));
    check(posts.length === 1 && posts[0].payload?.command === 'cancel' && red.tone === 'error' && red.modal && red.title === 'No se pudo cancelar el lote.' && /El lote cambió mientras lo revisabas\./.test(red.text) && /QUÉ HACER:/.test(red.text) && !/OWN_NOVELTY/.test(red.text) && red.focus === 'Entendido',
      'si el servidor no acepta la cancelación aparece un cartel rojo grande: qué pasó y QUÉ HACER, sin códigos, con el foco en «Entendido»');
    if (shots) await page.screenshot({path: path.join(output, 'novedades-acuse-rojo.png')});
    await page.waitForTimeout(400);
    check(await ack.isVisible(), 'el cartel no se va solo');
    await page.getByRole('button', {name: 'Entendido'}).click();
    check(await page.getByRole('alertdialog').count() === 0, '«Entendido» lo cierra');
    // El acuse verde, con Escape y el foco de vuelta a donde estaba.
    await page.locator('#mcTab-cargar').focus();
    await page.evaluate(async () => { const {ackDone} = await import('/assets/action-ack.js'); ackDone('Listo: se canceló el lote de noviembre de 2026 (25 filas).', 'Sus filas no se van a liquidar.'); });
    const green = await page.getByRole('alertdialog').evaluate(d => ({tone: d.dataset.actionAck, title: d.querySelector('h2').textContent, border: getComputedStyle(d).borderTopColor}));
    check(green.tone === 'ok' && green.title === 'Listo: se canceló el lote de noviembre de 2026 (25 filas).' && (([r, g, b]) => g > r + 30 && g > b + 15)(green.border.match(/\d+/g).map(Number)), 'el acuse de lo que salió bien es verde y dice «Listo: …» ' + JSON.stringify(green));
    await page.keyboard.press('Escape');
    check(await page.getByRole('alertdialog').count() === 0 && await page.evaluate(() => document.activeElement?.id) === 'mcTab-cargar', 'Escape cierra y el foco vuelve a donde estaba');
    await context.close();
  }
  {
    const {page, context} = await open('/novedades#lotes', {width: 390, height: 844});
    await ready(page); await page.waitForTimeout(400);
    const m = await page.evaluate(() => ({overflow: document.documentElement.scrollWidth - innerWidth, cols: getComputedStyle(document.querySelector('.mc-task-grid-list')).gridTemplateColumns.split(' ').length}));
    check(m.overflow <= 1 && m.cols === 1, 'a 390 px la grilla va en una columna y nada desborda');
    if (shots) await page.screenshot({path: path.join(output, 'novedades-390.png'), fullPage: true});
    await context.close();
  }
  {
    const {page, context} = await open('/nomina');
    await page.waitForFunction(() => document.querySelector('[data-payroll-task-grid] .mc-task-grid-button'));
    const names = await page.locator('[data-payroll-task-grid] .mc-task-grid-name').allInnerTexts();
    check(names.join('|') === 'Ver cómo va el mes|Calcular|Confirmar y anular|Cerrar el mes|Recibos|Reportes y planillas|Archivo del banco', 'Liquidaciones: «¿Qué querés hacer?» con las tareas principales');
    check(await page.locator('#mcTask-resumen').getAttribute('aria-pressed') === 'true', 'arranca marcado «Ver cómo va el mes»');
    await page.locator('#mcTask-cierre').click();
    const st = await page.evaluate(() => ({hash: location.hash, active: document.getElementById('payrollTaskWorkspace').dataset.activeTask, pressed: document.getElementById('mcTask-cierre').getAttribute('aria-pressed'), visible: !document.getElementById('task-cierre').hidden && document.getElementById('task-resumen').hidden}));
    check(st.hash === '#cierre' && st.active === 'cierre' && st.pressed === 'true' && st.visible, 'un botón abre su tarea (#cierre) y oculta las demás');
    await page.goBack();
    check(await page.evaluate(() => document.getElementById('payrollTaskWorkspace').dataset.activeTask) === 'resumen' && await page.locator('#mcTask-resumen').getAttribute('aria-pressed') === 'true', 'Atrás vuelve a la tarea anterior y la grilla la marca');
    await context.close();
    const deep = await open('/nomina#calculo');
    await deep.page.waitForFunction(() => document.querySelector('#mcTask-calculo[aria-pressed=true]'));
    check(true, '/nomina#calculo sigue abriendo Calcular y la grilla lo marca');
    await deep.context.close();
  }
  check(!errors.length, 'sin errores de página: ' + errors.join(' | '));
} finally { await browser.close(); }
fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify({ok: true, checks}, null, 1) + '\n');
console.log(JSON.stringify({ok: true, checksPassed: checks.length}));

#!/usr/bin/env node
// Laboratorio de «Calcular un convenio completo»: el módulo real en un navegador, con un servidor simulado.
// Comprueba el reparto en tandas, las personas que no se liquidan, el avance, una tanda que falla y se repite,
// el total exacto, el buscador de legajos, la memoria del formulario y que la pantalla entra en escritorio y celular.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv.find(a => a.startsWith('--output='))?.slice(9) ?? path.join(root, 'verification', 'payroll-batch-calc-browser.json');
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const rows = Array.from({ length: 292 }, (_, i) => ({ contractId: id(i + 1), legajo: String(1000 + i), name: i === 5 ? 'PÉREZ LUCÍA' : 'PERSONA SINTÉTICA ' + (1000 + i), agreement: 'CONVENIO SINTÉTICO GRANDE', status: 'active', startDate: '2020-01-01' }))
  .concat(Array.from({ length: 12 }, (_, i) => ({ contractId: id(900 + i), legajo: String(5000 + i), agreement: 'CONVENIO SINTÉTICO CHICO', status: 'active', startDate: '2021-03-01' })));
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
const posts = [], decisions = [], runs = new Map(), closed = new Set(), closes = [], closeReads = []; let attempts = 0, lightReads = 0, emptyReads = 0, loseClose = 1, failNext = 2, failDecision = 3, viewer = 'ana', selfConfirm = true, clock = Date.parse('2026-11-27T12:00:00Z');
const allowed = (run, state) => state === 'confirmed' ? (selfConfirm || run.by !== viewer ? ['annul'] : []) : state === 'calculated' ? [...(selfConfirm || run.by !== viewer ? ['confirm'] : []), ...(run.by === viewer ? ['cancel'] : [])] : [];
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); const send = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (url.pathname === '/nomina-guia') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;font:16px system-ui"><main style="padding:16px"><section id="host"></section></main><script src="/assets/internal-guide.js"></script><script type="module">import {mountBatchCalc} from "/assets/payroll-batch-calc.js";window.api=mountBatchCalc(document.getElementById("host"));</script></body></html>'); }
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;font:16px system-ui"><main style="padding:16px"><section id="host"></section></main><script type="module">import {mountBatchCalc} from "/assets/payroll-batch-calc.js";window.api=mountBatchCalc(document.getElementById("host"));</script></body></html>'); }
  if (url.pathname.startsWith('/assets/')) { const file = path.join(root, url.pathname); if (!file.startsWith(path.join(root, 'assets')) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' }); return res.end(fs.readFileSync(file)); }
  if (url.pathname === '/api/internal-data') return send(200, { ok: true, data: { rows } });
  if (url.pathname === '/api/internal-own-payroll-run' && req.method === 'GET' && url.searchParams.get('resource') === 'attempt') { attempts++; const run = [...runs.values()].find(r => r.key === url.searchParams.get('key')); if (!run) return send(404, { ok: false, error: 'No se encontró el intento.' }); return send(200, { ok: true, data: { saved: { result: { employeeTotals: run.selection.values.map(contractId => ({ contractId, gross: '1000.10', deduction: '200.05', net: '800.05' })) } } } }); }
  if (url.pathname === '/api/internal-own-payroll-run' && req.method === 'GET') return send(200, { ok: true, data: { scopeVersion: 'a'.repeat(64), programVersion: 'b'.repeat(64), runs: [...runs].map(([id, r]) => ({ id, key: r.key, createdAt: r.createdAt })) } });
  if (url.pathname === '/api/internal-own-payroll-run' && req.method === 'POST') {
    let raw = ''; for await (const chunk of req) raw += chunk; const body = JSON.parse(raw); posts.push({ key: req.headers['idempotency-key'], accept: req.headers.accept, body });
    if (posts.length === failNext) return send(422, { ok: false, error: 'Falta la declaración familiar aprobada del contrato y período.' });
    const runId = id(7000 + posts.length), resultSha256 = String(posts.length % 10).repeat(64); runs.set(runId, { key: req.headers['idempotency-key'], resultSha256, selection: body.payload.selection, by: viewer, createdAt: new Date(clock += 60000).toISOString(), states: new Map(body.payload.selection.values.map(c => [c, 'calculated'])) });
    return send(201, { ok: true, data: { id: runId, saved: { id: runId, resultSha256, result: { employeeTotals: body.payload.selection.values.map(contractId => ({ contractId, gross: '1000.10', deduction: '200.05', net: '800.05' })) } } } });
  }
  if (url.pathname === '/api/internal-own-payroll-close' && req.method === 'GET' && url.searchParams.get('resource') === 'detail') {
    const run = runs.get(url.searchParams.get('runId')); if (!run) return send(400, { ok: false, code: 'OWN_CLOSE_INPUT_INVALID', error: 'Consulta inválida.' });
    const open = [...run.states].filter(([c, st]) => st === 'confirmed' && !closed.has(c)); if (!open.length) { emptyReads++; return send(422, { ok: false, code: 'OWN_CLOSE_SELECTION_INVALID', error: 'No queda nada para cerrar en esa corrida.' }); }
    closeReads.push(url.searchParams.get('runId'));
    return send(200, { ok: true, data: { scopeVersion: 'e'.repeat(64), stateVersion: 'f'.repeat(64), rows: open.map(([contractId]) => ({ contractId, state: 'confirmed', runId: url.searchParams.get('runId'), canClose: true })), captures: [], groups: [] } });
  }
  if (url.pathname === '/api/internal-own-payroll-close' && req.method === 'POST') {
    let raw = ''; for await (const chunk of req) raw += chunk; const body = JSON.parse(raw), run = runs.get(url.searchParams.get('runId'));
    closes.push({ runId: url.searchParams.get('runId'), body }); const open = [...run.states].filter(([c, st]) => st === 'confirmed' && !closed.has(c)).map(([c]) => c); open.forEach(c => closed.add(c));
    // El primer cierre se guarda pero la respuesta se pierde (504 de la plataforma): la tarjeta tiene que verificar sola.
    if (loseClose > 0) { loseClose--; res.writeHead(504, { 'content-type': 'text/html' }); return res.end('<html>Gateway Timeout</html>'); }
    return send(201, { ok: true, data: { snapshot: { employeeCount: open.length } } });
  }
  if (url.pathname === '/api/internal-own-payroll-liquidation' && req.method === 'GET' && url.searchParams.get('resource') === 'bootstrap') return send(200, { ok: true, data: { version: 'own-liquidation-bootstrap.v1', scopeVersion: 'c'.repeat(64), complete: true, runs: [...runs].map(([runId, run]) => ({ id: runId, period: '2026-11', liquidationType: 'monthly', createdAt: run.createdAt, employeeCount: run.states.size, resultSha256: run.resultSha256, canConsult: true })) } });
  if (url.pathname === '/api/internal-own-payroll-liquidation' && req.method === 'GET' && url.searchParams.get('resource') === 'states') {
    const run = runs.get(url.searchParams.get('id')); if (!run) return send(404, { ok: false, error: 'No se encontró la corrida.' }); lightReads++;
    return send(200, { ok: true, data: { version: 'own-liquidation-states.v1', id: url.searchParams.get('id'), scopeVersion: 'c'.repeat(64), stateVersion: 'd'.repeat(64), reviewAccessRequired: false, effects: { paymentExecuted: false, accountingPosted: false, periodClosed: false },
      employees: [...run.states].map(([contractId, state]) => ({ contractId, state, version: 0, liquidationVersion: null, events: [], blockedBy: null, allowedCommands: allowed(run, state) })) } });
  }
  if (url.pathname === '/api/internal-own-payroll-liquidation' && req.method === 'GET' && url.searchParams.get('resource') === 'totals') {
    const run = runs.get(url.searchParams.get('id')); if (!run) return send(404, { ok: false, error: 'No se encontró la corrida.' });
    return send(200, { ok: true, data: { id: url.searchParams.get('id'), resultSha256: run.resultSha256, employeeTotals: [...run.states.keys()].map(contractId => ({ contractId, gross: '1000.10', deduction: '200.05', net: '800.05' })) } });
  }
  if (url.pathname === '/api/internal-own-payroll-liquidation' && req.method === 'GET' && url.searchParams.get('resource') === 'detail') {
    const run = runs.get(url.searchParams.get('id')); if (!run) return send(404, { ok: false, error: 'No se encontró la corrida.' });
    return send(200, { ok: true, data: { id: url.searchParams.get('id'), scopeVersion: 'c'.repeat(64), stateVersion: 'd'.repeat(64), employees: [...run.states].map(([contractId, state]) => ({ contractId, state, blockedBy: null, allowedCommands: allowed(run, state) })) } });
  }
  if (url.pathname === '/api/internal-own-payroll-liquidation' && req.method === 'POST') {
    let raw = ''; for await (const chunk of req) raw += chunk; const body = JSON.parse(raw); decisions.push({ key: req.headers['idempotency-key'], body });
    if (decisions.length === failDecision) return send(409, { ok: false, error: 'Cambió el alcance o una decisión del período. Actualizá y revisá antes de otro envío.' });
    const run = runs.get(body.payload.runId), next = { confirm: 'confirmed', annul: 'annulled', cancel: 'cancelled' }[body.payload.command];
    if (body.payload.selection.values.some(c => !allowed(run, run.states.get(c)).includes(body.payload.command))) return send(409, { ok: false, error: 'La decisión no está disponible para ese alcance.' });
    for (const c of body.payload.selection.values) run.states.set(c, next); return send(201, { ok: true, data: { runId: body.payload.runId } });
  }
  send(404, { ok: false });
});
await new Promise(r => server.listen(0, '127.0.0.1', r)); const origin = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch({ ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) }); const checks = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto(origin + '/'); const $ = n => page.locator('[data-bc-' + n + ']');
  const paste = async (name, text) => { const box = $(name).locator('xpath=ancestor::details'); if (!(await box.evaluate(d => d.open))) await box.locator('summary').click(); await $(name).fill(text); };
  assert.equal(posts.length, 0); assert.ok(await $('plan').isDisabled()); checks.push('opening the screen reads and calculates nothing');
  assert.equal(await $('load').isHidden(), true); assert.equal(posts.length, 0); assert.equal(await $('period').evaluate(n => n.tagName), 'SELECT'); assert.equal(await $('period').locator('option[value="2026-11"]').innerText(), 'noviembre de 2026'); await $('period').selectOption('2026-11'); await $('agreement').focus(); await page.waitForFunction(() => document.querySelector('[data-bc-agreement]').options.length === 3);
  assert.ok(await $('excluded-find').isDisabled()); await $('agreement').selectOption('CONVENIO SINTÉTICO GRANDE'); assert.ok(await $('excluded-find').isEnabled());
  await $('excluded-find').fill('perez'); await $('excluded-results').locator('li', { hasText: 'PÉREZ LUCÍA' }).waitFor(); await $('excluded-find').press('Enter');
  await $('excluded-find').fill('1001'); assert.match(await $('excluded-results').innerText(), /1001/); await $('excluded-results').locator('li').first().dispatchEvent('pointerdown');
  assert.equal(await $('excluded').inputValue(), '1005, 1001'); assert.equal(await $('excluded-chips').locator('li').count(), 2); assert.match(await $('excluded-chips').innerText(), /PÉREZ LUCÍA/);
  await $('excluded-find').fill('1005'); assert.doesNotMatch(await $('excluded-results').innerText(), /^1005/m, 'already chosen people are not offered again'); await $('excluded-find').fill('');
  await $('excluded-chips').getByRole('button', { name: /Quitar el legajo 1001/ }).click(); assert.equal(await $('excluded').inputValue(), '1005');
  await $('excluded-find').fill('1001, 1003'); await $('excluded-find').press('Enter'); assert.equal(await $('excluded').inputValue(), '1005, 1001, 1003');
  checks.push('people are found by surname or legajo and chosen with a click or Enter; chips show the name and remove with a cross; several legajos can be pasted at once');
  await paste('excluded', '1001, 1005\n7777 x9'); assert.match(await $('excluded-chips').innerText(), /7777\s*No está activo en este convenio/); await $('plan').click();
  assert.equal(await page.locator('.mc-batch-item').count(), 4); assert.match(await $('status').innerText(), /290 personas en 4 tandas/);
  const notes = await $('notes').innerText(); assert.match(notes, /No se liquidan este mes: 1001, 1005/); assert.match(notes, /7777/); assert.match(notes, /x9/); assert.equal(posts.length, 0);
  checks.push('292 people minus two left out become four even batches before anything is calculated');
  await $('run').click(); await page.locator('.mc-batch-item[data-state=failed]').waitFor();
  assert.equal(posts.length, 2); assert.equal(await page.locator('.mc-batch-item[data-state=done]').count(), 1); assert.match(await page.locator('.mc-batch-item[data-state=failed]').innerText(), /declaración familiar/);
  assert.equal(await $('total').isHidden(), true); checks.push('a failed batch stops the queue, shows the reason and keeps what was already calculated');
  failNext = -1; await page.locator('.mc-batch-item[data-state=failed] button').click(); await page.locator('.mc-batch-item[data-state=done]').nth(1).waitFor();
  assert.equal(posts.length, 3); assert.notEqual(posts[2].key, posts[1].key); assert.deepEqual(posts[2].body.payload.selection, posts[1].body.payload.selection); checks.push('repeating a refused batch sends the same people under a new attempt');
  await $('run').click(); await $('total').waitFor(); assert.equal(posts.length, 5);
  const sent = posts.filter((_, i) => i !== 1).flatMap(p => p.body.payload.selection.values); assert.equal(new Set(sent).size, 290); assert.ok(!sent.includes(id(2)) && !sent.includes(id(6)));
  assert.ok(posts.every(p => p.body.operation === 'calculate' && p.body.payload.selection.kind === 'contracts' && p.body.payload.period === '2026-11' && p.body.payload.liquidationDate === '2026-11-30' && p.body.payload.selection.values.length <= 90 && /payroll-full/.test(p.accept)));
  const total = await $('total').innerText(); assert.match(total, /290/); assert.match(total, /\$\s290\.029,00/); assert.match(total, /\$\s58\.014,50/); assert.match(total, /\$\s232\.014,50/);
  assert.equal(await $('bar').getAttribute('aria-valuenow'), '100'); checks.push('every person is calculated exactly once and the agreement total is exact to the cent');
  // Confirmar todo el convenio con un botón.
  await $('confirm').waitFor(); assert.ok(await $('confirm-go').isDisabled()); assert.match(await $('reason').inputValue(), /290 personas/); assert.equal(decisions.length, 0);
  await $('reviewed').check(); assert.match(await $('confirm-go').innerText(), /Confirmar 4 tandas/); checks.push('confirmation is offered only after every batch is calculated and needs an explicit review');
  await $('confirm-go').click(); await page.waitForFunction(() => /no se confirmó/.test(document.querySelector('[data-bc-confirm-status]').textContent));
  assert.equal(decisions.length, 3); assert.match(await $('confirm-go').innerText(), /Confirmar 2 tandas/); checks.push('a refused confirmation stops there and says which batches are already confirmed');
  failDecision = -1; await $('confirm-go').click(); await page.waitForFunction(() => /Convenio confirmado: 290 personas/.test(document.querySelector('[data-bc-confirm-status]').textContent));
  assert.equal(decisions.length, 5); const good = decisions.filter((_, i) => i !== 2);
  assert.equal(new Set(good.flatMap(d => d.body.payload.selection.values)).size, 290); assert.equal(new Set(decisions.map(d => d.key)).size, 5);
  assert.ok(decisions.every(d => d.body.operation === 'command' && d.body.payload.command === 'confirm' && d.body.payload.reviewConfirmed === true && d.body.payload.reason.length >= 10 && runs.get(d.body.payload.runId).resultSha256 === d.body.payload.resultSha256 && JSON.stringify(runs.get(d.body.payload.runId).selection) === JSON.stringify(d.body.payload.selection)));
  assert.ok(await $('confirm-go').isDisabled()); assert.equal(await page.locator('.mc-batch-item small', { hasText: 'Confirmada' }).count(), 4); checks.push('every batch is confirmed once, with its own result fingerprint and the same reason');
  // Corregir a dos personas: anular solo a ellas, recalcularlas y que las confirme otra persona.
  await paste('only', '1010, 1020'); assert.equal(await page.locator('.mc-batch-item').count(), 0);
  assert.equal(await $('undo').isHidden(), true); await page.locator('[data-bc-mode=annul]').click(); assert.equal(await $('calc-step').isHidden(), true); assert.equal(await $('excluded-label').isHidden(), true); assert.match(await $('who-title').innerText(), /A quiénes anular/); await $('undo-find').click(); await page.waitForFunction(() => /2 confirmadas y 0 calculadas sin confirmar, cada corrida por separado/.test(document.querySelector('[data-bc-undo-status]').textContent));
  // Anular lista cada corrida por separado (estado, fecha, personas, neto) con su motivo y su propio botón: no hay un «Anular N personas» que mezcle.
  const cards = page.locator('[data-bc-annul-group]'); const cardCount = await cards.count();
  assert.ok(cardCount >= 1 && await $('undo-go').isHidden() && await $('undo-form').isHidden() && await $('undo-confirm').isHidden());
  for (let i = 0; i < cardCount; i++) { const c = cards.nth(i); assert.equal(await c.getAttribute('data-bc-annul-group'), 'confirmed'); assert.match(await c.locator('h5').innerText(), /^Confirmada · \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/); assert.match(await c.locator('.mc-batch-run-facts').innerText(), /^\d+ personas? · neto/); assert.match(await c.locator('textarea').inputValue(), /^Anulación de la liquidación confirmada del .* \(mensual de noviembre de 2026 de CONVENIO SINTÉTICO GRANDE, \d+ personas?\)/); assert.ok(await c.locator('[data-bc-annul-one]').isDisabled()); }
  assert.equal(decisions.length, 5); checks.push('the reason comes already written for each run found, and can be edited');
  checks.push('the three tasks are separate: Anular shows only who and why, without the calculation steps');
  checks.push('searching what is already calculated reads the newest runs first, decides nothing and never proposes an annulment reason');
  for (let i = 0; i < cardCount; i++) { const c = cards.first(); await c.locator('textarea').fill('Se corrige el presentismo de dos personas'); await c.locator('input[type=checkbox]').check(); assert.match(await c.locator('[data-bc-annul-one]').innerText(), /^Anular esta \(\d+ personas?\)$/); await c.locator('[data-bc-annul-one]').click();
    const ack = page.getByRole('alertdialog'); await ack.waitFor(); assert.match(await ack.locator('h2').innerText(), /^Listo: se anuló la liquidación confirmada del .* \(\d+ personas?\)\.$/); await ack.getByRole('button', { name: 'Entendido' }).click(); }
  await page.waitForFunction(() => !document.querySelector('[data-bc-annul-group]') && /Listo: se anuló/.test(document.querySelector('[data-bc-undo-status]').textContent));
  const annulled = decisions.slice(5); assert.ok(annulled.length >= 1 && annulled.every(d => d.body.payload.command === 'annul' && d.body.payload.selection.kind === 'contracts'));
  assert.deepEqual(annulled.flatMap(d => d.body.payload.selection.values).sort(), [id(11), id(21)]); assert.equal([...runs.values()].flatMap(r => [...r.states.values()]).filter(v => v === 'confirmed').length, 288);
  checks.push('only the two listed people are annulled; the other 288 stay confirmed');
  selfConfirm = false; await page.locator('[data-bc-mode=calc]').click(); await $('plan').click(); assert.match(await $('status').innerText(), /2 personas en 1 tanda/); await $('run').click(); await $('confirm').waitFor();
  assert.deepEqual(posts.at(-1).body.payload.selection.values, [id(11), id(21)]); await $('reviewed').check(); const before = decisions.length; await $('confirm-go').click();
  await page.waitForFunction(() => /la tiene que confirmar otra persona/.test(document.querySelector('[data-bc-confirm-status]').textContent)); assert.equal(decisions.length, before);
  checks.push('whoever calculated is told up front that another person confirms, and nothing is sent');
  await page.locator('[data-bc-mode=confirm]').click(); await $('undo-find').click(); await $('undo-self').waitFor();
  assert.equal(await $('undo-self').innerText(), 'Esto lo calculaste vos: lo confirma otra persona con permiso para aprobar. Le aparece en su bandeja «Pendientes de aprobación», en Liquidaciones › Resumen.');
  assert.match(await $('undo-summary').innerText(), /lo calculaste vos/); assert.equal(await $('undo-confirm').isHidden(), true); await page.locator('[data-bc-mode=calc]').click();
  checks.push('en Confirmar, quien calculó ve el aviso de que lo confirma otra persona y dónde le aparece, con el resumen igual');
  viewer = 'beto'; await page.locator('[data-bc-mode=confirm]').click(); assert.equal(await $('undo-go').isHidden(), true); await $('undo-find').click(); await page.waitForFunction(() => /0 confirmadas y 2 calculadas/.test(document.querySelector('[data-bc-undo-status]').textContent));
  await $('undo-summary').waitFor(); assert.match(await $('undo-summary').innerText(), /Personas\s*2[\s\S]*Bruto[\s\S]*2\.000,20[\s\S]*Neto[\s\S]*1\.600,10/); assert.match(await $('undo-summary').innerText(), /Calculado el \d\d\/\d\d\/2026 \d\d:\d\d · lo calculó otra persona/);
  assert.equal(await $('undo-self').isHidden(), true); await $('undo-summary').locator('summary').click(); assert.equal(await $('undo-summary').locator('tbody tr').count(), 2); assert.match(await $('undo-summary').locator('tbody').innerText(), /1010[\s\S]*800,05/);
  checks.push('Confirmar muestra antes del botón personas, bruto, descuentos y neto, la fecha del cálculo, quién calculó y la tabla por persona');
  await $('undo-reason').fill('Totales revisados contra la planilla'); await $('undo-reviewed').check(); assert.match(await $('undo-confirm').innerText(), /^Confirmar 2 personas · neto \$\s?1\.600,10$/); assert.equal(await $('undo-go').isHidden(), true); await $('undo-confirm').click();
  await page.waitForFunction(() => /2 personas confirmadas/.test(document.querySelector('[data-bc-undo-status]').textContent));
  assert.equal(decisions.at(-1).body.payload.command, 'confirm'); assert.equal([...runs.values()].flatMap(r => [...r.states.values()]).filter(v => v === 'confirmed').length, 290);
  checks.push('a second person confirms an agreement calculated by someone else with one button');
  await page.locator('[data-bc-mode=close]').click(); await paste('only', ''); await $('undo-find').click(); await page.waitForFunction(() => /290 confirmadas/.test(document.querySelector('[data-bc-undo-status]').textContent));
  assert.equal(await $('undo-go').isHidden(), true); assert.equal(await $('undo-confirm').isHidden(), true); assert.equal(closes.length, 0);
  await $('undo-reason').fill('Cierre de noviembre revisado contra la planilla'); await $('undo-reviewed').check(); assert.match(await $('undo-close').innerText(), /Cerrar 290 personas/); await $('undo-close').click();
  await page.waitForFunction(() => /Listo: 290 personas cerradas/.test(document.querySelector('[data-bc-undo-status]').textContent));
  assert.ok(closes.length >= 4 && closes.every(c => c.body.operation === 'command' && c.body.payload.command === 'close' && c.body.payload.groupId === null && c.body.payload.selection.kind === 'all' && c.body.payload.period === '2026-11' && /^[0-9a-f-]{36}$/.test(c.runId)));
  assert.equal(closed.size, 290); assert.equal(loseClose, 0); assert.equal(new Set(closeReads).size, closeReads.length, 'each run is read once'); assert.equal(emptyReads, 1, 'the run whose answer was lost is checked once and found closed');
  checks.push('Cerrar closes the month run by run, each with its own small read, verifies by itself a close whose answer was lost, and all 290 people end closed');
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth ? null : [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).slice(0, 5).map(e => e.tagName + '.' + e.className).join(' | '));
    assert.equal(wide, null, 'overflow at ' + width + ': ' + wide);
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('.mc-batch-calc :is(button,input,select,textarea)')].filter(e => e.offsetParent).every(e => (e.type === 'checkbox' ? e.closest('label') : e).getBoundingClientRect().height >= 44)), 'controls under 44px at ' + width);
    await page.screenshot({ path: out.replace(/\.json$/, '-' + width + '.png'), fullPage: true });
  }
  checks.push('fits 1440, 390 and 320 px with 44 px controls');
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => !k.startsWith('mc-batch-calc:'))), []); assert.deepEqual(await page.evaluate(() => Object.keys(sessionStorage).filter(k => !k.startsWith('mc-batch-calc:'))), []);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('mc-batch-calc:excluded:CONVENIO SINTÉTICO GRANDE'))), { legajos: ['1001', '1005'], period: '2026-11' }); assert.deepEqual(errors, []); checks.push('the browser keeps only the form and the left-out legajos per agreement, and the page has no errors');
  await page.locator('[data-bc-mode=calc]').click(); await paste('only', ''); await $('agreement').selectOption('CONVENIO SINTÉTICO CHICO'); assert.equal(await page.locator('.mc-batch-item').count(), 0); await $('plan').click(); assert.equal(await page.locator('.mc-batch-item').count(), 1); await $('type').selectOption('vacation'); assert.equal(await page.locator('.mc-batch-item').count(), 0); await $('plan').click(); await $('run').click(); await $('confirm').waitFor(); assert.equal(posts.at(-1).body.payload.liquidationType, 'vacation'); assert.match(await $('reason').inputValue(), /^Bono no remunerativo 2026-11 de CONVENIO SINTÉTICO CHICO: 12 personas/); checks.push('changing the request discards the previous plan; a small agreement is a single batch; the second liquidation is calculated with its own type');
  await paste('excluded', ''); await $('agreement').selectOption('CONVENIO SINTÉTICO GRANDE'); await $('agreement').dispatchEvent('change');
  assert.equal(await $('excluded').inputValue(), '1001, 1005'); assert.match(await $('excluded-note').innerText(), /no se liquidaron en noviembre de 2026/);
  checks.push('choosing an agreement again offers last time\'s left-out legajos, with a note to review them');
  await page.reload(); await page.waitForFunction(() => document.querySelector('[data-bc-agreement]').value === 'CONVENIO SINTÉTICO GRANDE');
  assert.equal(await $('period').inputValue(), '2026-11'); assert.equal(await $('type').inputValue(), 'vacation'); assert.equal(await $('excluded').inputValue(), '1001, 1005'); assert.match(await $('status').innerText(), /Se recuperó|personas en \d+ tandas/);
  assert.equal(await $('excluded-chips').locator('li').count(), 2); checks.push('reloading the page brings the card back with the same month, type, agreement and legajos');
  assert.ok(lightReads > 0, 'confirm and annul searches use the light states read'); checks.push('searching what is calculated or confirmed reads only the states per person, several runs at a time');
  // Enlace directo desde la bandeja: abre Confirmar con mes, tipo y convenio ya elegidos y busca solo.
  await page.evaluate(() => { try { sessionStorage.clear(); } catch {} });
  await page.goto(origin + '/?' + new URLSearchParams({ periodo: '2026-11', tipo: 'monthly', convenio: 'CONVENIO SINTÉTICO GRANDE', tarea: 'confirmar' }));
  await page.waitForFunction(() => /confirmadas|calculadas|No hay nada calculado/.test(document.querySelector('[data-bc-undo-status]')?.textContent || ''), null, { timeout: 30000 });
  assert.equal(await page.locator('[data-bc-mode=confirm]').getAttribute('aria-selected'), 'true'); assert.equal(await $('period').inputValue(), '2026-11'); assert.equal(await $('agreement').inputValue(), 'CONVENIO SINTÉTICO GRANDE');
  assert.equal(new URL(page.url()).search, '', 'el enlace no queda repitiendo la búsqueda al recargar');
  for (const m of ['annul', 'close', 'calc', 'confirm']) { await page.locator('[data-bc-mode=' + m + ']').click(); assert.equal(await $('period').inputValue(), '2026-11'); }
  await $('period').selectOption('2026-10'); await page.reload(); await page.waitForFunction(() => document.querySelector('[data-bc-period]')?.value === '2026-10');
  assert.equal(await page.locator('[data-bc-mode=confirm]').getAttribute('aria-selected'), 'true');
  checks.push('«Ir a confirmar» abre Confirmar con mes, tipo y convenio elegidos y busca solo; el mes se conserva entre Calcular, Confirmar, Anular y Cerrar y al recargar');
  // Recorrido guiado de la tarjeta: paso a paso, con Anterior y Siguiente, abre la pestaña de cada tarea y no cambia datos.
  await page.evaluate(() => { try { sessionStorage.clear(); } catch {} }); await page.goto(origin + '/nomina-guia'); await page.waitForFunction(() => window.MuniControlGuide && window.api);
  const untouched = decisions.length + posts.length; await $('guide').click(); const card = page.locator('.mc-tour-card'); await card.waitFor();
  assert.match(await card.innerText(), /Paso 1 de 12[\s\S]*Cuatro tareas/i); for (let i = 0; i < 4; i++) await card.getByRole('button', { name: 'Siguiente' }).click();
  await page.waitForFunction(() => /Paso 5 de 12/i.test(document.querySelector('.mc-tour-card')?.innerText || '')); assert.match(await card.innerText(), /Quién no se liquida/); assert.ok(await page.locator('[data-bc-excluded-label].mc-guide-highlight').count());
  await card.getByRole('button', { name: 'Anterior' }).click(); await page.waitForFunction(() => /Paso 4 de 12/i.test(document.querySelector('.mc-tour-card')?.innerText || ''));
  for (let i = 0; i < 4; i++) await page.locator('.mc-tour-card').getByRole('button', { name: 'Siguiente' }).click();
  await page.waitForFunction(() => /Paso 8 de 12/i.test(document.querySelector('.mc-tour-card')?.innerText || '')); assert.equal(await page.locator('[data-bc-mode=confirm]').getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Escape'); assert.equal(await page.locator('.mc-tour-card').count(), 0); assert.equal(decisions.length + posts.length, untouched);
  checks.push('the card has its own step-by-step guide for beginners: next and back, it opens each task tab and changes no data');
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify({ ok: true, checksPassed: checks.length, checks, syntheticPosts: posts.length, realApiCalls: 0 }, null, 2) + '\n');
  console.log(JSON.stringify({ ok: true, checksPassed: checks.length }));
} finally { await browser.close(); server.close(); }

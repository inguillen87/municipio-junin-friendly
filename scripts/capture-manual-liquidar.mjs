#!/usr/bin/env node
// Capturas para el manual de usuario: la tarjeta «Liquidar un convenio» real, con un servidor simulado y personas
// de ejemplo (ningún dato municipal). Cada captura lleva números y una frase sobre lo que hay que tocar.
// Laboratorio de «Calcular un convenio completo»: el módulo real en un navegador, con un servidor simulado.
// Comprueba el reparto en tandas, las personas que no se liquidan, el avance, una tanda que falla y se repite,
// el total exacto, el buscador de legajos, la memoria del formulario y que la pantalla entra en escritorio y celular.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { manualLaunchOptions } from './lib/manual-capture.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LAST = ['PÉREZ','GÓMEZ','FERNÁNDEZ','LÓPEZ','DÍAZ','MARTÍNEZ','ROMERO','SOSA','TORRES','RUIZ','ÁLVAREZ','BENÍTEZ','ACOSTA','MEDINA','HERRERA','AGUIRRE','PEREYRA','GIMÉNEZ','MOLINA','CASTRO'], FIRST = ['LUCÍA','MARTÍN','ANA','JUAN','SOFÍA','PABLO','LAURA','DIEGO','CLARA','TOMÁS','JULIA','RAÚL','INÉS','MATEO'];
const out = process.argv.find(a => a.startsWith('--output='))?.slice(9) ?? path.join(root, 'verification', 'payroll-batch-calc-browser.json');
const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const rows = Array.from({ length: 292 }, (_, i) => ({ contractId: id(i + 1), legajo: String(1000 + i), name: LAST[i % LAST.length] + ' ' + FIRST[Math.floor(i / LAST.length) % FIRST.length], agreement: 'PLANTA PERMANENTE (EJEMPLO)', status: 'active', startDate: '2020-01-01' }))
  .concat(Array.from({ length: 12 }, (_, i) => ({ contractId: id(900 + i), legajo: String(5000 + i), agreement: 'PERSONAL TEMPORARIO (EJEMPLO)', status: 'active', startDate: '2021-03-01' })));
const types = { '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8' };
const posts = [], decisions = [], runs = new Map(), closed = new Set(), closes = [], closeReads = []; let lightReads = 0, emptyReads = 0, loseClose = 0, failNext = -1, failDecision = -1, viewer = 'ana', selfConfirm = true, clock = Date.parse('2026-11-27T12:00:00Z');
const allowed = (run, state) => state === 'confirmed' ? (selfConfirm || run.by !== viewer ? ['annul'] : []) : state === 'calculated' ? [...(selfConfirm || run.by !== viewer ? ['confirm'] : []), ...(run.by === viewer ? ['cancel'] : [])] : [];
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'); const send = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
  if (url.pathname === '/nomina-guia') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/municontrol-enterprise.css"><body style="margin:0;background:#f3f6f5;font:16px system-ui"><main style="padding:16px 390px 16px 16px"><section id="host"></section></main><script src="/assets/internal-guide.js"></script><script type="module">import {mountBatchCalc} from "/assets/payroll-batch-calc.js";window.api=mountBatchCalc(document.getElementById("host"));</script></body></html>'); }
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/municontrol-enterprise.css"><body style="margin:0;background:#f3f6f5;font:16px system-ui"><main style="padding:16px"><section id="host"></section></main><script type="module">import {mountBatchCalc} from "/assets/payroll-batch-calc.js";window.api=mountBatchCalc(document.getElementById("host"));</script></body></html>'); }
  if (url.pathname.startsWith('/assets/')) { const file = path.join(root, url.pathname); if (!file.startsWith(path.join(root, 'assets')) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': types[path.extname(file)] ?? 'application/octet-stream' }); return res.end(fs.readFileSync(file)); }
  if (url.pathname === '/api/internal-data') return send(200, { ok: true, data: { rows } });
  if (url.pathname === '/api/internal-own-payroll-run' && req.method === 'GET') return send(200, { ok: true, data: { scopeVersion: 'a'.repeat(64), programVersion: 'b'.repeat(64), runs: [] } });
  if (url.pathname === '/api/internal-own-payroll-run' && req.method === 'POST') {
    let raw = ''; for await (const chunk of req) raw += chunk; const body = JSON.parse(raw); posts.push({ key: req.headers['idempotency-key'], accept: req.headers.accept, body });
    if (posts.length === failNext) return send(422, { ok: false, error: 'Falta la declaración familiar aprobada del contrato y período.' });
    const runId = id(7000 + posts.length), resultSha256 = String(posts.length % 10).repeat(64); runs.set(runId, { resultSha256, selection: body.payload.selection, by: viewer, createdAt: new Date(clock += 60000).toISOString(), states: new Map(body.payload.selection.values.map(c => [c, 'calculated'])) });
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
const shots = path.resolve(process.argv.find(a => a.startsWith('--dir='))?.slice(6) ?? 'verification/manual');
fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch(manualLaunchOptions());
const page = await browser.newPage({ viewport: { width: 1420, height: 900 }, deviceScaleFactor: 2, locale: 'es-AR' });
const $ = n => page.locator('[data-bc-' + n + ']');
// Señalización: anillo, número y una frase junto al elemento. Se borra antes de la siguiente captura.
async function mark(items) {
  await page.evaluate(items => {
    document.querySelectorAll('.mm-mark').forEach(n => n.remove());
    const gutter = document.querySelector('#host').getBoundingClientRect().right + scrollX + 28; let lastBottom = -Infinity;
    for (const { sel, n, text } of items) {
      const el = document.querySelector(sel); if (!el) continue; const r = el.getBoundingClientRect(), sx = scrollX, sy = scrollY;
      const add = (style, html = '') => { const d = document.createElement('div'); d.className = 'mm-mark'; d.innerHTML = html; Object.assign(d.style, { position: 'absolute', zIndex: 9999, pointerEvents: 'none', ...style }); document.body.append(d); return d; };
      add({ left: r.left + sx - 6 + 'px', top: r.top + sy - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px', border: '3px solid #e4572e', borderRadius: '12px', boxShadow: '0 0 0 6px rgba(228,87,46,.16)' });
      add({ left: r.left + sx - 20 + 'px', top: r.top + sy - 20 + 'px', width: '30px', height: '30px', borderRadius: '50%', background: '#e4572e', color: '#fff', font: '700 16px/30px system-ui', textAlign: 'center' }, String(n));
      const y = Math.max(r.top + sy + Math.min(r.height, 60) / 2 - 24, lastBottom + 12);
      const tag = add({ left: gutter + 'px', top: y + 'px', width: '330px', display: 'flex', gap: '10px', alignItems: 'center', background: '#fff', color: '#1d2b28', font: '600 16px/1.35 system-ui', padding: '10px 14px 10px 10px', borderRadius: '14px', boxShadow: '0 8px 24px rgba(16,40,34,.16)', borderLeft: '4px solid #e4572e' },
        '<b style="display:inline-grid;place-items:center;min-width:30px;height:30px;border-radius:50%;background:#e4572e;color:#fff;font:700 16px system-ui">' + n + '</b><span>' + text + '</span>');
      lastBottom = y + tag.offsetHeight;
          }
  }, items);
}
async function shot(name) {
  await page.waitForTimeout(250);
  // Recorte alrededor de lo señalado (o de la tarjeta entera si no hay señales), sin pasar de 1100 px de alto.
  const host = await page.locator('#host').boundingBox();
  const marks = await page.evaluate(() => [...document.querySelectorAll('.mm-mark')].map(n => { const r = n.getBoundingClientRect(); return [r.top + scrollY, r.bottom + scrollY]; }));
  let top = host.y - 12, bottom = host.y + host.height + 28;
  if (marks.length) { top = Math.max(host.y - 12, Math.min(...marks.map(m => m[0])) - 220); bottom = Math.max(...marks.map(m => m[1])) + 220; }
  if (bottom - top > 1100) bottom = top + 1100;
  await page.screenshot({ path: path.join(shots, name + '.png'), clip: { x: 0, y: Math.max(0, top), width: 1420, height: bottom - top }, fullPage: true });
}
const captured = [];
try {
  await page.goto(origin + '/'); for (const css of [...fs.readFileSync(path.join(root, 'nomina-control.html'), 'utf8').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1])) await page.addStyleTag({ content: css }); await page.addStyleTag({ content: 'body{background:#f3f6f5!important}main{padding:16px 400px 16px 16px!important;max-width:1440px}' }); await page.waitForTimeout(400);
  await mark([{ sel: '[data-bc-mode=calc]', n: 1, text: 'Elegí la tarea: Calcular, Confirmar, Anular o Cerrar' }, { sel: '[data-bc-guide]', n: 2, text: '¿Primera vez? El recorrido te muestra cada parte' }]);
  await shot('01-tareas'); captured.push('01-tareas');
  await $('period').selectOption('2026-11'); await $('agreement').focus(); await page.waitForFunction(() => document.querySelector('[data-bc-agreement]').options.length === 3);
  await $('agreement').selectOption('PLANTA PERMANENTE (EJEMPLO)');
  await mark([{ sel: '[data-bc-period]', n: 1, text: 'El mes a liquidar' }, { sel: '[data-bc-type]', n: 2, text: 'El tipo: Mensual, Aguinaldo…' }, { sel: '[data-bc-agreement]', n: 3, text: 'El convenio' }]);
  await shot('02-mes-convenio'); captured.push('02-mes-convenio');
  await $('excluded-find').fill('perez'); await $('excluded-results').locator('li').first().waitFor();
  await mark([{ sel: '[data-bc-excluded-find]', n: 1, text: 'Escribí apellido o legajo: no hace falta saberlo de memoria' }, { sel: '[data-bc-excluded-results] li', n: 2, text: 'Tocá la persona para elegirla' }]);
  await shot('03-buscar-persona'); captured.push('03-buscar-persona');
  await $('excluded-find').press('Enter'); await $('excluded-find').fill('');
  await mark([{ sel: '[data-bc-excluded-chips]', n: 1, text: 'Las elegidas quedan acá. La cruz las saca.' }]);
  await shot('04-elegidas'); captured.push('04-elegidas');
  await $('plan').click(); await page.locator('.mc-batch-item').first().waitFor();
  await mark([{ sel: '[data-bc-run]', n: 1, text: 'Calcular: liquida a todo el convenio por tandas' }]);
  await shot('05-calcular'); captured.push('05-calcular');
  await $('run').click(); await $('total').waitFor();
  await mark([{ sel: '[data-bc-total]', n: 1, text: 'Total del convenio al centavo: revisalo antes de confirmar' }]);
  await shot('06-total'); captured.push('06-total');
  await $('confirm').waitFor(); await $('confirm').scrollIntoViewIfNeeded();
  await mark([{ sel: '[data-bc-reason]', n: 1, text: 'El motivo ya viene escrito' }, { sel: '[data-bc-reviewed]', n: 2, text: 'Tildá que revisaste' }]);
  await shot('07-confirmar-motivo'); captured.push('07-confirmar-motivo');
  await $('reviewed').check();
  await mark([{ sel: '[data-bc-confirm-go]', n: 1, text: 'Confirmar: da por buena la liquidación' }]);
  await shot('08-confirmar'); captured.push('08-confirmar');
  await $('confirm-go').click(); await page.waitForFunction(() => /Convenio confirmado/.test(document.querySelector('[data-bc-confirm-status]').textContent));
  await mark([{ sel: '[data-bc-confirm-status]', n: 1, text: 'Listo: quedó confirmado' }]);
  await shot('09-confirmado'); captured.push('09-confirmado');
  await page.locator('[data-bc-mode=annul]').click(); await page.waitForTimeout(300);
  await $('undo-find').click(); await $('undo-go').waitFor({ state: 'visible' });
  await mark([{ sel: '[data-bc-mode=annul]', n: 1, text: 'Anular: para corregir a una persona o a todo el convenio' }, { sel: '[data-bc-undo-reason]', n: 2, text: 'El motivo ya viene escrito; podés cambiarlo' }, { sel: '[data-bc-undo-go]', n: 3, text: 'Tildá que revisaste y anulá. Después se vuelve a calcular.' }]);
  await shot('10-anular'); captured.push('10-anular');
  await page.locator('[data-bc-mode=close]').click(); await page.waitForTimeout(300);
  await mark([{ sel: '[data-bc-mode=close]', n: 1, text: 'Cerrar: deja el mes listo para recibos, banco y reportes' }, { sel: '[data-bc-undo-find]', n: 2, text: 'Buscá lo confirmado del mes y apretá Cerrar' }]);
  await shot('11-cerrar'); captured.push('11-cerrar');
  await mark([]);
  await page.goto(origin + '/nomina-guia'); for (const css of [...fs.readFileSync(path.join(root, 'nomina-control.html'), 'utf8').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1])) await page.addStyleTag({ content: css }); await page.addStyleTag({ content: 'body{background:#f3f6f5!important}' }); await page.locator('[data-bc-guide]').click();
  await page.locator('[data-mc-next]').first().waitFor(); await page.locator('[data-mc-next]').first().click(); await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(shots, '12-recorrido.png') }); captured.push('12-recorrido');
  fs.writeFileSync(path.join(shots, 'capturas.json'), JSON.stringify({ captured, synthetic: true, generatedAt: new Date().toISOString() }, null, 2));
  console.log(JSON.stringify({ ok: true, captured }));
} finally { await browser.close(); server.close(); }

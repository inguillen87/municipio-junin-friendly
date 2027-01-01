#!/usr/bin/env node
// Capturas del manual de Personal: «Mayor dedicación y Full Time» con un servidor simulado y personas de ejemplo.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { manualCapture, manualLaunchOptions, manualStyles } from './lib/manual-capture.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(process.argv.find(a => a.startsWith('--dir='))?.slice(6) ?? 'verification/manual');
fs.mkdirSync(shots, { recursive: true });
const H = h => Math.round(h * 3600);
const LAST = ['ACOSTA', 'BENÍTEZ', 'CASTRO', 'DÍAZ', 'ESCUDERO', 'FERNÁNDEZ', 'GÓMEZ', 'HERRERA', 'IBÁÑEZ', 'JUÁREZ', 'LUNA', 'MOLINA', 'NAVARRO', 'OJEDA', 'PEREYRA', 'QUIROGA', 'ROMERO', 'SOSA'];
const FIRST = ['CARLOS', 'MARÍA', 'JORGE', 'SILVIA', 'NÉSTOR', 'ROXANA', 'GUSTAVO', 'ELENA', 'RUBÉN', 'GRACIELA', 'OSCAR', 'PATRICIA', 'DANIEL', 'NOEMÍ', 'RAÚL', 'ADRIANA', 'HÉCTOR', 'LILIANA'];
const above = [52, 44, 41, 30, 27, 24, 18, 17, 12, 9, 6, 4, 1, 0, 22, 35, 48, 0];
const prev = [['95', 100], ['95', 100], ['44', 60], ['44', 30], ['44', 20], ['44', 20], ['44', 15], null, ['44', 10], null, ['44', 5], null, null, ['44', 50], ['44', 20], ['44', 30], ['95', 100], ['95', 100]];
const people = LAST.map((l, i) => ({ contractId: '00000000-0000-4000-8000-' + String(i + 1).padStart(12, '0'), legajo: String(1200 + i * 7), agreementCode: '1',
  days: 20, completeDays: i === 13 || i === 17 ? 0 : 20, spanSeconds: H(120 + above[i]), aboveSeconds: H(above[i]), previous: prev[i] && { concept: prev[i][0], percent: prev[i][1] } }));
const sent = [], batches = [];
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), json = v => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(v)); };
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<!doctype html><html lang="es"><meta charset="utf-8"><link rel="stylesheet" href="/assets/municontrol-enterprise.css"><link rel="stylesheet" href="/assets/attendance-dedication.css"><body><main style="padding:16px 400px 16px 16px;max-width:1440px"><div class="page-head"></div></main><script type="module" src="/assets/attendance-dedication-panel.js"></script></body></html>'); }
  if (url.pathname.startsWith('/assets/')) { const f = path.join(root, url.pathname); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8' }); return res.end(fs.readFileSync(f)); }
  if (req.method === 'GET' && url.pathname === '/api/internal-attendance-dedication') return json({ ok: true, data: { history: { version: 'attendance-dedication.v1', period: url.searchParams.get('period'), basisMonth: '2026-11', rule: {}, people: people.map(p => ({ ...p, previous: null })), payrollCalculated: false, payrollPosted: false },
    state: { version: 'attendance-dedication-state.v1', period: url.searchParams.get('period'), basisMonth: '2026-11', batches, fixed: [], canDecide: true, canTake: false,
      grhPrevious: people.filter(p => p.previous).map(p => ({ contractId: p.contractId, legajo: p.legajo, agreementCode: '1', concept: p.previous.concept, percent: p.previous.percent })) } } });
  if (url.pathname === '/api/internal-data') return json({ ok: true, rows: people.map((p, i) => ({ contractId: p.contractId, legajo: p.legajo, name: LAST[i] + ' ' + FIRST[i] })) });
  if (url.searchParams.get('resource') === 'bootstrap') return json({ ok: true, data: { subjects: people.map(p => ({ contractId: p.contractId, legajo: p.legajo, identityToken: 'a'.repeat(64) })) } });
  if (req.method === 'POST') { let raw = ''; for await (const c of req) raw += c; const b = JSON.parse(raw); sent.push(b);
    if (b.command === 'submit') { batches.unshift({ batchId: '11111111-1111-4111-8111-111111111111', period: b.period, people: b.rows.length, changes: 0, state: 'submitted', createdAt: new Date().toISOString(), createdBy: 'hugo@junin.gob.ar', events: [{ state: 'submitted', at: new Date().toISOString(), by: 'hugo@junin.gob.ar', note: null }], rows: b.rows }); return json({ ok: true, data: { batchId: batches[0].batchId, people: b.rows.length, state: 'submitted' } }); }
    if (b.command === 'withdraw') { batches[0].state = 'withdrawn'; return json({ ok: true, data: { state: 'withdrawn' } }); }
    return json({ ok: false }); }
  res.writeHead(404); res.end();
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch(manualLaunchOptions());
const captured = [];
try {
  const page = await browser.newPage({ viewport: { width: 1420, height: 900 }, deviceScaleFactor: 2, locale: 'es-AR' });
  await page.goto('http://127.0.0.1:' + server.address().port + '/'); await manualStyles(page, root);
  await page.locator('#attendanceDedication').waitFor();
  const { mark, shot } = manualCapture(page, shots, '#attendanceDedication');
  await page.locator('[data-ad-period]').fill('2026-12');
  await mark([{ sel: '[data-ad-period]', n: 1, text: 'El mes que se va a liquidar' }, { sel: '[data-ad-load]', n: 2, text: 'Calcular propuesta: usa las marcas del mes anterior' }]);
  await shot('d01-mes'); captured.push('d01-mes');
  await page.locator('[data-ad-load]').click(); await page.locator('[data-ad-body] tr').first().waitFor();
  await mark([{ sel: '[data-ad-kpis]', n: 1, text: 'El resumen del mes: cuántos Full Time, cuántos con Mayor dedicación y cuántos cambian' }]);
  await shot('d02-resumen'); captured.push('d02-resumen');
  await mark([{ sel: '[data-ad-body] tr:nth-child(4) td:nth-child(3)', n: 1, text: 'Horas por encima de 6 por día, sumadas en el mes' }, { sel: '[data-ad-body] tr:nth-child(4) td:nth-child(4)', n: 2, text: 'Lo que cobró el mes anterior (en GRH o en MuniControl)' }, { sel: '[data-ad-body] tr:nth-child(4) td:nth-child(5)', n: 3, text: 'Lo que propone el sistema con la escala: 6 h = 5 %' }]);
  await shot('d03-fila'); captured.push('d03-fila');
  await page.locator('[data-ad-body] tr:nth-child(4) select').selectOption('previous');
  await mark([{ sel: '[data-ad-body] tr:nth-child(4) select', n: 1, text: 'Tu decisión: aceptar, dejar igual al mes anterior, otro porcentaje, Full Time o «No corresponde»' }]);
  await shot('d04-decision'); captured.push('d04-decision');
  await page.locator('[data-ad-filter=nomarks]').click();
  await mark([{ sel: '[data-ad-filter=nomarks]', n: 1, text: 'Sin marcas: personas que no ficharon. Decidí si mantienen lo del mes anterior' }, { sel: '[data-ad-bulk=previous]', n: 2, text: 'Un clic deja a todos como el mes anterior' }]);
  await shot('d05-sin-marcas'); captured.push('d05-sin-marcas');
  await page.locator('[data-ad-filter=all]').click();
  await page.locator('[data-ad-search]').fill('romero');
  await mark([{ sel: '[data-ad-search]', n: 1, text: 'Buscá por apellido o legajo' }]);
  await shot('d06-buscar'); captured.push('d06-buscar');
  await page.locator('[data-ad-search]').fill('');
  await page.locator('[data-ad-body] tr:nth-child(1) .ad-fix input').check();
  await mark([{ sel: '[data-ad-body] tr:nth-child(1) .ad-fix', n: 1, text: 'Fijo: el mes que viene se propone igual, sin volver a decidirlo' }, { sel: '[data-ad-bulk=fix]', n: 2, text: 'O dejá fijo todo lo elegido de una vez' }]);
  await shot('d07-fijo'); captured.push('d07-fijo');
  await mark([{ sel: '[data-ad-send-text]', n: 1, text: 'El resumen de lo que se envía' }, { sel: '[data-ad-submit]', n: 2, text: 'Enviar a Liquidación: Noelia lo carga y lo aprueba' }]);
  await shot('d08-enviar'); captured.push('d08-enviar');
  await page.locator('[data-ad-submit]').click(); await page.waitForFunction(() => /Listo/.test(document.querySelector('[data-ad-status]').textContent));
  await page.locator('[data-ad-batch] button').waitFor();
  await mark([{ sel: '[data-ad-batch]', n: 1, text: 'Quedó enviado. Mientras Liquidación no lo tome, lo podés retirar para corregir' }]);
  await shot('d09-enviado'); captured.push('d09-enviado');
  await page.locator('[data-ad-batch] button').click(); await page.waitForFunction(() => /retirado/.test(document.querySelector('[data-ad-status]').textContent));
  if (await page.locator('[data-ad-submit]').isDisabled()) throw Error('Después de retirar se debe poder volver a enviar');
  fs.writeFileSync(path.join(shots, 'capturas-dedicacion.json'), JSON.stringify({ captured, sent: sent.length, synthetic: true }, null, 2));
  console.log(JSON.stringify({ ok: true, captured, sent: sent.length }));
} finally { await browser.close(); server.close(); }

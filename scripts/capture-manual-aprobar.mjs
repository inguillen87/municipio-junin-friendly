#!/usr/bin/env node
// Capturas del manual: la bandeja «Pendientes de aprobación» con pendientes de ejemplo (nada real).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { manualCapture, manualLaunchOptions, manualStyles } from './lib/manual-capture.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(process.argv.find(a => a.startsWith('--dir='))?.slice(6) ?? 'verification/manual');
fs.mkdirSync(shots, { recursive: true });
const hace = d => new Date(Date.now() - d * 86400000).toISOString();
const caps = ['workforce.employee.read', 'payroll.parameter.read', 'payroll.novelty.read', 'payroll.novelty.nominal.read', 'payroll.novelty.approve', 'employee.record.approve', 'actions.read'];
const data = {
  '/api/internal-auth': { ok: true, authenticated: true, sessionVersion: 2, expiresAt: new Date(Date.now() + 3600e3).toISOString(), user: { id: 'u1', email: 'aprobador@ejemplo.gob.ar' }, access: { context: 'tenant', tenant: { id: '00000000-0000-4000-8000-000000000001', roleKey: 'APROBADOR' }, tenantCapabilities: caps } },
  '/api/internal-own-payroll-novelties': { ok: true, data: { permissions: { canPrepare: true, canApprove: true }, batches: [
    { id: '11111111-1111-4111-8111-111111111111', status: 'submitted', periodMonth: '2026-12-01', payrollType: 'monthly', rowCount: 312 },
    { id: '22222222-2222-4222-8222-222222222222', status: 'submitted', periodMonth: '2026-12-01', payrollType: 'monthly', rowCount: 451 } ] } },
  '/api/internal-own-payroll-program': { ok: true, data: { proposals: [{ status: 'pending', canReview: true, authorLabel: 'Liquidación', createdAt: hace(1), reason: 'Regla del adicional por título para Planta Permanente' }] } },
  '/api/internal-payroll-fixed-novelties': { ok: true, data: { rows: [{ pending: { canReview: true, proposedAt: hace(0), operation: 'set', values: { conceptSourceId: '607' } }, subject: { legajo: '1452' } }, { pending: { canReview: true, proposedAt: hace(2), operation: 'annul', values: { conceptSourceId: '650' } }, subject: { legajo: '2210' } }] } },
};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<!doctype html><html lang="es"><meta charset="utf-8"><link rel="stylesheet" href="/assets/municontrol-enterprise.css"><body><main style="padding:16px 400px 16px 16px;max-width:1440px"><section id="host"></section></main><script type="module">import {mountApprovalsInbox} from "/assets/approvals-inbox.js";mountApprovalsInbox(document.getElementById("host"));</script></body></html>'); }
  if (url.pathname.startsWith('/assets/')) { const f = path.join(root, url.pathname); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8' }); return res.end(fs.readFileSync(f)); }
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data[url.pathname] ?? { ok: true, data: { proposals: [], rows: [], batches: [] } }));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch(manualLaunchOptions());
const captured = [];
try {
  const page = await browser.newPage({ viewport: { width: 1420, height: 900 }, deviceScaleFactor: 2, locale: 'es-AR' });
  await page.goto('http://127.0.0.1:' + server.address().port + '/'); await manualStyles(page, root);
  await page.locator('.mc-approval-card.is-waiting').first().waitFor({ timeout: 30000 }); await page.waitForTimeout(800);
  const { mark, shot } = manualCapture(page, shots, '#host');
  await mark([{ sel: '.mc-approval-card.is-waiting', n: 1, text: 'Cada tarjeta es un tipo de pendiente, con su cantidad' }, { sel: '[data-approvals-refresh]', n: 2, text: 'Actualizar vuelve a mirar todo' }]);
  await shot('a01-bandeja'); captured.push('a01-bandeja');
  await mark([{ sel: '.mc-approval-card.is-waiting .mc-approval-items', n: 1, text: 'Lo más reciente de ese tipo: mes, tipo y cantidad de filas' }, { sel: '.mc-approval-card.is-waiting .mc-approval-link', n: 2, text: 'Revisar abre la pantalla donde se aprueba o se rechaza' }]);
  await shot('a02-tarjeta'); captured.push('a02-tarjeta');
  fs.writeFileSync(path.join(shots, 'capturas-aprobar.json'), JSON.stringify({ captured, synthetic: true }, null, 2));
  console.log(JSON.stringify({ ok: true, captured }));
} finally { await browser.close(); server.close(); }

// Captura del manual: en Novedades, la Mayor dedicación que manda Personal (datos sintéticos, servidor local).
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { manualCapture, manualLaunchOptions, manualStyles } from './lib/manual-capture.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(process.argv.find(a => a.startsWith('--dir='))?.slice(6) ?? 'verification/manual'); fs.mkdirSync(shots, { recursive: true });
const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + 1); const next = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const rows = Array.from({ length: 24 }, (_, i) => ({ contractId: '00000000-0000-4000-8000-' + String(i + 1).padStart(12, '0'), legajo: String(1200 + i * 7), agreementCode: '1',
  decision: 'accept', concept: i < 7 ? '95' : i < 20 ? '44' : null, percent: i < 7 ? 100 : i < 20 ? 5 * (2 + i % 12) : null, fixed: i % 5 === 0, note: null }));
const batch = { batchId: '11111111-1111-4111-8111-111111111111', period: next, people: rows.length, changes: 6, state: 'submitted', createdAt: new Date().toISOString(), createdBy: 'hugo@junin.gob.ar',
  events: [{ state: 'submitted', at: new Date(Date.now() - 3 * 3600e3).toISOString(), by: 'hugo@junin.gob.ar', note: null }], rows };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), json = v => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(v)); };
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<!doctype html><html lang="es"><meta charset="utf-8"><link rel="stylesheet" href="/assets/municontrol-enterprise.css"><link rel="stylesheet" href="/assets/dedication-inbox.css"><body><main style="padding:40px 400px 16px 16px;max-width:1440px"><h1 style="margin:0 0 20px">Cargar novedades de nómina</h1><section id="ownNativeBulkNovelties" style="min-height:200px;border:1px dashed #c9d5d1;border-radius:14px;padding:16px;color:#5d6f78">Carga de novedades</section></main><script type="module" src="/assets/dedication-inbox.js"></script></body></html>'); }
  if (url.pathname.startsWith('/assets/')) { const f = path.join(root, url.pathname); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8' }); return res.end(fs.readFileSync(f)); }
  if (url.pathname === '/api/internal-attendance-dedication') return json({ ok: true, data: { state: { version: 'attendance-dedication-state.v1', period: url.searchParams.get('period'), batches: url.searchParams.get('period') === next ? [batch] : [], fixed: [], grhPrevious: [], canDecide: false, canTake: true } } });
  res.writeHead(404); res.end();
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch(manualLaunchOptions());
try {
  const page = await browser.newPage({ viewport: { width: 1420, height: 900 }, deviceScaleFactor: 2, locale: 'es-AR' });
  await page.goto('http://127.0.0.1:' + server.address().port + '/'); await manualStyles(page, root);
  await page.locator('.di-card').waitFor();
  const { mark, shot } = manualCapture(page, shots, '#dedicationInbox');
  await mark([{ sel: '.di-head', n: 1, text: 'Qué mes es y quién lo mandó' }, { sel: '.di-actions .primary', n: 2, text: 'Cargar: arma el lote de novedades y lo manda a la aprobación de siempre' }, { sel: '.di-actions .button:not(.primary)', n: 3, text: 'Devolver: le escribís a Personal qué corregir' }]);
  await shot('n01-bandeja');
  console.log(JSON.stringify({ ok: true, captured: ['n01-bandeja'] }));
} finally { await browser.close(); server.close(); }

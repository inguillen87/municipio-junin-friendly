// Capturas del manual para todo el personal: entrar y activar la cuenta. Páginas publicadas, sin datos ni sesión.
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { manualCapture, manualLaunchOptions } from './lib/manual-capture.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const shots = path.resolve(process.argv.find(a => a.startsWith('--dir='))?.slice(6) ?? 'verification/manual'); fs.mkdirSync(shots, { recursive: true });
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/json' };
const server = http.createServer((q, r) => { const u = new URL(q.url, 'http://x');
  if (u.pathname.startsWith('/api/')) { r.writeHead(401, { 'Content-Type': 'application/json' }); return r.end('{"ok":false}'); }
  const f = path.join(root, u.pathname); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] ?? 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch(manualLaunchOptions()), captured = [];
try {
  const page = await browser.newPage({ viewport: { width: 1420, height: 900 }, deviceScaleFactor: 2, locale: 'es-AR' });
  const base = 'http://127.0.0.1:' + server.address().port;
  const host = async () => page.addStyleTag({ content: 'html{background:#eef2f1}body{max-width:1010px!important;margin:0!important;box-sizing:border-box;overflow-x:hidden}' });
  await page.goto(base + '/login.html'); await page.waitForTimeout(800); await host();
  let cap = manualCapture(page, shots, 'body');
  await page.locator('#emailInput').fill('apellido.nombre@junin.gob.ar');
  await cap.mark([{ sel: '#emailInput', n: 1, text: 'Tu correo del municipio' }, { sel: '#btnLogin', n: 2, text: 'Escribí tu contraseña y entrá' }]);
  await cap.shot('e01-entrar'); captured.push('e01-entrar');
  await page.goto(base + '/activar-cuenta.html'); await page.waitForTimeout(800); await host();
  cap = manualCapture(page, shots, 'body');
  await cap.mark([{ sel: '#invitationCode', n: 1, text: 'El código que te dieron, escrito a mano' }, { sel: '#verifyCodeButton', n: 2, text: 'Después elegís tu contraseña y listo' }]);
  await cap.shot('e02-activar'); captured.push('e02-activar');
  console.log(JSON.stringify({ ok: true, captured }));
} finally { await browser.close(); server.close(); }

#!/usr/bin/env node
// Capturas del manual de funcionarios: «Sueldos y asistencia, mes a mes» con totales de ejemplo (no son del municipio).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { manualCapture, manualLaunchOptions } from './lib/manual-capture.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(process.argv.find(a => a.startsWith('--dir='))?.slice(6) ?? 'verification/manual');
fs.mkdirSync(shots, { recursive: true });
const months = []; for (let i = 17; i >= 0; i--) { const d = new Date(Date.UTC(2026, 10 - i, 15)); months.push(d.toISOString().slice(0, 7)); }
const agreements = { '6': [290, 1.0], '1': [80, 1.8], '4': [160, 0.7], '5': [165, 0.8], '13': [55, 0.4], '12': [43, 0.4], '2': [23, 3.2], '11': [12, 1.1], '7': [9, 2.4], '14': [8, 0.5] };
const payroll = [];
const wobble = i => 1 + 0.035 * Math.sin(i * 1.7) + (i % 4 === 2 ? 0.05 : 0);
months.forEach((m, i) => { const infl = (1 + i * 0.024) * wobble(i);
  for (const [a, [people, f]] of Object.entries(agreements)) {
    if (m === '2026-11' && !['1', '4', '6'].includes(a)) continue;
    const net = Math.round(people * f * 820000 * infl);
    payroll.push({ period: m, kind: 'M', agreement: a, people: people + (i % 3) - 1, gross: String(net * 1.42), deduction: String(net * 0.42), net: String(net), employer: String(net * 0.24), origin: m === '2026-11' ? 'MuniControl' : 'GRH' });
    if (m.endsWith('-06') || m.endsWith('-12')) payroll.push({ period: m, kind: 'S', agreement: a, people, gross: String(net * 0.7), deduction: String(net * 0.2), net: String(net * 0.5), employer: '0', origin: 'GRH' });
    if (/-0[1-3]$/.test(m)) payroll.push({ period: m, kind: 'V', agreement: a, people: Math.round(people * 0.6), gross: String(net * 0.2), deduction: '0', net: String(net * 0.13), employer: '0', origin: 'GRH' });
  } });
const sites = ['Edificio Nuevo', 'Edificio Viejo', 'Galpón Municipal', 'Compras y Suministros', 'Delegación La Colonia', 'Polideportivo La Colonia'];

// «Personal y asistencia hoy», datos de ejemplo con la misma forma que la función 275.
const today = new Date(Date.UTC(2026, 10, 30)), iso = d => d.toISOString().slice(0, 10);
const workforce = { version: 'workforce-analytics.v1', generatedAt: new Date().toISOString(), today: iso(today), active: 881,
  byAgreement: [['6', 299], ['5', 167], ['4', 163], ['1', 82], ['13', 56], ['12', 44], ['2', 23], ['11', 13], ['10', 12], ['7', 10], ['Otros', 12]].map(([label, value]) => ({ label, value })),
  bySector: [['Obrero', 218], ['Temporarios', 161], ['Administrativo', 158], ['Docentes Jardines Maternales', 59], ['Hs. Catedras Cultura', 56], ['Hs. Catedras Deportes', 44], ['Funcionarios', 23], ['Otros', 162]].map(([label, value]) => ({ label, value })),
  byOrganization: [['Servicios Públicos', 96], ['Obras Públicas', 71], ['Jardines Maternales', 59], ['Cultura', 56], ['Deportes', 44], ['Hacienda', 38], ['Desarrollo Social', 34], ['Intendencia', 27], ['Tránsito', 22], ['Salud', 19], ['Otros', 415]].map(([label, value]) => ({ label, value })),
  bySex: [{ label: 'Hombres', value: 503 }, { label: 'Mujeres', value: 378 }],
  byAge: [['Menos de 30', 96], ['30 a 39', 214], ['40 a 49', 262], ['50 a 59', 211], ['60 o más', 98]].map(([label, value]) => ({ label, value })),
  bySeniority: [['Menos de 2 años', 121], ['2 a 5', 168], ['5 a 10', 207], ['10 a 20', 251], ['20 o más', 134]].map(([label, value]) => ({ label, value })),
  movements: Array.from({ length: 24 }, (_, i) => { const d = new Date(Date.UTC(2024, 11 + i, 1)); return { period: d.toISOString().slice(0, 7), hires: 3 + ((i * 7) % 11) + (i === 17 ? 22 : 0), exits: 2 + ((i * 5) % 9) }; }),
  daily: Array.from({ length: 120 }, (_, i) => { const d = new Date(today - (120 - i) * 864e5), w = d.getUTCDay(), off = w === 0 || w === 6, early = i < 30;
    return { day: iso(d), marks: off ? 40 + (i % 7) * 3 : Math.round((early ? 240 : 560) + 40 * Math.sin(i)), people: off ? 18 + (i % 5) : Math.round((early ? 120 : 285) + 18 * Math.sin(i * 1.3)), sites: off ? 2 : 5 }; }),
  entryHours: [[5, 22], [6, 1480], [7, 2930], [8, 1210], [9, 340], [10, 120], [13, 210], [14, 390], [15, 160], [16, 60]].map(([hour, people]) => ({ hour, people })),
  weekHour: [1, 2, 3, 4, 5, 6, 7].flatMap(w => Array.from({ length: 17 }, (_, k) => { const h = k + 5, workday = w <= 5;
    const v = workday ? Math.round(900 * Math.exp(-((h - 7) ** 2) / 1.2) + 820 * Math.exp(-((h - 14) ** 2) / 1.5) + 40) : Math.round(60 * Math.exp(-((h - 8) ** 2) / 4)); return { weekday: w, hour: h, marks: v }; })),
  clockCoverage: [['6', 182], ['5', 34], ['4', 41], ['1', 63], ['2', 14], ['Otros', 18]].map(([label, value]) => ({ label, value })) };
const attendance = months.slice(-9).flatMap((m, i) => sites.map((s, j) => ({ period: m, site: s, marks: (j >= 3 && i >= 7) || (j === 4 && i < 2) ? 0 : Math.round((2600 - j * 380) * (0.7 + 0.08 * Math.sin(i + j))), people: 40 + j }))).filter(a => a.marks > 0);
const now = Date.now(), clocks = sites.map((s, j) => ({ site: s, lastMark: j === 0 ? new Date(now - 3600e3).toISOString() : j < 3 ? new Date(now - 18 * 86400e3).toISOString() : new Date(now - 55 * 86400e3).toISOString() }));
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<!doctype html><html lang="es"><meta charset="utf-8"><link rel="stylesheet" href="/assets/payroll-analytics.css"><body style="margin:0;background:#f3f6f5;font-family:Inter,system-ui,sans-serif"><main style="padding:16px 400px 16px 16px;max-width:1440px"><div class="executive-focus"></div></main><script type="module" src="/assets/payroll-analytics-page.js"></script><script type="module" src="/assets/workforce-analytics-page.js"></script></body></html>'); }
  if (url.pathname.startsWith('/assets/')) { const f = [path.join(root, 'public', url.pathname), path.join(root, url.pathname)].find(x => fs.existsSync(x)); if (!f) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript; charset=utf-8' : f.endsWith('.css') ? 'text/css; charset=utf-8' : 'application/octet-stream' }); return res.end(fs.readFileSync(f)); }
  if (url.pathname === '/api/internal-workforce-analytics') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: true, data: workforce })); }
  if (url.pathname === '/api/internal-payroll-analytics') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ ok: true, data: { version: 'payroll-analytics.v1', payroll, attendance, clocks } })); }
  res.writeHead(404); res.end();
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch(manualLaunchOptions());
const captured = [];
try {
  const page = await browser.newPage({ viewport: { width: 1420, height: 900 }, deviceScaleFactor: 2, locale: 'es-AR' });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:' + server.address().port + '/');
  await page.locator('#payrollAnalytics canvas').first().waitFor({ timeout: 30000 }); await page.waitForTimeout(1500);
  const { mark, shot } = manualCapture(page, shots, '#payrollAnalytics');
  await mark([{ sel: '[data-pa-kpis]', n: 1, text: 'El último mes completo: neto, costo total, personas y promedio, con la variación' }, { sel: '.pa-progress', n: 2, text: 'El mes en curso: cuántos convenios ya se cerraron y cuáles faltan' }]);
  await shot('f01-indicadores'); captured.push('f01-indicadores');
  await mark([{ sel: '[data-pa-chart="trend"]', n: 1, text: 'Un total por mes. El más oscuro es el último mes completo; el punteado, el mes en curso. Pasá el mouse para ver cada convenio' }]);
  await shot('f02-evolucion'); captured.push('f02-evolucion');
  await mark([{ sel: '[data-pa-chart="agr"]', n: 1, text: 'Cuánto se lleva cada convenio en el último mes' }, { sel: '[data-pa-chart="kinds"]', n: 2, text: 'Aguinaldo, vacaciones y otras liquidaciones del último año' }]);
  await shot('f03-convenios'); captured.push('f03-convenios');
  await mark([{ sel: '[data-pa-chart="marks"]', n: 1, text: 'Cada fila es un reloj: un hueco es un mes en que no envió marcas' }, { sel: '[data-pa-clocks]', n: 2, text: 'Qué relojes están al día y cuáles dejaron de enviar' }]);
  await shot('f04-relojes'); captured.push('f04-relojes');
  await page.locator('#workforceAnalytics canvas').first().waitFor();
  await page.waitForTimeout(900);
  const wf = manualCapture(page, shots, '#workforceAnalytics');
  await wf.mark([{ sel: '[data-wa-kpis]', n: 1, text: 'El plantel de hoy, las altas y bajas del año y cuántos ficharon el último día hábil' }, { sel: '[data-wa-chart="daily"]', n: 2, text: 'Personas que ficharon cada día: una caída muestra un reloj sin red o un feriado' }]);
  await wf.shot('f05-personal'); captured.push('f05-personal');
  await wf.mark([{ sel: '[data-wa-chart="agr"]', n: 1, text: 'De cada convenio, cuántos están activos y cuántos usan el reloj' }, { sel: '[data-wa-chart="entry"]', n: 2, text: 'A qué hora empieza la jornada' }]);
  await wf.shot('f06-convenios-relojes'); captured.push('f06-convenios-relojes');
  await wf.mark([{ sel: '[data-wa-chart="moves"]', n: 1, text: 'Altas y bajas de cada mes' }, { sel: '[data-wa-chart="week"]', n: 2, text: 'En qué días y horas se ficha' }]);
  await wf.shot('f07-movimientos'); captured.push('f07-movimientos');
  if (errors.length) throw Error(errors.join(' | '));
  console.log(JSON.stringify({ ok: true, captured }));
} finally { await browser.close(); server.close(); }

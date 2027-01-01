// Ayudas compartidas por las escenas del manual (no es una escena: empieza con «_»).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../../lib/manual-lab.mjs';
// Los estilos de la pantalla de Liquidaciones, para los laboratorios que montan sólo un módulo.
export async function estilosNomina(page, extra = '') {
  for (const css of [...fs.readFileSync(path.join(ROOT, 'nomina-control.html'), 'utf8').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1])) await page.addStyleTag({ content: css });
  await page.addStyleTag({ content: 'body{background:#f3f6f5!important;font-family:Inter,system-ui,sans-serif}' + extra });
}
// Hace lento un pedido para que se vea la barra de progreso (sólo en el ensayo).
export async function lento(page, pattern, ms = 900, method = 'POST') {
  await page.route(pattern, async route => { if (route.request().method() === method) await new Promise(r => setTimeout(r, ms)); return route.fallback(); });
}
// Totales guardados de cada corrida (lectura que el laboratorio de liquidar no trae): importes de ejemplo por persona.
export async function totalesDeEjemplo(page, origin) {
  await page.route('**/api/internal-own-payroll-run?*', async route => {
    const u = new URL(route.request().url()); if (route.request().method() !== 'GET') return route.fallback();
    const read = async p => (await (await route.fetch({ url: origin + p })).json()).data;
    if (u.searchParams.get('resource') === 'bootstrap' && u.searchParams.get('contractVersion') === '2') { const b = await read('/api/internal-own-payroll-liquidation?resource=bootstrap'); return route.fulfill({ json: { ok: true, data: { runs: (b.runs || []).map(r => ({ id: r.id, key: 'k-' + r.id })) } } }); }
    if (u.searchParams.get('resource') === 'attempt') { const id = u.searchParams.get('key').slice(2); const s = await read('/api/internal-own-payroll-liquidation?resource=states&id=' + id);
      const totals = (s.employees || []).map((e, i) => { const g = 612345 + (i * 7919) % 400000, dd = Math.round(g * 0.17); return { contractId: e.contractId, gross: (g / 100).toFixed(2), deduction: (dd / 100).toFixed(2), net: ((g - dd) / 100).toFixed(2) }; });
      return route.fulfill({ json: { ok: true, data: { saved: { result: { employeeTotals: totals } } } } }); }
    return route.fallback();
  });
}
// Hoja de estilo general de MuniControl para los laboratorios que montan sólo un panel.
export async function estiloGeneral(page, extra = '') {
  await page.addStyleTag({ url: '/assets/municontrol-enterprise.css' }).catch(() => {});
  await page.addStyleTag({ content: 'body{background:#f3f6f5;font-family:Inter,system-ui,sans-serif;color:#1d2b28}main{max-width:1080px;margin:0 auto;padding:18px}main>p:first-child{display:none}' + extra });
}
// Respuestas de ejemplo comunes para la aplicación real (laboratorio sin verificador): lo que no está acá responde 404
// «No disponible en el ejemplo», y las pantallas lo muestran como tal.
export function apiBase({ u, method }) {
  const p = u.pathname, r = u.searchParams.get('resource');
  if (method !== 'GET') return undefined;
  if (p === '/api/internal-data' && r === 'payrollControl') return { ok: true, status: 'ready', sourcePolicy: { label: 'Ejemplo' }, latestClosed: { month: '2026-10', contracts: 292, closureStatus: 'closed', arithmeticReconciled: true, executivePublishable: true, grossPayable: 291029.1, employeeWithholdings: 58214.55, netPayable: 232814.55, employerCostProxy: 291029.1, employerContributions: 0, arithmeticDifference: 0, roundingTolerance: 0.01 }, currentOpen: { month: '2026-11', contracts: 292, closureStatus: 'open' }, runs: [], quality: {}, limitations: [] };
  if (p === '/api/internal-payroll-novelties') return { ok: true, principal: { email: 'liquidaciones@ensayo.example', membershipId: '00000000-0000-4000-8000-000000000001', tenantId: '00000000-0000-4000-8000-000000000002', certifiedBindingId: '00000000-0000-4000-8000-000000000004', capabilities: ['payroll.novelty.prepare', 'payroll.novelty.read', 'payroll.novelty.nominal.read', 'payroll.novelty.approve'] },
    feature: { contractVersion: 'payroll-novelty-batch.v2', approvalEffect: 'export_only' }, limits: { contractVersion: 'payroll-novelty-batch.v2', sourceModes: ['individual', 'bulk'], native: { maxRows: 1, sourceModes: ['individual'], payrollTypes: ['monthly'] }, approvalEffect: 'export_only', grhMutation: false, payrollCalculated: false, payrollPosted: false, maxRows: 500, payrollTypes: ['monthly', 'first_fortnight', 'sac', 'vacation', 'supplementary', 'final', 'other'] }, batches: [] };
  if (p === '/api/internal-own-payroll-novelties' && r === 'bootstrap') return { ok: true, data: { version: 'own-payroll-novelty-bootstrap.v1', complete: true, subjects: [], batches: [], permissions: { canPrepare: true, canApprove: false } } };
  if (p === '/api/internal-payroll-fixed-novelties') return { ok: true, data: { rows: [] } };
  if (p === '/api/internal-attendance-daily-notice') return { ok: true, data: { notices: [] } };
  return undefined;
}

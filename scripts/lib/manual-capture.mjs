// Herramientas para las capturas del manual: señales numeradas con su frase al costado y recorte alrededor de lo
// señalado. Las usan los scripts capture-manual-*.mjs con servidores simulados y personas de ejemplo.
import fs from 'node:fs';
import path from 'node:path';
export function manualCapture(page, shots, hostSel = '#host') {
  async function mark(items) {
  await page.evaluate(({ items, hostSel }) => {
    document.querySelectorAll('.mm-mark').forEach(n => n.remove()); document.activeElement?.blur?.(); getSelection()?.removeAllRanges();
    const gutter = document.querySelector(hostSel).getBoundingClientRect().right + scrollX + 28; let lastBottom = -Infinity;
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
  }, { items, hostSel });
}
  async function shot(name) {
  await page.waitForTimeout(250);
  // Recorte alrededor de lo señalado (o de la tarjeta entera si no hay señales), sin pasar de 1100 px de alto.
  const host = await page.locator(hostSel).boundingBox();
  const marks = await page.evaluate(() => [...document.querySelectorAll('.mm-mark')].map(n => { const r = n.getBoundingClientRect(); return [r.top + scrollY, r.bottom + scrollY]; }));
  let top = host.y - 12, bottom = host.y + host.height + 28;
  if (marks.length) { top = Math.max(host.y - 12, Math.min(...marks.map(m => m[0])) - 220); bottom = Math.max(...marks.map(m => m[1])) + 220; }
  if (bottom - top > 1100) bottom = top + 1100;
  await page.screenshot({ path: path.join(shots, name + '.png'), clip: { x: 0, y: Math.max(0, top), width: 1420, height: bottom - top }, fullPage: true });
}
  return { mark, shot };
}
export const manualLaunchOptions = () => ({ args: ['--lang=es-AR'], env: { ...process.env, LANG: 'es_AR.UTF-8', LANGUAGE: 'es_AR:es' }, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
export async function manualStyles(page, root, extra = '') {
  for (const css of [...fs.readFileSync(path.join(root, 'nomina-control.html'), 'utf8').matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(m => m[1])) await page.addStyleTag({ content: css });
  await page.addStyleTag({ content: 'body{background:#f3f6f5!important}' + extra });
}

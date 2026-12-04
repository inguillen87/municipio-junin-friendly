// Recibo oficial con firma: una persona propone la firma (imagen y cargo) y otra la aprueba.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { syntheticSignatureJpeg } from '../../../tests/fixtures/own-receipt-signature-synthetic.js';
export const meta = { id: 'firma-recibo', title: 'Recibo oficial con firma', role: 'Liquidación', video: false, script: 'scripts/verify-own-receipt-signature-browser.mjs' };
export async function run(d) {
  const { page } = d; const $ = k => page.locator('[data-signature-' + k + ']'); const idle = () => page.waitForFunction(() => document.querySelector('[data-signature]')?.getAttribute('aria-busy') === 'false');
  const jpg = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'manual-firma-')), 'firma-ejemplo.jpg'); fs.writeFileSync(jpg, syntheticSignatureJpeg());
  await d.goto('/qa.html', { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ url: '/assets/municontrol-enterprise.css' }).catch(() => {}); await page.addStyleTag({ content: 'body{background:#f3f6f5;font-family:Inter,system-ui,sans-serif;margin:0}main{max-width:1000px;margin:0 auto;padding:18px}' });
  await page.locator('[data-signature] summary').click(); await page.waitForFunction(() => /vigente/.test(document.querySelector('[data-signature-status]')?.textContent ?? ''));
  await d.step('Sin firma, los recibos salen como copia', '', async () => {
    await d.figure('sin-firma', [{ at: $('current'), text: 'Sin firma vigente, los recibos salen como copia.' }], { clip: ['[data-signature]'], pad: 8 });
  });
  await d.step('Proponé la firma', '', async () => {
    await $('name').fill('Persona Firmante de Ejemplo'); await $('role').fill('Director de Recursos Humanos (ejemplo)'); await $('file').setInputFiles(jpg);
    const r = $('reason'); if (!(await r.inputValue().catch(() => 'x'))) await r.fill('Firma de ejemplo para el manual');
    await $('prepare').click(); await idle();
    await d.figure('vista', [{ at: $('name'), text: 'Nombre y cargo como se imprimen.' }, { at: $('image'), text: 'La imagen de la firma, ya convertida.' }, { at: $('review-text'), text: 'Así se imprimirá en el recibo.' }], { clip: ['[data-signature]'], pad: 8, full: true });
    await $('confirm').check(); await $('send').click(); await page.waitForFunction(() => /propuesta pendiente de revisión/.test(document.querySelector('[data-signature-status]')?.textContent ?? ''));
    await d.figure('pendiente', [{ at: $('status'), text: 'Queda pendiente: la aprueba otra persona.' }], { clip: [$('status')], pad: 30 });
  });
}

// Pase a GAF: los tres archivos desde la imputación aprobada.
export const meta = { id: 'gaf', title: 'Pase a GAF', role: 'Contaduría', video: false, script: 'scripts/verify-own-gaf-export-browser.mjs' };
import { imputationWorkspaceFixture } from '../../../tests/fixtures/own-payroll-imputation-synthetic.js';
export async function run(d) {
  const { page } = d; const $ = k => page.locator('.own-imputation [data-imputation-' + k + ']'), g = k => page.locator('.own-imputation [data-gaf-' + k + ']');
  const idle = () => page.waitForFunction(() => document.querySelector('.own-imputation')?.getAttribute('aria-busy') === 'false');
  await d.goto('/qa.html', { waitUntil: 'domcontentloaded' }); await idle();
  await page.addStyleTag({ url: '/assets/municontrol-enterprise.css' }).catch(() => {}); await page.addStyleTag({ content: 'body{background:#f3f6f5;font-family:Inter,system-ui,sans-serif;margin:0}main{max-width:1100px;margin:0 auto;padding:18px}' });
  const f = await imputationWorkspaceFixture(31);
  await d.step('Consultá la imputación aprobada', 'Elegí el mes y el tipo y tocá Consultar.', async () => {
    await $('period').fill(f.boot.period); await $('type').selectOption(f.boot.liquidationType);
    await $('consult').click(); await idle();
    const opt = await $('proposal').locator('option').evaluateAll(o => o.map(x => x.value).filter(Boolean)); await $('proposal').selectOption(opt[0]); await $('open').click(); await idle();
    await d.figure('preparar', [{ at: $('export'), text: 'El pase a GAF aparece sólo con una imputación aprobada.' }, { at: g('layout'), text: 'El diseño de los archivos, versionado.' }, { at: g('prepare'), text: 'Preparar los archivos.' }], { clip: [$('export')], pad: 16 });
    await g('prepare').click(); await idle(); await g('summary').waitFor({ timeout: 15000 });
    await d.figure('archivos', [{ at: g('summary'), text: 'Concilia con la imputación aprobada.' }, { at: '[data-gaf-download="insuarte"]', text: 'INSUARTE, INSUTACO e INSULEGA: cada archivo se verifica antes de bajarlo.' }], { clip: [$('export')], pad: 16 });
    await g('compare-box').locator('summary').click();
    await d.figure('cotejo', [{ at: g('reference'), text: 'Opcional: compará con un archivo que ya tenías.' }], { clip: [g('compare-box')], pad: 16 });
  });
}

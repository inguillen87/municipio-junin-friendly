// Estructura con fuente propia: qué viene del archivo de GRH y qué de MuniControl, separado por el corte.
export const meta = { id: 'fuentes-estructura', title: 'Estructura con fuente propia', role: 'Personal', video: false, skip: 0, script: 'scripts/verify-own-sources-browser.mjs' };
export async function run(d) {
  const { page } = d; const panel = page.locator('.own-source[data-screen="structure"]');
  await d.goto('/'); await panel.waitFor({ state: 'attached' }); await panel.locator('.own-source-cutover', { hasText: 'Corte: 01/07/2008.' }).waitFor({ timeout: 45000 });
  await panel.scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
  await d.step('Leé el panel', 'Cada bloque dice de dónde sale.', async () => {
    const items = [{ at: panel.locator('.own-source-cutover'), text: 'El corte: antes, archivo de GRH; desde ahí, MuniControl.' }];
    if (await panel.locator('.own-source-block[data-source="grh_archive"] .own-source-badge').count()) items.push({ at: panel.locator('.own-source-block[data-source="grh_archive"] .own-source-badge'), text: 'Lo que viene del archivo histórico de GRH.' });
    if (await panel.locator('.own-source-block[data-source="municontrol"] .own-source-badge').count()) items.push({ at: panel.locator('.own-source-block[data-source="municontrol"] .own-source-badge'), text: 'Lo que ya se registra en MuniControl.' });
    await d.figure('panel', items, { clip: [panel], pad: 10, full: true });
  });
  await d.mobile('celular', [], { clip: [panel], pad: 0 });
}

// Alertas que avisan solas: pendientes viejos, relojes callados, novedades que vencen y datos faltantes.
export const meta = { id: 'alertas', title: 'Alertas que avisan solas', role: 'Intendencia', video: false, skip: 2, script: 'scripts/verify-mayor-dashboard-browser.mjs' };
export async function run(d) {
  const { page } = d;
  await d.goto('/tablero#alertas'); await page.reload(); await page.waitForFunction(() => /Revisados \d+ circuitos/.test(document.getElementById('mtAlertsStatus').textContent));
  await d.step('Leé las alertas', 'Cada alerta lleva a la pantalla donde se resuelve.', async () => {
    await page.locator('#mtAlertsAll').scrollIntoViewIfNeeded();
    await d.figure('lista', [{ at: '#mtAlertsStatus', text: 'Qué circuitos se revisaron.' }, { at: '#mtAlertsAll a.mt-alert-go >> nth=0', text: 'Ir a resolverla.' }], { clip: ['#mtAlertsStatus', '#mtAlertsAll'], pad: 16 });
    await page.locator('#mtThresholds').scrollIntoViewIfNeeded();
    await d.figure('umbrales', [{ at: 'input[name=pendingDays]', text: 'Desde cuántos días un pendiente es «viejo». Se guarda para todos.' }], { clip: ['#mtThresholds'], pad: 16 });
  });
}

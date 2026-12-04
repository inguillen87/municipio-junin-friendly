// Jurídica: centro de alertas de normas, expedientes, contratos y seguimientos.
export const meta = { id: 'juridica-alertas', title: 'Alertas de Jurídica', role: 'Jurídica y Legislativa', video: false, script: 'scripts/verify-legal-alert-center-browser.mjs' };
export async function run(d) {
  const { page } = d; const app = page.locator('#legalAlertRoot');
  await d.first(); await page.waitForFunction(() => document.querySelector('#legalAlertRoot')?.getAttribute('aria-busy') === 'false' && document.querySelectorAll('.lac-categories button').length === 7, null, { timeout: 30000 });
  await d.step('Leé las alertas', '', async () => {
    await d.figure('centro', [{ at: '.lac-categories', text: 'Por fecha: pasadas, hoy, próximos 7 días, más adelante, sin fecha y cerradas.' }, { at: app.getByRole('button', { name: 'Actualizar alertas', exact: true }), text: 'Actualizar.' }], { clip: [app], pad: 8 });
  });
}

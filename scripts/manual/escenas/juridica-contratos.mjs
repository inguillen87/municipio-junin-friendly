// Jurídica: registrar un contrato con su contraparte, importe y vigencia.
export const meta = { id: 'juridica-contratos', title: 'Contratos', role: 'Jurídica y Legislativa', video: false, skip: 1, script: 'scripts/verify-legal-contracts-browser.mjs' };
export async function run(d) {
  const { page } = d; const app = page.locator('#contractRoot, main').first();
  await d.first(); await page.locator('[name=number]').waitFor();
  await d.step('Registrar el contrato', '', async () => {
    const f = (n, v) => page.locator(`[name=${n}]`).fill(v);
    await f('number', 'C-001'); await f('title', 'Servicio de mantenimiento (ejemplo)'); await f('object', 'Mantenimiento de luminarias de ejemplo');
    await page.locator('.lc-party input').first().fill('Proveedor de Ejemplo SA'); await page.locator('[name=currency]').selectOption('ARS'); await f('amount', '1234.56');
    await f('startDate', '2026-10-01'); await f('endDate', '2026-12-31'); await f('approvalReference', 'Decreto de ejemplo 1/2026'); await f('reason', 'Alta del contrato');
    await d.figure('ficha', [{ at: '[name=number]', text: 'Número y título.' }, { at: '.lc-party input', text: 'Contraparte.' }, { at: '[name=amount]', text: 'Moneda e importe.' }, { at: '[name=startDate]', text: 'Vigencia: desde y hasta.' }], { clip: ['[name=number]', '[name=reason]'], pad: 30 });
    await page.getByRole('button', { name: 'Revisar antes de guardar' }).click(); await page.locator('.lc-review').waitFor();
    await d.figure('revisar', [{ at: page.getByRole('button', { name: 'Confirmar contrato' }), text: 'Revisá el importe y las fechas y confirmá.' }], { clip: ['.lc-review'], pad: 12 });
    await page.getByRole('button', { name: 'Confirmar contrato' }).click(); await page.getByText(/C-001\/2026 ·/).first().waitFor();
    await d.figure('guardado', [{ at: page.getByText(/C-001\/2026 ·/).first(), text: 'Versión 1 del contrato. Editar la ficha y cambiar el estado son pasos separados.' }], { clip: [page.getByText(/C-001\/2026 ·/).first()], pad: 120 });
  });
}

// Jurídica: crear un expediente para un asunto, revisarlo y confirmarlo.
export const meta = { id: 'juridica-expedientes', title: 'Expedientes', role: 'Jurídica y Legislativa', video: false, skip: 1, script: 'scripts/verify-legal-expedients-browser.mjs' };
export async function run(d) {
  const { page } = d; const app = page.locator('#caseRoot'); page.on('dialog', x => x.accept());
  await d.first(); await app.getByRole('heading', { name: /^Asunto:/ }).waitFor();
  await d.step('Crear el expediente', '', async () => {
    await app.getByRole('button', { name: 'Crear expediente para este asunto' }).click();
    await app.locator('[name=number]').fill('1234-a'); await app.locator('[name=subject]').fill('Alumbrado público del barrio de ejemplo'); await app.locator('[name=reason]').fill('Alta del expediente');
    await d.figure('alta', [{ at: app.locator('[name=number]'), text: 'El número del expediente, como figura en Mesa de Entradas.' }, { at: app.locator('[name=subject]'), text: 'La carátula.' }], { clip: [app], pad: 8 });
    await app.getByRole('button', { name: 'Revisar antes de guardar' }).click(); await app.locator('.le-review').waitFor();
    await d.figure('revisar', [{ at: app.getByRole('button', { name: 'Confirmar expediente' }), text: 'Revisá y confirmá.' }], { clip: [app.locator('.le-review')], pad: 12 });
    await app.getByRole('button', { name: 'Confirmar expediente' }).click(); await app.getByRole('heading', { name: 'Expediente 1234-A/2026' }).waitFor();
    await d.figure('ficha', [{ at: app.getByRole('heading', { name: 'Expediente 1234-A/2026' }), text: 'El expediente abierto, ligado a su asunto.' }, { at: app.getByRole('button', { name: 'Cerrar expediente' }), text: 'Actualizar carátula, cerrar o reabrir: todo queda en el historial.' }], { clip: [app], pad: 8 });
  });
}

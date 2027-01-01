// Jurídica: seguimientos de una norma (qué hay que hacer y para cuándo).
export const meta = { id: 'juridica-seguimientos', title: 'Seguimientos', role: 'Jurídica y Legislativa', video: false, script: 'scripts/verify-legal-followups-browser.mjs' };
export async function run(d) {
  const { page } = d; const app = page.locator('#followupRoot');
  await d.first(); await app.getByRole('button', { name: 'Nuevo seguimiento', exact: true }).waitFor();
  await d.step('Nuevo seguimiento', '', async () => {
    await app.getByRole('button', { name: 'Nuevo seguimiento', exact: true }).click();
    await app.locator('[name=title]').fill('Revisar antecedentes de luminarias'); await app.locator('[name=dueDate]').fill('2026-09-18'); await app.locator('[name=note]').fill('Pedir el documento que falta'); await app.locator('[name=reason]').fill('Control documental');
    await d.figure('nuevo', [{ at: app.locator('[name=title]'), text: 'Qué hay que hacer.' }, { at: app.locator('[name=dueDate]'), text: 'Para cuándo.' }], { clip: [app], pad: 8 });
    await app.getByRole('button', { name: 'Revisar y confirmar', exact: true }).click(); await app.locator('.lf-change-review').waitFor();
    await d.figure('revisar', [{ at: app.locator('.lf-change-review'), text: 'Todo lo que se va a guardar, antes de confirmar.' }], { clip: [app.locator('.lf-change-review')], pad: 12 });
    await app.getByRole('button', { name: 'Confirmar y guardar', exact: true }).click(); await app.locator('.lf-card').waitFor();
    await d.figure('tarjeta', [{ at: app.locator('.lf-card').first(), text: 'El seguimiento, con su estado y su fecha. «Fecha objetivo pasada» si ya venció.' }], { clip: [app], pad: 8 });
  });
}

// Jurídica y Legislativa: registrar una norma con su PDF, leer el texto del PDF y guardarla después de revisar.
import { draft, pdf, syntheticLegalPdf } from '../../../tests/fixtures/legal-registry-synthetic.js';
export const meta = { id: 'juridica-registro', sirve: 'Sirve para tener cada norma del municipio con su PDF original, sus artículos y su historia. Cada corrección es una versión nueva', sigue: 'Después se la puede buscar, bajar el PDF y agregarle seguimientos', title: 'Registrar una norma', role: 'Jurídica y Legislativa', next: 'Expedientes, contratos y seguimientos', script: 'scripts/verify-legal-registry-browser.mjs' };
export async function run(d) {
  const { page } = d; const app = page.locator('#legalRegistryRoot');
  await d.goto('/personal#inicio'); await page.locator('#legalWorkToday').waitFor(); await page.waitForTimeout(600);
  await d.step('Entrá a Jurídica y Legislativa', 'En la barra de la izquierda abrí Jurídica y Legislativa, Registro normativo. También se llega desde la tarjeta de Inicio.', async () => {
    await d.still(0);
    await d.click(page.locator('#legalWorkToday').getByRole('link', { name: /Abrir Registro normativo/ }), { wait: () => app.getByRole('button', { name: 'Registrar norma', exact: true }).waitFor() });
    await page.locator('[data-work-area=juridica][open]').waitFor();
    await d.figure('menu', [{ at: '[data-work-area=juridica]', text: 'Jurídica y Legislativa: registro normativo, expedientes, contratos, seguimientos y alertas.' }, { at: app.getByRole('button', { name: 'Registrar norma', exact: true }), text: 'Registrar una norma nueva.' }]);
  });
  await d.step('Completá la ficha', 'Tocá Registrar norma. Completá número, año, título, temas y fecha, y adjuntá el PDF original.', async () => {
    await d.click(app.getByRole('button', { name: 'Registrar norma', exact: true }), { wait: () => app.locator('input[name="title"]').waitFor() });
    const x = draft(); for (const n of ['number', 'year']) await app.locator(`input[name="${n}"]`).fill(String(x.identity[n]));
    for (const n of ['title', 'topics', 'sourceReference', 'issueDate']) await app.locator(`input[name="${n}"]`).fill(x.metadata[n]);
    await app.locator('input[name="reason"]').fill(x.reason);
    await app.locator('input[type=file]').setInputFiles({ name: 'ordenanza-ejemplo.pdf', mimeType: 'application/pdf', buffer: syntheticLegalPdf(2, 'Articulo 8. NO corresponde el descuento del 25,5 % si existe permiso aprobado.') });
    await page.waitForFunction(() => document.querySelector('.legal-workspace [role=status]')?.textContent.includes('Archivo seleccionado'));
    await d.still();
    await d.figure('ficha', [{ at: 'input[name="number"]', text: 'Número y año de la norma.' }, { at: 'input[name="title"]', text: 'Título y temas, para encontrarla después.' }, { at: app.locator('input[type=file]'), text: 'El PDF original queda guardado tal cual.' }], { clip: [app], pad: 8 });
  });
  await d.step('Leé el texto del PDF', 'Con Leer texto del PDF, el sistema saca el texto de la página que elijas. Contrastalo con el original y agregalo al borrador como artículo.', async () => {
    await d.click(app.getByRole('button', { name: 'Leer texto del PDF', exact: true }), { wait: () => app.locator('.lr-pdf-source').waitFor() });
    await app.getByLabel('Página de la fuente', { exact: true }).selectOption('2'); await app.locator('[name=pdfArticleLabel]').fill('Artículo 8');
    await d.check(app.getByLabel('Contrasté este fragmento con el PDF original.'));
    await d.figure('pdf', [{ at: app.locator('.lr-pdf-source'), text: 'El texto sacado del PDF, con su página.' }, { at: app.getByLabel('Contrasté este fragmento con el PDF original.'), text: 'Tildá que lo contrastaste con el original.' }, { at: app.getByRole('button', { name: 'Agregar texto revisado al borrador' }), text: 'Agregalo como artículo.' }], { clip: [app.locator('.lr-pdf-aid')], pad: 12 });
    await d.click(app.getByRole('button', { name: 'Agregar texto revisado al borrador' }));
  });
  await d.step('Revisá y guardá', 'Tocá Revisar antes de guardar: ves todo junto, con la huella del PDF. Si está bien, Confirmar y guardar. Queda versión 1 con quién la registró.', async () => {
    await d.click(app.getByRole('button', { name: 'Revisar antes de guardar' }), { wait: () => app.locator('.lr-review-articles').waitFor() });
    await d.figure('revisar', [{ at: app.locator('.lr-review-articles'), text: 'Los artículos y la huella del PDF, antes de guardar.' }, { at: app.getByRole('button', { name: 'Confirmar y guardar', exact: true }), text: 'Confirmar y guardar.' }], { clip: [app], pad: 8, full: true });
    await d.click(app.getByRole('button', { name: 'Confirmar y guardar', exact: true }), { wait: () => page.waitForFunction(() => document.querySelector('.legal-workspace [role=status]')?.textContent.includes('Norma guardada')) });
    await app.locator('#lrRecordTitle').waitFor(); await d.spot('#lrRecordTitle', { dur: 1.8 });
    await d.figure('guardada', [{ at: '#lrRecordTitle', text: 'La ficha guardada, con su versión, quién la registró y el PDF para descargar.' }], { clip: [app], pad: 8 });
  });
  await d.mobile('celular', [], {}, async () => { await page.evaluate(() => scrollTo(0, 0)); });
}

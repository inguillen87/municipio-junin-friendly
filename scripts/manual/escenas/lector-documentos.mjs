// Lector documental: leer un PDF o una imagen escaneada (OCR en la computadora) y sacar extractos con su página.
import { syntheticLegalPdf } from '../../../tests/fixtures/legal-registry-synthetic.js';
export const meta = { id: 'lector-documentos', sirve: 'Sirve para leer un PDF o un escaneo y sacar fragmentos con su página. El documento no se sube ni se guarda', sigue: 'Los extractos se usan en la ficha de la norma o en el expediente', title: 'Leer un documento con el lector', role: 'Jurídica y Legislativa', next: 'Preguntarle al asistente', script: 'scripts/verify-document-reader-browser.mjs' };
export async function run(d) {
  const { page } = d;
  await d.goto('/juridica'); const open = page.getByRole('button', { name: 'Lector documental · OCR y extractos', exact: true }); await open.waitFor();
  await page.waitForFunction(() => ![...document.querySelectorAll('button')].find(x => x.textContent === 'Lector documental · OCR y extractos')?.disabled);
  await d.step('Abrí el lector', 'En Jurídica, tocá Lector documental. Se abre sin salir de MuniControl. El documento no se sube a ningún lado: se lee en tu computadora.', async () => {
    await d.still(0); await d.click(open, { wait: () => page.getByRole('dialog', { name: 'Lector documental' }).waitFor() });
  });
  const dialog = page.getByRole('dialog', { name: 'Lector documental' });
  await d.step('Elegí el PDF', 'Elegí el archivo. Si el PDF tiene texto, se usa tal cual, sin adivinar nada.', async () => {
    await dialog.locator('input[type=file]').setInputFiles({ name: 'norma-ejemplo.pdf', mimeType: 'application/pdf', buffer: syntheticLegalPdf(2, 'Articulo 1. NO corresponde el descuento del 25,5 % si existe permiso aprobado.') });
    await dialog.getByText('Texto nativo del PDF', { exact: true }).waitFor(); await page.waitForFunction(() => document.querySelector('.reader-canvas canvas')?.width > 0); await d.still();
    await d.figure('texto', [{ at: dialog.getByText('Texto nativo del PDF', { exact: true }), text: 'Texto tal cual viene en el PDF.' }, { at: dialog.locator('.reader-canvas'), text: 'La página original, al lado.' }], { clip: [dialog], pad: 0 });
  });
  await d.step('Prepará los extractos', 'Tocá Preparar extractos con páginas. Cada extracto dice de qué página sale y se puede ver en el original.', async () => {
    await d.click(dialog.getByRole('button', { name: 'Preparar extractos con páginas', exact: true }), { wait: () => dialog.getByRole('heading', { name: 'Extractos seleccionados automáticamente' }).waitFor() });
    await d.figure('extractos', [{ at: dialog.locator('blockquote').first(), text: 'El extracto, textual.' }, { at: dialog.getByRole('button', { name: /Página 1 · Ver en el original/ }).first(), text: 'Ver en el original.' }], { clip: [dialog], pad: 0 });
  });
}

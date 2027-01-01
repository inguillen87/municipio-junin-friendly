// Buscador de personas por número de legajo (o por nombre), compartido por las pantallas que eligen a una persona.
export const meta = { id: 'buscar-legajo', title: 'Buscar a una persona por legajo', role: 'Liquidación', video: false, script: 'scripts/verify-shared-employee-picker-browser.mjs' };
export async function run(d) {
  const { page } = d; const s = k => page.locator('[data-classification-' + k + ']'); const host = '.own-period-classification';
  await d.first(); await s('picker').waitFor({ state: 'visible' });
  await page.waitForFunction(sel => document.querySelector(sel)?.getAttribute('aria-busy') === 'false', host);
  await d.step('Buscar', '', async () => {
    await s('picker').click(); const picker = page.locator('#periodClassificationPicker'); await picker.waitFor({ state: 'visible' });
    await picker.getByLabel('Nombre, apellido o legajo').fill('5007'); await picker.getByRole('button', { name: 'Buscar', exact: true }).click(); await picker.locator('.picker-row').first().waitFor();
    await picker.locator('.picker-row input[type=radio]').first().check();
    await d.figure('buscar', [{ at: picker.getByLabel('Nombre, apellido o legajo'), text: 'Escribí el número de legajo, o el apellido.' }, { at: picker.locator('.picker-row').first(), text: 'Marcá a la persona.' }, { at: picker.locator('[data-picker-apply]'), text: '«Usar este legajo».' }], { clip: [picker], pad: 8 });
    await d.mobile('celular', [], { clip: [picker], pad: 0 });
    await picker.locator('[data-picker-apply]').click(); await picker.waitFor({ state: 'hidden' });
    await d.figure('elegido', [{ at: s('subject'), text: 'La pantalla queda con el legajo elegido.' }], { clip: [s('subject')], pad: 60 });
  });
}

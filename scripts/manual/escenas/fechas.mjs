// Fechas y meses en formato argentino (dd/mm/aaaa y «noviembre de 2026»), aunque el navegador esté en inglés.
export const meta = { id: 'fechas', title: 'Fechas en formato argentino', role: 'Todos', video: false, script: 'scripts/verify-date-field-browser.mjs' };
export async function run(d) {
  const { page } = d;
  await d.first(); await page.waitForFunction(() => window.baja && document.querySelectorAll('.mc-date').length === 3);
  await page.addStyleTag({ content: 'body{font-family:Inter,system-ui,sans-serif}' });
  const desde = page.locator('#desde').locator('xpath=..').locator('.mc-date-text'), mes = page.locator('#mes').locator('xpath=..').locator('.mc-date-text');
  await d.step('Escribir', '', async () => {
    await d.figure('campos', [{ at: desde, text: 'Fechas como 30/11/2026. Se puede escribir 30112026, sin barras.' }, { at: mes, text: 'Meses como «noviembre de 2026». También se entiende 11/2026.' }, { at: page.locator('#desde').locator('xpath=..').locator('.mc-date-pick'), text: 'O elegila en el calendario.' }], { clip: ['main'], pad: 8 });
    await desde.fill('31/02/2026'); await desde.press('Tab');
    await d.figure('error', [{ at: page.locator('#desde').locator('xpath=..').locator('.mc-date-msg'), text: 'Si la fecha no existe, lo dice claro y no cambia nada.' }], { clip: ['main'], pad: 8 });
  });
}

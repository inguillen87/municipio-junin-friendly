// Tablero del Intendente: sólo totales, del último mes cerrado.
export const meta = { id: 'tablero', sirve: 'Sirve para ver los números del personal de un vistazo, sólo con totales y sin datos de ninguna persona. No cambia nada', sigue: 'Se actualiza solo cuando Liquidación cierra un mes', title: 'El Tablero del Intendente', role: 'Intendencia', next: 'Alertas que avisan solas', script: 'scripts/verify-mayor-dashboard-browser.mjs' };
export async function run(d) {
  const { page } = d;
  await d.goto('/tablero'); await page.waitForFunction(() => /Datos al/.test(document.getElementById('mtStatus').textContent)); await page.waitForTimeout(800);
  await d.step('Abrí el Tablero', 'Desde Inicio o escribiendo tablero en el buscador. Muestra sólo totales: ningún nombre ni sueldo de una persona.', async () => {
    await d.still(0); await d.spot('.mt-lead-value', { dur: 2 });
    await d.figure('gasto', [{ at: '.mt-lead-value', text: 'Gasto en personal del último mes cerrado.' }, { at: '#mtSpend', text: 'El mes que se está cerrando, aparte.' }], { clip: ['.mt-lead-value', '#mtSpend'], pad: 24 });
  });
  await d.step('Recorré los números', 'Más abajo: evolución de trece meses, gasto por convenio, altas y bajas, ausentismo, relojes y presupuesto.', async () => {
    await d.scrollTo('#mtFigures', 'center'); await d.spot('#mtFigures', { dur: 2 });
    await d.figure('cifras', [{ at: '#mtFigures', text: 'Personal, altas y bajas, ausentismo y relojes.' }], { clip: ['#mtFigures'], pad: 16 });
    await d.scrollTo('#mtBudget', 'center');
    await d.figure('presupuesto', [{ at: '#mtBudget', text: 'Presupuesto: ordenanza y planta presupuestada.' }], { clip: ['#mtBudget'], pad: 16 });
  });
  await d.mobile('celular', [], {}, async () => { await page.evaluate(() => scrollTo(0, 0)); });
}

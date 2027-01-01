// Archivo histórico de GRH: buscar recibos viejos por legajo o por mes y abrir uno.
import { estiloGeneral } from './_comun.mjs';
export const meta = { id: 'archivo-grh-consultar', title: 'Archivo histórico de GRH: consultar', role: 'Todos', video: false, skip: 2, script: 'scripts/verify-grh-archive-browser.mjs' };
export async function run(d) {
  const { page } = d;
  await d.first(); await estiloGeneral(page); await page.getByText('Archivo histórico disponible. Buscá por legajo o por mes.').waitFor();
  await d.step('Consultar', '', async () => {
    await page.getByLabel('Mes (mm/aaaa)').fill('4/2008'); await page.getByRole('button', { name: 'Buscar', exact: true }).click(); await page.getByText(/^Encontré \d+ recibo/).waitFor();
    await d.figure('buscar', [{ at: page.getByLabel('Legajo'), text: 'Por legajo…' }, { at: page.getByLabel('Mes (mm/aaaa)'), text: '…o por mes, como mm/aaaa.' }, { at: '[data-ga-results]', text: 'Los recibos encontrados.' }], { clip: ['[data-ga-search]', '[data-ga-results]'], pad: 12 });
    await page.locator('[data-ga-results] button, [data-ga-results] a').first().click(); await page.locator('[data-ga-receipt]').waitFor({ state: 'visible' });
    await d.figure('recibo', [{ at: page.locator('[data-ga-receipt]').getByText('Fuente: GRH (histórico)').first(), text: 'Cada recibo dice que viene de GRH, de sólo lectura.' }], { clip: ['[data-ga-receipt]'], pad: 12 });
    await d.mobile('celular', [], { clip: ['[data-ga-receipt]'], pad: 0 });
  });
}

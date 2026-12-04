// «Bajas y altas desde GRH»: otra persona aprueba el lote completo.
import { estiloGeneral } from './_comun.mjs';
export const meta = { id: 'grh-bajas-aprobar', title: 'Aprobar el lote de bajas desde GRH', role: 'Aprobación', video: false, skip: 1, script: 'scripts/verify-grh-roster-sync-browser.mjs' };
export async function run(d) {
  const { page } = d;
  await d.goto('/'); await estiloGeneral(page); await page.getByRole('button', { name: 'Aprobar todo (3)' }).waitFor();
  await d.step('Aprobá', 'Revisá el lote y tocá Aprobar todo.', async () => {
    await d.figure('pendiente', [{ at: page.getByRole('button', { name: 'Aprobar todo (3)' }), text: 'Una sola decisión para todo el lote.' }], { clip: ['main'], pad: 8 });
    await d.click(page.getByRole('button', { name: 'Aprobar todo (3)' }), { wait: () => page.getByText('Lote aprobado: 3 movimientos aplicados.').waitFor() });
    await d.figure('aprobado', [{ at: page.getByText('Lote aprobado: 3 movimientos aplicados.'), text: 'Listo: quedan aplicadas las bajas y correcciones.' }], { clip: ['main'], pad: 8 });
  });
}

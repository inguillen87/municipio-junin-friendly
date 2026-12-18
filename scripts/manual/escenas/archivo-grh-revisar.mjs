// Archivo histórico de GRH: otra persona revisa (huella y algunos recibos) y aprueba.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { syntheticDump } from '../../../tests/fixtures/grh-archive-synthetic.js';
import { estiloGeneral } from './_comun.mjs';
export const meta = { id: 'archivo-grh-revisar', title: 'Archivo histórico de GRH: revisar y aprobar', role: 'Aprobación', video: false, skip: 1, script: 'scripts/verify-grh-archive-browser.mjs' };
export async function run(d) {
  const { page } = d;
  await d.first(); await estiloGeneral(page); await page.getByText('Importación lista: todas las partes llegaron con la huella declarada.').waitFor();
  await d.step('Revisar', '', async () => {
    await page.getByRole('button', { name: 'Buscar recibos de esta importación' }).click(); await page.getByLabel('Legajo').fill('1002'); await page.getByRole('button', { name: 'Buscar', exact: true }).click();
    await page.getByText(/^Encontré \d+ recibo/).waitFor();
    await page.getByLabel('Revisé las cantidades y algunos recibos.').check();
    await d.figure('revisar', [{ at: '[data-ga-review-facts]', text: 'Cantidades de la importación.' }, { at: page.getByLabel('Revisé las cantidades y algunos recibos.'), text: 'Mirá algunos recibos y tildá que revisaste.' }, { at: page.getByRole('button', { name: 'Aprobar archivo histórico' }), text: 'Aprobar.' }], { clip: ['[data-ga-review]'], pad: 12 });
    await page.getByRole('button', { name: 'Aprobar archivo histórico' }).click(); await page.getByText('Archivo histórico aprobado: ya se puede consultar.').waitFor();
  });
}

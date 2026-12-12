// Archivo histórico de GRH: importar el respaldo (se lee en la computadora y se sube por partes).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { syntheticDump } from '../../../tests/fixtures/grh-archive-synthetic.js';
import { estiloGeneral } from './_comun.mjs';
export const meta = { id: 'archivo-grh-importar', title: 'Archivo histórico de GRH: importar', role: 'Liquidación', video: false, script: 'scripts/verify-grh-archive-browser.mjs' };
export async function run(d) {
  const { page } = d; const dump = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'manual-archivo-')), 'grh_respaldo_ejemplo.sql.gz'); fs.writeFileSync(dump, zlib.gzipSync(syntheticDump({ legajos: 6 }).text));
  await d.first(); await estiloGeneral(page); await page.getByText('No hay archivo aprobado. Podés importar el respaldo de GRH.').waitFor();
  await d.step('Importar', '', async () => {
    await page.getByLabel('Respaldo de GRH').setInputFiles(dump); await page.getByRole('button', { name: 'Leer respaldo' }).click(); await page.getByText(/^Respaldo leído en/).waitFor();
    await d.figure('leido', [{ at: '[data-ga-manifest]', text: 'Qué trae el respaldo: meses, legajos y recibos.' }, { at: page.getByRole('button', { name: 'Subir al archivo histórico' }), text: 'Subirlo por partes.' }], { clip: ['[data-ga-import]'], pad: 12 });
    await page.getByRole('button', { name: 'Subir al archivo histórico' }).click(); await page.getByText('Importación completa. Ahora otra persona que aprueba recibos la revisa y la aprueba.').waitFor();
    await d.figure('subido', [{ at: page.getByText('Importación completa. Ahora otra persona que aprueba recibos la revisa y la aprueba.'), text: 'Lo aprueba otra persona.' }], { clip: ['main'], pad: 8 });
  });
}

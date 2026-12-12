// «Bajas y altas desde GRH»: quien prepara carga el respaldo de GRH, revisa la comparación y prepara el lote.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import zlib from 'node:zlib';
import { DUMP } from '../../../tests/fixtures/grh-roster-sync-synthetic.js';
import { estiloGeneral } from './_comun.mjs';
export const meta = { id: 'grh-bajas-preparar', sirve: 'Sirve para pasar a MuniControl, de una vez, las bajas y correcciones de alta que figuran en GRH. Cuando se aprueban, esas personas dejan de liquidarse', sigue: 'Después otra persona aprueba el lote con Aprobar todo', title: 'Bajas y altas desde GRH en un clic', role: 'Personal', next: 'Aprobar el lote de bajas', script: 'scripts/verify-grh-roster-sync-browser.mjs' };
export async function run(d) {
  const { page } = d; const dump = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'manual-grh-')), 'grh_respaldo_ejemplo.sql.gz'); fs.writeFileSync(dump, zlib.gzipSync(Buffer.from(DUMP, 'latin1')));
  await d.goto('/'); await estiloGeneral(page); await page.getByText(/^Padrón propio: 7 legajos activos/).waitFor();
  await d.step('Elegí el respaldo de GRH', 'En Personas, Bajas y altas desde GRH, elegí el archivo de respaldo de GRH. Se lee en tu computadora: no se sube entero.', async () => {
    await d.still(0);
    await d.figure('archivo', [{ at: page.getByLabel('Archivo de GRH', { exact: true }), text: 'Elegí el respaldo de GRH (.sql.gz).' }], { clip: ['main'], pad: 8 });
    await page.getByLabel('Archivo de GRH', { exact: true }).setInputFiles(dump); await page.getByText(/^Comparación lista:/).waitFor(); await d.still();
  });
  await d.step('Revisá la comparación', 'El sistema compara GRH con el padrón propio y propone las bajas y las correcciones de alta. Las fechas salen en día, mes y año. Los avisos no se aplican solos.', async () => {
    await d.spot(page.getByText(/^Comparación lista:/), { dur: 2 });
    await d.figure('comparacion', [{ at: page.getByText(/^Comparación lista:/), text: 'Resumen: bajas, correcciones de alta y avisos.' }, { at: page.getByLabel('Incluir legajo 1004'), text: 'Todo viene tildado. Destildá lo que no corresponda.' }, { at: page.getByRole('heading', { name: /^Aviso: en GRH y no en el padrón/ }), text: 'Los avisos se revisan a mano: no se aplican solos.' }], { clip: ['main'], pad: 8, full: true });
  });
  await d.step('Prepará todo', 'Destildá lo que no corresponda y tocá Preparar todo. Si el envío se corta, la pantalla lo dice y lo podés repetir sin duplicar nada.', async () => {
    await d.check(page.getByLabel('Incluir legajo 1004'));
    await d.click(page.getByRole('button', { name: 'Preparar todo (2 movimientos)' }), { wait: () => page.getByText(/^No se confirmó el envío/).waitFor() });
    await d.figure('corte', [{ at: page.getByText(/^No se confirmó el envío/), text: 'Si se corta la conexión, lo dice. Repetí: no se duplica.' }], { clip: [page.getByText(/^No se confirmó el envío/), page.getByRole('button', { name: 'Preparar todo (2 movimientos)' })], pad: 30 });
    await d.click(page.getByRole('button', { name: 'Preparar todo (2 movimientos)' }), { wait: () => page.getByRole('heading', { name: 'Lote esperando aprobación' }).waitFor() });
  });
  await d.step('Queda esperando a otra persona', 'El lote queda esperando aprobación. Lo aprueba otra persona desde Para aprobar. Vos no ves el botón Aprobar.', async () => {
    await d.spot(page.getByRole('heading', { name: 'Lote esperando aprobación' }), { dur: 2 });
    await d.figure('lote', [{ at: page.getByRole('heading', { name: 'Lote esperando aprobación' }), text: 'Quién lo preparó, cuándo y de qué respaldo.' }], { clip: ['main'], pad: 8 });
  });
  await d.mobile('celular', [], { clip: ['main'], pad: 0 });
}

// Novedades del mes: las tarjetas para preparar aguinaldo, habilitar docentes, diciembre, arraigo y garantía y la
// convivencia con GRH. Cada una deja una propuesta que aprueba otra persona.
import { apiBase } from './_comun.mjs';
export const meta = { id: 'preparar-mes', title: 'Preparar el mes: aguinaldo, docentes, arraigo y convivencia con GRH', role: 'Liquidación', video: false };
export const api = r => apiBase(r);
const card = (page, title) => page.locator('section, article, div').filter({ has: page.locator('h3', { hasText: title }) }).last();
export async function run(d) {
  const { page } = d;
  await d.goto('/novedades'); await page.getByRole('button', { name: 'Ahora no' }).click().catch(() => {}); await page.locator('h3', { hasText: /ocentes y aguinaldo$/ }).waitFor(); await page.waitForTimeout(1200);
  await d.step('Tarjetas', '', async () => {
    // La tarjeta se llama «Docentes y aguinaldo» desde ddcb3ea (un solo botón); antes, «Habilitar docentes y aguinaldo».
    const doc = card(page, /^(Habilitar d|D)ocentes y aguinaldo$/);
    await d.figure('docentes', [{ at: doc.locator('[data-doc-go]'), text: 'Un solo botón: prepara todo lo que falte (reglas, importes del maestro, antigüedad, jornada y marca docente del mes).' }, { at: doc.locator('[data-doc-status]'), text: 'Al terminar dice en grande qué sigue: «AHORA: otra persona aprueba en Para aprobar» o «No falta nada: ya se puede calcular».' }], { clip: [doc], pad: 12 });
    const ag = card(page, 'Preparar aguinaldo');
    await d.figure('aguinaldo', [{ at: ag.locator('select, input').first(), text: 'El aguinaldo a preparar.' }, { at: ag.getByRole('button', { name: 'Ver bases' }), text: 'Ver la base de cada persona antes de cargar.' }], { clip: [ag], pad: 12 });
    const dic = card(page, 'Preparar diciembre 2026');
    await d.figure('diciembre', [{ at: dic.getByRole('button', { name: 'Preparar diciembre 2026' }), text: 'Escala, garantía y bono de diciembre: un paso por vez.' }], { clip: [dic], pad: 12 });
    const ar = card(page, 'Arraigo y garantía docentes');
    await d.figure('arraigo', [{ at: ar.locator('fieldset').first(), text: 'Garantía provincial: los mínimos del mes y el coeficiente.' }, { at: ar.locator('fieldset').nth(1), text: 'Arraigo municipal (97): sale del cierre de los jardines y arma el lote del segundo legajo.' }], { clip: [ar], pad: 12 });
    const co = card(page, 'Convivencia con GRH (redondeo)');
    await d.figure('convivencia', [{ at: co.locator('[data-grh-on]'), text: 'Mientras se liquida en paralelo, redondea como GRH: el neto da igual al centavo.' }, { at: co.locator('[data-grh-off]'), text: 'Al dejar GRH, se propone apagarla.' }], { clip: [co], pad: 12 });
  });
}

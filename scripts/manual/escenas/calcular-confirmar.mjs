// Calcular por tandas con la barra de avance y la tarea «Confirmar» con los totales del convenio.
import { estilosNomina, lento, totalesDeEjemplo } from './_comun.mjs';
export const meta = { id: 'calcular-confirmar', sirve: 'Sirve para calcular los sueldos de un convenio y darlos por buenos. Calcular arma el recibo de cada persona; confirmar lo deja firme para cerrar. No paga nada', sigue: 'Después se cierra el mes en el paso 5. Si calculaste vos, confirma otra persona desde Para aprobar', title: 'Calcular por tandas y confirmar con totales', role: 'Liquidación', next: 'Cerrar el mes y emitir los recibos', script: 'scripts/capture-manual-liquidar.mjs' };
const $ = k => `[data-bc-${k}]`;
export async function run(d) {
  const { page } = d;
  await d.goto('/'); await estilosNomina(page, 'main{padding:16px!important;max-width:1100px}'); await page.waitForTimeout(400);
  await lento(page, '**/api/internal-own-payroll-run', d.video ? 700 : 1200); await totalesDeEjemplo(page, d.origin);
  await d.step('Elegí el mes y el convenio', 'En el paso 3, Calcular, elegí el mes, el tipo y el convenio. El número al lado de cada convenio es la cantidad de personas.', async () => {
    await d.still(0); await d.select($('period'), '2026-11');
    await page.locator($('agreement')).focus(); await page.waitForFunction(() => document.querySelector('[data-bc-agreement]').options.length >= 3);
    await d.select($('agreement'), 'PLANTA PERMANENTE (EJEMPLO)');
  });
  await d.step('Armá las tandas', 'Tocá Armar tandas. El convenio se reparte en grupos chicos para que el servidor no se trabe.', async () => {
    await d.click($('plan'), { wait: () => page.locator('.mc-batch-item').first().waitFor() });
    await d.figure('tandas', [{ at: $('list'), text: 'El convenio repartido en tandas.' }, { at: $('run'), text: '«Calcular» las hace una por una.' }], { clip: [$('plan'), $('run'), $('list')], pad: 24 });
  });
  await d.step('Calculá y mirá el avance', 'Tocá Calcular. La barra muestra cuántas tandas van y cuánto falta. Podés seguir mirando otras cosas: no se pierde lo hecho.', async () => {
    await d.click($('run'), { wait: () => page.waitForFunction(() => Number(document.querySelector('[data-bc-bar]')?.getAttribute('aria-valuenow')) > 20, null, { timeout: 30000 }), pause: 0.2, after: 100 });
    await d.figure('progreso', [{ at: $('bar'), text: 'Cuánto va del convenio. Si una tanda falla, dice por qué y se repite sola esa.' }, { at: '.mc-batch-item >> nth=0', text: 'Cada tanda dice si ya está calculada.' }], { clip: [$('progress'), $('list')], pad: 24 });
    await page.locator($('total')).waitFor({ timeout: 90000 }); await d.still();
  });
  await d.step('Revisá el total', 'Al terminar aparece el total del convenio: personas, bruto, descuentos y neto, al centavo.', async () => {
    await d.spot($('total'), { dur: 2.4, zoom: 1.3 });
    await d.figure('total', [{ at: $('total'), text: 'Total del convenio: revisalo antes de confirmar.' }], { clip: [$('total')], pad: 40 });
  });
  await d.step('Pasá a Confirmar', 'En el paso 4, Confirmar, tocá Buscar lo calculado. Aparecen los totales de lo que vas a confirmar y el motivo ya escrito.', async () => {
    await d.click($('mode=confirm'), { after: 400 });
    if (await page.locator($('undo-find')).isVisible()) await d.click($('undo-find'), { wait: () => page.locator($('undo-summary')).waitFor({ state: 'visible', timeout: 20000 }), after: 800 });
    await d.figure('confirmar-totales', [{ at: $('undo-summary'), text: 'Personas, bruto, descuentos y neto de lo que vas a confirmar.' }, { at: $('undo-reason'), text: 'El motivo ya viene escrito. Podés agregar algo, no hace falta.' }, { at: $('undo-reviewed'), text: 'Tildá que revisaste.' }, { at: $('undo-confirm'), text: 'Confirmar: dice cuántas personas y el neto total.' }], { clip: [$('undo-form'), $('undo-summary')], pad: 24 });
  });
  await d.step('Confirmá', 'Tildá que revisaste y tocá Confirmar. Queda registrado quién confirmó y cuándo. Si calculaste vos, puede que tenga que confirmar otra persona.', async () => {
    await d.check($('undo-reviewed'));
    await d.click($('undo-confirm'), { wait: () => page.waitForFunction(() => /confirmad/i.test(document.querySelector('[data-bc-undo-status]')?.textContent || ''), null, { timeout: 20000 }), after: 600 });
    await d.figure('confirmado', [{ at: $('undo-status'), text: 'El aviso dice cuántas personas quedaron confirmadas.' }], { clip: [$('undo-form')], pad: 24 });
  });
  await d.mobile('celular', [], { clip: [$('undo-form')], pad: 8 });
}

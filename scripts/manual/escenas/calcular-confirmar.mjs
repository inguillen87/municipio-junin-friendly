// Liquidar un convenio paso a paso: al elegir el convenio la pantalla avanza sola, calcula por tandas, muestra
// «¿Qué sigue?», y Confirmar y Cerrar trabajan el mes entero con «Todos los convenios». Datos de ejemplo.
import { estilosNomina, lento, totalesDeEjemplo } from './_comun.mjs';
export const meta = { id: 'calcular-confirmar', sirve: 'Sirve para calcular los sueldos del mes, darlos por buenos y cerrarlos. Calcular arma el recibo de cada persona; confirmar lo deja firme; cerrar habilita recibos, reportes y banco. No paga nada', sigue: 'Con el mes cerrado se emiten los recibos y los archivos del mes. Lo que calculaste vos lo confirma otra persona', title: 'Calcular, confirmar y cerrar el mes, paso a paso', role: 'Liquidación', next: 'Emitir los recibos del mes cerrado', script: 'scripts/capture-manual-liquidar.mjs' };
const $ = k => `[data-bc-${k}]`;
export async function run(d) {
  const { page } = d;
  await d.goto('/'); await estilosNomina(page, 'main{padding:16px!important;max-width:1100px}'); await page.waitForTimeout(400);
  await lento(page, '**/api/internal-own-payroll-run', d.video ? 700 : 1200); await totalesDeEjemplo(page, d.origin);
  await d.step('Elegí el mes y el convenio', 'En Calcular elegí el mes y el convenio. No hace falta tocar nada más: la pantalla arma sola las tandas y deja a la vista el botón para calcular.', async () => {
    await d.still(0); await d.select($('period'), '2026-11');
    await page.locator($('agreement')).focus(); await page.waitForFunction(() => document.querySelector('[data-bc-agreement]').options.length >= 3);
    await d.select($('agreement'), 'PLANTA PERMANENTE (EJEMPLO)', { wait: () => page.locator($('run')).waitFor({ state: 'visible', timeout: 10000 }) });
    await d.figure('tandas', [{ at: $('agreement'), text: 'Elegís el convenio…' }, { at: $('run'), text: '…y aparece «Calcular N tandas», listo para tocar.' }], { clip: [$('agreement'), $('run'), $('list')], pad: 24 });
  });
  await d.step('Calculá y mirá el avance', 'Tocá Calcular. La barra muestra cuántas tandas van y cuánto falta. Si una tanda es muy grande, se parte sola. Podés seguir trabajando en otra pestaña.', async () => {
    await d.click($('run'), { wait: () => page.waitForFunction(() => Number(document.querySelector('[data-bc-bar]')?.getAttribute('aria-valuenow')) > 20, null, { timeout: 30000 }), pause: 0.2, after: 100 });
    await d.figure('progreso', [{ at: $('bar'), text: 'Cuánto va del convenio y cuánto falta.' }, { at: '.mc-batch-item >> nth=0', text: 'Cada tanda dice si ya está calculada y su neto.' }], { clip: [$('progress'), $('list')], pad: 24 });
    await page.locator($('total')).waitFor({ timeout: 90000 }); await page.locator('[data-bc-next]').waitFor({ timeout: 20000 }); await d.still();
  });
  await d.step('Revisá el total y mirá qué sigue', 'Al terminar aparece el total del convenio, al centavo, y un recuadro «¿Qué sigue?». Con «Copiar el enlace para quien confirma», la otra persona abre la pantalla ya lista para confirmar.', async () => {
    await d.spot($('total'), { dur: 2.0, zoom: 1.25 });
    await d.figure('total', [{ at: $('total'), text: 'Total del convenio: personas, bruto, descuentos y neto.' }, { at: '[data-bc-next] .button.primary', text: 'Enlace para quien confirma: le abre todo elegido.' }], { clip: [$('total'), '[data-bc-next]'], pad: 30 });
  });
  await d.step('Confirmá el mes entero', 'Quien confirma toca Confirmar y, en Convenio, elige «Todos los convenios» (si entra sin convenio elegido, ya viene así). La pantalla busca sola lo calculado del mes y muestra los totales. Tildá que revisaste y confirmá. Es un solo botón para todo el mes.', async () => {
    await d.click($('mode=confirm'), { after: 300 });
    await page.waitForFunction(() => [...document.querySelector('[data-bc-agreement]').options].some(o => o.value === '*'), null, { timeout: 15000 });
    await d.select($('agreement'), '*');
    await page.locator($('undo-summary')).waitFor({ state: 'visible', timeout: 30000 }); await page.waitForTimeout(600);
    // El ensayo usa una sola cuenta para calcular y confirmar; se muestra la vista de quien confirma (otra persona), sin el aviso a quien calculó.
    await page.addStyleTag({ content: '[data-bc-undo-self]{display:none!important}' }); await page.evaluate(() => { for (const el of document.querySelectorAll('[data-bc-undo-summary] *')) if (el.children.length === 0 && /lo calculó otra persona|la calculaste vos/.test(el.textContent)) el.textContent = el.textContent.replace(/ · (lo calculó otra persona|la calculaste vos)/, ' · lo calculó otra persona'); }); await d.still();
    await d.figure('confirmar-totales', [{ at: $('agreement'), text: '«Todos los convenios»: el mes entero de una vez.' }, { at: $('undo-summary'), text: 'Personas, bruto, descuentos y neto de lo que vas a confirmar.' }, { at: $('undo-reviewed'), text: 'Tildá que revisaste.' }, { at: $('undo-confirm'), text: 'Un solo botón confirma todo.' }], { clip: [$('agreement'), $('undo-form'), $('undo-summary')], pad: 24 });
    await d.check($('undo-reviewed'));
    await d.click($('undo-confirm'), { wait: () => page.getByRole('alertdialog').waitFor({ timeout: 30000 }).catch(() => page.waitForFunction(() => /confirmad/i.test(document.querySelector('[data-bc-undo-status]')?.textContent || ''), null, { timeout: 30000 })), after: 600 });
    await d.figure('confirmado', [{ at: '[role=alertdialog], [data-bc-undo-status]', text: 'Un cartel grande dice que quedó confirmado.' }], { clip: ['[role=alertdialog], [data-bc-undo-status]'], pad: 24 });
    const ok = page.getByRole('alertdialog').getByRole('button', { name: 'Entendido' }); if (await ok.isVisible().catch(() => false)) await d.click(ok, { after: 400 });
  });
  await d.step('Cerrá el mes', 'En «¿Qué sigue?» tocá «Cerrar el mes entero». La pantalla busca sola lo confirmado de todos los convenios: tildá que revisaste y cerrá. Con el mes cerrado salen los recibos, los reportes y el archivo del banco.', async () => {
    const next = page.locator('[data-bc-next] .button.primary');
    if (await next.isVisible().catch(() => false)) await d.click(next, { after: 400 }); else await d.click($('mode=close'), { after: 400 });
    await page.locator($('undo-close')).waitFor({ state: 'visible', timeout: 30000 }); await page.waitForTimeout(400); await d.still();
    await d.figure('cerrar', [{ at: $('undo-status'), text: 'Lo confirmado del mes, encontrado solo.' }, { at: $('undo-close'), text: '«Cerrar N personas»: un botón para todo el mes.' }], { clip: [$('undo-form'), $('undo-status')], pad: 24 });
  });
  await d.mobile('celular', [], { clip: [$('undo-form')], pad: 8 });
}

// El menú de Liquidaciones por pasos, «Configuración avanzada» plegada y el buscador del menú.
import { apiBase } from './_comun.mjs';
export const meta = { id: 'menu-pasos', sirve: 'Sirve para ordenar el trabajo del mes. Tocar un paso sólo abre sus pantallas: no cambia ningún dato', sigue: 'Empezá por el paso 1 y seguí en orden; cada pantalla dice quién prepara y quién aprueba', title: 'El menú de Liquidaciones por pasos', role: 'Liquidación', next: 'Aprobar desde «Para aprobar»' };
export const api = r => apiBase(r);
export async function run(d) {
  const { page } = d; const menu = page.locator('[data-liquidaciones-menu]');
  await d.goto('/nomina'); await menu.waitFor(); await page.getByRole('button', { name: 'Ahora no' }).click().catch(() => {}); await page.waitForTimeout(1200);
  d.revealTop = 0; if (d.manual) await page.setViewportSize({ width: 1366, height: 1700 });
  await d.step('Abrí Liquidaciones', 'En la barra de la izquierda, Liquidaciones muestra el mes en seis pasos, en el orden del trabajo: novedades, familia y datos, calcular, confirmar, cerrar y recibos, y banco.', async () => {
    await d.still(0);
    if ((await menu.getAttribute('open')) === null) await d.click(menu.locator(':scope > summary'));
    await d.spot(menu, { dur: 2.4 });
    await page.evaluate(() => scrollTo(0, 0));
    await d.figure('pasos', [{ at: menu.locator('a', { hasText: '1 · Novedades del mes' }).first(), text: 'Empezá siempre por el paso 1: Novedades del mes.' }, { at: menu.locator('summary', { hasText: '4 · Confirmar' }).first(), text: 'Cada paso abre sólo sus pantallas.' }, { at: menu.locator('summary', { hasText: 'Configuración avanzada' }).first(), text: '«Configuración avanzada» viene plegada: maestro, reglas y parámetros.' }], { clip: [menu], pad: 6 });
  });
  await d.step('Abrí un paso', 'Tocá un paso para ver sus tareas. Por ejemplo, 3, Calcular. Al abrir uno, el anterior se pliega solo.', async () => {
    const calcS = menu.locator('summary', { hasText: '3 · Calcular' }).first(), calc = calcS.locator('xpath=..');
    await d.click(calcS);
    await d.figure('calcular', [{ at: calc, text: 'Las tareas del paso, en orden.' }], { clip: [calc], pad: 10 });
  });
  await d.step('Lo avanzado, plegado', 'Configuración avanzada junta el maestro salarial, las reglas y los parámetros. Se usa poco: por eso viene cerrada.', async () => {
    const advS = menu.locator('summary', { hasText: 'Configuración avanzada' }).first(), adv = advS.locator('xpath=..');
    await d.click(advS);
    await d.figure('avanzada', [{ at: advS, text: 'Maestro, reglas y parámetros.' }], { clip: [advS, adv.locator('button, a').nth(5)], pad: 10 });
  });
  await d.step('Buscá por palabra', 'Si no sabés dónde está algo, escribilo en el buscador del menú. Por ejemplo, banco, aguinaldo o 931.', async () => {
    const q = page.locator('aside.sidebar input[type=search], aside.sidebar input').first();
    await d.type(q, 'aguinaldo', { pause: 1.2 });
    await d.figure('buscar', [{ at: q, text: 'Escribí lo que querés hacer.' }], { clip: ['.mc-approve-dock', q, 'aside.sidebar [data-work-menu-results], aside.sidebar .work-menu-results'], pad: 10 });
  });
  await d.mobile('celular', [], {}, async () => { const b = page.locator('button[aria-controls], .menu-toggle, [data-menu-toggle]').first(); if (await b.isVisible().catch(() => false)) await b.click().catch(() => {}); await page.waitForTimeout(400); });
}

// Pestaña oculta: cambiar de pestaña no borra nada; recién pasados 15 minutos se retiran los datos y se ofrece volver a cargar.
import { apiBase } from './_comun.mjs';
export const meta = { id: 'pestana-oculta', title: 'Cambiar de pestaña sin perder lo cargado', role: 'Todos', video: false };
export const api = r => apiBase(r);
export async function run(d) {
  const { page } = d;
  await page.clock.install({ time: new Date('2026-12-04T10:00:00-03:00') });
  await d.goto('/novedades'); await page.getByRole('button', { name: 'Ahora no' }).click().catch(() => {}); await page.waitForTimeout(1500);
  const hide = async hidden => { await page.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => h ? 'hidden' : 'visible' }); document.dispatchEvent(new Event('visibilitychange')); }, hidden); };
  await d.step('Más de 15 minutos', '', async () => {
    await hide(true); await page.clock.fastForward('16:00'); await hide(false);
    const note = page.locator('[data-page-privacy-notice]'); await note.waitFor({ timeout: 10000 });
    await d.figure('aviso', [{ at: note, text: 'Pasados 15 minutos con la pestaña oculta, se retiran los datos por seguridad.' }, { at: note.getByRole('button', { name: 'Volver a cargar' }), text: 'Volver a cargar trae todo de nuevo.' }], { clip: [note], pad: 30 });
  });
}

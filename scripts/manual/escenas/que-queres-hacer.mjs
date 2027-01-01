// «¿Qué querés hacer?» arriba de Liquidaciones: botones grandes con las tareas del mes; cada uno abre sólo esa tarea.
import { apiBase } from './_comun.mjs';
export const meta = { id: 'que-queres-hacer', sirve: 'Sirve para ir directo a la tarea del mes sin recorrer páginas largas. Tocar un botón sólo abre esa tarea: no cambia ningún dato', sigue: 'Cada tarea dice qué hacés ahí y cuál es el paso siguiente, con su botón', title: '«¿Qué querés hacer?»: la tarea del mes en un toque', role: 'Todos', next: 'Calcular, confirmar y cerrar el mes', video: false };
export const api = r => apiBase(r);
export async function run(d) {
  const { page } = d; const grid = page.locator('[data-payroll-task-grid]');
  await d.goto('/nomina'); await grid.waitFor(); await page.getByRole('button', { name: 'Ahora no' }).click().catch(() => {}); await page.waitForTimeout(1200);
  await d.step('Elegí qué querés hacer', 'Arriba de Liquidaciones, «¿Qué querés hacer?» muestra las tareas principales del mes en botones grandes. Se ve sólo la tarea elegida, sin bajar por una página larga.', async () => {
    await grid.scrollIntoViewIfNeeded();
    await d.figure('tareas', [{ at: grid.getByRole('button').first(), text: 'Ver cómo va el mes.' }, { at: grid.getByRole('button', { name: /Calcular/ }).first(), text: 'Calcular un convenio.' }, { at: grid.getByRole('button', { name: /Confirmar y anular/ }).first(), text: 'Confirmar y anular: abre el asistente en su pestaña Confirmar.' }, { at: grid.getByRole('button', { name: /Cerrar el mes/ }).first(), text: 'Cerrar el mes.' }], { clip: [grid], pad: 16 });
  });
  await d.step('Confirmar y anular, directo', '«Confirmar y anular» abre el mismo asistente de Calcular, ya en Confirmar: elegís el mes y «Todos los convenios» y la pantalla busca sola.', async () => {
    await d.click(grid.getByRole('button', { name: /Confirmar y anular/ }).first(), { after: 900 });
    const tab = page.locator('[data-bc-mode=confirm]').first(); await tab.waitFor({ timeout: 10000 });
    await d.figure('confirmar', [{ at: tab, text: 'Ya abre en Confirmar.' }, { at: '[data-bc-agreement]', text: 'Elegí «★ Todos los convenios» para el mes entero.' }], { clip: ['[data-bc-mode=calc]', '[data-bc-agreement]'], pad: 16 });
  });
}

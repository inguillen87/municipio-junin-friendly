// Motivos ya propuestos: ningún paso obliga a escribir; se elige de una lista y se puede agregar una nota.
export const meta = { id: 'motivos', title: 'Motivos ya propuestos', role: 'Todos', video: false, script: 'scripts/verify-reason-defaults-browser.mjs' };
export async function run(d) {
  const { page } = d; const box = n => page.locator(`[data-case=${n}]`);
  await d.first(); await page.waitForFunction(() => window.listo === true && document.querySelectorAll('[data-mc-reason-widget]').length >= 6);
  await page.addStyleTag({ url: '/assets/municontrol-enterprise.css' }).catch(() => {}); await page.addStyleTag({ content: 'body{font-family:Inter,system-ui,sans-serif;background:#f3f6f5}' });
  await d.step('Motivo', '', async () => {
    const b = box('salary'); await b.scrollIntoViewIfNeeded();
    await d.figure('propuesto', [{ at: b.locator('.mc-reason-preview'), text: 'El motivo ya viene escrito: dice qué, qué versión y de qué mes.' }, { at: b.locator('[data-mc-reason-pick]'), text: 'Podés elegir otro de la lista.' }, { at: b.getByText('Agregar una nota (opcional)'), text: 'Una nota, sólo si querés.' }], { clip: [b], pad: 12 });
  });
}

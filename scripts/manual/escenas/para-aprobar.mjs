// «Para aprobar (N)» y «Esperando a otra persona», con el servidor simulado de su verificador.
export const meta = { id: 'para-aprobar', sirve: 'Sirve para que nada quede esperando: ves y aprobás todo lo que preparó otra persona', sigue: 'Después, quien preparó sigue con el paso que corresponde; lo que preparaste vos lo aprueba otra persona', title: 'Aprobar desde «Para aprobar»', role: 'Aprobación', next: 'Confirmar un convenio con sus totales', script: 'scripts/verify-approvals-drawer-browser.mjs' };
export async function run(d) {
  const { page } = d;
  await d.goto('/'); await page.locator('.mc-approve-open').waitFor();
  await d.css('body{font-family:Inter,system-ui,sans-serif;background:#f3f6f5}aside.sidebar{min-height:100vh}aside.sidebar a{color:#fff;text-decoration:none;display:block;padding:8px 4px}main h1{font-size:28px}');
  // La lista se consulta al abrirla: se abre y se cierra una vez para que el número quede a la vista.
  await page.locator('.mc-approve-open').click(); await page.locator('.mc-approve-drawer [data-mine] .mc-approve-row').first().waitFor({ timeout: 30000 });
  await page.locator('.mc-approve-close').click(); await page.waitForFunction(() => document.querySelector('.mc-approve-count')?.textContent === '2', null, { timeout: 30000 });
  await d.step('Mirá el número arriba a la izquierda', 'Arriba de todo, en la barra de la izquierda, «Para aprobar» muestra cuántas cosas esperan tu decisión. En Inicio aparece el mismo aviso.', async () => {
    await d.still(0); await d.spot('.mc-approve-dock', { dur: 2 });
    await d.figure('dock', [{ at: '.mc-approve-open', text: 'Cuántas cosas esperan tu decisión. Está siempre a la vista, en cualquier pantalla.' }, { at: '.mc-approve-waiting', text: 'Lo que preparaste vos y tiene que aprobar otra persona.' }], { clip: ['.mc-approve-dock'], pad: 20 });
    await d.figure('inicio', [{ at: '#inicioParaAprobar button', text: 'En Inicio, el mismo aviso abre la lista.' }], { clip: ['#inicioParaAprobar'], pad: 16 });
  });
  await d.step('Abrí la lista', 'Tocá Para aprobar. Se abre la lista con nombres claros: qué es, de qué mes y cuánto. Abajo, aparte, lo que espera a otra persona.', async () => {
    await d.click('.mc-approve-open', { wait: () => page.locator('.mc-approve-drawer [data-mine] .mc-approve-row').first().waitFor() });
    await d.figure('lista', [{ at: '.mc-approve-drawer [data-mine] .mc-approve-row >> nth=0', text: 'Un convenio calculado para confirmar, con su neto.' }, { at: '.mc-approve-drawer [data-mine] .mc-approve-row >> nth=1', text: 'Un lote de novedades del mes.' }, { at: '.mc-approve-drawer [data-others]', text: '«Esperando a otra persona»: no tenés que hacer nada.' }], { clip: ['.mc-approve-drawer'], pad: 8 });
  });
  await d.step('Ver y aprobar', 'En cada renglón, Ver y aprobar muestra lo mínimo para decidir. Si está bien, tocá Aprobar ahí mismo, sin cambiar de pantalla.', async () => {
    const row = page.locator('[data-mine] .mc-approve-row').nth(1);
    await d.click(row.getByText('Ver y aprobar'));
    await d.figure('ver', [{ at: row.getByRole('button', { name: 'Aprobar' }), text: 'Aprobar ahí mismo. El servidor vuelve a controlar que no lo hayas preparado vos.' }], { clip: [row], pad: 30 });
    await d.click(row.getByRole('button', { name: 'Aprobar' }), { wait: () => page.waitForFunction(() => /Aprobado/.test(document.querySelectorAll('[data-mine] .mc-approve-row')[1]?.innerText || '')) });
  });
  await d.step('Aprobá todo lo que revisaste', 'Si revisaste varias cosas, tildá Lo revisé en cada una y tocá Aprobar todo lo que revisé. El número baja solo.', async () => {
    const row = page.locator('[data-mine] .mc-approve-row').nth(0);
    await d.click(row.getByText('Ver y aprobar')); await d.check(row.getByLabel('Lo revisé'));
    await d.figure('todo', [{ at: row.getByLabel('Lo revisé'), text: 'Tildá «Lo revisé».' }, { at: '[data-approve-reviewed]', text: 'Aprobá de una vez todo lo tildado.' }], { clip: ['.mc-approve-drawer'], pad: 8 });
    await d.click('[data-approve-reviewed]', { wait: () => page.waitForFunction(() => /Listo: aprobado/.test(document.querySelector('.mc-approve-status')?.textContent || ''), null, { timeout: 10000 }) });
    await d.spot('.mc-approve-status', { dur: 1.8 });
    await d.figure('listo', [{ at: '.mc-approve-status', text: 'Listo: lo aprobado sale de la lista.' }], { clip: ['.mc-approve-drawer'], pad: 8 });
  });
  await d.mobile('celular', [], {}, async () => { await page.locator('.mc-approve-drawer').evaluate(el => el.scrollTop = 0); });
}

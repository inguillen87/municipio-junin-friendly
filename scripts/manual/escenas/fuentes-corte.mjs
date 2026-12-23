// Declarar el corte: desde qué mes manda MuniControl y hasta cuándo se lee el archivo de GRH.
export const meta = { id: 'fuentes-corte', title: 'Declarar el corte de las fuentes propias', role: 'Liquidación', video: false, skip: 12, script: 'scripts/verify-own-sources-browser.mjs' };
export async function run(d) {
  const { page } = d; const panel = page.locator('.own-source[data-screen="structure"]');
  await d.goto('/'); await page.addStyleTag({ url: '/assets/municontrol-enterprise.css' }).catch(() => {}); await page.addStyleTag({ content: 'body{background:#f3f6f5;font-family:Inter,system-ui,sans-serif}main>p:first-child{display:none}main{max-width:1000px}' });
  await panel.locator('.own-source-missing li').first().waitFor();
  await d.step('Sin corte', 'Sin corte declarado, la pantalla lo dice y no inventa ceros.', async () => {
    await d.figure('sin-corte', [{ at: panel.locator('.own-source-cutover'), text: '«Sin corte declarado»: todavía no se eligió desde cuándo manda MuniControl.' }, { at: panel.locator('.own-source-missing'), text: 'Lo que falta cargar. Nunca muestra un cero inventado.' }], { clip: [panel], pad: 10 });
  });
  await d.step('Declarar el corte', 'Abrí Declarar el corte, escribí el mes y tocá Declarar corte.', async () => {
    await panel.locator('.own-source-declare summary').click();
    await panel.getByLabel('Mes del corte (mm/aaaa)').fill('7/2008');
    const reason = panel.getByLabel('Motivo (10 a 500 caracteres)'); if (await reason.isVisible().catch(() => false) && !(await reason.inputValue())) await reason.fill('Inicio de la nómina propia en MuniControl');
    await d.figure('declarar', [{ at: panel.getByLabel('Mes del corte (mm/aaaa)'), text: 'El primer mes que se liquida en MuniControl, como mm/aaaa.' }, { at: reason, text: 'Por qué, en una línea.' }, { at: panel.getByRole('button', { name: 'Declarar corte' }), text: 'Declarar corte.' }], { clip: [panel.locator('.own-source-declare')], pad: 16 });
    await panel.getByRole('button', { name: 'Declarar corte' }).click(); await panel.getByText('Corte registrado: 01/07/2008.').waitFor();
    await d.figure('registrado', [{ at: panel.getByText('Corte registrado: 01/07/2008.'), text: 'Queda registrado el corte, con fecha y quién lo declaró.' }], { clip: [panel], pad: 10 });
  });
}

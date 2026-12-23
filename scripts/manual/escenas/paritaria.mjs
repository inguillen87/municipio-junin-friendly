// Simulador de paritaria: cuánto cuesta un aumento, un bono o una garantía sobre el último mes cerrado.
import { estiloGeneral } from './_comun.mjs';
import { OWN_MANUAL_READ } from '../../../assets/own-manual-source-model.js';
export const meta = { id: 'paritaria', sirve: 'Sirve para saber cuánto cuesta un aumento antes de acordarlo. Es una simulación: no cambia ningún sueldo ni el maestro', sigue: 'Si se acuerda, Liquidación propone la escala nueva en el maestro y otra persona la aprueba', title: 'Simular una paritaria', role: 'Intendencia y Hacienda', next: 'El Tablero del Intendente', script: 'scripts/verify-paritaria-sim-browser.mjs' };
export async function run(d) {
  const { page } = d; const host = page.locator('#simulador-paritaria'); const ps = k => host.locator('[data-ps-' + k + ']');
  // La cuenta de ejemplo con permiso de leer los cierres (el verificador lo da recién después de probar la negativa).
  await page.route('**/api/internal-auth', r => r.fulfill({ json: { ok: true, authenticated: true, sessionVersion: 2, expiresAt: new Date(Date.now() + 3600e3).toISOString(), user: { id: 'ejemplo', email: 'hacienda@ensayo.example' }, access: { context: 'tenant', tenant: { id: '00000000-0000-4000-8000-000000000001', roleKey: 'payroll' }, tenantCapabilities: [...OWN_MANUAL_READ, 'workforce.employee.read', 'payroll.parameter.read'], platformCapabilities: [], platformRoles: [] } } }));
  await d.goto('/'); await page.waitForFunction(() => window.mounted === true); await estiloGeneral(page, 'main{max-width:1180px}');
  await d.step('Elegí el mes cerrado', 'En Liquidaciones, Reportes, Simulador de paritaria, elegí el último mes cerrado y tocá Cargar. Abrir la pantalla no lee nada: lee recién cuando cargás.', async () => {
    await d.still(0); await d.type(ps('period'), '2026-08');
    await d.click(ps('load'), { wait: () => page.waitForFunction(() => !document.querySelector('[data-ps-result]').hidden, null, { timeout: 60000 }), after: 600 });
    await d.figure('cargado', [{ at: ps('period'), text: 'El mes cerrado sobre el que se simula.' }, { at: ps('summary'), text: 'Qué leyó: liquidación, personas y escala del maestro.' }], { clip: [ps('period'), ps('summary')], pad: 24 });
  });
  await d.step('Elegí el aumento y a quién alcanza', 'Elegí porcentaje o monto fijo, el valor y los convenios o clases. El resultado se actualiza solo.', async () => {
    await d.spot(ps('scope'), { dur: 1.6 });
    await d.figure('alcance', [{ at: host.locator('[data-ps-mode][value="percent"]'), text: 'Porcentaje o monto fijo.' }, { at: ps('value'), text: 'El valor del aumento.' }, { at: ps('scope'), text: 'Convenios y clases alcanzados.' }], { clip: [ps('value'), ps('scope')], pad: 24 });
  });
  await d.step('Mirá el costo', 'Arriba ves el costo mensual, el anual con aguinaldo, las contribuciones y cuántas personas alcanza. Abajo, la escala actual y la simulada.', async () => {
    await d.spot(ps('kpis'), { dur: 2.4, zoom: 1.25 });
    await d.figure('costo', [{ at: ps('kpis'), text: 'Costo mensual, anual con aguinaldo, contribuciones y personas.' }, { at: ps('compare'), text: 'Comparado con lo que costó el mes cerrado.' }], { clip: [ps('kpis'), ps('compare')], pad: 24 });
  });
  await d.step('Probá un bono y una garantía', 'Podés sumar un bono no remunerativo y una garantía mínima: dice cuántas personas llegan a la garantía.', async () => {
    await d.type(ps('bonus'), '20.000'); await d.type(ps('guarantee'), '900.000');
    await page.waitForFunction(() => /llegan a la garantía/.test(document.querySelector('[data-ps-kpis]').textContent));
    await d.spot(ps('kpis'), { dur: 2 });
    await d.figure('bono', [{ at: ps('bonus'), text: 'Bono por persona.' }, { at: ps('guarantee'), text: 'Garantía mínima.' }, { at: ps('kpis'), text: 'El costo con todo junto.' }], { clip: [ps('bonus'), ps('kpis')], pad: 24 });
  });
  await d.step('Bajalo en PDF o Excel', 'Con los botones de abajo bajás la simulación en PDF o en Excel para llevar a la reunión. No cambia ningún sueldo.', async () => {
    const b = host.locator('[data-ps-pdf], [data-ps-xlsx]').first(); await d.spot(b, { dur: 1.6 });
    await d.figure('descargar', [{ at: b, text: 'PDF o Excel. Es una simulación: no toca ninguna liquidación.' }], { clip: [ps('table')], pad: 16 });
  });
  await d.mobile('celular', [], { clip: [ps('kpis')], pad: 8 });
}

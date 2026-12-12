// Asistente con IA: preguntas sobre la gestión, respondidas con las fuentes internas y su corte.
export const meta = { id: 'asistente', sirve: 'Sirve para responder preguntas sobre la gestión con las fuentes internas. No cambia datos', sigue: 'Si hace falta actuar, abrí la pantalla que sugiere y hacé el paso ahí', title: 'Preguntarle al asistente', role: 'Todos', next: 'Volvé al manual' };
const respuesta = { ok: true, intent: 'payroll_control', mode: 'deterministic', topic: 'payroll_control',
  answer: 'En el último mes cerrado (octubre de 2026) se liquidaron 292 contratos del ejemplo, con un neto de $ 232.814,55. Noviembre de 2026 todavía se está cerrando.',
  steps: ['Para ver el detalle por convenio, abrí Liquidaciones, Reportes.', 'Para comparar contra GRH, abrí Liquidaciones, Consultas, Comparar liquidaciones.'], targetPath: '/nomina#reportes', relatedSections: [],
  sources: [{ label: 'Cierres propios de MuniControl', asOf: '2026-11-30' }], asOf: '2026-11-30', queryPlan: null, conversationContext: null,
  privacy: { internalSessionRequired: true, nominalDataExternalized: false, rawUserMessageSentExternally: false }, provider: { externalProviderUsed: false } };
export async function api({ u, method }) {
  if (u.pathname === '/api/internal-assistant') return method === 'POST' ? (await new Promise(r => setTimeout(r, 900)), respuesta) : { ok: true, authenticated: true, capabilities: [{ intent: 'payroll_control', externalEnhancement: true }, { intent: 'help_navigation', externalEnhancement: false }] };
  return undefined;
}
export async function run(d) {
  const { page } = d;
  await d.goto('/asistente'); await page.waitForFunction(() => document.getElementById('pageTitle') && !document.getElementById('pageTitle').closest('[hidden]'), null, { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(1200);
  const input = page.locator('textarea, input[type=text]').filter({ visible: true }).first();
  await d.step('Escribí la pregunta', 'Abrí el asistente desde el menú, Sistema y ayuda. Escribí la pregunta como la dirías, por ejemplo: cuánto se pagó el último mes.', async () => {
    await d.still(0); await d.type(input, '¿Cuánto se pagó de sueldos el último mes cerrado?', { chunk: 6 });
    await d.figure('pregunta', [{ at: input, text: 'La pregunta, como la dirías.' }]);
  });
  await d.step('Leé la respuesta y sus fuentes', 'La respuesta dice de dónde sale y hasta qué fecha. Si querés seguir, te dice a qué pantalla ir. No muestra datos de personas a quien no tiene permiso.', async () => {
    await input.press('Enter'); await page.locator('.message').filter({ hasText: '232.814,55' }).first().waitFor({ timeout: 15000 }); await page.waitForTimeout(400); await d.still();
    const msg = page.locator('.message').filter({ hasText: '232.814,55' }).first();
    await d.spot(msg, { dur: 3 });
    await d.figure('respuesta', [{ at: msg, text: 'La respuesta, con los pasos para seguir y la fuente con su fecha de corte.' }]);
  });
}

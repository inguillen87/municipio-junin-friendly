// Motivos predefinidos en un navegador real (decisión del dueño 03/12/2026: ningún paso obliga a escribir).
// 1) Una página sintética con los patrones de las pantallas reales (aprobar/rechazar, decisión por lista, anulación,
//    motivo codificado, texto propuesto por la pantalla, campos que no son motivos) y la validación de sus módulos.
// 2) El panel real «Condiciones salariales» con sus consultas sintéticas: se prepara y se registra una propuesta sin
//    tocar el fundamento, y el cuerpo enviado lleva un motivo válido para el servidor.
// No hay API municipal, SQL, sesión real ni datos de personas; ninguna escritura llega a un servidor.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {syntheticConditionsBootstrap, syntheticConditionsDetail} from '../tests/fixtures/own-contract-salary-conditions-synthetic.js';

const root = path.resolve(import.meta.dirname, '..');
const output = path.join(root, 'verification', 'reason-defaults'); fs.mkdirSync(output, {recursive: true});
const origin = 'https://reason-defaults.invalid', checks = [], errors = [];
const check = (ok, name) => { assert.ok(ok, name); checks.push(name); };
const serverAccepts = r => typeof r === 'string' && r === r.trim() && r === r.normalize('NFC') && r.length >= 10 && r.length <= 500 && !/[<>\u0000-\u001f\u007f]/.test(r);

// Cada «Enviar» valida como las pantallas reales (10 a 1000 caracteres, sin < ni >) y deja el cuerpo en window.sent.
const synthetic = `<!doctype html><html lang="es"><meta charset="utf-8"><title>QA sintético · motivos</title>
<body style="font:16px system-ui;max-width:900px;margin:0 auto;padding:16px"><main><h1>Pantalla sintética de motivos</h1>
<section data-case="salary"><h2>Maestro salarial</h2><label>Período<input type="month" value="2026-11"></label>
 <label>Versión en revisión<select><option>Versión 20 · pendiente</option></select></label>
 <fieldset><legend>Decisión sobre la versión</legend><label><input type="checkbox" data-ok>Revisé la versión completa, sus cambios, las vigencias, los respaldos y el fundamento.</label>
 <label>Motivo de la decisión<textarea data-reason minlength="10" maxlength="1000" required></textarea></label>
 <button type="button" data-send="approve">Aprobar versión</button><button type="button" data-send="reject">Rechazar versión</button><p data-out></p></fieldset></section>
<section data-case="decision"><h2>Condiciones del período</h2><fieldset><legend>Revisión por otra persona</legend>
 <label>Decisión<select data-decision><option value="">Elegir…</option><option value="approve">Aprobar condiciones</option><option value="reject">Rechazar propuesta</option></select></label>
 <label>Fundamento de la decisión<textarea data-reason minlength="10" maxlength="1000"></textarea></label><button type="button" data-send="decide">Comparar decisión</button><p data-out></p></fieldset></section>
<section data-case="annul"><h2>Liquidación mensual</h2><label for="annulReason">Motivo de la anulación</label><textarea id="annulReason" data-reason maxlength="120" aria-describedby="annulHelp"></textarea><small id="annulHelp">Entre 10 y 120 caracteres.</small>
 <button type="button" data-send="annul">Anular liquidación</button><p data-out></p></section>
<section data-case="coded"><h2>Catálogo de tiempo</h2><label>Motivo<select data-code><option value="doc">Documentación nueva</option><option value="err">Error de carga</option></select></label>
 <label>Fundamento<textarea data-reason minlength="10" maxlength="500" required></textarea></label><button type="button" data-send="coded">Registrar decisión</button><p data-out></p></section>
<section data-case="module"><h2>Cálculo por convenio</h2><label>Motivo de la confirmación<textarea data-reason data-mc-reason="module" maxlength="500"></textarea></label>
 <button type="button" data-propose>Terminar cálculo</button><button type="button" data-send="confirm">Confirmar todas las tandas</button><p data-out></p></section>
<section data-case="clears"><h2>Novedades del mes</h2><form><label>Fundamento de la propuesta<input type="text" data-reason minlength="10" maxlength="500" required></label><button>Presentar propuesta</button></form><p data-out></p></section>
<section data-case="others"><h2>Datos que no son motivos</h2><label>Observación (opcional)<textarea data-keep></textarea></label><label>Motivo de selección<input type="text" data-keep></label>
 <label>Observación<textarea data-keep></textarea></label><label>Buscar<input type="search" data-keep></label></section>
</main>
<script type="module">
window.sent = [];
const send = (box, kind) => { const field = box.querySelector('[data-reason]'), reason = field.value.trim(), out = box.querySelector('[data-out]');
  if (reason.length < 10 || reason.length > 1000 || /[<>]/.test(reason)) { out.textContent = 'Escribí un motivo de 10 caracteres o más.'; return; }
  window.sent.push({kind, decision: box.querySelector('[data-decision]')?.value ?? null, reason}); out.textContent = 'Enviado'; };
for (const box of document.querySelectorAll('[data-case]')) {
  for (const b of box.querySelectorAll('[data-send]')) b.addEventListener('click', () => send(box, b.dataset.send));
  box.querySelector('form')?.addEventListener('submit', e => { e.preventDefault(); send(box, 'form'); e.target.querySelector('[data-reason]').value = ''; });
}
document.querySelector('[data-propose]').addEventListener('click', () => { document.querySelector('[data-case=module] [data-reason]').value = 'Liquidación mensual 2026-11 de CONVENIO QA: 10 personas. Totales revisados.'; });
await import('/assets/reason-defaults.js'); window.listo = true;
</script></body></html>`;

const conditions = syntheticConditionsBootstrap(12); conditions.source.subjects.forEach((s, i) => { s.employeeName = 'Agente exclusivamente sintético ' + (i + 1); });
const panelPage = `<!doctype html><html lang="es"><meta charset="utf-8"><title>QA sintético · Condiciones salariales</title><body style="margin:0;font:16px system-ui"><main style="max-width:1180px;margin:0 auto;padding:16px"><h1>Condiciones salariales</h1><div id="host"></div></main>
<script type="module">import {mountOwnContractSalaryConditions} from '/assets/own-contract-salary-conditions-panel.js';import '/assets/reason-defaults.js';mountOwnContractSalaryConditions(document.getElementById('host'));document.dispatchEvent(new CustomEvent('taskchange',{detail:{id:'condiciones'}}));window.listo=true;</script></body></html>`;

const browser = await chromium.launch({headless: true, ...(process.env.BROWSER_EXECUTABLE ? {executablePath: process.env.BROWSER_EXECUTABLE} : {})});
try {
  const context = await browser.newContext({viewport: {width: 1280, height: 900}, locale: 'es-AR', reducedMotion: 'reduce', serviceWorkers: 'block'});
  const posted = [];
  await context.route('**/*', route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin !== origin) return route.abort();
    if (u.pathname === '/sintetica') return route.fulfill({status: 200, contentType: 'text/html', body: synthetic});
    if (u.pathname === '/condiciones') return route.fulfill({status: 200, contentType: 'text/html', body: panelPage});
    if (u.pathname === '/api/internal-auth') return route.fulfill({json: {ok: true, authenticated: true, sessionVersion: 2, user: {id: 'qa', email: 'qa@example.invalid'}, access: {context: 'tenant', tenant: {id: '50000000-0000-4000-8000-000000000001', roleKey: 'QA'}, tenantCapabilities: ['workforce.employee.read', 'payroll.parameter.read', 'payroll.calculation.nominal.read', 'payroll.parameter.prepare', 'payroll.parameter.approve'], platformCapabilities: [], platformRoles: []}, expiresAt: new Date(Date.now() + 3600000).toISOString()}});
    if (u.pathname === '/api/internal-own-contract-salary-conditions') {
      if (req.method() !== 'GET') { posted.push(JSON.parse(req.postData() || '{}')); return route.fulfill({status: 503, json: {ok: false, error: 'Esta verificación no registra nada.'}}); }
      return route.fulfill({json: {ok: true, data: u.searchParams.get('resource') === 'detail' ? syntheticConditionsDetail(conditions) : conditions}});
    }
    if (u.pathname.startsWith('/api/')) return route.fulfill({status: 403, json: {ok: false, error: 'API ajena a esta prueba sintética.'}});
    const file = path.resolve(root, u.pathname.slice(1));
    if (req.method() !== 'GET' || !file.startsWith(path.join(root, 'assets') + path.sep) || !fs.existsSync(file)) return route.fulfill({status: 404, body: ''});
    return route.fulfill({status: 200, contentType: path.extname(file) === '.css' ? 'text/css' : 'text/javascript', body: fs.readFileSync(file)});
  });
  const page = await context.newPage(); page.setDefaultTimeout(10000);
  page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error' && !/503|Failed to load resource/.test(m.text())) errors.push(m.text()); });

  // --- 1. Patrones de las pantallas reales -------------------------------------------------------------------------
  await page.goto(origin + '/sintetica'); await page.waitForFunction(() => window.listo === true && document.querySelectorAll('[data-mc-reason-widget]').length >= 6);
  const box = name => page.locator(`[data-case=${name}]`), reasonOf = name => box(name).locator('[data-reason]'), sent = () => page.evaluate(() => window.sent);
  check(await page.locator('[data-mc-reason-widget]').count() === 6, 'los seis campos de motivo se reemplazan por el selector y la nota');
  check(await box('others').locator('[data-mc-reason-widget]').count() === 0 && await page.locator('[data-keep]').evaluateAll(f => f.every(x => !x.value && !x.classList.contains('mc-reason-sr') && !x.closest('.mc-reason-sr'))), 'observaciones opcionales, «Motivo de selección», una observación libre y la búsqueda quedan como estaban');
  for (const name of ['salary', 'decision', 'annul', 'coded', 'clears']) {
    const v = await reasonOf(name).inputValue();
    check(serverAccepts(v), `«${name}»: el motivo se completa solo y es válido para el servidor (${v.length} caracteres)`);
  }
  check(await reasonOf('module').inputValue() === '', 'si la pantalla propone su propio texto, no se le adelanta uno genérico');
  check(await box('salary').locator('.mc-reason-preview').innerText() === 'Aprobación de la versión 20 — Maestro salarial, período 2026-11. Revisado: coincide con la documentación del período.', 'el propuesto dice acción, versión, pantalla y período, y se muestra lo que se registra');
  check(await box('salary').locator('label', {hasText: 'Motivo de la decisión'}).evaluate(l => l.getBoundingClientRect().height <= 1) && await box('salary').locator('.mc-reason-note').evaluate(d => d.querySelector('[data-mc-reason-note]').hidden && d.querySelector('button').getAttribute('aria-expanded') === 'false'), 'el campo de texto libre no ocupa lugar y la nota llega plegada');
  check(await box('annul').locator('#annulHelp').isHidden(), 'la ayuda «Entre 10 y … caracteres» se retira');
  const full = 'Revisé la versión completa, sus cambios, las vigencias, los respaldos y el fundamento.';
  check(await box('salary').locator('label', {has: page.locator('[data-ok]')}).innerText() === 'Revisé la versión completa.' && await box('salary').getByRole('checkbox', {name: full, exact: true}).count() === 1, 'el tilde «Revisé…» muestra un texto corto y conserva el completo como nombre de la casilla');
  await page.screenshot({path: path.join(output, 'sintetica.png'), fullPage: true});
  await page.setViewportSize({width: 390, height: 844}); await page.waitForTimeout(100);
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('[data-mc-reason-widget]')].every(w => w.getBoundingClientRect().right <= innerWidth)), 'a 390 px el selector de motivos no desborda la pantalla');
  await page.screenshot({path: path.join(output, 'sintetica-390.png'), fullPage: true}); await page.setViewportSize({width: 1280, height: 900});

  // Aprobar y rechazar sin escribir nada.
  await box('salary').locator('[data-ok]').check(); await box('salary').getByRole('button', {name: 'Aprobar versión'}).click();
  let last = (await sent()).at(-1); check(last.kind === 'approve' && last.reason.startsWith('Aprobación de la versión 20') && serverAccepts(last.reason), 'aprobar sin tocar el motivo envía el propuesto');
  await box('salary').getByRole('button', {name: 'Rechazar versión'}).click();
  last = (await sent()).at(-1); check(last.kind === 'reject' && last.reason.startsWith('Rechazo de la versión 20 — Maestro salarial') && !/Revisado: coincide/.test(last.reason) && serverAccepts(last.reason), 'rechazar nunca envía el texto de aprobación: el propuesto pasa a ser de rechazo');
  // Elegir un motivo frecuente y agregar una nota.
  await box('salary').getByRole('button', {name: 'Aprobar versión'}).click();
  const pick = box('salary').locator('[data-mc-reason-pick]');
  check(await pick.locator('option').count() === 4, 'aprobar ofrece el propuesto y tres motivos frecuentes');
  await pick.selectOption('1'); await box('salary').getByText('Agregar una nota (opcional)').click(); await box('salary').locator('[data-mc-reason-note]').fill('Ver expediente <QA>\nsintético');
  await box('salary').getByRole('button', {name: 'Aprobar versión'}).click();
  last = (await sent()).at(-1); check(last.reason === 'Aprobación de la versión 20 — Maestro salarial, período 2026-11. Revisado contra el período anterior: los cambios son los esperados. Nota: Ver expediente QA sintético' && serverAccepts(last.reason), 'un motivo frecuente y la nota opcional quedan registrados, sin signos que el servidor rechaza');

  // Decisión por lista: el motivo sigue a la decisión elegida.
  await box('decision').locator('[data-decision]').selectOption('reject'); await page.waitForTimeout(50);
  check((await reasonOf('decision').inputValue()).startsWith('Rechazo — Condiciones del período.'), 'al elegir «Rechazar» en la lista, el propuesto pasa a ser de rechazo');
  await box('decision').locator('[data-decision]').selectOption('approve'); await page.waitForTimeout(50);
  await box('decision').getByRole('button', {name: 'Comparar decisión'}).click();
  last = (await sent()).at(-1); check(last.decision === 'approve' && last.reason.startsWith('Aprobación — Condiciones del período.') && serverAccepts(last.reason), 'al volver a «Aprobar», el propuesto vuelve a ser de aprobación');

  // Anulación con un máximo corto; motivo codificado; formulario que se limpia al enviar.
  await box('annul').getByRole('button', {name: 'Anular liquidación'}).click();
  last = (await sent()).at(-1); check(last.kind === 'annul' && last.reason.startsWith('Anulación — Liquidación mensual') && last.reason.length <= 120 && serverAccepts(last.reason), 'anular envía un propuesto de anulación dentro del máximo del campo');
  await box('coded').locator('[data-code]').selectOption('err'); await page.waitForTimeout(800);
  await box('coded').getByRole('button', {name: 'Registrar decisión'}).click();
  last = (await sent()).at(-1); check(last.reason.includes('Motivo: Error de carga.') && serverAccepts(last.reason), 'el motivo codificado elegido se nombra en el texto');
  await box('clears').getByRole('button', {name: 'Presentar propuesta'}).click();
  last = (await sent()).at(-1); check(last.kind === 'form' && last.reason.startsWith('Propuesta — Novedades del mes.'), 'un formulario se envía sin escribir');
  await page.waitForTimeout(800); check(serverAccepts(await reasonOf('clears').inputValue()), 'si la pantalla vacía el campo al terminar, el propuesto vuelve solo');

  // Texto propuesto por la pantalla: se adopta tal cual.
  await box('module').getByRole('button', {name: 'Terminar cálculo'}).click(); await page.waitForTimeout(800);
  check((await box('module').locator('.mc-reason-preview').innerText()).startsWith('Liquidación mensual 2026-11 de CONVENIO QA'), 'el texto que propone la pantalla se muestra como lo que se registra');
  await box('module').getByRole('button', {name: 'Confirmar todas las tandas'}).click();
  last = (await sent()).at(-1); check(last.reason === 'Liquidación mensual 2026-11 de CONVENIO QA: 10 personas. Totales revisados.', 'y se envía exactamente ese texto');
  // Quien prefiere escribir en el campo original (o una prueba automática) sigue pudiendo: su texto se envía tal cual.
  await reasonOf('salary').fill('Texto escrito a mano exclusivamente sintético'); await box('salary').getByRole('button', {name: 'Aprobar versión'}).click();
  last = (await sent()).at(-1); check(last.reason === 'Texto escrito a mano exclusivamente sintético', 'un texto puesto en el campo original se respeta');
  check(!(await sent()).some(s => !serverAccepts(s.reason)) && !(await page.locator('[data-out]').allInnerTexts()).some(t => t.startsWith('Escribí')), `ningún envío pidió escribir (${(await sent()).length} envíos)`);

  // --- 2. Panel real: preparar y registrar sin escribir el fundamento ----------------------------------------------
  await page.goto(origin + '/condiciones');
  const s = key => page.locator(`[data-conditions-${key}]`), idle = () => page.waitForFunction(() => document.querySelector('.own-salary-conditions')?.getAttribute('aria-busy') === 'false');
  await page.waitForFunction(() => window.listo === true); await page.locator('details[data-salary-conditions-legacy] > summary').click();
  await page.waitForFunction(() => document.querySelector('[data-conditions-target]')?.disabled === false); await idle();
  await s('period').fill('2026-10'); await s('refresh').click(); await idle(); await s('content').waitFor({state: 'visible'});
  check(await page.locator('.own-salary-conditions [data-mc-reason-widget]').count() === 2, 'panel real: «Fundamento de la preparación» y «de la decisión» muestran el selector');
  const prepared = await s('reason').inputValue();
  check(prepared.startsWith('Propuesta — ') && prepared.includes('período 2026-10') && serverAccepts(prepared), 'panel real: el fundamento de la preparación se completa solo con el período (' + prepared + ')');
  const rows = s('rows').locator('article'); await rows.first().locator('summary').click();
  await rows.first().getByLabel('Antigüedad parcial en años (vacío: sin informar)', {exact: true}).fill('3');
  await page.locator('.own-salary-conditions').getByText(/^Usar una constancia común/).click(); await s('common-date').fill('2026-10-01'); await s('common-reference').fill('Constancia común exclusivamente sintética QA'); await s('evidence').click();
  await s('prepare').click(); await idle(); await s('comparison').waitFor({state: 'visible'});
  check(await s('comparison').isVisible(), 'panel real: «Comparar conjunto completo» abre la comparación sin haber escrito nada');
  await s('confirm').check(); await s('send').click(); await idle(); await page.waitForTimeout(300);
  const body = posted.at(-1)?.payload;
  check(body?.command === 'propose' && body.reason === prepared && serverAccepts(body.reason), 'panel real: el cuerpo enviado lleva el fundamento propuesto, válido para el servidor');
  await page.screenshot({path: path.join(output, 'condiciones.png'), fullPage: false});

  check(errors.length === 0, 'sin errores de página: ' + errors.join(' | '));
} finally { await browser.close(); }
fs.writeFileSync(path.join(output, 'resultado.json'), JSON.stringify({checks}, null, 2));
console.log(checks.map(c => '✓ ' + c).join('\n')); console.log(`Motivos predefinidos: ${checks.length} comprobaciones en verde.`);

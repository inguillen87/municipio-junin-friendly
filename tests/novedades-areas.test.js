// Novedades y Liquidaciones sin scroll interminable: «¿Qué querés hacer?» con un botón grande por área, tablas largas
// de a 10 filas con «Mostrar 10 más», decisiones del lote arriba y un acuse grande después de cada acción importante.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { NOVELTY_AREAS, noveltyAreaFor } from '../assets/novedades-tabs.js';
import { plainFailure } from '../assets/action-ack.js';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const noDoc = { getElementById: () => null };

test('Novedades: seis áreas en lenguaje llano, en el orden pedido', () => {
  assert.deepEqual(NOVELTY_AREAS.map(a => a.id), ['aprobar', 'preparar', 'cargar', 'lotes', 'fijas', 'archivos']);
  assert.deepEqual(NOVELTY_AREAS.map(a => a.label), ['Aprobar lo del mes', 'Preparar el mes', 'Cargar novedades a uno o varios legajos', 'Ver y cancelar lotes guardados', 'Novedades fijas', 'Archivos, relojes y lotes anteriores']);
  for (const a of NOVELTY_AREAS) {
    assert.ok(a.hint.length >= 20 && a.hint.length <= 70, a.id + ': una línea de ayuda');
    assert.doesNotMatch(a.label + ' ' + a.hint, /tenant|payload|snapshot|endpoint|API|batch/i, a.id + ': sin jerga');
  }
  const page = read('novedades-nomina.html');
  for (const a of NOVELTY_AREAS) for (const sel of a.panels) if (!['#aprobar', '#aguinaldo', '#docentes', '#diciembre', '#arraigo-garantia', '#convivencia-grh'].includes(sel)) assert.ok(page.includes('id="' + sel.slice(1) + '"'), sel + ' existe en la pantalla');
});

test('Novedades: los enlaces de siempre abren el área que contiene su bloque', () => {
  const hrefs = [...read('assets/approvals-inbox-model.js').matchAll(/'\/novedades(?:\?batchId=' \+ b\.id \+ ')?#([\w-]+)'/g)].map(m => m[1]);
  assert.deepEqual([...new Set(hrefs)].sort(), ['fixedNovelties', 'lotes', 'monthlyAnnul', 'monthlyCorrection', 'ownNativeBulkNovelties']);
  const expected = { ownNativeBulkNovelties: 'lotes', fixedNovelties: 'fijas', lotes: 'lotes', monthlyAnnul: 'lotes', monthlyCorrection: 'lotes', monthlyDecisions: 'lotes', aprobar: 'aprobar', 'para-aprobar': 'aprobar',
    aguinaldo: 'preparar', docentes: 'preparar', diciembre: 'preparar', 'arraigo-garantia': 'preparar', 'convivencia-grh': 'preparar', preparar: 'preparar', cargar: 'cargar', fijas: 'fijas', archivos: 'archivos', noveltyReferenceWorkspace: 'archivos' };
  for (const [hash, area] of Object.entries(expected)) assert.equal(noveltyAreaFor(hash, noDoc), area, '#' + hash);
  assert.equal(noveltyAreaFor('desconocido', noDoc), null);
  // Las tarjetas, el menú de tareas y la guía del mes enlazan a #aprobar, #aguinaldo, #docentes…
  for (const m of read('assets/work-area-model.js').matchAll(/'\/novedades-nomina\.html#([\w-]+)'/g)) assert.ok(noveltyAreaFor(m[1], noDoc), '#' + m[1]);
});

test('Novedades: la grilla son botones reales con aria-pressed y aria-controls, Atrás/Adelante y ?batchId=', () => {
  const grid = read('assets/task-grid.js'), tabs = read('assets/novedades-tabs.js'), css = read('assets/task-grid.css');
  assert.match(grid, /b\.type = 'button'/); assert.match(grid, /setAttribute\('aria-pressed', 'false'\)/); assert.match(grid, /setAttribute\('aria-controls', item\.controls\)/);
  assert.match(grid, /ArrowRight: at \+ 1/);
  assert.match(tabs, /history\.pushState\(null, '', location\.pathname \+ location\.search \+ '#' \+ id\)/);
  assert.match(tabs, /addEventListener\('hashchange', followHash\); addEventListener\('popstate', followHash\);/);
  assert.match(tabs, /query\.has\('batchId'\) \? 'lotes'/);
  assert.match(tabs, /e\.target\.closest\?\.\('\[data-approve-jump\]'\)/); // «Ver y aprobar ahora» trae «Aprobar lo del mes»
  assert.match(tabs, /if \(banner && !banner\.hidden && !chosen && !deep && current !== 'aprobar'\) show\('aprobar'\)/);
  assert.match(css, /grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,260px\),1fr\)\)/);
  assert.match(css, /\.mc-task-grid-hint\{font-size:1\.05rem/);
  assert.match(css, /@media\(max-width:640px\)\{\.mc-task-grid\{padding:12px\}\.mc-task-grid-list\{grid-template-columns:1fr\}/);
  assert.doesNotMatch(grid + tabs, /\bfetch\s*\(|localStorage|sessionStorage|innerHTML/);
  const panel = read('assets/own-payroll-novelties-panel.js');
  assert.match(panel, /if\(wanted&&boot\.batches\.some\(b=>b\.id===wanted\)\)\$\('batch'\)\.value=wanted;/);
  assert.match(panel, /<section data-n-batches id="lotesGuardados"/);
  assert.match(read('assets/payroll-novelty-workbench.js'), /\(document\.querySelector\('\[data-novedades-tabs\]'\)\?\?head\)\.after\(callout\)/);
  for (const asset of ['assets/task-grid.js', 'assets/task-grid.css', 'assets/action-ack.js', 'assets/action-ack.css']) assert.ok(read('scripts/build-friendly.mjs').includes("'" + asset + "'"), asset + ' se publica');
});

test('Lote abierto: resumen de una línea y decisiones arriba; tablas largas de a 10 con «Mostrar 10 más»', () => {
  const panel = read('assets/own-payroll-novelties-panel.js');
  const batches = panel.match(/<section data-n-batches[^`]*?<\/section>/)[0];
  assert.ok(batches.indexOf('data-n-detail-line') < batches.indexOf('data-n-decisions') && batches.indexOf('data-n-decisions') < batches.indexOf('<div data-n-detail>'), 'resumen, decisiones y después la tabla');
  assert.match(panel, /body\.dataset\.mcPager='10';body\.dataset\.mcPagerMode='more';/);
  assert.match(panel, /<button type="button" data-n-review class="primary own-novelties-big">Revisar y guardar<\/button><div data-n-rows><\/div>/);
  assert.doesNotMatch(panel, /data-n-row-previous|rowPage/);
  const pager = read('assets/list-pager.js');
  assert.match(pager, /'Mostrando ' \+ shown\.size \+ ' de ' \+ matched\.length \+ ' ' \+ noun/);
  assert.match(pager, /grow\.textContent = 'Mostrar ' \+ step \+ ' más'; every\.textContent = 'Mostrar todas \(' \+ matched\.length \+ '\)'/);
  const page = read('novedades-nomina.html');
  for (const id of ['batchRows', 'previewRows', 'detailRows']) assert.match(page, new RegExp('<tbody id="' + id + '" data-mc-pager="10" data-mc-pager-mode="more"'));
  assert.ok(page.indexOf('<div class="detail-toolbar">') < page.indexOf('<section id="savedReviewPanel"'), 'decisiones del lote anterior arriba de sus filas');
});

test('Liquidaciones: «¿Qué querés hacer?» con las tareas principales, que abre cada una con su dirección', () => {
  const nav = read('assets/payroll-navigation.js');
  assert.match(nav, /import \{mountTaskGrid\} from '\.\/task-grid\.js';/);
  for (const id of ['resumen', 'calculo', 'decisiones', 'cierre', 'recibos', 'reportes', 'banco']) assert.match(nav, new RegExp("\\['" + id + "','[^']+','[^']+'\\]"));
  assert.match(nav, /onPick:id=>workspace\.activate\(id,true\)/);
  assert.match(nav, /workspaceHost\.addEventListener\('taskchange',sync\)/);
});

test('Acuse grande: alertdialog verde o rojo con «Entendido», en palabras y sin códigos', () => {
  const ack = read('assets/action-ack.js');
  assert.match(ack, /box\.setAttribute\('role', 'alertdialog'\); box\.setAttribute\('aria-modal', 'true'\);/);
  assert.match(ack, /ok\.textContent = 'Entendido'/); assert.match(ack, /b\.textContent = 'QUÉ HACER: '/);
  assert.doesNotMatch(ack, /innerHTML|fetch\s*\(|localStorage/);
  assert.deepEqual(plainFailure(Object.assign(Error('OWN_NOVELTY_STALE'), { status: 409 })).what, 'Alguien cambió los mismos datos mientras tanto.');
  assert.equal(plainFailure(Object.assign(Error('x'), { status: 403 })).what, 'Tu usuario no tiene permiso para este paso.');
  assert.match(plainFailure(Object.assign(Error('El período está cerrado'), { status: 422 })).what, /^El período está cerrado\.$/);
  assert.match(plainFailure(Object.assign(Error('cortado'), { name: 'AbortError' })).todo, /Recuperar el mismo intento/);
  // Dónde se usa: novedades propias, aprobar (cajón y «Aprobar todo»), tarjetas «Preparar…» y confirmar/anular de Liquidaciones.
  assert.match(read('assets/own-payroll-novelties-panel.js'), /if\(receipt&&live\(\)\)ackReceipt\(command\);/);
  assert.match(read('assets/own-payroll-novelties-panel.js'), /DONE=\{prepare:'se guardó el lote',submit:'se envió a aprobación el lote',approve:'se aprobó el lote',reject:'se rechazó el lote',cancel:'se canceló el lote'\}/);
  assert.match(read('assets/approvals-drawer.js'), /else if\(ok\)ackDone\(/);
  assert.match(read('assets/approvals-quick.js'), /else if\(ok\)ackDone\('Listo: '/);
  assert.match(read('assets/card-plain.js'), /export function cardOutcome\(status, text\) \{ status\(text\); ackFromText\(text\); return text; \}/);
  for (const f of ['sac-prepare-panel', 'diciembre-2026-panel', 'grh-coexistence-panel', 'arraigo-garantia-panel', 'docentes-enable-panel', 'month-prepare']) assert.match(read('assets/' + f + '.js'), /cardOutcome\(/, f);
  assert.match(read('assets/own-payroll-liquidation-panel.js'), /ackLiq\(v\);\}\}catch\(e\)\{ackLiqFailure\(e,command\);throw e;\}/);
  assert.match(read('assets/own-payroll-annulment-panel.js'), /ackDone\('Listo: se anuló el período para '/);
});

// Motivos predefinidos (decisión del dueño 03/12/2026): ningún paso obliga a escribir. Estas pruebas cubren el armado
// del texto y que siempre sea válido para el servidor; el comportamiento en pantalla lo prueba
// scripts/verify-reason-defaults-browser.mjs en un navegador real.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {REASON_KINDS, reasonKind, composeReason, reasonSubject} from '../assets/reason-defaults.js';

// Las reglas más estrictas que aplican hoy servidor y SQL a un motivo: texto recortado y en NFC, entre 10 y 500
// caracteres (SQL «length(reason) BETWEEN 10 AND 1000», «BETWEEN 5 AND 500», «>= 10»), sin «<», «>» ni controles.
export const serverAccepts = r => typeof r === 'string' && r === r.trim() && r === r.normalize('NFC') && r.length >= 10 && r.length <= 500 && !/[<>\u0000-\u001f\u007f]/.test(r);

test('cada tipo de acción tiene un motivo propuesto y frecuentes válidos para el servidor', () => {
  const kinds = Object.keys(REASON_KINDS);
  assert.equal(kinds.length, 11);
  for (const kind of kinds) {
    const k = REASON_KINDS[kind];
    assert.ok(k.noun && k.reason && k.frequent.length >= 2 && k.frequent.length <= 4, kind);
    for (const text of [k.reason, ...k.frequent]) assert.ok(serverAccepts(text), kind + ': ' + text);
    const auto = composeReason({base: reasonSubject({kind, heading: 'Maestro salarial'}), choice: k.reason, kind});
    assert.ok(serverAccepts(auto), auto);
  }
});

test('el texto propuesto se arma con los datos de la operación', () => {
  const subject = reasonSubject({kind: 'approve', heading: 'Maestro salarial', version: 'Versión 20', period: '2026-11'});
  assert.equal(subject, 'Aprobación de la versión 20 — Maestro salarial, período 2026-11.');
  assert.equal(composeReason({base: subject, choice: REASON_KINDS.approve.reason, kind: 'approve'}), 'Aprobación de la versión 20 — Maestro salarial, período 2026-11. Revisado: coincide con la documentación del período.');
  assert.equal(reasonSubject({kind: 'reject', heading: 'Catálogo de tiempo', code: 'Falta respaldo'}), 'Rechazo — Catálogo de tiempo. Motivo: Falta respaldo.');
  assert.equal(reasonSubject({kind: 'propose'}), 'Propuesta.');
});

test('sin nada escrito, sin título ni datos, igual sale un motivo válido', () => {
  for (const kind of [...Object.keys(REASON_KINDS), 'desconocido']) {
    const r = composeReason({kind});
    assert.ok(serverAccepts(r), kind + ': ' + r);
  }
  assert.ok(serverAccepts(composeReason({base: 'ok', kind: 'approve'})), 'un texto corto se completa hasta el mínimo');
});

test('la nota opcional se agrega, se limpia y nunca hace superar el máximo del campo', () => {
  const base = 'Anulación — Liquidación mensual, período 2026-11.';
  const r = composeReason({base, choice: REASON_KINDS.annul.reason, note: '  ver <expediente>\n\tpendiente  ', kind: 'annul'});
  assert.equal(r, base + ' Se anula para corregir y volver a registrar. Nota: ver expediente pendiente');
  assert.ok(serverAccepts(r));
  const long = composeReason({base, choice: REASON_KINDS.annul.reason, note: 'x'.repeat(900), kind: 'annul'});
  assert.equal(long.length, 500); assert.ok(long.startsWith(base) && long.endsWith('…') && serverAccepts(long));
  const short = composeReason({base, note: 'y'.repeat(300), kind: 'annul', max: 120});
  assert.ok(short.length <= 120 && short.startsWith(base) && serverAccepts(short));
  assert.ok(composeReason({base: 'z'.repeat(800), kind: 'approve'}).length <= 500);
});

test('el tipo de acción sale de la etiqueta, la decisión o el botón', () => {
  const cases = {
    'Fundamento de la decisión': 'approve', 'Motivo de la decisión': 'approve', 'Rechazar propuesta': 'reject', 'Motivo de la devolución': 'return',
    'Motivo de la anulación': 'annul', 'Anular liquidación': 'annul', 'Motivo de la revocación': 'revoke',
    'Motivo de la confirmación': 'confirm', 'Fundamento de la preparación': 'propose', 'Motivo de la versión': 'propose', 'Fundamento del conjunto': 'propose',
    'Motivo de la corrección': 'correct', 'Motivo (vale para todas las partes)': null, 'Motivo': null,
  };
  for (const [text, kind] of Object.entries(cases)) assert.equal(reasonKind(text), kind, text);
});

test('el módulo está en todas las pantallas con motivos y no envía nada por su cuenta', () => {
  const source = fs.readFileSync('assets/reason-defaults.js', 'utf8');
  assert.doesNotMatch(source, /\bfetch\s*\(|innerHTML|localStorage|sessionStorage|\.submit\(|Object\.prototype/);
  assert.match(fs.readFileSync('assets/work-area-menu.js', 'utf8'), /import '\.\/reason-defaults\.js'/);
  assert.match(fs.readFileSync('scripts/build-friendly.mjs', 'utf8'), /'assets\/reason-defaults\.js'/);
  for (const page of ['catalogo-tiempo.html', 'asistencia-dispositivos.html']) assert.match(fs.readFileSync(page, 'utf8'), /src="assets\/reason-defaults\.js"/, page);
  // La pantalla de cálculo por convenio propone su propio texto; aquí sólo se completa si sigue vacío al enviar.
  assert.equal((fs.readFileSync('assets/payroll-batch-calc.js', 'utf8').match(/data-mc-reason="module"/g) || []).length, 2);
});

test('los tildes «Revisé…» largos muestran un texto corto; los cortos quedan igual', async () => {
  const {shortReviewed} = await import('../assets/reason-defaults.js');
  assert.equal(shortReviewed('Revisé legajo, período, ambos componentes, fecha, constancia y fundamento.'), 'Revisé todos los datos.');
  assert.equal(shortReviewed('Revisé el conjunto completo, sus cambios, las declaraciones sin cambios y el fundamento.'), 'Revisé el conjunto completo.');
  assert.equal(shortReviewed('Revisé todos los legajos elegidos, el resultado y sus fuentes. Confirmo esta decisión.'), 'Revisé todos los legajos elegidos.');
  assert.equal(shortReviewed('Revisé la versión completa.'), null);
  assert.equal(shortReviewed('Confirmo que el banco admite pagos separados para cada recibo seleccionado en esta emisión.'), null);
  // Fuentes reales: todo tilde «Revisé…» de más de 70 caracteres tiene un resumen de 70 o menos, o queda como está.
  const texts = new Set();
  for (const file of fs.readdirSync('assets').filter(f => f.endsWith('.js')).map(f => 'assets/' + f).concat(fs.readdirSync('.').filter(f => f.endsWith('.html')))) {
    for (const m of fs.readFileSync(file, 'utf8').matchAll(/Revisé [^<'"`»]{40,}/g)) texts.add(m[0]);
  }
  let shortened = 0;
  for (const t of texts) { const s = shortReviewed(t); if (s) { shortened++; assert.ok(s.length <= 70 && s.startsWith('Revisé ') && s.endsWith('.'), t); } }
  console.log('acortados', shortened, 'de', texts.size); assert.ok(shortened >= 25, 'se acortan ' + shortened + ' textos');
});

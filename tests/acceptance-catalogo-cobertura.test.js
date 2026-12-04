// Cobertura del catálogo docs/REQUISITOS_OFICINA_LIQUIDACIONES.md: ningún requisito de la oficina queda sin prueba
// ni sin una pendiente justificada, y ninguna prueba de aceptación cita un requisito que no está en el catálogo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const catalog = read('docs/REQUISITOS_OFICINA_LIQUIDACIONES.md');
const REF = /^- (Prueba nueva|Prueba existente|Pendiente \(todo\)): `(tests\/[^`]+\.test\.js)` :: `([^`]+)`\s*$/;

function sections() {
  const parts = catalog.split(/^### /m).slice(1);
  return parts.map(part => {
    const [heading, ...lines] = part.split('\n');
    const id = heading.match(/^(REQ-\d{3}) — \S/)?.[1];
    const refs = [], bad = [];
    for (const line of lines) {
      if (!/^- (Prueba|Pendiente)/.test(line)) continue;
      const m = line.match(REF);
      if (m) refs.push({ kind: m[1], file: m[2], title: m[3] }); else bad.push(line);
    }
    const field = name => lines.find(l => l.startsWith(`- ${name}: `))?.slice(name.length + 4).trim() ?? '';
    return { heading, id, refs, bad, statement: field('Enunciado'), source: field('Fuente'), enables: field('Habilita') };
  });
}

test('cada requisito tiene ID único, enunciado, fuente y referencias bien escritas', () => {
  const all = sections(), ids = all.map(s => s.id);
  assert.ok(all.length >= 1, 'el catálogo tiene requisitos');
  for (const s of all) {
    assert.ok(s.id, `encabezado sin ID válido: ${s.heading}`);
    assert.ok(s.statement.length >= 10, `${s.id} sin enunciado`);
    assert.ok(s.source.length >= 3, `${s.id} sin fuente`);
    assert.deepEqual(s.bad, [], `${s.id} tiene referencias mal escritas`);
  }
  assert.equal(new Set(ids).size, ids.length, 'IDs repetidos');
  assert.deepEqual(ids, [...ids].sort(), 'los requisitos van en orden de ID');
});

test('ningún requisito queda sin prueba ni sin pendiente justificada', () => {
  for (const s of sections()) {
    const tests = s.refs.filter(r => r.kind !== 'Pendiente (todo)'), todos = s.refs.filter(r => r.kind === 'Pendiente (todo)');
    assert.ok(tests.length + todos.length > 0, `${s.id} no tiene prueba ni pendiente`);
    if (todos.length) assert.ok(s.enables.length >= 20, `${s.id} es pendiente sin decir qué la habilita`);
  }
});

test('cada prueba citada existe, y cada pendiente está marcada «todo» con su ID', () => {
  for (const s of sections()) for (const r of s.refs) {
    assert.ok(existsSync(new URL(r.file, root)), `${s.id}: no existe ${r.file}`);
    const source = read(r.file);
    const at = source.indexOf(r.title);
    assert.ok(at >= 0, `${s.id}: ${r.file} no tiene una prueba «${r.title}»`);
    const line = source.slice(source.lastIndexOf('\n', at) + 1, source.indexOf('\n', at));
    assert.match(line, /\btest\(/, `${s.id}: «${r.title}» no es el título de una prueba`);
    if (r.kind === 'Pendiente (todo)') {
      assert.ok(r.title.startsWith(s.id + ' '), `${s.id}: la pendiente lleva el ID`);
      assert.match(line, /\{\s*todo:/, `${s.id}: la pendiente debe estar marcada todo`);
    } else {
      assert.doesNotMatch(line, /\{\s*(todo|skip):/, `${s.id}: una prueba citada como cobertura no puede estar pendiente ni omitida`);
      if (r.kind === 'Prueba nueva') assert.ok(r.title.startsWith(s.id + ' '), `${s.id}: la prueba nueva lleva el ID`);
    }
  }
});

test('las pruebas de aceptación sólo citan requisitos del catálogo y cada una figura en él', () => {
  const known = new Set(sections().map(s => s.id));
  const cited = new Set(sections().flatMap(s => s.refs.map(r => r.file + '::' + r.title)));
  for (const name of readdirSync(new URL('tests/', root)).filter(f => /^acceptance-.*\.test\.js$/.test(f))) {
    const source = read('tests/' + name);
    for (const id of source.match(/REQ-\d{3}/g) ?? []) assert.ok(known.has(id), `${name} cita ${id}, que no está en el catálogo`);
    for (const m of source.matchAll(/\btest\('(REQ-\d{3} [^']+)'/g)) {
      assert.ok([...cited].some(c => c.startsWith('tests/' + name + '::') && m[1].startsWith(c.split('::')[1])), `${name}: «${m[1]}» no está citada en el catálogo`);
    }
  }
});

test('la tabla de resumen coincide con las secciones', () => {
  const all = sections(), kinds = s => new Set(s.refs.map(r => r.kind));
  const count = {
    total: all.length,
    nueva: all.filter(s => kinds(s).has('Prueba nueva')).length,
    existente: all.filter(s => !kinds(s).has('Prueba nueva') && kinds(s).has('Prueba existente') && !kinds(s).has('Pendiente (todo)')).length,
    parcial: all.filter(s => !kinds(s).has('Prueba nueva') && kinds(s).has('Prueba existente') && kinds(s).has('Pendiente (todo)')).length,
    pendiente: all.filter(s => kinds(s).size === 1 && kinds(s).has('Pendiente (todo)')).length,
  };
  assert.equal(count.nueva + count.existente + count.parcial + count.pendiente, count.total, 'cada requisito cae en una sola fila');
  const row = label => Number(catalog.match(new RegExp(`^\\| ${label}[^|]*\\| (\\d+) \\|$`, 'm'))?.[1]);
  assert.deepEqual([row('Requisitos'), row('Con prueba nueva'), row('Cubiertos sólo por pruebas existentes'), row('Cubiertos en parte'), row('Sólo pendientes')],
    [count.total, count.nueva, count.existente, count.parcial, count.pendiente]);
});

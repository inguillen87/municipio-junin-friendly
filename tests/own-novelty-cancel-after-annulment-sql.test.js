// Comprobaciones estáticas de la migración 317 (sólo lectura de archivos; sin base de datos).
// El ensayo con el comando instalado está en scripts/tests/317-own-novelty-cancel-after-annulment.test.sql: se corrió el
// 04/12/2026 en una base local PostgreSQL 17 de laboratorio (funciones del repositorio y tablas sintéticas, cadena de
// huellas del atestador y familias completa) con todos los casos como se esperaba; antes de la 317 los casos «anulada» y
// «sólo descartes» daban OWN_NOVELTY_IN_USE.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const sql = readFileSync('scripts/migrations/317-own-novelty-cancel-after-annulment.sql', 'utf8');
const m249 = readFileSync('scripts/migrations/249-own-novelty-cancel-before-confirm.sql', 'utf8');
const constant = (text, name) => new RegExp(' ' + name + ' constant text:=\\$n\\$([\\s\\S]*?)\\$n\\$;').exec(text)[1];

test('la aguja es exactamente la condición que instaló la 249 y sólo cambia «hay eventos» por «hay una liquidación vigente»', () => {
  const needle = constant(sql, 'use_needle'), replacement = constant(sql, 'use_replacement');
  assert.equal(needle, constant(m249, 'use_replacement'));
  const vigente = "EXISTS(SELECT 1 FROM(SELECT DISTINCT ON(x.value->>'contractId') x.value->>'state' state FROM public.own_payroll_liquidation_event l CROSS JOIN LATERAL jsonb_array_elements(l.changes) x WHERE l.capture_id=c.id ORDER BY x.value->>'contractId',(x.value->>'version')::integer DESC) z WHERE coalesce(z.state,'') NOT IN('annulled','cancelled')) /* 317: sólo si alguna liquidación con esta captura sigue vigente */";
  assert.equal(replacement, needle.replace('EXISTS(SELECT 1 FROM public.own_payroll_liquidation_event l WHERE l.capture_id=c.id)', vigente));
  // Mismo criterio de estado vigente por contrato que la lectura de liquidaciones (124): último cambio por versión.
  const m124 = readFileSync('scripts/migrations/124-own-payroll-liquidation-decisions.sql', 'utf8');
  assert.match(m124, /SELECT DISTINCT ON\(e\.capture_id,x\.value->>'contractId'\)[\s\S]{0,400}ORDER BY e\.capture_id,x\.value->>'contractId',\(x\.value->>'version'\)::integer DESC/);
  assert.match(m124, /'state',CASE command WHEN 'confirm' THEN 'confirmed' WHEN 'annul' THEN 'annulled' ELSE 'cancelled' END/);
  // La anulación por grupo (146) escribe sus anulaciones con el mismo comando por captura.
  assert.match(readFileSync('scripts/migrations/146-own-consolidated-annulment.sql', 'utf8'), /child:=public\.own_liquidation_command_v1\(p,jsonb_build_object\([\s\S]{0,300}'command','annul'/);
});

test('no toca bloqueos ni la guarda de la 249: sólo reemplaza el texto del comando y recompone las huellas', () => {
  assert.doesNotMatch(sql, /^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/m);
  assert.doesNotMatch(sql, /\b(DROP|ALTER|GRANT|INSERT|UPDATE|DELETE|TRUNCATE|CREATE|DISABLE TRIGGER|SET ROLE|session_replication_role|LOCK TABLE)\b/);
  // La guarda de la 249 no se nombra (su prueba exige que ninguna otra migración la mencione): la huella previa la implica.
  assert.ok(!sql.includes('own_payroll_capture_novelty_guard_v1'));
  assert.equal([...sql.matchAll(/\bEXECUTE (replace|attester_definition)/g)].length, 4);
  for (const code of ['ALREADY_INSTALLED', 'PREREQUISITE', 'NEEDLE', 'RESULT', 'PIN', 'PIN_LEFT', 'CHAIN_CHANGED'])
    assert.ok(sql.includes("RAISE EXCEPTION 'M317_" + code), code);
  // Primero la comprobación de «ya instalada», después la de requisitos (como 300-316).
  assert.ok(sql.indexOf("'M317_ALREADY_INSTALLED'") < sql.indexOf("'M317_PREREQUISITE'"));
  // Huellas del comando: previa y resultante, fijas y distintas; las de adopción, atestador y familias se leen de la base.
  const hashes = [...sql.matchAll(/'([a-f0-9]{64})'/g)].map(m => m[1]);
  assert.equal(hashes.length, 2); assert.equal(new Set(hashes).size, 2);
  assert.match(sql, /command_before constant text:='[a-f0-9]{64}'/);
  assert.match(sql, /command_after constant text:='[a-f0-9]{64}'/);
  assert.doesNotMatch(sql, /@[A-Z_]+@/, 'no quedan marcadores sin medir');
  // Mismas cantidades de apariciones que la 249: adopción 1, atestador 1 y 1, familias 2.
  assert.match(sql, /INTO definition,adoption_before,occurrences[\s\S]{0,80}IF occurrences IS DISTINCT FROM 1/);
  assert.match(sql, /length\(attester_definition\)-length\(replace\(attester_definition,item\.before_sha256,''\)\)\)\/64<>1/);
  assert.match(sql, /IF occurrences IS DISTINCT FROM 2 OR \(length\(definition\)-length\(replace\(definition,attester_before,''\)\)\)\/64<>2/);
});

test('el ensayo local es sintético, sólo corre en un laboratorio local y deshace todo', () => {
  const lab = readFileSync('scripts/tests/317-own-novelty-cancel-after-annulment.test.sql', 'utf8');
  assert.match(lab, /inet_server_addr\(\) IS DISTINCT FROM '127\.0\.0\.1'::inet OR current_database\(\) NOT LIKE 't317%'/);
  assert.match(lab, /\nROLLBACK;\s*$/);
  for (const name of ['confirmada: se rechaza', 'confirmada y anulada entera: se cancela', 'anulación parcial, otro contrato sigue confirmado: se rechaza'])
    assert.ok(lab.includes(name), name);
  assert.doesNotMatch(lab, /@(?!example\.invalid)[a-z0-9.-]+\.[a-z]{2,}/i, 'sin correos reales');
});

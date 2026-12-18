// Comprobaciones estáticas de la migración 318 (sólo lectura de archivos; sin base de datos).
// El ensayo con las funciones instaladas está en scripts/tests/318-own-run-grh-single-precision-verifier.test.sql: se corrió
// el 04/12/2026 en una base local PostgreSQL 17 de laboratorio (copia de t317_a: 310 y 317 instaladas, cadena de huellas
// completa). Además, en el laboratorio: el redondeo del servidor dio lo mismo que quantize() del motor en 120.013 valores
// (74.740 donde el modo difiere de half_up); el cálculo con totales oficiales de la fixture sintética con las reglas de
// concepto en el modo pasó (antes de la 318: OWN_RUN_OFFICIAL_RULE_INVALID), y con un importe adulterado dio
// OWN_RUN_OFFICIAL_ROW_INVALID; la verificación de tarifas familiares con una tarifa que cambia al guardarse pasó (con la
// versión anterior de esa función: OWN_TARIFF_EXECUTION_CHANGED). El certificado y las familias dieron lo mismo antes y
// después.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quantize, decimal, rational} from '../assets/own-payroll-exact.js';
import {grhSinglePrecision} from '../assets/grh-single-precision.js';

const sql = readFileSync('scripts/migrations/318-own-run-grh-single-precision-verifier.sql', 'utf8');
const pairs = [...sql.matchAll(/\$a\$([\s\S]*?)\$a\$,\s*\$b\$([\s\S]*?)\$b\$/g)].map(m => ({old: m[1], new: m[2]}));

test('tres funciones, reemplazos exactos; sin el modo el texto anterior queda igual', () => {
  assert.equal(pairs.length, 4);
  for (const fn of ['own_run_quantity_quantize_v1(jsonb,jsonb)', 'own_run_official_money_row_v1(jsonb,jsonb,jsonb)', 'own_run_family_tariff_result_verify_candidate_v2(jsonb,jsonb,jsonb)'])
    assert.ok(sql.includes("'public." + fn + "'::regprocedure"), fn);
  // No toca own_run_official_result_check_v1: su validación de reglas y fases acepta el modo porque el redondeo lo conoce.
  assert.ok(!sql.includes("'public.own_run_official_result_check_v1"));
  // 1 · El redondeo: el bloque nuevo va antes de la línea de siempre, que queda igual, y sólo corre con el modo y precisión 2.
  const [q, trace, rounded, tariff] = pairs;
  assert.ok(q.new.endsWith(q.old));
  assert.ok(q.new.startsWith(" IF rounding->>'mode'='grh_single_precision' AND rounding->>'precision'='2' THEN /* 318"));
  assert.match(q.new, /m318_cents:=public\.own_run_quantity_quantize_v1\(exact,'\{"precision":2,"mode":"half_up"\}'::jsonb\)/);
  // 2 · La fila: con el modo, la traza termina en el valor calculado; sin el modo, el valor exacto como antes.
  const grh = `row_value->'rounding'='{"precision":2,"mode":"grh_single_precision"}'::jsonb`;
  assert.equal(trace.new.replace(/CASE WHEN [\s\S]*? ELSE row_value->'exactValue' END/, "row_value->'exactValue'"), trace.old);
  assert.ok(trace.new.includes(`CASE WHEN ${grh}`) && trace.new.includes("THEN row_value->'trace'->(-1)->'result' ELSE row_value->'exactValue' END"));
  assert.ok(rounded.new.startsWith(rounded.old.replace("(row_value->'exactValue',", "(CASE WHEN " + grh + " /* 318 */ THEN row_value->'trace'->(-1)->'result' ELSE row_value->'exactValue' END,")));
  assert.match(rounded.new, /AND rounded->'value' IS DISTINCT FROM row_value->'exactValue' THEN RETURN false;END IF;$/);
  // 3 · Tarifas: entre paréntesis (PL/pgSQL corta la condición del IF en el primer THEN fuera de paréntesis).
  assert.equal(tariff.new.replace(/\(CASE WHEN [\s\S]*? END\)/, "calculated->'value'"), tariff.old);
  assert.ok(tariff.new.includes("THEN rounded->'value' ELSE calculated->'value' END)"));
});

test('guardas y cadena de huellas como 310 y 317', () => {
  assert.doesNotMatch(sql, /^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/m);
  assert.doesNotMatch(sql, /\b(DROP|ALTER|GRANT|INSERT|UPDATE|DELETE|TRUNCATE|CREATE FUNCTION|DISABLE TRIGGER|SET ROLE|session_replication_role|LOCK TABLE)\b/);
  for (const code of ['ALREADY_INSTALLED', 'UNEXPECTED_BEFORE', 'NEEDLE', 'RESULT', 'CHAIN_TOO_LONG', 'CHAIN_DRIFT', 'CHAIN_NOT_FOUND', 'PIN_LEFT', 'CHAIN_CHANGED', 'QUANTIZE_CHECK'])
    assert.ok(sql.includes("RAISE EXCEPTION 'M318_" + code), code);
  assert.ok(sql.indexOf("'M318_ALREADY_INSTALLED'") < sql.indexOf("'M318_UNEXPECTED_BEFORE"));
  // Huella previa y resultante fijas de las tres funciones, todas distintas; ningún marcador sin medir.
  const hashes = [...sql.matchAll(/'(before|after)','([a-f0-9]{64})'/g)].map(m => m[2]);
  assert.equal(hashes.length, 6); assert.equal(new Set(hashes).size, 6);
  assert.doesNotMatch(sql, /@[A-Z_]+@/);
  // La huella previa la guarda sólo el certificado, la cantidad de veces medida (3, 2 y 1).
  assert.deepEqual([...sql.matchAll(/'pins',(\d)/g)].map(m => Number(m[1])), [3, 2, 1]);
  // Cada aguja aparece una sola vez en prosrc y en la definición; el certificado y las familias dan lo mismo antes y después.
  assert.match(sql, /IF n_body<>1 OR n_src<>1 THEN RAISE EXCEPTION 'M318_NEEDLE/);
  assert.match(sql, /IF state_after IS DISTINCT FROM state_before THEN RAISE EXCEPTION 'M318_CHAIN_CHANGED/);
});

test('los ejemplos que exige la instalación son los del motor', () => {
  const grh = {precision: 2, mode: 'grh_single_precision'};
  const checks = [...sql.matchAll(/quantize_v1\('\{"numerator":"(-?\d+)","denominator":"(\d+)"\}','\{"precision":2,"mode":"grh_single_precision"\}'\)->>'amount' IS DISTINCT FROM '([-0-9.]+)'/g)];
  assert.equal(checks.length, 4);
  for (const [, n, d, amount] of checks) assert.equal(quantize(rational(BigInt(n), BigInt(d)), grh).amount, amount);
  const full = /quantize_v1\('\{"numerator":"-23152909","denominator":"50"\}','\{"precision":2,"mode":"grh_single_precision"\}'\) IS DISTINCT FROM '\{"amount":"-463058\.20","value":\{"numerator":"-2315291","denominator":"5"\}\}'/;
  assert.match(sql, full);
  const v = quantize(rational(-23152909n, 50n), grh); assert.equal(v.amount, '-463058.20'); assert.deepEqual([v.value.n, v.value.d], [-2315291n, 5n]);
  // Atajo del servidor: por debajo de 131.072 los centavos se guardan iguales (muestra; se comprobó uno por uno).
  assert.match(sql, /IF abs\(m318_text::numeric\)<131072 THEN RETURN m318_cents;END IF;/);
  for (let c = 0; c < 13107200; c += 7919) { const t = Math.floor(c / 100) + '.' + String(c % 100).padStart(2, '0'); assert.equal(grhSinglePrecision(t), t); }
  assert.equal(quantize(decimal('131072.01'), grh).amount, '131072.02');
});

test('el ensayo local es sintético, sólo corre en un laboratorio local y deshace todo', () => {
  const lab = readFileSync('scripts/tests/318-own-run-grh-single-precision-verifier.test.sql', 'utf8');
  assert.match(lab, /inet_server_addr\(\) IS DISTINCT FROM '127\.0\.0\.1'::inet OR current_database\(\) NOT LIKE 't318%'/);
  assert.match(lab, /\nROLLBACK;\s*$/);
  for (const name of ['fila válida rechazada', 'importe adulterado aceptado', 'valor exacto adulterado aceptado', 'traza adulterada aceptada', 'half_up cambió en la fila', 'cadena incompleta'])
    assert.ok(lab.includes(name), name);
  assert.doesNotMatch(lab, /@[a-z0-9.-]+\.[a-z]{2,}/i, 'sin correos');
});

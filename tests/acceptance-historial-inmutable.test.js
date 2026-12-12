// Aceptación municipal REQ-020: el cierre conserva el histórico y anular nunca borra (MOD-7 7.1 y 7.3; MOD-5 5.5).
// Lee las migraciones del repositorio: cada evento de liquidación es de sólo agregar, y ninguna migración posterior
// quita esa protección ni borra filas de esas tablas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../scripts/migrations/', import.meta.url);
const migrations = readdirSync(dir).filter(f => f.endsWith('.sql')).sort().map(name => ({ name, sql: readFileSync(new URL(name, dir), 'utf8') }));
const all = migrations.map(m => m.sql).join('\n');

// Tabla → trigger que impide modificarla o borrarla.
const APPEND_ONLY = {
  own_payroll_close_event: 'own_close_event_immutable',
  own_payroll_annul_event: 'own_annul_event_immutable',
  own_payroll_run_capture: 'own_run_capture_immutable',
  own_payroll_run_result: 'own_run_result_immutable',
  own_payroll_novelty_event: 'own_novelty_immutable',
  own_payroll_receipt_event: 'own_receipt_event_immutable',
  own_payroll_liquidation_event: 'own_liquidation_event_immutable',
  own_payroll_program_event: 'own_program_immutable',
};

test('REQ-020 cierre, anulación, corridas, novedades, recibos y programa son eventos que no se modifican ni se borran', () => {
  for (const [table, trigger] of Object.entries(APPEND_ONLY)) {
    const pattern = new RegExp(`CREATE TRIGGER ${trigger} BEFORE UPDATE OR DELETE ON public\\.${table} FOR EACH ROW`, 'i');
    assert.match(all, pattern, `${table} debe rechazar UPDATE y DELETE`);
  }
  for (const table of ['own_payroll_close_event', 'own_payroll_annul_event']) {
    assert.match(all, new RegExp(`BEFORE TRUNCATE ON public\\.${table}`, 'i'), `${table} debe rechazar TRUNCATE`);
  }
});

test('REQ-020 ninguna migración quita esas protecciones ni borra filas del histórico de liquidación', () => {
  const triggers = Object.values(APPEND_ONLY), tables = Object.keys(APPEND_ONLY);
  for (const { name, sql } of migrations) {
    const text = sql.replace(/--[^\n]*/g, '');
    for (const trigger of triggers) {
      assert.doesNotMatch(text, new RegExp(`DROP TRIGGER[^;]*\\b${trigger}\\b`, 'i'), `${name} quita ${trigger}`);
      assert.doesNotMatch(text, new RegExp(`ALTER TABLE[^;]*DISABLE TRIGGER[^;]*\\b(${trigger}|ALL|USER)\\b`, 'i'), `${name} desactiva protecciones`);
    }
    for (const table of tables) {
      assert.doesNotMatch(text, new RegExp(`DELETE\\s+FROM\\s+(public\\.)?${table}\\b`, 'i'), `${name} borra filas de ${table}`);
      assert.doesNotMatch(text, new RegExp(`(?:^|;)\\s*TRUNCATE\\b[^;]*\\b${table}\\b`, 'im'), `${name} vacía ${table}`);
      assert.doesNotMatch(text, new RegExp(`DROP TABLE[^;]*\\b${table}\\b`, 'i'), `${name} elimina ${table}`);
    }
  }
});

test('REQ-020 la anulación se registra como evento nuevo que referencia lo anulado, sin reemplazarlo', () => {
  const annul = migrations.find(m => m.name.startsWith('146-'));
  assert.ok(annul, 'existe la migración de anulación consolidada');
  assert.match(annul.sql, /Existing immutable results and individual decision protocol remain intact/);
  assert.match(annul.sql, /INSERT INTO public\.own_payroll_annul_event/i);
  assert.doesNotMatch(annul.sql.replace(/--[^\n]*/g, ''), /UPDATE\s+public\.own_payroll_(run_result|run_capture|close_event)\b/i);
});

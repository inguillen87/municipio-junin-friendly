import test from 'node:test';
import assert from 'node:assert/strict';
import {ownReceiptTableView, ownReceiptVisibleRecords} from '../assets/own-payroll-receipt-model.js';
import {receiptSnapshot} from './fixtures/own-payroll-receipt-synthetic.js';

test('la búsqueda admite nombres sin acentos, distingue ñ y conserva los códigos de legajo', () => {
 const snapshot = receiptSnapshot(3);
 snapshot.version = 'own-receipt-snapshot.v2';
 snapshot.identityBasis = 'owned_registration_verified_at_capture';
 snapshot.records[0].name = 'María Peña';
 snapshot.records[0].employeeNumber = 'LC-001';
 snapshot.records[1].name = 'María Pena';
 snapshot.records[1].employeeNumber = 'LC-01';
 snapshot.records[2].employeeNumber = 'AÉ-9';
 const getPage = ownReceiptTableView(snapshot);
 assert.deepEqual(getPage(' maria peÑA ').rows.map(r => r.index), [0]);
 assert.deepEqual(getPage('mari\u0301a pena').rows.map(r => r.index), [1]);
 assert.deepEqual(getPage('LC-001').rows.map(r => r.index), [0]);
 assert.deepEqual(getPage('lc-01').rows.map(r => r.index), [1]);
 assert.deepEqual(getPage('ae-9').rows, []);
 assert.deepEqual(getPage('aé-9').rows.map(r => r.index), [2]);
 assert.equal(getPage('\u0301').filtered, 0);
 assert.equal(getPage('desconocido').total, 3);
 assert.equal(getPage('').filtered, 3);
});

test('cada página usa metadatos verificados independientes de la copia económica', () => {
 const snapshot = receiptSnapshot(35);
 const getPage = ownReceiptTableView(snapshot);
 const last = getPage('agente', 2);
 assert.deepEqual([last.page, last.pages, last.filtered, last.total, last.rows.length], [2, 2, 35, 35, 10]);
 const row = last.rows[0];
 assert.deepEqual(Object.keys(row).sort(), ['index','employeeNumber','name','type','agreementCode','departmentCode','net'].sort());
 assert.ok(Object.isFrozen(row));
 assert.equal(row.net, snapshot.records[row.index].totals.net);
 assert.equal(ownReceiptVisibleRecords(snapshot, 'agente', 2).rows[0], snapshot.records[row.index]);
 assert.deepEqual(getPage('agente', 99), last);
 assert.throws(() => getPage('', 0), /página/);
 snapshot.records[row.index].name = 'Nombre cambiado';
 snapshot.records[row.index].concepts[0].amount = null;
 assert.equal(getPage('nombre cambiado').filtered, 0);
 assert.equal(getPage('agente', 2).rows[0].name, row.name);
 assert.throws(() => ownReceiptTableView(snapshot));
 assert.throws(() => ownReceiptVisibleRecords(snapshot));
});

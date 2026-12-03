// Respaldo de GRH SINTÉTICO (volcado MySQL) para probar el «Archivo histórico de GRH». Ningún dato real: personas
// «PERSONA SINTETICA», CUIL con ceros, importes inventados. Incluye un nombre con comilla y barra (escapes del
// volcado), un recibo con año mal cargado en GRH («14») y una liquidación de tipo S.
const q = v => v === null ? 'NULL' : "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const insert = (table, rows) => 'INSERT INTO `' + table + '` VALUES ' + rows.map(r => '(' + r.map(q).join(',') + ')').join(',') + ';';
const create = (table, cols) => ['CREATE TABLE `' + table + '` (', ...cols.map(c => '  `' + c + '` varchar(60) DEFAULT NULL,'), '  PRIMARY KEY (`' + cols[0] + '`)', ') ENGINE=InnoDB DEFAULT CHARSET=latin1;'].join('\n');
export const CALC_COLS = ['CODI_01', 'PERI_31', 'MES_31', 'FECA_31', 'TIPO_31', 'LEGA_12', 'CODI_27', 'CANT_31', 'IMPO_31', 'CODI_02', 'CODI_06', 'CODI_17', 'CODI_07'];
export const CONCEPTS = [['100', 'BASICO SINTETICO', '1', '993'], ['214', 'JUBILACION SINTETICA', '4', '996'], ['701', 'AP.PATRONAL SINTETICO', '7', '990'], ['993', 'TOTAL DE HABERES SUJETOS', '9', '0'], ['996', 'TOTAL DE RETENCIONES EMPLEADO', '9', '0'], ['999', 'NETO A PAGAR', '9', '0']];
const money = c => (c < 0 ? '-' : '') + String(Math.trunc(Math.abs(c) / 100)) + '.' + String(Math.abs(c) % 100).padStart(2, '0');
/** Recibos: legajos 1001.. × meses [año, mes, tipo, fechaPago]. Devuelve {text, expected}. */
export function syntheticDump({legajos = 4, runs = [['2008', '3', 'M', '2008-03-31'], ['2008', '4', 'M', '2008-04-30'], ['2008', '6', 'S', '2008-06-30'], ['14', '5', 'M', '2014-05-31']]} = {}) {
 const calc = [];let cents = 0n, lines = 0;
 for (const [y, m, t, paid] of runs) for (let i = 0; i < legajos; i++) {
  const leg = String(1001 + i), basic = 100000 + i * 1234 + Number(m) * 10, ded = Math.round(basic * 0.11), emp = Math.round(basic * 0.07);
  const rows = [['100', '30.00', basic], ['214', '11.00', ded], ['701', '7.00', emp], ['993', '0.00', basic], ['996', '0.00', ded], ['999', '0.00', basic - ded]];
  for (const [c, qty, amount] of rows) { calc.push(['1', y, m, paid, t, leg, c, qty, money(amount), '1', '42', '3', '17']); cents += BigInt(amount); lines++; }
 }
 const legajo = Array.from({length: legajos + 1}, (_, i) => ['1', String(1001 + i), String(500 + i), '2001-02-0' + (1 + i % 8), i === 1 ? '2015-12-31' : null, '1', '17', '42', '3']);
 const persona = Array.from({length: legajos + 1}, (_, i) => ['1', i === 2 ? "PERSONA L'ESCAPE \\ SINTETICA" : 'PERSONA SINTETICA ' + (1001 + i), '20-00000000-' + (i % 10), '00000000', String(500 + i)]);
 const histolegajo = [['1', '1001', '1', '2008', '3', 'M', '2008-03-31', '1', 'CONVENIO SINTETICO', 'CAT 3', 'CARGO SINTETICO', 'AREA SINTETICA', 'PERSONA SINTETICA 1001', '99'],
  ['2', '1001', '1', '2008', '6', 'S', '2008-06-30', '1', 'CONVENIO SINTETICO', 'CAT 4', 'CARGO SINTETICO', 'AREA SINTETICA', 'PERSONA SINTETICA 1001', '99']];
 const histocal = runs.map(([y, m, t, paid]) => ['1', y, m, paid, t, 'S']);
 const totpago = runs.slice(0, 2).map(([y, m, t, paid]) => ['1', y, m, paid, t, '400000.00', '0.00', '44000.00', '356000.00', '28000.00', String(legajos), String(legajos)]);
 const text = ['-- MySQL dump 10.17  Distrib 10.3.15-MariaDB, for debian-linux-gnu (x86_64)', '--', '-- Host: localhost    Database: grh_sintetica', '-- ------------------------------------------------------', '/*!40101 SET NAMES utf8mb4 */;',
  create('calculo', CALC_COLS), insert('calculo', calc.slice(0, Math.ceil(calc.length / 2))), insert('calculo', calc.slice(Math.ceil(calc.length / 2))),
  create('concepto', ['CODI_27', 'DETA_15', 'TIPO_15', 'TOTA_15']), insert('concepto', CONCEPTS),
  create('histocal', ['CODI_01', 'PERI_31', 'MES_31', 'FECA_31', 'TIPO_31', 'CIER_31']), insert('histocal', histocal),
  create('histolegajo', ['ID', 'LEGA_12', 'CODI_01', 'PERI_31', 'MES_31', 'TIPO_31', 'FECA_31', 'IDCONVENIO', 'CONVENIO', 'CATEGORIA', 'CARGO', 'AREA', 'NOMBEMP', 'CUENTA']), insert('histolegajo', histolegajo),
  create('legajo', ['CODI_01', 'LEGA_12', 'IDPERSONA', 'FING_12', 'FEGR_12', 'CODI_02', 'CODI_07', 'CODI_06', 'CODI_10']), insert('legajo', legajo),
  create('persona', ['CODI_01', 'NOMB_12', 'CUIL_12', 'NUDO_12', 'IDPERSONA']), insert('persona', persona),
  create('totpago', ['CODI_01', 'PERI_31', 'MES_31', 'FECA_31', 'TIPO_31', 'THCA_65', 'THSA_65', 'TRET_65', 'NETO_65', 'TAPO_65', 'LEGA_65', 'TLEG_65']), insert('totpago', totpago),
  '-- Dump completed on 2026-11-29 15:00:00', ''].join('\n');
 const months = new Set(runs.map(([y, m]) => y.padStart(4, '0') + '-' + m.padStart(2, '0')));
 return {text, expected: {receipts: runs.length * legajos, lines, amountCents: cents.toString(), legajos, months: months.size, employees: legajos + 1, history: histolegajo.length, runs: runs.length, concepts: CONCEPTS.length,
  anomalousPeriods: runs.filter(r => r[0].length !== 4).length * legajos, firstPeriod: [...months].sort()[0], lastPeriod: [...months].sort().at(-1)}};
}

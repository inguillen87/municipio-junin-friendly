import test from 'node:test';
import assert from 'node:assert/strict';
import { readOfficeAcreditation, officeAccountIndex } from '../assets/office-acreditation-accounts.js';
import { grhBankDraft, grhCredicoopCbuFromNumber } from '../assets/grh-bank-accounts-import.js';
import { credicoop66File, bnaGtFile, BNA_GT_LAYOUTS } from '../assets/own-bank-output-layouts.js';
import { storedZip } from '../assets/clock-dashboard-zip.js';

const digit = (text, w) => String((10 - [...text].reduce((s, d, i) => s + Number(d) * w[i], 0) % 10) % 10);
const cbu = (bank, branch, account) => { const a = bank + branch; const b = account.padStart(13, '0'); return a + digit(a, [7, 1, 3, 9, 7, 1, 3]) + b + digit(b, [3, 9, 7, 1, 3, 9, 7, 1, 3, 9, 7, 1, 3]); };
const SANT = cbu('072', '0123', '1234567'), NAC = cbu('011', '0911', '55555');

function santanderXlsx(rows) {
  const shared = ['T', ...rows.map(r => r.name)];
  const cells = rows.map((r, i) => `<row r="${i + 8}"><c r="A${i + 8}" t="s"><v>0</v></c><c r="C${i + 8}" t="s"><v>${i + 1}</v></c><c r="E${i + 8}"><v>${r.cuil}</v></c><c r="H${i + 8}" t="inlineStr"><is><t>${r.cbu}</t></is></c></row>`).join('');
  return storedZip([
    ['xl/workbook.xml', '<workbook><sheets><sheet name="Ayuda" sheetId="1" r:id="rId1"/><sheet name="Pagos" sheetId="2" r:id="rId2"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml', '<worksheet><sheetData/></worksheet>'],
    ['xl/worksheets/sheet2.xml', `<worksheet><sheetData>${cells}</sheetData></worksheet>`],
    ['xl/sharedStrings.xml', '<sst>' + shared.map(s => `<si><t>${s}</t></si>`).join('') + '</sst>'],
  ]);
}

test('lee la planilla Santander (hoja Pagos), el GT_PAGOS y el control Credicoop', async () => {
  const s = await readOfficeAcreditation('ACREDITACION SANTANDER 08.2026- JUR.42.xlsx', santanderXlsx([{ cuil: '20111111112', cbu: SANT, name: 'PEREZ JUAN' }, { cuil: '20222222223', cbu: '0720000000000000000000', name: 'MAL CBU' }]));
  assert.deepEqual(s.map(r => [r.cuil, r.cbu, r.bank]), [['20111111112', SANT, 'BANCO SANTANDER RIO']]);
  const gt = bnaGtFile({ header: { taxId: '30000000007', branch: '0911', account: '00000000000001', currencyCode: '0', date: '20260827', information: '', agreementCode: '1', sendNumber: '1' }, details: [{ cbu: NAC, cents: '100', cuil: '27333333334', loanIdentifier: '0000', reference: '12382026M000000' }] }, BNA_GT_LAYOUTS.oficina);
  const n = await readOfficeAcreditation('GT_PAGOS.txt', gt);
  assert.deepEqual(n.map(r => [r.cuil, r.cbu, r.accountType]), [['27333333334', NAC, 'CA']]);
  const cc = await readOfficeAcreditation('CONTROL.TXT', credicoop66File([{ cuil: '20444444445', name: 'GOMEZ ANA', typeCode: '2', branch: '319', number: '012345', verifier: '6', cents: '100' }]));
  assert.deepEqual(cc.map(r => [r.cuil, r.cbu, r.accountType, r.accountNumber]), [['20444444445', grhCredicoopCbuFromNumber('0123456', '2'), 'CA', '319-012345-6']]);
  await assert.rejects(readOfficeAcreditation('otro.txt', new TextEncoder().encode('hola\r\n')), /no es un archivo de acreditación conocido/);
});

test('el borrador de GRH completa con el archivo de la oficina sólo a quien GRH no le tiene cuenta', async () => {
  const office = officeAccountIndex([[{ cuil: '20111111112', cbu: SANT, accountType: null, accountNumber: null, bank: 'BANCO SANTANDER RIO', source: 'planilla agosto' }]]).index;
  const grh = { banks: new Map([['102', 'BANCO SANTANDER RIO'], ['101', 'BANCO CREDICOOP SUC.JUNIN']]), cuilByLegajo: new Map([['101:10', '20111111112'], ['101:11', '20999999990']]),
    rows: [{ company: '101', legajo: '10', bankCode: '102', typeCode: '2', accountNumber: '1234567', cbu12: null, cbu: '' }, { company: '101', legajo: '11', bankCode: '102', typeCode: '2', accountNumber: '1', cbu12: null, cbu: '' },
      { company: '101', legajo: '12', bankCode: '101', typeCode: '2', accountNumber: '0123456', cbu12: null, cbu: '1234567890123456789012' }] };
  const contracts = ['10', '11', '12'].map(n => ({ contractId: '00000000-0000-4000-8000-0000000000' + n, employeeNumber: n, name: 'x', registrationId: 'r' + n }));
  const { accounts, summary } = grhBankDraft({ contracts }, grh, [], { validFrom: '2026-12-01', documentReference: 'GRH', office, newId: () => 'id' });
  assert.equal(summary.fromOffice, 1); assert.equal(summary.noCbu, 1); assert.equal(summary.byNumber, 1);
  assert.equal(accounts.find(a => a.contractId.endsWith('10')).cbu, SANT);
  assert.match(accounts.find(a => a.contractId.endsWith('10')).documentReference, /archivo que ya mandó la oficina: planilla agosto/);
  assert.equal(accounts.find(a => a.contractId.endsWith('12')).cbu, grhCredicoopCbuFromNumber('0123456', '2')); // CBU inválido en GRH: se paga por número
});

test('dos archivos con CBU distinto para el mismo CUIL: no se usa ninguno', () => {
  const { index, conflicts } = officeAccountIndex([[{ cuil: '1', cbu: 'a' }], [{ cuil: '1', cbu: 'b' }, { cuil: '2', cbu: 'c' }]]);
  assert.equal(conflicts, 1); assert.deepEqual([...index.keys()], ['2']);
});

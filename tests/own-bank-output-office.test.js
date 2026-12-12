// Santander (planilla del banco), HTC (Tribunal de Cuentas) y planilla de control general, armados
// desde una emisión propia aprobada. Todo inventado: cuentas, personas, importes y organismos.
import test from 'node:test';import assert from 'node:assert/strict';import {unzipSync,strFromU8} from 'fflate';
import {bankOutputFixture,syntheticNet} from './fixtures/own-bank-output-synthetic.js';import {syntheticCbu} from './fixtures/own-bank-accounts-synthetic.js';import {ownRunHash} from '../lib/internal-own-payroll-run.js';
import {BANK_PAYMENT_CHANNEL_VERSION} from '../assets/own-bank-accounts-model.js';
import {bankOfficeRoute,BANK_OFFICE_FILES} from '../assets/own-bank-output-routing.js';
import {SANTANDER_TEMPLATE,prepareSantanderOutput,santanderProfile,createSantanderXlsx,createSantanderCsv,santanderWorkbook,santanderPagosRead,santanderAmount,santanderPage,sameSantanderOutput,xlsxCells,xlsxSharedStrings} from '../assets/own-bank-output-santander.js';
import {prepareHtcOutput,htcProfile,createHtcTxt,htcAccountNumber,HTC_PENDING_REPORTS,sameHtcOutput} from '../assets/own-bank-output-htc.js';
import {prepareGeneralControl,generalControlModel,generalControlTables,createGeneralControlXlsx,sameGeneralControl} from '../assets/own-bank-output-general.js';
import {OFFICE_BANK_OUTPUTS,officeBankOutput} from '../assets/own-bank-output-office.js';
import {htc78Read,byEmployeeNumber} from '../assets/own-bank-output-layouts.js';
import {prepareBankOutput,createBankOutputTxt} from '../assets/own-bank-output-model.js';
import {prepareCredicoopOutput,createCredicoopTxt} from '../assets/own-bank-output-credicoop.js';
import {prepareTransfersVarOutput,createTransfersVarTxt} from '../assets/own-bank-output-transfers-var.js';

// Cada sexto de la emisión va a un destino distinto: Nación, Santander, Credicoop, dos bancos sin archivo, Santander.
const ENTITIES=['0110001','0720001','1910001','2850001','0170001','0720002'];
function fixture(count=24){
  const f=bankOutputFixture(count);
  for(const [i,a]of f.accounts.configuration.definition.accounts.entries()){const e=ENTITIES[i%6];a.cbu=syntheticCbu(e,String(i+1).padStart(13,'0'));a.accountType=i%4===3?'CC':'CA';if(e.startsWith('011'))a.accountType='CA';a.accountNumber=e.startsWith('191')?'319-'+String(i+11).padStart(6,'0')+'-7':e.startsWith('072')?String(4000+i):null;}
  for(const [i,e]of f.closes[0].snapshot.employees.entries())if(i>=18)e.jurisdiction.code='55';
  reseal(f);return f;
}
function reseal(f){for(const c of f.closes){c.snapshotSha256=ownRunHash(c.snapshot);f.batch.snapshot.sources.find(s=>s.id===c.groupId).snapshotSha256=c.snapshotSha256;}f.batch.snapshotSha256=ownRunHash(f.batch.snapshot);}
function rename(f,i,name){f.batch.snapshot.records[i].name=name;f.accounts.sources.contracts[i].name=name;f.batch.snapshotSha256=ownRunHash(f.batch.snapshot);}
const santander={jurisdictionCode:'42',currency:'ARS',creditDate:'2026-10-09',profileConfirmed:true,allowRepeatedDestinations:false};
const htc={jurisdictionCode:'all',liquidationDate:'2026-10-31',currency:'ARS',creditDate:'2026-10-09',profileConfirmed:true};
const general={currency:'ARS',creditDate:'2026-10-09'};
const pagos=bytes=>{const book=unzipSync(bytes);return {book,...santanderPagosRead(strFromU8(book['xl/worksheets/sheet2.xml']),strFromU8(book['xl/sharedStrings.xml']))};};

test('routing: the CBU entity of the approved account decides the file; a declared channel overrides it; no account, no file',()=>{
  const row=(cbuPrefix,extra={})=>({account:{cbu:syntheticCbu(cbuPrefix),accountType:'CA',...extra}});
  assert.equal(bankOfficeRoute(row('0110001')).file,'bna');assert.equal(bankOfficeRoute(row('0110001',{accountType:'CC'})).file,'none');assert.equal(bankOfficeRoute(row('0720001')).file,'santander');assert.equal(bankOfficeRoute(row('1910001')).file,'credicoop');assert.equal(bankOfficeRoute(row('2850001')).file,'transfers');
  assert.equal(bankOfficeRoute({account:null}).file,'none');
  const declared=channel=>({paymentChannelVersion:BANK_PAYMENT_CHANNEL_VERSION,paymentChannel:channel});
  assert.equal(bankOfficeRoute(row('1910001',declared('credicoop_transfers'))).file,'transfers');assert.equal(bankOfficeRoute(row('0720001',declared('bank_payroll'))).file,'santander');assert.equal(bankOfficeRoute(row('2850001',declared('bank_payroll'))).file,'none');assert.equal(bankOfficeRoute(row('2850001',declared(null))).file,'none');
  assert.deepEqual(Object.keys(BANK_OFFICE_FILES),['bna','credicoop','santander','transfers','none']);
});

test('Santander: the bank template sheets and titles, and one typed row per approved Santander account of the jurisdiction',async()=>{
  const f=fixture(),r=await prepareSantanderOutput(f.batch,f.accounts,santander,f.closes);assert.equal(r.ready,true);assert.equal(r.recordCount,24);
  const expected=r.rows.filter(x=>x.account.cbu.startsWith('072')&&x.jurisdiction.code==='42');assert.equal(r.selectedCount,expected.length);assert.equal(r.selectedCount,6);
  const out=createSantanderXlsx(r),{book,layout,records,roundedAmounts}=pagos(out.bytes);assert.equal(out.filename,'ACREDITACION SANTANDER 10.2026- JUR.42.xlsx');assert.equal(out.recordCount,6);assert.equal(roundedAmounts,0);
  assert.deepEqual([...strFromU8(book['xl/workbook.xml']).matchAll(/<sheet name="([^"]+)"/g)].map(m=>m[1]),['Ayuda','Pagos','Beneficiarios','Liquidaciónes','Retenciones']);
  assert.equal(layout.F2,'Numero de Envío:');assert.equal(layout.A6,'INFORMACIÓN DEL PAGO');assert.equal(layout.K6,'INFORMACIÓN PROPIA DE LIQUIDACIÓN');assert.deepEqual(layout.headers,[...SANTANDER_TEMPLATE.headers]);assert.equal(layout.headers.length,14);
  const strings=xlsxSharedStrings(strFromU8(book['xl/sharedStrings.xml']));assert.equal(xlsxCells(strFromU8(book['xl/worksheets/sheet1.xml']),strings).get('D1').value,'V2.9');assert.equal(xlsxCells(strFromU8(book['xl/worksheets/sheet3.xml']),strings).get('A7').value,'CUIT');assert.equal(xlsxCells(strFromU8(book['xl/worksheets/sheet5.xml']),strings).get('K7').value,'Total retenido');
  // Tipos de celda como en la planilla de la oficina: E y G número; A, C, D, F y H texto; el resto vacío.
  const cells=xlsxCells(strFromU8(book['xl/worksheets/sheet2.xml']),strings);assert.deepEqual(['A','C','D','E','F','G','H'].map(c=>cells.get(c+'8').type),['s','s','s','n','s','n','s']);for(const c of ['B','I','J','K','L','M','N'])assert.equal(cells.has(c+'8'),false);assert.equal(cells.has('A14'),false);
  assert.equal(cells.get('A8').value,'T');assert.equal(cells.get('D8').value,'CUIL');assert.equal(cells.get('F8').value,'09/10/2026');assert.match(strFromU8(book['xl/worksheets/sheet2.xml']),/<mergeCell ref="A6:J6"\/><mergeCell ref="K6:N6"\/>/);assert.doesNotMatch(strFromU8(book['xl/worksheets/sheet2.xml']),/<f>/);assert.equal(Object.keys(book).some(n=>/vba|macro/i.test(n)),false);
  assert.deepEqual(records.map(x=>x.name),[...records.map(x=>x.name)].sort());assert.deepEqual(new Set(records.map(x=>x.cbu)),new Set(expected.map(x=>x.account.cbu)));
  for(const rec of records){const row=expected.find(x=>x.account.cbu===rec.cbu);assert.equal(rec.cuil,row.cuil);assert.equal(rec.cents,row.cents);assert.equal(rec.date,'09/10/2026');assert.equal(rec.name,row.name);}
  assert.equal(records.reduce((n,x)=>n+BigInt(x.cents),0n).toString(),r.totalCents);assert.equal(out.totalCents,r.totalCents);
});
test('Santander: reading the workbook and building it again gives identical bytes; amounts are exact numbers',async()=>{
  const records=[{name:'ÁRBOL ÚNICO, MARÍA <JOSÉ> & CÍA',cuil:'20990010015',date:'27/08/2026',cents:'123456789',cbu:syntheticCbu('0720001','0000000000021')},{name:'',cuil:'27990010025',date:'27/08/2026',cents:'10',cbu:syntheticCbu('0720001','0000000000022')},{name:' ÍTEM JUAN ',cuil:'20990010035',date:'27/08/2026',cents:'99999999999900',cbu:syntheticCbu('0720002','0000000000023')}];
  records[0].name=records[0].name.slice(0,30);const bytes=santanderWorkbook(records),read=pagos(bytes);assert.deepEqual(read.records,records);assert.deepEqual(santanderWorkbook(read.records),bytes);
  assert.equal(santanderAmount('123456789'),'1234567.89');assert.equal(santanderAmount('10'),'0.1');assert.equal(santanderAmount('5'),'0.05');assert.equal(santanderAmount('100'),'1');assert.equal(santanderAmount('99999999999900'),'999999999999');assert.throws(()=>santanderAmount('0'));assert.throws(()=>santanderAmount('1'.repeat(16)),/exactitud/);
  assert.throws(()=>santanderWorkbook([]),/no tiene pagos/);assert.throws(()=>santanderWorkbook([{...records[0],name:'X'.repeat(31)}]),/incompleto/);assert.throws(()=>santanderWorkbook([{...records[0],date:'2026-08-27'}]),/incompleto/);
  // Una planilla tocada a mano (importe como texto) no pasa por buena.
  const sheet=strFromU8(read.book['xl/worksheets/sheet2.xml']).replace(/<c r="G8" s="3"><v>[^<]+<\/v><\/c>/,'<c r="G8" t="s"><v>0</v></c>');assert.throws(()=>santanderPagosRead(sheet,strFromU8(read.book['xl/sharedStrings.xml'])),/fila 8/);
});
test('Santander: 42 and 55 are separate complete workbooks; a missing account, a pending channel or a repeated CBU blocks the file',async()=>{
  const f=fixture(),a=await prepareSantanderOutput(f.batch,f.accounts,santander,f.closes),b=await prepareSantanderOutput(f.batch,f.accounts,{...santander,jurisdictionCode:'55'},f.closes);
  assert.equal(a.selectedCount+b.selectedCount,8);assert.equal(sameSantanderOutput(a,b),false);assert.match(createSantanderXlsx(b).filename,/JUR\.55\.xlsx$/);assert.equal(santanderPage(a,'',1).rows.length,24);assert.equal(santanderPage(a,a.rows[1].employeeNumber).filtered,1);
  assert.ok(a.rows.some(r=>r.selectionReason==='Otra jurisdicción')&&a.rows.some(r=>r.selectionReason.startsWith('Va en otro archivo · Banco Nación')));
  assert.equal(new TextDecoder().decode(createSantanderCsv(a).bytes).trimEnd().split('\r\n').length,25);
  for(const [mutate,code]of [[g=>g.accounts.configuration.definition.accounts.splice(5,1),'ACCOUNT_DESTINATION_UNKNOWN'],[g=>Object.assign(g.accounts.configuration.definition.accounts[2],{paymentChannelVersion:BANK_PAYMENT_CHANNEL_VERSION,paymentChannel:null}),'PAYMENT_CHANNEL_UNKNOWN'],[g=>{g.closes[0].snapshot.employees[20].jurisdiction.code=null;reseal(g);},'JURISDICTION_MISSING']]){const g=fixture();mutate(g);const r=await prepareSantanderOutput(g.batch,g.accounts,santander,g.closes);assert.equal(r.ready,false);assert.ok(r.issues.includes(code),code);assert.throws(()=>createSantanderXlsx(r),/parcial/);}
  const g=fixture();g.accounts.configuration.definition.accounts[7].cbu=g.accounts.configuration.definition.accounts[1].cbu;let r=await prepareSantanderOutput(g.batch,g.accounts,santander,g.closes);assert.equal(r.repeatedDestinationCount,1);assert.equal(r.ready,false);assert.throws(()=>createSantanderXlsx(r));r=await prepareSantanderOutput(g.batch,g.accounts,{...santander,allowRepeatedDestinations:true},g.closes);assert.equal(r.ready,true);assert.equal(pagos(createSantanderXlsx(r).bytes).records.length,6);
  const empty=bankOutputFixture(2),e=await prepareSantanderOutput(empty.batch,empty.accounts,santander,empty.closes);assert.ok(e.issues.includes('EMPTY_SELECTION'));assert.throws(()=>createSantanderXlsx(e));
  assert.throws(()=>santanderProfile({...santander,profileConfirmed:false}));assert.throws(()=>santanderProfile({...santander,jurisdictionCode:'all'}));assert.throws(()=>createSantanderXlsx(structuredClone(a)),/Revisá/);assert.throws(()=>{a.rows[0].cents='1';},TypeError);
});
test('Santander: names longer than the 30 characters of the template are cut and counted; nets are never rounded',async()=>{
  const f=fixture(6);rename(f,1,'Apellido Compuesto Larguísimo, Nombre Uno Dos');const r=await prepareSantanderOutput(f.batch,f.accounts,santander,f.closes),out=createSantanderXlsx(r);assert.equal(out.truncatedNameCount,1);assert.ok(pagos(out.bytes).records.some(x=>x.name==='Apellido Compuesto Larguísimo,'));
  const g=bankOutputFixture(1);g.accounts.configuration.definition.accounts[0].cbu=syntheticCbu('0720001');syntheticNet(g,'1.23000001');const bad=await prepareSantanderOutput(g.batch,g.accounts,santander,g.closes);assert.ok(bad.rows[0].issues.includes('FRACTIONAL_CENTS'));assert.throws(()=>createSantanderXlsx(bad));
});

test('HTC: one 78-position row per receipt paid into a numbered Credicoop or Santander account, ordered by legajo',async()=>{
  const f=fixture(),r=await prepareHtcOutput(f.batch,f.accounts,htc,f.closes);assert.equal(r.ready,true);
  const expected=r.rows.filter(x=>['072','191'].includes(x.account.cbu.slice(0,3))).sort((a,b)=>byEmployeeNumber(a.employeeNumber,b.employeeNumber));assert.equal(r.selectedCount,12);assert.equal(expected.length,12);
  const out=createHtcTxt(r),read=htc78Read(out.bytes);assert.equal(out.bytes.length,12*80);assert.equal(out.filename,'HTC 10.2026- ACREDITACION.txt');assert.equal(read.organism,'Municipalidad de Junin');assert.ok(out.bytes.every(b=>b<128));
  for(const [i,row]of expected.entries()){const rec=read.records[i];assert.equal(rec.cuil,row.cuil);assert.equal(rec.cents,row.cents);assert.equal(rec.date,'2026-10-31');assert.equal(rec.typeCode,row.account.accountType==='CC'?'1':'2');assert.equal(rec.account,row.account.cbu.startsWith('191')?(row.account.accountNumber.slice(4,10)+'7').replace(/^0+/,''):row.account.accountNumber);}
  assert.equal(read.records.reduce((n,x)=>n+BigInt(x.cents),0n).toString(),r.totalCents);assert.ok(r.rows.some(x=>!x.selected&&/cobra por CBU/.test(x.selectionReason)));
  const j=await prepareHtcOutput(f.batch,f.accounts,{...htc,jurisdictionCode:'55'},f.closes);assert.equal(j.selectedCount,3);assert.equal(createHtcTxt(j).filename,'HTC 10.2026- ACREDITACION JUR.55.txt');assert.equal(sameHtcOutput(r,j),false);
  assert.equal(new TextDecoder().decode(createHtcTxt(r,'Organismo inventado').bytes).slice(0,32),'||Organismo inventado          |');assert.deepEqual(HTC_PENDING_REPORTS,['HTC - Total Haberes','HTC - Personal']);
});
test('HTC: account numbers are never taken from the CBU; a missing type or number blocks the file',async()=>{
  assert.equal(htcAccountNumber({accountNumber:'319-001234-5'},'credicoop'),'12345');assert.equal(htcAccountNumber({accountNumber:'319-123456-7'},'credicoop'),'1234567');assert.equal(htcAccountNumber({accountNumber:'1234567'},'santander'),'1234567');assert.equal(htcAccountNumber({accountNumber:'0012'},'santander'),'0012');
  for(const [number,file]of [[null,'santander'],['12345678','santander'],['00001/02','santander'],['0000000','santander'],['1234567','credicoop'],['319-000000-0','credicoop']])assert.equal(htcAccountNumber({accountNumber:number},file),null);
  for(const [mutate,code]of [[a=>a[1].accountNumber=null,'HTC_ACCOUNT_NUMBER'],[a=>a[1].accountType=null,'HTC_ACCOUNT_TYPE'],[a=>a[2].accountNumber='0001234','HTC_ACCOUNT_NUMBER']]){const f=fixture(6);mutate(f.accounts.configuration.definition.accounts);const r=await prepareHtcOutput(f.batch,f.accounts,htc,f.closes);assert.equal(r.ready,false);assert.ok(r.rows.some(x=>x.issues.includes(code)),code);assert.throws(()=>createHtcTxt(r),/parcial/);}
  assert.throws(()=>htcProfile({...htc,liquidationDate:'31/10/2026'}));assert.throws(()=>htcProfile({...htc,profileConfirmed:false}));assert.throws(()=>htcProfile({...htc,jurisdictionCode:'99'}));
});

test('general control: every receipt lands in exactly one file and the totals reconcile with the original closes',async()=>{
  const f=fixture(),r=await prepareGeneralControl(f.batch,f.accounts,general,f.closes),m=generalControlModel(r);
  assert.equal(m.emission.count,24);assert.equal(m.inFiles.count,24);assert.equal(m.unassigned.count,0);assert.equal(m.reconciled,true);assert.equal(m.differenceFilesEmission,'0');assert.equal(m.differenceEmissionClose,'0');assert.equal(m.close.employeeCount,24);
  assert.deepEqual(m.groups.map(g=>[g.file,g.jurisdiction,g.count]),[['credicoop','42',3],['credicoop','55',1],['santander','42',6],['santander','55',2],['transfers',null,8],['bna','42',3],['bna','55',1]]);
  assert.equal(m.groups.reduce((n,g)=>n+BigInt(g.cents),0n).toString(),m.emission.cents);assert.equal(m.emission.cents,r.rows.reduce((n,x)=>n+BigInt(x.cents),0n).toString());
  // Cada renglón del resumen coincide con el archivo que de verdad se descarga para ese banco y jurisdicción.
  const bna=await prepareBankOutput(f.batch,f.accounts,{...f.profile,destinationScope:'nacion_ca',detailLayout:'oficina'},f.closes);assert.equal(createBankOutputTxt(bna).recordCount,3);assert.equal(bna.totalCents,m.groups[5].cents);
  const cred=await prepareCredicoopOutput(f.batch,f.accounts,{jurisdictionCode:'42',accountType:'all',currency:'ARS',creditDate:'2026-10-09',profileConfirmed:true,allowRepeatedDestinations:false},f.closes);assert.equal(createCredicoopTxt(cred).totalCents,m.groups[0].cents);
  const sant=await prepareSantanderOutput(f.batch,f.accounts,santander,f.closes);assert.equal(sant.totalCents,m.groups[2].cents);
  const transfers=await prepareTransfersVarOutput(f.batch,f.accounts,{currency:'ARS',creditDate:'2026-10-09',reviewConfirmed:true,allowRepeatedDestinations:false},f.closes);assert.equal((await createTransfersVarTxt(transfers)).totalCents,m.groups[4].cents);
});
test('general control workbook: a summary sheet plus one sheet per bank and jurisdiction with subtotals per department, exact numbers and no formulas',async()=>{
  const f=fixture(),r=await prepareGeneralControl(f.batch,f.accounts,general,f.closes),out=createGeneralControlXlsx(r),book=unzipSync(out.bytes),t=generalControlTables(r);
  assert.equal(out.filename,'PLANILLA CONTROL GENERAL 10.2026.xlsx');assert.equal(out.reconciled,true);assert.equal(out.recordCount,24);
  assert.deepEqual([...strFromU8(book['xl/workbook.xml']).matchAll(/<sheet name="([^"]+)"/g)].map(m=>m[1]),['Resumen','CRED J42','CRED J55','SANT J42','SANT J55','TRANSF VARIAS','NAC J42','NAC J55']);
  const summary=strFromU8(book['xl/worksheets/sheet1.xml']);for(const text of ['TOTAL EN ARCHIVOS','Sin archivo','DIFERENCIA (emisión − archivos)','NETO DE LOS CIERRES ORIGINALES (1)','CONCILIA: todos los recibos tienen archivo'])assert.ok(summary.includes(text),text);assert.doesNotMatch(strFromU8(book['xl/worksheets/sheet4.xml']),/<f>/);
  const sheet=t.sheets.find(s=>s.name==='SANT J42'),money=v=>BigInt(v.n.replace('.',''));assert.equal(sheet.rows[2][4].b,'NETO A COBRAR');
  const data=sheet.rows.filter(x=>x[0]?.int&&!x[0].bold),subtotals=sheet.rows.filter(x=>x[1]?.b?.startsWith('SUBTOTAL')),total=sheet.rows.at(-1);assert.equal(data.length,6);assert.deepEqual(data.map(x=>Number(x[0].n)),[1,2,3,4,5,6]);
  assert.equal(data.reduce((n,x)=>n+money(x[4]),0n),money(total[4]));assert.equal(subtotals.reduce((n,x)=>n+money(x[4]),0n),money(total[4]));assert.equal(total[0].n,'6');
  assert.match(strFromU8(book['xl/worksheets/sheet4.xml']),/<c r="E4" s="2"><v>\d+\.\d{2}<\/v><\/c>/);
});
test('general control never hides a problem: missing accounts, pending channels and partial emissions stay visible and unreconciled',async()=>{
  const f=fixture();f.accounts.configuration.definition.accounts.splice(4,1);Object.assign(f.accounts.configuration.definition.accounts[6],{paymentChannelVersion:BANK_PAYMENT_CHANNEL_VERSION,paymentChannel:null});f.accounts.configuration.definition.accounts[11].accountType='CC';
  const r=await prepareGeneralControl(f.batch,f.accounts,general,f.closes),m=generalControlModel(r),out=createGeneralControlXlsx(r),book=unzipSync(out.bytes);
  assert.equal(m.unassigned.count,3);assert.equal(m.inFiles.count,21);assert.equal(m.reconciled,false);assert.equal(out.reconciled,false);assert.notEqual(m.differenceFilesEmission,'0');assert.equal(m.inFiles.count+m.unassigned.count,m.emission.count);
  assert.ok([...strFromU8(book['xl/workbook.xml']).matchAll(/<sheet name="([^"]+)"/g)].map(x=>x[1]).includes('SIN ARCHIVO'));assert.ok(strFromU8(book['xl/worksheets/sheet1.xml']).includes('NO CONCILIA TODAVÍA'));
  const pending=generalControlTables(r).sheets.find(s=>s.name==='SIN ARCHIVO').rows.map(x=>x[8]).join(' | ');for(const text of ['Sin cuenta aprobada vigente','Canal de acreditación pendiente','no figura como caja de ahorro'])assert.ok(pending.includes(text),text);
  // Una emisión que no cubre el cierre completo no concilia aunque todos sus recibos tengan archivo.
  const g=fixture(),gone=g.batch.snapshot.records.pop();g.batch.snapshot.recordCount--;g.batch.snapshot.conceptCount-=gone.concepts.length;g.batch.snapshot.sources[0].selectedCount--;g.batch.snapshot.params.filters.employeeTo=g.batch.snapshot.records.at(-1).employeeNumber;g.batch.snapshotSha256=ownRunHash(g.batch.snapshot);const partial=generalControlModel(await prepareGeneralControl(g.batch,g.accounts,general,g.closes));assert.equal(partial.unassigned.count,0);assert.equal(partial.emission.count,23);assert.equal(partial.close.employeeCount,24);assert.equal(partial.reconciled,false);assert.notEqual(partial.differenceEmissionClose,'0');
  for(const mutate of [x=>{x.batch.state='prepared';x.batch.review=null;x.batch.permissions.canDownload=false;},x=>x.accounts.sources.contracts[3].name='Otra identidad inventada']){const x=fixture();mutate(x);const bad=await prepareGeneralControl(x.batch,x.accounts,general,x.closes);assert.throws(()=>createGeneralControlXlsx(bad));}
  assert.throws(()=>createGeneralControlXlsx(structuredClone(r)));assert.equal(sameGeneralControl(r,await prepareGeneralControl(f.batch,f.accounts,general,f.closes)),true);
});
test('general control accepts a month emitted in parts and refuses to count the same receipt twice',async()=>{
  const f=fixture(),a=await prepareGeneralControl(f.batch,f.accounts,general,f.closes),b=await prepareGeneralControl(f.batch,f.accounts,general,f.closes);assert.throws(()=>generalControlModel([a,b]),/dos partes/);
  const m=generalControlModel([a]);assert.equal(m.parts,1);assert.equal(m.emission.count,24);
});

test('the panel registry describes each office output in plain words and exposes only the files it can build',()=>{
  assert.deepEqual(Object.keys(OFFICE_BANK_OUTPUTS),['santander','htc','general']);assert.equal(officeBankOutput('bna'),null);assert.equal(officeBankOutput('toString'),null);assert.equal(officeBankOutput(undefined),null);
  assert.deepEqual(Object.keys(OFFICE_BANK_OUTPUTS.santander.files),['xlsx','csv']);assert.deepEqual(Object.keys(OFFICE_BANK_OUTPUTS.htc.files),['txt']);assert.deepEqual(Object.keys(OFFICE_BANK_OUTPUTS.general.files),['xlsx']);assert.equal(OFFICE_BANK_OUTPUTS.general.downloadWithIssues,true);
  for(const o of Object.values(OFFICE_BANK_OUTPUTS)){assert.ok(o.option.length>10&&o.help.length>40&&o.confirm.length>10);for(const k of ['profile','prepare','page','same','summary','scope','done','buttons'])assert.equal(typeof o[k],'function');}
  assert.match(OFFICE_BANK_OUTPUTS.santander.help,/confirmá con el banco/);assert.match(OFFICE_BANK_OUTPUTS.htc.help,/todavía no están/);
  assert.deepEqual(OFFICE_BANK_OUTPUTS.htc.profile({currency:'ARS',creditDate:'2026-10-09',jurisdictionCode:'all',date:'2026-10-31',confirmed:true,repeated:false}),htc);assert.deepEqual(OFFICE_BANK_OUTPUTS.santander.profile({currency:'ARS',creditDate:'2026-10-09',jurisdictionCode:'42',date:'',confirmed:true,repeated:false}),santander);
});

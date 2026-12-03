// Salida bancaria del período entero a partir de varias emisiones («Mes entero»): mismas filas, mismos importes y mismo
// TXT que una emisión única con los mismos recibos; nunca un mes incompleto, repetido o sin verificar. Todo sintético.
import test from 'node:test';import assert from 'node:assert/strict';
import {bankOutputFixture} from './fixtures/own-bank-output-synthetic.js';import {syntheticCbu} from './fixtures/own-bank-accounts-synthetic.js';
import {uid} from './fixtures/own-payroll-program-synthetic.js';
import {ownRunHash} from '../lib/internal-own-payroll-run.js';
import {prepareBankOutput,prepareBankControl,bankReceiptPart,bankClosePart,bankRowReceipt,bankReceiptSummary,createBankOutputTxt,createBankOutputCsv,sameBankOutput,verifiedBankOutputControl,verifiedBankControl,BANK_OUTPUT_ISSUES} from '../assets/own-bank-output-model.js';
import {bankControlTables,createBankControlCsv,createBankOutputXlsx} from '../assets/own-bank-output-export.js';
import {prepareCredicoopOutput,createCredicoopTxt,createCredicoopCsv} from '../assets/own-bank-output-credicoop.js';
import {prepareTransfersVarOutput} from '../assets/own-bank-output-transfers-var.js';

// Parte la emisión única de la muestra en emisiones por contratos exactos, como las conserva «Mes entero».
function split(f,sizes){
 const batches=[];let offset=0;
 for(const [index,size] of sizes.entries()){
  const records=f.batch.snapshot.records.slice(offset,offset+size);offset+=size;
  const batch=structuredClone(f.batch);batch.id=uid(6000+index);batch.preparedAt='2026-10-05T15:0'+index+':00Z';batch.review={...batch.review,id:uid(6100+index)};
  Object.assign(batch.snapshot,{version:'own-receipt-snapshot.v2',identityBasis:'owned_registration_verified_at_capture',params:{...batch.snapshot.params,contracts:records.map(r=>r.contractId).sort()},records:structuredClone(records),recordCount:records.length,conceptCount:records.reduce((n,r)=>n+r.concepts.length,0),sources:[{...batch.snapshot.sources[0],selectedCount:records.length}]});
  batch.snapshotSha256=ownRunHash(batch.snapshot);batches.push(batch);
 }
 return batches;
}
const partsOf=batches=>Promise.all(batches.map(bankReceiptPart)),closesOf=f=>Promise.all(f.closes.map(bankClosePart));
const plain=row=>{const {receiptId,receiptSha256,receiptReviewId,...rest}=row;return rest;};
const decode=file=>new TextDecoder().decode(file.bytes);

test('el período en tres emisiones da las mismas filas, importes y TXT que la emisión única',async()=>{
 const f=bankOutputFixture(35),single=await prepareBankOutput(f.batch,f.accounts,f.profile,f.closes),batches=split(f,[15,15,5]);
 const month=await prepareBankOutput(await partsOf(batches),f.accounts,f.profile,await closesOf(f));
 assert.equal(single.ready,true);assert.equal(month.ready,true);assert.equal(month.recordCount,35);assert.equal(month.selectedCount,single.selectedCount);assert.equal(month.totalCents,single.totalCents);
 assert.deepEqual(month.rows.map(plain),single.rows.map(r=>structuredClone(r)));
 assert.deepEqual(createBankOutputTxt(month).bytes,createBankOutputTxt(single).bytes,'el TXT del banco es idéntico byte a byte');
 // Cada fila dice de qué emisión salió; la salida única no cambia de forma.
 assert.ok(single.rows.every(r=>!Object.hasOwn(r,'receiptId')));assert.equal(single.receiptId,f.batch.id);assert.ok(!Object.hasOwn(single,'receiptParts'));
 const byContract=new Map(batches.flatMap(b=>b.snapshot.records.map(r=>[r.contractId,b])));
 for(const row of month.rows){const b=byContract.get(row.contractId);assert.deepEqual(bankRowReceipt(month,row),{id:b.id,sha256:b.snapshotSha256,reviewId:b.review.id});}
 assert.equal(month.receiptId,null);assert.equal(month.receiptParts.length,3);assert.equal(month.expectedCount,35);assert.match(bankReceiptSummary(month).id,/^3 emisiones del período: /);
 assert.deepEqual(bankReceiptSummary(single),{id:f.batch.id,sha256:f.batch.snapshotSha256,reviewId:f.batch.review.id});
 const csv=decode(createBankOutputCsv(month));for(const b of batches)assert.ok(csv.includes(b.id)&&csv.includes(b.snapshotSha256));assert.equal(csv.trimEnd().split('\r\n').length,36);
 assert.ok(createBankOutputXlsx(month).bytes.length>100);assert.ok(Object.values(month.selection.filters).every(v=>v===''));assert.ok(!Object.hasOwn(month.selection,'contracts'));
 // El orden en que se leen las partes no cambia la salida.
 const reversed=await prepareBankOutput((await partsOf(batches)).reverse(),f.accounts,f.profile,await closesOf(f));assert.equal(sameBankOutput(month,reversed),true);
});

test('los cierres originales sin adelgazar también valen; el control y las otras salidas toman el período entero',async()=>{
 const f=bankOutputFixture(12);for(const[i,a]of f.accounts.configuration.definition.accounts.entries()){a.cbu=syntheticCbu('1910001',String(i+1).padStart(13,'0'));a.accountType='CA';a.accountNumber='001-'+String(i+1).padStart(6,'0')+'-7';}
 const batches=split(f,[5,7]),control=await prepareBankControl(await partsOf(batches),f.accounts,{currency:'ARS',creditDate:f.profile.creditDate},f.closes),single=await prepareBankControl(f.batch,f.accounts,{currency:'ARS',creditDate:f.profile.creditDate},f.closes);
 assert.equal(control.recordCount,12);assert.deepEqual(control.issues,[]);verifiedBankControl(control);assert.equal(bankControlTables(control).totalCents,bankControlTables(single).totalCents);
 const sheet=decode(createBankControlCsv(control));for(const b of batches)assert.ok(sheet.includes(b.id));
 const profile={jurisdictionCode:'42',accountType:'all',currency:'ARS',creditDate:f.profile.creditDate,profileConfirmed:true,allowRepeatedDestinations:false};
 const credicoop=await prepareCredicoopOutput(await partsOf(batches),f.accounts,profile,await closesOf(f)),one=await prepareCredicoopOutput(f.batch,f.accounts,profile,f.closes);
 assert.equal(credicoop.ready,true);assert.equal(credicoop.receiptParts.length,2);assert.equal(credicoop.receiptDecision,null);assert.deepEqual(createCredicoopTxt(credicoop).bytes,createCredicoopTxt(one).bytes);assert.equal(decode(createCredicoopCsv(credicoop)).trimEnd().split('\r\n').length,13);
 const transfers=await prepareTransfersVarOutput(await partsOf(batches),f.accounts,{currency:'ARS',creditDate:f.profile.creditDate,reviewConfirmed:true,allowRepeatedDestinations:false},await closesOf(f));
 assert.equal(transfers.recordCount,12);assert.equal(transfers.receiptParts.length,2);
});

test('un mes al que le falta una emisión no produce TXT ni control: se dice que está incompleto',async()=>{
 const f=bankOutputFixture(35),batches=split(f,[15,15,5]);
 const month=await prepareBankOutput(await partsOf(batches.slice(0,2)),f.accounts,f.profile,await closesOf(f));
 assert.equal(month.recordCount,30);assert.equal(month.expectedCount,35);assert.ok(month.issues.includes('PERIOD_INCOMPLETE'));assert.equal(month.ready,false);assert.equal(month.totalCents,null);
 assert.throws(()=>createBankOutputTxt(month),/parcial/);assert.throws(()=>verifiedBankOutputControl(month));assert.match(BANK_OUTPUT_ISSUES.PERIOD_INCOMPLETE,/no está completo/);
 const control=await prepareBankControl(await partsOf(batches.slice(1)),f.accounts,{currency:'ARS',creditDate:f.profile.creditDate},await closesOf(f));assert.throws(()=>verifiedBankControl(control));
});

test('un recibo en dos emisiones vigentes detiene la salida; no se elige una ni se paga dos veces',async()=>{
 const f=bankOutputFixture(10),batches=split(f,[6,4]),overlap=split(f,[7])[0];overlap.id=uid(6999);
 await assert.rejects(prepareBankOutput(await partsOf([batches[0],batches[1],overlap]),f.accounts,f.profile,await closesOf(f)),/figura en dos emisiones vigentes/);
});

test('una parte sin aprobar, retirada o con otros datos de emisión no pasa en silencio',async()=>{
 const f=bankOutputFixture(10);
 let batches=split(f,[6,4]);batches[1].state='prepared';batches[1].review=null;
 let month=await prepareBankOutput(await partsOf(batches),f.accounts,f.profile,await closesOf(f));assert.ok(month.issues.includes('UNAPPROVED'));assert.equal(month.ready,false);assert.throws(()=>createBankOutputTxt(month));
 batches=split(f,[6,4]);batches[0].state='withdrawn';batches[0].review={...batches[0].review,decision:'withdrawn'};batches[0].permissions.canDownload=false;
 month=await prepareBankOutput(await partsOf(batches),f.accounts,f.profile,await closesOf(f));assert.ok(month.issues.includes('UNAVAILABLE'));assert.equal(month.ready,false);
 batches=split(f,[6,4]);batches[1].snapshot.params.paymentDate='2026-10-09';batches[1].snapshotSha256=ownRunHash(batches[1].snapshot);
 await assert.rejects(prepareBankOutput(await partsOf(batches),f.accounts,f.profile,await closesOf(f)),/no comparten tipos, emisor, fecha de pago o cierres/);
 batches=split(f,[6,4]);batches[1].snapshot.sourceVersion='c'.repeat(64);batches[1].snapshotSha256=ownRunHash(batches[1].snapshot);
 await assert.rejects(prepareBankOutput(await partsOf(batches),f.accounts,f.profile,await closesOf(f)),/no comparten/);
});

test('sólo valen partes verificadas en esta página: ni copias, ni objetos armados a mano, ni contenido alterado',async()=>{
 const f=bankOutputFixture(6),batches=split(f,[3,3]),parts=await partsOf(batches),closes=await closesOf(f);
 await assert.rejects(prepareBankOutput(parts.map(p=>structuredClone(p)),f.accounts,f.profile,closes),/verificá cada emisión/);
 await assert.rejects(prepareBankOutput(batches,f.accounts,f.profile,closes),/verificá cada emisión/);
 await assert.rejects(prepareBankOutput([],f.accounts,f.profile,closes),/verificá cada emisión/);
 await assert.rejects(prepareBankOutput([parts[0],parts[0]],f.accounts,f.profile,closes),/verificá cada emisión/);
 assert.throws(()=>{parts[0].records[0].totals.net='1.00';},TypeError);
 const tampered=structuredClone(batches[0]);tampered.snapshot.records[0].name='Otra persona sintética';await assert.rejects(bankReceiptPart(tampered),/Cambió el contenido conservado/);
 const close=structuredClone(f.closes[0]);close.snapshot.employees[0].departmentCode='9';await assert.rejects(bankClosePart(close));
 // Un cierre adelgazado que no es el de la emisión se rechaza igual que el original.
 const other=bankOutputFixture(6);other.closes[0].snapshot.employees[0].jurisdiction.code='55';other.closes[0].snapshotSha256=ownRunHash(other.closes[0].snapshot);
 await assert.rejects(prepareBankOutput(parts,f.accounts,f.profile,[await bankClosePart(other.closes[0])]),/no coincide con la emisión aprobada/);
 await assert.rejects(prepareBankOutput(parts,f.accounts,f.profile,[]),/todos los cierres/);
});

test('pantalla: la descarga no vuelve a bajar una emisión ya verificada sólo si su huella, estado, vigencia y decisión no cambiaron; lo retenido se suelta con la revisión',async()=>{
 const {readFileSync}=await import('node:fs');const panel=readFileSync(new URL('../assets/own-bank-output-panel.js',import.meta.url),'utf8');
 assert.match(panel,/const samePart=\(part,emission\)=>part\.id===emission\.id&&part\.snapshotSha256===emission\.snapshotSha256&&part\.state===emission\.state&&part\.sourceCurrent===emission\.sourceCurrent&&part\.sourceVersion===emission\.sourceVersion&&part\.recordCount===emission\.recordCount&&part\.permissions\.canDownload===emission\.permissions\.canDownload&&\(part\.review\?\.id\?\?null\)===\(emission\.review\?\.id\?\?null\);/);
 assert.match(panel,/let part=verifiedParts\.get\(emission\.id\);if\(!part\|\|!samePart\(part,emission\)\)\{status\([\s\S]{0,200}?\);part=await bankReceiptPart\(/);
 // Cada «Revisar», cada error y cada retiro de datos (pestaña oculta, cambio de tarea, cierre de sesión) vacían lo retenido.
 assert.match(panel,/function invalidate\(message,[^)]*\)\{epoch\+\+;[\s\S]{0,120}?verifiedParts\.clear\(\);/);assert.match(panel,/function invalidateReview\(\)\{review=null;reviewSource=null;verifiedParts\.clear\(\);/);
 assert.match(panel,/perform\(async valid=>\{invalidateReview\(\);const p=profile\(\),id=\$\('batch'\)\.value;/);
});

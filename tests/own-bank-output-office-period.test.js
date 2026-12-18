// Salidas de la oficina (Banco Nación con el diseño de la oficina, control Credicoop de 66, Transferencias varias, Santander,
// Tribunal de Cuentas y planilla general) armadas con «Mes entero»: un período conservado en varias emisiones da los mismos
// bytes que la emisión única con los mismos recibos. Todo inventado.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {unzipSync,strFromU8} from 'fflate';
import {bankOutputFixture} from './fixtures/own-bank-output-synthetic.js';import {syntheticCbu} from './fixtures/own-bank-accounts-synthetic.js';
import {uid} from './fixtures/own-payroll-program-synthetic.js';
import {ownRunHash} from '../lib/internal-own-payroll-run.js';
import {prepareBankOutput,createBankOutputTxt,bankReceiptPart,bankClosePart} from '../assets/own-bank-output-model.js';
import {prepareCredicoopOutput,createCredicoopTxt,createCredicoopControlTxt} from '../assets/own-bank-output-credicoop.js';
import {prepareTransfersVarOutput,createTransfersVarTxt} from '../assets/own-bank-output-transfers-var.js';
import {OFFICE_BANK_OUTPUTS} from '../assets/own-bank-output-office.js';
import {generalControlModel} from '../assets/own-bank-output-general.js';

const ENTITIES=['0110001','0720001','1910001','2850001','0170001','0720002'];
function fixture(count=24){
 const f=bankOutputFixture(count);
 for(const [i,a]of f.accounts.configuration.definition.accounts.entries()){const e=ENTITIES[i%6];a.cbu=syntheticCbu(e,String(i+1).padStart(13,'0'));a.accountType=i%4===3&&!e.startsWith('011')?'CC':'CA';a.accountNumber=e.startsWith('191')?'319-'+String(i+11).padStart(6,'0')+'-7':e.startsWith('072')?String(4000+i):null;}
 for(const [i,e]of f.closes[0].snapshot.employees.entries())if(i>=18)e.jurisdiction.code='55';
 for(const c of f.closes){c.snapshotSha256=ownRunHash(c.snapshot);f.batch.snapshot.sources.find(s=>s.id===c.groupId).snapshotSha256=c.snapshotSha256;}f.batch.snapshotSha256=ownRunHash(f.batch.snapshot);return f;
}
// Igual que tests/own-bank-output-period.test.js: la emisión única partida en emisiones por contratos exactos.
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
const month=async f=>({parts:await Promise.all(split(f,[10,9,5]).map(bankReceiptPart)),closes:await Promise.all(f.closes.map(bankClosePart))});
const same=(a,b)=>assert.deepEqual(Buffer.from(a.bytes),Buffer.from(b.bytes));

test('Banco Nación (diseño de la oficina), Credicoop 30 y 66 y Transferencias varias: el mes en partes da los mismos bytes',async()=>{
 const f=fixture(),m=await month(f),bna={...f.profile,destinationScope:'nacion_ca',detailLayout:'oficina'};
 const one=await prepareBankOutput(f.batch,f.accounts,bna,f.closes),many=await prepareBankOutput(m.parts,f.accounts,bna,m.closes);assert.equal(one.ready,true);assert.equal(many.ready,true);same(createBankOutputTxt(one),createBankOutputTxt(many));assert.match(createBankOutputTxt(many).filename,/^GT_PAGOS-/);
 const cred={jurisdictionCode:'42',accountType:'all',currency:'ARS',creditDate:f.profile.creditDate,profileConfirmed:true,allowRepeatedDestinations:false};
 const c1=await prepareCredicoopOutput(f.batch,f.accounts,cred,f.closes),c2=await prepareCredicoopOutput(m.parts,f.accounts,cred,m.closes);assert.equal(c2.ready,true);same(createCredicoopTxt(c1),createCredicoopTxt(c2));same(createCredicoopControlTxt(c1),createCredicoopControlTxt(c2));
 const tr={currency:'ARS',creditDate:f.profile.creditDate,reviewConfirmed:true,allowRepeatedDestinations:false};
 const t1=await prepareTransfersVarOutput(f.batch,f.accounts,tr,f.closes),t2=await prepareTransfersVarOutput(m.parts,f.accounts,tr,m.closes);assert.equal(t2.ready,true);same(await createTransfersVarTxt(t1),await createTransfersVarTxt(t2));assert.equal(t2.receiptParts.length,3);
});
test('Santander, Tribunal de Cuentas y planilla general: el mes en partes da los mismos archivos y concilia contra los cierres resumidos',async()=>{
 const f=fixture(),m=await month(f),v={currency:'ARS',creditDate:f.profile.creditDate,jurisdictionCode:'42',date:'2026-10-31',confirmed:true,repeated:false};
 for(const [kind,file] of [['santander','xlsx'],['htc','txt']]){
  const o=OFFICE_BANK_OUTPUTS[kind],p=o.profile({...v,jurisdictionCode:kind==='htc'?'all':'42'}),one=await o.prepare(f.batch,f.accounts,p,f.closes),many=await o.prepare(m.parts,f.accounts,p,m.closes);
  assert.equal(one.ready,true,kind);assert.equal(many.ready,true,kind);assert.equal(many.selectedCount,one.selectedCount);assert.equal(many.receiptParts.length,3);assert.equal(one.receiptParts,undefined);same(o.files[file](one),o.files[file](many));assert.equal(o.same(many,await o.prepare(m.parts,f.accounts,p,m.closes)),true);
 }
 const g=OFFICE_BANK_OUTPUTS.general,p=g.profile(v),one=await g.prepare(f.batch,f.accounts,p,f.closes),many=await g.prepare(m.parts,f.accounts,p,m.closes),a=generalControlModel(one),b=generalControlModel(many);
 assert.equal(a.reconciled,true);assert.equal(b.reconciled,true);assert.deepEqual(b.close,a.close);assert.equal(b.close.employeeCount,24);assert.deepEqual(b.groups.map(x=>[x.sheet,x.count,x.cents]),a.groups.map(x=>[x.sheet,x.count,x.cents]));
 const sheets=file=>{const z=unzipSync(file.bytes);return Object.keys(z).filter(n=>/sheet[2-9]\.xml$/.test(n)).sort().map(n=>strFromU8(z[n]));};assert.deepEqual(sheets(g.files.xlsx(many)),sheets(g.files.xlsx(one)));
 // Un mes incompleto no concilia ni habilita los archivos de pago.
 const short={parts:m.parts.slice(0,2),closes:m.closes},s=await OFFICE_BANK_OUTPUTS.santander.prepare(short.parts,f.accounts,OFFICE_BANK_OUTPUTS.santander.profile(v),short.closes);assert.equal(s.ready,false);assert.ok(s.issues.includes('PERIOD_INCOMPLETE'));assert.ok(OFFICE_BANK_OUTPUTS.santander.issues.PERIOD_INCOMPLETE);
 // La planilla general tampoco se descarga con el mes incompleto: lo dice en la revisión y pide completarlo.
 const gs=await g.prepare(short.parts,f.accounts,p,short.closes);assert.ok(gs.issues.includes('PERIOD_INCOMPLETE'));assert.throws(()=>generalControlModel(gs),/emisión y cuentas aprobadas/);
});
test('el panel arma «Mes entero» con las salidas de la oficina: mismo registro en la lectura de una emisión y en la del período',()=>{
 const panel=fs.readFileSync(new URL('../assets/own-bank-output-panel.js',import.meta.url),'utf8');
 assert.equal((panel.match(/return await \(officeMode\(\)\?\.prepare\?\?\{control:prepareBankControl,bna:prepareBankOutput,credicoop:prepareCredicoopOutput,transfers_var:prepareTransfersVarOutput\}\[\$\('mode'\)\.value\]\)\((?:parts|batch),accounts,p,closes\);/g)||[]).length,2);
 assert.doesNotMatch(panel,/<<<<<<<|>>>>>>>/);
});

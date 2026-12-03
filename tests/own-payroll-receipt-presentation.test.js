// Presentación del recibo propio: el sello se mantiene por omisión y sólo cambia con una opción explícita y validada.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {createOwnReceiptPdf,ownReceiptPresentation,OWN_RECEIPT_STAMP_DEFAULT,OWN_RECEIPT_SUBTITLE_DEFAULT} from '../assets/own-payroll-receipt-pdf.js';
import {officeEmission} from './fixtures/own-office-docs-emission.js';

const text=pdf=>[...Buffer.from(pdf.bytes).toString('latin1').matchAll(/<([a-f0-9]+)> Tj/gi)].map(m=>Buffer.from(m[1],'hex').toString('latin1'));
const pdf=(options,emission=officeEmission())=>createOwnReceiptPdf(emission.batch,options);

test('por omisión el recibo lleva el sello de revisión y es idéntico con o sin opciones vacías',async()=>{
 const plain=await pdf(),same=await pdf({presentation:{}}),words=text(plain);
 assert.deepEqual(plain.bytes,same.bytes);assert.ok(words.includes('SIN FIRMA DIGITAL · COPIA PARA REVISIÓN'));assert.ok(words.includes('Recibo propio · copia para revisión'));
 assert.equal(OWN_RECEIPT_STAMP_DEFAULT,'SIN FIRMA DIGITAL · COPIA PARA REVISIÓN');assert.deepEqual(ownReceiptPresentation(),{stampText:OWN_RECEIPT_STAMP_DEFAULT,subtitle:OWN_RECEIPT_SUBTITLE_DEFAULT,paymentPlace:'',signatureLines:[],workedDaysConceptCode:null});
 assert.ok(!words.some(t=>/Días trabajados|Lugar de pago|Firma del/.test(t)));
});
test('con la opción explícita cambian sólo el sello, el subtítulo, el lugar de pago, los renglones de firma y los días',async()=>{
 const base=text(await pdf()),custom=text(await pdf({presentation:{stampText:'ORIGINAL PARA EL AGENTE',subtitle:'',paymentPlace:'Tesorería municipal de ensayo',signatureLines:['Firma del empleador','Firma del agente'],workedDaysConceptCode:'1'}}));
 for(const expected of ['ORIGINAL PARA EL AGENTE','Lugar de pago: Tesorería municipal de ensayo','Firma del empleador','Firma del agente','Días trabajados','14'])assert.ok(custom.includes(expected),expected);
 assert.ok(!custom.includes(OWN_RECEIPT_STAMP_DEFAULT));assert.ok(!custom.includes(OWN_RECEIPT_SUBTITLE_DEFAULT));
 // Ningún importe ni dato conservado cambia: todo lo demás que decía el recibo sigue estando.
 const added=new Set(['ORIGINAL PARA EL AGENTE','Lugar de pago: Tesorería municipal de ensayo','Firma del empleador','Firma del agente','Días trabajados']);
 for(const word of base)if(word!==OWN_RECEIPT_STAMP_DEFAULT&&word!==OWN_RECEIPT_SUBTITLE_DEFAULT)assert.ok(custom.includes(word),word);
 assert.ok(custom.filter(w=>!base.includes(w)).every(w=>added.has(w)||w==='14'));
 assert.ok(!text(await pdf({presentation:{stampText:''}})).includes(OWN_RECEIPT_STAMP_DEFAULT));
});
test('los días no se inventan: sin cantidad en días conservada, o en un recibo anterior a v6, no se imprimen',async()=>{
 assert.ok(!text(await pdf({presentation:{workedDaysConceptCode:'48'}})).includes('Días trabajados'));
 assert.ok(!text(await pdf({presentation:{workedDaysConceptCode:'1'}},officeEmission({v6:false}))).includes('Días trabajados'));
});
test('las opciones se validan: una clave desconocida o un texto inválido corta la descarga',async()=>{
 for(const bad of [{sinSello:true},{stampText:5},{stampText:' con espacio '},{stampText:'x'.repeat(81)},{signatureLines:['a','b','c']},{signatureLines:['']},{workedDaysConceptCode:1},{paymentPlace:'<b>'},[]]){
  assert.throws(()=>ownReceiptPresentation(bad),/opciones de presentación/);await assert.rejects(pdf({presentation:bad}),/opciones de presentación/);}
});
test('ninguna pantalla cambia el sello por su cuenta y la opción está documentada',()=>{
 // La única otra fuente del sello es la firma APROBADA por otra persona (migración 309): ownReceiptOfficialPresentation.
 for(const file of fs.readdirSync('assets').filter(f=>f.endsWith('.js')&&!['own-payroll-receipt-pdf.js','own-receipt-signature-model.js'].includes(f)))assert.doesNotMatch(fs.readFileSync('assets/'+file,'utf8'),/stampText/,file);
 const model=fs.readFileSync('assets/own-receipt-signature-model.js','utf8');assert.equal(model.match(/stampText/g).length,1);assert.match(model,/export function ownReceiptOfficialPresentation\(official,\{state\}=\{\}\)\{\n if\(!official\|\|state!=='approved'\)return undefined;\n return \{stampText:/);
 const doc=fs.readFileSync('docs/OWN_RECEIPT_PRESENTATION.md','utf8');for(const key of ['stampText','subtitle','paymentPlace','signatureLines','workedDaysConceptCode','signature'])assert.ok(doc.includes(key),key);
});

// Firma del recibo oficial: contrato de la propuesta, verificación de la firma vigente y recibo oficial en PDF.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {ownSignatureJpegInfo,ownSignatureProposal,ownSignatureCommand,ownSignatureHash,ownSignatureOfficial,ownReceiptOfficialPresentation,ownSignatureDetail,ownSignatureBootstrap,ownSignatureDecision,ownSignatureRevocation,ownReceiptDigitalSigner,OWN_RECEIPT_SIGNATURE_KINDS,ownSha256Hex,ownBase64} from '../assets/own-receipt-signature-model.js';
import {createOwnReceiptPdf,OWN_RECEIPT_STAMP_DEFAULT} from '../assets/own-payroll-receipt-pdf.js';
import {officeEmission} from './fixtures/own-office-docs-emission.js';
import {syntheticSignatureJpeg} from './fixtures/own-receipt-signature-synthetic.js';

const text=pdf=>[...Buffer.from(pdf.bytes).toString('latin1').matchAll(/<([a-f0-9]+)> Tj/gi)].map(m=>Buffer.from(m[1],'hex').toString('latin1'));
const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
async function official(jpeg=syntheticSignatureJpeg()){
 const body=await ownSignatureProposal({signerName:'Persona Firmante Sintética',signerRole:'Cargo sintético de prueba',jpeg,reason:'Firma exclusivamente sintética para pruebas',baseRevision:0});
 return {version:'own-receipt-signature.v1',current:{revision:1,state:'active',revokedAt:null,revokedBy:null,signature:{proposalId:uid(1),approvalId:uid(2),kind:'scanned_holograph',signerName:body.signerName,signerRole:body.signerRole,imageSha256:body.image.sha256,width:body.image.width,height:body.image.height,authorLabel:'Preparadora sintética',proposedAt:'2026-12-03T10:00:00Z',approvedBy:'Revisora sintética',approvedAt:'2026-12-03T11:00:00Z',requestSha256:await ownSignatureHash(body),image:body.image}}};
}

test('JPEG: medidas y componentes del marcador SOF; lo que no es JPEG completo se rechaza',()=>{
 const jpeg=syntheticSignatureJpeg();assert.deepEqual(ownSignatureJpegInfo(jpeg),{width:240,height:90,components:3});
 assert.throws(()=>ownSignatureJpegInfo(jpeg.slice(0,-2)),/JPEG completo/);assert.throws(()=>ownSignatureJpegInfo(new Uint8Array([0x89,0x50,0x4e,0x47,0,0])),/JPEG/);
 assert.throws(()=>ownSignatureJpegInfo(new Uint8Array(196609).fill(0xff)),/192 KiB/);
});
test('propuesta: aclaración, cargo, imagen con huella y medidas; sólo firma ológrafa escaneada',async()=>{
 const body=await ownSignatureProposal({signerName:'Persona Firmante Sintética',signerRole:'Cargo sintético',jpeg:syntheticSignatureJpeg(),reason:'Fundamento sintético suficiente',baseRevision:0});
 assert.equal(body.kind,'scanned_holograph');assert.equal(body.image.sha256,await ownSha256Hex(syntheticSignatureJpeg()));assert.equal(body.image.width,240);
 for(const change of [b=>{b.kind='digital_certificate';},b=>{b.signerName='';},b=>{b.image.width=241;},b=>{b.image.dataBase64=b.image.dataBase64.slice(4);},b=>{b.reason='corto';},b=>{b.reviewConfirmed=false;},b=>{b.extra=1;}]){
  const bad=structuredClone(body);change(bad);assert.throws(()=>ownSignatureCommand(bad));}
 assert.equal(OWN_RECEIPT_SIGNATURE_KINDS.digital_certificate.available,false);await assert.rejects(ownReceiptDigitalSigner.sign({}),/Ley 25.506/);
 const decision=ownSignatureDecision({command:'approve',proposal:{id:uid(9),requestSha256:'a'.repeat(64)},reason:'Revisada por otra persona sintética',baseRevision:0});assert.equal(decision.command,'approve');
 assert.equal(ownSignatureRevocation({reason:'Revocación sintética fundada',baseRevision:1}).command,'revoke');
});
test('firma vigente: se verifica la imagen contra su huella aprobada; sin firma vigente no hay presentación oficial',async()=>{
 const v=await official(),o=await ownSignatureOfficial(v);assert.equal(o.signerName,'Persona Firmante Sintética');assert.equal(o.components,3);
 const tampered=structuredClone(v);tampered.current.signature.imageSha256='b'.repeat(64);tampered.current.signature.image.sha256='b'.repeat(64);await assert.rejects(ownSignatureOfficial(tampered));
 assert.equal(await ownSignatureOfficial({version:'own-receipt-signature.v1',current:{revision:2,state:'none',signature:null,revokedAt:'2026-12-03T12:00:00Z',revokedBy:'Revisora sintética'}}),null);
 assert.equal(ownReceiptOfficialPresentation(o,{state:'prepared'}),undefined,'una emisión sin aprobar sigue siendo copia');assert.equal(ownReceiptOfficialPresentation(null,{state:'approved'}),undefined);
});
test('recibo oficial: imagen registrada una vez, firma, aclaración, cargo y sello de control; los importes no cambian',async()=>{
 const o=await ownSignatureOfficial(await official()),e=officeEmission(),presentation=ownReceiptOfficialPresentation(o,{state:'approved'});
 const copy=await createOwnReceiptPdf(e.batch),signed=await createOwnReceiptPdf(e.batch,{presentation}),raw=Buffer.from(signed.bytes).toString('latin1'),words=text(signed),base=text(copy);
 assert.equal(signed.pageCount,copy.pageCount);assert.equal((raw.match(/\/Subtype \/Image/g)??[]).length,1,'la imagen se registra una sola vez');
 assert.equal((raw.match(/\/Firma Do/g)??[]).length,signed.recordCount,'una firma por recibo');assert.match(raw,/\/Filter \[\/ASCIIHexDecode \/DCTDecode\]/);
 for(const expected of ['Recibo oficial','RECIBO OFICIAL · FIRMA OLÓGRAFA DIGITALIZADA','Persona Firmante Sintética','Cargo sintético de prueba'])assert.ok(words.includes(expected),expected);
 assert.ok(words.some(w=>w.startsWith('Sello de control · firma vigente revisión 1')));assert.ok(!words.includes(OWN_RECEIPT_STAMP_DEFAULT));
 // Todo lo que decía la copia sigue (salvo el sello y el subtítulo de copia).
 for(const w of base)if(!['SIN FIRMA DIGITAL · COPIA PARA REVISIÓN','Recibo propio · copia para revisión'].includes(w))assert.ok(words.includes(w),w);
 // El JPEG embebido es exactamente el aprobado.
 const hex=/\/Filter \[\/ASCIIHexDecode \/DCTDecode\] \/Length \d+ >>\nstream\n([0-9a-f]+)>/.exec(raw)[1];assert.equal(await ownSha256Hex(Buffer.from(hex,'hex')),o.imageSha256);
 // Sin firma: idéntico byte por byte al recibo de siempre.
 assert.deepEqual((await createOwnReceiptPdf(e.batch,{presentation:ownReceiptOfficialPresentation(null,{state:'approved'})})).bytes,copy.bytes);
});
test('bootstrap y detalle: contrato estricto y la imagen de la propuesta coincide con su huella',async()=>{
 const body=await ownSignatureProposal({signerName:'Persona Firmante Sintética',signerRole:'Cargo sintético',jpeg:syntheticSignatureJpeg(),reason:'Fundamento sintético suficiente',baseRevision:0}),sha=await ownSignatureHash(body);
 const proposal={id:uid(3),requestSha256:sha,kind:'scanned_holograph',signerName:body.signerName,signerRole:body.signerRole,imageSha256:body.image.sha256,width:240,height:90,reason:body.reason,baseRevision:0,createdAt:'2026-12-03T10:00:00Z',authorLabel:'Preparadora sintética',canReview:true,status:'pending',decision:null};
 await ownSignatureDetail({version:'own-receipt-signature.v1',proposal,body:structuredClone(body),currentRevision:0});
 const bad=structuredClone(body);bad.signerRole='Otro cargo sintético';await assert.rejects(ownSignatureDetail({version:'own-receipt-signature.v1',proposal,body:bad,currentRevision:0}));
 ownSignatureBootstrap({version:'own-receipt-signature.v1',current:{revision:0,state:'none',signature:null,revokedAt:null,revokedBy:null},proposals:[proposal],permissions:{canPropose:true,canReview:false},digitalSignature:'not_available'});
 assert.throws(()=>ownSignatureBootstrap({version:'own-receipt-signature.v1',current:{revision:0,state:'none',signature:null,revokedAt:null,revokedBy:null},proposals:[],permissions:{canPropose:true,canReview:false},digitalSignature:'available'}));
});
test('la migración 309 exige otra persona, revisión vigente y no admite firma digital todavía',()=>{
 const sql=fs.readFileSync('scripts/migrations/309-own-receipt-signature.sql','utf8');
 assert.match(sql,/M309_ALREADY_INSTALLED/);assert.doesNotMatch(sql.replace(/--[^\n]*/g,''),/\b(BEGIN|COMMIT);/);
 assert.match(sql,/OWN_RECEIPT_SIGNATURE_INDEPENDENT_REQUIRED/);assert.match(sql,/body_value->>'kind' IS DISTINCT FROM 'scanned_holograph'/);assert.match(sql,/OWN_RECEIPT_SIGNATURE_IMMUTABLE/);
});

// Diseños de la acreditación tal como los manda la oficina. Todos los datos son inventados: los
// registros tienen la FORMA de las muestras (anchos, rellenos, acentos, legajos de 3 y 4 dígitos),
// nunca un valor real. La prueba central de cada diseño es leer → volver a armar → mismos bytes.
import test from 'node:test';import assert from 'node:assert/strict';
import {BNA_GT_LAYOUTS,bnaGtFile,bnaGtRead,bnaGtOfficeReference,bnaGtDetailLine,credicoop30File,credicoop30Read,credicoop66File,credicoop66Read,credicoopControlName,transfersVar167File,transfersVar167Read,transfersVarReference,htc78File,htc78Read,htc78Line,htcAmount,HTC_OFFICE,CREDICOOP_OFFICE,fixedWidthFile,fixedWidthLines,win1252Bytes,win1252Text,byEmployeeNumber} from '../assets/own-bank-output-layouts.js';
import {OWN_GRH_TYPES} from '../assets/own-grh-comparison-model.js';
import {syntheticCbu} from './fixtures/own-bank-accounts-synthetic.js';
import {syntheticTaxId} from './fixtures/own-bank-output-synthetic.js';

const cuil=i=>syntheticTaxId('2099'+String(1000+i).padStart(6,'0'));
const text=bytes=>win1252Text(bytes);
const O=BNA_GT_LAYOUTS.oficina,I=BNA_GT_LAYOUTS.instructivo;
const header={taxId:syntheticTaxId('3099000000'),branch:'0001',account:syntheticCbu('0110001').slice(8),currencyCode:'0',date:'20260827',information:'',agreementCode:'0012340000',sendNumber:'000001'};
const people=[['998','M'],['1004','M'],['12','M'],['4321','M']].map(([employeeNumber,letter],i)=>({cbu:syntheticCbu('0110001',String(i+7).padStart(13,'0')),cents:String(123456789+i*1000+i),cuil:cuil(i),loanIdentifier:'0000',employeeNumber,letter}));
const officeFile=(period='2026-08')=>bnaGtFile({header,details:people.map(p=>({...p,reference:bnaGtOfficeReference({...p,period})}))},O);

test('GT_PAGOS de la oficina: 200 posiciones, CRLF, ASCII, y cada campo donde lo pone la muestra',()=>{
  const bytes=officeFile(),lines=text(bytes).split('\r\n');
  assert.equal(bytes.length,(people.length+2)*202);assert.equal(lines.at(-1),'');assert.ok(bytes.every(b=>b<128));assert.ok(lines.slice(0,-1).every(l=>l.length===200));
  const h=lines[0];assert.equal(h[0],'1');assert.equal(h.slice(1,12),header.taxId);assert.equal(h.slice(12,16),'0001');assert.equal(h.slice(16,30),header.account);assert.equal(h[30],'0');assert.equal(h.slice(31,39),'20260827');assert.equal(h.slice(39,59),' '.repeat(20));assert.equal(h.slice(59,63),'SUE1');assert.equal(h.slice(63,73),'0012340000');assert.equal(h.slice(73,79),'000001');assert.equal(h.slice(79),' '.repeat(121));
  const d=lines[1],p=people[0];assert.equal(d.slice(0,2),'20');assert.equal(d.slice(2,24),p.cbu);assert.equal(d.slice(24,34),p.cents.padStart(10,'0'));
  assert.equal(d.slice(34,49),'99882026M000000');assert.equal(lines[2].slice(34,49),'100482026M00000');assert.equal(lines[3].slice(34,49),'1282026M0000000');
  assert.equal(d.slice(49,71),p.cuil+' '.repeat(11));assert.equal(d.slice(71,74),'296');assert.equal(d.slice(74,85),'000'+p.cuil.slice(2,10));assert.equal(d.slice(85,87),'00');assert.equal(d.slice(87,100),' '.repeat(13));assert.equal(d.slice(100,104),'0000');assert.equal(d.slice(104),' '.repeat(96));
  const t=lines.at(-2);assert.equal(t[0],'3');assert.equal(BigInt(t.slice(1,16)),people.reduce((n,p)=>n+BigInt(p.cents),0n));assert.equal(Number(t.slice(16,23)),people.length);assert.equal(t.slice(23,117),'0'.repeat(94));assert.equal(t.slice(117),' '.repeat(83));
});
test('GT_PAGOS: leer y volver a armar devuelve exactamente los mismos bytes (oficina e instructivo)',()=>{
  for(const period of ['2026-08','2026-12']){const bytes=officeFile(period),r=bnaGtRead(bytes,O,{period});assert.equal(r.count,people.length);assert.deepEqual(r.details.map(d=>[d.employeeNumber,d.letter]),people.map(p=>[p.employeeNumber,p.letter]));
    const again=bnaGtFile({header:r.header,details:r.details.map(d=>({cbu:d.cbu,cents:d.cents,cuil:d.cuil,loanIdentifier:d.loanIdentifier,reference:bnaGtOfficeReference({employeeNumber:d.employeeNumber,letter:d.letter,period})}))},O);assert.deepEqual(again,bytes);}
  const instr=bnaGtFile({header,details:people.map((p,i)=>({...p,reference:'000001'+String(i+1).padStart(9,'0')}))},I),read=bnaGtRead(instr,I);assert.deepEqual(bnaGtFile(read,I),instr);assert.equal(text(instr).split('\r\n')[1].slice(71,85),'102'+people[0].cuil);
});
test('GT_PAGOS: la referencia admite mes de dos dígitos, no recorta y exige letra y legajo numérico',()=>{
  assert.equal(bnaGtOfficeReference({employeeNumber:'0998',period:'2026-12',letter:'S'}),'998122026S00000');assert.equal(bnaGtOfficeReference({employeeNumber:'12345678',period:'2026-11',letter:'V'}),'12345678112026V');
  assert.throws(()=>bnaGtOfficeReference({employeeNumber:'123456789',period:'2026-11',letter:'V'}),/15 posiciones/);assert.throws(()=>bnaGtOfficeReference({employeeNumber:'A-1',period:'2026-08',letter:'M'}),/numérico/);assert.throws(()=>bnaGtOfficeReference({employeeNumber:'1',period:'2026-08',letter:undefined}),/letra/);assert.throws(()=>bnaGtOfficeReference({employeeNumber:'1',period:'2026-13',letter:'M'}),/AAAA-MM/);
});
test('GT_PAGOS: las letras de tipo son las de GRH; sólo M y V están vistas en archivos del banco',()=>{
  for(const [type,letter]of Object.entries(O.typeLetters))assert.equal(letter,OWN_GRH_TYPES[type]);
  assert.deepEqual(O.observedTypeLetters,['M','V']);assert.equal(O.typeLetters.supplementary,undefined);assert.equal(O.documentType,'296');assert.equal(I.documentType,'102');assert.equal(O.headerDate,'creditDate');assert.equal(I.headerDate,'compensationDate');
});
test('GT_PAGOS: el lector rechaza lo que el armador no escribiría',()=>{
  const bytes=officeFile(),bad=(mutate,pattern)=>{const copy=bytes.slice();mutate(copy);assert.throws(()=>bnaGtRead(copy,O,{period:'2026-08'}),pattern);};
  bad(b=>{b[202+71]=49;},/diseño/);bad(b=>{b[202+80]=b[202+80]===57?56:57;},/CUIL/);bad(b=>{b[200]=10;},/CRLF/);assert.throws(()=>bnaGtRead(bytes.slice(0,-1),O,{period:'2026-08'}),/200 posiciones/);assert.throws(()=>bnaGtRead(bytes,O,{period:'2026-07'}),/período/);assert.throws(()=>bnaGtRead(bytes,I),/diseño/);
  assert.throws(()=>bnaGtDetailLine({...people[0],reference:'x'},O),/incompleto/);assert.throws(()=>bnaGtFile({header:{...header,agreementCode:'12345678901'},details:[]},O),/no tiene registros/);assert.throws(()=>bnaGtFile({header:{...header,agreementCode:'12345678901'},details:[{...people[0],reference:'1'.repeat(15)}]},O),/10 dígitos/);
});

const accounts=[{typeCode:'2',branch:'319',number:'012345',verifier:'6',cents:'98765432',cuil:cuil(11),name:'ÑANDÚ QUIMÉRICO, JOSÉ MARÍA ÁNGEL'},{typeCode:'1',branch:'319',number:'000789',verifier:'0',cents:'5',cuil:cuil(12),name:'ÍTEM, ANA'},{typeCode:'2',branch:'319',number:'654321',verifier:'9',cents:'123456789012345',cuil:cuil(13),name:'ÓPALO ÚNICO ÍNDIGO, LUCÍA BELÉN'}];
test('Credicoop 30 y control 66: mismos registros, mismo orden, y el 66 termina en los 30 de la acreditación',()=>{
  const a=credicoop30File(accounts),c=credicoop66File(accounts),la=text(a).split('\r\n'),lc=text(c).split('\r\n');
  assert.equal(a.length,accounts.length*32);assert.equal(c.length,accounts.length*68);assert.ok(a.every(b=>b<128));assert.equal(la[0],'2191319012345660000000'+'98765432');assert.equal(la[1],'1191319000789000000000'+'00000005');assert.equal(la[2].slice(15),'123456789012345');
  for(const [i,r]of accounts.entries()){assert.equal(lc[i].length,66);assert.equal(lc[i].slice(0,11),r.cuil);assert.equal(lc[i].slice(36),la[i]);}
  assert.equal(lc[0].slice(11,36),'ÑANDÚ QUIMÉRICO, JOSÉ MAR');assert.equal(lc[1].slice(11,36),'ÍTEM, ANA'.padEnd(25,' '));assert.equal(lc[2].slice(11,36),'ÓPALO ÚNICO ÍNDIGO, LUCÍA');
  // Windows-1252: una letra acentuada es un solo byte (Ñ = 0xD1, Ú = 0xDA).
  assert.equal(c[11],0xD1);assert.equal(c[15],0xDA);assert.equal(CREDICOOP_OFFICE.nameWidth,25);
});
test('Credicoop 30 y 66: leer y volver a armar devuelve los mismos bytes',()=>{
  const a=credicoop30File(accounts),c=credicoop66File(accounts);assert.deepEqual(credicoop30File(credicoop30Read(a)),a);assert.deepEqual(credicoop66File(credicoop66Read(c)),c);
  assert.deepEqual(credicoop30Read(a)[0],{typeCode:'2',branch:'319',number:'012345',verifier:'6',cents:'98765432'});assert.equal(credicoop66Read(c)[1].name,'ÍTEM, ANA');
  assert.throws(()=>credicoop30Read(new TextEncoder().encode('2191319012345670000000000000001\r\n'.slice(0,30)+'\r\n').map((b,i)=>i===14?55:b)),/30 posiciones/);assert.throws(()=>credicoopControlName('Persona 😀'),/Windows-1252/);assert.throws(()=>credicoop30File([{...accounts[0],cents:'1'.repeat(16)}]),/15 dígitos/);assert.throws(()=>credicoop66File([]),/no tiene registros/);
});

const transfers=[{cbu:syntheticCbu('2850590','0000000000011'),cents:'45678901',cuil:cuil(21),name:'TÉRMINO ÑU, MARÍA JOSÉ',employeeNumber:'998',period:'2026-08'},{cbu:syntheticCbu('1910093','0000000000012'),cents:'100',cuil:cuil(22),name:'Q'.repeat(40),employeeNumber:'1234',period:'2026-08'}];
test('Transferencias varias 167: campos de «CREDICOP OTROS», Windows-1252, CRLF, y vuelta idéntica',()=>{
  const bytes=transfersVar167File(transfers),lines=text(bytes).split('\r\n');assert.equal(bytes.length,transfers.length*169);
  const l=lines[0],r=transfers[0];assert.equal(l.length,167);assert.equal(l.slice(0,22),r.cbu);assert.equal(l.slice(22,32),'0045678901');assert.equal(l.slice(32,54),r.cuil+' '.repeat(11));assert.equal(l.slice(54,94),r.name.padEnd(40,' '));assert.equal(l.slice(94,104),'0000000998');assert.equal(l.slice(104,164),'HABERES 8-2026'.padEnd(60,' '));assert.equal(l.slice(164),'VAR');assert.equal(bytes[55],0xC9);
  assert.deepEqual(transfersVar167File(transfersVar167Read(bytes)),bytes);assert.equal(transfersVar167Read(bytes)[1].name,'Q'.repeat(40));assert.equal(transfersVarReference('2026-12'),'HABERES 12-2026');
  assert.throws(()=>transfersVar167File([{...r,name:'Q'.repeat(41)}]),/40 posiciones/);assert.throws(()=>transfersVar167File([{...r,cents:'10000000000'}]),/10 dígitos/);assert.throws(()=>transfersVar167File([{...r,employeeNumber:'A1'}]),/incompleto/);
});

const tribunal=[{typeCode:'2',date:'2026-08-31',cuil:cuil(31),account:'1234567',cents:'12345678'},{typeCode:'1',date:'2026-08-31',cuil:cuil(32),account:'54321',cents:'99'},{typeCode:'2',date:'2026-08-31',cuil:cuil(33),account:'654321',cents:'100000'}];
test('HTC 78: renglón con «|», cuenta a la izquierda, importe a la derecha con punto, y vuelta idéntica',()=>{
  const bytes=htc78File(tribunal),lines=text(bytes).split('\r\n');assert.equal(bytes.length,tribunal.length*80);assert.ok(bytes.every(b=>b<128));
  assert.equal(lines[0],'||Municipalidad de Junin       |2|31/08/2026|'+tribunal[0].cuil+'|1234567|   123456.78|');assert.equal(lines[1].slice(56),'|54321  |        0.99|');assert.equal(lines[2].slice(56),'|654321 |     1000.00|');assert.ok(lines.slice(0,-1).every(l=>l.length===78));
  const read=htc78Read(bytes);assert.equal(read.organism,HTC_OFFICE.organism);assert.deepEqual(read.records,tribunal);assert.deepEqual(htc78File(read.records,read.organism),bytes);
  assert.equal(htcAmount('5'),'        0.05');assert.throws(()=>htcAmount('1'.repeat(12)),/12 posiciones/);assert.throws(()=>htc78Line({...tribunal[0],account:'12345678'}),/incompleto/);assert.throws(()=>htc78Line(tribunal[0],'Organismo con | barra'),/organismo/);
  assert.deepEqual(htc78File(tribunal,'Otro organismo de prueba').slice(2,26),new TextEncoder().encode('Otro organismo de prueba'));
});
test('ancho fijo: BOM, LF suelto, largo distinto y bytes fuera de Windows-1252 se rechazan; nada se recorta',()=>{
  assert.throws(()=>fixedWidthLines(new Uint8Array([0xEF,0xBB,0xBF,65,13,10]),1));assert.throws(()=>fixedWidthLines(new TextEncoder().encode('AB\nCD\n'),2),/terminados en CRLF|CRLF/);assert.throws(()=>fixedWidthLines(new Uint8Array([65,0x81,13,10]),2),/Windows-1252/);
  assert.throws(()=>fixedWidthFile(['ABC'],2),/2 posiciones/);assert.equal(win1252Bytes('Añ€').join(),'65,241,128');assert.equal(win1252Bytes('日本'),null);assert.equal(win1252Text(new Uint8Array([65,241,128])),'Añ€');
  assert.deepEqual(['1004','998','12','0099','4321'].sort(byEmployeeNumber),['12','0099','998','1004','4321']);
});

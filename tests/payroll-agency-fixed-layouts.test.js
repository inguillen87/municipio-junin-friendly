// Diseños de ancho fijo de Seguro Mutual (121), legajo e importe (18) y mayor dedicación / full time (13).
// Todos los datos son inventados: ninguna persona, documento ni importe real.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cp1252Byte,cp1252Text,fixedWidthBytes,fixedWidthLines} from '../assets/fixed-width-1252.js';
import {SEGURO_MUTUAL_121_FIELDS,SEGURO_MUTUAL_121_WIDTH,SEGURO_MUTUAL_121_DEFAULTS,SEGURO_MUTUAL_DOCUMENT_TYPES,seguroMutual121Line,renderSeguroMutual121,parseSeguroMutual121,parseSeguroMutual121Line,seguroMutual121FileName} from '../assets/payroll-seguro-mutual-121.js';
import {legajoImporte18Line,renderLegajoImporte18,parseLegajoImporte18,parseLegajoImporte18Line,dedication13Line,renderDedication13,parseDedication13,parseDedication13Line,legajoImporte18FileName,dedication13FileName} from '../assets/payroll-simple-fixed-files.js';
import {renderPayrollOsep206,parsePayrollOsep206,PAYROLL_OSEP_206_TERMINAL_PROFILE} from '../assets/payroll-osep-206-generator.js';

const same=(a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b))===0;
const latin=text=>Uint8Array.from(Buffer.from(text,'latin1'));
const seguro=(patch={})=>({policyCode:'00010039',date:'20260831',documentTypeCode:'1',cuil:'20111111116',name:'PEÑA, DEMO ÁNGEL',c606Cents:'120000',c607Cents:'0',c612Cents:'30050',birthDate:'19800229',entryDate:'20050301',cahi:'00',sede:'N',c600:'000000000',pie:'0000',...patch});

test('Windows-1252: Ñ, tildes y € se escriben con un byte; lo que no existe no se reemplaza',()=>{
 assert.equal(cp1252Byte('Ñ'),0xd1);assert.equal(cp1252Byte('€'),0x80);assert.equal(cp1252Byte('ž'),0x9e);assert.equal(cp1252Byte('😀'),undefined);assert.equal(cp1252Byte('\t'),undefined);
 assert.equal(cp1252Text('GÜEMES, ÑANDÚ'),true);assert.equal(cp1252Text('KOŁO'),false);
 const bytes=fixedWidthBytes(['AÑ€','xyz'],3);assert.deepEqual([...bytes],[0x41,0xd1,0x80,13,10,0x78,0x79,0x7a,13,10]);
 assert.deepEqual(fixedWidthLines(bytes),{lines:['AÑ€','xyz'],finalLineEnding:true});
 assert.deepEqual([...fixedWidthBytes(['ab','cd'],2,{finalLineEnding:false})],[97,98,13,10,99,100]);
 assert.deepEqual(fixedWidthLines(Uint8Array.of(97,98,13,10,99,100)),{lines:['ab','cd'],finalLineEnding:false});
 assert.throws(()=>fixedWidthBytes(['abc'],2),/2 posiciones/);assert.throws(()=>fixedWidthBytes(['a😀'],2),/Windows-1252|posiciones/);
 assert.throws(()=>fixedWidthLines(Uint8Array.of(0xef,0xbb,0xbf,65)),/BOM/);assert.throws(()=>fixedWidthLines(Uint8Array.of(65,9,66)),/byte de control/);assert.throws(()=>fixedWidthLines(new Uint8Array(0)),/vacío/);
});

test('Seguro Mutual 121: las catorce columnas suman 121 y coinciden con la definición de GRH',()=>{
 assert.deepEqual(SEGURO_MUTUAL_121_FIELDS.map(f=>[f.grh,f.start,f.end]),[['C3',1,8],['Peri',9,16],['TipoDoc',17,17],['CUIL',18,28],['Nombre',29,68],['c606',69,75],['c607',76,82],['c612',83,89],['fecnac',90,97],['fecIng',98,105],['Cahi',106,107],['Sede',108,108],['c600',109,117],['Pie',118,121]]);
 assert.equal(SEGURO_MUTUAL_121_FIELDS.reduce((n,f)=>n+f.end-f.start+1,0),SEGURO_MUTUAL_121_WIDTH);
 SEGURO_MUTUAL_121_FIELDS.reduce((next,f)=>{assert.equal(f.start,next,f.id);return f.end+1;},1);
 // Los códigos sin significado documentado son valores con nombre y su valor observado.
 assert.deepEqual(SEGURO_MUTUAL_121_DEFAULTS,{policyCodes:{'42':'00010039','55':'00020008'},fileCodes:{'42':'10003','55':'20008'},cahi:'00',sede:'N',c600:'000000000',pie:'0000'});
 assert.deepEqual(SEGURO_MUTUAL_DOCUMENT_TYPES,{1:'1',2:'2',3:'3',4:'5',5:'4',6:'6'});
});

test('Seguro Mutual 121: renglón posición por posición, CRLF, Windows-1252 y totales de control',()=>{
 const line=seguroMutual121Line(seguro());
 assert.equal(line,'00010039'+'20260831'+'1'+'20111111116'+'PEÑA, DEMO ÁNGEL'.padEnd(40)+'0120000'+'0000000'+'0030050'+'19800229'+'20050301'+'00'+'N'+'000000000'+'0000');
 assert.equal(line.length,121);
 const file=renderSeguroMutual121([seguro(),seguro({cuil:'27222222224',name:'SIN FECHA, DEMO',birthDate:null,c607Cents:'9999999',c612Cents:'0'})]);
 assert.equal(file.recordCount,2);assert.equal(file.bytes.length,2*123);
 for(let i=0;i<2;i++)assert.deepEqual([...file.bytes.slice(i*123+121,i*123+123)],[13,10]);
 assert.equal(file.bytes[28+2],0xd1,'Ñ en un byte');assert.ok(!file.bytes.includes(0xc3),'sin UTF-8');
 assert.equal(file.lines[1].slice(89,97),'        ','nacimiento en blanco sólo cuando llega null');
 assert.deepEqual(file.totalsCents,{c606Cents:'240000',c607Cents:'9999999',c612Cents:'30050'});
 assert.equal(seguroMutual121FileName('10003','20260831'),'1000320260831.txt');
 assert.throws(()=>seguroMutual121FileName('1003','20260831'),{code:'SEGURO_121_FILE_CODE'});assert.throws(()=>seguroMutual121FileName('10003','20260231'),{code:'SEGURO_121_DATE'});
});

test('Seguro Mutual 121: leer y volver a escribir da exactamente los mismos bytes',()=>{
 const rows=[seguro(),seguro({cuil:'27222222224',name:'ÑANDÚ, INÉS',birthDate:null,c606Cents:'1',c607Cents:'9999999'}),seguro({cuil:'23333333339',name:'X'.repeat(40),documentTypeCode:'5',entryDate:null})];
 const original=renderSeguroMutual121(rows).bytes,read=parseSeguroMutual121(original);
 assert.equal(read.recordCount,3);assert.deepEqual(read.rows,rows);
 assert.ok(same(renderSeguroMutual121(read.rows).bytes,original));
 // Un archivo con forma de muestra escrito a mano (no por el armador) también vuelve idéntico.
 const sample=latin(['00020008'+'20260831'+'1'+'27444444446'+'GOMEZ DEMO, MAR\xcdA DE LOS \xc1NGELES'.padEnd(40)+'0123456'+'0000000'+'0001234'+'        '+'20110404'+'00N0000000000000',
  '00020008'+'20260831'+'1'+'27555555557'+'ZZ, DEMO'.padEnd(40)+'0000001'+'0000000'+'0000000'+'19991231'+'19991231'+' 0N0000000000000'].join('\r\n')+'\r\n');
 const parsed=parseSeguroMutual121(sample);
 assert.equal(parsed.rows[0].name,'GOMEZ DEMO, MARÍA DE LOS ÁNGELES');assert.equal(parsed.rows[0].birthDate,null);assert.equal(parsed.rows[1].cahi,' 0');
 assert.ok(same(renderSeguroMutual121(parsed.rows).bytes,sample));
 for(const [i,l] of parsed.rows.entries())assert.equal(seguroMutual121Line(parseSeguroMutual121Line(seguroMutual121Line(l))),seguroMutual121Line(l),'renglón '+i);
});

test('Seguro Mutual 121: nada se trunca, se rellena ni se adivina',()=>{
 const bad=(patch,code)=>assert.throws(()=>seguroMutual121Line(seguro(patch)),{code},JSON.stringify(patch));
 bad({c606Cents:'10000000'},'SEGURO_121_CENTS');bad({c606Cents:'-1'},'SEGURO_121_CENTS');bad({c606Cents:12},'SEGURO_121_CENTS');bad({c607Cents:undefined},'SEGURO_121_CENTS');
 bad({cuil:'2011111111'},'SEGURO_121_DIGITS');bad({cuil:null},'SEGURO_121_DIGITS');bad({policyCode:'1039'},'SEGURO_121_DIGITS');
 bad({name:'X'.repeat(41)},'SEGURO_121_NAME_LONG');bad({name:'   '},'SEGURO_121_NAME');bad({name:'KOŁO, DEMO'},'SEGURO_121_CHARACTER');
 bad({date:'20260231'},'SEGURO_121_DATE');bad({date:null},'SEGURO_121_DATE');bad({birthDate:''},'SEGURO_121_DATE');bad({entryDate:'2005-03-01'},'SEGURO_121_DATE');
 bad({documentTypeCode:'7'},'SEGURO_121_DOCUMENT_TYPE');bad({sede:'NN'},'SEGURO_121_CONSTANT');bad({pie:'000'},'SEGURO_121_CONSTANT');bad({extra:1},'SEGURO_121_FIELD_UNKNOWN');
 assert.throws(()=>renderSeguroMutual121([]),{code:'SEGURO_121_ROWS'});
 assert.throws(()=>renderSeguroMutual121([seguro(),seguro()]),{code:'SEGURO_121_DUPLICATE'});
 assert.throws(()=>renderSeguroMutual121([seguro(),seguro({cuil:'27222222224',date:'20260830'})]),{code:'SEGURO_121_MIXED'});
 assert.throws(()=>parseSeguroMutual121(latin('corto\r\n')),{code:'SEGURO_121_WIDTH'});
 assert.throws(()=>parseSeguroMutual121(renderSeguroMutual121([seguro()]).bytes.slice(0,121)),{code:'SEGURO_121_FINAL_CRLF'});
});

test('legajo e importe 18: ceros a la izquierda, punto decimal, CRLF y ASCII; ida y vuelta idéntica',()=>{
 assert.equal(legajoImporte18Line({legajo:'9001',cents:'1500075'}),'00009001'+'0015000.75');
 assert.equal(legajoImporte18Line({legajo:'7',cents:'5'}),'000000070000000.05');
 const rows=[{legajo:'88',cents:'999999999'},{legajo:'9001',cents:'1500075'},{legajo:'12345678',cents:'0'}],file=renderLegajoImporte18(rows);
 assert.deepEqual([...file.lines],['000000889999999.99','000090010015000.75','123456780000000.00']);
 assert.equal(file.bytes.length,3*20);assert.ok(file.bytes.every(b=>b<128));assert.equal(file.total,'1001500074');
 const read=parseLegajoImporte18(file.bytes);assert.deepEqual(read.rows,rows);assert.equal(read.finalLineEnding,true);
 assert.ok(same(renderLegajoImporte18(read.rows).bytes,file.bytes));
 const sample=latin('000000150000099.90\r\n000010010002500.75\r\n');assert.ok(same(renderLegajoImporte18(parseLegajoImporte18(sample).rows).bytes,sample));
 assert.throws(()=>legajoImporte18Line({legajo:'123456789',cents:'1'}),{code:'LEGAJO_18_LEGAJO'});
 assert.throws(()=>legajoImporte18Line({legajo:'1',cents:'1000000000'}),{code:'LEGAJO_18_AMOUNT'});assert.throws(()=>legajoImporte18Line({legajo:'1',cents:'-5'}),{code:'LEGAJO_18_AMOUNT'});assert.throws(()=>legajoImporte18Line({legajo:'1',cents:1}),{code:'LEGAJO_18_AMOUNT'});
 assert.throws(()=>renderLegajoImporte18([{legajo:'1',cents:'1'},{legajo:'01',cents:'2'}]),{code:'SIMPLE_FILE_DUPLICATE'});assert.throws(()=>renderLegajoImporte18([]),{code:'SIMPLE_FILE_ROWS'});
 assert.throws(()=>parseLegajoImporte18Line('000000150000099,90'),{code:'LEGAJO_18_FORMAT'});assert.throws(()=>parseLegajoImporte18(latin('0000001500099.90\r\n')),{code:'LEGAJO_18_FORMAT'});
 assert.equal(legajoImporte18FileName('97','2026-08'),'97082026.TXT');assert.equal(legajoImporte18FileName('195','2026-12'),'195122026.TXT');
});

test('mayor dedicación y full time 13: DNI de 8 y porcentaje con dos decimales implícitos; ida y vuelta idéntica',()=>{
 assert.equal(dedication13Line({dni:'20111222',hundredths:'2500'}),'2011122202500');assert.equal(dedication13Line({dni:'5111224',hundredths:'10000'}),'0511122410000');
 const rows=[{dni:'20111222',hundredths:'2500'},{dni:'5111224',hundredths:'10000'},{dni:'20111225',hundredths:'1250'}],file=renderDedication13(rows);
 assert.equal(file.bytes.length,3*15);assert.ok(file.bytes.every(b=>b<128));
 const read=parseDedication13(file.bytes);assert.deepEqual(read.rows,rows);assert.ok(same(renderDedication13(read.rows).bytes,file.bytes));
 // Una muestra sin CRLF en el último renglón se lee igual y avisa, para poder reescribirla idéntica.
 const open=latin('2011122202500\r\n2011122510000'),loose=parseDedication13(open);
 assert.equal(loose.finalLineEnding,false);assert.ok(same(fixedWidthBytes(loose.rows.map(r=>dedication13Line(r)),13,{finalLineEnding:false}),open));
 // El archivo de 14 posiciones (un cero de más) NO entra en el diseño de 13: se rechaza, no se interpreta.
 assert.throws(()=>parseDedication13(latin('20111222100000\r\n')),{code:'DEDICATION_13_FORMAT'});
 assert.throws(()=>dedication13Line({dni:'201112223',hundredths:'1'}),{code:'DEDICATION_13_DNI'});assert.throws(()=>dedication13Line({dni:'0',hundredths:'1'}),{code:'DEDICATION_13_DNI'});
 assert.throws(()=>dedication13Line({dni:'20111222',hundredths:'100000'}),{code:'DEDICATION_13_PERCENT'});
 assert.throws(()=>renderDedication13([rows[0],rows[0]]),{code:'SIMPLE_FILE_DUPLICATE'});
 assert.equal(dedication13FileName('44','2026-08'),'MAYORES44082026.TXT');assert.equal(dedication13FileName('95','2026-08'),'FULL95082026.TXT');assert.throws(()=>dedication13FileName('97','2026-08'),{code:'SIMPLE_FILE_CONCEPT'});
});

test('OSEP 206: un archivo con forma de muestra (con y sin registro final de tabuladores) se lee y se reescribe idéntico',()=>{
 const row=(legajo,name,extra={})=>({period:'202608',documentTypeCode:'3',dni:String(20111000+legajo),legajo:String(legajo),fullName:name,employerContributionCents:'3000000',subjectSalaryCents:'51763336',netPayCents:'49010163',quotaCents:'2500000',
  voluntaryPureCents:'0',voluntaryStudentCents:'0',catastrophicCents:'1000',catastrophicIndirectCents:'0',catastrophicVoluntaryCents:'0',catastrophicStudentCents:'0',currentAccountCents:'0',bankrupt:false,disabilityDirectCents:'725',...extra});
 const rows=[row(7,'ÑANDÚ, INÉS',{bankrupt:true}),row(1001,'MUÑOZ, DEMO ÁNGEL',{voluntaryPureCents:'15050',currentAccountCents:'101'})];
 for(const profileId of [undefined,PAYROLL_OSEP_206_TERMINAL_PROFILE]){
  const original=renderPayrollOsep206(rows,profileId?{profileId}:{}).bytes,read=parsePayrollOsep206(original);
  assert.equal(original.length,2*208+(profileId?25:0));
  assert.ok(same(renderPayrollOsep206(read.rows.map(r=>({...r})),{profileId:read.profileId}).bytes,original));
 }
});

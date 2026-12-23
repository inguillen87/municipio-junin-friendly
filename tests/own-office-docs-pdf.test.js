// PDF, ZIP y Excel de los documentos del expediente, con datos inventados (tests/fixtures/own-office-docs-synthetic.js).
import test from 'node:test';import assert from 'node:assert/strict';
import {ownOfficeSource,ownOfficePlanilla,ownOfficeInforme,ownOfficeSummary,ownOfficeConceptListing} from '../assets/own-office-docs-model.js';
import {ownOfficePlanillaPages,ownOfficeInformePages,ownOfficeSummaryPages,ownOfficeListingPages,ownOfficePlanillaPdf,ownOfficeInformePdf,ownOfficeSummaryPdf,ownOfficeListingPdf,ownOfficePresentation,ownOfficePeriodText} from '../assets/own-office-docs-pdf.js';
import {ownOfficePlanillaFiles,ownOfficeInformeFiles,ownOfficeZip,ownOfficeSummaryXlsx,ownOfficeListingXlsx,ownOfficeFileName} from '../assets/own-office-docs-export.js';
import {ownReceiptTextWidth} from '../assets/own-payroll-receipt-pdf.js';
import {officeSource,officeRecords,OFFICE_NAMES,OFFICE_ISSUER} from './fixtures/own-office-docs-synthetic.js';
import {unzipStored} from './fixtures/own-manual-unzip.js';

const texts=page=>page.flatMap(op=>{const m=/^BT \/(F[12]) ([\d.]+) Tf [\d. ]+ rg 1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm <([a-f0-9]*)> Tj ET$/.exec(op);return m?[{bold:m[1]==='F2',size:+m[2],x:+m[3],y:+m[4],text:Buffer.from(m[5],'hex').toString('latin1')}]:[];});
const words=pages=>pages.map(page=>texts(page).map(t=>t.text));
const edge=t=>t.x+ownReceiptTextWidth(t.text,t.size,t.bold);
const NAMES={departmentNames:OFFICE_NAMES.departments};
const SIGN={expediente:'EX-0001',folio:'7',character:'9 DE PRUEBA',issueDate:'2026-09-01',signers:[{name:'Persona Firmante Inventada',lines:['Cargo de prueba','Municipio de ensayo']}]};
// Muchas personas inventadas en una repartición, para probar los saltos de página.
const crowd=n=>ownOfficeSource({issuer:OFFICE_ISSUER,records:Array.from({length:n},(_,i)=>({...officeRecords()[0],employeeNumber:String(500+i),dni:String(91000000+i),name:'INVENTADA NUMERO '+i}))});

test('planilla: encabezado, datos de cada persona, «sin dato» donde falta, totales y firma',()=>{
 const model=ownOfficePlanilla(officeSource(),{types:['monthly'],jurisdiction:'42'},NAMES),pages=ownOfficePlanillaPages(model,SIGN),first=texts(pages[0]),all=first.map(t=>t.text);
 assert.equal(pages.length,2,'una repartición por página nueva');
 for(const expected of ['PLANILLA DE LIQUIDACION DE SUELDOS','AGOSTO - 2026','LIQUIDACION MENSUAL','MUNICIPIO DE ENSAYO SINTETICO','NRO. EXPTE','EX-0001','FOLIO','7','03   TALLER DE PRUEBA','JURISDICCION 42','HABERES','DESCUENTOS','NETO A','COBRAR',
  'Legajo 102 · Convenio 1','Días trabajados: 30','Clase: sin dato','Est. presup. cargo: sin dato','Cuenta: sin dato','BASICO DE PRUEBA','1.000,00','132,06','1.300,50','204,09','1.096,41',
  'Total Haberes:','2.100,50','Total Descuentos:','340,09','Total Neto A Pagar','1.760,41','Cantidad de liquidaciones: 2','Persona Firmante Inventada','Cargo de prueba','Página 1 de 2'])assert.ok(all.includes(expected),expected);
 assert.ok(all.some(t=>t.startsWith('DNI 90000001')));assert.ok(all.join(' ').includes('Clase: 9-Z · CLASE DE'));assert.ok(all.join(' ').includes('***4321'));
 // Orden por documento y columnas: haberes a la izquierda de descuentos, importes contra su borde.
 const y=text=>first.find(t=>t.text.startsWith(text)).y;assert.ok(y('DNI 90000001')>y('DNI 90000003'));
 const find=text=>first.find(t=>t.text===text);assert.ok(find('1.000,00').x<find('132,06').x);assert.ok(Math.abs(edge(find('1.096,41'))-565)<0.02);assert.ok(Math.abs(edge(find('1.760,41'))-565)<0.02);
 for(const page of pages)for(const t of texts(page))assert.ok(t.x>=29.9&&edge(t)<=565.1,'dentro de los márgenes: '+t.text);
 assert.ok(words(pages)[1].includes('12   ESCUELA INVENTADA'));
});
test('planilla: sin firmantes no hay bloque de firma y los casilleros quedan en blanco',()=>{
 const pages=ownOfficePlanillaPages(ownOfficePlanilla(officeSource(),{jurisdiction:'55'})),all=words(pages)[0];
 assert.ok(all.includes('NRO. EXPTE'));assert.ok(!all.includes('EX-0001'));assert.ok(!all.some(t=>/Firmante/.test(t)));assert.ok(all.includes('17   (sin dato de nombre en el catálogo)'));
});
test('planilla: muchas personas ocupan varias páginas, ninguna se parte ni se pierde',()=>{
 const model=ownOfficePlanilla(crowd(60)),pages=ownOfficePlanillaPages(model,SIGN),where=new Map();
 assert.ok(pages.length>=5);
 pages.forEach((page,index)=>{const list=texts(page);for(const t of list){const m=/^DNI (\d+)/.exec(t.text);if(m){assert.ok(!where.has(m[1]),'una sola vez: '+m[1]);where.set(m[1],index);
   const cuenta=list.filter(o=>o.text.startsWith('Cuenta:')&&o.y<t.y).sort((a,b)=>b.y-a.y)[0];assert.ok(cuenta,'la persona completa en la misma página');}}
  assert.ok(list.some(t=>t.text==='PLANILLA DE LIQUIDACION DE SUELDOS'),'encabezado en cada página');assert.ok(list.some(t=>t.text==='Persona Firmante Inventada'),'firma en cada página');
  for(const t of list)assert.ok(t.y>=19,'nada debajo del pie');});
 assert.equal(where.size,60);assert.ok(words(pages).at(-1).includes('Cantidad de liquidaciones: 60'));
});
test('planilla: una persona que no entra en una página corta el documento; no se recorta',()=>{
 const many=Array.from({length:120},(_,i)=>({code:String(700+i),label:'CONCEPTO INVENTADO '+i,nature:'deduction',unit:'money',amount:'1.00',quantity:null}));
 const source=ownOfficeSource({issuer:OFFICE_ISSUER,records:[{...officeRecords()[1],concepts:many,totals:{remuneration:'0.00',non_remuneration:'0.00',deduction:'120.00',employer_contribution:'0.00',gross:'0.00',net:'-120.00'}}]});
 assert.throws(()=>ownOfficePlanillaPages(ownOfficePlanilla(source)),/legajo 102.*No se recortó/);
});
test('planilla: la diferencia entre el total del cierre y los renglones se imprime',()=>{
 const source=officeSource(r=>{r[1].totals.gross='800.07';r[1].totals.net='664.07';return r;}),all=words(ownOfficePlanillaPages(ownOfficePlanilla(source,{types:['monthly'],jurisdiction:'42'})))[0];
 assert.ok(all.includes('Dif. cierre - renglones:')||all.includes('Dif. cierre − renglones:')||all.some(t=>t.startsWith('Dif. cierre')));assert.ok(all.includes('hab. 0,07 · dto. 0,00'));
});
test('informe: una hoja por repartición con todo el contenido de la muestra; oficio por omisión, A4 a pedido',()=>{
 const model=ownOfficeInforme(officeSource(),{types:['monthly'],jurisdiction:'42'},NAMES),pages=ownOfficeInformePages(model,SIGN),all=words(pages)[0];
 assert.equal(pages.length,2);
 for(const expected of ['MUNICIPIO DE ENSAYO SINTETICO','INFORME DE LIQUIDACION DEL MES','AGOSTO - 2026','TIPO DE LIQUIDACION','MENSUAL','CARACTER','9 DE PRUEBA','JURISDICCION','42','REPARTICION','3','TALLER DE PRUEBA','CONVENIO','TODOS','NRO. EXPTE','EX-0001','FOLIO','01/09/2026',
  'CANTIDAD DE LIQUIDACIONES','2','CANTIDAD DE LIQUIDACIONES QUE PERCIBEN SALARIO FAMILIAR','1','HABERES','REMUNERATIVOS','2.000,50','NO REMUNERATIVOS','30,00','SALARIO FAMILIAR','70,00','TOTAL DE HABERES LIQUIDADOS','2.100,50',
  'RETENCIONES','JUBILACION DE PRUEBA','220,06','OBRA SOCIAL DE PRUEBA','120,03','TOTAL RETENCIONES','$  340,09','CONTRIBUCIONES','PATRONAL OBRA SOCIAL','140,04','PATRONAL JUBILACION','215,11','TOTAL CONTRIBUCIONES','$  355,15','NETO A PAGAR','1.760,41','COSTO SALARIAL','2.455,65'])assert.ok(all.includes(expected),expected);
 assert.match(Buffer.from(ownOfficeInformePdf(model,SIGN)).toString('latin1'),/\/MediaBox \[0 0 612 1008\]/);
 assert.match(Buffer.from(ownOfficeInformePdf(model,{...SIGN,pageSize:'a4'})).toString('latin1'),/\/MediaBox \[0 0 595 842\]/);
 assert.ok(words(ownOfficeInformePages(model))[0].includes('sin dato'),'carácter sin dato cuando no se escribe');
});
test('informe: muchas retenciones siguen en otra página sin perder ninguna, y la diferencia con el cierre se explica',()=>{
 const source=officeSource(r=>{r[3].concepts.push(...Array.from({length:70},(_,i)=>({code:String(620+i),label:'RETENCION INVENTADA '+i,nature:'deduction',unit:'money',amount:'1.00',quantity:null})));return r;});
 const pages=ownOfficeInformePages(ownOfficeInforme(source,{jurisdiction:'55'}),{pageSize:'a4'}),all=words(pages).flat();
 assert.ok(pages.length>=2);for(let i=0;i<70;i++)assert.ok(all.includes('RETENCION INVENTADA '+i));assert.ok(all.includes('REP.17 · continuación'));
 assert.ok(all.some(t=>t.includes('Los totales guardados en el cierre difieren en: retenciones -70,00')));
});
test('resumen: apaisado, columnas, totales y los dos pies',()=>{
 const model=ownOfficeSummary(officeSource()),pages=ownOfficeSummaryPages(model,SIGN),list=texts(pages[0]),all=list.map(t=>t.text);
 for(const expected of ['RESUMEN DE CONCEPTOS LIQUIDADOS','AGOSTO - 2026','TODAS','CONCEPTO','Repartición','Concepto','Descripción','Ocurrencia','Cantidad','Haberes','c/ret.','s/ret.','Asignaciones','familiares','Retenciones','Contribuciones',
  'TODOS','BASICO DE PRUEBA','60 (2 de 4)','3.200,25','430,00','70,00','374,09','266,06','TOTALES:','26','3.400,75','105,00','618,12','631,74','Haberes - Retenciones:','3.317,63','Haberes + Contribuciones:','4.567,49'])assert.ok(all.includes(expected),expected);
 assert.match(Buffer.from(ownOfficeSummaryPdf(model)).toString('latin1'),/\/MediaBox \[0 0 842 595\]/);
 const by=words(ownOfficeSummaryPages(ownOfficeSummary(officeSource(),{types:['monthly']},{groupBy:'department',...NAMES})))[0];assert.ok(by.includes('REPARTICION'));assert.ok(by.some(t=>t.startsWith('03 TALLER')));
 for(const t of list)assert.ok(t.x>=29.9&&edge(t)<=812.1,t.text);
});
test('listado por concepto: filas, subtotales por concepto y total; vacío no se genera',()=>{
 const model=ownOfficeConceptListing(officeSource(),{},['601','600'],{agreementNames:OFFICE_NAMES.agreements}),all=words(ownOfficeListingPages(model,SIGN))[0];
 for(const expected of ['LIQUIDACIONES POR CONCEPTO','Concepto: 600 JUBILACION DE PRUEBA · 601 OBRA SOCIAL DE PRUEBA','Convenio','Legajo','Apellido y nombre','Documento','Liquidación','Detalle','Importe','PRUEBA, ANA INVENTADA','90000003','Vacaciones','24,00','Subtotal concepto 600 (4)','374,09','Subtotal concepto 601 (3)','144,03','TOTAL (7 filas)','518,12'])assert.ok(all.includes(expected),expected);
 assert.throws(()=>ownOfficeListingPages(ownOfficeConceptListing(officeSource(),{},['999'])),/Nadie tiene el concepto 999/);
 const big=ownOfficeConceptListing(crowd(130),{},['600']),pages=ownOfficeListingPages(big);assert.ok(pages.length>=3);assert.equal(words(pages).flat().filter(t=>/^INVENTADA NUMERO \d+$/.test(t)).length,130);
 assert.ok(words(pages).at(-1).includes('TOTAL (130 filas)'));
});
test('los PDF son deterministas y rechazan un carácter que no pueden dibujar',()=>{
 const model=()=>ownOfficePlanilla(officeSource(),{},NAMES);
 assert.deepEqual(ownOfficePlanillaPdf(model(),SIGN),ownOfficePlanillaPdf(model(),SIGN));
 assert.ok(Buffer.from(ownOfficePlanillaPdf(model(),SIGN)).toString('latin1').startsWith('%PDF-1.4'));
 const odd=officeSource(r=>{r[0].name='PRUEBA 漢';return r;});
 assert.throws(()=>ownOfficePlanillaPdf(ownOfficePlanilla(odd)),/Excel; no se reemplazó/);
 assert.throws(()=>ownOfficePlanillaPages(ownOfficePlanilla(officeSource(),{jurisdiction:'55',types:['vacation']})),/planilla vacía/);
});
test('opciones de presentación: se validan y no traen nada por omisión',()=>{
 assert.deepEqual(ownOfficePresentation(),{expediente:'',folio:'',character:'',issueDate:'',pageSize:'oficio',signers:[]});
 assert.throws(()=>ownOfficePresentation({signers:[{name:''}]}),/aclaración/);assert.throws(()=>ownOfficePresentation({signers:Array(4).fill({name:'A'})}),/tres firmantes/);
 assert.throws(()=>ownOfficePresentation({issueDate:'ayer'}),/fecha de emisión/);assert.throws(()=>ownOfficePresentation({pageSize:'carta'}),/oficio o A4/);assert.throws(()=>ownOfficePresentation({expediente:'x'.repeat(41)}),/expediente/);
 assert.equal(ownOfficePeriodText('2026-08'),'AGOSTO - 2026');
});
test('ZIP de planillas: un PDF por repartición con el nombre de la oficina, más el completo de cada jurisdicción',async()=>{
 const model=ownOfficePlanilla(officeSource(),{},NAMES),steps=[],files=await ownOfficePlanillaFiles(model,SIGN,{progress:(done,total)=>steps.push(done+'/'+total)});
 assert.deepEqual(files.map(f=>f[0]),['MENSUAL/PLANILLAS LIQUIDACION/JURISDICCION 42/REP.03 TALLER DE PRUEBA.pdf','MENSUAL/PLANILLAS LIQUIDACION/JURISDICCION 42/REP.12 ESCUELA INVENTADA.pdf','MENSUAL/PLANILLAS LIQUIDACION/JURISDICCION 42/PLANILLA COMPLETA JUR.42.pdf',
  'MENSUAL/PLANILLAS LIQUIDACION/JURISDICCION 55/REP.17 JARDIN DE ENSAYO.pdf','MENSUAL/PLANILLAS LIQUIDACION/JURISDICCION 55/PLANILLA COMPLETA JUR.55.pdf','VACACIONES/PLANILLAS LIQUIDACION/JURISDICCION 42/REP.03 TALLER DE PRUEBA.pdf','VACACIONES/PLANILLAS LIQUIDACION/JURISDICCION 42/PLANILLA COMPLETA JUR.42.pdf']);
 assert.deepEqual(steps,['1/7','2/7','3/7','4/7','5/7','6/7','7/7']);
 const only=await ownOfficePlanillaFiles(ownOfficePlanilla(officeSource(),{types:['monthly'],jurisdiction:'55'},NAMES));assert.deepEqual(only.map(f=>f[0]),['PLANILLAS LIQUIDACION/JURISDICCION 55/REP.17 JARDIN DE ENSAYO.pdf','PLANILLAS LIQUIDACION/JURISDICCION 55/PLANILLA COMPLETA JUR.55.pdf']);
 const zip=ownOfficeZip(files),names=Object.keys(unzipStored(zip));assert.equal(names.length,7);assert.ok(unzipStored(zip)[names[0]].startsWith('%PDF-1.4'));
 assert.deepEqual(ownOfficeZip(files),ownOfficeZip(await ownOfficePlanillaFiles(model,SIGN)),'mismo contenido, mismos bytes');
 const controller=new AbortController();controller.abort();await assert.rejects(ownOfficePlanillaFiles(model,SIGN,{signal:controller.signal}),{name:'AbortError'});
});
test('ZIP de informes: un PDF por jurisdicción, nombrado de la primera a la última repartición',async()=>{
 const files=await ownOfficeInformeFiles(ownOfficeInforme(officeSource(),{types:['monthly']},NAMES),SIGN);
 assert.deepEqual(files.map(f=>f[0]),['INFORMES LIQUIDACION/JURISDICCION 42/REP.03 A REP.12.pdf','INFORMES LIQUIDACION/JURISDICCION 55/REP.17 JARDIN DE ENSAYO.pdf']);
});
test('Excel del resumen y del listado: importes como números exactos, sin fórmulas, con totales',()=>{
 const sheet=bytes=>unzipStored(bytes)['xl/worksheets/sheet1.xml'];
 const summary=sheet(ownOfficeSummaryXlsx(ownOfficeSummary(officeSource())));
 for(const expected of ['Resumen de conceptos liquidados','BASICO DE PRUEBA','<v>3200.25</v>','<v>3400.75</v>','<v>618.12</v>','<v>631.74</v>','<v>3317.63</v>','<v>4567.49</v>','60 (2 de 4)','Fuente: las 5 liquidaciones'])assert.ok(summary.includes(expected),expected);
 assert.ok(!summary.includes('<f>'));
 const listing=sheet(ownOfficeListingXlsx(ownOfficeConceptListing(officeSource(),{},['601'],{agreementNames:OFFICE_NAMES.agreements})));
 for(const expected of ['Liquidaciones por Concepto','Detalle convenio','PLANTA DE PRUEBA','PRUEBA, ANA INVENTADA','<v>90000003</v>','<v>72.03</v>','<v>144.03</v>','3 filas','Vacaciones'])assert.ok(listing.includes(expected),expected);
 assert.throws(()=>ownOfficeListingXlsx(ownOfficeConceptListing(officeSource(),{},['999'])),/listado vacío/);
 // Un nombre que empieza con «=» queda como texto: no es una fórmula.
 const risky=sheet(ownOfficeListingXlsx(ownOfficeConceptListing(officeSource(r=>{r[1].name='=CMD()';return r;}),{},['601'])));assert.ok(risky.includes('t="inlineStr"><is><t xml:space="preserve">=CMD()'));
});
test('nombres de descarga como los de la carpeta de la oficina',()=>{
 const source=officeSource();
 assert.equal(ownOfficeFileName('resumen',ownOfficeSummary(source,{types:['monthly']}),'pdf'),'RESUMEN GRAL 08.2026- MES.pdf');
 assert.equal(ownOfficeFileName('resumen',ownOfficeSummary(source,{jurisdiction:'42'}),'xlsx'),'RESUMEN JUR.42 08.2026- TODAS LIQUIDACIONES.xlsx');
 assert.equal(ownOfficeFileName('resumen',ownOfficeSummary(source,{jurisdiction:'42',types:['vacation']},{groupBy:'department'}),'pdf'),'RESUMEN JUR.42 08.2026- VACACIONES POR REPARTICION.pdf');
 assert.equal(ownOfficeFileName('listado',ownOfficeConceptListing(source,{types:['monthly']},['601']),'xlsx'),'LISTADO 601 GRAL 08.2026- MES.xlsx');
 assert.equal(ownOfficeFileName('planilla',ownOfficePlanilla(source,{types:['monthly'],jurisdiction:'55'}),'zip'),'PLANILLAS LIQUIDACION JUR.55 08.2026- MES.zip');
 assert.throws(()=>ownOfficeFileName('otro',ownOfficeSummary(source),'pdf'),/inválido/);
});

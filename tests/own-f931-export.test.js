// Datos exclusivamente inventados: CUIL generados con dígito verificador a partir de DNI ficticios 99.xxx.xxx.
import test from 'node:test';
import assert from 'node:assert/strict';
import {F931_FIELDS} from '../assets/own-f931-contract.js';
import {F931_EXPORT_LAYOUTS,F931_GRH_LAYOUT_ID,F931_GRH_FIELDS,F931_GRH_ACTIVITY_PROFILES,F931_GRH_ACTIVITY_BY_AGREEMENT,F931_GRH_ZONE_TEXT,f931ExportLayout,f931DefaultLayoutId,f931LayoutDiff,F931_PRESENTED_LAYOUT_ID,F931_ZERO_RULE,f931MoneyText,encodeCp1252,decodeCp1252,parseF931Record,formatF931Record,parseF931File,formatF931File} from '../assets/own-f931-export-layout.js';
import {buildOwnF931Export,ownF931ExportControlCsv,ownF931ExportInput,ownF931FiscalValue,ownF931Name,trustedOwnF931Export,ownF931SacConcepts,OWN_F931_EXPORT_LABEL,OWN_F931_SAC_RULE,OWN_F931_SAC_CONCEPTS,OWN_F931_RECIPIENT} from '../assets/own-f931-export-model.js';
import {sipressDetermination,sipressComparison,sipressFormulaLines,SIPRESS_RATES,SIPRESS_ROWS} from '../assets/own-f931-sipress.js';
import {parseContratosSheet,buildContratosExpo,contratosAmount,F931_CONTRATOS_FIXED} from '../assets/own-f931-contratos.js';
import {menuShortcuts} from '../assets/work-area-model.js';
import {loadOwnF931Export} from '../assets/own-f931-preparation-client.js';
import {prepareOwnF931} from '../assets/own-f931-preparation-model.js';
import {fiscalFactsHash} from '../assets/own-fiscal-facts-model.js';
import {prevalidatePayrollF931Artifact} from '../assets/payroll-f931-prevalidator.js';
import {ownArtFixture} from './fixtures/own-art-report-synthetic.js';
import {ownF931ExportSources as sources} from './fixtures/own-f931-export-synthetic.js';
import {decimal,exactEvidence} from '../assets/own-payroll-exact.js';

const OFFICIAL='sicoss-499.v47-5';
const cuil=dni=>{const b='27'+dni,r=11-[5,4,3,2,7,6,5,4,3,2].reduce((n,w,i)=>n+w*Number(b[i]),0)%11;return r===10?cuil(String(Number(dni)+1)):b+(r===11?'0':String(r));};
let serial=0;
const person=(name,rows,{spouse='1',children='0',current=true}={})=>{const dni=String(99100000+(++serial)*7),id=cuil(dni);return rows.map((r,i)=>({part:{contractId:'c'+serial+'-'+i,personId:'p'+serial,employeeNumber:String(5000+serial*10+i),agreementCode:r.agreement??'1',name,cuil:id,type:r.type??'monthly',jurisdiction:r.jurisdiction,remuneration:r.remuneration,sac:r.sac??'0.00'},facts:r.facts===null?null:{current,fields:{3:spouse,4:r.children??children,...(r.fields??{})}}}));};
const EXPO='aplicativo-463.2026-08',EXPO_OFFICIAL='aplicativo-499.v47-5';
const build=(people,extra={})=>{const flat=people.flat(),fiscal=new Map(flat.filter(x=>x.facts).map(x=>[x.part.contractId,x.facts]));return buildOwnF931Export({layoutId:F931_GRH_LAYOUT_ID,period:'2026-11',types:['monthly'],participations:flat.map(x=>x.part),fiscal,...extra});};
const text=bytes=>decodeCp1252(bytes);
const field=(line,n)=>line.slice(F931_FIELDS[n-1].from-1,F931_FIELDS[n-1].to);
const lines=bytes=>text(bytes).split('\r\n').slice(0,-1);

test('el diseño de 463 posiciones son los primeros 57 campos del manual V47.5 y el de 499 agrega sólo los campos 58 a 60',()=>{
 const grh=f931ExportLayout(F931_GRH_LAYOUT_ID),official=f931ExportLayout(OFFICIAL);
 assert.equal(grh.recordWidth,463);assert.equal(grh.fields.length,57);assert.equal(official.recordWidth,499);assert.equal(official.fields.length,60);
 for(const layout of Object.values(F931_EXPORT_LAYOUTS)){
  assert.ok(Object.isFrozen(layout));let position=1;
  for(const [i,f] of layout.fields.entries()){const ref=F931_FIELDS[i];assert.deepEqual([f.number,f.from,f.to,f.width,f.label],[ref.number,ref.from,ref.to,ref.width,ref.label]);assert.equal(f.from,position);position+=f.width;assert.ok(['digits','text','code','blank','money','flag'].includes(f.kind));assert.ok(['identity','fiscal','agreement','constant','close','profile','decision'].includes(f.source));assert.ok(f.note.length>10);}
  assert.equal(position-1,layout.recordWidth);
  // Cada campo «profile» tiene regla en todos los perfiles, y cada actividad por convenio tiene perfil.
  for(const profile of Object.values(layout.profiles))assert.deepEqual(Object.keys(profile.fields).map(Number),layout.fields.filter(f=>f.source==='profile').map(f=>f.number));
  for(const activity of Object.values(layout.activityByAgreement))assert.ok(Object.hasOwn(layout.profiles,activity));
 }
 const diff=f931LayoutDiff(F931_GRH_LAYOUT_ID,OFFICIAL);
 assert.deepEqual([diff.widthFrom,diff.widthTo],[463,499]);assert.deepEqual(diff.added.map(f=>[f.number,f.from,f.to,f.source]),[[58,464,475,'decision'],[59,476,487,'decision'],[60,488,499,'decision']]);assert.deepEqual(diff.removed,[]);assert.deepEqual(diff.changed,[]);
 assert.deepEqual(official.decisions,[58,59,60]);assert.deepEqual(grh.decisions,[]);
 assert.throws(()=>f931ExportLayout('inventado'),/diseño de archivo disponible/);assert.throws(()=>f931ExportLayout('constructor'));
});
test('el diseño que se presenta es el «Expo» de 463 con coma para cualquier período; el de 499 queda como opción explícita y sin respaldo',()=>{
 // Hallazgo F3: nada en la evidencia indica que SIPRESS haya dejado de aceptar 463; la regla «499 desde 2026-12» se quitó.
 for(const params of [{period:'2026-08',presentationDate:'2026-09-10'},{period:'2026-11',presentationDate:'2026-12-01'},{period:'2026-12',presentationDate:'2026-12-30'},{period:'2027-03',presentationDate:'2027-04-05'}])assert.equal(f931DefaultLayoutId(params),'aplicativo-463.2026-08');
 assert.equal(F931_PRESENTED_LAYOUT_ID,'aplicativo-463.2026-08');assert.equal(f931ExportLayout(F931_PRESENTED_LAYOUT_ID).recordWidth,463);
 assert.deepEqual(Object.keys(F931_EXPORT_LAYOUTS),['grh-463.2026-08','aplicativo-463.2026-08','sicoss-499.v47-5','aplicativo-499.v47-5']);
 assert.deepEqual(Object.values(F931_EXPORT_LAYOUTS).map(l=>[l.recordWidth,l.amountForm,l.status,l.capsImponible1,l.zeroRule,l.presented]),[[463,'point','observed',false,false,false],[463,'comma','observed',true,true,true],[499,'point','manual_only',false,false,false],[499,'comma','manual_only',true,true,false]]);
 for(const layout of Object.values(F931_EXPORT_LAYOUTS)){assert.ok(!Object.hasOwn(layout,'defaultFrom'));assert.doesNotMatch(layout.label+layout.exportLabel+layout.basis,/aplicativo de ARCA|Tribunal de Cuentas|Casa de Gobierno/);assert.match(layout.exportLabel,/No es una presentación ante ARCA/);
  if(layout.recordWidth===499){assert.match(layout.label,/ningún archivo así fue aceptado: sólo si la Contaduría General lo pide/);assert.match(layout.basis,/No hay evidencia de que SIPRESS lo pida/);}}
 assert.match(f931ExportLayout('aplicativo-463.2026-08').label,/el que exporta el aplicativo SICOSS y se sube a SIPRESS/);assert.match(f931ExportLayout(F931_GRH_LAYOUT_ID).label,/no es el que se sube a SIPRESS/);
 assert.deepEqual(OWN_F931_RECIPIENT.payrolls,['Agentes Municipales (Jurisdicción 42)','Jardines Maternales (Jurisdicción 55)','Contratos de Locación']);assert.equal(OWN_F931_RECIPIENT.channel,'SIPRESS');assert.match(OWN_F931_RECIPIENT.name,/^Contaduría General de la Provincia/);
});
test('constantes de GRH: actividad por convenio, perfiles 019 y 076 y texto de zona',()=>{
 assert.deepEqual(Object.entries(F931_GRH_ACTIVITY_BY_AGREEMENT).filter(([,a])=>a==='076').map(([k])=>k),['5','12','13','14']);
 assert.equal(Object.keys(F931_GRH_ACTIVITY_BY_AGREEMENT).length,14);
 assert.deepEqual(F931_GRH_ACTIVITY_PROFILES['019'].fields,{14:'total',21:'total',22:'total',23:'total',42:'total',44:'zeros',48:'total',49:'zeros',54:'total'});
 assert.deepEqual(F931_GRH_ACTIVITY_PROFILES['076'].fields,{14:'zeros',21:'total',22:'total',23:'zeros',42:'centavo',44:'total',48:'zeros',49:'total',54:'centavo'});
 assert.equal(F931_GRH_FIELDS[19].constant,F931_GRH_ZONE_TEXT);assert.equal(F931_GRH_FIELDS.filter(f=>f.source==='constant').length,40);
 assert.deepEqual(F931_GRH_FIELDS.filter(f=>f.source==='fiscal').map(f=>f.number),[3,4]);
});
test('importes: ancho exacto, ceros a la izquierda, punto decimal, sin redondeo ni signos',()=>{
 assert.equal(f931MoneyText(0n,12,'point'),'000000000.00');assert.equal(f931MoneyText(1n,12,'point'),'000000000.01');assert.equal(f931MoneyText(123456n,12,'point'),'000001234.56');assert.equal(f931MoneyText(99999999999n,12,'point'),'999999999.99');
 assert.equal(f931MoneyText(0n,12,'zeros'),'000000000000');assert.equal(f931MoneyText(0n,9,'zeros'),'000000000');assert.equal(f931MoneyText(0n,12,'blank'),' '.repeat(12));assert.equal(f931MoneyText(5n,9,'point'),'000000.05');
 assert.throws(()=>f931MoneyText(100000000000n,12,'point'),/no entra/);assert.throws(()=>f931MoneyText(-1n,12,'point'));assert.throws(()=>f931MoneyText(1n,12,'zeros'));assert.throws(()=>f931MoneyText(1n,12,'blank'));assert.throws(()=>f931MoneyText(1,12,'point'));
 // Propiedad: cualquier importe representable mide el ancho, tiene un único punto y vuelve al mismo valor.
 let seed=20261203;const next=()=>(seed=(seed*1103515245+12345)%2147483648);
 for(let i=0;i<500;i++){const cents=BigInt(next())*BigInt(next()%47)%100000000000n,s=f931MoneyText(cents,12,'point');assert.equal(s.length,12);assert.match(s,/^\d{9}\.\d{2}$/);assert.equal(BigInt(s.replace('.','')),cents);}
});
test('Windows-1252: Ñ y acentos ocupan un byte; lo que no existe se rechaza, nunca se reemplaza',()=>{
 assert.deepEqual([...encodeCp1252('ÑÁÉÍÓÚÜñ')],[0xd1,0xc1,0xc9,0xcd,0xd3,0xda,0xdc,0xf1]);assert.deepEqual([...encodeCp1252('€')],[0x80]);
 assert.equal(decodeCp1252(encodeCp1252('MUÑOZ, JOSÉ MARÍA')),'MUÑOZ, JOSÉ MARÍA');
 assert.throws(()=>encodeCp1252('WOŁOSZYN'),/no existe en Windows-1252/);assert.throws(()=>encodeCp1252('😀'));assert.throws(()=>decodeCp1252(Uint8Array.of(0x81)),/no está definido/);
 for(let b=0x20;b<=0xff;b++){if([0x7f,0x81,0x8d,0x8f,0x90,0x9d].includes(b))continue;assert.deepEqual([...encodeCp1252(decodeCp1252(Uint8Array.of(b)))],[b]);}
});
test('nombre: mayúsculas rioplatenses, corte a 30 posiciones y sin caracteres fuera de Windows-1252',()=>{
 assert.equal(ownF931Name('  Muñoz, José María  '),'MUÑOZ, JOSÉ MARÍA');assert.equal(ownF931Name('Güemes  de la Peña Ángel Raúl Sebastián'),'GÜEMES  DE LA PEÑA ÁNGEL RAÚL');
 assert.equal([...ownF931Name('Agüero Ñandú '.repeat(5))].length,30);assert.equal(ownF931Name('Wołoszyn Ana'),null);assert.equal(ownF931Name('   '),null);assert.equal(ownF931Name(null),null);
});
test('datos fiscales literales: sólo formas inequívocas; vacío no es cero',()=>{
 assert.equal(ownF931FiscalValue(3,'1'),'1');assert.equal(ownF931FiscalValue(3,'Sí'),'1');assert.equal(ownF931FiscalValue(3,'no'),'0');assert.equal(ownF931FiscalValue(3,'0002'),undefined);assert.equal(ownF931FiscalValue(3,null),null);
 assert.equal(ownF931FiscalValue(4,'2'),'02');assert.equal(ownF931FiscalValue(4,'10'),'10');assert.equal(ownF931FiscalValue(4,'dos'),undefined);assert.equal(ownF931FiscalValue(4,'100'),undefined);
 assert.equal(ownF931FiscalValue(7,'19'),'019');assert.equal(ownF931FiscalValue(7,'docente'),undefined);
});

const sample=()=>[
 person('Zárate, Ñusta',[{jurisdiction:'42',remuneration:'1234567.89'}],{spouse:'0'}),
 person('Álvarez Lucía',[{jurisdiction:'42',remuneration:'850000.00',sac:'50000.00'}],{children:'2'}),
 person('Nuñez Ana',[{jurisdiction:'42',remuneration:'10.05'}]),
 person('Núñez Bea',[{jurisdiction:'55',agreement:'5',remuneration:'512345.67'}],{spouse:'no'}),
 person('Ibáñez Docente En Las Dos',[{jurisdiction:'42',agreement:'13',remuneration:'100000.10',children:'0'},{jurisdiction:'55',agreement:'5',remuneration:'200000.20',children:'3'}]),
 person('Quiroga Sin Haberes',[{jurisdiction:'42',remuneration:'0.00'}]),
 person('Docente En Cero',[{jurisdiction:'55',agreement:'14',remuneration:'0.00'}]),
];
test('archivos General, 42 y 55: un registro por CUIL, 463 bytes + CRLF, sin BOM, y estructura aceptada por el prevalidador',async()=>{
 const r=build(sample());assert.deepEqual(r.blockers,[]);assert.equal(r.label,f931ExportLayout(F931_GRH_LAYOUT_ID).exportLabel);assert.equal(r.presented,false);assert.deepEqual(r.zeroRule,{available:false,applied:false,informed:{general:[],jurisdiction_42:[],jurisdiction_55:[]},omitted:{general:[],jurisdiction_42:[],jurisdiction_55:[]}});
 assert.deepEqual(Object.values(r.scopes).map(s=>[s.fileName,s.recordCount,s.ready]),[['F.931 GENERAL 11.2026.TXT',7,true],['F.931 JUR.42 11.2026.TXT',5,true],['F.931 JUR.55 11.2026.TXT',3,true]]);
 for(const [scope,s] of Object.entries(r.scopes)){
  assert.equal(s.bytes.length,s.recordCount*465);assert.notDeepEqual([...s.bytes.subarray(0,3)],[0xef,0xbb,0xbf]);
  for(let i=0;i<s.recordCount;i++){assert.equal(s.bytes[i*465+463],0x0d);assert.equal(s.bytes[i*465+464],0x0a);}
  assert.ok(!s.bytes.subarray(0).some((b,i)=>(b===0x0d||b===0x0a)&&i%465<463));
  const check=await prevalidatePayrollF931Artifact({scope,bytes:s.bytes,expectedRecordCount:s.recordCount});assert.equal(check.status,'valid_observed_structure_unmapped');assert.equal(check.issueCount,0);
  const cuils=lines(s.bytes).map(l=>field(l,1));assert.equal(new Set(cuils).size,cuils.length);
  // Ida y vuelta: leer el archivo con el diseño y volver a escribirlo da los mismos bytes.
  assert.deepEqual(formatF931File(parseF931File(s.bytes)),s.bytes);
 }
});
test('orden como GRH: por nombre sin distinguir acentos ni Ñ de N',()=>{
 const names=lines(build(sample()).scopes.general.bytes).map(l=>field(l,2).trimEnd());
 assert.deepEqual(names,['ÁLVAREZ LUCÍA','DOCENTE EN CERO','IBÁÑEZ DOCENTE EN LAS DOS','NUÑEZ ANA','NÚÑEZ BEA','QUIROGA SIN HABERES','ZÁRATE, ÑUSTA']);
});
test('perfil 019 (no docentes): bases iguales a la remuneración total, imponibles 6 y 7 en ceros sin punto',()=>{
 const l=lines(build(sample()).scopes.jurisdiction_42.bytes).find(x=>field(x,2).startsWith('ÁLVAREZ'));
 assert.equal(l.length,463);assert.equal(field(l,3),'1');assert.equal(field(l,4),'02');assert.equal(field(l,7),'019');
 for(const n of [13,14,21,22,23,42,48,54])assert.equal(field(l,n),'000850000.00','campo '+n);
 for(const n of [44,49])assert.equal(field(l,n),'000000000000','campo '+n);
 assert.equal(field(l,36),'000800000.00');assert.equal(field(l,37),'000050000.00');
 // Constantes de GRH, byte a byte.
 assert.equal(field(l,5)+field(l,6)+field(l,8)+field(l,9)+field(l,10)+field(l,11)+field(l,12),'0101'+'49'+'00000'+'008'+'000000'+'00');
 for(const n of [15,16,17,18,19,26,53,55])assert.equal(field(l,n),'000000000','campo '+n);
 assert.equal(field(l,20),F931_GRH_ZONE_TEXT.padEnd(50,' '));assert.equal(field(l,24)+field(l,25),'000');assert.equal(field(l,27),'G');assert.equal(field(l,28),' '.repeat(9));
 assert.equal(field(l,29)+field(l,30)+field(l,31),'10101');assert.equal(field(l,32)+field(l,33)+field(l,34)+field(l,35),' '.repeat(8));
 for(const n of [38,39,40])assert.equal(field(l,n),' '.repeat(12),'campo '+n);
 assert.equal(field(l,41),'000000030');assert.equal(field(l,43),'1');assert.equal(field(l,45),'0');
 for(const n of [46,47,51,52])assert.equal(field(l,n),'000000000000','campo '+n);
 assert.equal(field(l,50)+field(l,56)+field(l,57),'0000000');
});
test('perfil 076 (docentes): imponibles 2, 3, 6 y 7 con el total; 1, 4 y 8 en ceros; 5 y 9 con 0,01 fijo aun en cero',()=>{
 const all=lines(build(sample()).scopes.jurisdiction_55.bytes),l=all.find(x=>field(x,2).startsWith('NÚÑEZ')),zero=all.find(x=>field(x,2).startsWith('DOCENTE EN CERO'));
 assert.equal(field(l,7),'076');assert.equal(field(l,3),'0');
 for(const n of [13,21,22,36,44,49])assert.equal(field(l,n),'000512345.67','campo '+n);
 for(const n of [14,23,48])assert.equal(field(l,n),'000000000000','campo '+n);
 for(const n of [42,54])assert.equal(field(l,n),'000000000.01','campo '+n);
 for(const n of [13,21,22,36,37,44,49])assert.equal(field(zero,n),'000000000.00','campo '+n);
 for(const n of [42,54])assert.equal(field(zero,n),'000000000.01','campo '+n);
 const paidZero=lines(build(sample()).scopes.jurisdiction_42.bytes).find(x=>field(x,2).startsWith('QUIROGA'));
 for(const n of [13,14,21,22,23,36,37,42,48,54])assert.equal(field(paidZero,n),'000000000.00','campo '+n);
});
test('General: quien está en una jurisdicción lleva el mismo registro; quien está en las dos, importes sumados e hijos del mayor',()=>{
 const r=build(sample()),g=lines(r.scopes.general.bytes),a=lines(r.scopes.jurisdiction_42.bytes),b=lines(r.scopes.jurisdiction_55.bytes);
 const both=x=>field(x,2).startsWith('IBÁÑEZ');
 for(const l of [...a,...b].filter(x=>!both(x)))assert.ok(g.includes(l));
 const merged=g.find(both);assert.equal(field(merged,13),'000300000.30');assert.equal(field(merged,4),'03');assert.equal(field(a.find(both),4),'00');assert.equal(field(b.find(both),4),'03');assert.equal(field(a.find(both),13),'000100000.10');
 assert.deepEqual(r.childrenMerged,{general:1,jurisdiction_42:0,jurisdiction_55:0});
 const sum=(ls,n)=>ls.reduce((t,l)=>t+BigInt(field(l,n).replace('.','')),0n);assert.equal(sum(g,13),sum(a,13)+sum(b,13));
});
test('varios tipos de liquidación del mes se suman en el mismo registro; aguinaldo nunca supera la remuneración',()=>{
 const p=person('Suma De Tipos',[{jurisdiction:'42',remuneration:'1000.00'},{jurisdiction:'42',type:'supplementary',remuneration:'250.50',sac:'250.50'}]);p[1].part.contractId=p[0].part.contractId;p[1].part.employeeNumber=p[0].part.employeeNumber;p[1].facts=null;
 const l=lines(build([p]).scopes.jurisdiction_42.bytes)[0];assert.equal(field(l,13),'000001250.50');assert.equal(field(l,36),'000001000.00');assert.equal(field(l,37),'000000250.50');
 const bad=build([person('Aguinaldo Mayor',[{jurisdiction:'42',remuneration:'10.00',sac:'10.01'}])]);assert.equal(bad.scopes.jurisdiction_42.ready,false);assert.match(bad.blockers[0].message,/concepto 993/);
});
test('lo que falta bloquea el archivo y se lista por legajo con el lugar donde cargarlo; nunca se completa con ceros',()=>{
 const people=sample(),missing=person('Sin Datos Fiscales',[{jurisdiction:'42',remuneration:'100.00',facts:null}]),unknown=person('Hijos Sin Informar',[{jurisdiction:'55',agreement:'5',remuneration:'100.00',fields:{4:null}}]),stale=person('Fuente Cambiada',[{jurisdiction:'42',remuneration:'1.00'}],{current:false}),weird=person('Dato Raro',[{jurisdiction:'42',remuneration:'1.00',fields:{3:'0002'}}]);
 const r=build([...people,missing,unknown,stale,weird]);
 assert.equal(r.scopes.general.ready,false);assert.equal(r.scopes.general.bytes,null);assert.equal(r.scopes.jurisdiction_42.bytes,null);assert.equal(r.scopes.jurisdiction_55.bytes,null);
 assert.equal(r.blockers.length,4);assert.equal(r.blockedPeople,4);
 const by=n=>r.blockers.find(b=>b.employeeNumbers[0]===n);
 assert.match(by(missing[0].part.employeeNumber).message,/no tiene datos fiscales revisados para 2026-11: faltan Cónyuge.* y Cantidad de hijos/);
 assert.match(by(unknown[0].part.employeeNumber).message,/falta Cantidad de hijos \(campo 4\)\. Un dato sin informar no se completa con cero/);
 assert.match(by(stale[0].part.employeeNumber).message,/desactualizados/);assert.match(by(weird[0].part.employeeNumber).message,/no se puede escribir/);
 for(const b of r.blockers)assert.equal(b.where,'Personas → Datos fiscales (legajo y período)');
 assert.throws(()=>trustedOwnF931Export(structuredClone(r)),/Volvé a preparar/);
});
test('identidad, jurisdicción, convenio e importes dudosos bloquean; casos que GRH nunca mostró no se resuelven solos',()=>{
 const one=(p,pattern,mutate)=>{mutate?.(p);const r=build([p]);assert.ok(r.blockers.length>=1,String(pattern));assert.match(r.blockers.map(b=>b.message).join(' | '),pattern);assert.equal(r.scopes.general.bytes,null);};
 one(person('Cuil Malo',[{jurisdiction:'42',remuneration:'1.00'}]),/CUIL faltante o inválido/,p=>{p[0].part.cuil='27991000001';});
 one(person('Sin Jurisdicción',[{jurisdiction:null,remuneration:'1.00'}]),/no conserva la jurisdicción/);
 one(person('Convenio Nuevo',[{jurisdiction:'42',agreement:'77',remuneration:'1.00'}]),/el convenio 77 no tiene actividad definida/);
 one(person('Fracción',[{jurisdiction:'42',remuneration:'1.005'}]),/fracciones de centavo/);
 one(person('Negativo',[{jurisdiction:'42',remuneration:'-1.00'}]),/negativo/);
 one(person('Wołoszyn Ana',[{jurisdiction:'42',remuneration:'1.00'}]),/Windows-1252/);
 one(person('Actividad Documentada Distinta',[{jurisdiction:'42',remuneration:'1.00',fields:{7:'076'}}]),/Datos fiscales indica la actividad 076 y por su convenio corresponde 019/);
 one(person('Dos Actividades Pagas',[{jurisdiction:'42',remuneration:'1.00'},{jurisdiction:'55',agreement:'5',remuneration:'2.00'}]),/actividades distintas \(019 y 076\)/);
 one(person('Hijos Distintos',[{jurisdiction:'42',agreement:'5',remuneration:'1.00',children:'1'},{jurisdiction:'55',agreement:'5',remuneration:'2.00',children:'2'}]),/distinta cantidad de hijos/);
 const a=person('Mismo Cuil A',[{jurisdiction:'42',remuneration:'1.00'}]),b=person('Mismo Cuil B',[{jurisdiction:'42',remuneration:'1.00'}]);b[0].part.cuil=a[0].part.cuil;
 assert.match(build([a,b]).blockers[0].message,/más de una persona/);
 const tooBig=build([person('Enorme',[{jurisdiction:'42',remuneration:'1000000000.00'}])]);assert.match(tooBig.blockers[0].message,/no entra/);
 // Caso observado una vez en GRH: actividades distintas con remuneración sólo en una → rige la que tiene remuneración.
 const mixed=build([person('Mixta Con Cero',[{jurisdiction:'42',remuneration:'500.00',children:'0'},{jurisdiction:'55',agreement:'5',remuneration:'0.00',children:'2'}])]);
 assert.deepEqual(mixed.blockers,[]);const g=lines(mixed.scopes.general.bytes)[0];assert.equal(field(g,7),'019');assert.equal(field(g,4),'00');assert.equal(field(g,14),'000000500.00');assert.equal(field(lines(mixed.scopes.jurisdiction_55.bytes)[0],7),'076');
});
test('un alcance sin liquidaciones no genera archivo ni bloquea a los demás; bloqueos globales frenan todo',()=>{
 const only42=build([person('Sólo Cuarenta Y Dos',[{jurisdiction:'42',remuneration:'1.00'}])]);
 assert.equal(only42.scopes.jurisdiction_55.ready,false);assert.equal(only42.scopes.jurisdiction_55.expectedRecords,0);assert.equal(only42.scopes.jurisdiction_42.ready,true);assert.equal(only42.scopes.general.ready,true);
 const stopped=build(sample(),{globalBlockers:['Hay 3 liquidaciones del período sin cerrar.']});assert.ok(Object.values(stopped.scopes).every(s=>!s.ready&&s.bytes===null));assert.equal(stopped.blockers[0].employeeNumbers.length,0);
});
test('diseño de 499: campos 58 a 60 sólo con confirmación expresa; los primeros 463 bytes son idénticos al diseño de GRH',()=>{
 const people=sample(),flat=people.flat(),input={period:'2026-12',types:['monthly'],participations:flat.map(x=>x.part),fiscal:new Map(flat.map(x=>[x.part.contractId,x.facts]))};
 const pending=buildOwnF931Export({...input,layoutId:OFFICIAL});assert.ok(Object.values(pending.scopes).every(s=>s.bytes===null));assert.match(pending.blockers[0].message,/campos 58, 59, 60.*Confirmá que van en cero/);
 const partial=buildOwnF931Export({...input,layoutId:OFFICIAL,confirmedDecisions:[58,59]});assert.match(partial.blockers[0].message,/el campo 60/);
 const ok=buildOwnF931Export({...input,layoutId:OFFICIAL,confirmedDecisions:[58,59,60]}),old=buildOwnF931Export({...input,layoutId:F931_GRH_LAYOUT_ID});
 assert.deepEqual(ok.blockers,[]);assert.equal(ok.recordWidth,499);assert.match(ok.label,/manual oficial V47\.5.*No hay ningún archivo de 499 aceptado por SIPRESS.*sólo si la Contaduría General de la Provincia lo pide.*No es una presentación ante ARCA/);assert.match(pending.blockers[0].message,/Contaduría General de la Provincia/);assert.equal(ok.layoutStatus,'manual_only');assert.deepEqual(ok.confirmedDecisions,[58,59,60]);
 for(const scope of Object.keys(ok.scopes)){const wide=lines(ok.scopes[scope].bytes),narrow=lines(old.scopes[scope].bytes);assert.equal(ok.scopes[scope].bytes.length,wide.length*501);
  for(const [i,l] of wide.entries()){assert.equal(l.length,499);assert.equal(l.slice(0,463),narrow[i]);assert.equal(l.slice(463),'000000000.00'.repeat(3));}
  assert.deepEqual(formatF931File(parseF931File(ok.scopes[scope].bytes,OFFICIAL),OFFICIAL),ok.scopes[scope].bytes);}
 assert.throws(()=>parseF931File(ok.scopes.general.bytes),/múltiplo de 465/);
});
test('diseño «Expo» (aplicativo): mismos datos y posiciones, coma decimal en todos los importes y marcas T/F',()=>{
 // Con la regla de registros sin remuneración desactivada, el «Expo» lleva exactamente los datos del archivo de GRH.
 const people=sample(),grh=build(people),expo=build(people,{layoutId:EXPO,zeroRule:false});assert.deepEqual(expo.blockers,[]);assert.equal(expo.presented,true);assert.equal(expo.label,OWN_F931_EXPORT_LABEL);
 assert.equal(expo.scopes.jurisdiction_42.fileName,'F.931 JUR.42 EXPO 11.2026.TXT');assert.match(expo.label,/«Expo» para la Contaduría General de la Provincia \(se sube a SIPRESS\).*No es una presentación ante ARCA/);
 for(const scope of Object.keys(expo.scopes)){const a=lines(grh.scopes[scope].bytes),b=lines(expo.scopes[scope].bytes);assert.equal(a.length,b.length);
  for(const [i,l] of b.entries()){assert.equal(l.length,463);assert.ok(!l.includes('.'));
   for(const n of [1,2,4,5,6,7,8,10,11,12,24,27,29,30,31,41,45,50,56])assert.equal(field(l,n),field(a[i],n),'campo '+n);
   assert.equal(field(l,3),field(a[i],3)==='1'?'T':'F');assert.equal(field(l,9),'00,00');assert.equal(field(l,20),'Mendoza'.padEnd(50,' '));assert.equal(field(l,25)+field(l,43)+field(l,57),'FTF');assert.equal(field(l,32)+field(l,33)+field(l,34)+field(l,35),'01000100');
   for(const f of F931_GRH_FIELDS.filter(f=>f.kind==='money')){const mine=field(l,f.number),theirs=field(a[i],f.number);assert.match(mine,f.width===12?/^\d{9},\d{2}$/:/^\d{6},\d{2}$/,'campo '+f.number);assert.equal(BigInt(mine.replace(',','')),/^[ 0]+$/.test(theirs)?0n:BigInt(theirs.replace('.','')),'campo '+f.number);}}
  assert.deepEqual(formatF931File(parseF931File(expo.scopes[scope].bytes,EXPO),EXPO),expo.scopes[scope].bytes);
  assert.throws(()=>parseF931File(expo.scopes[scope].bytes),/Registro 1: Campo 3/);assert.throws(()=>parseF931File(grh.scopes[scope].bytes,EXPO),/Registro 1: Campo 3/);}
 const diff=f931LayoutDiff(F931_GRH_LAYOUT_ID,EXPO);assert.deepEqual([diff.widthFrom,diff.widthTo,diff.added.length,diff.removed.length],[463,463,0,0]);
 assert.deepEqual(diff.changed.map(c=>c.number),[3,9,15,16,17,18,19,20,25,26,28,32,33,34,35,38,39,40,43,46,47,51,52,53,55,57,13,36,37].sort((x,y)=>x-y));
 const wide=buildOwnF931Export({layoutId:EXPO_OFFICIAL,period:'2026-12',types:['monthly'],participations:people.flat().map(x=>x.part),fiscal:new Map(people.flat().map(x=>[x.part.contractId,x.facts])),confirmedDecisions:[58,59,60],zeroRule:false});
 for(const [i,l] of lines(wide.scopes.general.bytes).entries()){assert.equal(l.slice(0,463),lines(expo.scopes.general.bytes)[i]);assert.equal(l.slice(463),'000000000,00'.repeat(3));}
 assert.ok(ownF931ExportControlCsv(expo).includes('importes con coma decimal'));assert.ok(ownF931ExportControlCsv(expo).includes('"Regla de registros sin remuneración";"DESACTIVADA por quien descargó. Registros con remuneración cero escritos como activos (situación 01): General: 2 · Jurisdicción 42: 1 · Jurisdicción 55: 1.'));
 assert.ok(ownF931ExportControlCsv(grh).includes('"Registros con remuneración cero";"General: 2 · Jurisdicción 42: 1 · Jurisdicción 55: 1. Este diseño los escribe como activos (situación 01), igual que GRH.'));
});
test('registros sin remuneración (regla observada, activada por defecto en «Expo»): sin haber en el mes → situación 13 y convencionado «no»; cero acá y haber en la otra nómina → se quita',()=>{
 assert.deepEqual(F931_ZERO_RULE,{situation:'13',revista1:'13',conventioned:'F',fields:{situation:5,revista1:30,conventioned:43}});
 const people=[...sample(),
  person('Rep Cuarenta Sin Arraigo',[{jurisdiction:'42',agreement:'13',remuneration:'0.00'},{jurisdiction:'55',agreement:'5',remuneration:'300000.00'}]),
  person('Otra Sin Haberes',[{jurisdiction:'42',remuneration:'0.00'}])];
 const legajo=name=>people.find(p=>p[0].part.name===name).map(x=>x.part.employeeNumber);
 const on=build(people,{layoutId:EXPO}),off=build(people,{layoutId:EXPO,zeroRule:false}),row=(r,scope,name)=>lines(r.scopes[scope].bytes).find(l=>field(l,2).startsWith(name));
 assert.deepEqual(on.blockers,[]);assert.equal(on.zeroRule.applied,true);assert.equal(off.zeroRule.applied,false);
 // Sin haber en todo el mes: sigue en el archivo, con 13 / 13 / F; el resto del registro no cambia.
 for(const [scope,name] of [['jurisdiction_42','QUIROGA SIN HABERES'],['general','QUIROGA SIN HABERES'],['jurisdiction_55','DOCENTE EN CERO'],['jurisdiction_42','OTRA SIN HABERES']]){
  const a=row(on,scope,name),b=row(off,scope,name);assert.equal(field(a,5)+field(a,30)+field(a,43),'1313F',scope+' '+name);assert.equal(field(b,5)+field(b,30)+field(b,43),'0101T');assert.equal(field(a,13),'000000000,00');
  for(const f of F931_GRH_FIELDS)if(![5,30,43].includes(f.number))assert.equal(field(a,f.number),field(b,f.number),'campo '+f.number);}
 // Quien cobra normalmente no cambia.
 assert.equal(row(on,'jurisdiction_42','ZÁRATE'),row(off,'jurisdiction_42','ZÁRATE'));
 // Cero en la 42 y haber en la 55: se quita de la 42; sigue en la 55 y en General como activo.
 assert.equal(row(on,'jurisdiction_42','REP CUARENTA'),undefined);assert.ok(row(off,'jurisdiction_42','REP CUARENTA'));
 for(const scope of ['jurisdiction_55','general']){const a=row(on,scope,'REP CUARENTA');assert.equal(field(a,5)+field(a,30)+field(a,43),'0101T');assert.equal(field(a,13),'000300000,00');}
 assert.deepEqual([on.scopes.jurisdiction_42.recordCount,off.scopes.jurisdiction_42.recordCount],[6,7]);assert.equal(on.scopes.jurisdiction_55.recordCount,off.scopes.jurisdiction_55.recordCount);assert.equal(on.scopes.general.recordCount,off.scopes.general.recordCount);
 assert.deepEqual(on.zeroRule.informed.jurisdiction_42,[...legajo('Quiroga Sin Haberes'),...legajo('Otra Sin Haberes')]);
 assert.deepEqual(on.zeroRule.informed.jurisdiction_55,legajo('Docente En Cero'));assert.equal(on.zeroRule.informed.general.length,3);
 assert.deepEqual(on.zeroRule.omitted,{general:[],jurisdiction_42:[legajo('Rep Cuarenta Sin Arraigo')[0]],jurisdiction_55:[]});
 // La planilla de control dice qué legajos tocó cada rama de la regla.
 const csv=ownF931ExportControlCsv(on);
 assert.ok(csv.includes('"Regla de registros sin remuneración";"ACTIVADA (regla observada en los «Expo» de agosto de 2026)."'));
 assert.ok(csv.includes('"· Sin haber en todo el mes: se informan con situación 13, situación de revista 1 = 13 y convencionado «no»";"General: 3 (legajos '+on.zeroRule.informed.general.join(', ')+') · Jurisdicción 42: 2 (legajos '+on.zeroRule.informed.jurisdiction_42.join(', ')+') · Jurisdicción 55: 1 (legajos '+on.zeroRule.informed.jurisdiction_55.join(', ')+')"'));
 assert.ok(csv.includes('"· Con cero en esta nómina y haber en la otra: se quitan de esta nómina";"General: ninguno · Jurisdicción 42: 1 (legajos '+on.zeroRule.omitted.jurisdiction_42[0]+') · Jurisdicción 55: ninguno"'));
 // El archivo con la regla se lee con el mismo diseño; el de GRH no admite la regla.
 assert.deepEqual(formatF931File(parseF931File(on.scopes.jurisdiction_42.bytes,EXPO),EXPO),on.scopes.jurisdiction_42.bytes);
 assert.throws(()=>build(people,{zeroRule:true}),/sólo existe en los diseños «Expo»/);assert.throws(()=>build(people,{layoutId:EXPO,zeroRule:'si'}),/se activa o se desactiva/);
 assert.equal(build(people,{zeroRule:false}).zeroRule.applied,false);
});
test('tope de la imponible 1: sólo en los diseños del aplicativo, sólo si se informa, y sólo baja la imponible 1 de no docentes',()=>{
 const people=sample(),capped=build(people,{layoutId:EXPO,imponible1Cap:'900000.00'}),l=lines(capped.scopes.jurisdiction_42.bytes),by=n=>l.find(x=>field(x,2).startsWith(n));
 assert.equal(field(by('ZÁRATE'),14),'000900000,00');assert.equal(field(by('ZÁRATE'),13),'001234567,89');for(const n of [21,22,23,42,48,54])assert.equal(field(by('ZÁRATE'),n),'001234567,89');
 assert.equal(field(by('ÁLVAREZ'),14),'000850000,00');assert.deepEqual(capped.cappedRecords,{general:1,jurisdiction_42:1,jurisdiction_55:0});assert.equal(capped.imponible1Cap,'900000,00');
 const zarate=people[0][0].part.employeeNumber;assert.deepEqual(capped.cappedLegajos,{general:[zarate],jurisdiction_42:[zarate],jurisdiction_55:[]});
 assert.ok(ownF931ExportControlCsv(capped).includes('Imponible 1 de no docentes con tope de 900000,00 (dato oficial del período, informado por quien descargó). Registros alcanzados: General: 1 (legajos '+zarate+') · Jurisdicción 42: 1 (legajos '+zarate+') · Jurisdicción 55: 0.'));
 // Sin tope informado no se inventa un importe: queda igual al total y la planilla de control lo avisa con la fuente del dato.
 assert.equal(build(people,{layoutId:EXPO}).imponible1Cap,null);assert.match(ownF931ExportControlCsv(build(people,{layoutId:EXPO})),/ATENCIÓN: no se informó el tope\..*base imponible máxima del mes \(dato oficial que cambia con cada movilidad\).*tabla de topes del aplicativo SICOSS/);
 assert.equal(field(lines(build(people,{layoutId:EXPO}).scopes.jurisdiction_42.bytes).find(x=>field(x,2).startsWith('ZÁRATE')),14),'001234567,89');
 assert.throws(()=>build(people,{imponible1Cap:'900000.00'}),/Este diseño no lleva tope/);assert.throws(()=>build(people,{layoutId:EXPO,imponible1Cap:'0'}),/mayor que cero/);assert.throws(()=>build(people,{layoutId:EXPO,imponible1Cap:'10,5'}),/mayor que cero/);
});
test('ida y vuelta de cualquier archivo con forma de muestra: todas las formas de importe, blancos y texto con Ñ',()=>{
 const base=parseF931Record(lines(build(sample()).scopes.general.bytes)[0]);
 let seed=931;const next=n=>(seed=(seed*48271)%2147483647)%n;
 const records=[];
 for(let i=0;i<200;i++){const r=base.map(v=>({...v}));
  for(const f of F931_GRH_FIELDS){const v=r[f.number-1];
   if(f.kind==='money'){const form=['point','zeros','blank'][next(3)];v.form=form;v.cents=form==='point'?String(next(2000000000)*(f.width===12?40:0)+next(100)):'0';}
   else if(f.kind==='digits')v.value=String(next(10**Math.min(f.width,9))).padStart(f.width,'0');
   else if(f.kind==='text')v.value=['ÑANDÚ, ÁNGEL','O\'CONNOR MARÍA JOSÉ','  ESPACIOS  ADELANTE','PEÑA','X'.repeat(f.width)][next(5)].slice(0,f.width).trimEnd();
   else if(f.kind==='code')v.value='GX3'[next(3)];}
  records.push(r);}
 const bytes=formatF931File(records);assert.equal(bytes.length,200*465);
 const parsed=parseF931File(bytes);assert.deepEqual(parsed,records);assert.deepEqual(formatF931File(parsed),bytes);
 // El lector es estricto: cada forma ajena al diseño se rechaza con su campo.
 const line=formatF931Record(records[0]),put=(n,s)=>line.slice(0,F931_FIELDS[n-1].from-1)+s+line.slice(F931_FIELDS[n-1].to);
 assert.throws(()=>parseF931Record(put(13,'000001234,56')),/Campo 13/);assert.throws(()=>parseF931Record(put(13,'-00001234.56')),/Campo 13/);assert.throws(()=>parseF931Record(put(3,'T')),/Campo 3/);assert.throws(()=>parseF931Record(put(32,'01')),/Campo 32/);assert.throws(()=>parseF931Record(line+' '),/463 posiciones/);
 assert.throws(()=>parseF931File(bytes.subarray(0,464)),/múltiplo/);const lf=bytes.slice();lf[463]=0x20;assert.throws(()=>parseF931File(lf),/CRLF/);
 assert.throws(()=>formatF931Record(records[0].slice(1)),/57 campos/);
});
test('planilla de control: totales y cantidades por campo y alcance, sin CUIL, nombres ni importes individuales',()=>{
 const people=sample(),r=build(people),csv=ownF931ExportControlCsv(r,{general:'ab'.repeat(32)});
 assert.ok(csv.startsWith('﻿"PLANILLA DE CONTROL · '+r.label));assert.ok(csv.endsWith('\r\n'));assert.equal(OWN_F931_EXPORT_LABEL,'Archivo «Expo» para la Contaduría General de la Provincia (se sube a SIPRESS): 463 posiciones, coma decimal, mismo diseño que los «Expo» con acuse de agosto de 2026. No es una presentación ante ARCA.');
 assert.ok(csv.includes('"A quién se presenta";"Contaduría General de la Provincia (Gobierno de Mendoza), por su web SIPRESS. Tres nóminas, cada una con su acuse: Agentes Municipales (Jurisdicción 42) · Jardines Maternales (Jurisdicción 55) · Contratos de Locación.'));
 assert.ok(csv.includes('"General";"F.931 GENERAL 11.2026.TXT";"7";"7";"Listo";"'+'ab'.repeat(32)+'"'));assert.ok(csv.includes('"Jurisdicción 55";"F.931 JUR.55 11.2026.TXT";"3";"3";"Listo"'));
 assert.equal((csv.match(/\r\n"\d+";"/g)??[]).length,57);
 const row13=csv.split('\r\n').find(l=>l.startsWith('"13";'));assert.ok(row13.includes('"2896923,91";"5"'));assert.ok(row13.includes('"Cierres propios del período"'));
 const row7=csv.split('\r\n').find(l=>l.startsWith('"7";'));assert.ok(row7.includes('«019» × 4 · «076» × 3'));assert.ok(row7.includes('"Convenio conservado en el cierre"'));
 assert.ok(csv.split('\r\n').find(l=>l.startsWith('"5";')).includes('Constante: siempre el mismo valor en los archivos de agosto de 2026'));
 assert.ok(csv.includes('"Tope de la imponible 1";"No se aplica: en el archivo de GRH la imponible 1 es igual a la remuneración total.'));assert.ok(csv.includes('Conceptos 3 y 203 más toda la remuneración de las liquidaciones de tipo Aguinaldo.'));assert.ok(csv.includes('Conceptos disponibles: 3, 203, 2, 292, 295, 403 (vigentes: 3 y 203).'));
 for(const x of people.flat()){assert.ok(!csv.includes(x.part.cuil));assert.ok(!csv.includes(ownF931Name(x.part.name)));assert.ok(!csv.includes(x.part.contractId));}
 assert.ok(csv.includes('1 personas tienen hijos informados en un contrato y cero en otro'));
 // Un dato fiscal documentado distinto de la constante de GRH se avisa; el archivo lleva la constante.
 const noted=build([person('Situación Documentada',[{jurisdiction:'42',remuneration:'1.00',fields:{5:'13',8:'49',6:'1'}}])]);
 assert.deepEqual(noted.constantDiscrepancies,[{number:5,count:1}]);assert.equal(field(lines(noted.scopes.general.bytes)[0],5),'01');assert.ok(ownF931ExportControlCsv(noted).includes('"Campo 5";"1 contratos tienen en Datos fiscales un valor distinto'));
 const blocked=build([person('Bloqueada',[{jurisdiction:'42',remuneration:'1.00',facts:null}])]);assert.ok(ownF931ExportControlCsv(blocked).includes('Bloqueado: 1 datos por resolver'));
 assert.throws(()=>ownF931ExportControlCsv({...r}),/Volvé a preparar/);
});

// ── Desde las fuentes verificadas (cierres propios, identidad y censo fiscal sintéticos) ──────────
test('desde cierres propios verificados: 993 como remuneración total, jurisdicción y convenio del cierre, identidad propia',async()=>{
 const f=await sources(),input=await ownF931ExportInput(f.prep,structuredClone(f.art),structuredClone(f.census));
 assert.equal(input.participations.length,6);assert.ok(input.participations.every(p=>p.remuneration==='100.01'&&p.sac==='0.00'));assert.deepEqual(input.participations.map(p=>p.jurisdiction),['42','55','42','55','42','55']);
 const r=buildOwnF931Export({...input,layoutId:F931_GRH_LAYOUT_ID});assert.deepEqual(r.blockers,[]);
 assert.deepEqual(Object.values(r.scopes).map(s=>s.recordCount),[6,3,3]);
 const g=lines(r.scopes.general.bytes);assert.ok(g.every(l=>field(l,13)==='000000100.01'&&field(l,2).startsWith('AGENTE EXCLUSIVAMENTE SINTÉTIC')));
 assert.deepEqual(lines(r.scopes.jurisdiction_55.bytes).map(l=>field(l,7)),['076','076','076']);assert.deepEqual(lines(r.scopes.jurisdiction_42.bytes).map(l=>field(l,7)),['019','019','019']);
 assert.deepEqual(g.map(l=>field(l,4)).sort(),['00','00','01','01','02','02']);
});
test('aguinaldo desde los conceptos 3 y 203 del cierre; sin un 993 único el legajo queda bloqueado',async()=>{
 let sacAmount=null;
 const f=await sources(2,{mutate:s=>{const e=s.employees[0],row=s.concepts.find(r=>r.contractId===e.contractId&&r.nature==='remuneration'&&r.unit==='money');row.conceptCode='203';sacAmount=row.amount;
  const total=s.concepts.find(r=>r.contractId===e.contractId&&r.conceptCode==='993');total.amount='9000000.00';total.exactValue=total.trace[0].result=exactEvidence(decimal('9000000.00'));
  const other=s.employees[1],gone=s.concepts.findIndex(r=>r.contractId===other.contractId&&r.conceptCode==='993');s.concepts.splice(gone,1);other.conceptCount--;s.conceptCount--;}});
 const input=await ownF931ExportInput(f.prep,structuredClone(f.art),structuredClone(f.census));
 assert.equal(input.participations[0].remuneration,'9000000.00');assert.equal(Number(input.participations[0].sac),Number(sacAmount));assert.ok(Number(sacAmount)>0);
 assert.equal(input.participations[1].remuneration,'-1');
 const r=buildOwnF931Export({...input,layoutId:F931_GRH_LAYOUT_ID});
 assert.equal(r.blockers.length,1);assert.match(r.blockers[0].message,/no tiene un total de haberes sujetos \(concepto 993\) único/);assert.deepEqual(r.blockers[0].employeeNumbers,[f.art.content.groups[0].snapshot.employees[1].employeeNumber]);
 assert.equal(r.scopes.jurisdiction_42.ready,true);const l=lines(r.scopes.jurisdiction_42.bytes)[0];
 assert.equal(BigInt(field(l,36).replace('.',''))+BigInt(field(l,37).replace('.','')),900000000n);assert.equal(Number(field(l,37)),Number(sacAmount));
});
test('conceptos de aguinaldo configurables: 3 y 203 por defecto; 2, 292, 295 y 403 disponibles y apagados; la lista queda en la planilla de control',async()=>{
 assert.deepEqual(OWN_F931_SAC_CONCEPTS.map(c=>[c.code,c.current]),[['3',true],['203',true],['2',false],['292',false],['295',false],['403',false]]);
 assert.deepEqual(OWN_F931_SAC_RULE.conceptCodes,['3','203']);assert.deepEqual(OWN_F931_SAC_RULE.historicalConceptCodes,['2','292','295','403']);
 assert.deepEqual(ownF931SacConcepts(),['3','203']);assert.deepEqual(ownF931SacConcepts(null),['3','203']);assert.deepEqual(ownF931SacConcepts(['295','3','295']),['3','295']);assert.deepEqual(ownF931SacConcepts([]),[]);
 assert.throws(()=>ownF931SacConcepts(['999']),/sólo admite los códigos 3, 203, 2, 292, 295, 403/);assert.throws(()=>ownF931SacConcepts('3'),/sólo admite/);
 // Un mes con el concepto histórico 295: por defecto no cuenta como SAC; elegido, sí.
 const f=await sources(4,{mutate:s=>{const e=s.employees[0],own=s.concepts.filter(r=>r.contractId===e.contractId);own.find(r=>r.nature==='remuneration'&&r.unit==='money').conceptCode='295';}});
 const base=await ownF931ExportInput(f.prep,f.art,f.census),chosen=await ownF931ExportInput(f.prep,f.art,f.census,{sacConceptCodes:['3','203','295']});
 const target=f.art.content.groups[0].snapshot.employees[0].contractId,sacOf=input=>input.participations.find(p=>p.contractId===target).sac;
 assert.deepEqual(base.sacConceptCodes,['3','203']);assert.equal(Number(sacOf(base)),0);assert.ok(Number(sacOf(chosen))>0);
 for(const p of chosen.participations)if(p.contractId!==target)assert.equal(Number(p.sac),0);
 await assert.rejects(()=>ownF931ExportInput(f.prep,f.art,f.census,{sacConceptCodes:['7']}),/sólo admite los códigos/);
 const r=buildOwnF931Export({...chosen,layoutId:EXPO}),csv=ownF931ExportControlCsv(r);
 assert.deepEqual(r.sacRule,{liquidationTypes:['sac'],conceptCodes:['3','203','295'],historicalInUse:['295'],available:['3','203','2','292','295','403']});
 assert.ok(csv.includes('Conceptos 3, 203 y 295 más toda la remuneración de las liquidaciones de tipo Aguinaldo.'));assert.ok(csv.includes('Se sumaron conceptos históricos elegidos por quien descargó: 295.'));
 assert.ok(ownF931ExportControlCsv(buildOwnF931Export({...base,layoutId:EXPO,sacConceptCodes:[]})).includes('Sin conceptos elegidos: sólo toda la remuneración de las liquidaciones de tipo Aguinaldo.'));
});
test('recálculo de SIPRESS con un ejemplo hecho a mano: 11 % y 13 %, 10,753 %, 6 % y 7 %, cortando en el centavo',()=>{
 // No docentes: imponible 1 = 1.000.000,00 → 11 % = 110.000,00
 // Docentes: remuneración = 500.000,50 → 13 % = 65.000,065        → aportes = 175.000,065 → corta en 175.000,06
 // Remuneración total = 1.700.000,50 (un no docente supera el tope: su remuneración es mayor que su imponible 1)
 //   contribuciones = 1.700.000,50 × 10,753 % = 182.801,053765     → 182.801,05
 // No remunerativo declarado = 200.000,33 → 6 % = 12.000,0198 → 12.000,01 · 7 % = 14.000,0231 → 14.000,02
 const d=sipressDetermination({nonTeacherImponible1Cents:100000000n,teacherRemunerationCents:50000050n,totalRemunerationCents:170000050n,nonRemunerativeCents:20000033n});
 assert.deepEqual(d,{remunerativo:170000050n,aportes:17500006n,contribuciones:18280105n,noRemunerativo:20000033n,osepAporte:1200001n,osepContribucion:1400002n});
 // Redondear al centavo más cercano daría 175.000,07: no es lo que hace SIPRESS (acuses de agosto de 2026).
 assert.notEqual(d.aportes,17500007n);
 assert.deepEqual(SIPRESS_RATES,{employeeNonTeacher:'11',employeeTeacher:'13',employer:'10.753',osepEmployee:'6',osepEmployer:'7'});
 assert.deepEqual(SIPRESS_ROWS.map(r=>r.acuse),['Rem','Ap S.S.','Cont S.S.','No rem','Ap Osep s/NR','Cont Osep s/NR']);
 // Sin el no remunerativo (el «Expo» no lo trae) los tres valores de OSEP quedan sin dato, no en cero.
 const partial=sipressDetermination({nonTeacherImponible1Cents:'100',teacherRemunerationCents:'0',totalRemunerationCents:'100'});
 assert.deepEqual([partial.aportes,partial.contribuciones,partial.noRemunerativo,partial.osepAporte,partial.osepContribucion],[11n,10n,null,null,null]);
 assert.throws(()=>sipressDetermination({nonTeacherImponible1Cents:200n,teacherRemunerationCents:0n,totalRemunerationCents:100n}),/no son coherentes/);
 assert.throws(()=>sipressDetermination({nonTeacherImponible1Cents:1n,teacherRemunerationCents:0n,totalRemunerationCents:1n},{employer:'diez'}),/porcentaje/);
 assert.equal(sipressDetermination({nonTeacherImponible1Cents:0n,teacherRemunerationCents:10000n,totalRemunerationCents:10000n},{employeeTeacher:'13,5'}).aportes,1350n);
 // Comparación como el acuse: declarado − determinado; centavos = redondeo; más de un peso = revisar.
 const cmp=sipressComparison({remunerativo:170000050n,aportes:17500010n,contribuciones:18290105n,noRemunerativo:20000033n,osepAporte:1200002n,osepContribucion:null},d);
 assert.deepEqual(cmp.rows.map(r=>[r.key,r.differenceCents,r.state]),[['remunerativo',0n,'igual'],['aportes',4n,'centavos'],['contribuciones',10000n,'revisar'],['noRemunerativo',0n,'igual'],['osepAporte',1n,'centavos'],['osepContribucion',null,'sin_dato']]);
 assert.equal(cmp.review,1);assert.equal(cmp.complete,false);
 assert.match(sipressFormulaLines().join(' '),/11 % de la imponible 1 \(campo 14\) de los no docentes \(actividad 019\) \+ 13 % de la remuneración total de los docentes \(actividad 076\).*10,753 % de la remuneración total.*6 % \(aporte\) y 7 % \(contribución\).*corta en el centavo.*Contratos de Locación sólo controla el remunerativo/);
});
test('la planilla de control trae lo que SIPRESS va a determinar con cada archivo, calculado de los registros que se suben',()=>{
 // J42 de la muestra con tope de 900.000,00:
 //   no docentes: Zárate 1.234.567,89 (imponible 1 = 900.000,00) · Álvarez 850.000,00 · Nuñez 10,05 · Quiroga 0,00 → imponible 1 = 1.750.010,05
 //   docente: Ibáñez 100.000,10
 //   remuneración total = 2.184.578,04
 //   aportes = 1.750.010,05 × 11 % + 100.000,10 × 13 % = 192.501,1055 + 13.000,013 = 205.501,1185 → 205.501,11
 //   contribuciones = 2.184.578,04 × 10,753 % = 234.907,6766412 → 234.907,67
 const r=build(sample(),{layoutId:EXPO,imponible1Cap:'900000.00'}),p=r.scopes.jurisdiction_42.sipress;
 assert.deepEqual(p,{records:5,teachers:1,nonTeacherImponible1:'175001005',teacherRemuneration:'10000010',remunerativo:'218457804',aportes:'20550111',contribuciones:'23490767'});
 // J55: sólo docentes (Núñez 512.345,67 + Ibáñez 200.000,20 + uno en cero) → 13 % de 712.345,87 = 92.604,9631 → 92.604,96
 assert.deepEqual([r.scopes.jurisdiction_55.sipress.nonTeacherImponible1,r.scopes.jurisdiction_55.sipress.aportes,r.scopes.jurisdiction_55.sipress.records],['0','9260496',3]);
 const csv=ownF931ExportControlCsv(r);
 assert.ok(csv.includes('"LO QUE SIPRESS VA A DETERMINAR CON CADA ARCHIVO (antes de subirlo)"'));
 assert.ok(csv.includes('"Jurisdicción 42";"5";"1";"1750010,05";"100000,10";"2184578,04";"205501,11";"234907,67"'));
 assert.ok(csv.includes('"General (no se sube: control)";"7";'));assert.ok(csv.includes('Cantidad de agentes de la planilla = registros de cada archivo; el total general es la suma simple de 42 y 55.'));
 // Sin tope, la imponible 1 de Zárate queda en su total: SIPRESS determinaría más aportes. La planilla lo avisa.
 const uncapped=build(sample(),{layoutId:EXPO});assert.equal(uncapped.scopes.jurisdiction_42.sipress.nonTeacherImponible1,'208457794');assert.ok(BigInt(uncapped.scopes.jurisdiction_42.sipress.aportes)>BigInt(p.aportes));
 assert.equal(build([person('Bloqueada',[{jurisdiction:'42',remuneration:'1.00',facts:null}])],{layoutId:EXPO}).scopes.jurisdiction_42.sipress,null);
});
const fakeCuit=n=>{const body='30'+String(71900000+n*13),r=11-[5,4,3,2,7,6,5,4,3,2].reduce((s,w,i)=>s+w*Number(body[i]),0)%11;return r===10?fakeCuit(n+50):body+(r===11?'0':String(r));};
test('Contratos de Locación: la planilla pegada (CUIT, nombre, pago) se revisa y sale el «Expo» con los códigos fijos de esa nómina',()=>{
 for(const [raw,cents] of [['150000',15000000n],['250.000,50',25000050n],['1234567,8',123456780n],['1234.56',123456n],['$ 1.000',100000n],['0',0n]])assert.equal(contratosAmount(raw),cents,raw);
 for(const raw of ['','abc','1,234.56','12,345','1.23.456','-5','1,2,3'])assert.equal(contratosAmount(raw),null,raw);
 const a=fakeCuit(1),b=fakeCuit(2),c=fakeCuit(3),dashed=b.slice(0,2)+'-'+b.slice(2,10)+'-'+b.slice(10);
 const sheet=['\tFicha de imputación sintética','\tC.U.I.T\tDETALLE\tPAGOS','1\t'+a+'\tZeta Contratada Ñandú\t150000','2\t'+dashed+'\tAlfa, Contratado\t250.000,50','3\t'+c+'\tBeta Contratado Con Un Nombre Muy Largo Que No Entra\t1234,5','\tTotal\t\t401235,00'].join('\r\n');
 const review=parseContratosSheet(sheet);
 assert.deepEqual([review.count,review.totalCents,review.totalText,review.declaredTotalCents,review.totalChecked,review.skippedLines,review.problems.length,review.canExport],[3,40123500n,'401.235,00',40123500n,true,2,0,true]);
 assert.deepEqual(review.rows.map(r=>[r.cuit,r.name,r.cents]),[[a,'ZETA CONTRATADA ÑANDÚ',15000000n],[b,'ALFA, CONTRATADO',25000050n],[c,'BETA CONTRATADO CON UN NOMBRE',123450n]]);
 // Sin revisión, con problemas o sin confirmar el cotejo no hay archivo.
 assert.throws(()=>buildContratosExpo({period:'2026-11',review:{...review},confirmed:true}),/Revisá la planilla/);
 assert.throws(()=>buildContratosExpo({period:'2026-11',review}),/Confirmá que cotejaste/);assert.throws(()=>buildContratosExpo({period:'2026',review,confirmed:true}),/Elegí el período/);
 assert.throws(()=>buildContratosExpo({period:'2026-11',review,confirmed:true,layoutId:F931_GRH_LAYOUT_ID}),/sólo sale con el diseño «Expo»/);
 const out=buildContratosExpo({period:'2026-11',review,confirmed:true}),l=lines(out.bytes);
 assert.equal(out.fileName,'F.931 CONTRATOS DE LOCACION EXPO 11.2026.TXT');assert.equal(out.recordCount,3);assert.equal(out.bytes.length,3*465);assert.equal(out.sipressRemunerativoText,'401.235,00');
 assert.deepEqual(l.map(x=>field(x,2).trimEnd()),['ALFA, CONTRATADO','BETA CONTRATADO CON UN NOMBRE','ZETA CONTRATADA ÑANDÚ']);
 assert.deepEqual(F931_CONTRATOS_FIXED,{3:'F',4:'00',5:'01',6:'01',7:'913',10:'008',27:'3',43:'F'});
 for(const x of l){assert.equal(x.length,463);
  // Códigos fijos decodificados del «Expo Contratos» con acuse de agosto de 2026.
  assert.deepEqual([3,4,5,6,7,8,9,10,11,12,24,25,27,29,30,31,32,33,34,35,41,43,45,50,56,57].map(n=>field(x,n)),['F','00','01','01','913','49','00,00','008','000000','00','00','F','3','1','01','01','01','00','01','00','000000030','F','0','000','000','F']);
  assert.equal(field(x,20),'Mendoza'.padEnd(50,' '));
  for(const n of [14,21,22,36])assert.equal(field(x,n),field(x,13),'campo '+n);
  for(const n of [42,54])assert.equal(field(x,n),'000000000,01','campo '+n);
  for(const n of [15,16,17,18,19,23,26,28,37,38,39,40,44,46,47,48,49,51,52,53,55])assert.match(field(x,n),/^0+,00$/,'campo '+n);}
 assert.equal(field(l[0],1),b);assert.equal(field(l[0],13),'000250000,50');assert.equal(field(l[1],13),'000001234,50');
 assert.deepEqual(formatF931File(parseF931File(out.bytes,EXPO),EXPO),out.bytes);
 // Lo que la carga manual de agosto dejó pasar se frena acá: CUIT con dígito mal, repetidos, importes ilegibles, total que no cierra.
 const bad=parseContratosSheet([a.slice(0,10)+((Number(a[10])+1)%10)+'\tDígito Mal\t100',b+'\tRepetido Uno\t100',b+'\tRepetido Dos\t100',c+'\t\t100',c+'\tSin Importe\tcien',c+'\tEn Cero\t0',c+'\tDos Importes\t10\t20','12345678\tSin Cuit\t50'].join('\n'));
 assert.equal(bad.canExport,false);assert.equal(bad.count,1);
 assert.deepEqual(bad.problems.map(p=>[p.line,p.message.split('.')[0].slice(0,34)]),[[1,'El CUIT de la fila no pasa el cont'],[3,'El mismo CUIT ya está en la fila 2'],[4,'Falta el nombre, o tiene caractere'],[5,'El pago de la fila no es un import'],[6,'El pago de la fila es cero: un con'],[7,'El pago de la fila no es un import'],[8,'No se encontró un CUIT de 11 dígit']]);
 assert.throws(()=>buildContratosExpo({period:'2026-11',review:bad,confirmed:true}),/7 filas por corregir/);
 const mismatch=parseContratosSheet(a+';Uno;100\nTotal;;250');assert.equal(mismatch.canExport,false);assert.match(mismatch.problems[0].message,/suma de los pagos leídos \(100,00\) no coincide con la fila «Total» de la planilla \(250,00\)/);
 const noTotal=parseContratosSheet(a+';Uno;100');assert.equal(noTotal.canExport,true);assert.equal(noTotal.declaredTotalCents,null);assert.equal(noTotal.totalChecked,false);
 assert.throws(()=>parseContratosSheet('  '),/Pegá la planilla/);assert.equal(parseContratosSheet('C.U.I.T\tDETALLE\tPAGOS').canExport,false);
});
test('la exportación exige las mismas fuentes que la revisión en pantalla y lee de a una',async()=>{
 const f=await sources(),order=[];let running=0,max=0;
 const slow=name=>async q=>{order.push(name);running++;max=Math.max(max,running);await new Promise(r=>setTimeout(r,5));running--;return name==='identity'?(assert.deepEqual(q,{period:f.params.period,types:f.params.types.join(',')}),structuredClone(f.art)):structuredClone(f.census);};
 const steps=[];
 const r=await loadOwnF931Export(f.prep,{readIdentity:slow('identity'),readFiscal:slow('fiscal'),session:async()=>{order.push('session');},progress:t=>steps.push(t),layoutId:F931_GRH_LAYOUT_ID});
 assert.deepEqual(order,['session','identity','fiscal','session']);assert.equal(max,1);assert.equal(steps.length,3);assert.equal(r.scopes.general.recordCount,6);assert.equal(trustedOwnF931Export(r),r);
 const changed=structuredClone(f.census);changed.rows[0].configuration.definition.fields[4]='5';changed.stateVersion=await fiscalFactsHash(changed.rows);
 await assert.rejects(()=>loadOwnF931Export(f.prep,{readIdentity:async()=>structuredClone(f.art),readFiscal:async()=>changed,session:async()=>{},layoutId:F931_GRH_LAYOUT_ID}),/datos fiscales cambiaron/);
 const other=ownArtFixture(5);await assert.rejects(()=>loadOwnF931Export(f.prep,{readIdentity:async()=>other,readFiscal:async()=>structuredClone(f.census),session:async()=>{},layoutId:F931_GRH_LAYOUT_ID}),/cierres cambiaron/);
 await assert.rejects(()=>loadOwnF931Export(structuredClone(f.prep),{readIdentity:async()=>f.art,readFiscal:async()=>f.census,session:async()=>{},layoutId:F931_GRH_LAYOUT_ID}));
 let valid=true;await assert.rejects(()=>loadOwnF931Export(f.prep,{readIdentity:async()=>{valid=false;return structuredClone(f.art);},readFiscal:async()=>{throw Error('no debe leerse');},session:async()=>{},valid:()=>valid,layoutId:F931_GRH_LAYOUT_ID}),{name:'AbortError'});
 const noFiscal=await prepareOwnF931(f.params,f.report.details,f.report.receipts);await assert.rejects(()=>loadOwnF931Export(noFiscal,{readIdentity:async()=>f.art,readFiscal:async()=>f.census,session:async()=>{},layoutId:F931_GRH_LAYOUT_ID}),/no consultó los datos fiscales/);
});
test('sin datos fiscales cargados la exportación queda bloqueada legajo por legajo, no en cero',async()=>{
 const f=await sources(4,{facts:false}),r=buildOwnF931Export({...await ownF931ExportInput(f.prep,structuredClone(f.art),structuredClone(f.census)),layoutId:F931_GRH_LAYOUT_ID});
 assert.equal(r.blockers.length,4);assert.equal(r.blockedPeople,4);assert.ok(Object.values(r.scopes).every(s=>s.bytes===null&&!s.ready));
});
test('el buscador del menú lleva a Preparación F.931 con las palabras del trámite',()=>{
 for(const query of ['casa de gobierno','tribunal','Tribunal de Cuentas','sicoss','exportar 931','931','expo 931','sipress','contaduría general','contratos de locación'])assert.equal(menuShortcuts(query)[0]?.href,'/nomina#f931','«'+query+'»');
 assert.equal(menuShortcuts('banco')[0].href,'/nomina#banco');assert.equal(menuShortcuts('mutual')[0].href,'/nomina#archivos-entidades');assert.equal(menuShortcuts('archivo mutual')[0].href,'/nomina#archivos-entidades');
});
test('el contrato y el precontrol físico dicen la verdad: qué está resuelto en Preparación F.931 y qué sigue pendiente',async()=>{
 const fs=await import('node:fs'),{PAYROLL_F931_OBSERVED_PROFILE}=await import('../assets/payroll-f931-prevalidator.js'),{PAYROLL_F931_REQUIREMENT_LABELS}=await import('../assets/payroll-f931-workbench.js');
 const contract=JSON.parse(fs.readFileSync(new URL('../contracts/payroll-f931-evidence.v1.json',import.meta.url),'utf8')),elsewhere=contract.decodedElsewhere,status=elsewhere.requirementStatus;
 assert.deepEqual(elsewhere.layoutIds,Object.keys(F931_EXPORT_LAYOUTS));assert.deepEqual(Object.keys(status),[...PAYROLL_F931_OBSERVED_PROFILE.unknownRequirements]);
 for(const file of [elsewhere.layoutRegistry,elsewhere.generator,elsewhere.documentation])assert.ok(fs.existsSync(new URL('../'+file,import.meta.url)),file);
 for(const [key,value] of Object.entries(status)){const label=PAYROLL_F931_REQUIREMENT_LABELS[key];
  if(value.startsWith('resolved'))assert.match(label,/^Resuelto en Preparación F\.931/,key);else if(value==='partial')assert.match(label,/^Parcial:/,key);else assert.match(label,/^Pendiente:/,key);}
 assert.match(elsewhere.submission,/no presenta el F\.931 ante ARCA: sube tres nóminas .* a SIPRESS, la web de la Contaduría General de la Provincia/);assert.equal(contract.generationAllowed,false);
 const page=fs.readFileSync(new URL('../reportes-rrhh.html',import.meta.url),'utf8');assert.doesNotMatch(page,/Qué falta para homologar|bloqueadas hasta homologación\.<\/span>/);assert.match(page,/Preparación F\.931/);
});

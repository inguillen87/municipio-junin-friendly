// Datos exclusivamente inventados: CUIL generados con dígito verificador a partir de DNI ficticios 99.xxx.xxx.
import test from 'node:test';
import assert from 'node:assert/strict';
import {F931_FIELDS} from '../assets/own-f931-contract.js';
import {F931_EXPORT_LAYOUTS,F931_GRH_LAYOUT_ID,F931_GRH_FIELDS,F931_GRH_ACTIVITY_PROFILES,F931_GRH_ACTIVITY_BY_AGREEMENT,F931_GRH_ZONE_TEXT,f931ExportLayout,f931DefaultLayoutId,f931LayoutDiff,f931MoneyText,encodeCp1252,decodeCp1252,parseF931Record,formatF931Record,parseF931File,formatF931File} from '../assets/own-f931-export-layout.js';
import {buildOwnF931Export,ownF931ExportControlCsv,ownF931ExportInput,ownF931FiscalValue,ownF931Name,trustedOwnF931Export,OWN_F931_EXPORT_LABEL,OWN_F931_SAC_RULE} from '../assets/own-f931-export-model.js';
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
test('el diseño sugerido sigue la regla de diciembre de 2026: por período devengado o por fecha de presentación',()=>{
 assert.equal(f931DefaultLayoutId({period:'2026-11',presentationDate:'2026-11-30'}),F931_GRH_LAYOUT_ID);
 assert.equal(f931DefaultLayoutId({period:'2026-11',presentationDate:'2026-12-01'}),OFFICIAL);
 assert.equal(f931DefaultLayoutId({period:'2026-12',presentationDate:'2026-11-30'}),OFFICIAL);
 assert.equal(f931DefaultLayoutId({period:'2026-08',presentationDate:'2026-09-10'}),F931_GRH_LAYOUT_ID);
 assert.deepEqual(Object.keys(F931_EXPORT_LAYOUTS),['grh-463.2026-08','aplicativo-463.2026-08','sicoss-499.v47-5','aplicativo-499.v47-5']);
 assert.deepEqual(Object.values(F931_EXPORT_LAYOUTS).map(l=>[l.recordWidth,l.amountForm,l.status,l.capsImponible1]),[[463,'point','observed',false],[463,'comma','observed',true],[499,'point','manual_only',false],[499,'comma','manual_only',true]]);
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
 const r=build(sample());assert.deepEqual(r.blockers,[]);assert.equal(r.label,OWN_F931_EXPORT_LABEL);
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
 assert.deepEqual(ok.blockers,[]);assert.equal(ok.recordWidth,499);assert.match(ok.label,/manual oficial V47\.5.*sin comparar con un archivo aceptado.*No es una presentación ante ARCA/);assert.match(ok.label,/manual oficial V47.5.*sin comparar con un archivo aceptado.*No es una presentación ante ARCA/);assert.equal(ok.layoutStatus,'manual_only');assert.deepEqual(ok.confirmedDecisions,[58,59,60]);
 for(const scope of Object.keys(ok.scopes)){const wide=lines(ok.scopes[scope].bytes),narrow=lines(old.scopes[scope].bytes);assert.equal(ok.scopes[scope].bytes.length,wide.length*501);
  for(const [i,l] of wide.entries()){assert.equal(l.length,499);assert.equal(l.slice(0,463),narrow[i]);assert.equal(l.slice(463),'000000000.00'.repeat(3));}
  assert.deepEqual(formatF931File(parseF931File(ok.scopes[scope].bytes,OFFICIAL),OFFICIAL),ok.scopes[scope].bytes);}
 assert.throws(()=>parseF931File(ok.scopes.general.bytes),/múltiplo de 465/);
});
test('diseño «Expo» (aplicativo): mismos datos y posiciones, coma decimal en todos los importes y marcas T/F',()=>{
 const people=sample(),grh=build(people),expo=build(people,{layoutId:EXPO});assert.deepEqual(expo.blockers,[]);
 assert.equal(expo.scopes.jurisdiction_42.fileName,'F.931 JUR.42 EXPO 11.2026.TXT');assert.match(expo.label,/«Expo» enviados en agosto de 2026.*No es una presentación ante ARCA/);
 for(const scope of Object.keys(expo.scopes)){const a=lines(grh.scopes[scope].bytes),b=lines(expo.scopes[scope].bytes);assert.equal(a.length,b.length);
  for(const [i,l] of b.entries()){assert.equal(l.length,463);assert.ok(!l.includes('.'));
   for(const n of [1,2,4,5,6,7,8,10,11,12,24,27,29,30,31,41,45,50,56])assert.equal(field(l,n),field(a[i],n),'campo '+n);
   assert.equal(field(l,3),field(a[i],3)==='1'?'T':'F');assert.equal(field(l,9),'00,00');assert.equal(field(l,20),'Mendoza'.padEnd(50,' '));assert.equal(field(l,25)+field(l,43)+field(l,57),'FTF');assert.equal(field(l,32)+field(l,33)+field(l,34)+field(l,35),'01000100');
   for(const f of F931_GRH_FIELDS.filter(f=>f.kind==='money')){const mine=field(l,f.number),theirs=field(a[i],f.number);assert.match(mine,f.width===12?/^\d{9},\d{2}$/:/^\d{6},\d{2}$/,'campo '+f.number);assert.equal(BigInt(mine.replace(',','')),/^[ 0]+$/.test(theirs)?0n:BigInt(theirs.replace('.','')),'campo '+f.number);}}
  assert.deepEqual(formatF931File(parseF931File(expo.scopes[scope].bytes,EXPO),EXPO),expo.scopes[scope].bytes);
  assert.throws(()=>parseF931File(expo.scopes[scope].bytes),/Registro 1: Campo 3/);assert.throws(()=>parseF931File(grh.scopes[scope].bytes,EXPO),/Registro 1: Campo 3/);}
 const diff=f931LayoutDiff(F931_GRH_LAYOUT_ID,EXPO);assert.deepEqual([diff.widthFrom,diff.widthTo,diff.added.length,diff.removed.length],[463,463,0,0]);
 assert.deepEqual(diff.changed.map(c=>c.number),[3,9,15,16,17,18,19,20,25,26,28,32,33,34,35,38,39,40,43,46,47,51,52,53,55,57,13,36,37].sort((x,y)=>x-y));
 const wide=buildOwnF931Export({layoutId:EXPO_OFFICIAL,period:'2026-12',types:['monthly'],participations:people.flat().map(x=>x.part),fiscal:new Map(people.flat().map(x=>[x.part.contractId,x.facts])),confirmedDecisions:[58,59,60]});
 for(const [i,l] of lines(wide.scopes.general.bytes).entries()){assert.equal(l.slice(0,463),lines(expo.scopes.general.bytes)[i]);assert.equal(l.slice(463),'000000000,00'.repeat(3));}
 assert.ok(ownF931ExportControlCsv(expo).includes('importes con coma decimal'));assert.ok(ownF931ExportControlCsv(expo).includes('"Registros con remuneración cero";"General: 2 · Jurisdicción 42: 1 · Jurisdicción 55: 1.'));
});
test('tope de la imponible 1: sólo en los diseños del aplicativo, sólo si se informa, y sólo baja la imponible 1 de no docentes',()=>{
 const people=sample(),capped=build(people,{layoutId:EXPO,imponible1Cap:'900000.00'}),l=lines(capped.scopes.jurisdiction_42.bytes),by=n=>l.find(x=>field(x,2).startsWith(n));
 assert.equal(field(by('ZÁRATE'),14),'000900000,00');assert.equal(field(by('ZÁRATE'),13),'001234567,89');for(const n of [21,22,23,42,48,54])assert.equal(field(by('ZÁRATE'),n),'001234567,89');
 assert.equal(field(by('ÁLVAREZ'),14),'000850000,00');assert.deepEqual(capped.cappedRecords,{general:1,jurisdiction_42:1,jurisdiction_55:0});assert.equal(capped.imponible1Cap,'900000,00');
 assert.ok(ownF931ExportControlCsv(capped).includes('Imponible 1 con tope de 900000,00 informado por quien descargó. Registros alcanzados: General: 1 · Jurisdicción 42: 1 · Jurisdicción 55: 0.'));
 assert.equal(build(people,{layoutId:EXPO}).imponible1Cap,null);assert.ok(ownF931ExportControlCsv(build(people,{layoutId:EXPO})).includes('si corresponde, informalo'));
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
 assert.ok(csv.startsWith('﻿"PLANILLA DE CONTROL · '+OWN_F931_EXPORT_LABEL));assert.ok(csv.endsWith('\r\n'));assert.equal(OWN_F931_EXPORT_LABEL,'Archivo de exportación para Casa de Gobierno / Tribunal de Cuentas (mismo diseño que GRH). No es una presentación ante ARCA.');
 assert.ok(csv.includes('"General";"F.931 GENERAL 11.2026.TXT";"7";"7";"Listo";"'+'ab'.repeat(32)+'"'));assert.ok(csv.includes('"Jurisdicción 55";"F.931 JUR.55 11.2026.TXT";"3";"3";"Listo"'));
 assert.equal((csv.match(/\r\n"\d+";"/g)??[]).length,57);
 const row13=csv.split('\r\n').find(l=>l.startsWith('"13";'));assert.ok(row13.includes('"2896923,91";"5"'));assert.ok(row13.includes('"Cierres propios del período"'));
 const row7=csv.split('\r\n').find(l=>l.startsWith('"7";'));assert.ok(row7.includes('«019» × 4 · «076» × 3'));assert.ok(row7.includes('"Convenio conservado en el cierre"'));
 assert.ok(csv.split('\r\n').find(l=>l.startsWith('"5";')).includes('Constante: GRH escribía siempre este valor'));
 assert.ok(csv.includes('No se aplican topes'));assert.ok(csv.includes('Conceptos '+OWN_F931_SAC_RULE.conceptCodes.join(' y ')));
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
 for(const query of ['casa de gobierno','tribunal','Tribunal de Cuentas','sicoss','exportar 931','931','expo 931'])assert.equal(menuShortcuts(query)[0]?.href,'/nomina#f931','«'+query+'»');
 assert.equal(menuShortcuts('banco')[0].href,'/nomina#banco');assert.equal(menuShortcuts('mutual')[0].href,'/nomina#archivos-entidades');assert.equal(menuShortcuts('archivo mutual')[0].href,'/nomina#archivos-entidades');
});
test('el contrato y el precontrol físico dicen la verdad: qué está resuelto en Preparación F.931 y qué sigue pendiente',async()=>{
 const fs=await import('node:fs'),{PAYROLL_F931_OBSERVED_PROFILE}=await import('../assets/payroll-f931-prevalidator.js'),{PAYROLL_F931_REQUIREMENT_LABELS}=await import('../assets/payroll-f931-workbench.js');
 const contract=JSON.parse(fs.readFileSync(new URL('../contracts/payroll-f931-evidence.v1.json',import.meta.url),'utf8')),elsewhere=contract.decodedElsewhere,status=elsewhere.requirementStatus;
 assert.deepEqual(elsewhere.layoutIds,Object.keys(F931_EXPORT_LAYOUTS));assert.deepEqual(Object.keys(status),[...PAYROLL_F931_OBSERVED_PROFILE.unknownRequirements]);
 for(const file of [elsewhere.layoutRegistry,elsewhere.generator,elsewhere.documentation])assert.ok(fs.existsSync(new URL('../'+file,import.meta.url)),file);
 for(const [key,value] of Object.entries(status)){const label=PAYROLL_F931_REQUIREMENT_LABELS[key];
  if(value.startsWith('resolved'))assert.match(label,/^Resuelto en Preparación F\.931/,key);else if(value==='partial')assert.match(label,/^Parcial:/,key);else assert.match(label,/^Pendiente:/,key);}
 assert.match(elsewhere.submission,/no presenta/);assert.equal(contract.generationAllowed,false);
 const page=fs.readFileSync(new URL('../reportes-rrhh.html',import.meta.url),'utf8');assert.doesNotMatch(page,/Qué falta para homologar|bloqueadas hasta homologación\.<\/span>/);assert.match(page,/Preparación F\.931/);
});

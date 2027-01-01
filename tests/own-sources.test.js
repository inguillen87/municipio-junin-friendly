// Fuentes propias con corte explícito (315). Sólo datos SINTÉTICOS.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {Readable} from 'node:stream';
import {ownSourceQuery,ownSourceDeclare,periodLabel,periodLongLabel,dayLabel,countLabel,valueText,cutoverText,blocksOf,monthlyRows,defaultRange,currentPeriod,addMonths,instantLabel,
 OWN_SOURCE_SCREENS,OWN_SOURCE_DECLARE,parsePeriod,OWN_SOURCE_LABEL,ARCHIVE_SOURCE_LABEL,NO_DATA,NO_ARCHIVE_DATA} from '../assets/own-sources-model.js';
import {createOwnSourcesHandler} from '../api/internal-own-sources.js';
import {ownSourceError,ownSourceOperation} from '../lib/internal-own-sources.js';

test('consultas: rangos de 1 a 36 meses, año de 4 cifras y nada ambiguo',()=>{
 assert.deepEqual(ownSourceQuery({resource:'structure',from:'2026-01',to:'2026-12',year:'2026'}),['structure',{from:'2026-01',to:'2026-12',year:2026}]);
 assert.deepEqual(ownSourceQuery({resource:'absence',from:'2024-01',to:'2026-12'}),['absence',{from:'2024-01',to:'2026-12'}]);
 assert.deepEqual(ownSourceQuery({resource:'leave',year:'2026'}),['leave',{year:2026}]);
 assert.deepEqual(ownSourceQuery({resource:'roster'}),['roster',{}]);
 assert.deepEqual(ownSourceQuery({resource:'cutover',screen:'absence'}),['cutover',{screen:'absence'}]);
 for(const bad of [{resource:'absence',from:'2023-12',to:'2026-12'},{resource:'absence',from:'2026-02',to:'2026-01'},{resource:'absence',from:'2026-13',to:'2026-12'},{resource:'structure',from:'2026-01',to:'2026-02'},
  {resource:'leave',year:'26'},{resource:'roster',extra:'1'},{resource:'cutover',screen:'payroll'},{resource:'grh'},{resource:'leave',year:['2026']}])assert.throws(()=>ownSourceQuery(bad),/Consulta inválida/,JSON.stringify(bad));
});
test('declaración del corte: primer día de un mes, motivo acotado y clave de idempotencia',()=>{
 const key='5d2c8f0e-4b7a-4c1d-9e3f-0a1b2c3d4e5f';
 assert.deepEqual(ownSourceDeclare({cutoverOn:'2026-07-01',reason:'Inicio de la nómina propia',requestKey:key}),{cutoverOn:'2026-07-01',reason:'Inicio de la nómina propia',requestKey:key});
 for(const bad of [{cutoverOn:'2026-07-15',reason:'Inicio de la nómina propia',requestKey:key},{cutoverOn:'2026-02-30',reason:'Inicio de la nómina propia',requestKey:key},{cutoverOn:'2026-07-01',reason:'corto',requestKey:key},
  {cutoverOn:'2026-07-01',reason:'Motivo con <b>marca</b>',requestKey:key},{cutoverOn:'2026-07-01',reason:'Inicio de la nómina propia',requestKey:'x'},{cutoverOn:'2026-07-01',reason:'Inicio de la nómina propia'}])
  assert.throws(()=>ownSourceDeclare(bad),e=>e.code==='OWN_SOURCE_INPUT_INVALID',JSON.stringify(bad));
});
test('etiquetas es-AR: meses mm/aaaa, días dd/mm/aaaa, miles con punto y hora de Mendoza',()=>{
 assert.equal(parsePeriod('7/2008'),'2008-07');assert.equal(parsePeriod(' 12/2026 '),'2026-12');assert.equal(parsePeriod('2026-01'),'2026-01');assert.equal(parsePeriod('13/2026'),'');assert.equal(parsePeriod('July 2026'),'');
 assert.equal(periodLabel('2008-03'),'03/2008');assert.equal(periodLongLabel('2026-07'),'julio de 2026');assert.equal(dayLabel('2026-07-01'),'01/07/2026');
 assert.equal(countLabel(1234567),'1.234.567');assert.equal(countLabel('12.5'),'12,5');assert.equal(countLabel(0),'0');
 assert.equal(instantLabel('2026-12-03T03:30:00Z'),'03/12/2026, 00:30');
 assert.equal(currentPeriod(new Date('2027-01-01T02:00:00Z')),'2026-12','la fecha municipal es la de Mendoza');
 assert.deepEqual(defaultRange(new Date('2026-12-03T15:00:00Z')),{from:'2026-01',to:'2026-12'});assert.equal(addMonths('2026-01',-1),'2025-12');
});
test('lo que falta nunca se muestra como cero',()=>{
 assert.equal(countLabel(null),null);assert.equal(valueText(null),NO_DATA);assert.equal(valueText(undefined),NO_DATA);assert.equal(valueText(null,NO_ARCHIVE_DATA),NO_ARCHIVE_DATA);
 const rows=monthlyRows({frame:{},archive:{source:'grh_archive',monthly:[{period:'2008-01',legajos:null,byArea:[]}]},own:{source:'municontrol',monthly:[{period:'2008-07',active:5,assigned:null}]}},'structure');
 assert.deepEqual(rows.map(r=>[r.period,r.source,r.values[0]]),[['2008-01',ARCHIVE_SOURCE_LABEL,NO_ARCHIVE_DATA],['2008-07',OWN_SOURCE_LABEL,'5']]);
 assert.match(rows[1].values[1],/^Sin datos propios todavía/);
 const abs=monthlyRows({archive:{monthly:[{period:'2008-06',legajos:30}]},own:{monthly:[{period:'2008-08',leaves:null,timeExceptions:null}]}},'absence');
 assert.equal(abs[0].values[0],'No está en el archivo de GRH');assert.match(abs[1].values[0],/^Sin datos propios todavía/);assert.match(abs[1].values[1],/^Sin datos propios todavía/);
 assert.ok(abs.every(r=>r.values.every(v=>v!=='0')));
});
test('procedencia: el archivo va antes y marcado; si un bloque declara otra fuente, se rechaza',()=>{
 const b=blocksOf({frame:{archivePeriods:['2008-06'],ownPeriods:['2008-07']},archive:{source:'grh_archive'},own:{source:'municontrol'}});
 assert.deepEqual(b.map(x=>[x.source,x.label,x.periods]),[['grh_archive',ARCHIVE_SOURCE_LABEL,['2008-06']],['municontrol',OWN_SOURCE_LABEL,['2008-07']]]);
 assert.throws(()=>blocksOf({archive:{source:'municontrol'}}),/PROVENANCE_MISMATCH/);
 assert.match(cutoverText({cutover:null}),/^Sin corte declarado/);
 assert.equal(cutoverText({cutover:{cutoverOn:'2026-07-01',period:'2026-07'}}),'Corte: 01/07/2026. Antes de julio de 2026 → Fuente: GRH (histórico); desde julio de 2026 → Fuente: MuniControl.');
});
function fakeRes(){return {statusCode:0,headers:{},body:null,setHeader(k,v){this.headers[k]=v;},status(c){this.statusCode=c;return this;},json(b){this.body=b;return this;}};}
const U='70000000-0000-4000-8000-000000000001',principal=caps=>({tenant:{source:'membership',id:U,membershipId:U,effectiveCapabilities:caps},user:{email:'lectora@sintetico.invalid'}});
const deps=(caps,calls,extra={})=>({env:{INTERNAL_APP_ORIGIN:'https://municipio.invalid'},requireAccess:async(req,res,o)=>{calls.push(['access',o]);return {mode:'managed',principal:principal(caps)};},getSql:async()=>({}),
 sessionFor:()=>({id:U,email:'lectora@sintetico.invalid',version:1,releaseSha:'a'.repeat(40)}),operate:async(sql,p,s,op,input)=>{calls.push([op,input]);return {version:op};},...extra});
test('API: cada pantalla pide su permiso, no exige lote GRH y lee sólo funciones propias',async()=>{
 for(const [resource,query] of [['structure','&from=2026-01&to=2026-12&year=2026'],['absence','&from=2026-01&to=2026-12'],['leave','&year=2026'],['roster','']]){
  const calls=[];const res=fakeRes();const url='/api/internal-own-sources?resource='+resource+query;const q=Object.fromEntries(new URL(url,'http://x').searchParams);
  await createOwnSourcesHandler(deps([...OWN_SOURCE_SCREENS[resource]],calls))({method:'GET',query:q,url,headers:{}},res);
  assert.equal(res.statusCode,200,JSON.stringify(res.body));assert.deepEqual(calls[0][1].requiredCapabilities,[...OWN_SOURCE_SCREENS[resource]]);assert.equal(calls[1][0],resource);
  const denied=fakeRes();await createOwnSourcesHandler(deps([],[]))({method:'GET',query:q,url,headers:{}},denied);assert.equal(denied.statusCode,403);
 }
 const amb=fakeRes();await createOwnSourcesHandler(deps(['workforce.employee.read'],[]))({method:'GET',query:{resource:'roster'},url:'/api/internal-own-sources?resource=roster&resource=roster',headers:{}},amb);assert.equal(amb.statusCode,400);
 const sqlCalls=[];const sql={query:async(q,v)=>{sqlCalls.push(q);return [{result:{ok:true}}];}};
 const p=principal([]),s={id:U,email:'lectora@sintetico.invalid',version:1,releaseSha:'a'.repeat(40)};
 for(const [op,input] of [['structure',{from:'2026-01',to:'2026-12',year:2026}],['absence',{from:'2026-01',to:'2026-12'}],['leave',{year:2026}],['roster',{}],['cutover',{screen:'leave'}],['declare',{cutoverOn:'2026-07-01',reason:'Inicio de la nómina propia',requestKey:U}]])await ownSourceOperation(sql,p,s,op,input);
 assert.equal(sqlCalls.length,6);for(const q of sqlCalls){assert.match(q,/^SELECT public\.own_source_[a-z_]+_v1\(/);assert.doesNotMatch(q,/grh_effective|source_batch/);}
});
test('API: declarar el corte exige cerrar liquidaciones propias y un formulario exacto',async()=>{
 const post=async(caps,body)=>{const raw=Buffer.from(JSON.stringify(body));const req=Readable.from([raw]);Object.assign(req,{method:'POST',query:{},url:'/api/internal-own-sources',headers:{origin:'https://municipio.invalid','content-type':'application/json','content-length':String(raw.length)}});
  const calls=[];const r=fakeRes();await createOwnSourcesHandler(deps(caps,calls))(req,r);return [r,calls];};
 const body={cutoverOn:'2026-07-01',reason:'Inicio de la nómina propia',requestKey:'5d2c8f0e-4b7a-4c1d-9e3f-0a1b2c3d4e5f'};
 const [denied]=await post(['workforce.structure.read'],body);assert.equal(denied.statusCode,403);
 const [ok,calls]=await post([...OWN_SOURCE_DECLARE],body);assert.equal(ok.statusCode,201);assert.deepEqual(calls.at(-1),['declare',body]);
 const [bad]=await post([...OWN_SOURCE_DECLARE],{...body,cutoverOn:'2026-07-02'});assert.equal(bad.statusCode,422);assert.match(bad.body.error,/primer día de un mes/);
});
test('errores: sin la migración se dice que falta instalarla; los de la base llegan con su texto',()=>{
 assert.equal(ownSourceError(Object.assign(Error('function public.own_source_structure_v1(jsonb, text, text, integer) does not exist'),{code:'42883'})).status,503);
 assert.match(ownSourceError(Object.assign(Error('x'),{code:'42883'})).message,/migración 315/);
 assert.equal(ownSourceError(Error('OWN_SOURCE_FORBIDDEN')).status,403);assert.equal(ownSourceError(Error('OWN_SOURCE_RANGE_INVALID')).status,422);
 assert.equal(ownSourceError(Error('OWN_SOURCE_IDEMPOTENCY_REUSE')).status,409);assert.equal(ownSourceError(Error('algo raro')).code,'OWN_SOURCE_UNAVAILABLE');
});
test('migración 315: guarda, sin transacción propia, sin vistas de GRH en vivo, procedencia y registrada en la composición',()=>{
 const sql=fs.readFileSync('scripts/migrations/315-own-sources-cutover.sql','utf8');const code=sql.replace(/--[^\n]*/g,'');
 assert.match(sql,/RAISE EXCEPTION 'M315_ALREADY_INSTALLED'/);assert.doesNotMatch(sql,/^\s*(BEGIN|COMMIT)\s*;/mi);
 assert.doesNotMatch(code,/grh_effective|source_import_batch|legacy_import_run/,'no lee GRH en vivo');
 assert.match(code,/BEFORE UPDATE OR DELETE ON public\.own_source_cutover_event/);assert.match(code,/BEFORE TRUNCATE ON public\.own_source_cutover_event/);
 assert.ok(code.includes("'label','Fuente: GRH (histórico)'")&&code.includes("'label','Fuente: MuniControl'"),'cada bloque con su procedencia');
 assert.ok((code.match(/Sin datos propios todavía: cargá/g)??[]).length>=6,'lo que falta se dice');
 for(const f of ['structure_v1(jsonb,text,text,integer)','absence_v1(jsonb,text,text)','leave_v1(jsonb,integer)','last_close_v1(jsonb)','roster_status_v1(jsonb)','cutover_status_v1(jsonb,text)','cutover_declare_v1(jsonb,date,text,uuid)'])assert.ok(sql.includes("'public.own_source_"+f+"'"),f);
 const comp=fs.readFileSync('tests/install-composition.test.js','utf8');assert.equal(comp.split("'scripts/migrations/315-own-sources-cutover.sql'").length-1,2);
 const v=JSON.parse(fs.readFileSync('vercel.json','utf8'));assert.ok(v.functions['api/internal-own-sources.js']);
 for(const [page,screen] of [['estructura.html','structure'],['ausentismo-control.html','absence'],['licencias-control.html','leave'],['internal-dashboard.html','roster']]){
  const html=fs.readFileSync(page,'utf8');assert.ok(html.includes('data-own-source="'+screen+'"'),page);assert.ok(html.includes('assets/own-sources-panel.js'),page);
 }
 // Ausentismo: el panel propio queda FUERA del <main> que se oculta cuando GRH no responde.
 const a=fs.readFileSync('ausentismo-control.html','utf8');assert.ok(a.indexOf('data-own-source="absence"')<a.indexOf('<main id="mainContent" hidden>'));
});

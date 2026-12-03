// «Archivo histórico de GRH» (migración 314): armado determinístico por partes, formatos es-AR, API y migración.
// Sólo datos SINTÉTICOS (tests/fixtures/grh-archive-synthetic.js).
import assert from 'node:assert/strict';import test from 'node:test';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import zlib from 'node:zlib';import crypto from 'node:crypto';import {Readable} from 'node:stream';
import {GrhSqlDumpReader,GrhArchiveBuilder,grhArchiveStartBody,manifestLines,receiptSections,moneyLabel,centsLabel,quantityLabel,periodLabel,parsePeriod,dayLabel,instantLabel,runTypeLabel,isDay,GRH_ARCHIVE_IMPORT,GRH_ARCHIVE_REVIEW,GRH_ARCHIVE_READ} from '../assets/grh-archive-model.js';
import {syntheticDump} from './fixtures/grh-archive-synthetic.js';
import {buildImport} from '../scripts/grh-archive-import.mjs';
import {createGrhArchiveHandler,grhArchiveQuery,grhArchiveCommand} from '../api/internal-grh-archive.js';
import {grhArchiveError} from '../lib/internal-grh-archive.js';
const sha=t=>crypto.createHash('sha256').update(t,'utf8').digest('hex');
const SOURCE={sha256:'a'.repeat(64),name:'grh_sintetico.sql.gz',kind:'sql_gz',completedOn:'2026-11-29',database:'grh_sintetica'};
async function build(text,{step=4096,emit=null,...opts}={}){const parts=[];const b=new GrhArchiveBuilder({sha256:sha,emit:emit??(async(seq,kind,rows,data,h)=>{parts.push({seq,kind,rows,data,h});}),...opts});const r=new GrhSqlDumpReader((t,x)=>b.row(t,x));for(let i=0;i<text.length;i+=step){r.push(text.slice(i,i+step));await b.drain();}r.finish();return {body:await b.finish({source:SOURCE}),parts};}

test('el armado cuenta recibos, líneas, legajos, meses e importes exactos del respaldo sintético',async()=>{
 const {text,expected}=syntheticDump();const {body,parts}=await build(text,{partMaxReceipts:5});const m=body.manifest;
 for(const k of ['receipts','lines','amountCents','legajos','months','employees','history','runs','concepts','firstPeriod','lastPeriod'])assert.equal(String(m[k]),String(expected[k]),k);
 assert.equal(m.anomalousPeriods,4,'el año «14» de GRH se conserva y se cuenta como anómalo');assert.equal(m.regularFirstPeriod,'2008-03');assert.equal(m.regularLastPeriod,'2008-06');
 assert.deepEqual(m.parts.map(p=>p[0]+':'+p[1]),['receipts:5','receipts:5','receipts:5','receipts:1','employees:5','history:2']);
 assert.deepEqual(parts.map(p=>p.h),m.parts.map(p=>p[2]),'cada parte emitida tiene la huella que declara el manifiesto');
 for(const p of parts)assert.equal(sha(p.data),p.h);
 const first=JSON.parse(parts[0].data)[0];assert.deepEqual(first.slice(0,9),['1001','2008','3','M','2008-03-31','1','42','17','3']);assert.deepEqual(first[9][0],['100','30.00','1000.30']);
 const emp=parts.find(p=>p.kind==='employees');const people=JSON.parse(emp.data);assert.equal(people[2][1].name,"PERSONA L'ESCAPE \\ SINTETICA",'escapes del volcado');assert.equal(people[1][1].exitDate,'2015-12-31');
 assert.equal(body.runs.length,4);assert.deepEqual(body.runs[1].slice(0,5),['2008','3','M','2008-03-31','S']);assert.equal(body.runs[1][5].net,'356000.00');
 assert.ok(grhArchiveStartBody(body));
});
test('dos lecturas (con pedazos de distinto tamaño) dan exactamente las mismas partes y huellas',async()=>{
 const {text}=syntheticDump({legajos:9});const a=await build(text,{step:7,partMaxReceipts:4}),b=await build(text,{step:100000,partMaxReceipts:4});
 assert.deepEqual(a.body.manifest,b.body.manifest);assert.deepEqual(a.parts.map(p=>p.data),b.parts.map(p=>p.data));
 const small=await build(text,{partMaxBytes:700});assert.ok(small.body.manifest.parts.length>a.body.manifest.parts.length);assert.ok(small.parts.every(p=>p.kind!=='receipts'||p.rows===1||p.data.length<=700));
});
test('el armado frena si un recibo viene partido, si hay dos empresas o si un importe no es exacto',async()=>{
 const base=syntheticDump().text;const lines=base.split('\n');const i=lines.findIndex(l=>l.startsWith('INSERT INTO `calculo`'));
 const swapped=[...lines];swapped[i]=swapped[i].replace(/\('1','2008','3','2008-03-31','M','1001','999'/,"('1','2008','3','2008-03-31','M','1001','998'");
 const split=lines.slice();split.splice(i+2,0,"INSERT INTO `calculo` VALUES ('1','2008','3','2008-03-31','M','1001','555','1.00','1.00','1','42','3','17');");
 await assert.rejects(build(split.join('\n')),/no vienen juntas/);
 await assert.rejects(build(base.replace("('1','2008','4'","('2','2008','4'")),/más de una empresa/);
 await assert.rejects(build(base.replace("'1000.30'","'1000.305'")),/hasta 2 decimales/);
 assert.ok(swapped);
});
test('formatos es-AR fijos (sin depender del idioma del navegador)',()=>{
 assert.equal(moneyLabel('1234567.8'),'1.234.567,80');assert.equal(moneyLabel('-0.05'),'-0,05');assert.equal(centsLabel('-123456'),'-1.234,56');assert.equal(centsLabel('5'),'0,05');
 assert.equal(quantityLabel('30.00'),'30');assert.equal(quantityLabel('11.50'),'11,5');assert.equal(periodLabel('2008-03'),'03/2008');assert.equal(dayLabel('2008-03-31'),'31/03/2008');
 assert.equal(parsePeriod('3/2008'),'2008-03');assert.equal(parsePeriod('03-2008'),'2008-03');assert.equal(parsePeriod('2008-03'),'2008-03');assert.equal(parsePeriod('13/2008'),'');assert.equal(parsePeriod('marzo'),'');
 assert.equal(instantLabel('2026-12-03T15:04:00Z'),'03/12/2026 12:04');assert.equal(isDay('2026-02-29'),false);assert.equal(isDay('2223-03-31'),true);
 assert.equal(runTypeLabel('M'),'M · Mensuales');assert.equal(runTypeLabel('S'),'Tipo S','no se adivina el nombre de los otros tipos');
 const m=syntheticDump().expected;const lines=manifestLines({...m,regularFirstPeriod:'2008-03',regularLastPeriod:'2008-06',mixedEncuadre:0,amountCents:'123456'});
 assert.deepEqual(lines.find(l=>l[0]==='Desde'),['Desde','03/2008']);assert.deepEqual(lines.find(l=>l[0]==='Suma de importes'),['Suma de importes','$ 1.234,56']);assert.ok(lines.some(l=>/año fuera de rango/.test(l[0])));
 const s=receiptSections([{type:'1'},{type:'4'},{type:'7'},{type:'9'},{type:'A'},{type:null}]);assert.deepEqual(Object.values(s).map(x=>x.length),[1,1,1,1,2]);
});
test('el script lee el .sql.gz y arma lo mismo que la pantalla',async()=>{
 const {text,expected}=syntheticDump();const dir=fs.mkdtempSync(path.join(os.tmpdir(),'grh-archive-'));const file=path.join(dir,'grh_junin.backup_2026112915_sintetico.sql.gz');fs.writeFileSync(file,zlib.gzipSync(text));
 try{const body=await buildImport(file);assert.equal(body.source.kind,'sql_gz');assert.equal(body.source.sha256,sha(fs.readFileSync(file)));assert.equal(body.source.completedOn,'2026-11-29');assert.equal(body.source.database,'grh_sintetica');
  assert.equal(body.manifest.receipts,expected.receipts);const screen=await build(text);assert.deepEqual(body.manifest.parts,screen.body.manifest.parts);}
 finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('API: consultas y comandos admitidos, con el permiso que corresponde a cada uno',()=>{
 assert.deepEqual(grhArchiveQuery({resource:'status'}),['status',{}]);
 assert.deepEqual(grhArchiveQuery({resource:'search',legajo:'1001'}),['search',{importId:null,legajo:1001,period:null,type:null,page:0}]);
 assert.deepEqual(grhArchiveQuery({resource:'receipt',legajo:'1001',year:'14',month:'5',type:'M',paid:'2014-05-31'})[1],{importId:null,legajo:1001,year:'14',month:5,type:'M',paidOn:'2014-05-31'});
 for(const bad of [{resource:'search'},{resource:'search',period:'03/2008'},{resource:'search',legajo:'x'},{resource:'search',legajo:'1',type:'mm'},{resource:'receipt',legajo:'1'},{resource:'status',x:'1'},{resource:'search',legajo:'1',import:'nope'}])
  assert.throws(()=>grhArchiveQuery(bad),/Consulta inválida/,JSON.stringify(bad));
 assert.equal(grhArchiveCommand({operation:'part',payload:{importId:'x',seq:0,data:'[]'}})[2],GRH_ARCHIVE_IMPORT);
 assert.equal(grhArchiveCommand({operation:'decide',payload:{importId:'x',command:'approve',sourceSha256:'a'.repeat(64)}})[2],GRH_ARCHIVE_REVIEW);
 for(const bad of [{operation:'part',payload:{importId:'x',seq:-1,data:'[]'}},{operation:'decide',payload:{importId:'x',command:'delete',sourceSha256:'a'.repeat(64)}},{operation:'start',payload:{}},{operation:'x',payload:{}}])assert.throws(()=>grhArchiveCommand(bad),/GRH_ARCHIVE_INPUT_INVALID|no admitid/);
 assert.equal(grhArchiveError(Object.assign(Error('function public.grh_archive_status_v1(jsonb) does not exist'),{code:'42883'})).status,503);
 assert.equal(grhArchiveError(Error('GRH_ARCHIVE_INDEPENDENT_REQUIRED')).status,403);assert.equal(grhArchiveError(Error('OWN_RECEIPT_FORBIDDEN')).code,'GRH_ARCHIVE_FORBIDDEN');
});
function fakeRes(){const r={statusCode:0,headers:{},body:null,setHeader(k,v){this.headers[k]=v;},status(c){this.statusCode=c;return this;},json(b){this.body=b;return this;},end(){return this;}};return r;}
test('API: la cuenta sin permiso de aprobar recibos no decide; la lectura llega a la base con el contexto',async()=>{
 const calls=[];const U='70000000-0000-4000-8000-000000000001',principal=caps=>({tenant:{source:'membership',id:U,membershipId:U,effectiveCapabilities:caps},user:{email:'lectora@sintetico.invalid'}});
 const handler=caps=>createGrhArchiveHandler({env:{},requireAccess:async()=>({mode:'managed',principal:principal(caps)}),getSql:async()=>({}),sessionFor:()=>({id:U,email:'lectora@sintetico.invalid',version:1,releaseSha:'a'.repeat(40)}),operate:async(sql,p,s,op,input)=>{calls.push([op,input]);return {ok:op};}});
 const res=fakeRes();await handler([...GRH_ARCHIVE_READ])({method:'GET',query:{resource:'search',period:'2008-03'},url:'/api/internal-grh-archive?resource=search&period=2008-03',headers:{}},res);
 if(res.statusCode!==200)assert.fail(JSON.stringify(res.body));assert.deepEqual(calls.at(-1),['search',{importId:null,legajo:null,period:'2008-03',type:null,page:0}]);
 const amb=fakeRes();await handler([...GRH_ARCHIVE_READ])({method:'GET',query:{resource:'status'},url:'/api/internal-grh-archive?resource=status&resource=status',headers:{}},amb);assert.equal(amb.statusCode,400);
 const put=fakeRes();await handler([...GRH_ARCHIVE_READ])({method:'PUT',query:{},headers:{}},put);assert.equal(put.statusCode,405);
 const post=async(caps,body)=>{const raw=Buffer.from(JSON.stringify(body));const req=Readable.from([raw]);Object.assign(req,{method:'POST',query:{},url:'/api/internal-grh-archive',headers:{origin:'https://municipio.invalid','content-type':'application/json','content-length':String(raw.length)}});
  const r=fakeRes();await createGrhArchiveHandler({env:{INTERNAL_APP_ORIGIN:'https://municipio.invalid'},requireAccess:async()=>({mode:'managed',principal:principal(caps)}),getSql:async()=>({}),sessionFor:()=>({id:U,email:'lectora@sintetico.invalid',version:1,releaseSha:'a'.repeat(40)}),operate:async(sql,p,s,op,input)=>{calls.push([op,input]);return {ok:op};}})(req,r);return r;};
 const decide={operation:'decide',payload:{importId:U,command:'approve',sourceSha256:'a'.repeat(64)}};
 const denied=await post([...GRH_ARCHIVE_IMPORT],decide);assert.equal(denied.statusCode,403);assert.match(denied.body.error,/aprobar recibos/);
 const n=calls.length;const ok=await post([...GRH_ARCHIVE_REVIEW],decide);assert.equal(ok.statusCode,201);assert.equal(calls.length,n+1);assert.deepEqual(calls.at(-1),['decide',{importId:U,command:'approve',sourceSha256:'a'.repeat(64)}]);
 const part=await post([...GRH_ARCHIVE_READ],{operation:'part',payload:{importId:U,seq:0,data:'[]'}});assert.equal(part.statusCode,403,'sólo lectura no sube partes');
});
test('migración 314: guarda, sin transacción propia, tablas inmutables, permisos y registrada en la composición',()=>{
 const sql=fs.readFileSync('scripts/migrations/314-grh-archive.sql','utf8');
 assert.match(sql,/RAISE EXCEPTION 'M314_ALREADY_INSTALLED'/);assert.doesNotMatch(sql,/^\s*(BEGIN|COMMIT)\s*;/mi);
 const tables=['grh_archive_import','grh_archive_part','grh_archive_decision','grh_archive_employee','grh_archive_history','grh_archive_receipt','grh_archive_read_audit'];
 for(const t of tables){assert.match(sql,new RegExp('CREATE TABLE public\\.'+t+'\\('));assert.ok(sql.includes("'"+t+"'"),t+' con disparadores de inmutabilidad');}
 assert.match(sql,/BEFORE UPDATE OR DELETE ON public\.%I/);assert.match(sql,/BEFORE TRUNCATE ON public\.%I/);
 assert.match(sql,/CREATE UNIQUE INDEX grh_archive_decision_one_approved ON public\.grh_archive_decision\(tenant_id\) WHERE command='approve'/);
 for(const f of ['status_v1(jsonb)','start_v1(jsonb,jsonb)','part_v1(jsonb,uuid,integer,text)','decide_v1(jsonb,uuid,text,text)','search_v1(jsonb,uuid,integer,text,text,integer)','receipt_v1(jsonb,uuid,integer,text,integer,text,date)'])assert.ok(sql.includes("'public.grh_archive_"+f+"'"),f);
 assert.equal((sql.match(/PERFORM public\.grh_archive_audit_v1/g)??[]).length,2,'búsqueda y recibo dejan auditoría');
 assert.match(sql,/GRH_ARCHIVE_INDEPENDENT_REQUIRED/);assert.match(sql,/GRH_ARCHIVE_VERIFY_FAILED/);
 const comp=fs.readFileSync('tests/install-composition.test.js','utf8');assert.equal(comp.split("'scripts/migrations/314-grh-archive.sql'").length-1,2);
 assert.doesNotMatch(fs.readFileSync('scripts/grh-archive-import.mjs','utf8'),/console\.log\([^)]*(name|cuil)/i,'el script no imprime datos personales');
});

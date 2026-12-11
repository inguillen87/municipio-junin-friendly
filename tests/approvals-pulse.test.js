// Pulso de «Para aprobar» (316): una pestaña por navegador pregunta cada 20 s si algo cambió y avisa a las demás.
// Sólo datos SINTÉTICOS.
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {createApprovalsPulse,approvalsPulseDelay,APPROVALS_PULSE_URL,APPROVALS_PULSE_LOCK,APPROVALS_PULSE_EVERY_MS,APPROVALS_PULSE_MAX_MS,APPROVALS_PULSE_IDLE_MS} from '../assets/approvals-pulse.js';
import {createApprovalsPulseHandler,approvalsPulseEtag} from '../api/internal-approvals-pulse.js';
import {approvalsPulseError,approvalsPulseOperation} from '../lib/internal-approvals-pulse.js';

const A='a'.repeat(64),B='b'.repeat(64),C='c'.repeat(64);
const tick=()=>new Promise(r=>setImmediate(r));
async function settle(){for(let i=0;i<6;i++)await tick();}
function clock(){
 let t=1_000_000,seq=0;const timers=new Map();
 return {now:()=>t,setTimer:(fn,ms)=>{const id=++seq;timers.set(id,{fn,at:t+ms});return id;},clearTimer:id=>timers.delete(id),
  pending:()=>[...timers.values()].map(x=>x.at-t),
  async advance(ms){await settle();const end=t+ms;for(;;){const next=[...timers.entries()].filter(([,x])=>x.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;t=next[1].at;timers.delete(next[0]);next[1].fn();await settle();}t=end;await settle();}};
}
function fakeDoc(){const ls={};return {hidden:false,events:[],addEventListener(t,f){(ls[t]??=[]).push(f);},removeEventListener(t,f){ls[t]=(ls[t]??[]).filter(x=>x!==f);},
 dispatchEvent(e){this.events.push(e);for(const f of ls[e.type]??[])f(e);return true;},emit(type,detail){this.dispatchEvent(new CustomEvent(type,{detail}));},count:t=>(ls[t]??[]).length};}
function fakeWin(){const ls={};return {addEventListener(t,f){(ls[t]??=[]).push(f);},removeEventListener(t,f){ls[t]=(ls[t]??[]).filter(x=>x!==f);},fire(t){for(const f of ls[t]??[])f({type:t});}};}
// navigator.locks de un navegador: un solo dueño; los demás esperan en cola; abortar retira de la cola.
function fakeLocks(){const queue=[];let held=false;
 const grant=()=>{if(held)return;const next=queue.shift();if(!next)return;held=true;Promise.resolve(next.cb()).finally(()=>{held=false;grant();});};
 return {request(name,opts,cb){assert.equal(name,APPROVALS_PULSE_LOCK);return new Promise((resolve,reject)=>{const item={cb:()=>Promise.resolve(cb()).then(resolve)};
   opts?.signal?.addEventListener('abort',()=>{const i=queue.indexOf(item);if(i>=0){queue.splice(i,1);reject(Object.assign(new Error('aborted'),{name:'AbortError'}));}});queue.push(item);grant();});},
  get held(){return held;},get queued(){return queue.length;}};}
function fakeChannelHub(){const members=new Set();return class{constructor(name){this.name=name;members.add(this);}postMessage(data){for(const m of members)if(m!==this&&m.name===this.name)queueMicrotask(()=>m.onmessage?.({data}));}close(){members.delete(this);}};}
function server(tokens){const calls=[];let i=0;
 const fetchImpl=async(url,init)=>{calls.push({url,init});const next=typeof tokens==='function'?tokens(calls.length):tokens[Math.min(i++,tokens.length-1)];
  if(next instanceof Error)throw next;if(typeof next==='number')return {status:next,ok:next>=200&&next<300,json:async()=>({ok:false,code:'APPROVALS_PULSE_UNAVAILABLE'})};
  if(init.headers['if-none-match']==='"ap1-'+next+'"')return {status:304,ok:false,json:async()=>null};
  return {status:200,ok:true,json:async()=>({ok:true,data:{token:next}})};};
 return {calls,fetchImpl};}
const pulseRefreshes=doc=>doc.events.filter(e=>e.type==='mc:pending-refresh'&&e.detail?.source==='pulse').length;

test('espera ante errores: 20 s, 40 s, 80 s, 160 s y como mucho 5 minutos',()=>{
 assert.deepEqual([0,1,2,3,4,5,9].map(n=>approvalsPulseDelay(n)),[20000,40000,80000,160000,300000,300000,300000]);
 assert.equal(APPROVALS_PULSE_EVERY_MS,20000);assert.equal(APPROVALS_PULSE_MAX_MS,300000);
});

test('cada 20 s con la pestaña visible; la primera lectura no avisa y un cambio dispara mc:pending-refresh una vez',async()=>{
 const c=clock(),doc=fakeDoc(),s=server([A,A,B,B]);
 const p=createApprovalsPulse({doc,win:fakeWin(),fetchImpl:s.fetchImpl,...c,locks:null,Channel:null,withdrawn:()=>false}).start();
 await settle();await c.advance(0);
 assert.equal(s.calls.length,1);assert.equal(s.calls[0].url,APPROVALS_PULSE_URL);assert.equal(s.calls[0].init.cache,'no-store');assert.equal(s.calls[0].init.credentials,'same-origin');
 assert.equal(p.state().token,A);assert.equal(pulseRefreshes(doc),0,'la primera lectura sólo guarda la huella');
 await c.advance(19999);assert.equal(s.calls.length,1);
 await c.advance(1);assert.equal(s.calls.length,2);assert.equal(s.calls[1].init.headers['if-none-match'],'"ap1-'+A+'"');assert.equal(pulseRefreshes(doc),0,'304: sin cambios');
 await c.advance(20000);assert.equal(s.calls.length,3);assert.equal(pulseRefreshes(doc),1);assert.equal(p.state().token,B);
 await c.advance(20000);assert.equal(pulseRefreshes(doc),1);
 p.stop();assert.equal(doc.count('visibilitychange'),0,'stop quita los oyentes');
});

test('oculta, retirada por privacidad o 20 minutos sin uso: no consulta; al volver consulta enseguida',async()=>{
 const c=clock(),doc=fakeDoc(),win=fakeWin(),s=server([A]);let withdrawn=false;
 const p=createApprovalsPulse({doc,win,fetchImpl:s.fetchImpl,...c,locks:null,Channel:null,withdrawn:()=>withdrawn}).start();
 await c.advance(0);assert.equal(s.calls.length,1);
 doc.hidden=true;doc.emit('visibilitychange');await c.advance(600000);assert.equal(s.calls.length,1,'oculta no consulta');assert.equal(c.pending().length,0);
 doc.hidden=false;doc.emit('visibilitychange');await c.advance(0);assert.equal(s.calls.length,2,'al volver consulta enseguida');
 withdrawn=true;doc.emit('municontrol:page-privacy',{withdrawn:true});await c.advance(600000);assert.equal(s.calls.length,2,'página retirada: no consulta');
 withdrawn=false;doc.emit('municontrol:page-privacy',{withdrawn:false});await c.advance(0);assert.equal(s.calls.length,3);
 const before=s.calls.length;await c.advance(APPROVALS_PULSE_IDLE_MS+60000);const idleCalls=s.calls.length;
 await c.advance(600000);assert.equal(s.calls.length,idleCalls,'tras 20 minutos sin uso deja de consultar');assert.ok(idleCalls-before<=61);
 doc.emit('pointerdown');await c.advance(0);assert.equal(s.calls.length,idleCalls+1,'la actividad la reanuda enseguida');
 win.fire('focus');await c.advance(0);assert.equal(s.calls.length,idleCalls+1,'el foco no repite antes de 5 s');
 await c.advance(6000);win.fire('focus');await c.advance(0);assert.equal(s.calls.length,idleCalls+2,'foco después de 5 s: consulta ya');
 p.stop();
});

test('503 (sin la 316) y errores: se aparta en silencio hasta 5 minutos y vuelve a 20 s al responder',async()=>{
 const c=clock(),doc=fakeDoc(),s=server([503,503,new Error('red'),503,503,503,A,A]);
 const p=createApprovalsPulse({doc,win:fakeWin(),fetchImpl:s.fetchImpl,...c,locks:null,Channel:null,withdrawn:()=>false}).start();
 await c.advance(0);const gaps=[];let last=c.now();
 for(let i=0;i<7;i++){const n=s.calls.length;while(s.calls.length===n)await c.advance(1000);gaps.push(c.now()-last);last=c.now();}
 assert.deepEqual(gaps,[40000,80000,160000,300000,300000,300000,20000]);
 assert.equal(pulseRefreshes(doc),0);assert.equal(p.state().failures,0);p.stop();
});

test('401/403: se detiene sin reintentar',async()=>{
 for(const status of [401,403]){const c=clock(),doc=fakeDoc(),s=server([status]);
  const p=createApprovalsPulse({doc,win:fakeWin(),fetchImpl:s.fetchImpl,...c,locks:null,Channel:null,withdrawn:()=>false}).start();
  await c.advance(0);await c.advance(3600000);assert.equal(s.calls.length,1);assert.equal(p.state().stopped,true);}
});

test('una sola pestaña consulta (navigator.locks) y BroadcastChannel avisa a las demás; al ocultarse cede el candado',async()=>{
 const c=clock(),locks=fakeLocks(),Channel=fakeChannelHub(),s=server(n=>n<=2?A:B);
 const d1=fakeDoc(),d2=fakeDoc();
 const p1=createApprovalsPulse({doc:d1,win:fakeWin(),fetchImpl:s.fetchImpl,...c,locks,Channel,withdrawn:()=>false}).start();
 const p2=createApprovalsPulse({doc:d2,win:fakeWin(),fetchImpl:s.fetchImpl,...c,locks,Channel,withdrawn:()=>false}).start();
 await c.advance(0);
 assert.equal(p1.state().leader,true);assert.equal(p2.state().leader,false);assert.equal(locks.queued,1,'la segunda espera en cola');
 assert.equal(s.calls.length,1);assert.equal(p2.state().token,A,'la otra pestaña recibe la huella por el canal');
 await c.advance(20000);assert.equal(s.calls.length,2,'una consulta por navegador, no por pestaña');
 // La primera se oculta: cede el candado; la segunda lo toma y consulta enseguida (sin esperar 20 s).
 d1.hidden=true;d1.emit('visibilitychange');await c.advance(0);
 assert.equal(p1.state().leader,false);assert.equal(p2.state().leader,true);assert.equal(s.calls.length,3);
 assert.equal(pulseRefreshes(d2),1,'cambió: la pestaña visible relee');
 assert.equal(pulseRefreshes(d1),0,'la oculta no relee ahora');assert.equal(p1.state().staleHidden,true);
 d1.hidden=false;d1.emit('visibilitychange');await c.advance(0);assert.equal(pulseRefreshes(d1),1,'al volver relee una vez');
 assert.equal(p1.state().leader,false,'vuelve a la cola: la otra sigue consultando');
 p1.stop();p2.stop();
});

test('una pestaña abierta después pide la huella vigente y se entera del próximo cambio aunque no consulte',async()=>{
 const c=clock(),locks=fakeLocks(),Channel=fakeChannelHub(),s=server(n=>n<=1?A:B);const d1=fakeDoc(),d2=fakeDoc();
 const p1=createApprovalsPulse({doc:d1,win:fakeWin(),fetchImpl:s.fetchImpl,...c,locks,Channel,withdrawn:()=>false}).start();
 await c.advance(0);assert.equal(s.calls.length,1);
 const p2=createApprovalsPulse({doc:d2,win:fakeWin(),fetchImpl:s.fetchImpl,...c,locks,Channel,withdrawn:()=>false}).start();
 await c.advance(0);assert.equal(p2.state().leader,false);assert.equal(p2.state().token,A,'la recibe al abrir');
 await c.advance(20000);assert.equal(pulseRefreshes(d2),1);assert.equal(pulseRefreshes(d1),1);assert.equal(s.calls.length,2);
 p1.stop();p2.stop();
});

test('sin navigator.locks ni BroadcastChannel cada pestaña visible consulta sola',async()=>{
 const c=clock(),s=server([A]);const d1=fakeDoc(),d2=fakeDoc();d2.hidden=true;
 const p1=createApprovalsPulse({doc:d1,win:fakeWin(),fetchImpl:s.fetchImpl,...c,locks:undefined,Channel:undefined,withdrawn:()=>false}).start();
 const p2=createApprovalsPulse({doc:d2,win:fakeWin(),fetchImpl:s.fetchImpl,...c,locks:undefined,Channel:undefined,withdrawn:()=>false}).start();
 await c.advance(40000);assert.equal(s.calls.length,3,'sólo la visible');p1.stop();p2.stop();
});

test('lo que registra esta pestaña: consulta a los 2 s, avisa a las otras y no relee dos veces acá',async()=>{
 const c=clock(),locks=fakeLocks(),Channel=fakeChannelHub(),s=server(n=>n===1?A:B);const d1=fakeDoc(),d2=fakeDoc();
 const p1=createApprovalsPulse({doc:d1,win:fakeWin(),fetchImpl:s.fetchImpl,...c,locks,Channel,withdrawn:()=>false}).start();
 const p2=createApprovalsPulse({doc:d2,win:fakeWin(),fetchImpl:s.fetchImpl,...c,locks,Channel,withdrawn:()=>false}).start();
 await c.advance(0);await c.advance(5000);
 d1.emit('mc:pending-refresh');await c.advance(2000);
 assert.equal(s.calls.length,2);assert.equal(pulseRefreshes(d1),0,'ya releyó por su cuenta');assert.equal(pulseRefreshes(d2),1,'la otra pestaña se entera');
 p1.stop();p2.stop();
});

test('montaje: la campanita arranca el pulso sólo en la página real y con circuitos; la bandeja relee con el pulso',()=>{
 const mount=fs.readFileSync(new URL('../assets/pending-bell-mount.js',import.meta.url),'utf8');
 assert.match(mount,/import \{startApprovalsPulse\} from '\.\/approvals-pulse\.js'/);
 assert.match(mount,/doc === globalThis\.document \? startApprovalsPulse\(\{doc\}\) : null/);
 assert.match(mount,/if \(sources\.length \|\| readers\.length\) \{ try \{ pulse\(doc\); \}/);
 const drawer=fs.readFileSync(new URL('../assets/approvals-drawer.js',import.meta.url),'utf8');
 assert.match(drawer,/e\?\.detail\?\.source!=='pulse'\)return;/);assert.match(drawer,/if\(busy\|\|loading\|\|confirmAll/);
 const build=fs.readFileSync(new URL('../scripts/build-friendly.mjs',import.meta.url),'utf8');assert.match(build,/'assets\/approvals-pulse\.js'/);
 const vercel=JSON.parse(fs.readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));assert.ok(vercel.functions['api/internal-approvals-pulse.js']);
});

function fakeRes(){return {statusCode:0,headers:{},body:undefined,ended:false,setHeader(k,v){this.headers[k]=v;},status(c){this.statusCode=c;return this;},json(b){this.body=b;return this;},end(){this.ended=true;return this;}};}
const U='70000000-0000-4000-8000-000000000001',principal=caps=>({tenant:{source:'membership',id:U,membershipId:U,effectiveCapabilities:caps},user:{email:'lectora@example.invalid'}});
const deps=(caps,calls,extra={})=>({env:{},requireAccess:async(req,res,o)=>{calls.push(['access',o]);return {mode:'managed',principal:principal(caps)};},getSql:async()=>({}),
 sessionFor:()=>({id:U,email:'lectora@example.invalid',version:1,releaseSha:'a'.repeat(40)}),operate:async()=>{calls.push(['operate']);return {token:A};},...extra});
const get=(headers={},url=APPROVALS_PULSE_URL,query={})=>({method:'GET',url,query,headers});

test('API: token con ETag y no-store; If-None-Match igual → 304 sin cuerpo',async()=>{
 const calls=[],res=fakeRes();await createApprovalsPulseHandler(deps(['actions.read'],calls))(get(),res);
 assert.equal(res.statusCode,200);assert.deepEqual(res.body,{ok:true,data:{token:A}});assert.equal(res.headers.ETag,approvalsPulseEtag(A));assert.equal(res.headers.ETag,'"ap1-'+A+'"');
 assert.match(res.headers['Cache-Control'],/no-store/);assert.deepEqual(calls[0][1].requiredCapabilities,['actions.read']);assert.equal(calls[0][1].allowLegacy,false);
 const same=fakeRes();await createApprovalsPulseHandler(deps(['actions.read'],[]))(get({'if-none-match':'"ap1-'+A+'"'}),same);
 assert.equal(same.statusCode,304);assert.equal(same.ended,true);assert.equal(same.body,undefined);assert.match(same.headers['Cache-Control'],/no-store/);
 const weak=fakeRes();await createApprovalsPulseHandler(deps(['actions.read'],[]))(get({'if-none-match':'W/"ap1-'+B+'", W/"ap1-'+A+'"'}),weak);assert.equal(weak.statusCode,304);
 const other=fakeRes();await createApprovalsPulseHandler(deps(['actions.read'],[]))(get({'if-none-match':'"ap1-'+B+'"'}),other);assert.equal(other.statusCode,200);
});

test('API: sin la función instalada → 503 APPROVALS_PULSE_UNAVAILABLE; sin permiso 403; método y parámetros',async()=>{
 const missing=Object.assign(new Error('function public.approvals_pulse_v1(jsonb) does not exist'),{code:'42883'});
 const sql={query:async()=>{throw missing;}};
 const res=fakeRes();await createApprovalsPulseHandler(deps(['actions.read'],[],{operate:undefined,getSql:async()=>sql}))(get(),res);
 assert.equal(res.statusCode,503);assert.equal(res.body.code,'APPROVALS_PULSE_UNAVAILABLE');assert.equal(res.headers['Retry-After'],'60');
 const denied=fakeRes();await createApprovalsPulseHandler(deps([],[]))(get(),denied);assert.equal(denied.statusCode,403);
 const post=fakeRes();await createApprovalsPulseHandler(deps(['actions.read'],[]))({method:'POST',url:APPROVALS_PULSE_URL,query:{},headers:{}},post);assert.equal(post.statusCode,405);assert.equal(post.headers.Allow,'GET');
 const q=fakeRes();await createApprovalsPulseHandler(deps(['actions.read'],[]))(get({},APPROVALS_PULSE_URL+'?x=1',{x:'1'}),q);assert.equal(q.statusCode,400);
 const denyAccess=fakeRes(),calls=[];await createApprovalsPulseHandler(deps(['actions.read'],calls,{requireAccess:async()=>null}))(get(),denyAccess);assert.equal(calls.length,0,'sin acceso no se consulta la base');
});

test('lib: llama a approvals_pulse_v1 con el contexto de sesión y sólo devuelve el token',async()=>{
 const seen=[];const sql={query:async(q,v)=>{seen.push([q,v]);return [{result:{version:'approvals-pulse.v1',token:C}}];}};
 const out=await approvalsPulseOperation(sql,principal(['actions.read']),{id:U,email:'lectora@example.invalid',version:1,releaseSha:'a'.repeat(40)});
 assert.deepEqual(out,{token:C});assert.equal(seen[0][0],'SELECT public.approvals_pulse_v1($1::jsonb) AS result');
 assert.deepEqual(Object.keys(JSON.parse(seen[0][1][0])).sort(),['actorEmail','actorSessionId','actorSessionVersion','membershipId','releaseSha','tenantId']);
 await assert.rejects(approvalsPulseOperation({query:async()=>[{result:{version:'x',token:C}}]},principal([]),{id:U,email:'lectora@example.invalid',version:1,releaseSha:'a'.repeat(40)}),e=>e.status===503);
 assert.equal(approvalsPulseError(new Error('ACTION_SESSION_INVALID')).status,401);
 assert.equal(approvalsPulseError(new Error('APPROVALS_PULSE_FORBIDDEN')).status,403);
 assert.equal(approvalsPulseError(new Error('ACTION_SESSION_BUSY')).code,'APPROVALS_PULSE_BUSY');
 assert.equal(approvalsPulseError(new Error('otra cosa')).status,503);
});

test('SQL 316: función STABLE SECURITY DEFINER, sólo huella, cada tabla filtrada por municipio y permisos como 300-315',()=>{
 const sql=fs.readFileSync(new URL('../scripts/migrations/316-approvals-pulse.sql',import.meta.url),'utf8');
 assert.doesNotMatch(sql,/^\s*(BEGIN|COMMIT)\s*;/im,'sin BEGIN/COMMIT: el instalador envuelve la transacción');
 assert.match(sql,/IF to_regprocedure\('public\.approvals_pulse_v1\(jsonb\)'\) IS NOT NULL THEN RAISE EXCEPTION 'M316_ALREADY_INSTALLED'/);
 assert.match(sql,/RAISE EXCEPTION 'M316_PREREQUISITE %',c/);
 assert.match(sql,/CREATE FUNCTION public\.approvals_pulse_v1\(p jsonb\) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp SET "TimeZone" TO 'UTC'/);
 assert.match(sql,/public\.action_center_assert_tenant_read_session_v2\(/);
 assert.match(sql,/REVOKE ALL ON FUNCTION public\.approvals_pulse_v1\(jsonb\) FROM PUBLIC;/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.approvals_pulse_v1\(jsonb\) TO municontrol_actions_runtime_app;/);
 assert.match(sql,/RETURN jsonb_build_object\('version','approvals-pulse\.v1',\s*'token',encode\(sha256\(/);
 assert.doesNotMatch(sql,/\b(INSERT|UPDATE|DELETE|TRUNCATE)\b\s+(INTO\s+)?public\./i,'no escribe');
 assert.doesNotMatch(sql,/FOR (UPDATE|SHARE|NO KEY UPDATE|KEY SHARE)/i,'no bloquea filas de los circuitos');
 const reads=[...sql.matchAll(/FROM public\.([a-z_]+)\s+(WHERE [^\n]*)?/g)];
 const tables=new Set(reads.map(m=>m[1]));
 assert.ok(tables.size>=30,'lee las tablas de todos los circuitos: '+[...tables].join(','));
 for(const m of reads)assert.match(m[2]??'',/^WHERE tenant_id=t\b/,'filtra por municipio: '+m[1]);
 const prereq=sql.slice(sql.indexOf('FOREACH c IN ARRAY'),sql.indexOf('LOOP'));
 for(const t of tables)assert.ok(prereq.includes("'"+t+'.'),'la instalación verifica que exista '+t);
 for(const cap of ['payroll.parameter.read','payroll.novelty.read','employee.record.approve','actions.read'])assert.ok(sql.includes("action_center_context_has_capability(ctx,'"+cap+"')"),cap);
});

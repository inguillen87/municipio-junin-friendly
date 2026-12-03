// Fuentes propias con corte (315) en un navegador real con el navegador en INGLÉS (en-US, hora de Nueva York) para probar
// que meses, fechas y cantidades salen en es-AR. Las respuestas son las REALES de la migración 315 en el laboratorio PG17
// con datos SINTÉTICOS (tests/fixtures/own-sources-synthetic.json); nada llega a una API municipal.
// Prueba: (1) las cuatro pantallas REALES (estructura, ausentismo, licencias, padrón) con TODAS las demás APIs caídas
// (GRH en vivo no responde) muestran igual el panel propio; (2) procedencia marcada por bloque y corte explícito;
// (3) lo que falta dice «Sin datos propios todavía…», nunca 0; (4) declarar el corte; (5) 390 y 320 px sin desborde.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {chromium} from 'playwright';
const root=fs.realpathSync(new URL('..',import.meta.url));
const arg=process.argv.slice(2);const output=path.resolve(arg[0]?.startsWith('--output=')?arg[0].slice(9):'verification/own-sources-browser');
assert.ok(output.startsWith(path.join(root,'verification')+path.sep));fs.mkdirSync(output,{recursive:true});
const fixture=JSON.parse(fs.readFileSync(path.join(root,'tests/fixtures/own-sources-synthetic.json'),'utf8'));
const origin='http://127.0.0.1:4375',checks=[];const check=(ok,label)=>{assert.ok(ok,label);checks.push(label);};
const PAGES={structure:'/estructura.html',absence:'/ausentismo-control.html',leave:'/licencias-control.html',roster:'/internal-dashboard.html#legajos'};
const TYPES={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json'};
const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{})});
async function open({screen,width=1100,state='full',real=false,ownStatus=200}){
 const s={state,requests:[],posts:[]};
 const context=await browser.newContext({viewport:{width,height:900},locale:'en-US',timezoneId:'America/New_York'});
 await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
  if(u.pathname==='/api/internal-own-sources'){
   if(ownStatus!==200)return route.fulfill({status:ownStatus,contentType:'application/json',body:JSON.stringify({ok:false,code:'OWN_SOURCE_UNAVAILABLE',error:'Las lecturas propias con corte todavía no están instaladas en este municipio (migración 315).'})});
   if(req.method()==='POST'){const body=JSON.parse(req.postData());s.posts.push(body);s.state='full';return route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({ok:true,data:{replayed:false,cutover:fixture.full.cutover.structure.cutover}})});}
   s.requests.push(u.search);const r=u.searchParams.get('resource'),data=r==='cutover'?fixture[s.state].cutover[u.searchParams.get('screen')]:fixture[s.state][r];
   return route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,data})});}
  // Sesión sintética válida; GRH en vivo y el resto de la API: no responden.
  if(u.pathname==='/api/internal-auth')return route.fulfill({contentType:'application/json',body:JSON.stringify({ok:true,authenticated:true,user:{name:'Personal sintética',email:'personal@sintetico.invalid',role:'ADMIN'},access:{tenantCapabilities:['workforce.structure.read','absence.analytics.read','leave.policy.read','workforce.employee.read']}})});
  // GRH en vivo y el resto de la API: no responden.
  if(u.pathname.startsWith('/api/')){s.grhFailed=(s.grhFailed??0)+1;return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({ok:false,code:'GRH_SOURCE_SCOPE_INVALID',error:'Fuente GRH no disponible (prueba).'})});}
  if(u.pathname==='/'){return route.fulfill({contentType:'text/html',body:'<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/assets/own-sources.css"><script type="module" src="/assets/own-sources-panel.js"></script><style>body{margin:0;font-family:sans-serif}main{padding:10px}</style></head><body><main><p>FIXTURE SINTÉTICA · no es una API municipal</p><div data-own-source="'+screen+'"></div></main></body></html>'});}
  const file=path.resolve(root,'.'+u.pathname);if(!file.startsWith(root+path.sep)||file.includes(path.sep+'node_modules'+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
  return route.fulfill({contentType:TYPES[path.extname(file)]??'application/octet-stream',body:fs.readFileSync(file)});});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 await page.goto(origin+(real?PAGES[screen]:'/'));
 const panel=page.locator('.own-source[data-screen="'+screen+'"]');
 return {page,panel,s,errors,done:async()=>{if(!real)check(!errors.length,screen+': sin errores de página '+errors.join(' | '));await context.close();}};
}
const noOverflow=async(p,label)=>check(await p.evaluate(()=>[...document.querySelectorAll('.own-source')].every(el=>el.scrollWidth<=el.clientWidth+1)&&document.querySelector('.own-source').getBoundingClientRect().right<=window.innerWidth+1),label+': panel sin desborde horizontal');
const CUT='Corte: 01/07/2008. Antes de julio de 2008 → Fuente: GRH (histórico); desde julio de 2008 → Fuente: MuniControl.';

// 1. Pantallas REALES con GRH en vivo caído: el panel propio aparece y lee sólo su API.
for(const screen of Object.keys(PAGES)){const {page:p,panel,s,done}=await open({screen,real:true});
 await panel.waitFor({state:'attached'});await panel.locator('.own-source-cutover',{hasText:'Corte: 01/07/2008.'}).waitFor({timeout:45000});
 check(await panel.isVisible(),screen+' ('+PAGES[screen]+'): con GRH en vivo caído el panel propio se ve');
 check(s.requests.length>=2&&s.requests.every(q=>!/grh/i.test(q)),screen+': consulta sólo la API propia');
 if(screen!=='roster')check(s.grhFailed>0,screen+': la página intentó GRH en vivo y no respondió ('+s.grhFailed+' solicitudes con 503)');
 await p.screenshot({path:path.join(output,'real-'+screen+'.png'),fullPage:false});await done();}

// 2. Procedencia y corte por pantalla (1100 px).
{const {panel,s,done}=await open({screen:'structure'});await panel.locator('.own-source-cutover',{hasText:CUT}).waitFor();
 check(/resource=structure&from=\d{4}-\d{2}&to=\d{4}-\d{2}&year=\d{4}/.test(s.requests.join(' ')),'estructura: pide rango y año');
 check(/^\d{2}\/\d{4}$/.test(await panel.getByLabel('Desde (mm/aaaa)').inputValue()),'estructura: meses del formulario en mm/aaaa aunque el navegador esté en inglés');
 await panel.getByLabel('Desde (mm/aaaa)').fill('13/2008');await panel.getByRole('button',{name:'Consultar'}).click();await panel.getByText('Escribí los meses como mm/aaaa (por ejemplo 01/2026).').waitFor();
 await panel.getByLabel('Desde (mm/aaaa)').fill('1/2008');await panel.getByLabel('Hasta (mm/aaaa)').fill('12/2008');await panel.getByLabel('Planta del año').fill('2008');await panel.getByRole('button',{name:'Consultar'}).click();
 await panel.locator('.own-source-block').first().waitFor();check(s.requests.some(q=>q==='?resource=structure&from=2008-01&to=2008-12&year=2008'),'estructura: 1/2008 a 12/2008 se piden como 2008-01 a 2008-12');
 const archive=panel.locator('.own-source-block[data-source="grh_archive"]'),own=panel.locator('.own-source-block[data-source="municontrol"]');
 check(await archive.locator('.own-source-badge').innerText()==='Fuente: GRH (histórico)'&&await own.locator('.own-source-badge').innerText()==='Fuente: MuniControl','estructura: cada bloque con su fuente');
 const a=await archive.innerText(),o=await own.innerText();
 check(/03\/2008\s+1\s+AREA SINTETICA \(1\)/.test(a)&&/01\/2008\s+Sin registros en el archivo para ese mes/.test(a)&&!/07\/2008/.test(a),'estructura: meses anteriores al corte desde el archivo; mes sin historia dice que no hay registros');
 check(/07\/2008\s+5\s+1 con cargo asignado/.test(o)&&/09\/2008\s+5\s+2 con cargo asignado/.test(o)&&!/0[1-6]\/2008/.test(o),'estructura: desde el corte, MuniControl (activos y encuadre presupuestario por mes)');
 check(/6 cargos · 12,5 horas cátedra · 0 contratados · 2 legajos con cargo/.test(o)&&/Convenio uno sintético: 3/.test(o)&&/Código 2 \(sin catálogo propio\): 2/.test(o),'estructura: planta aprobada, catálogo propio y es-AR (12,5)');
 check(await panel.locator('.own-source-archive, .own-source-note').first().innerText().then(t=>/respaldo del 29\/11\/2026, meses 03\/2008 a 06\/2008, aprobado por Revisora sintética/.test(t)),'estructura: procedencia del archivo con fechas es-AR');
 await done();}
{const {panel,done}=await open({screen:'absence'});await panel.locator('.own-source-cutover',{hasText:CUT}).waitFor();
 const a=await panel.locator('.own-source-block[data-source="grh_archive"]').innerText(),o=await panel.locator('.own-source-block[data-source="municontrol"]').innerText();
 check(/no las novedades de ausencia: para estos meses no hay detalle de ausentismo \(no es cero\)/.test(a)&&/06\/2008\s+No está en el archivo de GRH\s+30/.test(a)&&/05\/2008\s+No está en el archivo de GRH\s+Sin registros/.test(a),'ausentismo: antes del corte dice que el archivo no trae ausencias (no muestra cero)');
 check(/08\/2008\s+2 licencias · 9 días · 2 personas\s+1 excepciones horarias vigentes/.test(o)&&/Reservada \(motivo confidencial\): 7/.test(o)&&/5 legajos desde 01\/07\/2008/.test(o),'ausentismo: licencias propias, excepciones y preparte por mes');
 check(await panel.locator('.own-source-missing li[data-key="clockAbsence"]').isVisible(),'ausentismo: aclara que las jornadas sin marcación no son ausencia hasta que Personal decida');
 await done();}
{const {panel,done}=await open({screen:'leave'});await panel.locator('.own-source-cutover',{hasText:CUT}).waitFor();
 const a=await panel.locator('.own-source-block[data-source="grh_archive"]').innerText(),o=await panel.locator('.own-source-block[data-source="municontrol"]').innerText();
 check(/no los consumos de licencia/.test(a)&&/Con fecha de ingreso\s+31/.test(a),'licencias: antes del corte, sólo ingresos del archivo, marcado');
 check(/2 solicitudes · 12 días · 2 personas \(desde julio de 2008\)/.test(o)&&/Saldos declarados aprobados\s+1/.test(o),'licencias: consumos propios desde el corte');
 await done();}
{const {panel,done}=await open({screen:'roster'});await panel.locator('.own-source-badge',{hasText:'Fuente: MuniControl (cierres propios)'}).waitFor();
 const o=await panel.innerText();
 check(/Liquidables \(en el último cierre propio\)\s+2/.test(o)&&/Brecha \(activos fuera del cierre\)\s+3/.test(o)&&/agosto de 2008 · 3 legajos · cerrado el \d{2}\/\d{2}\/\d{4}, \d{2}:\d{2}/.test(o),'padrón: liquidable, brecha y último cierre desde cierres propios (fecha es-AR)');
 await done();}

// 3. Sin datos propios: dice qué cargar, nunca cero.
for(const screen of Object.keys(PAGES)){const {panel,done}=await open({screen,state:'empty'});await panel.locator('.own-source-missing li').first().waitFor();
 const items=await panel.locator('.own-source-missing li').allInnerTexts();const t=await panel.locator('.own-source-body').innerText();
 check(items.some(x=>/^Sin datos propios todavía: (cargá|cerrá)/.test(x))&&(screen==='roster'||items.some(x=>/^Sin corte declarado/.test(x))),screen+' vacío: «Sin datos propios todavía…» y falta de corte');
 check(!/(^|\s)0(\s|$)/.test(t),screen+' vacío: ninguna cifra 0 inventada');
 check(/Sin corte declarado: todo lo que ves es MuniControl/.test(await panel.locator('.own-source-cutover').innerText()),screen+' vacío: el corte faltante se dice');
 await done();}

// 4. Declarar el corte (quien cierra liquidaciones propias).
{const {page:p,panel,s,done}=await open({screen:'structure',state:'empty'});await panel.locator('.own-source-declare summary').click();
 await panel.getByLabel('Mes del corte (mm/aaaa)').fill('7/2008');await panel.getByLabel('Motivo (10 a 500 caracteres)').fill('Inicio de la nómina propia (prueba sintética)');
 await panel.getByRole('button',{name:'Declarar corte'}).click();await panel.locator('.own-source-cutover',{hasText:CUT}).waitFor();
 check(s.posts.length===1&&s.posts[0].cutoverOn==='2008-07-01'&&/^[a-f0-9-]{36}$/.test(s.posts[0].requestKey),'corte: se declara el primer día del mes con clave de idempotencia');
 check(await panel.getByText('Corte registrado: 01/07/2008.').isVisible(),'corte: confirmación dd/mm/aaaa');await done();}

// 5. Migración 315 no instalada: lo dice, no muestra cifras.
{const {panel,done}=await open({screen:'absence',ownStatus:503});await panel.getByText(/migración 315/).waitFor();check(!(await panel.locator('.own-source-block').count()),'sin 315: avisa y no muestra bloques');await done();}

// 6. Celular: 390 y 320 px.
for(const width of [390,320])for(const screen of Object.keys(PAGES)){const {page:p,panel,done}=await open({screen,width});await panel.locator('.own-source-block').first().waitFor();
 await noOverflow(p,width+' px '+screen);if(screen!=='roster'&&screen!=='leave')check(await panel.locator('.own-source-table thead').first().isHidden(),width+' px '+screen+': tabla en tarjetas');
 await p.screenshot({path:path.join(output,screen+'-'+width+'.png'),fullPage:true});await done();}

await browser.close();
fs.writeFileSync(path.join(output,'checks.json'),JSON.stringify({checks},null,1));
console.log(checks.length+' comprobaciones OK');

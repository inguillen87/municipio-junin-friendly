// Regresión de navegador: «Buscar legajo propio → marcar → Usar este legajo» deja el legajo elegido en las
// pantallas que comparten el selector (encuadre por período y antigüedad salarial), también cuando el control
// periódico de acceso de la pantalla (cada 20 s) está en curso. Shell construido (node scripts/build-friendly.mjs)
// y padrón propio sintético servido por el manejador real; toda API está interceptada y no hay escrituras.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {chromium} from 'playwright';
import {createInternalDataHandler} from '../api/internal-data.js';import {principal,session,TENANT} from '../tests/fixtures/native-employee-synthetic.js';import {roster,id} from '../tests/fixtures/native-roster-synthetic.js';
const origin='https://municontrol.test',root=path.resolve('public'),out=path.resolve('verification/shared-employee-picker');fs.mkdirSync(out,{recursive:true});
assert.ok(fs.existsSync(path.join(root,'nomina-control.html')),'Construí el shell antes: node scripts/build-friendly.mjs');
const caps=['workforce.employee.read','payroll.read','payroll.parameter.read','payroll.parameter.prepare','payroll.parameter.approve','payroll.parameter.audit.read'];
const NUMBER=7,contractId=id(NUMBER),legajo=String(5000+NUMBER),subject='Legajo '+legajo+' · PERSONA SINTÉTICA '+String(NUMBER).padStart(3,'0');
const checks=[],errors=[];
const authBody=()=>({ok:true,authenticated:true,sessionVersion:2,user:{id:'qa-session',email:'qa@example.invalid'},access:{context:'tenant',tenant:{id:TENANT,roleKey:'QA'},tenantCapabilities:caps,platformCapabilities:[],platformRoles:[]},expiresAt:new Date(Date.now()+3600000).toISOString()});
async function nativeRoster(query){
 const all=roster(),{version,origin:source,complete,filters,snapshot,...base}=all,rows=all.rows;
 const data={...base,version:'native-roster.v2',rows:rows.map(r=>({...r,recordKind:'hire'})),total:rows.length,people:rows.length,counts:{active:rows.length,pending_start:0,inactive:0,state_error:0,unknown:0}};
 const cohort={version:'native-directory-snapshot.v1',scope:{...base.scope,database:'synthetic_grh'},total:all.total,imported:0,token:'a'.repeat(64)};
 const handler=createInternalDataHandler({requireCompatibleInternalAccess:async()=>({mode:'managed',principal}),actionMutationSession:()=>session,getInternalSql:async()=>({query:async statement=>[{result:statement.startsWith('SELECT public.native_employee_directory_snapshot')?cohort:data}]}),env:{}});
 const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(s){this.code=s;return this;},json(value){this.value=value;return this;}};
 await handler({method:'GET',query},res);return res;
}
const panels=[
 {task:'encuadre',prefix:'classification',host:'.own-period-classification',dialog:'#periodClassificationPicker',endpoint:'/api/internal-own-period-classification',consult:'refresh'},
 {task:'antiguedad',prefix:'seniority',host:'.own-seniority',dialog:'#salarySeniorityPicker',endpoint:'/api/internal-own-salary-seniority',consult:'refresh'},
];
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{}),args:['--no-sandbox']});
async function scenario(panel,duringCheck){
 const name=panel.task+(duringCheck?' con el control de acceso en curso':' sin otra consulta en curso');
 const context=await browser.newContext({viewport:{width:1440,height:1000},locale:'es-AR',serviceWorkers:'block'});
 const writes=[],consults=[];let holdNextAuth=false,held=null;
 try{
  await context.route('**/*',async route=>{const req=route.request(),u=new URL(req.url());if(u.origin!==origin)return route.abort();
   if(u.pathname.startsWith('/api/')){
    if(req.method()!=='GET'){writes.push(u.pathname);return route.fulfill({status:403,json:{ok:false,error:'Escritura ajena a la prueba sintética.'}});}
    if(u.pathname==='/api/internal-auth'){
     if(holdNextAuth){holdNextAuth=false;let release;const gate=new Promise(r=>release=r);held={release};await gate;}
     return route.fulfill({json:authBody()}).catch(()=>{});
    }
    if(u.pathname==='/api/internal-data'&&u.searchParams.get('resource')==='nativeroster'){const res=await nativeRoster(Object.fromEntries(u.searchParams));return route.fulfill({status:res.code,json:res.value,headers:res.headers});}
    if(u.pathname===panel.endpoint)consults.push(Object.fromEntries(u.searchParams));
    return route.fulfill({status:503,json:{ok:false,error:'Respuesta sintética no disponible.'}});
   }
   const file=path.resolve(root,u.pathname==='/nomina'?'nomina-control.html':'.'+u.pathname);
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.fulfill({status:404,body:''});
   return route.fulfill({body:fs.readFileSync(file),contentType:{'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json'}[path.extname(file)]??'application/octet-stream'});
  });
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(name+': '+e.message));
  const s=k=>page.locator('[data-'+panel.prefix+'-'+k+']'),busy=()=>page.locator(panel.host).getAttribute('aria-busy');
  await page.goto(origin+'/nomina#'+panel.task);await s('picker').waitFor({state:'visible'});
  await page.waitForFunction(sel=>document.querySelector(sel)?.disabled===false,'[data-'+panel.prefix+'-target]');
  await page.waitForFunction(sel=>document.querySelector(sel)?.getAttribute('aria-busy')==='false',panel.host);
  assert.equal(await s('subject').innerText(),'No hay un legajo seleccionado.');
  await s('picker').click();const picker=page.locator(panel.dialog);await picker.waitFor({state:'visible'});
  await picker.getByLabel('Nombre, apellido o legajo').fill(legajo);await picker.getByRole('button',{name:'Buscar',exact:true}).click();
  await picker.locator('.picker-row').first().waitFor();assert.equal(await picker.locator('.picker-row').count(),1);
  const radio=picker.getByRole('radio',{name:'Seleccionar PERSONA SINTÉTICA '+String(NUMBER).padStart(3,'0')+' · '+legajo});
  if(duringCheck){
   // The screen's own 20-second access check: its /api/internal-auth is held open while the person chooses.
   holdNextAuth=true;await page.waitForFunction(sel=>document.querySelector(sel)?.getAttribute('aria-busy')==='true',panel.host,{timeout:30000});
   assert.ok(held,'el control periódico de acceso quedó retenido');
  }
  await radio.check();
  assert.equal(await radio.isChecked(),true);
  const apply=picker.locator('[data-picker-apply]');
  assert.equal(await apply.innerText(),'Usar este legajo',name+': marcar el radio actualiza la selección');assert.equal(await apply.isEnabled(),true);
  await apply.click();await picker.waitFor({state:'hidden'});
  assert.equal(await s('subject').innerText(),subject,name+': la pantalla muestra el legajo elegido');
  if(duringCheck){assert.equal(await busy(),'false','el control superado no deja la pantalla ocupada');held.release();held=null;await page.waitForTimeout(300);assert.equal(await s('subject').innerText(),subject,'la respuesta tardía del control superado no borra la elección');}
  await s('period').fill('2026-09');await page.waitForFunction(sel=>document.querySelector(sel)?.getAttribute('aria-busy')==='false',panel.host);
  await s(panel.consult).click();
  await page.waitForFunction(sel=>document.querySelector(sel)?.getAttribute('aria-busy')==='false',panel.host);
  await page.waitForTimeout(200);
  const asked=consults.find(q=>q.resource==='bootstrap');
  assert.ok(asked,name+': «Consultar» pide la consulta del legajo elegido');assert.equal(asked.contractId,contractId);assert.equal(asked.period,'2026-09');
  assert.notEqual(await s('status').innerText(),'Elegí un legajo propio y un período válido para consultar.');
  assert.deepEqual(writes,[]);
  if(!duringCheck)await page.screenshot({path:path.join(out,panel.task+'.png')});
  checks.push(name);
 }finally{held?.release();await context.close();}
}
try{
 for(const panel of panels.filter(p=>!process.env.PICKER_PANELS||process.env.PICKER_PANELS.split(',').includes(p.task)))for(const duringCheck of [false,true])await scenario(panel,duringCheck);
 assert.deepEqual(errors,[]);
 const result={ok:true,checksPassed:checks.length,checks,errors,syntheticOnly:true,writes:0};
 fs.writeFileSync(path.join(out,'browser.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result,null,2));
}catch(error){fs.writeFileSync(path.join(out,'error.txt'),String(error.stack));throw error;}finally{await browser.close();}

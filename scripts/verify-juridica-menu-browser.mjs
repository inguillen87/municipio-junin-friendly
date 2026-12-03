// Verificación rápida en navegador (sesión y API sintéticas) a 390 px: accesos jurídicos y Tablero en el menú y en el buscador.
// Uso: node scripts/build-friendly.mjs && node scripts/verify-juridica-menu-browser.mjs <carpeta-de-capturas>
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {chromium} from 'playwright';
const root=path.resolve('public'),origin='https://areas.test',out=process.argv[2];
const base=['workforce.summary.read','workforce.employee.read','payroll.read','attendance.read','management.analytics.read'];
const browser=await chromium.launch({headless:true});const results=[];
try{
 for(const [name,caps] of [['con-juridica',[...base,'legal.norm.read']],['sin-juridica',base]]){
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block',locale:'es-AR',isMobile:true,hasTouch:true});
  await context.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
   if(u.pathname==='/api/internal-auth')return route.fulfill({json:{ok:true,authenticated:true,user:{email:'qa@example.invalid',name:'Operador QA',role:'ADMIN_INTERNO'},access:{tenantCapabilities:caps,platformCapabilities:[],platformRoles:[]}}});
   if(u.pathname.startsWith('/api/'))return route.fulfill({json:{ok:true,data:[]}});
   const file=path.join(root,u.pathname==='/'?'index.html':decodeURIComponent(u.pathname));
   if(fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
   return route.fulfill({status:404,body:'no'});});
  const page=await context.newPage();await page.goto(origin+'/centro-ayuda.html');
  await page.locator('[data-work-area-nav]').waitFor({state:'attached',timeout:30000});const opener=page.locator('#menuButton');if(await opener.isVisible())await opener.click();await page.waitForTimeout(400);
  const toggle=page.locator('.mc-work-toggle');if(await toggle.isVisible())await toggle.click();
  const legal=page.locator('[data-work-area="juridica"]'),control=page.locator('[data-work-area="control"]');
  const visibleIn=async g=>{if(!(await g.isVisible()))return [];const s=g.locator(':scope > summary');if(await g.evaluate(n=>n.tagName==='DETAILS'&&!n.open))await s.click();return (await g.locator('a[href]:visible').allInnerTexts()).map(t=>t.trim());};
  const legalItems=await visibleIn(legal),controlItems=await visibleIn(control);
  await page.screenshot({path:path.join(out,name+'-menu-390.png'),fullPage:false});
  await page.fill('#mcWorkAreaSearch','expediente');await page.waitForTimeout(300);
  const hits=(await page.locator('.mc-work-shortcut:visible').allInnerTexts()).map(t=>t.trim());
  await page.screenshot({path:path.join(out,name+'-buscador-390.png')});
  const width=await page.evaluate(()=>document.documentElement.scrollWidth);
  results.push({name,legalItems,controlItems,searchExpediente:hits,scrollWidth:width});
  await context.close();
 }
}finally{await browser.close();}
console.log(JSON.stringify(results,null,1));
const [withLegal,withoutLegal]=results;
for(const label of ['Registro normativo','Revisión documental','Asuntos jurídicos','Expedientes','Agenda de seguimientos','Contratos','Obligaciones contractuales','Agenda contractual','Relaciones entre normas','Coordinación jurídica','Centro de alertas jurídicas'])assert.ok(withLegal.legalItems.includes(label),label);
for(const r of results){assert.ok(r.controlItems.includes('Tablero del Intendente'));assert.ok(r.controlItems.includes('Alertas'));assert.ok(r.scrollWidth<=390,'sin desborde horizontal');}
assert.equal(withoutLegal.legalItems.length,0,'sin permiso jurídico no se ve ningún acceso jurídico');
assert.ok(withLegal.searchExpediente[0]?.startsWith('Expedientes jurídicos'));assert.ok(!withoutLegal.searchExpediente.some(t=>t.startsWith('Expedientes jurídicos')),'el buscador no ofrece pantallas jurídicas sin permiso');
console.log('OK verificación 390 px');

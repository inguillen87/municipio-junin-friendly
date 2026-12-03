// «Entregas de la oficina»: la pantalla existe, se monta en Liquidaciones, el buscador la encuentra y está publicada.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {menuShortcuts,MENU_SHORTCUTS} from '../assets/work-area-model.js';
import {OWN_MANUAL_GUIDE,OWN_MANUAL_ANCHOR} from '../assets/own-manual-deliveries-panel.js';
import {OWN_MANUAL_AGENDA,OWN_MANUAL_AGENDA_RULES,OWN_MANUAL_AGENDA_RECEIPTS,OWN_MANUAL_AGENDA_ROLES,OWN_MANUAL_PRESENTISMO,OWN_MANUAL_INPUT_FILES,ownManualAgendaMarkdown,presentismoQuantity} from '../assets/own-manual-agenda.js';

const HREF='/nomina#'+OWN_MANUAL_ANCHOR;
test('el buscador del menú lleva a las entregas con las palabras de la oficina, sin tapar atajos existentes',()=>{
 for(const query of ['embargo','embargos','670','609','tope 45','excedidos','agenda del mes','presentismo','arraigo','garantia','juzgado','galeno','casa de gobierno','planilla informativa','canon','cuota alimentaria','seos','preliquidacion','rendicion jardines','ddjj de cargos'])
  assert.ok(menuShortcuts(query).some(s=>s.href===HREF),'«'+query+'» no encuentra las entregas de la oficina');
 assert.equal(menuShortcuts('embargos')[0].href,HREF);
 assert.equal(MENU_SHORTCUTS.filter(s=>s.href===HREF).length,1);
 assert.equal(menuShortcuts('banco')[0].href,'/nomina#banco');assert.equal(menuShortcuts('931')[0].href,'/nomina#f931');
 assert.equal(menuShortcuts('mutual')[0].href,'/nomina#archivos-entidades');assert.equal(menuShortcuts('art')[0].href,'/nomina#art');
 assert.equal(menuShortcuts('cajas')[0].href,'/nomina#conciliacion');
});

test('cada entrega explica en tres pasos qué es, a quién se envía y qué revisar',()=>{
 assert.deepEqual(Object.keys(OWN_MANUAL_GUIDE),['embargos','tope','cajas','art','gobierno','seos']);
 for(const [key,g]of Object.entries(OWN_MANUAL_GUIDE)){
  assert.ok(g.title.length>5&&g.title.length<80,key+'.title');
  for(const field of ['what','who','check'])assert.ok(typeof g[field]==='string'&&g[field].length>20&&g[field].length<420,key+'.'+field);
  // Castellano rioplatense y sin jerga técnica.
  assert.doesNotMatch(g.what+g.who+g.check,/\b(snapshot|hash|JSON|endpoint|payload|tenant)\b/i);
 }
 const panel=fs.readFileSync('assets/own-manual-deliveries-panel.js','utf8');
 assert.match(panel,/Qué es\./);assert.match(panel,/A quién se envía\./);assert.match(panel,/Qué revisar antes de enviar\./);
 // La pantalla no escribe en el servidor: sólo lecturas GET por los caminos de cierres propios y el padrón.
 assert.doesNotMatch(panel,/method:\s*'(POST|PUT|PATCH|DELETE)'/);assert.match(panel,/loadOwnManualSource/);assert.match(panel,/ownManualSourceIsCurrent/);
});

test('los textos dicen lo que respondió la evidencia: el 45 % es una revisión, los Word de embargos son listados para Cajas y la planilla va a SIPRESS',()=>{
 const g=OWN_MANUAL_GUIDE;
 assert.equal(g.tope.title,'Revisión de descuentos contra el 45 %');assert.match(g.tope.what,/revisión manual .* antes de cerrar la mensual/);assert.match(g.tope.what,/No es un tope: ni el sistema anterior ni MuniControl recortan nada, y no se encontró la norma municipal/);
 assert.match(g.tope.who,/Los embargos cuentan en lo retenido pero no se tocan/);assert.match(g.tope.check,/«EXCEDIDOS».*«RECORTE SUGERIDO»/);
 assert.match(g.embargos.what,/se liquida por fuera: el alimentario \(670\) es un importe que se calcula en esta planilla y se carga como novedad/);
 assert.match(g.embargos.who,/van al expediente de Cajas: no son notas a los juzgados\. El listado de CBU es para Tesorería, que hace una transferencia por embargo desde Banco Nación/);
 assert.match(g.gobierno.who,/«Anexo» en SIPRESS, la web de la Contaduría General de la Provincia/);assert.match(g.gobierno.check,/cantidad de registros de cada «Expo»; el total general es la suma simple/);
 const panel=fs.readFileSync('assets/own-manual-deliveries-panel.js','utf8'),exportFile=fs.readFileSync('assets/own-manual-embargos-export.js','utf8');
 assert.doesNotMatch(panel,/note:'nota'\}|notas van a Tesorería|Se presenta firmada a Casa de Gobierno|Controlar el tope/);assert.match(panel,/listado para el expediente de Cajas/);assert.match(exportFile,/No son notas a los juzgados/);
});

test('Agenda del mes: día por día qué se produce, con qué, a quién va y cuándo vence; igual en la pantalla y en el documento',()=>{
 assert.equal(OWN_MANUAL_AGENDA.length,13);
 assert.deepEqual(OWN_MANUAL_AGENDA.map(s=>s.days),['1 al 3','4 al 14','10 al 14','11 al 14','18 al 21','24','25','26','27','28','31','1 del mes siguiente','Sin día fijo']);
 const items=OWN_MANUAL_AGENDA.flatMap(s=>s.items);assert.ok(items.length>=45);
 for(const s of OWN_MANUAL_AGENDA){assert.ok(s.title.length>5&&s.rule.length>5&&s.items.length>0,s.days);for(const i of s.items)for(const key of ['what','tool','to','deadline'])assert.ok(typeof i[key]==='string'&&i[key].length>3,s.days+' · '+key);}
 // Los lugares de MuniControl que nombra existen en el menú.
 const labels=MENU_SHORTCUTS.map(x=>x.label??x[0]).join(' | ');
 for(const i of items)if(i.where){const [area,screen]=i.where.split(' → ');assert.ok(['Liquidaciones','Entregas de la oficina'].includes(area),i.where);if(area==='Liquidaciones')assert.ok(labels.includes(screen),'no existe la pantalla «'+screen+'»');}
 const all=JSON.stringify([OWN_MANUAL_AGENDA,OWN_MANUAL_AGENDA_RULES,OWN_MANUAL_AGENDA_RECEIPTS,OWN_MANUAL_AGENDA_ROLES,OWN_MANUAL_PRESENTISMO,OWN_MANUAL_INPUT_FILES]);
 // Hechos institucionales: destinatarios y plazos de la evidencia.
 for(const expected of [/Contaduría General de la Provincia/,/SIPRESS/,/Provincia ART/,/Banco de la Nación Argentina/,/Banco Credicoop/,/Banco Santander/,/Caja de Seguro Mutual de Mendoza/,/OSEP/,/Dirección de Educación Privada/,/H\. Tribunal de Cuentas de Mendoza \(Acuerdo 2988, t\.o\. 6222, arts\. 19 y 29\)/,/Último día hábil del segundo mes siguiente/,/dos días hábiles antes del pago/i,/Día 3: es a mes vencido/,/una transferencia por embargo desde Banco Nación/,/Recursos Humanos/,/Tesorería/])assert.match(all,expected);
 // Sin datos de personas: ni corridas largas de dígitos, ni importes, ni correos.
 assert.doesNotMatch(all,/\d{5,}|\$ ?\d|@|\d{1,3}\.\d{3},\d{2}/);
 assert.equal(OWN_MANUAL_AGENDA_RULES.length,8);assert.equal(OWN_MANUAL_AGENDA_RECEIPTS.length,5);assert.equal(OWN_MANUAL_AGENDA_ROLES.length,5);
 // El documento publicado es exactamente lo que genera el módulo: no se edita a mano.
 const doc=fs.readFileSync('docs/OFICINA_LIQUIDACIONES_AGENDA_MENSUAL.md','utf8');assert.equal(doc,ownManualAgendaMarkdown());
 assert.match(doc,/^# Oficina de Liquidaciones · agenda del mes/);assert.match(doc,/### Día 27 · Día de pago/);assert.match(doc,/\| Qué se produce \| Con qué \| A quién va \| Plazo y constancia \| Dónde está en MuniControl \|/);
 for(const i of items)assert.ok(doc.includes(i.what.replaceAll('|','\\|')),i.what);
 // La pantalla la muestra sin depender de los cierres.
 const panel=fs.readFileSync('assets/own-manual-deliveries-panel.js','utf8'),html=panel.slice(panel.indexOf('const HTML=`'),panel.indexOf('export function mountOwnManualDeliveries'));
 assert.ok(html.indexOf('data-manual-section="agenda"')<html.indexOf('data-manual-deliveries hidden'));assert.match(html,/Agenda del mes: qué se hace cada día, con qué, para quién y cuándo vence/);
 assert.match(panel,/OWN_MANUAL_AGENDA\)\{const d=node\('details'\)/);
});

test('presentismo: la nota de Recursos Humanos trae el porcentaje a descontar y se carga como cantidad del concepto 144',()=>{
 assert.equal(OWN_MANUAL_PRESENTISMO.concept,'144');
 assert.deepEqual(OWN_MANUAL_PRESENTISMO.rows.map(r=>[r.note,r.discount,r.quantity]),[['No figura en la nota',0,30],['33 %',33,29],['50 %',50,28],['100 %',100,null]]);
 assert.equal(presentismoQuantity(0),30);assert.equal(presentismoQuantity('33'),29);assert.equal(presentismoQuantity('33 %'),29);assert.equal(presentismoQuantity(50),28);assert.equal(presentismoQuantity('100%'),null);
 for(const bad of [25,'',' ','treinta',66])assert.throws(()=>presentismoQuantity(bad),/sólo trae 33 %, 50 % o 100 %/);
 const html=fs.readFileSync('assets/own-manual-deliveries-panel.js','utf8');assert.match(html,/data-manual-section="presentismo"/);assert.match(html,/No es una entrega de la oficina: es un insumo/);
 assert.match(ownManualAgendaMarkdown(),/\| 33 % \| 29 \| Se le descuenta un tercio \|/);assert.match(ownManualAgendaMarkdown(),/\| 100 % \| no se carga \|/);
});

test('arraigo (97) y garantía (195) quedan documentados como archivos de entrada, con su cálculo y dónde se hacen ahora en MuniControl',()=>{
 assert.deepEqual(OWN_MANUAL_INPUT_FILES.map(f=>f.concept),['195','97']);const [garantia,arraigo]=OWN_MANUAL_INPUT_FILES;
 assert.match(garantia.how,/remunerativo \(993\) − ítem aula \(70\)/);assert.match(garantia.how,/mínimo × horas ÷ 18/);assert.match(garantia.how,/diferencia × 0,81/);assert.match(garantia.how,/20 años o más.*199/);assert.match(garantia.how,/J42 suma el ítem aula/);
 assert.match(garantia.files,/dos archivos TXT de 18 posiciones con el mismo nombre.*Jardines \(J55\).*día 10.*J42, del día 13/);
 assert.match(garantia.missing,/Arraigo y garantía docentes.*mínimos del mes.*convenios 5, 12, 13 y 14.*no supone cero/);
 assert.match(arraigo.how,/Ley 9598.*repartición 40 de la J42: son los segundos legajos de las docentes de Jardines/);assert.match(arraigo.missing,/porcentaje del mes anterior/);assert.match(arraigo.missing,/se cuentan una sola vez por persona/);
 const html=fs.readFileSync('assets/own-manual-deliveries-panel.js','utf8');assert.match(html,/data-manual-section="insumos"/);assert.match(html,/son archivos que entran, no entregas/);assert.match(html,/ahora los calcula MuniControl/);
});

test('la pantalla se monta en Liquidaciones (Reportes) con su ancla y todos sus archivos están publicados',()=>{
 const navigation=fs.readFileSync('assets/payroll-navigation.js','utf8'),build=fs.readFileSync('scripts/build-friendly.mjs','utf8'),workspace=fs.readFileSync('assets/task-workspace.js','utf8');
 assert.match(navigation,/import \{mountOwnManualDeliveries\} from '\.\/own-manual-deliveries-panel\.js';/);
 assert.match(navigation,/mountOwnManualDeliveries\(deliveries\);report\.append\(deliveries\);/);
 assert.match(workspace,/document\.getElementById\(key\);if\(target&&panel\.contains\(target\)\)\{activate\(id\)/);
 for(const file of fs.readdirSync('assets').filter(name=>name.startsWith('own-manual-')))assert.ok(build.includes("'assets/"+file+"'"),file+' no está en la lista de publicación');
});

test('cada control que usa la pantalla existe en su formulario',()=>{
 const panel=fs.readFileSync('assets/own-manual-deliveries-panel.js','utf8'),html=panel.slice(panel.indexOf('const HTML=`'),panel.indexOf('export function mountOwnManualDeliveries'));
 const used=new Set([...panel.matchAll(/\$\('([a-z-]+)'\)/g)].map(m=>m[1]));
 assert.ok(used.size>=25);
 for(const key of used)assert.match(html,new RegExp('data-manual-'+key+'[ >=]'),'falta el control data-manual-'+key);
 for(const key of ['emb','tope','cajas','art','gob','seos'])assert.match(html,new RegExp('data-manual-'+key+'-out'));
});

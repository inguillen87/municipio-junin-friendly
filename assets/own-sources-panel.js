// Panel «con fuente propia» (migración 315) para Estructura, Ausentismo, Licencias y el padrón. Se monta solo en cada
// elemento [data-own-source="structure|absence|leave|roster"], fuera de las secciones que dependen de GRH en vivo: si GRH
// no responde, este panel igual funciona. Cada bloque dice su procedencia; lo que falta se dice («Sin datos propios
// todavía: cargá…»), nunca se muestra como 0.
import {OWN_SOURCES_ENDPOINT as endpoint,OWN_SOURCE_LABEL,ARCHIVE_SOURCE_LABEL,SCREEN_TITLES,defaultRange,currentPeriod,isPeriod,monthsBetween,OWN_SOURCE_MAX_MONTHS,
 periodLabel,periodLongLabel,dayLabel,instantLabel,countLabel,valueText,reasonLabel,cutoverText,blocksOf,monthlyRows,parsePeriod,NO_DATA} from './own-sources-model.js';
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=text;if(cls)n.className=cls;return n;};
const badge=(label,source)=>{const b=node('p',label,'own-source-badge');b.dataset.source=source;return b;};
function facts(pairs){const dl=node('dl',null,'own-source-facts');for(const [k,v] of pairs){dl.append(node('dt',k),node('dd',v));}return dl;}
function table(caption,head,rows){
 const t=node('table',null,'own-source-table');t.append(node('caption',caption));
 const th=node('thead');const tr=node('tr');for(const h of head)tr.append(node('th',h));th.append(tr);t.append(th);
 const tb=node('tbody');for(const r of rows){const row=node('tr');r.forEach((c,i)=>{const td=node('td',c);td.dataset.label=head[i];row.append(td);});tb.append(row);}t.append(tb);return t;
}
function groupList(title,items){
 const box=node('div',null,'own-source-group');box.append(node('h4',title));
 if(!items?.length){box.append(node('p',NO_DATA,'own-source-missing-inline'));return box;}
 const ul=node('ul');for(const it of items.slice(0,8))ul.append(node('li',it.label+': '+countLabel(it.count)));box.append(ul);return box;
}
async function getJson(fetchImpl,url,init){
 const r=await fetchImpl(url,{credentials:'same-origin',headers:{accept:'application/json',...(init?.headers??{})},...init});
 let body=null;try{body=await r.json();}catch{}
 if(!r.ok||!body?.ok)throw Object.assign(new Error(body?.error||'No se pudo leer la fuente propia.'),{status:r.status,code:body?.code});
 return body.data;
}
export function mountOwnSources(container,{screen=container?.dataset?.ownSource,fetchImpl=(...a)=>fetch(...a),now=()=>new Date(),uuid=()=>crypto.randomUUID()}={}){
 if(!container||!SCREEN_TITLES[screen]||container.querySelector('.own-source'))return null;
 const host=node('section',null,'own-source');host.dataset.screen=screen;const titleId='ownSourceTitle-'+screen;host.setAttribute('aria-labelledby',titleId);
 const head=node('header',null,'own-source-head');const h=node('h2',SCREEN_TITLES[screen]);h.id=titleId;head.append(h);
 const cut=node('p','Consultando el corte…','own-source-cutover');cut.setAttribute('aria-live','polite');head.append(cut);
 const archiveNote=node('p',null,'own-source-note');archiveNote.hidden=true;head.append(archiveNote);
 host.append(head);
 const form=node('form',null,'own-source-range');form.setAttribute('aria-label','Período consultado');
 const range=defaultRange(now()),year=currentPeriod(now()).slice(0,4);
 // Meses como texto mm/aaaa (no <input type=month>, que se muestra con el idioma del navegador).
 const field=(label,name,type,value)=>{const l=node('label');l.append(node('span',label));const i=node('input');i.name=name;i.type=type==='month'?'text':type;i.value=type==='month'?periodLabel(value):value;
  if(type==='month'){i.placeholder='mm/aaaa';i.pattern='\\d{1,2}/\\d{4}';i.autocomplete='off';}if(type==='number'){i.min='2000';i.max='2099';i.step='1';i.inputMode='numeric';}l.append(i);return l;};
 if(screen==='structure'||screen==='absence'){form.append(field('Desde (mm/aaaa)','from','month',range.from),field('Hasta (mm/aaaa)','to','month',range.to));}
 if(screen==='structure'||screen==='leave')form.append(field(screen==='structure'?'Planta del año':'Año','year','number',year));
 if(screen!=='roster'){const b=node('button','Consultar');b.type='submit';form.append(b);host.append(form);}
 const status=node('p',null,'own-source-status');status.setAttribute('role','status');host.append(status);
 const missing=node('ul',null,'own-source-missing');missing.setAttribute('aria-label','Datos propios que faltan');host.append(missing);
 const body=node('div',null,'own-source-body');host.append(body);
 const declare=node('details',null,'own-source-declare');declare.hidden=true;host.append(declare);
 container.append(host);
 function renderMissing(list){missing.replaceChildren(...(list??[]).map(m=>{const li=node('li',m.text);li.dataset.key=m.key;return li;}));}
 function renderCutover(c){
  cut.textContent=cutoverText({cutover:c?.cutover});
  if(c?.cutover?.declaredBy)cut.textContent+=' Declarado por '+c.cutover.declaredBy+' el '+instantLabel(c.cutover.declaredAt)+'.';
  if(c?.archive){archiveNote.hidden=false;archiveNote.textContent=ARCHIVE_SOURCE_LABEL+': respaldo del '+(dayLabel(c.archive.sourceCompletedOn)||'(fecha no informada)')+', meses '+periodLabel(c.archive.regularFirstPeriod)+' a '+periodLabel(c.archive.regularLastPeriod)+', aprobado por '+(c.archive.approvedBy||'—')+'.';}
  else{archiveNote.hidden=false;archiveNote.textContent='Sin archivo histórico de GRH aprobado: los meses anteriores al corte no se pueden consultar todavía.';}
  declare.hidden=!c?.canDeclare;if(c?.canDeclare&&!declare.childElementCount)buildDeclare(c);
 }
 function buildDeclare(c){
  declare.append(node('summary','Declarar la fecha de corte'));
  const f=node('form');const p=node('p','Desde el primer día del mes elegido, estas pantallas leen MuniControl; antes, el archivo histórico de GRH. Queda registrado quién lo declaró y por qué.','own-source-note');
  const month=field('Mes del corte (mm/aaaa)','cutover','month',c.suggestedPeriod||currentPeriod(now()));const reason=node('label');reason.append(node('span','Motivo (10 a 500 caracteres)'));const ta=node('textarea');ta.name='reason';ta.rows=2;ta.maxLength=500;ta.required=true;reason.append(ta);
  const b=node('button','Declarar corte');b.type='submit';const out=node('p',null,'own-source-status');out.setAttribute('role','status');
  f.append(p,month,reason,b,out);declare.append(f);
  f.addEventListener('submit',async e=>{e.preventDefault();const m=parsePeriod(f.elements.cutover.value);
   if(!isPeriod(m)){out.textContent='Escribí el mes como mm/aaaa (por ejemplo 07/2026).';return;}
   b.disabled=true;out.textContent='Registrando…';
   try{await getJson(fetchImpl,endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({cutoverOn:m+'-01',reason:f.elements.reason.value.trim(),requestKey:uuid()})});out.textContent='Corte registrado: '+dayLabel(m+'-01')+'.';await load();}
   catch(err){out.textContent=err.message;}finally{b.disabled=false;}
  });
 }
 function renderStructure(d){
  for(const b of blocksOf(d)){
   const box=node('article',null,'own-source-block');box.dataset.source=b.source;box.append(badge(b.label,b.source));
   if(b.source==='grh_archive'){
    if(!b.data.available){box.append(node('p',b.data.text,'own-source-missing-inline'));body.append(box);continue;}
    box.append(table('Legajos con historia en GRH por mes',['Mes','Legajos','Áreas principales'],monthlyRows({archive:b.data},'structure').map(r=>[periodLabel(r.period),...r.values])));
   }else{
    const o=b.data;
    box.append(facts([['Al día',dayLabel(o.asOf)],['Legajos propios activos',o.roster?countLabel(o.roster.active)+' de '+countLabel(o.roster.contracts):NO_DATA],
     ['Catálogo de empleo',o.catalog?'Revisión '+countLabel(o.catalog.revision)+' · '+countLabel(o.catalog.items)+' entradas':NO_DATA],
     ['Planta '+(o.budget?.year??''),o.budget?countLabel(o.budget.positions)+' cargos · '+countLabel(o.budget.teachingHours)+' horas cátedra · '+countLabel(o.budget.contractedStaff)+' contratados · '+countLabel(o.budget.assignedContracts)+' legajos con cargo':NO_DATA]]));
    if(o.roster){const g=node('div',null,'own-source-groups');g.append(groupList('Por convenio',o.roster.byAgreement),groupList('Por repartición',o.roster.byOrganization),groupList('Por sector',o.roster.bySector));box.append(g);}
    if(o.monthly?.length)box.append(table('Activos por mes (MuniControl)',['Mes','Activos','Encuadre presupuestario'],monthlyRows({own:o},'structure').map(r=>[periodLabel(r.period),...r.values])));
   }
   body.append(box);
  }
 }
 function renderAbsence(d){
  for(const b of blocksOf(d)){
   const box=node('article',null,'own-source-block');box.dataset.source=b.source;box.append(badge(b.label,b.source));
   if(b.source==='grh_archive'){box.append(node('p',b.data.text,'own-source-missing-inline'));
    if(b.data.monthly?.length)box.append(table('Lo que tiene el archivo de GRH por mes',['Mes','Ausencias','Legajos con recibo'],monthlyRows({archive:b.data},'absence').map(r=>[periodLabel(r.period),...r.values])));}
   else{
    box.append(facts([['Preparte (áreas de reloj)',b.data.preparte?countLabel(b.data.preparte.contracts)+' legajos desde '+dayLabel(b.data.preparte.effectiveFrom):NO_DATA]]));
    if(b.data.monthly?.length)box.append(table('Licencias aprobadas y excepciones por mes (MuniControl)',['Mes','Licencias propias','Relojes'],monthlyRows({own:b.data},'absence').map(r=>[periodLabel(r.period),...r.values])));
    const reasons=new Map();for(const m of b.data.monthly??[])for(const r of m.leaves?.byReason??[])reasons.set(r.reason,(reasons.get(r.reason)??0)+r.days);
    if(reasons.size)box.append(groupList('Días por motivo en el período',[...reasons].map(([r,n])=>({label:reasonLabel(r),count:n}))));
   }
   body.append(box);
  }
 }
 function renderLeave(d){
  for(const b of blocksOf(d)){
   const box=node('article',null,'own-source-block');box.dataset.source=b.source;box.append(badge(b.label,b.source));
   if(b.source==='grh_archive'){box.append(node('p',b.data.text,'own-source-missing-inline'));
    if(b.data.available)box.append(facts([['Meses',(b.data.periods??[]).map(periodLabel).join(', ')],['Legajos del archivo',valueText(b.data.legajos)],['Con fecha de ingreso',valueText(b.data.withEntryDate)]]));}
   else{const o=b.data,c=o.consumption;
    box.append(facts([['Año',String(o.year)],['Legajos propios vigentes en el año',valueText(o.contracts)],['Con fecha de ingreso',valueText(o.withStartDate)],['Saldos declarados aprobados',valueText(o.approvedProfiles)],
     ['Licencias tomadas',c?countLabel(c.requests)+' solicitudes · '+countLabel(c.days)+' días · '+countLabel(c.people)+' personas (desde '+periodLongLabel(c.from)+')':NO_DATA]]));
    if(c?.byReason?.length)box.append(groupList('Días por motivo',c.byReason.map(r=>({label:reasonLabel(r.reason),count:r.days}))));}
   body.append(box);
  }
 }
 function renderRoster(d){
  const box=node('article',null,'own-source-block');box.dataset.source='municontrol';box.append(badge(d.lastClose?.label??OWN_SOURCE_LABEL,'municontrol'));
  box.append(facts([['Activos propios hoy',valueText(d.active)],['Liquidables (en el último cierre propio)',d.lastClose?countLabel(d.liquidable):NO_DATA],
   ['Brecha (activos fuera del cierre)',d.lastClose?countLabel(d.gap):NO_DATA],['Último cierre propio',d.lastClose?periodLongLabel(d.lastClose.period)+' · '+countLabel(d.lastClosed)+' legajos · cerrado el '+instantLabel(d.lastClose.closedAt):NO_DATA]]));
  body.append(box);
 }
 async function load(){
  status.textContent='Consultando la fuente propia…';body.replaceChildren();
  try{
   let url=endpoint+'?resource='+screen;
   if(screen==='structure'||screen==='absence'){const from=parsePeriod(form.elements.from.value),to=parsePeriod(form.elements.to.value);
    if(!from||!to){status.textContent='Escribí los meses como mm/aaaa (por ejemplo 01/2026).';return;}
    if(monthsBetween(from,to)<0||monthsBetween(from,to)>=OWN_SOURCE_MAX_MONTHS){status.textContent='Elegí de 1 a 36 meses (desde ≤ hasta).';return;}
    url+='&from='+from+'&to='+to;}
   if(screen==='structure'||screen==='leave'){const y=form.elements.year.value;if(!/^20\d{2}$/.test(y)){status.textContent='Elegí un año entre 2000 y 2099.';return;}url+='&year='+y;}
   const [c,d]=await Promise.all([getJson(fetchImpl,endpoint+'?resource=cutover&screen='+screen),getJson(fetchImpl,url)]);
   renderCutover(c);renderMissing(d.missing);
   ({structure:renderStructure,absence:renderAbsence,leave:renderLeave,roster:renderRoster})[screen](d);
   status.textContent='Consultado el '+instantLabel(now().toISOString())+'.';
  }catch(err){status.textContent=err.message;renderMissing([]);}
 }
 form.addEventListener('submit',e=>{e.preventDefault();load();});
 load();
 return {host,load};
}
function autoMount(){for(const el of document.querySelectorAll('[data-own-source]'))mountOwnSources(el);}
if(typeof document!=='undefined'){if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',autoMount,{once:true});else autoMount();}

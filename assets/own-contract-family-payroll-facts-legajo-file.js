// Declaración familiar desde un archivo por legajo (CSV) para «Declarar para quienes elegís».
// El archivo no trae identidades internas: cada legajo se ubica en el padrón consultado del período y sus contratos
// forman la selección. Nada se completa solo: una celda vacía es «sin informar», un legajo repetido o con más de un
// contrato detiene la lectura, y los legajos que no están en el padrón se informan y quedan afuera (como en novedades).
// Lo que se lea queda como propuesta de la selección; la aprueba otra persona en el mismo circuito de siempre.
import {FAMILY_PAYROLL_FACTS_MAX_BYTES,FAMILY_PAYROLL_FACTS_MAX_ROWS,familyPayrollFactsDefinition} from './own-contract-family-payroll-facts-model.js';
import {FAMILY_FACT_FIELDS} from './own-contract-family-payroll-facts-workspace.js';
import {familySelectedBootstrap} from './own-contract-family-payroll-facts-selection.js';
import {salarySerialized,SalaryInputError} from './native-salary-catalog-model.js';

export const FAMILY_LEGAJO_CSV_HEADER=Object.freeze(['legajo',...FAMILY_FACT_FIELDS.map(f=>f.column),'meses_ajuste_prenatal','region','promedio_semestral','fecha_constancia','constancia']);
const fail=(message,issues=[])=>{throw Object.assign(new SalaryInputError('FAMILY_FACTS_LEGAJO_FILE_INVALID',message),{issues});};
const legajoKey=v=>v.trim();

function cells(text){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>FAMILY_PAYROLL_FACTS_MAX_BYTES)fail('El archivo supera 4 MiB. No se leyó ninguna fila.');
 if(text.charCodeAt(0)===0xfeff)text=text.slice(1);
 const rows=[];let row=[],value='',quoted=false,closed=false,started=false,line=1,rowLine=1;
 const field=()=>{row.push(closed?value:value.trim());value='';closed=false;started=false;};
 const record=()=>{field();if(row.some(c=>c!==''))rows.push({line:rowLine,cells:row});row=[];rowLine=line;if(rows.length>FAMILY_PAYROLL_FACTS_MAX_ROWS+1)fail('El archivo supera 10.000 legajos. No se recortó.');};
 for(let n=0;n<text.length;n++){
  const c=text[n];
  if(quoted){if(c==='"'){if(text[n+1]==='"'){value+='"';n++;}else{quoted=false;closed=true;}}else{if(c==='\n')line++;value+=c;}continue;}
  if(c===';'){field();continue;}
  if(c==='\n'||c==='\r'){if(c==='\r'&&text[n+1]==='\n')n++;line++;record();continue;}
  if(closed){if(c===' ')continue;fail('Hay caracteres después de una celda entre comillas (renglón '+line+').');}
  if(c==='"'){if(value.trim()!=='')fail('Hay comillas dentro de una celda sin delimitar (renglón '+line+').');value='';quoted=true;started=true;}else{value+=c;started=true;}
 }
 if(quoted)fail('El archivo tiene una celda sin cerrar.');if(row.length||started||closed||value)record();
 return rows;
}

/** Lee el archivo completo o nada. Devuelve una fila por legajo con su declaración ya verificada para el período. */
export function readFamilyLegajoFile(text,period){
 const rows=cells(text);
 if(!rows.length||salarySerialized(rows[0].cells)!==salarySerialized([...FAMILY_LEGAJO_CSV_HEADER]))fail('La cabecera no coincide con el archivo por legajo de asignaciones familiares: '+FAMILY_LEGAJO_CSV_HEADER.join(';'));
 const out=[],issues=[],seen=new Map(),n=FAMILY_FACT_FIELDS.length;
 for(const {line,cells:c} of rows.slice(1)){
  if(c.length!==FAMILY_LEGAJO_CSV_HEADER.length){issues.push({line,message:'tiene '+c.length+' columnas y se esperan '+FAMILY_LEGAJO_CSV_HEADER.length});continue;}
  const legajo=legajoKey(c[0]);
  if(!/^[0-9A-Za-z][0-9A-Za-z./-]{0,63}$/.test(legajo)){issues.push({line,message:'legajo inválido'});continue;}
  if(seen.has(legajo)){issues.push({line,message:'legajo repetido (también en el renglón '+seen.get(legajo)+')'});continue;}seen.set(legajo,line);
  const q=c.slice(1,1+n),[months,region,average,date,reference]=c.slice(1+n);
  const definition={quantities:Object.fromEntries(FAMILY_FACT_FIELDS.map((f,k)=>[f.key,q[k]===''?null:q[k]])),prenatalAdjustmentMonths:months===''?null:months,
   tariffSelection:{region:region===''?null:region,semesterAverage:average===''?null:average.replace(',','.')},asOfDate:date,documentReference:reference};
  try{out.push({line,legajo,definition:familyPayrollFactsDefinition(definition,period)});}catch(e){issues.push({line,message:e.message});}
 }
 if(issues.length)fail(issues.length+' renglones no se pueden leer. No se cargó ninguna fila.',issues);
 if(!out.length)fail('El archivo no trae legajos.');
 return Object.freeze(out);
}

/**
 * Ubica cada legajo del archivo en el padrón completo del período (subjects de la consulta del conjunto).
 * Un legajo con más de un contrato no se elige solo. Los que no están se informan y no se agregan.
 */
export function familyLegajoSelection(subjects,rows){
 const byLegajo=new Map();
 for(const s of subjects??[]){const k=legajoKey(String(s.legajo));byLegajo.set(k,[...(byLegajo.get(k)??[]),s]);}
 const matched=[],missing=[],ambiguous=[];
 for(const r of rows){const found=byLegajo.get(r.legajo)??[];if(found.length===1)matched.push({...r,contractId:found[0].contractId.toLowerCase()});else(found.length?ambiguous:missing).push(r);}
 if(ambiguous.length)fail(ambiguous.length+' legajos tienen más de un contrato en el padrón; no se elige uno solo. No se cargó ninguna fila.',ambiguous.map(r=>({line:r.line,message:'legajo con varios contratos'})));
 const ids=matched.map(r=>r.contractId).sort();
 if(new Set(ids).size!==ids.length)fail('Dos legajos del archivo apuntan al mismo contrato. No se cargó ninguna fila.');
 return Object.freeze({contractIds:ids,matched,missing});
}

/** Borrador de la selección con las declaraciones del archivo, en el orden y con las identidades de la consulta. */
export function familyLegajoDraft(bootstrap,selection){
 const b=familySelectedBootstrap(bootstrap),byId=new Map(selection.matched.map(r=>[r.contractId,r]));
 if(salarySerialized(b.contractIds)!==salarySerialized(selection.contractIds))fail('La consulta no corresponde a los contratos del archivo. Volvé a leerlo.');
 return b.source.subjects.map(s=>{const r=byId.get(s.contractId.toLowerCase());if(!r||legajoKey(String(s.legajo))!==r.legajo)fail('El legajo '+s.legajo+' cambió entre la lectura y la consulta. Volvé a leer el archivo.');
  return{contractId:s.contractId,identityToken:s.identityToken,definition:structuredClone(r.definition)};});
}

/** Cuántos contratos declaran cada cosa (control de lectura antes de comparar). */
export function familyLegajoSummary(rows){
 const withLoads=rows.filter(r=>Object.values(r.definition.quantities).some(v=>v!==null&&v!=='0')).length;
 const zero=rows.filter(r=>Object.values(r.definition.quantities).every(v=>v==='0')).length;
 return{rows:rows.length,withLoads,zero,notReported:rows.length-withLoads-zero};
}

// Lectura para los «Documentos del expediente». Sólo GET, por los mismos caminos que «Planillas de sueldos por
// repartición»: cada emisión de recibos elegida y, DE A UNO (ownReadInOrder: el servidor rechaza lecturas pesadas
// simultáneas), cada cierre original. Un cierre que comparten dos emisiones del mes se lee una sola vez.
// Nunca entrega una parte: si una lectura falla no hay fuente y no se descarga nada.
//
// `readBatch(id)` y `readClose(id)` devuelven el `data` de cada recurso (los pone la pantalla, con su sesión y plazos).
// `valid()` dice si la consulta sigue vigente; `progress(texto)` avisa cada paso.
import {ownReadInOrder} from './own-payroll-read-pool.js';
import {prepareOwnOfficeSource} from './own-office-docs-source.js';
import {countWords} from './count-words.js';

const retired=()=>Object.assign(Error('La consulta fue retirada.'),{name:'AbortError'});
/** Una emisión sirve de fuente sólo si está aprobada, vigente y se puede descargar. */
export const ownOfficeBatchUsable=batch=>batch?.state==='approved'&&batch?.sourceCurrent===true&&batch?.permissions?.canDownload===true;

/**
 * `ids`: emisiones a reunir (una, o todas las del mes). Con `skipUnapproved`, las que no están aprobadas o fueron
 * retiradas quedan afuera y se cuentan; sin él, una emisión no aprobada corta la lectura.
 * Devuelve {source, used, skipped}: la fuente verificada, cuántas emisiones se usaron y cuántas quedaron afuera.
 */
export async function loadOwnOfficeSource({period,ids,readBatch,readClose,valid=()=>true,progress=()=>{},skipUnapproved=false,daysConceptCode='1'}){
 if(![readBatch,readClose].every(fn=>typeof fn==='function'))throw Error('Falta el lector autorizado de emisiones y cierres.');
 if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length)throw Error('Elegí al menos una emisión del mes.');
 const current=()=>{if(!valid())throw retired();},step=text=>{try{progress(text);}catch{/* el aviso no corta la lectura */}};
 const batches=[];let skipped=0;
 for(const [index,id]of ids.entries()){
  current();step(`Leyendo emisiones de recibos: ${index+1} de ${ids.length}…`);
  const batch=await readBatch(id);current();
  if(batch?.id!==id||batch?.snapshot?.params?.period!==period)throw Error('La respuesta pertenece a otra emisión o a otro mes. No se generó ningún documento.');
  if(!ownOfficeBatchUsable(batch)){if(skipUnapproved){skipped++;continue;}throw Error('La emisión elegida no está aprobada o fue retirada. Aprobala en «Recibos» o elegí otra.');}
  const sources=batch.snapshot.sources;
  if(!Array.isArray(sources)||!sources.length||sources.length>1000)throw Error('No se verificó el conjunto completo de cierres de una emisión.');
  batches.push(batch);
 }
 if(!batches.length)throw Error('Ninguna emisión de recibos de ese mes está aprobada. Aprobá la emisión en «Recibos» y volvé a revisar.');
 const groups=[...new Set(batches.flatMap(batch=>batch.snapshot.sources.map(source=>source.id)))];
 step(`Leyendo cierres originales: 0 de ${groups.length}…`);
 const closes=await ownReadInOrder(groups,id=>{current();return readClose(id);},{onDone:(done,all)=>{if(valid())step(`Leyendo cierres originales: ${done} de ${all}…`);}});
 current();const byId=new Map(groups.map((id,index)=>[id,closes[index]]));
 step('Verificando '+countWords(batches.reduce((n,batch)=>n+batch.snapshot.records.length,0),'recibo','recibos')+' contra sus cierres…');
 const source=await prepareOwnOfficeSource(batches.map(batch=>({batch,closes:batch.snapshot.sources.map(s=>byId.get(s.id))})),{daysConceptCode});
 current();return {source,used:batches.length,skipped};
}

/** Nombres de reparticiones y convenios del catálogo de encuadre vigente (código → nombre). Sólo para rotular. */
export function ownOfficeCatalogNames(catalog){
 const names={departments:{},agreements:{}};
 for(const item of catalog?.catalog?.items??[]){
  if(typeof item?.code!=='string'||typeof item?.label!=='string'||!item.label.trim())continue;
  if(item.kind==='sectors')names.departments[item.code]=item.label.trim();else if(item.kind==='agreements')names.agreements[item.code]=item.label.trim();
 }
 return names;
}

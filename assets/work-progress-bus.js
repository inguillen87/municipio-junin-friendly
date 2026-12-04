// Aviso de avance de un trabajo largo (páginas leídas, cierres leídos, tandas). Sin DOM ni estado: sólo emite el
// evento «mc:work-progress» que dibuja assets/work-progress.js. Lo pueden llamar los modelos que también corren en
// Node (pruebas): ahí no hay `document` y el aviso no hace nada. Un aviso nunca corta ni cambia el trabajo.
export const WORK_PROGRESS_EVENT='mc:work-progress';

/**
 * @param {{stage?:string, done?:number, total?:number, id?:string, end?:boolean}} detail
 *   stage: texto de etapa («Leyendo el maestro salarial: página 12 de 54»).
 *   done/total: avance conocido (enteros, 0 ≤ done ≤ total). Sin total, la barra queda indeterminada.
 *   id: agrupa los avisos de un mismo trabajo. end: el trabajo terminó.
 */
export function reportWork(detail={}){
 try{
  const target=globalThis.document;
  if(!target||typeof globalThis.CustomEvent!=='function')return;
  const done=Number(detail.done),total=Number(detail.total);
  const known=Number.isFinite(done)&&Number.isFinite(total)&&total>0&&done>=0;
  target.dispatchEvent(new CustomEvent(WORK_PROGRESS_EVENT,{detail:{
   id:typeof detail.id==='string'?detail.id:'',
   stage:typeof detail.stage==='string'?detail.stage.slice(0,200):'',
   done:known?Math.min(done,total):null,total:known?total:null,
   end:detail.end===true,at:Date.now()}}));
 }catch{/* el aviso de avance nunca corta el trabajo */}
}

/** Envuelve un lector de páginas del flujo (`resource=stream&page=N`) para avisar «página X de N» sin tocar los datos. */
export function withPageProgress(fetchPage,label){
 // Las páginas pueden llegar en paralelo y en cualquier orden: se cuenta cuántas llegaron, no el número de la última.
 let total=0,received=0;
 return async(index,...rest)=>{
  const frame=await fetchPage(index,...rest);
  const count=Number(frame?.pageCount);if(Number.isSafeInteger(count)&&count>0)total=count;received++;
  if(total)reportWork({id:'pages:'+label,stage:`${label}: página ${Math.min(received,total)} de ${total}`,done:Math.min(received,total),total});
  return frame;
 };
}

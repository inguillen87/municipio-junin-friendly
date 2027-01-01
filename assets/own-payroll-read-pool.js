// Lecturas independientes con concurrencia acotada para las pantallas de liquidación propia.
//
// Con municipios grandes (1100 contratos, 8 o más cierres de ~17 MB por mes) cada grupo cerrado tarda unos 10 s y cada
// captura original de 30 a 80 s. OJO: el servidor toma un candado de capacidad ÚNICO (pg_try_advisory_xact_lock
// 'own-run:capacity:v1', migración 125) en cada lectura pesada de cierres y rechaza al instante con OWN_CLOSE_BUSY
// («Otra operación está en curso») a la que llega mientras otra está en curso. Por eso las pantallas leen de a UNA
// (límite 1 por omisión): pedir varias juntas sólo produce rechazos. Se devuelven EN EL MISMO ORDEN que `items`, así quien llama arma exactamente el mismo
// conjunto que antes y aplica sus mismas verificaciones. Si una lectura falla no se inicia ninguna más y se rechaza con
// ese error: nunca se entrega un conjunto parcial. Las que ya estaban en curso terminan solas y su resultado se descarta
// (quien llama aborta su señal cuando corresponde).
import {reportWork} from './work-progress-bus.js';
export const OWN_READ_CONCURRENCY=1;
export function ownReadInOrder(items,read,{limit=OWN_READ_CONCURRENCY,onDone=null,label='Lecturas completas'}={}){
 const list=[...items],results=new Array(list.length);
 const tell=done=>{if(list.length>1)reportWork({id:'reads:'+label,stage:`${label}: ${done} de ${list.length}`,done,total:list.length});};tell(0);
 if(!Number.isSafeInteger(limit)||limit<1)throw Error('Concurrencia de lectura inválida.');
 if(!list.length)return Promise.resolve(results);
 return new Promise((resolve,reject)=>{
  let next=0,done=0,failed=false;
  const launch=()=>{
   if(failed||next>=list.length)return;
   const index=next++;
   Promise.resolve().then(()=>read(list[index],index)).then(value=>{
    if(failed)return;results[index]=value;done++;
    tell(done);
    try{onDone?.(done,list.length,index);}catch{/* el aviso de progreso nunca corta la lectura */}
    if(done===list.length)resolve(results);else launch();
   },error=>{if(failed)return;failed=true;reject(error);});
  };
  for(let i=0;i<Math.min(limit,list.length);i++)launch();
 });
}
// Texto de duración para los avisos de tiempo de espera («10 minutos», «90 segundos»).
export const ownWaitText=ms=>ms>=120000?Math.round(ms/60000)+' minutos':Math.round(ms/1000)+' segundos';

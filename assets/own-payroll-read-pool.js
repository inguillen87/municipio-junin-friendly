// Lecturas independientes con concurrencia acotada para las pantallas de liquidación propia.
//
// Con municipios grandes (1100 contratos, 8 o más cierres de ~17 MB por mes) cada grupo cerrado tarda unos 10 s y cada
// captura original de 30 a 80 s. Pedirlas de a una suma minutos; pedirlas todas juntas satura el servidor. Acá se piden
// de a `limit` (3 por omisión) y se devuelven EN EL MISMO ORDEN que `items`, así quien llama arma exactamente el mismo
// conjunto que antes y aplica sus mismas verificaciones. Si una lectura falla no se inicia ninguna más y se rechaza con
// ese error: nunca se entrega un conjunto parcial. Las que ya estaban en curso terminan solas y su resultado se descarta
// (quien llama aborta su señal cuando corresponde).
export const OWN_READ_CONCURRENCY=3;
export function ownReadInOrder(items,read,{limit=OWN_READ_CONCURRENCY,onDone=null}={}){
 const list=[...items],results=new Array(list.length);
 if(!Number.isSafeInteger(limit)||limit<1)throw Error('Concurrencia de lectura inválida.');
 if(!list.length)return Promise.resolve(results);
 return new Promise((resolve,reject)=>{
  let next=0,done=0,failed=false;
  const launch=()=>{
   if(failed||next>=list.length)return;
   const index=next++;
   Promise.resolve().then(()=>read(list[index],index)).then(value=>{
    if(failed)return;results[index]=value;done++;
    try{onDone?.(done,list.length,index);}catch{/* el aviso de progreso nunca corta la lectura */}
    if(done===list.length)resolve(results);else launch();
   },error=>{if(failed)return;failed=true;reject(error);});
  };
  for(let i=0;i<Math.min(limit,list.length);i++)launch();
 });
}
// Texto de duración para los avisos de tiempo de espera («10 minutos», «90 segundos»).
export const ownWaitText=ms=>ms>=120000?Math.round(ms/60000)+' minutos':Math.round(ms/1000)+' segundos';
